/**
 * JBeam Studio - Specialized Mechanical 3D Hardware & Kinematics Viewport
 *
 * Dedicated 3D visualizer built exclusively for the Mechanical workspace:
 *   - Displays ONLY mechanical subsystems (Powertrain/Mounts, Hydros, Suspension, Brakes/Wheels)
 *     and their correlated DAE submeshes — strips body panels, glass, interior, and generic tris.
 *   - No JBeam Node/Beam/Triangle placement tools; supports interactive 3D node picking
 *     for anchoring new Hydros, Engine Mounts, and Bounded Shocks.
 *   - Reliable Focus 3D framing computed directly from bound nodes, beam endpoints, and submeshes.
 *   - Live Steering Lock & Suspension Travel kinematic deformation preview.
 */

import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { beamngToThree } from '../viewport/coordinateUtils.js';
import { buildEnvironmentGroup, extractNodeCoords } from '../viewport/visualizers.js';
import VisualMeshManager from '../viewport/ColladaMeshManager.js';
import { ShadingManager, extractShadingContext } from '../viewport/shadingManager.js';
import { clearAndDisposeGroup, disposeObject3D } from '../viewport/disposeUtils.js';
import { buildPressureWheelsGroup } from '../viewport/pressureWheelVisualizer.js';
import { buildTorsionBarsGroup, buildSlideNodesGroup } from '../viewport/suspensionVisualizer.js';
import { extractTorsionBars, extractRailsAndSlideNodes } from '../jbeam/suspensionPhysicsParser.js';
import BlenderOrientationGizmo from '../viewport/BlenderOrientationGizmo.jsx';
import { VIEWPORT_BG_PRESETS } from '../viewport/viewportConstants.js';
import CustomSelect from '../../components/CustomSelect.jsx';

const LAYER_FILTERS = [
  { id: 'all', label: 'All Mech' },
  { id: 'powertrain', label: 'Powertrain' },
  { id: 'suspension', label: 'Suspension' },
  { id: 'brakes', label: 'Brakes & Wheels' }
];

const MECH_SUBMESH_REGEX = {
  all: /(?:^|_)(?:engine|eng|trans|transmission|gearbox|diff|differential|halfshaft|driveshaft|propshaft|axle|exhaust|muffler|downpipe|turbo|supercharger|blower|intake|intercooler|radiator|oilpan|flywheel|clutch|suspension|susp|steering|steer|rack|tie_?rod|strut|spring|shock|coilover|swaybar|stabilizer|subframe|control_?arm|upper_?arm|lower_?arm|trailing_?arm|wishbone|hub|knuckle|spindle|brake|caliper|rotor|disc|wheel|tire|tyre|rim)(?:_|$|\d)/i,
  powertrain:
    /(?:^|_)(?:engine|eng|trans|transmission|gearbox|diff|differential|halfshaft|driveshaft|propshaft|axle|exhaust|muffler|downpipe|turbo|supercharger|blower|intake|intercooler|radiator|oilpan|flywheel|clutch)(?:_|$|\d)/i,
  suspension:
    /(?:^|_)(?:suspension|susp|steering|steer|rack|tie_?rod|strut|spring|shock|coilover|swaybar|stabilizer|subframe|control_?arm|upper_?arm|lower_?arm|trailing_?arm|wishbone|knuckle|spindle)(?:_|$|\d)/i,
  brakes: /(?:^|_)(?:brake|caliper|rotor|disc|wheel|tire|tyre|rim|hub)(?:_|$|\d)/i
};

const NON_MECH_BODY_RE =
  /(?:^|_)(?:body|frame_body|underbody|interior|roof|door|hood|trunk|tailgate|fender|bumper|grille|mirror|glass|windshield|headlight|taillight|lightbar|badge|lettering|tub|trim|moulding|spoiler|wing|seat|dash|carpet|pillar|quarterpanel|rocker|fascia|valance|splitter|diffuser|shield|antenna|beacon|pushbar|liner|mudflap|radiatorsupport|lip|skirt|wipers|steeringwheel)(?:_|$|\d)/i;
const ALLOW_COVER_RE =
  /(?:engine_?cover|valve_?cover|timing_?cover|diff_?cover|clutch_?cover|coil_?cover)/i;
const ORIGIN_WHEEL_TEMPLATE_RE = /(?:^|[_-])(wheel|tire|rim|tyre|hubcap)(?:[_-]|\d|$)/i;
const WHEEL_IGNORE_RE = /(wheeldata|steeringwheel|flywheel|wheelaxle|wheelwell)/i;

function isNonMechanicalMeshName(name) {
  if (!name) return true;
  const s = String(name).trim().toLowerCase();
  if (ALLOW_COVER_RE.test(s)) return false;
  return NON_MECH_BODY_RE.test(s);
}

function isOriginWheelTemplateMesh(mesh) {
  if (!mesh || mesh.userData?.isFlexInstance) return false;
  const s = String(mesh.name || '')
    .trim()
    .toLowerCase();
  return ORIGIN_WHEEL_TEMPLATE_RE.test(s) && !WHEEL_IGNORE_RE.test(s);
}

function extractPartFlexbodyNames(partObj) {
  const names = [];
  if (!partObj || typeof partObj !== 'object') return names;
  const pushRow = (r) => {
    if (!r) return;
    if (Array.isArray(r) && typeof r[0] === 'string' && !r[0].toLowerCase().includes('mesh')) {
      names.push(r[0]);
    } else if (typeof r === 'object' && typeof r.mesh === 'string') {
      names.push(r.mesh);
    }
  };
  if (partObj.flexbodies) {
    const rows = Array.isArray(partObj.flexbodies)
      ? partObj.flexbodies
      : Object.values(partObj.flexbodies);
    rows.forEach(pushRow);
  }
  if (partObj.props) {
    const rows = Array.isArray(partObj.props) ? partObj.props : Object.values(partObj.props);
    rows.forEach(pushRow);
  }
  return names;
}

const ROLE_COLORS = {
  mount: 0xf59e0b, // amber
  hydro: 0x10b981, // emerald
  bounded: 0xa78bfa, // violet
  support: 0x38bdf8, // cyan
  suspArm: 0x60a5fa, // cornflower blue (control arms, links, knuckles)
  selected: 0x22d3ee, // bright cyan
  chassisRef: 0x475569 // muted slate
};

export function MechanicalViewport3D({
  targetParts = null,
  overview = null,
  selectedCategory = null,
  selectedItem = null,
  kinematicsPreview = { steering: 0, compression: 0 },
  focusTrigger = null,
  visualMeshDaeText = null,
  visualMeshName = null,
  workspacePath = null,
  beamngFolder = '',
  activeConfigPaints = null,
  pickMode = false, // { active: boolean, label?: string }
  pickedNodeIds = [],
  onNodeClicked = null,
  onClearSelection = null,
  suggestedLayer = null,
  viewportBg = 'editorGray'
}) {
  const containerRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const orbitControlsRef = useRef(null);
  const mechGroupRef = useRef(null);
  const wheelsGroupRef = useRef(null);
  const highlightGroupRef = useRef(null);
  const nodePickMeshesRef = useRef([]);
  const nodeThreePosMapRef = useRef(new Map());
  const requestRenderRef = useRef(null);

  const visualMeshManagerRef = useRef(null);
  if (!visualMeshManagerRef.current) visualMeshManagerRef.current = new VisualMeshManager();
  const shadingManagerRef = useRef(null);
  if (!shadingManagerRef.current) shadingManagerRef.current = new ShadingManager();

  const [layerFilter, setLayerFilter] = useState('all'); // 'all' | 'powertrain' | 'suspension' | 'brakes'
  const [meshRenderMode, setMeshRenderMode] = useState('shaded'); // 'shaded' | 'ghost' | 'off'
  const [soloSelected, setSoloSelected] = useState(true); // Isolate currently selected item when one is active
  const [showChassisRef, setShowChassisRef] = useState(false);
  const [viewPreset, setViewPreset] = useState('iso');
  const [isPanMode, setIsPanMode] = useState(false);

  useEffect(() => {
    if (suggestedLayer && ['all', 'powertrain', 'suspension', 'brakes'].includes(suggestedLayer)) {
      setLayerFilter(suggestedLayer);
    }
  }, [suggestedLayer]);

  useEffect(() => {
    if (focusTrigger?.seq) {
      setSoloSelected(true);
    }
  }, [focusTrigger?.seq]);

  const onNodeClickedRef = useRef(onNodeClicked);
  onNodeClickedRef.current = onNodeClicked;
  const onClearSelectionRef = useRef(onClearSelection);
  onClearSelectionRef.current = onClearSelection;

  // 1. Initialize Three.js WebGL scene cleanly for Mechanical Hardware view
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const bgPreset = VIEWPORT_BG_PRESETS[viewportBg] || VIEWPORT_BG_PRESETS.editorGray;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgPreset.threeColor);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth || 400, 100);
    const height = Math.max(container.clientHeight || 320, 100);
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 300);
    camera.position.set(2.8, 1.9, -3.2);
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

    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.08;
    orbitControls.target.set(0, 0.45, 0);
    orbitControls.update();
    orbitControlsRef.current = orbitControls;

    // Studio Lighting (baseIntensity saved for dynamic IBL dimming in Shaded mode)
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    ambient.userData.baseIntensity = 0.55;
    const dirMain = new THREE.DirectionalLight(0xffffff, 0.9);
    dirMain.position.set(5, 8, -5);
    dirMain.userData.baseIntensity = 0.9;
    const dirFill = new THREE.DirectionalLight(0x93c5fd, 0.4);
    dirFill.position.set(-5, 3, 5);
    dirFill.userData.baseIntensity = 0.4;
    scene.add(ambient, dirMain, dirFill);

    // Subtle Grid Floor
    const envGroup = buildEnvironmentGroup();
    scene.add(envGroup);

    // Groups
    const mechGroup = new THREE.Group();
    mechGroup.name = 'mech_hardware_group';
    scene.add(mechGroup);
    mechGroupRef.current = mechGroup;

    const wheelsGroup = new THREE.Group();
    wheelsGroup.name = 'mech_wheels_group';
    scene.add(wheelsGroup);
    wheelsGroupRef.current = wheelsGroup;

    const highlightGroup = new THREE.Group();
    highlightGroup.name = 'mech_highlight_group';
    scene.add(highlightGroup);
    highlightGroupRef.current = highlightGroup;

    // Visual DAE Mesh Group
    const vmm = visualMeshManagerRef.current;
    scene.add(vmm.meshGroup);

    // Pointer click raycast for picking mechanical nodes in 3D
    const raycaster = new THREE.Raycaster();
    const pointerDown = { x: 0, y: 0 };
    const handlePointerDown = (e) => {
      pointerDown.x = e.clientX;
      pointerDown.y = e.clientY;
    };
    const handlePointerUp = (e) => {
      const dist = Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(nodePickMeshesRef.current, false);
      if (hits.length > 0) {
        const hitData = hits[0].object?.userData;
        if (hitData?.nodeId) {
          onNodeClickedRef.current?.(hitData.nodeId, hitData.partName || null);
        }
      } else {
        onClearSelectionRef.current?.();
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // On-demand render loop (stops ticking when camera/damping settles)
    let isDisposed = false;
    let rafId = 0;
    let renderPending = false;
    const renderFrame = () => {
      rafId = 0;
      if (isDisposed) return;
      const moved = orbitControls.update();
      renderer.render(scene, camera);
      if (moved) {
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
    orbitControls.addEventListener('change', requestRender);
    orbitControls.addEventListener('start', requestRender);
    requestRender();

    const resizeObserver = new ResizeObserver((entries) => {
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
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      requestRenderRef.current = null;
      resizeObserver.disconnect();
      orbitControls.removeEventListener('change', requestRender);
      orbitControls.removeEventListener('start', requestRender);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      orbitControls.dispose();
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

  // Update pan mode button binding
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

  // 2. Load DAE & apply strictly Mechanical Submesh Isolation
  const lastDaeSigRef = useRef('');
  useEffect(() => {
    const vmm = visualMeshManagerRef.current;
    const sm = shadingManagerRef.current;
    if (!vmm) return;

    const daeEntries = Array.isArray(visualMeshDaeText)
      ? visualMeshDaeText.filter((m) => m && typeof m.content === 'string' && m.content.length > 0)
      : typeof visualMeshDaeText === 'string' && visualMeshDaeText.length > 0
        ? [
            {
              fileName: visualMeshName || 'vehicle.dae',
              path: workspacePath || '',
              content: visualMeshDaeText
            }
          ]
        : [];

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
            opacity: 0.38,
            append: idx > 0
          });
        } catch (err) {
          console.warn('[MechanicalViewport3D] Failed to parse DAE:', entry.fileName, err);
        }
      });
    }

    if (meshRenderMode === 'off') {
      vmm.meshGroup.visible = false;
      return;
    }
    vmm.meshGroup.visible = true;
    vmm.syncFlexbodyInstances(targetParts);

    const isSoloingItem = Boolean(soloSelected && selectedItem);
    const allowed = new Set();

    if (isSoloingItem) {
      // Isolate strictly the selected device / part / component meshes
      const rawTargets = [];
      if (Array.isArray(selectedItem.boundMeshes)) rawTargets.push(...selectedItem.boundMeshes);
      if (selectedItem.partName && targetParts?.[selectedItem.partName]) {
        rawTargets.push(...extractPartFlexbodyNames(targetParts[selectedItem.partName]));
      }
      const uniqueTargets = Array.from(new Set(rawTargets.filter(Boolean)));
      if (uniqueTargets.length > 0) {
        const matched =
          typeof vmm.getMatchingSubmeshes === 'function'
            ? vmm.getMatchingSubmeshes(uniqueTargets)
            : uniqueTargets;
        for (const mName of [...uniqueTargets, ...matched]) {
          if (!isNonMechanicalMeshName(mName)) allowed.add(mName);
        }
      }
    } else {
      // Whole mechanical layer isolation (exclude body panels/trim/shields)
      const mechMeshRegex = MECH_SUBMESH_REGEX[layerFilter] || MECH_SUBMESH_REGEX.all;
      const allNames = vmm.submeshNames || [];
      for (const subName of allNames) {
        if (!isNonMechanicalMeshName(subName) && mechMeshRegex.test(subName)) {
          allowed.add(subName);
        }
      }

      const bucketList =
        overview?.mechMeshBuckets?.[layerFilter] || overview?.mechMeshBuckets?.all || [];
      if (bucketList.length > 0) {
        const matchedFlex =
          typeof vmm.getMatchingSubmeshes === 'function'
            ? vmm.getMatchingSubmeshes(bucketList)
            : bucketList;
        for (const mName of [...bucketList, ...matchedFlex]) {
          if (!isNonMechanicalMeshName(mName)) allowed.add(mName);
        }
      }
    }

    vmm.applySubmeshIsolation({
      allowedMeshNames: allowed,
      forceExplicit: true
    });

    // Hard-suppress un-instanced [0,0,0] origin wheel/tire template meshes & body-shell group leaks
    for (const mesh of [...vmm.allMeshes, ...vmm.flexInstanceMeshes]) {
      if (!mesh.visible) continue;
      if (isOriginWheelTemplateMesh(mesh) || isNonMechanicalMeshName(mesh.name)) {
        mesh.visible = false;
      }
    }

    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    if (renderer) sm.setRenderer(renderer);
    const shadingCtx = extractShadingContext(targetParts);

    sm.setContext({
      workspacePath,
      beamngFolder,
      paints: activeConfigPaints,
      glowMap: shadingCtx.glowMap,
      skins: shadingCtx.skins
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

    let cancelled = false;
    if (isShaded) {
      if (scene) scene.environment = sm.ensureEnvironment();
      sm.loadMaterials(workspacePath, beamngFolder).then(() => {
        if (cancelled) return;
        vmm.setRenderMode('shaded', sm, shadingCtx.materialOverrides);
        requestRenderRef.current?.();
      });
    } else {
      if (scene) scene.environment = null;
      vmm.setRenderMode('ghost', null, null);
      requestRenderRef.current?.();
    }
    return () => {
      cancelled = true;
    };
  }, [
    visualMeshDaeText,
    visualMeshName,
    targetParts,
    overview,
    layerFilter,
    meshRenderMode,
    soloSelected,
    selectedItem,
    workspacePath,
    beamngFolder,
    activeConfigPaints
  ]);

  // 3. Build strictly mechanical JBeam nodes, role-colored beams & wheels
  const mergedNodesMap = useMemo(() => {
    const map = {};
    if (!targetParts || typeof targetParts !== 'object') return map;
    for (const [pKey, p] of Object.entries(targetParts)) {
      if (pKey === '__meta' || pKey === '__mergedDicts' || !p?.nodes) continue;
      for (const [nid, nObj] of Object.entries(p.nodes)) {
        if (nid === '__meta' || !nObj || typeof nObj !== 'object') continue;
        if (!map[nid]) map[nid] = { ...nObj, __partName: pKey };
      }
    }
    return map;
  }, [targetParts]);

  useEffect(() => {
    const mechGroup = mechGroupRef.current;
    const wheelsGroup = wheelsGroupRef.current;
    if (!mechGroup || !wheelsGroup) return;

    // Clear previous geometry cleanly (recursive traversal disposes nested groups & textures)
    clearAndDisposeGroup(mechGroup);
    clearAndDisposeGroup(wheelsGroup);
    nodePickMeshesRef.current = [];
    nodeThreePosMapRef.current.clear();

    const steer = Number(kinematicsPreview?.steering) || 0;
    const comp = Number(kinematicsPreview?.compression) || 0;
    const roll = Number(kinematicsPreview?.roll) || 0;

    // Compute kinematic-adjusted Three.js position for every node
    const getNodeThreePos = (nid) => {
      const n = mergedNodesMap[nid];
      if (!n) return null;
      const [bx, by, bz] = extractNodeCoords(n);
      let adjX = bx;
      let adjY = by;
      let adjZ = bz;
      const isSuspNode =
        /^(fh|rh|fwh|rwh|ax|hub|sp|sh|susp|fa\d|ra\d|sw\d|2fa|2sw)/i.test(nid) ||
        /suspension|axle|spring|airsp|shock/i.test(n.__partName || '');
      // Preview bump/droop + body roll on suspension / wheel / spindle / solid-axle nodes
      if (isSuspNode) {
        if (comp !== 0) adjZ += comp;
        if (roll !== 0) adjZ += bx >= 0 ? -roll : roll;
      }
      // Preview steering lock rotation on front hub/knuckle/axle tie-rod nodes
      if (steer !== 0 && /^(f(h|wh|s|a\d)|2?sw|2fa)/i.test(nid)) {
        const angle = steer * 0.48;
        const dx = Math.sin(angle) * 0.08 * (bx >= 0 ? 1 : -1);
        const dy = Math.sin(angle) * 0.14 * (bx >= 0 ? -1 : 1);
        adjX += dx;
        adjY += dy;
      }
      const tv = beamngToThree(adjX, adjY, adjZ);
      return new THREE.Vector3(tv.x, tv.y, tv.z);
    };

    // Populate pos map for all nodes
    for (const nid of Object.keys(mergedNodesMap)) {
      const p = getNodeThreePos(nid);
      if (p) nodeThreePosMapRef.current.set(nid, p);
    }

    const mechNodeSet = new Set();
    const beamBuckets = {
      mount: [],
      hydro: [],
      bounded: [],
      support: [],
      suspArm: [],
      chassisRef: []
    };

    const showPow = layerFilter === 'all' || layerFilter === 'powertrain';
    const showSusp = layerFilter === 'all' || layerFilter === 'suspension';
    const showBrakes = layerFilter === 'all' || layerFilter === 'brakes';

    const isSoloingItem = Boolean(soloSelected && selectedItem);
    const soloSeedNodes = new Set([
      ...(selectedItem?.boundNodes || []),
      ...(selectedItem?.id1 ? [selectedItem.id1] : []),
      ...(selectedItem?.id2 ? [selectedItem.id2] : [])
    ]);
    if (isSoloingItem && selectedItem?.partName && targetParts?.[selectedItem.partName]?.nodes) {
      for (const nid of Object.keys(targetParts[selectedItem.partName].nodes)) {
        if (nid !== '__meta') soloSeedNodes.add(nid);
      }
    }
    const matchesSolo = (entry) => {
      if (!isSoloingItem) return true;
      if (selectedItem.id1 && selectedItem.id2) {
        return entry?.id1 === selectedItem.id1 && entry?.id2 === selectedItem.id2;
      }
      if (selectedItem.partName && entry?.partName && entry.partName === selectedItem.partName) {
        return true;
      }
      return Boolean(
        (entry?.id1 && soloSeedNodes.has(entry.id1)) || (entry?.id2 && soloSeedNodes.has(entry.id2))
      );
    };

    if (showPow && overview) {
      for (const dev of overview.devicesList || []) {
        if (isSoloingItem) {
          const sameDev =
            dev.name === selectedItem?.name ||
            (selectedItem?.partName && dev.partName === selectedItem.partName);
          if (!sameDev) continue;
        }
        for (const nid of dev.boundNodes || []) mechNodeSet.add(nid);
      }
      for (const m of overview.mountsList || []) {
        if (!matchesSolo(m)) continue;
        if (m.id1 && m.id2) {
          mechNodeSet.add(m.id1);
          mechNodeSet.add(m.id2);
          beamBuckets.mount.push([m.id1, m.id2]);
        }
      }
    }

    if (showSusp && overview) {
      for (const h of overview.hydrosList || []) {
        if (!matchesSolo(h)) continue;
        if (h.id1 && h.id2) {
          mechNodeSet.add(h.id1);
          mechNodeSet.add(h.id2);
          beamBuckets.hydro.push([h.id1, h.id2]);
        }
      }
      for (const s of overview.suspensionList || []) {
        if (!matchesSolo(s)) continue;
        if (s.id1 && s.id2) {
          mechNodeSet.add(s.id1);
          mechNodeSet.add(s.id2);
          if (s.kind === 'support') beamBuckets.support.push([s.id1, s.id2]);
          else beamBuckets.bounded.push([s.id1, s.id2]);
        } else if (s.id1) {
          mechNodeSet.add(s.id1);
        }
      }
      for (const arm of overview.suspArmBeams || []) {
        if (!matchesSolo(arm)) continue;
        if (arm.id1 && arm.id2) {
          mechNodeSet.add(arm.id1);
          mechNodeSet.add(arm.id2);
          beamBuckets.suspArm.push([arm.id1, arm.id2]);
        }
      }
    }

    if (showBrakes && overview) {
      for (const b of overview.brakesList || []) {
        if (!matchesSolo(b)) continue;
        for (const nid of b.boundNodes || []) mechNodeSet.add(nid);
      }
    }

    if (isSoloingItem) {
      for (const nid of soloSeedNodes) mechNodeSet.add(nid);
    }

    // Optional faint chassis reference lines ONLY when toggled ON
    if (showChassisRef && targetParts) {
      for (const [pKey, p] of Object.entries(targetParts)) {
        if (pKey === '__meta' || pKey === '__mergedDicts' || !p?.beams) continue;
        const rows = Array.isArray(p.beams) ? p.beams : Object.values(p.beams);
        for (const r of rows) {
          if (!r || typeof r !== 'object') continue;
          const id1 = Array.isArray(r) ? r[0] : (r['id1:'] ?? r.id1);
          const id2 = Array.isArray(r) ? r[1] : (r['id2:'] ?? r.id2);
          if (id1 && id2 && id1 !== 'id1:' && id1 !== 'id1') {
            beamBuckets.chassisRef.push([String(id1), String(id2)]);
          }
        }
      }
    }

    // Render colored mechanical beam segments
    const addLines = (pairs, hexColor, opacity = 0.92) => {
      if (!pairs.length) return;
      const verts = [];
      for (const [id1, id2] of pairs) {
        const p1 = nodeThreePosMapRef.current.get(id1);
        const p2 = nodeThreePosMapRef.current.get(id2);
        if (!p1 || !p2) continue;
        verts.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      }
      if (!verts.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: hexColor,
        transparent: opacity < 1,
        opacity
      });
      mechGroup.add(new THREE.LineSegments(geo, mat));
    };

    if (showChassisRef) addLines(beamBuckets.chassisRef, ROLE_COLORS.chassisRef, 0.14);
    addLines(beamBuckets.suspArm, ROLE_COLORS.suspArm, 0.58);
    addLines(beamBuckets.mount, ROLE_COLORS.mount, 0.95);
    addLines(beamBuckets.hydro, ROLE_COLORS.hydro, 0.98);
    addLines(beamBuckets.bounded, ROLE_COLORS.bounded, 0.95);
    addLines(beamBuckets.support, ROLE_COLORS.support, 0.9);

    // TorsionBars & SlideNodes
    if (showSusp && targetParts) {
      try {
        const tb = extractTorsionBars(targetParts);
        if (tb?.length) mechGroup.add(buildTorsionBarsGroup(tb, mergedNodesMap, {}));
        const rs = extractRailsAndSlideNodes(targetParts);
        if (rs?.slideNodes?.length)
          mechGroup.add(buildSlideNodesGroup(rs.rails || {}, rs.slideNodes, mergedNodesMap, {}));
      } catch {
        // Non-fatal if parts don't define torsionbars/rails
      }
    }

    // Mechanical Anchor Nodes (clickable spheres)
    const sphereGeo = new THREE.SphereGeometry(0.017, 10, 10);
    const selectedSet = new Set([
      ...(selectedItem?.boundNodes || []),
      ...(selectedItem?.id1 ? [selectedItem.id1] : []),
      ...(selectedItem?.id2 ? [selectedItem.id2] : []),
      ...(pickedNodeIds || [])
    ]);

    for (const nid of mechNodeSet) {
      const pos = nodeThreePosMapRef.current.get(nid);
      if (!pos) continue;
      const isHi = selectedSet.has(nid);
      const isPicked = pickedNodeIds.includes(nid);
      const mat = new THREE.MeshBasicMaterial({
        color: isPicked ? 0x10b981 : isHi ? 0x22d3ee : 0xcbd5e1
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.position.copy(pos);
      if (isHi || isPicked) mesh.scale.setScalar(1.45);
      mesh.userData = { nodeId: nid, partName: mergedNodesMap[nid]?.__partName || null };
      mechGroup.add(mesh);
      nodePickMeshesRef.current.push(mesh);
    }

    // Wheels / Brakes visualization when Brakes or All Mech layer is active
    const soloShowsWheel =
      !isSoloingItem ||
      selectedCategory === 'brakes' ||
      /wheel|tire|brake|hub|axle|spindle/i.test(
        String(selectedItem?.partName || selectedItem?.name || '')
      );
    if ((showBrakes || layerFilter === 'all') && soloShowsWheel && targetParts) {
      try {
        const wheelParts =
          isSoloingItem && selectedItem?.partName && targetParts[selectedItem.partName]
            ? { [selectedItem.partName]: targetParts[selectedItem.partName] }
            : targetParts;
        const wg = buildPressureWheelsGroup(wheelParts, mergedNodesMap, {
          renderMode: layerFilter === 'brakes' ? 'both' : 'skeleton',
          visible: true,
          showLabels: false,
          showSurfaces: false
        });
        if (wg) wheelsGroup.add(wg);
      } catch {
        // Ignore wheel build failure
      }
    }
    requestRenderRef.current?.();
  }, [
    targetParts,
    mergedNodesMap,
    overview,
    layerFilter,
    showChassisRef,
    kinematicsPreview,
    soloSelected,
    selectedCategory,
    selectedItem,
    pickedNodeIds,
    meshRenderMode
  ]);

  // 4. Selection Highlight & Reliable Focus 3D Camera Framing
  const frameBox = useCallback((box) => {
    const camera = cameraRef.current;
    const oc = orbitControlsRef.current;
    if (!camera || !oc || box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.35);
    const dist = Math.max(1.1, maxDim * 2.15);

    const dir = new THREE.Vector3().subVectors(camera.position, oc.target);
    if (dir.lengthSq() < 0.001) dir.set(1, 0.65, -1);
    dir.normalize();

    oc.target.copy(center);
    camera.position.copy(center).addScaledVector(dir, dist);
    camera.updateProjectionMatrix();
    oc.update();
    requestRenderRef.current?.();
  }, []);

  useEffect(() => {
    const hiGroup = highlightGroupRef.current;
    if (!hiGroup) return;
    clearAndDisposeGroup(hiGroup);

    if (!selectedItem && !focusTrigger) return;

    // Draw bold glowing line between selected beam endpoints if present
    const targetId1 = focusTrigger?.id1 || selectedItem?.id1;
    const targetId2 = focusTrigger?.id2 || selectedItem?.id2;
    if (targetId1 && targetId2) {
      const p1 = nodeThreePosMapRef.current.get(targetId1);
      const p2 = nodeThreePosMapRef.current.get(targetId2);
      if (p1 && p2) {
        const geo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
        const mat = new THREE.LineBasicMaterial({ color: 0x22d3ee });
        hiGroup.add(new THREE.Line(geo, mat));
      }
    }

    if (!focusTrigger && !(soloSelected && selectedItem)) return;

    const computeAndFrame = () => {
      const box = new THREE.Box3();
      const nodeIds = new Set([
        ...(focusTrigger?.boundNodes || []),
        ...(selectedItem?.boundNodes || []),
        ...(targetId1 ? [targetId1] : []),
        ...(targetId2 ? [targetId2] : [])
      ]);
      if (selectedItem?.partName && targetParts?.[selectedItem.partName]?.nodes) {
        for (const nid of Object.keys(targetParts[selectedItem.partName].nodes)) {
          if (nid !== '__meta') nodeIds.add(nid);
        }
      }

      for (const nid of nodeIds) {
        const p = nodeThreePosMapRef.current.get(nid);
        if (p) box.expandByPoint(p);
      }

      // Include correlated visible DAE submeshes
      const vmm = visualMeshManagerRef.current;
      const rawBoundMeshes = [
        ...(focusTrigger?.boundMeshes || []),
        ...(selectedItem?.boundMeshes || []),
        ...(selectedItem?.partName && targetParts?.[selectedItem.partName]
          ? extractPartFlexbodyNames(targetParts[selectedItem.partName])
          : [])
      ].map((s) => String(s).toLowerCase());
      if (vmm) {
        for (const m of [...vmm.allMeshes, ...vmm.flexInstanceMeshes]) {
          if (!m.visible) continue;
          if (rawBoundMeshes.length > 0) {
            const mName = String(m.name || '').toLowerCase();
            if (rawBoundMeshes.some((b) => mName === b || mName.startsWith(b + '_'))) {
              box.expandByObject(m);
            }
          } else if (soloSelected && selectedItem) {
            box.expandByObject(m);
          }
        }
      }

      if (!box.isEmpty()) {
        frameBox(box);
      }
    };

    const raf = requestAnimationFrame(computeAndFrame);
    return () => cancelAnimationFrame(raf);
  }, [focusTrigger, selectedItem, soloSelected, targetParts, frameBox]);

  const handleSetCameraPreset = (preset) => {
    const camera = cameraRef.current;
    const oc = orbitControlsRef.current;
    if (!camera || !oc) return;
    setViewPreset(preset);
    const t = oc.target.clone();
    const d = Math.max(2.2, camera.position.distanceTo(t));
    if (preset === 'top') camera.position.set(t.x, t.y + d, t.z + 0.01);
    else if (preset === 'front') camera.position.set(t.x, t.y + 0.25, t.z - d);
    else if (preset === 'side') camera.position.set(t.x + d, t.y + 0.25, t.z);
    else camera.position.set(t.x + d * 0.65, t.y + d * 0.45, t.z - d * 0.72);
    oc.update();
    requestRenderRef.current?.();
  };

  const handleFitMechanical = () => {
    const box = new THREE.Box3();
    for (const p of nodeThreePosMapRef.current.values()) {
      box.expandByPoint(p);
    }
    if (box.isEmpty()) {
      box.set(new THREE.Vector3(-1, 0, -2), new THREE.Vector3(1, 1.5, 2));
    }
    frameBox(box);
  };

  return (
    <div className="mech-viewport-root">
      {/* Dedicated Mechanical 3D Header (Custom Dropdowns + Layer Toggle + Solo) */}
      <div className="mech-viewport-toolbar">
        <div className="mech-vp-group">
          <CustomSelect
            compact
            prefixLabel="Filter"
            value={layerFilter}
            onChange={(val) => setLayerFilter(val)}
            title="Filter displayed mechanical subsystem in 3D"
          >
            {LAYER_FILTERS.map((lf) => (
              <option key={lf.id} value={lf.id}>
                {lf.label}
              </option>
            ))}
          </CustomSelect>

          <CustomSelect
            compact
            prefixLabel="Mesh"
            value={meshRenderMode}
            onChange={(val) => setMeshRenderMode(val)}
            title="Visual vehicle body shading mode"
          >
            <option value="shaded">Shaded</option>
            <option value="ghost">Ghost</option>
            <option value="off">Skeleton Only</option>
          </CustomSelect>
        </div>

        <div className="mech-vp-group">
          <button
            type="button"
            className={`vp-layer-toggle ${showChassisRef ? 'is-on' : ''}`}
            onClick={() => setShowChassisRef((prev) => !prev)}
            title="Show faint chassis frame lines for fitment reference"
          >
            <span className="vp-layer-dot" style={{ background: '#64748b' }} />
            <span>Chassis Ref</span>
          </button>
          <button
            type="button"
            className={`vp-solo-btn ${soloSelected ? 'is-active' : ''}`}
            onClick={() => setSoloSelected((prev) => !prev)}
            title="Isolate only the selected device/part in 3D instead of rendering the whole mechanical assembly"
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
            <span>Solo</span>
          </button>
        </div>
      </div>

      {/* Isolated Part Pill Banner */}
      {soloSelected && selectedItem && (
        <div className="mech-vp-solo-banner">
          <span>
            Isolating:{' '}
            <strong>
              {selectedItem.name ||
                selectedItem.partName ||
                selectedItem.breakGroup ||
                selectedItem.id1 ||
                'Selected Part'}
            </strong>
          </span>
          <button type="button" className="ws-filter-chip" onClick={() => setSoloSelected(false)}>
            Show All Parts
          </button>
        </div>
      )}

      {/* Node Picker Mode Banner when authoring a new Hydro / Mount / Bounded Shock */}
      {pickMode?.active && (
        <div className="mech-vp-pick-banner">
          <span>{pickMode.label || 'Click nodes in 3D to anchor new mechanical element'}</span>
        </div>
      )}

      {/* Three.js Canvas Host */}
      <div className="mech-vp-canvas-host" ref={containerRef} />

      {/* Orientation Gizmo & Quick View Fit */}
      <div className="mech-vp-gizmo-wrap">
        <BlenderOrientationGizmo
          cameraRef={cameraRef}
          orbitControlsRef={orbitControlsRef}
          onSetPreset={handleSetCameraPreset}
          onFit={handleFitMechanical}
          viewPreset={viewPreset}
          isPanMode={isPanMode}
          onTogglePan={() => setIsPanMode((prev) => !prev)}
        />
      </div>

      {/* Role Color Legend */}
      <div className="mech-vp-legend">
        <span>
          <i style={{ background: '#f59e0b' }} />
          Mounts
        </span>
        <span>
          <i style={{ background: '#10b981' }} />
          Hydros
        </span>
        <span>
          <i style={{ background: '#a78bfa' }} />
          Shocks
        </span>
        <span>
          <i style={{ background: '#38bdf8' }} />
          Bumpstops
        </span>
        <span>
          <i style={{ background: '#60a5fa' }} />
          Arms/Links
        </span>
      </div>
    </div>
  );
}
