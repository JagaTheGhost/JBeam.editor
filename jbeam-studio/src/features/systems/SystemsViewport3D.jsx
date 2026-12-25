/**
 * JBeam Studio - Specialized Vehicle Systems 3D Viewport
 * Renders & animates Triggers, Light Cones (SPOTLIGHT / POINTLIGHT / 0.40 Bulbs),
 * Props (Steering Wheel, Pedals, Gauges), Internal Cameras, Mirrors, GlowMaps, and Openables,
 * with interactive 3D TransformControls gizmos & click-to-place authoring on the DAE mesh.
 */
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { beamngToThree, threeToBeamng } from '../viewport/coordinateUtils.js';
import { buildEnvironmentGroup, extractNodeCoords } from '../viewport/visualizers.js';
import VisualMeshManager from '../viewport/ColladaMeshManager.js';
import {
  ShadingManager,
  extractShadingContext as extractBaseShading
} from '../viewport/shadingManager.js';
import { clearAndDisposeGroup, disposeObject3D } from '../viewport/disposeUtils.js';
import { getNodeSpriteMaterial } from '../viewport/visualizers/nodeVisualizer.js';
import BlenderOrientationGizmo from '../viewport/BlenderOrientationGizmo.jsx';
import { VIEWPORT_BG_PRESETS } from '../viewport/viewportConstants.js';
import { Button, CustomSelect, Input } from '../../components/ui';
import {
  SelectIcon,
  CubeIcon,
  SlidersIcon,
  FocusIcon,
  TrashIcon,
  CloseIcon
} from '../../components/Icons.jsx';
import { evaluateGlowMapActive, isLightChannelOn } from './systemsExtractor.js';
import {
  TRIGGER_ACTIONS,
  BULB_TYPES,
  COMMON_ELECTRICS,
  triggerRow,
  triggerLinkRows,
  needsActionsEnabled,
  bulbSlotRow,
  occupantSlotRow
} from '../jbeam/systemPlacers.js';
import { irToInteractionGroups } from '../../domain/compiler/index.js';

function LightConeToolIcon({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="5" cy="12" r="2.5" />
      <path d="M7.5 10.5L20 5v14L7.5 13.5" />
      <line x1="14" y1="8" x2="14" y2="16" strokeDasharray="2 2" />
    </svg>
  );
}

function TranslateGizmoIcon({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="5 9 2 12 5 15" />
      <polyline points="9 5 12 2 15 5" />
      <polyline points="15 19 12 22 9 19" />
      <polyline points="19 9 22 12 19 15" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <line x1="12" y1="2" x2="12" y2="22" />
    </svg>
  );
}

function RotateGizmoIcon({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <polyline points="21 3 21 8 16 8" />
    </svg>
  );
}

const DEG = Math.PI / 180;

function findThreeNearestNodes(posBng, mergedNodesMap) {
  const dists = [];
  for (const [nid, nObj] of Object.entries(mergedNodesMap || {})) {
    const c = extractNodeCoords(nObj);
    const d = Math.hypot(c[0] - posBng[0], c[1] - posBng[1], c[2] - posBng[2]);
    dists.push({ id: nid, d, c, partName: nObj.__partName || null });
  }
  dists.sort((a, b) => a.d - b.d);
  if (dists.length === 0) return { nearestNodes: ['main', 'main', 'main'], ownerPart: null };

  const r0 = dists[0];
  let r1 =
    dists.find(
      (x) =>
        x.id !== r0.id && Math.hypot(x.c[0] - r0.c[0], x.c[1] - r0.c[1], x.c[2] - r0.c[2]) > 0.02
    ) ||
    dists[1] ||
    r0;
  const v1 = [r1.c[0] - r0.c[0], r1.c[1] - r0.c[1], r1.c[2] - r0.c[2]];
  let r2 =
    dists.find((x) => {
      if (x.id === r0.id || x.id === r1.id) return false;
      const v2 = [x.c[0] - r0.c[0], x.c[1] - r0.c[1], x.c[2] - r0.c[2]];
      const cx = v1[1] * v2[2] - v1[2] * v2[1];
      const cy = v1[2] * v2[0] - v1[0] * v2[2];
      const cz = v1[0] * v2[1] - v1[1] * v2[0];
      return Math.hypot(cx, cy, cz) > 1e-3;
    }) ||
    dists.find((x) => x.id !== r0.id && x.id !== r1.id) ||
    r1;

  return {
    nearestNodes: [r0.id, r1.id, r2.id],
    ownerPart: r0.partName
  };
}

export function SystemsViewport3D({
  targetParts = null,
  overview = null,
  selectedItem = null,
  onSelectItem = null,
  toolMode = 'select', // 'select' | 'place_trigger' | 'place_light' | 'place_camera' | 'place_prop'
  onChangeToolMode = null,
  gizmoMode = 'translate', // 'translate' | 'rotate' | 'off'
  onChangeGizmoMode = null,
  layerVis = { triggers: true, lights: true, props: true, cameras: true, meshes: true },
  onToggleLayerVis = null,
  meshRenderMode = 'shaded', // 'shaded' | 'ghost'
  onChangeMeshRenderMode = null,
  lightSwitches = {},
  onToggleLightSwitch = null,
  openablesProgress = {}, // { door_FL: 0..1, hood: 0..1, ... }
  onToggleOpenable = null,
  propSim = {
    steering: 0,
    rpm: 0,
    wheelspeed: 0,
    throttle: 0,
    brake: 0,
    clutch: 0,
    parkingbrake: 0,
    turnsignal: 0,
    sunvisor: 0,
    wiper: 0,
    spin: 0
  },
  suspensionSim = { mode: 'bounce', playing: false, steering: 0, compression: 0 },
  pendingPlacement = null,
  visiblePartsSet = null, // null = show all; Set<string> = show only parts in Set
  soloSelectedPart = false,
  onToggleSoloSelectedPart = null,
  focusTrigger = null,
  visualMeshDaeText = null,
  visualMeshName = null,
  workspacePath = null,
  beamngFolder = '',
  activeConfigPaints = null,
  onUpdateItemTransform = null,
  onPlaceNewItem = null,
  onCreateSystemItem = null,
  onClearPendingPlacement = null,
  onDeleteItem = null,
  onOpenSystemPlacerModal = null,
  onInsertPlacerSections = null,
  configurations = [],
  activeConfigFile = '',
  onSelectConfigFile = null,
  viewportBg = 'editorGray'
}) {
  const containerRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const orbitControlsRef = useRef(null);
  const transformControlsRef = useRef(null);
  const gizmoAnchorRef = useRef(null);

  const triggersGroupRef = useRef(null);
  const lightsGroupRef = useRef(null);
  const propsGroupRef = useRef(null);
  const camerasGroupRef = useRef(null);
  const jbeamWireGroupRef = useRef(null);
  const jbeamPickMeshesRef = useRef([]);
  const pickTargetsRef = useRef([]);
  const pickLightsRef = useRef([]);
  const requestRenderRef = useRef(null);

  const visualMeshManagerRef = useRef(null);
  if (!visualMeshManagerRef.current) visualMeshManagerRef.current = new VisualMeshManager();
  const shadingManagerRef = useRef(null);
  if (!shadingManagerRef.current) shadingManagerRef.current = new ShadingManager();

  const [viewPreset, setViewPreset] = useState('iso');
  const [isPanMode, setIsPanMode] = useState(false);
  const [meshLoadedTick, setMeshLoadedTick] = useState(0);
  const [hoveredTrigger, setHoveredTrigger] = useState(null);

  // Unified Placement Tool Options (docked next to vertical tool shelf)
  const [placeLightKind, setPlaceLightKind] = useState('bulb'); // 'bulb' | 'spotlight'
  const [placeId, setPlaceId] = useState('custom_trigger');
  const [placeAction, setPlaceAction] = useState('hoodCatch');
  const [placeTriggerShape, setPlaceTriggerShape] = useState('box');
  const [placeTargetPart, setPlaceTargetPart] = useState('');
  const [placeElectric, setPlaceElectric] = useState('lowbeam');
  const [placeBulbType, setPlaceBulbType] = useState(
    BULB_TYPES[0]?.id || 'headlightBulb_halogen_55W'
  );
  const [placerTab, setPlacerTab] = useState('triggers'); // 'triggers' | 'bulbs' | 'occupants'
  const [placerMirror, setPlacerMirror] = useState(true);

  useEffect(() => {
    if (toolMode === 'place_trigger') {
      setPlaceId((prev) =>
        !prev ||
        prev === 'headlight_cone' ||
        prev === 'custom_bulb_L' ||
        prev === 'steeringwheel' ||
        prev === 'custom_cam'
          ? 'custom_trigger'
          : prev
      );
    } else if (toolMode === 'place_light') {
      setPlaceId((prev) =>
        !prev || prev === 'custom_trigger' || prev === 'steeringwheel' || prev === 'custom_cam'
          ? placeLightKind === 'spotlight'
            ? 'headlight_cone'
            : 'custom_bulb_L'
          : prev
      );
    } else if (toolMode === 'place_prop') {
      setPlaceId((prev) =>
        !prev ||
        prev === 'custom_trigger' ||
        prev === 'custom_bulb_L' ||
        prev === 'headlight_cone' ||
        prev === 'custom_cam'
          ? 'steeringwheel'
          : prev
      );
    } else if (toolMode === 'place_camera') {
      setPlaceId((prev) =>
        !prev ||
        prev === 'custom_trigger' ||
        prev === 'custom_bulb_L' ||
        prev === 'headlight_cone' ||
        prev === 'steeringwheel'
          ? 'custom_cam'
          : prev
      );
    }
  }, [toolMode, placeLightKind]);

  useEffect(() => {
    if (pendingPlacement?.ownerPart && overview?.partNames?.includes(pendingPlacement.ownerPart)) {
      setPlaceTargetPart(pendingPlacement.ownerPart);
    }
  }, [pendingPlacement, overview?.partNames]);

  // Latest callbacks/props refs for WebGL event listeners
  const latestRef = useRef({});
  latestRef.current = {
    selectedItem,
    onSelectItem,
    toolMode,
    overview,
    onToggleOpenable,
    onToggleLightSwitch,
    onUpdateItemTransform,
    onPlaceNewItem,
    placeDraft: {
      lightKind: placeLightKind,
      id: placeId,
      action: placeAction,
      shape: placeTriggerShape,
      targetPart: placeTargetPart,
      electric: placeElectric,
      bulbType: placeBulbType
    }
  };

  // Evaluate active glowMap overrides including blinking signals
  const activeGlowMap = useMemo(() => {
    const base = extractBaseShading(targetParts).glowMap;
    const dynamic = evaluateGlowMapActive(overview?.glowMaps || [], lightSwitches);
    for (const [k, v] of dynamic.entries()) {
      base.set(k, v);
    }
    return base;
  }, [targetParts, overview?.glowMaps, lightSwitches]);

  // 1. Initialize Three.js WebGL scene + OrbitControls + TransformControls
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const bgPreset = VIEWPORT_BG_PRESETS[viewportBg] || VIEWPORT_BG_PRESETS.editorGray;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgPreset.threeColor);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth || 480, 120);
    const height = Math.max(container.clientHeight || 360, 120);
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.04, 2000);
    camera.position.set(2.9, 1.8, -3.4);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 0.6, 0);
    orbit.update();
    orbitControlsRef.current = orbit;

    // Studio Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    ambient.userData.baseIntensity = 0.55;
    const dirMain = new THREE.DirectionalLight(0xffffff, 0.9);
    dirMain.position.set(5, 8, -5);
    dirMain.userData.baseIntensity = 0.9;
    const dirFill = new THREE.DirectionalLight(0x93c5fd, 0.4);
    dirFill.position.set(-5, 3, 5);
    dirFill.userData.baseIntensity = 0.4;
    scene.add(ambient, dirMain, dirFill);

    scene.add(buildEnvironmentGroup());

    const vmm = visualMeshManagerRef.current;
    scene.add(vmm.meshGroup);

    const triggersGroup = new THREE.Group();
    triggersGroup.name = 'systems_triggers';
    scene.add(triggersGroup);
    triggersGroupRef.current = triggersGroup;

    const lightsGroup = new THREE.Group();
    lightsGroup.name = 'systems_lights';
    scene.add(lightsGroup);
    lightsGroupRef.current = lightsGroup;

    const propsGroup = new THREE.Group();
    propsGroup.name = 'systems_props';
    scene.add(propsGroup);
    propsGroupRef.current = propsGroup;

    const camerasGroup = new THREE.Group();
    camerasGroup.name = 'systems_cameras';
    scene.add(camerasGroup);
    camerasGroupRef.current = camerasGroup;

    const jbeamWireGroup = new THREE.Group();
    jbeamWireGroup.name = 'systems_jbeam_wire_fallback';
    scene.add(jbeamWireGroup);
    jbeamWireGroupRef.current = jbeamWireGroup;

    // Gizmo Anchor + TransformControls
    const anchor = new THREE.Object3D();
    anchor.name = 'systems_gizmo_anchor';
    scene.add(anchor);
    gizmoAnchorRef.current = anchor;

    const tc = new TransformControls(camera, renderer.domElement);
    tc.setSize(0.7);
    tc.visible = false;
    tc.enabled = false;
    const tcHelper = tc.getHelper ? tc.getHelper() : tc;
    scene.add(tcHelper);
    transformControlsRef.current = tc;

    const dragStartRef = {
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
      active: false
    };
    tc.addEventListener('dragging-changed', (event) => {
      orbit.enabled = !event.value;
      if (event.value) {
        dragStartRef.pos.copy(anchor.position);
        dragStartRef.quat.copy(anchor.quaternion);
        dragStartRef.scale.copy(anchor.scale);
        dragStartRef.active = true;
      } else if (dragStartRef.active) {
        dragStartRef.active = false;
        const { selectedItem: curSel, onUpdateItemTransform: commitFn } = latestRef.current;
        if (!curSel || !commitFn) return;
        const endBng = threeToBeamng(anchor.position.x, anchor.position.y, anchor.position.z);
        const startBng = threeToBeamng(dragStartRef.pos.x, dragStartRef.pos.y, dragStartRef.pos.z);
        const deltaBng = [
          endBng[0] - startBng[0],
          endBng[1] - startBng[1],
          endBng[2] - startBng[2]
        ];
        const absBng = [endBng[0], endBng[1], endBng[2]];
        const qDelta = dragStartRef.quat.clone().invert().multiply(anchor.quaternion);
        const eDelta = new THREE.Euler().setFromQuaternion(qDelta, 'YXZ');
        // Negate X delta because beamngToThree reverses X (-bx)
        const rotDeltaDeg = [
          -THREE.MathUtils.radToDeg(eDelta.x),
          THREE.MathUtils.radToDeg(eDelta.z),
          THREE.MathUtils.radToDeg(eDelta.y)
        ];

        const sx = anchor.scale.x / (dragStartRef.scale.x || 1);
        const sy = anchor.scale.z / (dragStartRef.scale.z || 1); // Three.js Z -> BeamNG Y
        const sz = anchor.scale.y / (dragStartRef.scale.y || 1); // Three.js Y -> BeamNG Z
        const scaleChanged =
          Math.abs(sx - 1) > 0.015 || Math.abs(sy - 1) > 0.015 || Math.abs(sz - 1) > 0.015;
        const updates = {};
        if (Math.hypot(...deltaBng) > 1e-4) {
          updates.deltaBng = deltaBng;
          updates.absBng = absBng;
        }
        if (Math.hypot(...rotDeltaDeg) > 0.05) {
          updates.rotDeltaDeg = rotDeltaDeg;
        }
        if (scaleChanged) {
          if (curSel.kind === 'trigger') {
            if (curSel.type === 'sphere') {
              const avgScale = (sx + sy + sz) / 3;
              updates.size = Math.max(0.01, (curSel.radius || curSel.size?.[0] || 0.06) * avgScale);
            } else {
              const curSize = curSel.size || [0.12, 0.05, 0.08];
              updates.size = [
                Math.max(0.01, curSize[0] * sx),
                Math.max(0.01, curSize[1] * sy),
                Math.max(0.01, curSize[2] * sz)
              ];
            }
          } else if (curSel.kind === 'light' || curSel.kind === 'bulb') {
            const avgScale = (sx + sy + sz) / 3;
            updates.range = Math.max(1, Math.round((curSel.range || 45) * avgScale));
            if (curSel.lightKind !== 'pointlight') {
              const radScale = (sx + sz) / 2;
              updates.outerAngle = Math.min(
                160,
                Math.max(5, Math.round((curSel.outerAngle || 45) * radScale))
              );
            }
          }
          anchor.scale.set(1, 1, 1);
        }

        if (Object.keys(updates).length > 0) {
          commitFn(curSel, updates);
        }
      }
    });

    // Pointer click raycast: selection OR click-to-place OR openable trigger activation
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const downPt = { x: 0, y: 0 };
    const onPointerDown = (e) => {
      downPt.x = e.clientX;
      downPt.y = e.clientY;
    };
    const onPointerUp = (e) => {
      if (tc.dragging) return;
      if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);

      const {
        toolMode: curTool,
        overview: curOv,
        onSelectItem: selectFn,
        onToggleOpenable: toggleOpenFn,
        onPlaceNewItem: placeFn
      } = latestRef.current;

      if (curTool && curTool !== 'select' && placeFn) {
        // Raycast DAE visual meshes, JBeam wireframe fallback spheres, or ground plane
        const daeTargets = [...vmm.allMeshes, ...vmm.flexInstanceMeshes].filter((m) => m.visible);
        const pickPool = daeTargets.length > 0 ? daeTargets : jbeamPickMeshesRef.current;
        const meshHits = raycaster.intersectObjects(pickPool, false);
        let hitThree = null;
        if (meshHits.length > 0) {
          hitThree = meshHits[0].point.clone();
        } else {
          const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          const pt = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(groundPlane, pt)) {
            hitThree = pt;
          }
        }
        if (hitThree) {
          const bng = threeToBeamng(hitThree.x, hitThree.y, hitThree.z);
          const posBng = [Number(bng[0]) || 0, Number(bng[1]) || 0, Number(bng[2]) || 0];
          const picked = findThreeNearestNodes(posBng, curOv?.mergedNodesMap);
          const draft = latestRef.current.placeDraft || {};
          placeFn({
            toolMode: curTool,
            posBng,
            nearestNodes: picked.nearestNodes,
            ownerPart: draft.targetPart || picked.ownerPart,
            id: draft.id,
            shape: draft.shape,
            action: draft.action,
            electric: draft.electric,
            bulbType: draft.bulbType,
            lightKind: draft.lightKind,
            immediate: Boolean(e.shiftKey)
          });
        }
        return;
      }

      // Standard click pick on triggers / lights / props / cameras
      const pool = [...pickTargetsRef.current, ...pickLightsRef.current].filter((o) => o.visible);
      const hits = raycaster.intersectObjects(pool, false);
      if (hits.length > 0) {
        const item = hits[0].object?.userData?.systemItem;
        if (item) {
          selectFn?.(item);
          if (item.kind === 'trigger' && (e.shiftKey || e.detail >= 2)) {
            if (item.openableId) {
              toggleOpenFn?.(item.openableId);
            } else {
              const hint =
                `${item.id || ''} ${item.actions?.map((a) => a.action).join(' ') || ''}`.toLowerCase();
              const toggleLight = latestRef.current.onToggleLightSwitch;
              if (toggleLight) {
                if (/highbeam/.test(hint)) toggleLight('highbeam');
                else if (/headlight|lowbeam|lights/.test(hint)) toggleLight('lowbeam');
                else if (/hazard/.test(hint)) toggleLight('hazard');
                else if (/fog/.test(hint)) toggleLight('fog');
                else if (/ignition|starter/.test(hint)) toggleLight('ignition');
                else if (/interior|dome/.test(hint)) toggleLight('interior');
                else if (/lightbar|beacon/.test(hint)) toggleLight('lightbar');
                else if (/signal_l|left/.test(hint)) toggleLight('signal_L');
                else if (/signal_r|right/.test(hint)) toggleLight('signal_R');
              }
            }
          }
        }
      }
    };

    let lastHoverTs = 0;
    const onPointerMove = (e) => {
      if (e.buttons !== 0 || tc.dragging || latestRef.current.toolMode !== 'select') {
        setHoveredTrigger((prev) => (prev ? null : prev));
        renderer.domElement.style.cursor =
          latestRef.current.toolMode !== 'select' ? 'crosshair' : 'default';
        return;
      }
      const now = performance.now();
      if (now - lastHoverTs < 40) return;
      lastHoverTs = now;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const pool = [...pickTargetsRef.current, ...pickLightsRef.current].filter((o) => o.visible);
      const hits = raycaster.intersectObjects(pool, false);
      const hitItem = hits[0]?.object?.userData?.systemItem || null;
      if (hitItem && hitItem.kind === 'trigger') {
        const act = hitItem.openableId
          ? `Toggle ${hitItem.openableId.replace('_', ' ')}`
          : hitItem.actions?.[0]?.action || hitItem.label || hitItem.id;
        setHoveredTrigger({
          id: hitItem.id,
          label: hitItem.label || hitItem.id,
          actionLabel: act,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        });
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredTrigger(null);
        renderer.domElement.style.cursor = hitItem ? 'pointer' : 'default';
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // On-demand render loop (stops ticking when camera/damping settles)
    let isDisposed = false;
    let rafId = 0;
    let renderPending = false;
    const renderFrame = () => {
      rafId = 0;
      if (isDisposed) return;
      const moved = orbit.update();
      renderer.render(scene, camera);
      if (moved || tc.dragging) {
        renderPending = true;
        rafId = requestAnimationFrame(renderFrame);
      } else {
        renderPending = false;
      }
    };
    const requestRender = () => {
      if (isDisposed || renderPending) return;
      renderPending = true;
      rafId = requestAnimationFrame(renderFrame);
    };
    requestRenderRef.current = requestRender;
    shadingManagerRef.current.onChange = requestRender;
    orbit.addEventListener('change', requestRender);
    orbit.addEventListener('start', requestRender);
    tc.addEventListener('change', requestRender);
    requestRender();

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.floor(entry.contentRect.width);
      const h = Math.floor(entry.contentRect.height);
      if (w > 10 && h > 10) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    ro.observe(container);

    return () => {
      isDisposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      requestRenderRef.current = null;
      ro.disconnect();
      orbit.removeEventListener('change', requestRender);
      orbit.removeEventListener('start', requestRender);
      tc.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      tc.dispose();
      orbit.dispose();
      disposeObject3D(scene);
      shadingManagerRef.current?.dispose();
      visualMeshManagerRef.current?.dispose();
      lastDaeSigRef.current = '';
      if (typeof renderer.forceContextLoss === 'function') {
        renderer.forceContextLoss();
      }
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const oc = orbitControlsRef.current;
    if (!oc) return;
    oc.mouseButtons.LEFT = isPanMode ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  }, [isPanMode]);

  useEffect(() => {
    const preset = VIEWPORT_BG_PRESETS[viewportBg] || VIEWPORT_BG_PRESETS.editorGray;
    if (sceneRef.current) sceneRef.current.background = new THREE.Color(preset.threeColor);
    if (rendererRef.current) rendererRef.current.setClearColor(preset.threeColor, 1);
    if (containerRef.current) containerRef.current.style.backgroundColor = preset.hex;
    requestRenderRef.current?.();
  }, [viewportBg]);

  // 2. Load DAE meshes & apply Shading + dynamic GlowMap Emissives
  const lastDaeSigRef = useRef('');
  useEffect(() => {
    const vmm = visualMeshManagerRef.current;
    const sm = shadingManagerRef.current;
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!vmm) return;

    const daeEntries = Array.isArray(visualMeshDaeText)
      ? visualMeshDaeText.filter((m) => m && typeof m.content === 'string' && m.content.length > 0)
      : typeof visualMeshDaeText === 'string' && visualMeshDaeText.length > 0
        ? [{ fileName: visualMeshName || 'vehicle.dae', path: '', content: visualMeshDaeText }]
        : [];

    // Build / clear JBeam wireframe fallback whenever mod has no .dae meshes (e.g. piano)
    const wireGrp = jbeamWireGroupRef.current;
    if (wireGrp) {
      clearAndDisposeGroup(wireGrp);
      jbeamPickMeshesRef.current = [];
      if (daeEntries.length === 0 && targetParts) {
        const nodesMap = overview?.mergedNodesMap || {};
        const beamPts = [];
        for (const [pk, p] of Object.entries(targetParts)) {
          if (pk === '__meta' || !p?.beams || typeof p.beams !== 'object') continue;
          if (visiblePartsSet && !visiblePartsSet.has(pk)) continue;
          const bRows = Array.isArray(p.beams) ? p.beams : Object.values(p.beams);
          for (const br of bRows) {
            if (!br || typeof br !== 'object') continue;
            const id1 = br['id1:'] ?? br.id1 ?? br[0];
            const id2 = br['id2:'] ?? br.id2 ?? br[1];
            const n1 = id1 && nodesMap[String(id1)];
            const n2 = id2 && nodesMap[String(id2)];
            if (!n1 || !n2) continue;
            const c1 = extractNodeCoords(n1);
            const c2 = extractNodeCoords(n2);
            const t1 = beamngToThree(c1[0], c1[1], c1[2]);
            const t2 = beamngToThree(c2[0], c2[1], c2[2]);
            beamPts.push(new THREE.Vector3(t1.x, t1.y, t1.z), new THREE.Vector3(t2.x, t2.y, t2.z));
          }
        }
        if (beamPts.length > 0) {
          wireGrp.add(
            new THREE.LineSegments(
              new THREE.BufferGeometry().setFromPoints(beamPts),
              new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.65 })
            )
          );
        }
        const nMat = getNodeSpriteMaterial(0x94a3b8, 1.0, true);
        for (const nObj of Object.values(nodesMap)) {
          if (visiblePartsSet && nObj.__partName && !visiblePartsSet.has(nObj.__partName)) continue;
          const c = extractNodeCoords(nObj);
          const t = beamngToThree(c[0], c[1], c[2]);
          const sph = new THREE.Sprite(nMat);
          sph.scale.setScalar(0.055);
          sph.position.set(t.x, t.y, t.z);
          wireGrp.add(sph);
          jbeamPickMeshesRef.current.push(sph);
        }
      }
    }

    if (daeEntries.length === 0) {
      vmm.clear();
      lastDaeSigRef.current = '';
      return;
    }

    const sig = daeEntries.map((m) => `${m.fileName || ''}:${m.content.length}`).join('|');
    if (lastDaeSigRef.current !== sig) {
      lastDaeSigRef.current = sig;
      daeEntries.forEach((entry, idx) => {
        try {
          vmm.loadFromText(entry.content, '', {
            fileName: entry.fileName || `model_${idx}.dae`,
            opacity: 0.42,
            append: idx > 0
          });
        } catch (err) {
          console.warn('[SystemsViewport3D] DAE load failed:', err);
        }
      });
    }

    vmm.meshGroup.visible = Boolean(layerVis.meshes);

    const effectiveParts =
      visiblePartsSet && targetParts
        ? Object.fromEntries(
            Object.entries(targetParts).filter(([pk]) => pk === '__meta' || visiblePartsSet.has(pk))
          )
        : targetParts;

    vmm.syncFlexbodyInstances(effectiveParts);
    // Ensure flexbody clones use auto-updated position/quaternion/scale so openables & suspension simulation can animate them
    for (const fm of vmm.flexInstanceMeshes) {
      if (fm && fm.matrixAutoUpdate === false) {
        fm.matrix.decompose(fm.position, fm.quaternion, fm.scale);
        fm.matrixAutoUpdate = true;
      }
    }

    // Isolate strictly flexbodies & visual props declared in active effectiveParts (preferring compiled VehicleIR)
    const declaredMeshes = [];
    const compiledIr = targetParts?.__ir;
    if (compiledIr && Array.isArray(compiledIr.flexbodies)) {
      const allowedParts = visiblePartsSet;
      for (const fb of compiledIr.flexbodies) {
        if (!fb || fb.disable === true || typeof fb.mesh !== 'string') continue;
        if (allowedParts && fb.partOrigin && !allowedParts.has(fb.partOrigin)) continue;
        declaredMeshes.push(fb.mesh);
      }
      for (const pr of compiledIr.props || []) {
        if (!pr || pr.disable === true || typeof pr.mesh !== 'string') continue;
        if (pr.mesh === 'SPOTLIGHT' || pr.mesh === 'POINTLIGHT') continue;
        if (allowedParts && pr.partOrigin && !allowedParts.has(pr.partOrigin)) continue;
        declaredMeshes.push(pr.mesh);
      }
    } else if (effectiveParts && typeof effectiveParts === 'object') {
      for (const [pk, p] of Object.entries(effectiveParts)) {
        if (pk === '__meta' || pk === '__mergedDicts' || !p || typeof p !== 'object') continue;
        for (const sec of [p.flexbodies, p.props]) {
          if (!sec || typeof sec !== 'object') continue;
          const rows = Array.isArray(sec) ? sec : Object.values(sec);
          const isPropsSec = sec === p.props;
          for (const r of rows) {
            if (!r || typeof r !== 'object' || r.disable === true || r.disable === 1) continue;
            const m = typeof r.mesh === 'string' ? r.mesh : r[isPropsSec ? 1 : 0];
            if (typeof m === 'string' && m !== 'mesh' && m !== 'SPOTLIGHT' && m !== 'POINTLIGHT') {
              declaredMeshes.push(m);
            }
          }
        }
      }
    }
    const matchedDeclared =
      declaredMeshes.length > 0 && typeof vmm.getMatchingSubmeshes === 'function'
        ? vmm.getMatchingSubmeshes(declaredMeshes)
        : [];
    const allowedSet = new Set([...declaredMeshes, ...matchedDeclared]);
    const emptyFilter = visiblePartsSet && visiblePartsSet.size === 0;
    vmm.applySubmeshIsolation({
      allowedMeshNames: allowedSet,
      forceExplicit: emptyFilter || allowedSet.size > 0
    });
    // Only hide un-instanced origin wheel/tire templates when flexInstanceMeshes actually replaced them
    const hasFlexWheel = vmm.flexInstanceMeshes.some((fm) =>
      /(?:^|[_-])(wheel|tire|rim|tyre|hubcap|spare)(?:[_-]|\d|$)/i.test(fm.name || '')
    );
    for (const mesh of [...vmm.allMeshes, ...vmm.flexInstanceMeshes]) {
      if (
        hasFlexWheel &&
        !mesh.userData?.isFlexInstance &&
        /(?:^|[_-])(wheel|tire|rim|tyre|hubcap|spare)(?:[_-]|\d|$)/i.test(mesh.name) &&
        !/(steeringwheel|flywheel|wheeldata|wheelwell)/i.test(mesh.name)
      ) {
        mesh.visible = false;
      }
      // Snapshot resting transforms for Openables & Props live animation
      if (!mesh.userData.baseTransformSaved) {
        mesh.userData.basePosition = mesh.position.clone();
        mesh.userData.baseQuaternion = mesh.quaternion.clone();
        mesh.userData.baseTransformSaved = true;
      }
    }

    if (renderer) sm.setRenderer(renderer);
    const { skins, materialOverrides } = extractBaseShading(targetParts);
    sm.setContext({
      workspacePath,
      beamngFolder,
      paints: activeConfigPaints,
      glowMap: activeGlowMap,
      skins
    });

    const isShaded = meshRenderMode === 'shaded';
    if (scene) {
      for (const obj of scene.children) {
        if (!obj?.isLight) continue;
        if (obj.userData.baseIntensity === undefined) obj.userData.baseIntensity = obj.intensity;
        obj.intensity = isShaded ? obj.userData.baseIntensity * 0.35 : obj.userData.baseIntensity;
      }
    }
    if (renderer) {
      renderer.toneMapping = isShaded ? THREE.AgXToneMapping : THREE.NoToneMapping;
      renderer.toneMappingExposure = isShaded ? 1.15 : 1.0;
    }

    requestRenderRef.current?.();

    let cancelled = false;
    if (isShaded) {
      if (scene) scene.environment = sm.ensureEnvironment();
      sm.loadMaterials(workspacePath, beamngFolder)
        .then(() => {
          if (cancelled) return;
          vmm.setRenderMode('shaded', sm, materialOverrides);
          setMeshLoadedTick((t) => t + 1);
          requestRenderRef.current?.();
        })
        .catch(() => {
          if (cancelled) return;
          setMeshLoadedTick((t) => t + 1);
          requestRenderRef.current?.();
        });
    } else {
      if (scene) scene.environment = null;
      vmm.setRenderMode('flat', null, null);
      setMeshLoadedTick((t) => t + 1);
      requestRenderRef.current?.();
    }
    return () => {
      cancelled = true;
    };
  }, [
    visualMeshDaeText,
    visualMeshName,
    targetParts,
    visiblePartsSet,
    layerVis.meshes,
    meshRenderMode,
    workspacePath,
    beamngFolder,
    activeConfigPaints,
    activeGlowMap
  ]);

  // 3. Apply Live Openables Hinge Rotation + Props (Steering Wheel / Needles / Pedals / Stalk / Sunvisors) Animation on DAE Meshes
  useEffect(() => {
    const vmm = visualMeshManagerRef.current;
    if (!vmm) return;
    const allSceneMeshes = [...vmm.allMeshes, ...vmm.flexInstanceMeshes];

    // Reset all animated meshes first cleanly
    for (const m of allSceneMeshes) {
      if (m.userData?.baseTransformSaved) {
        m.position.copy(m.userData.basePosition);
        m.quaternion.copy(m.userData.baseQuaternion);
      }
    }
    vmm.meshGroup?.updateMatrixWorld(true);

    // Apply Openable hinge rotations only when a physical hinge axis was resolved from primary nodes
    for (const op of overview?.openables || []) {
      const frac = Number(openablesProgress?.[op.id]) || 0;
      if (op.hasPhysicalHinge === false || Math.abs(frac) < 0.001 || !op.flexbodyMeshes?.length)
        continue;

      const angleRad = frac * op.maxAngleDeg * DEG;
      const pv = beamngToThree(op.pivot[0], op.pivot[1], op.pivot[2]);
      const worldPivot = new THREE.Vector3(pv.x, pv.y, pv.z);
      const axRaw = beamngToThree(op.axis[0], op.axis[1], op.axis[2]);
      const axisThree = new THREE.Vector3(axRaw.x, axRaw.y, axRaw.z).normalize();
      const qRotWorld = new THREE.Quaternion().setFromAxisAngle(axisThree, angleRad);

      const nameSet = new Set(op.flexbodyMeshes.map((s) => String(s).toLowerCase()));
      for (const m of allSceneMeshes) {
        const mLow = String(m.name || '').toLowerCase();
        const matches =
          nameSet.has(mLow) || Array.from(nameSet).some((b) => mLow.startsWith(b + '_'));
        if (!matches || !m.userData?.baseTransformSaved) continue;

        const parentMat = m.parent ? m.parent.matrixWorld : new THREE.Matrix4();
        const parentInv = m.parent ? m.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
        const worldPos = m.userData.basePosition.clone().applyMatrix4(parentMat);
        const offset = worldPos.sub(worldPivot).applyQuaternion(qRotWorld).add(worldPivot);
        offset.applyMatrix4(parentInv);
        m.position.copy(offset);

        const qParent = new THREE.Quaternion().setFromRotationMatrix(parentMat);
        const qLocal = qParent.clone().invert().multiply(qRotWorld).multiply(qParent);
        m.quaternion.copy(qLocal).multiply(m.userData.baseQuaternion);
      }
    }
    vmm.meshGroup?.updateMatrixWorld(true);

    // Animate Props & Gauges from exact vehicle electrics func keys (propSim[prop.func])
    for (const prop of overview?.props || []) {
      const rawFn = String(prop.func || '').trim();
      const fn = rawFn.toLowerCase();
      let inputVal = 0;
      if (rawFn && Object.prototype.hasOwnProperty.call(propSim, rawFn)) {
        inputVal = Number(propSim[rawFn]) || 0;
      } else if (fn && Object.prototype.hasOwnProperty.call(propSim, fn)) {
        inputVal = Number(propSim[fn]) || 0;
      } else if (fn.includes('steer')) {
        inputVal = Number(propSim.steering) || 0;
      } else if (fn.includes('rpm') || fn.includes('tach')) {
        inputVal = Number(propSim.rpm) || 0;
      } else if (fn.includes('wheelspeed') || fn.includes('speedo')) {
        inputVal = Number(propSim.wheelspeed) || 0;
      }

      const minV = Number.isFinite(prop.min) ? prop.min : -Infinity;
      const maxV = Number.isFinite(prop.max) ? prop.max : Infinity;
      const offsetVal = Number.isFinite(prop.offset) ? prop.offset : 0;
      const multVal = Number.isFinite(prop.multiplier) ? prop.multiplier : 1;
      const effectiveVal = Math.min(maxV, Math.max(minV, inputVal * multVal + offsetVal));

      const rxDeg = (prop.rotation?.[0] || 0) * effectiveVal;
      const ryDeg = (prop.rotation?.[1] || 0) * effectiveVal;
      const rzDeg = (prop.rotation?.[2] || 0) * effectiveVal;
      const tx = (prop.translation?.[0] || 0) * effectiveVal;
      const ty = (prop.translation?.[1] || 0) * effectiveVal;
      const tz = (prop.translation?.[2] || 0) * effectiveVal;

      const toT = (v) => {
        const b = beamngToThree(v[0], v[1], v[2]);
        return new THREE.Vector3(b.x, b.y, b.z).normalize();
      };
      const axX = toT(prop.axes?.X || [1, 0, 0]);
      const axY = toT(prop.axes?.Y || [0, 1, 0]);
      const axZ = toT(prop.axes?.Z || [0, 0, 1]);
      const qBasisWorld = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(axX, axY, axZ)
      );
      const qLocalDelta = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rxDeg * DEG, ryDeg * DEG, rzDeg * DEG, 'ZYX')
      );
      const qRotWorld = qBasisWorld
        .clone()
        .multiply(qLocalDelta)
        .multiply(qBasisWorld.clone().invert());
      const worldTrans = new THREE.Vector3()
        .addScaledVector(axX, tx)
        .addScaledVector(axY, ty)
        .addScaledVector(axZ, tz);

      const propOriginThree = prop.origin
        ? beamngToThree(prop.origin[0], prop.origin[1], prop.origin[2])
        : null;
      const targetMeshLow = String(prop.mesh || '').toLowerCase();
      for (const m of allSceneMeshes) {
        const mLow = String(m.name || '').toLowerCase();
        const pLow = String(m.parent?.name || '').toLowerCase();
        const isMatch =
          mLow === targetMeshLow || mLow.startsWith(targetMeshLow + '_') || pLow === targetMeshLow;
        if (!isMatch || !m.userData?.baseTransformSaved) continue;

        // Detect origin-modeled BeamNG prop meshes (modeled at [0,0,0] in DAE, positioned by idRef + baseTranslation)
        let isOriginModeled = false;
        if (propOriginThree) {
          const box = new THREE.Box3().setFromObject(m);
          const bbCenter = new THREE.Vector3();
          if (!box.isEmpty()) box.getCenter(bbCenter);
          const originDist = Math.hypot(propOriginThree.x, propOriginThree.y, propOriginThree.z);
          if (
            bbCenter.length() < 0.45 &&
            originDist > 0.35 &&
            m.userData.basePosition.length() < 0.1
          ) {
            isOriginModeled = true;
          }
        }

        if (!isOriginModeled && Math.abs(effectiveVal) < 0.001) continue;

        const parentMat = m.parent ? m.parent.matrixWorld : new THREE.Matrix4();
        const parentInv = m.parent ? m.parent.matrixWorld.clone().invert() : new THREE.Matrix4();

        if (isOriginModeled && propOriginThree) {
          const targetWorldPos = new THREE.Vector3(
            propOriginThree.x,
            propOriginThree.y,
            propOriginThree.z
          ).add(worldTrans);
          m.position.copy(targetWorldPos.applyMatrix4(parentInv));
          const qParent = new THREE.Quaternion().setFromRotationMatrix(parentMat);
          const qWorld = qRotWorld.clone().multiply(qBasisWorld);
          const qLocal = qParent.clone().invert().multiply(qWorld);
          m.quaternion.copy(qLocal);
        } else {
          const worldPos = m.userData.basePosition.clone().applyMatrix4(parentMat);
          const pivotVec = propOriginThree
            ? new THREE.Vector3(propOriginThree.x, propOriginThree.y, propOriginThree.z)
            : null;
          const rotatedPos = pivotVec
            ? worldPos.sub(pivotVec).applyQuaternion(qRotWorld).add(pivotVec).add(worldTrans)
            : worldPos.add(worldTrans);
          m.position.copy(rotatedPos.applyMatrix4(parentInv));
          const qParent = new THREE.Quaternion().setFromRotationMatrix(parentMat);
          const qLocal = qParent.clone().invert().multiply(qRotWorld).multiply(qParent);
          m.quaternion.copy(qLocal).multiply(m.userData.baseQuaternion);
        }
      }
    }
    requestRenderRef.current?.();
  }, [overview, openablesProgress, propSim, meshLoadedTick]);

  // 4A. Rebuild Triggers, Props, Cameras & Mirrors (isolated from blinker lightSwitches ticks!)
  useEffect(() => {
    const tGrp = triggersGroupRef.current;
    const pGrp = propsGroupRef.current;
    const cGrp = camerasGroupRef.current;
    if (!tGrp || !pGrp || !cGrp) return;

    clearAndDisposeGroup(tGrp);
    clearAndDisposeGroup(pGrp);
    clearAndDisposeGroup(cGrp);
    pickTargetsRef.current = [];

    tGrp.visible = Boolean(layerVis.triggers);
    pGrp.visible = Boolean(layerVis.props);
    cGrp.visible = Boolean(layerVis.cameras);

    const selUid = selectedItem?.uid || null;
    const isPartShown = (partName) => !visiblePartsSet || visiblePartsSet.has(partName);

    const openablesById = new Map((overview?.openables || []).map((o) => [o.id, o]));
    const applyOpenableToGroup = (grp, openableId) => {
      if (!openableId) return;
      const op = openablesById.get(openableId);
      const frac = Number(openablesProgress?.[openableId]) || 0;
      if (!op || Math.abs(frac) < 0.001) return;
      const angleRad = frac * op.maxAngleDeg * DEG;
      const pv = beamngToThree(op.pivot[0], op.pivot[1], op.pivot[2]);
      const worldPivot = new THREE.Vector3(pv.x, pv.y, pv.z);
      const axRaw = beamngToThree(op.axis[0], op.axis[1], op.axis[2]);
      const axisThree = new THREE.Vector3(axRaw.x, axRaw.y, axRaw.z).normalize();
      const qRotWorld = new THREE.Quaternion().setFromAxisAngle(axisThree, angleRad);
      grp.position.sub(worldPivot).applyQuaternion(qRotWorld).add(worldPivot);
      grp.quaternion.premultiply(qRotWorld);
    };

    // A. Triggers (oriented boxes & spheres)
    for (const trig of overview?.triggers || []) {
      if (!isPartShown(trig.partName) || trig.unresolved || !trig.center) continue;
      const isSel = selUid === trig.uid;
      const g = new THREE.Group();
      const cPos = beamngToThree(trig.center[0], trig.center[1], trig.center[2]);
      g.position.set(cPos.x, cPos.y, cPos.z);

      if (trig.frame && trig.type !== 'sphere') {
        const toT = (a) => {
          const v = beamngToThree(a[0], a[1], a[2]);
          return new THREE.Vector3(v.x, v.y, v.z);
        };
        const axX = toT(trig.frame.X);
        const axY = toT(trig.frame.Y);
        const axZ = toT(trig.frame.Z);
        g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(axX, axY, axZ));
      }

      const hexCol = isSel ? 0x22d3ee : trig.openableId ? 0xf59e0b : 0xfb923c;
      const geo =
        trig.type === 'sphere'
          ? new THREE.SphereGeometry(Math.max(0.02, Math.abs(trig.radius)), 14, 12)
          : new THREE.BoxGeometry(
              Math.max(0.01, Math.abs(trig.size[0])),
              Math.max(0.01, Math.abs(trig.size[2])),
              Math.max(0.01, Math.abs(trig.size[1]))
            );

      const fillMat = new THREE.MeshBasicMaterial({
        color: hexCol,
        transparent: true,
        opacity: isSel ? 0.42 : 0.2,
        depthWrite: false
      });
      const fillMesh = new THREE.Mesh(geo, fillMat);
      fillMesh.userData = { systemItem: trig };
      g.add(fillMesh);
      pickTargetsRef.current.push(fillMesh);

      const wireGeo = new THREE.EdgesGeometry(geo);
      const wireMat = new THREE.LineBasicMaterial({
        color: hexCol,
        transparent: true,
        opacity: isSel ? 1 : 0.85
      });
      g.add(new THREE.LineSegments(wireGeo, wireMat));

      applyOpenableToGroup(g, trig.openableId);
      tGrp.add(g);
    }

    // C. Props (Gauges, Steering Wheel, Pedals)
    for (const pr of overview?.props || []) {
      if (!isPartShown(pr.partName) || pr.unresolved || !pr.origin) continue;
      const isSel = selUid === pr.uid;
      const g = new THREE.Group();
      const posT = beamngToThree(pr.origin[0], pr.origin[1], pr.origin[2]);
      g.position.set(posT.x, posT.y, posT.z);

      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(isSel ? 0.035 : 0.024),
        new THREE.MeshBasicMaterial({ color: isSel ? 0x22d3ee : 0xa78bfa })
      );
      marker.userData = { systemItem: pr };
      g.add(marker);
      pickTargetsRef.current.push(marker);

      const axes = new THREE.AxesHelper(isSel ? 0.16 : 0.09);
      g.add(axes);
      applyOpenableToGroup(g, pr.openableId);
      pGrp.add(g);
    }

    // D. Cameras & Mirrors
    for (const cam of overview?.cameras || []) {
      if (!isPartShown(cam.partName)) continue;
      const isSel = selUid === cam.uid;
      const g = new THREE.Group();
      const posT = beamngToThree(cam.pos[0], cam.pos[1], cam.pos[2]);
      g.position.set(posT.x, posT.y, posT.z);

      const col = isSel ? 0x22d3ee : 0x34d399;
      const camBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.04, 0.08),
        new THREE.MeshBasicMaterial({ color: col })
      );
      camBox.userData = { systemItem: cam };
      g.add(camBox);
      pickTargetsRef.current.push(camBox);

      const flen = 0.35;
      const hw = Math.tan(cam.fov * 0.5 * DEG) * flen;
      const hh = hw * 0.6;
      const fz = -flen; // BeamNG forward (-Y) maps to Three.js -Z
      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-hw, hh, fz),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(hw, hh, fz),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(hw, -hh, fz),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-hw, -hh, fz),
        new THREE.Vector3(-hw, hh, fz),
        new THREE.Vector3(hw, hh, fz),
        new THREE.Vector3(hw, hh, fz),
        new THREE.Vector3(hw, -hh, fz),
        new THREE.Vector3(hw, -hh, fz),
        new THREE.Vector3(-hw, -hh, fz),
        new THREE.Vector3(-hw, -hh, fz),
        new THREE.Vector3(-hw, hh, fz)
      ];
      g.add(
        new THREE.LineSegments(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: col })
        )
      );
      applyOpenableToGroup(g, cam.openableId);
      cGrp.add(g);
    }

    for (const mir of overview?.mirrors || []) {
      if (!isPartShown(mir.partName)) continue;
      const isSel = selUid === mir.uid;
      const posT = beamngToThree(mir.pos[0], mir.pos[1], mir.pos[2]);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.16, 0.06),
        new THREE.MeshBasicMaterial({
          color: isSel ? 0x22d3ee : 0x93c5fd,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.5
        })
      );
      mesh.position.set(posT.x, posT.y, posT.z);
      mesh.userData = { systemItem: mir };
      applyOpenableToGroup(mesh, mir.openableId);
      cGrp.add(mesh);
      pickTargetsRef.current.push(mesh);
    }

    // D2. Hydros, Couplers & Occupants
    for (const hyd of overview?.hydros || []) {
      if (!isPartShown(hyd.partName)) continue;
      const isSel = selUid === hyd.uid;
      const p1T = beamngToThree(hyd.p1[0], hyd.p1[1], hyd.p1[2]);
      const p2T = beamngToThree(hyd.p2[0], hyd.p2[1], hyd.p2[2]);
      const col = isSel ? 0x22d3ee : 0x38bdf8;
      pGrp.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(p1T.x, p1T.y, p1T.z),
            new THREE.Vector3(p2T.x, p2T.y, p2T.z)
          ]),
          new THREE.LineBasicMaterial({ color: col })
        )
      );
      const midT = beamngToThree(hyd.origin[0], hyd.origin[1], hyd.origin[2]);
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(isSel ? 0.032 : 0.022, 10, 8),
        new THREE.MeshBasicMaterial({ color: col })
      );
      marker.position.set(midT.x, midT.y, midT.z);
      marker.userData = { systemItem: hyd };
      pGrp.add(marker);
      pickTargetsRef.current.push(marker);
    }

    for (const cp of overview?.couplers || []) {
      if (!isPartShown(cp.partName)) continue;
      const isSel = selUid === cp.uid;
      const col = isSel ? 0x22d3ee : 0xf472b6;
      const posT = beamngToThree(cp.origin[0], cp.origin[1], cp.origin[2]);
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(isSel ? 0.036 : 0.025),
        new THREE.MeshBasicMaterial({ color: col, wireframe: true })
      );
      marker.position.set(posT.x, posT.y, posT.z);
      marker.userData = { systemItem: cp };
      tGrp.add(marker);
      pickTargetsRef.current.push(marker);
    }

    for (const occ of overview?.occupants || []) {
      if (!isPartShown(occ.partName)) continue;
      const isSel = selUid === occ.uid;
      const col = isSel ? 0x22d3ee : 0x10b981;
      const posT = beamngToThree(occ.origin[0], occ.origin[1], occ.origin[2]);
      const marker = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.22, 0.18),
        new THREE.MeshBasicMaterial({ color: col, wireframe: true })
      );
      marker.position.set(posT.x, posT.y, posT.z);
      marker.userData = { systemItem: occ };
      pGrp.add(marker);
      pickTargetsRef.current.push(marker);
    }

    // E. Pending 3D Placement Target Crosshair Marker (unified click-to-place preview)
    if (pendingPlacement?.posBng) {
      const pt = beamngToThree(
        pendingPlacement.posBng[0],
        pendingPlacement.posBng[1],
        pendingPlacement.posBng[2]
      );
      const pin = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true })
      );
      pin.position.set(pt.x, pt.y, pt.z);
      tGrp.add(pin);
    }
    requestRenderRef.current?.();
  }, [overview, visiblePartsSet, selectedItem, pendingPlacement, layerVis, openablesProgress]);

  // 4B. Lights & Volumetric Cones (SPOTLIGHT / POINTLIGHT / 0.40 Bulbs) — separated so blinker ticks only update lights
  useEffect(() => {
    const lGrp = lightsGroupRef.current;
    if (!lGrp) return;

    clearAndDisposeGroup(lGrp);
    pickLightsRef.current = [];
    lGrp.visible = Boolean(layerVis.lights);

    const selUid = selectedItem?.uid || null;
    const isPartShown = (partName) => !visiblePartsSet || visiblePartsSet.has(partName);
    const openablesById = new Map((overview?.openables || []).map((o) => [o.id, o]));

    for (const lt of overview?.lights || []) {
      if (!isPartShown(lt.partName) || lt.unresolved || !lt.origin) continue;
      const isSel = selUid === lt.uid;
      const isOn = isLightChannelOn(lt.electric || lt.func, lightSwitches, true);
      const g = new THREE.Group();
      const posT = beamngToThree(lt.origin[0], lt.origin[1], lt.origin[2]);
      g.position.set(posT.x, posT.y, posT.z);

      const dirRaw = beamngToThree(lt.dir[0], lt.dir[1], lt.dir[2]);
      const dirThree = new THREE.Vector3(dirRaw.x, dirRaw.y, dirRaw.z).normalize();
      if (dirThree.lengthSq() > 0.001) {
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirThree);
      }

      const rgbColor = new THREE.Color(lt.rgb[0] / 255, lt.rgb[1] / 255, lt.rgb[2] / 255);
      const bulbCol = isSel ? new THREE.Color(0x22d3ee) : rgbColor;

      const bulbGeo = new THREE.SphereGeometry(isOn ? 0.022 : 0.015, 12, 10);
      const bulbMat = new THREE.MeshBasicMaterial({ color: bulbCol });
      g.add(new THREE.Mesh(bulbGeo, bulbMat));

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hitMesh.userData = { systemItem: lt };
      g.add(hitMesh);
      pickLightsRef.current.push(hitMesh);

      if (lt.lightKind !== 'pointlight') {
        const coneLen = isOn ? 0.52 : 0.22;
        const cappedAngleDeg = Math.min(Math.max(Number(lt.outerAngle) || 45, 12), 62);
        const halfAngle = cappedAngleDeg * 0.5 * DEG;
        const coneRad = Math.min(0.45, Math.tan(halfAngle) * coneLen);

        const pts = [];
        const N = 16;
        for (let i = 0; i < N; i++) {
          const a0 = (i / N) * Math.PI * 2;
          const a1 = ((i + 1) / N) * Math.PI * 2;
          pts.push(
            new THREE.Vector3(Math.cos(a0) * coneRad, coneLen, Math.sin(a0) * coneRad),
            new THREE.Vector3(Math.cos(a1) * coneRad, coneLen, Math.sin(a1) * coneRad)
          );
          if (i % 4 === 0) {
            pts.push(
              new THREE.Vector3(0, 0, 0),
              new THREE.Vector3(Math.cos(a0) * coneRad, coneLen, Math.sin(a0) * coneRad)
            );
          }
        }
        const wireCone = new THREE.LineSegments(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: bulbCol,
            transparent: true,
            opacity: isOn ? 0.95 : isSel ? 0.85 : 0.45
          })
        );
        g.add(wireCone);

        const volGeo = new THREE.ConeGeometry(coneRad, coneLen, 20, 1, true);
        volGeo.rotateX(Math.PI);
        volGeo.translate(0, coneLen * 0.5, 0);
        const volMat = new THREE.MeshBasicMaterial({
          color: rgbColor,
          transparent: true,
          opacity: isOn ? 0.24 : isSel ? 0.14 : 0.06,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: isOn ? THREE.AdditiveBlending : THREE.NormalBlending
        });
        g.add(new THREE.Mesh(volGeo, volMat));
      } else {
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(isOn ? 0.18 : 0.08, 12, 10),
          new THREE.MeshBasicMaterial({
            color: rgbColor,
            transparent: true,
            opacity: isOn ? 0.28 : 0.08,
            depthWrite: false
          })
        );
        g.add(halo);
      }

      if (lt.openableId) {
        const op = openablesById.get(lt.openableId);
        const frac = Number(openablesProgress?.[lt.openableId]) || 0;
        if (op && Math.abs(frac) >= 0.001) {
          const angleRad = frac * op.maxAngleDeg * DEG;
          const pv = beamngToThree(op.pivot[0], op.pivot[1], op.pivot[2]);
          const worldPivot = new THREE.Vector3(pv.x, pv.y, pv.z);
          const axRaw = beamngToThree(op.axis[0], op.axis[1], op.axis[2]);
          const axisThree = new THREE.Vector3(axRaw.x, axRaw.y, axRaw.z).normalize();
          const qRotWorld = new THREE.Quaternion().setFromAxisAngle(axisThree, angleRad);
          g.position.sub(worldPivot).applyQuaternion(qRotWorld).add(worldPivot);
          g.quaternion.premultiply(qRotWorld);
        }
      }
      lGrp.add(g);
    }
    requestRenderRef.current?.();
  }, [overview, visiblePartsSet, selectedItem, layerVis.lights, lightSwitches, openablesProgress]);

  // 5. Attach / Detach TransformControls Gizmo for Selected Item
  useEffect(() => {
    const tc = transformControlsRef.current;
    const anchor = gizmoAnchorRef.current;
    if (!tc || !anchor) return;

    const itemBng = selectedItem?.origin || selectedItem?.center || selectedItem?.pos;
    if (
      !selectedItem ||
      !itemBng ||
      gizmoMode === 'off' ||
      selectedItem.kind === 'glowMap' ||
      selectedItem.kind === 'hydro' ||
      selectedItem.kind === 'coupler'
    ) {
      tc.detach();
      tc.visible = false;
      tc.enabled = false;
      return;
    }

    const posT = beamngToThree(itemBng[0], itemBng[1], itemBng[2]);
    anchor.position.set(posT.x, posT.y, posT.z);
    anchor.scale.set(1, 1, 1);
    if (selectedItem.kind === 'trigger' && selectedItem.frame) {
      const toT = (a) => {
        const v = beamngToThree(a[0], a[1], a[2]);
        return new THREE.Vector3(v.x, v.y, v.z).normalize();
      };
      anchor.quaternion.setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(
          toT(selectedItem.frame.X),
          toT(selectedItem.frame.Y),
          toT(selectedItem.frame.Z)
        )
      );
    } else if (
      (selectedItem.kind === 'light' || selectedItem.kind === 'bulb') &&
      selectedItem.dir
    ) {
      const d = beamngToThree(selectedItem.dir[0], selectedItem.dir[1], selectedItem.dir[2]);
      const dirThree = new THREE.Vector3(d.x, d.y, d.z).normalize();
      if (dirThree.lengthSq() > 0.001) {
        anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirThree);
      } else {
        anchor.quaternion.identity();
      }
    } else {
      anchor.quaternion.identity();
    }
    tc.setMode(gizmoMode === 'rotate' ? 'rotate' : gizmoMode === 'scale' ? 'scale' : 'translate');
    tc.attach(anchor);
    tc.visible = true;
    tc.enabled = true;
  }, [selectedItem, gizmoMode]);

  // 6. Camera Focus on Selected Item
  const framePoint = useCallback((bngArr, dist = 1.15) => {
    const cam = cameraRef.current;
    const oc = orbitControlsRef.current;
    if (!cam || !oc || !bngArr) return;
    const pt = beamngToThree(bngArr[0], bngArr[1], bngArr[2]);
    const center = new THREE.Vector3(pt.x, pt.y, pt.z);
    const dir = new THREE.Vector3().subVectors(cam.position, oc.target);
    if (dir.lengthSq() < 0.001) dir.set(0.8, 0.5, -1);
    dir.normalize();
    oc.target.copy(center);
    cam.position.copy(center).addScaledVector(dir, dist);
    cam.updateProjectionMatrix();
    oc.update();
    requestRenderRef.current?.();
  }, []);

  useEffect(() => {
    if (!focusTrigger?.seq) return;
    const pt =
      focusTrigger.pos || selectedItem?.origin || selectedItem?.pos || selectedItem?.center;
    if (pt) framePoint(pt, selectedItem?.kind === 'light' ? 1.5 : 1.0);
  }, [focusTrigger?.seq, selectedItem, framePoint]);

  const handleSetCameraPreset = (preset) => {
    const cam = cameraRef.current;
    const oc = orbitControlsRef.current;
    if (!cam || !oc) return;
    setViewPreset(preset);
    const t = oc.target.clone();
    const d = Math.max(2.2, cam.position.distanceTo(t));
    if (preset === 'top') cam.position.set(t.x, t.y + d, t.z + 0.01);
    else if (preset === 'front') cam.position.set(t.x, t.y + 0.25, t.z - d);
    else if (preset === 'side') cam.position.set(t.x + d, t.y + 0.25, t.z);
    else cam.position.set(t.x + d * 0.68, t.y + d * 0.45, t.z - d * 0.72);
    oc.update();
    requestRenderRef.current?.();
  };

  const effectiveTriggerActions = useMemo(
    () => irToInteractionGroups(targetParts?.__ir || null, TRIGGER_ACTIONS),
    [targetParts]
  );

  return (
    <div className="mech-viewport-root">
      {/* Top Viewport Strip: Layer Toggles (Center) | Solo + PC Config + Shaded/Flat Cycle (Right) */}
      <div className="mech-viewport-toolbar sys-vp-toolbar">
        <div className="mech-vp-group sys-vp-left" />

        <div
          className="mech-vp-group sys-vp-layers-group"
          role="group"
          aria-label="3D layer visibility"
        >
          {[
            { id: 'triggers', label: 'Triggers', dot: '#f59e0b' },
            { id: 'lights', label: 'Lights', dot: '#fde047' },
            { id: 'props', label: 'Props', dot: '#a78bfa' },
            { id: 'cameras', label: 'Cams', dot: '#34d399' },
            { id: 'meshes', label: 'Mesh', dot: '#94a3b8' }
          ].map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={Boolean(layerVis[l.id])}
              className={`vp-layer-toggle ${layerVis[l.id] ? 'is-on' : ''}`}
              onClick={() => onToggleLayerVis?.(l.id)}
            >
              <span className="vp-layer-dot" style={{ background: l.dot }} />
              <span>{l.label}</span>
            </button>
          ))}
        </div>

        <div className="mech-vp-group sys-vp-right">
          {(selectedItem?.partName || soloSelectedPart) && (
            <button
              type="button"
              aria-pressed={Boolean(soloSelectedPart)}
              className={`vp-solo-btn ${soloSelectedPart ? 'is-active' : ''}`}
              onClick={() => onToggleSoloSelectedPart?.()}
              title={
                selectedItem?.partName
                  ? `Isolate only ${selectedItem.partName} in 3D`
                  : 'Exit Solo Part view'
              }
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <circle cx="12" cy="12" r="8" />
                <circle cx="12" cy="12" r="2.5" fill="currentColor" />
              </svg>
              <span>
                {soloSelectedPart ? `Solo: ${selectedItem?.partName || 'Part'}` : 'Solo Part'}
              </span>
            </button>
          )}

          {onSelectConfigFile && (
            <div className="sys-vp-config-wrap" title="Select .pc vehicle configuration">
              <CustomSelect
                compact
                value={activeConfigFile || '__default_slots__'}
                onChange={(val) => onSelectConfigFile(val)}
              >
                <option value="__default_slots__">Default Root Slots</option>
                {(configurations || []).map((c) =>
                  c?.fileName ? (
                    <option key={c.fileName} value={c.fileName}>
                      {c.configurationName ? `${c.configurationName} (${c.fileName})` : c.fileName}
                    </option>
                  ) : null
                )}
              </CustomSelect>
            </div>
          )}

          <button
            type="button"
            className={`sys-vp-view-cycle-btn ${meshRenderMode === 'shaded' ? 'is-shaded' : 'is-flat'}`}
            onClick={() =>
              onChangeMeshRenderMode?.(meshRenderMode === 'shaded' ? 'flat' : 'shaded')
            }
            title={`Shading Mode: ${meshRenderMode === 'shaded' ? 'Shaded' : 'Flat'} (Click to toggle)`}
            aria-label="Toggle shaded or flat view"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill={meshRenderMode === 'shaded' ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2 3 7v10l9 5 9-5V7z" />
              <path d="M3 7l9 5 9-5" stroke="currentColor" fill="none" />
              <path d="M12 12v10" stroke="currentColor" fill="none" />
            </svg>
            <span>{meshRenderMode === 'shaded' ? 'Shaded' : 'Flat'}</span>
          </button>
          {!beamngFolder && (
            <span
              className="ws-metric-chip warn"
              title="BeamNG.drive game folder is not set in Settings — common/ tires, wheels, and lightbars will not load"
            >
              No common/ linked
            </span>
          )}
        </div>
      </div>

      {/* Three.js Canvas Host + Floating Vertical 3D Tool Shelf */}
      <div className="mech-vp-canvas-host" ref={containerRef}>
        <div className="blender-tool-shelf" style={{ top: 10, right: 10 }}>
          <button
            type="button"
            className={`blender-tool-btn ${toolMode === 'select' ? 'active' : ''}`}
            onClick={() => onChangeToolMode?.('select')}
            title="Select & Animate (Shift+Click openables)"
          >
            <SelectIcon size={17} />
            <span className="tool-tooltip">Select (W)</span>
          </button>

          <div className="blender-tool-divider" />

          <button
            type="button"
            className={`blender-tool-btn ${toolMode === 'place_trigger' ? 'active' : ''}`}
            onClick={() =>
              onChangeToolMode?.(toolMode === 'place_trigger' ? 'select' : 'place_trigger')
            }
            title="Click on vehicle mesh to place a Trigger hitbox"
          >
            <CubeIcon size={16} />
            <span className="tool-tooltip">+ Trigger</span>
          </button>
          <button
            type="button"
            className={`blender-tool-btn ${toolMode === 'place_light' ? 'active' : ''}`}
            onClick={() =>
              onChangeToolMode?.(toolMode === 'place_light' ? 'select' : 'place_light')
            }
            title="Click on vehicle mesh to place a Spotlight Cone"
          >
            <LightConeToolIcon size={16} />
            <span className="tool-tooltip">+ Light Cone</span>
          </button>
          <button
            type="button"
            className={`blender-tool-btn ${toolMode === 'place_prop' ? 'active' : ''}`}
            onClick={() => onChangeToolMode?.(toolMode === 'place_prop' ? 'select' : 'place_prop')}
            title="Click on vehicle mesh to place a Prop"
          >
            <SlidersIcon size={16} />
            <span className="tool-tooltip">+ Prop</span>
          </button>
          <button
            type="button"
            className={`blender-tool-btn ${toolMode === 'place_camera' ? 'active' : ''}`}
            onClick={() =>
              onChangeToolMode?.(toolMode === 'place_camera' ? 'select' : 'place_camera')
            }
            title="Click in 3D to place an Internal Camera"
          >
            <FocusIcon size={16} />
            <span className="tool-tooltip">+ Camera</span>
          </button>

          <div className="blender-tool-divider" />

          <button
            type="button"
            className={`blender-tool-btn ${gizmoMode === 'translate' ? 'active' : ''}`}
            onClick={() => onChangeGizmoMode?.(gizmoMode === 'translate' ? 'off' : 'translate')}
            title="3D Move Gizmo (toggle)"
          >
            <TranslateGizmoIcon size={16} />
            <span className="tool-tooltip">Move Gizmo</span>
          </button>
          <button
            type="button"
            className={`blender-tool-btn ${gizmoMode === 'rotate' ? 'active' : ''}`}
            onClick={() => onChangeGizmoMode?.(gizmoMode === 'rotate' ? 'off' : 'rotate')}
            title="3D Rotate Gizmo (toggle)"
          >
            <RotateGizmoIcon size={16} />
            <span className="tool-tooltip">Rotate Gizmo</span>
          </button>
          <button
            type="button"
            className={`blender-tool-btn ${gizmoMode === 'scale' ? 'active' : ''}`}
            onClick={() => onChangeGizmoMode?.(gizmoMode === 'scale' ? 'off' : 'scale')}
            title="3D Scale Gizmo — resize trigger box/sphere or light cone (toggle)"
          >
            <CubeIcon size={15} />
            <span className="tool-tooltip">Scale Gizmo</span>
          </button>

          {(onInsertPlacerSections || onOpenSystemPlacerModal) && (
            <>
              <div className="blender-tool-divider" />
              <button
                type="button"
                className={`blender-tool-btn ${toolMode === 'place_040' ? 'active' : ''}`}
                onClick={() =>
                  onChangeToolMode?.(toolMode === 'place_040' ? 'select' : 'place_040')
                }
                title="0.40 Placers (Triggers2 / Modular Bulbs / Occupants)"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <path d="M17.5 14v7M14 17.5h7" />
                </svg>
                <span className="tool-tooltip">0.40 Placers</span>
              </button>
            </>
          )}

          {selectedItem?.__meta?.range && onDeleteItem && (
            <>
              <div className="blender-tool-divider" />
              <button
                type="button"
                className="blender-tool-btn delete-tool-btn can-delete"
                onClick={() => onDeleteItem(selectedItem)}
                title={`Delete selected ${selectedItem.kind}`}
              >
                <TrashIcon size={15} />
                <span className="tool-tooltip">Delete</span>
              </button>
            </>
          )}
        </div>

        {toolMode !== 'select' && (
          <div
            className="sys-vp-place-popover"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClearPendingPlacement?.();
                onChangeToolMode?.('select');
              }
            }}
          >
            <div className="sys-vp-place-header">
              <span className="sys-vp-place-title">
                {toolMode === 'place_040'
                  ? '0.40 Placers'
                  : toolMode === 'place_trigger'
                    ? 'Place Trigger'
                    : toolMode === 'place_light'
                      ? 'Place Light / Bulb'
                      : toolMode === 'place_prop'
                        ? 'Place Prop / Gauge'
                        : 'Place Internal Camera'}
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon={<CloseIcon size={10} />}
                onClick={() => {
                  onClearPendingPlacement?.();
                  onChangeToolMode?.('select');
                }}
              >
                Done
              </Button>
            </div>

            {toolMode === 'place_light' && (
              <div className="sys-vp-place-kind-row" role="group" aria-label="Light placement kind">
                {[
                  { id: 'bulb', label: '0.40 Bulb (slots2)' },
                  { id: 'spotlight', label: 'Spotlight (props)' }
                ].map((opt) => (
                  <Button
                    key={opt.id}
                    variant="ghost"
                    size="sm"
                    active={placeLightKind === opt.id}
                    aria-pressed={placeLightKind === opt.id}
                    style={{ flex: 1 }}
                    onClick={() => {
                      setPlaceLightKind(opt.id);
                      setPlaceId(opt.id === 'spotlight' ? 'headlight_cone' : 'custom_bulb_L');
                    }}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            )}

            <CustomSelect
              value={placeTargetPart || overview?.partNames?.[0] || 'main'}
              onChange={(val) => setPlaceTargetPart(val)}
              title="Target JBeam Part"
              options={(overview?.partNames?.length ? overview.partNames : ['main']).map((pn) => ({
                value: pn,
                label: pn
              }))}
            />

            <Input
              type="text"
              size="sm"
              mono
              value={placeId}
              onChange={(e) => setPlaceId(e.target.value)}
              placeholder={
                toolMode === 'place_prop' ? 'Mesh name (e.g. steeringwheel)' : 'ID / Name'
              }
              aria-label="Placed item ID or mesh name"
            />

            {toolMode === 'place_trigger' && (
              <>
                <CustomSelect
                  value={placeTriggerShape}
                  onChange={(val) => setPlaceTriggerShape(val)}
                  options={[
                    { value: 'box', label: 'Box' },
                    { value: 'sphere', label: 'Sphere' }
                  ]}
                  aria-label="Trigger shape"
                />
                <CustomSelect value={placeAction} onChange={(val) => setPlaceAction(val)}>
                  {effectiveTriggerActions.map((grp) => (
                    <optgroup key={grp.group} label={grp.group}>
                      {grp.actions.map((act) => (
                        <option key={act.id} value={act.id}>
                          {act.label} ({act.id})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </CustomSelect>
              </>
            )}

            {toolMode === 'place_040' && (
              <>
                <div className="sys-040-tabs" role="tablist">
                  {[
                    { id: 'triggers', label: 'Triggers2' },
                    { id: 'bulbs', label: 'Bulb' },
                    { id: 'occupants', label: 'Seat' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={placerTab === t.id}
                      className={`sys-040-tab ${placerTab === t.id ? 'is-active' : ''}`}
                      onClick={() => setPlacerTab(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <Input
                  size="sm"
                  value={placeId}
                  onChange={(e) => setPlaceId(e.target.value)}
                  placeholder={
                    placerTab === 'triggers'
                      ? 'door_FL'
                      : placerTab === 'bulbs'
                        ? 'veh_headlight_low_L_bulb'
                        : 'veh_seat_FL_occupant'
                  }
                />
                {placerTab === 'triggers' && (
                  <CustomSelect value={placeAction} onChange={(val) => setPlaceAction(val)}>
                    {TRIGGER_ACTIONS.map((grp) => (
                      <optgroup key={grp.group} label={grp.group}>
                        {grp.actions.map((act) => (
                          <option key={act.id} value={act.id}>
                            {act.label} ({act.id})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </CustomSelect>
                )}
                {placerTab === 'bulbs' && (
                  <CustomSelect
                    value={placeBulbType}
                    onChange={(val) => setPlaceBulbType(val)}
                    options={BULB_TYPES.map((b) => ({ value: b.id, label: `${b.use} (${b.id})` }))}
                  />
                )}
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 11,
                    color: '#9ba5b4'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={placerMirror}
                    onChange={(e) => setPlacerMirror(e.target.checked)}
                  />
                  <span>Add X-mirror twin</span>
                </label>
              </>
            )}

            {toolMode === 'place_light' && (
              <>
                <CustomSelect
                  value={placeElectric}
                  onChange={(val) => setPlaceElectric(val)}
                  options={COMMON_ELECTRICS.map((el) => ({ value: el, label: el }))}
                />
                {placeLightKind === 'bulb' && (
                  <CustomSelect
                    value={placeBulbType}
                    onChange={(val) => setPlaceBulbType(val)}
                    options={BULB_TYPES.map((b) => ({ value: b.id, label: `${b.use} (${b.id})` }))}
                  />
                )}
              </>
            )}

            <div className="sys-vp-place-hint">
              {Array.isArray(pendingPlacement?.posBng) && pendingPlacement.posBng.length >= 3 ? (
                <strong title={`Nearest nodes: ${pendingPlacement.nearestNodes?.join(', ')}`}>
                  Picked: [
                  {pendingPlacement.posBng.map((n) => (Number(n) || 0).toFixed(2)).join(', ')}] ·{' '}
                  {pendingPlacement.nearestNodes?.[0]}
                </strong>
              ) : (
                <span>
                  Click vehicle in 3D to pick position (<strong>Shift+Click</strong> places
                  immediately)
                </span>
              )}
            </div>

            {(onCreateSystemItem || (toolMode === 'place_040' && onInsertPlacerSections)) && (
              <div className="sys-vp-place-footer">
                {pendingPlacement && (
                  <Button variant="ghost" size="sm" onClick={() => onClearPendingPlacement?.()}>
                    Clear Pick
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={async () => {
                    if (toolMode === 'place_040' && onInsertPlacerSections) {
                      const posArr =
                        Array.isArray(pendingPlacement?.posBng) &&
                        pendingPlacement.posBng.length >= 3
                          ? pendingPlacement.posBng.map((n) => Number(n) || 0)
                          : [0.7, -0.2, 0.75];
                      const posObj = { x: posArr[0], y: posArr[1], z: posArr[2] };
                      const idVal =
                        placeId.trim() ||
                        (placerTab === 'triggers'
                          ? 'door_FL'
                          : placerTab === 'bulbs'
                            ? 'veh_headlight_low_L_bulb'
                            : 'veh_seat_FL_occupant');
                      const batches = [];
                      if (placerTab === 'triggers') {
                        const tRows = [
                          triggerRow({
                            id: idVal,
                            type: placeTriggerShape,
                            pos: posObj,
                            size: { x: 0.14, y: 0.1, z: 0.1 }
                          })
                        ];
                        const lRows = [
                          ...triggerLinkRows({ triggerId: idVal, action: placeAction })
                        ];
                        if (placerMirror) {
                          tRows.push(
                            triggerRow({
                              id: `${idVal}_R`,
                              type: placeTriggerShape,
                              pos: { ...posObj, x: -posObj.x },
                              size: { x: 0.14, y: 0.1, z: 0.1 }
                            })
                          );
                          lRows.push(
                            ...triggerLinkRows({ triggerId: `${idVal}_R`, action: placeAction })
                          );
                        }
                        batches.push({ sectionName: 'triggers2', rows: tRows });
                        batches.push({ sectionName: 'triggerEventLinks2', rows: lRows });
                        if (needsActionsEnabled(placeAction)) {
                          batches.push({
                            sectionName: 'actionsEnabled',
                            rows: [{ id: placeAction }]
                          });
                        }
                      } else if (placerTab === 'bulbs') {
                        const rows = [
                          bulbSlotRow({ slotName: idVal, bulbType: placeBulbType, pos: posObj })
                        ];
                        if (placerMirror) {
                          rows.push(
                            bulbSlotRow({
                              slotName: `${idVal}_R`,
                              bulbType: placeBulbType,
                              pos: { ...posObj, x: -posObj.x }
                            })
                          );
                        }
                        batches.push({ sectionName: 'slots2', rows });
                      } else {
                        batches.push({
                          sectionName: 'slots2',
                          rows: [occupantSlotRow({ slotName: idVal, pos: posObj })]
                        });
                      }
                      onInsertPlacerSections(batches);
                      onClearPendingPlacement?.();
                      onChangeToolMode?.('select');
                      return;
                    }
                    const resolvedKind =
                      toolMode === 'place_trigger'
                        ? 'trigger'
                        : toolMode === 'place_light'
                          ? placeLightKind
                          : toolMode === 'place_camera'
                            ? 'camera'
                            : 'prop';
                    const ok = await onCreateSystemItem({
                      kind: resolvedKind,
                      partName: placeTargetPart || overview?.partNames?.[0] || 'main',
                      id: placeId.trim() || 'custom_item',
                      shape: placeTriggerShape,
                      action: placeAction,
                      electric: placeElectric,
                      bulb: placeBulbType,
                      posBng: pendingPlacement?.posBng || null,
                      nearestNodes: pendingPlacement?.nearestNodes || null
                    });
                    if (ok) {
                      onClearPendingPlacement?.();
                      onChangeToolMode?.('select');
                    }
                  }}
                >
                  Insert
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mech-vp-gizmo-wrap">
        <BlenderOrientationGizmo
          cameraRef={cameraRef}
          orbitControlsRef={orbitControlsRef}
          onSetPreset={handleSetCameraPreset}
          onFit={() => framePoint([0, 0, 0.7], 3.2)}
          viewPreset={viewPreset}
          isPanMode={isPanMode}
          onTogglePan={() => setIsPanMode((prev) => !prev)}
        />
      </div>

      {hoveredTrigger && toolMode === 'select' && (
        <div
          className="sys-vp-hover-tip"
          style={{
            position: 'absolute',
            left: Math.min(Math.max(12, hoveredTrigger.x + 14), 560),
            top: Math.max(44, hoveredTrigger.y - 14),
            zIndex: 40,
            pointerEvents: 'none',
            border: '1px solid var(--color-state-warning-border)',
            borderRadius: 'var(--radius-md)',
            padding: '4px 8px',
            fontSize: 'var(--text-xs)',
            boxShadow: 'var(--shadow-md)',
            whiteSpace: 'nowrap'
          }}
        >
          <strong className="sys-vp-hover-title">{hoveredTrigger.label}</strong>
          <span className="sys-vp-hover-sub">
            {' '}
            · Shift+Click or Double-Click: {hoveredTrigger.actionLabel}
          </span>
        </div>
      )}
    </div>
  );
}
