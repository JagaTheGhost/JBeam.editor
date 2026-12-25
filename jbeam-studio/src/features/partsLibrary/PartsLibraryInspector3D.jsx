/**
 * JBeam Studio - Parts Library Single Live 3D Inspector
 *
 * Mounts ONE shared Three.js WebGL context with a part-centered TransformControls
 * gizmo (Move / Rotate / Scale), PBR vs Flat vs Wireframe shading modes,
 * JBeam overlay, and "On My Vehicle" ghosted active-mod reference.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { beamngToThree, threeToBeamng } from '../viewport/coordinateUtils.js';
import { clearAndDisposeGroup } from '../viewport/disposeUtils.js';
import { buildNodesGroup } from '../viewport/visualizers/nodeVisualizer.js';
import { buildBeamsGroup } from '../viewport/visualizers/beamVisualizer.js';
import { VIEWPORT_BG_PRESETS } from '../viewport/viewportConstants.js';
import { loadAppSettings } from '../../utils/appSettings.js';
import { buildPartPreviewGroup } from './partSnapshotter.js';
import { Button, EmptyState, Spinner } from '../../components/ui';
import BlenderOrientationGizmo from '../viewport/BlenderOrientationGizmo.jsx';
import { CompassIcon, EyeOffIcon, ReloadIcon, SnapIcon } from '../../components/Icons.jsx';

function MoveToolIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 1.5v13M1.5 8h13M8 1.5L6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RotateToolIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M13 8a5 5 0 1 1-1.46-3.54M13 2.5v2.75h-2.75"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ScaleToolIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

export function PartsLibraryInspector3D({
  isActive = true,
  part,
  payload,
  loading,
  offset = { x: 0, y: 0, z: 0 },
  rotation = { x: 0, y: 0, z: 0 },
  scale = { x: 1, y: 1, z: 1 },
  onChangeTransform = null,
  activeVehicleRef = null,
  viewportBg = 'editorGray'
}) {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const containerRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const orbitRef = useRef(null);
  const tcRef = useRef(null);
  const partRootRef = useRef(null);
  const donorGroupRef = useRef(null);
  const jbeamGroupRef = useRef(null);
  const ghostGroupRef = useRef(null);
  const baseCenterThreeRef = useRef(new THREE.Vector3(0, 0, 0));

  const onChangeTransformRef = useRef(onChangeTransform);
  onChangeTransformRef.current = onChangeTransform;

  const [meshMode, setMeshMode] = useState('pbr'); // 'pbr' | 'flat' | 'wireframe' | 'hidden'
  const [showJBeam, setShowJBeam] = useState(true);
  const [showGhostMod, setShowGhostMod] = useState(Boolean(activeVehicleRef?.nodes?.length));
  const [gizmoMode, setGizmoMode] = useState('translate'); // 'translate' | 'rotate' | 'scale' | 'off'
  const [gizmoSpace, setGizmoSpace] = useState('local'); // 'local' | 'world'
  const [snapStep, setSnapStep] = useState(0.05); // 0 | 0.05 | 0.01
  const [boundsSize, setBoundsSize] = useState(null);
  const [webglError, setWebglError] = useState(null);

  const frameCameraOnPart = useCallback(() => {
    const root = partRootRef.current;
    const camera = cameraRef.current;
    const orbit = orbitRef.current;
    if (!root || !camera || !orbit) return;

    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.4);
    orbit.target.copy(center);
    camera.position.set(center.x + maxDim * 1.6, center.y + maxDim * 1.1, center.z + maxDim * 1.6);
    orbit.update();
  }, []);

  // Initialize single WebGLRenderer + OrbitControls + TransformControls
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const appCfg = loadAppSettings();
    const dprCap = Number(appCfg.viewportPixelRatioCap) || 2;
    const toneMode = appCfg.viewportToneMapping || 'aces';

    let renderer = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: appCfg.viewportAntialias !== false,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      console.warn('[PartsLibraryInspector3D] WebGLRenderer init failed:', err);
      setWebglError(err?.message || 'WebGL context could not be created.');
      return undefined;
    }
    setWebglError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping =
      toneMode === 'none'
        ? THREE.NoToneMapping
        : toneMode === 'neutral'
          ? THREE.ReinhardToneMapping
          : THREE.AgXToneMapping;
    renderer.toneMappingExposure = toneMode === 'none' ? 1.0 : 1.15;
    renderer.setSize(container.clientWidth || 380, container.clientHeight || 360);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    const bgHex = VIEWPORT_BG_PRESETS.editorGray?.bg || '#1a1d24';
    scene.background = new THREE.Color(bgHex);
    sceneRef.current = scene;

    // Studio IBL environment so PBR metallic & .dds materials reflect realistic studio lighting
    // In Three.js r160, RoomEnvironment defaults its ceiling PointLight to intensity=5 unless _useLegacyLights=false
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment({ _useLegacyLights: false });
    const envTarget = pmrem.fromScene(envScene, 0.04);
    envScene.dispose();
    pmrem.dispose();
    scene.environment = envTarget.texture;

    const grid = new THREE.GridHelper(10, 20, 0x3b4252, 0x2a2f3a);
    scene.add(grid);

    scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x2b303c, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 0.65);
    key.position.set(5, 8, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xa3c4ff, 0.35);
    fill.position.set(-5, 3, -5);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 0.25);
    rim.position.set(0, -4, 4);
    scene.add(rim);

    const ghostGroup = new THREE.Group();
    const partRoot = new THREE.Group();
    const donorGroup = new THREE.Group();
    const jbeamGroup = new THREE.Group();
    partRoot.add(donorGroup);
    partRoot.add(jbeamGroup);
    scene.add(ghostGroup);
    scene.add(partRoot);
    ghostGroupRef.current = ghostGroup;
    partRootRef.current = partRoot;
    donorGroupRef.current = donorGroup;
    jbeamGroupRef.current = jbeamGroup;

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 380) / (container.clientHeight || 360),
      0.05,
      500
    );
    camera.position.set(2.4, 1.5, 2.4);
    cameraRef.current = camera;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbitRef.current = orbit;

    const tc = new TransformControls(camera, renderer.domElement);
    tc.setMode('translate');
    tc.setSpace('local');
    tc.setSize(0.95);
    const tcHelper = tc.getHelper ? tc.getHelper() : tc;
    scene.add(tcHelper);
    tcRef.current = tc;

    tc.addEventListener('dragging-changed', (ev) => {
      orbit.enabled = !ev.value;
    });

    tc.addEventListener('objectChange', () => {
      if (!onChangeTransformRef.current) return;
      const base = baseCenterThreeRef.current;
      const deltaThreeX = partRoot.position.x - base.x;
      const deltaThreeY = partRoot.position.y - base.y;
      const deltaThreeZ = partRoot.position.z - base.z;
      const [bx, by, bz] = threeToBeamng(deltaThreeX, deltaThreeY, deltaThreeZ);

      onChangeTransformRef.current({
        offset: { x: round3(bx), y: round3(by), z: round3(bz) },
        rotation: {
          x: round3(partRoot.rotation.x * RAD2DEG),
          y: round3(partRoot.rotation.y * RAD2DEG),
          z: round3(partRoot.rotation.z * RAD2DEG)
        },
        scale: {
          x: round3(partRoot.scale.x),
          y: round3(partRoot.scale.y),
          z: round3(partRoot.scale.z)
        }
      });
    });

    let rafId = 0;
    const animate = () => {
      if (!isActiveRef.current) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      orbit.update();
      renderer.render(scene, camera);
    };
    const resumeLoop = () => {
      if (!rafId && isActiveRef.current) {
        rafId = requestAnimationFrame(animate);
      }
    };
    container._resumePartsInspectorLoop = resumeLoop;
    if (isActiveRef.current) animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(10, container.clientWidth);
      const h = Math.max(10, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      delete container._resumePartsInspectorLoop;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      tc.detach();
      tc.dispose?.();
      orbit.dispose();
      clearAndDisposeGroup(donorGroup);
      clearAndDisposeGroup(jbeamGroup);
      clearAndDisposeGroup(ghostGroup);
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      rendererRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Resume animation loop when Parts Library tab becomes active again
  useEffect(() => {
    if (isActive) {
      containerRef.current?._resumePartsInspectorLoop?.();
    }
  }, [isActive]);

  // Update background when preset changes
  useEffect(() => {
    if (!sceneRef.current) return;
    const bgHex = VIEWPORT_BG_PRESETS[viewportBg]?.bg || '#1a1d24';
    sceneRef.current.background = new THREE.Color(bgHex);
  }, [viewportBg]);

  // Update TransformControls mode, space, snap & visibility
  useEffect(() => {
    const tc = tcRef.current;
    const partRoot = partRootRef.current;
    if (!tc || !partRoot) return;
    tc.setTranslationSnap(snapStep > 0 ? snapStep : null);
    tc.setRotationSnap(snapStep > 0 ? (15 * Math.PI) / 180 : null);
    tc.setScaleSnap(snapStep > 0 ? 0.05 : null);
    tc.setSpace(gizmoSpace);

    if (gizmoMode !== 'off' && part && payload) {
      tc.setMode(gizmoMode);
      tc.attach(partRoot);
      tc.visible = true;
      tc.enabled = true;
    } else {
      tc.detach();
      tc.visible = false;
      tc.enabled = false;
    }
  }, [gizmoMode, gizmoSpace, snapStep, part, payload]);

  // Rebuild donor mesh & JBeam overlay ONLY when payload/part changes (never on shading mode switch)
  useEffect(() => {
    const donorGroup = donorGroupRef.current;
    const jbeamGroup = jbeamGroupRef.current;
    const partRoot = partRootRef.current;
    if (!donorGroup || !jbeamGroup || !partRoot) return;

    clearAndDisposeGroup(donorGroup);
    clearAndDisposeGroup(jbeamGroup);
    donorGroup.position.set(0, 0, 0);
    jbeamGroup.position.set(0, 0, 0);
    baseCenterThreeRef.current.set(0, 0, 0);

    if (!payload || !part) {
      setBoundsSize(null);
      return;
    }

    // Temporarily reset partRoot transform while computing un-rotated local bounding box
    const prevPos = partRoot.position.clone();
    const prevRot = partRoot.rotation.clone();
    const prevScale = partRoot.scale.clone();
    partRoot.position.set(0, 0, 0);
    partRoot.rotation.set(0, 0, 0);
    partRoot.scale.set(1, 1, 1);
    partRoot.updateMatrixWorld(true);

    const meshNames =
      Array.isArray(payload.resolvedFlexbodyMeshes) && payload.resolvedFlexbodyMeshes.length > 0
        ? payload.resolvedFlexbodyMeshes
        : part.flexbodyMeshes;
    const meshPreview = buildPartPreviewGroup(payload, meshNames, {
      renderStyle: 'pbr',
      renderer: rendererRef.current
    });
    donorGroup.add(meshPreview);

    const jbeamPartsMap =
      payload.subtreeParts && Object.keys(payload.subtreeParts).length > 0
        ? payload.subtreeParts
        : payload.partData
          ? { [part?.partKey || 'part']: payload.partData }
          : {};

    const nodesDict = {};
    const beamsDict = {};
    let beamIdx = 0;

    for (const [pKey, pObj] of Object.entries(jbeamPartsMap)) {
      const rawNodes = Array.isArray(pObj?.nodes) ? pObj.nodes.slice(1) : [];
      let curNodeProps = {};
      for (const row of rawNodes) {
        if (row && typeof row === 'object' && !Array.isArray(row)) {
          curNodeProps = { ...curNodeProps, ...row };
          continue;
        }
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        const x = Number(row[1]);
        const y = Number(row[2]);
        const z = Number(row[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          const inlineProps = row[4] && typeof row[4] === 'object' ? row[4] : {};
          nodesDict[row[0]] = {
            ...curNodeProps,
            ...inlineProps,
            pos: [x, y, z],
            __partName: pKey
          };
        }
      }

      const rawBeams = Array.isArray(pObj?.beams) ? pObj.beams.slice(1) : [];
      let curBeamProps = {};
      for (const row of rawBeams) {
        if (row && typeof row === 'object' && !Array.isArray(row)) {
          curBeamProps = { ...curBeamProps, ...row };
          continue;
        }
        if (!Array.isArray(row) || row.length < 2) continue;
        const inlineProps = row[2] && typeof row[2] === 'object' ? row[2] : {};
        beamsDict[`${row[0]}__${row[1]}__${beamIdx++}`] = {
          ...curBeamProps,
          ...inlineProps,
          'id1:': row[0],
          'id2:': row[1],
          __partName: pKey
        };
      }
    }

    if (Object.keys(nodesDict).length > 0) {
      jbeamGroup.add(
        buildNodesGroup(nodesDict, null, 'type', null, null, 'ghost', null, { nodeScale: 0.75 })
      );
      if (Object.keys(beamsDict).length > 0) {
        const vpW = containerRef.current?.clientWidth || 640;
        const vpH = containerRef.current?.clientHeight || 420;
        jbeamGroup.add(
          buildBeamsGroup(beamsDict, nodesDict, null, 'type', {}, 'ghost', null, null, {
            viewportResolution: [vpW, vpH]
          })
        );
      }
    }

    // Center gizmo pivot on the part's actual bounding box center
    const box = new THREE.Box3().setFromObject(donorGroup);
    if (box.isEmpty()) box.setFromObject(jbeamGroup);
    if (!box.isEmpty()) {
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      baseCenterThreeRef.current.copy(center);
      donorGroup.position.copy(center).negate();
      jbeamGroup.position.copy(center).negate();
      partRoot.position.copy(center);
      setBoundsSize({
        w: round3(size.x),
        h: round3(size.y),
        l: round3(size.z)
      });
    } else {
      partRoot.position.copy(prevPos);
      partRoot.rotation.copy(prevRot);
      partRoot.scale.copy(prevScale);
      setBoundsSize(null);
    }

    frameCameraOnPart();
  }, [payload, part, frameCameraOnPart]);

  // Swap shading style (PBR / Flat / Wireframe) in-place without moving gizmo or camera
  useEffect(() => {
    const donorGroup = donorGroupRef.current;
    if (!donorGroup) return;

    donorGroup.traverse((obj) => {
      if (!obj.isMesh) return;
      if (!obj.userData.pbrMaterial) {
        obj.userData.pbrMaterial = obj.material;
      }
      if (meshMode === 'pbr') {
        obj.material = obj.userData.pbrMaterial;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) if (m) m.wireframe = false;
      } else if (meshMode === 'wireframe') {
        obj.material = obj.userData.pbrMaterial;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) if (m) m.wireframe = true;
      } else if (meshMode === 'flat') {
        if (!obj.userData.flatMaterial) {
          obj.userData.flatMaterial = new THREE.MeshLambertMaterial({
            color: 0x9aa4b2,
            side: THREE.DoubleSide
          });
        }
        obj.material = obj.userData.flatMaterial;
      }
    });
  }, [meshMode, payload, part]);

  // Apply live alignment offset, rotation, scale & visibility toggles
  useEffect(() => {
    const threeOffset = beamngToThree(
      Number(offset?.x) || 0,
      Number(offset?.y) || 0,
      Number(offset?.z) || 0
    );
    if (partRootRef.current) {
      const base = baseCenterThreeRef.current;
      partRootRef.current.position.set(
        base.x + threeOffset.x,
        base.y + threeOffset.y,
        base.z + threeOffset.z
      );
      partRootRef.current.rotation.set(
        (Number(rotation?.x) || 0) * DEG2RAD,
        (Number(rotation?.y) || 0) * DEG2RAD,
        (Number(rotation?.z) || 0) * DEG2RAD
      );
      partRootRef.current.scale.set(
        Number(scale?.x) || 1,
        Number(scale?.y) || 1,
        Number(scale?.z) || 1
      );
    }
    if (donorGroupRef.current) {
      donorGroupRef.current.visible = meshMode !== 'hidden';
    }
    if (jbeamGroupRef.current) {
      jbeamGroupRef.current.visible = showJBeam;
    }
  }, [offset, rotation, scale, meshMode, showJBeam]);

  // Render ghosted active vehicle mod reference when enabled
  useEffect(() => {
    const ghostGroup = ghostGroupRef.current;
    if (!ghostGroup) return;
    clearAndDisposeGroup(ghostGroup);

    if (!showGhostMod || !activeVehicleRef?.nodes?.length) return;

    const nodesMap = new Map();
    for (const n of activeVehicleRef.nodes) {
      if (!n?.id) continue;
      const v = beamngToThree(Number(n.x) || 0, Number(n.y) || 0, Number(n.z) || 0);
      nodesMap.set(n.id, v);
    }

    const linePositions = [];
    for (const b of activeVehicleRef.beams || []) {
      const a = nodesMap.get(b.id1);
      const c = nodesMap.get(b.id2);
      if (a && c) linePositions.push(a.x, a.y, a.z, c.x, c.y, c.z);
    }

    if (linePositions.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      ghostGroup.add(
        new THREE.LineSegments(
          geo,
          new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.24 })
        )
      );
    }
  }, [showGhostMod, activeVehicleRef]);

  const cycleSnap = () => {
    setSnapStep((s) => (s === 0.05 ? 0.01 : s === 0.01 ? 0 : 0.05));
  };

  const handleSetCameraPreset = useCallback((preset) => {
    const camera = cameraRef.current;
    const oc = orbitRef.current;
    if (!camera || !oc) return;
    const t = oc.target.clone();
    const d = Math.max(1.8, camera.position.distanceTo(t));
    if (preset === 'top') camera.position.set(t.x, t.y + d, t.z + 0.01);
    else if (preset === 'bottom') camera.position.set(t.x, t.y - d, t.z + 0.01);
    else if (preset === 'front') camera.position.set(t.x, t.y + 0.2, t.z - d);
    else if (preset === 'back') camera.position.set(t.x, t.y + 0.2, t.z + d);
    else if (preset === 'side') camera.position.set(t.x - d, t.y + 0.2, t.z);
    else if (preset === 'side-right') camera.position.set(t.x + d, t.y + 0.2, t.z);
    else camera.position.set(t.x + d * 0.65, t.y + d * 0.45, t.z - d * 0.72);
    oc.update();
  }, []);

  return (
    <div className="pl-inspector-3d-wrap">
      {/* Merged Top Bar: Shading & Overlays */}
      <div className="pl-vp-topbar" onPointerDown={(e) => e.stopPropagation()}>
        <div
          className="pl-tool-group"
          role="group"
          aria-label="Mesh shading mode"
          title="Mesh Shading Mode"
        >
          {[
            { id: 'pbr', label: 'PBR' },
            { id: 'flat', label: 'Flat' },
            { id: 'wireframe', label: 'Wire' },
            { id: 'hidden', label: 'Off' }
          ].map((m) => (
            <Button
              key={m.id}
              variant="ghost"
              size="sm"
              active={meshMode === m.id}
              aria-pressed={meshMode === m.id}
              onClick={() => setMeshMode(m.id)}
            >
              {m.label}
            </Button>
          ))}
        </div>

        <div className="pl-tool-group" role="group" aria-label="3D overlays">
          <Button
            variant="ghost"
            size="sm"
            active={showJBeam}
            aria-pressed={showJBeam}
            onClick={() => setShowJBeam((v) => !v)}
          >
            JBeam
          </Button>
          <Button
            variant="ghost"
            size="sm"
            active={showGhostMod}
            aria-pressed={showGhostMod}
            disabled={!activeVehicleRef?.nodes?.length}
            title={
              activeVehicleRef?.nodes?.length
                ? 'Overlay your open vehicle mod as a ghost reference'
                : 'Open a vehicle project to enable ghost overlay'
            }
            onClick={() => setShowGhostMod((v) => !v)}
          >
            Ghost
          </Button>
        </div>
      </div>

      {/* Main 3D Stage + Right Vertical Toolbar */}
      <div className="pl-inspector-3d-stage">
        <div ref={containerRef} className="pl-inspector-3d-canvas">
          {/* Top-Right Camera Orientation Gizmo */}
          <div className="pl-vp-gizmo-wrap" onPointerDown={(e) => e.stopPropagation()}>
            <BlenderOrientationGizmo
              cameraRef={cameraRef}
              orbitControlsRef={orbitRef}
              onSetPreset={handleSetCameraPreset}
              onFit={frameCameraOnPart}
            />
          </div>

          {webglError && (
            <div className="pl-3d-empty pl-3d-empty--error">
              <EmptyState
                title="3D GPU context unavailable"
                description={`3D GPU context blocked or unavailable (${webglError}).`}
                action={
                  window.jbeamAPI?.relaunchApp ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => window.jbeamAPI.relaunchApp()}
                    >
                      Restart App
                    </Button>
                  ) : null
                }
              />
            </div>
          )}
          {!webglError && loading && (
            <div className="pl-3d-loading">
              <Spinner size="sm" label="Loading 3D part..." />
            </div>
          )}
          {!webglError && !loading && !part && (
            <div className="pl-3d-empty">
              <EmptyState title="Select a part to inspect in 3D" />
            </div>
          )}
        </div>

        {/* Right-Side Vertical Tool Bar */}
        <aside
          className="pl-vp-right-toolbar"
          aria-label="3D transform and precision tools"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="pl-vp-vgroup" role="group" aria-label="Transform tools">
            {[
              { id: 'translate', label: 'Move', icon: <MoveToolIcon size={14} /> },
              { id: 'rotate', label: 'Rotate', icon: <RotateToolIcon size={14} /> },
              { id: 'scale', label: 'Scale', icon: <ScaleToolIcon size={14} /> },
              { id: 'off', label: 'Disable Gizmo', icon: <EyeOffIcon size={14} /> }
            ].map((g) => (
              <button
                key={g.id}
                type="button"
                className={`pl-vp-icon-btn ${gizmoMode === g.id ? 'is-active' : ''}`}
                aria-pressed={gizmoMode === g.id}
                aria-label={g.label}
                title={g.label}
                disabled={!part}
                onClick={() => setGizmoMode(g.id)}
              >
                {g.icon}
              </button>
            ))}
          </div>

          <div className="pl-vp-vsep" aria-hidden="true" />

          <div className="pl-vp-vgroup" role="group" aria-label="Precision and camera">
            <button
              type="button"
              className={`pl-vp-icon-btn ${gizmoSpace === 'local' ? 'is-active' : ''}`}
              aria-pressed={gizmoSpace === 'local'}
              aria-label={`Axis Space: ${gizmoSpace === 'local' ? 'Local' : 'World'}`}
              title={`Axis Space: ${gizmoSpace === 'local' ? 'Local' : 'World'} (click to toggle)`}
              onClick={() => setGizmoSpace((s) => (s === 'local' ? 'world' : 'local'))}
            >
              <CompassIcon size={14} />
            </button>
            <button
              type="button"
              className={`pl-vp-icon-btn ${snapStep > 0 ? 'is-active' : ''}`}
              aria-pressed={snapStep > 0}
              aria-label={`Grid Snap: ${snapStep > 0 ? `${snapStep}m` : 'Free'}`}
              title={`Grid Snap: ${snapStep > 0 ? `${snapStep}m` : 'Free'} (click to cycle)`}
              onClick={cycleSnap}
            >
              <SnapIcon size={14} />
            </button>
            <button
              type="button"
              className="pl-vp-icon-btn"
              aria-label="Reset transform"
              title="Reset position, rotation & scale"
              disabled={!part}
              onClick={() =>
                onChangeTransform?.({
                  offset: { x: 0, y: 0, z: 0 },
                  rotation: { x: 0, y: 0, z: 0 },
                  scale: { x: 1, y: 1, z: 1 }
                })
              }
            >
              <ReloadIcon size={13} />
            </button>
          </div>
        </aside>
      </div>

      {/* Merged Bottom Bar: Coordinates & Bounds */}
      <div className="pl-vp-bottombar">
        {part && !loading ? (
          <>
            <span>
              Pos: {(Number(offset?.x) || 0).toFixed(2)}, {(Number(offset?.y) || 0).toFixed(2)},{' '}
              {(Number(offset?.z) || 0).toFixed(2)} m
            </span>
            <span>
              Scale: {(Number(scale?.x) || 1).toFixed(2)}, {(Number(scale?.y) || 1).toFixed(2)},{' '}
              {(Number(scale?.z) || 1).toFixed(2)}
            </span>
            {boundsSize && (
              <span>
                Size: {boundsSize.w} × {boundsSize.l} × {boundsSize.h} m
              </span>
            )}
          </>
        ) : (
          <span className="pl-vp-bottombar-muted">
            {loading ? 'Loading coordinates...' : 'No part selected'}
          </span>
        )}
      </div>
    </div>
  );
}
