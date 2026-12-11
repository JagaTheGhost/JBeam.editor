import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { beamngToThree } from './coordinateUtils.js';
import {
  buildNodesGroup,
  buildNodeLabelsGroup,
  buildBeamsGroup,
  buildTrianglesGroup,
  computeConnectedTopology,
  buildMountingJointsGroup,
  buildCodeHoverGroup,
  buildFrontIndicatorGroup,
  extractNodeCoords,
  calculateNodeMassStats,
  calculateBeamStiffnessStats,
  calculateBeamDeformStats,
  calculateBeamStrengthStats
} from './visualizers.js';
import {
  NodeIcon,
  BeamIcon,
  InfoIcon,
  CloseIcon,
  CheckIcon,
  UndoIcon,
  LinkIcon
} from '../../components/Icons.jsx';
import CustomSelect from '../../components/CustomSelect.jsx';
import NumberStepper from '../../components/NumberStepper.jsx';
import { detectAllMirrorPlanes } from '../jbeam/symmetryUtils.js';
import { formatBatchNodeName } from '../jbeam/batchRenamer.js';
import VisualMeshManager from './ColladaMeshManager.js';
import { ShadingManager, extractShadingContext } from './shadingManager.js';
import { clearAndDisposeGroup } from './disposeUtils.js';
import { buildBlueprintMesh } from './blueprintManager.js';
import { buildPressureWheelsGroup } from './pressureWheelVisualizer.js';
import { extractPressureWheels } from '../jbeam/pressureWheelsParser.js';
import { buildTorsionBarsGroup, buildSlideNodesGroup } from './suspensionVisualizer.js';
import { extractTorsionBars, extractRailsAndSlideNodes } from '../jbeam/suspensionPhysicsParser.js';
import { extractMechanisms } from '../jbeam/mechanismParser.js';
import { buildMechanismsGroup } from './mechanismVisualizer.js';
import { evaluateJBeamValue } from '../jbeam/expressionParser.js';
import { calculateMassProperties, buildCogMarkerGroup } from './cogCalculator.js';
import { calculateAerodynamics, buildAeroVisualizerGroup } from './aeroCalculator.js';
import { extractRefNodes, extractCamerasInternal } from '../jbeam/vehicleFrameParser.js';
import { buildRefNodesGroup, buildCameraFrustumGroup } from './vehicleFrameVisualizer.js';
import { extractCrashZones } from '../jbeam/crashZonesParser.js';
import { resolveFlexbodyAssociations } from '../jbeam/flexbodyUtils.js';
import BlenderOrientationGizmo from './BlenderOrientationGizmo.jsx';
import {
  extractSymmetricBaseName,
  computeSubmeshIsolationConfig
} from './componentFamilyUtils.js';
import {
  BEAM_PRESETS,
  NODE_PRESETS,
  SURFACE_PRESETS
} from '../../domain/jbeam/constants.js';

export { BEAM_PRESETS, NODE_PRESETS, SURFACE_PRESETS };

import { VIEWPORT_BG_PRESETS, GRID_SNAP_STEPS } from './viewportConstants.js';
import { usePartIsolation } from './hooks/usePartIsolation.js';
import { useViewportFilters } from './hooks/useViewportFilters.js';
import { useViewportScene } from './hooks/useViewportScene.js';
import { ViewportHeaderBar } from './components/ViewportHeaderBar.jsx';
import { ViewportToolShelf } from './components/ViewportToolShelf.jsx';
import { ViewportHudDrawer } from './components/ViewportHudDrawer.jsx';

export { VIEWPORT_BG_PRESETS };

export function JBeamViewport({
  jbeamParts,
  selectedNodeId,
  selectedBeamKey,
  selectedBeamInfo,
  selectedSurfaceInfo = null,
  selectedWheelInfo = null,
  selectedTorsionBarInfo = null,
  selectedSlideNodeInfo = null,
  onSelectNode,
  onSelectBeam,
  onSelectSurface = null,
  onSelectWheel = null,
  onSelectTorsionBar = null,
  onSelectSlideNode = null,
  onSelectMechanism = null,
  appSettings = null,
  onUpdateAppSettings = null,
  onNodeMoved,
  onLiveNodeMove,
  symmetryEnabled = true,
  onToggleSymmetry,
  activeTool = 'select',
  onToolChange,
  gridSnap = 0.1,
  onGridSnapChange,
  onAddNode,
  onAddBeam,
  onAddTriangle,
  onAddQuad = null,
  onSubdivideBeam,
  onQuickConnect = null,
  onExtrudeNodes = null,
  onDetectMirrorPlanes = null,
  onDeleteSelected,
  codeHoveredElement = null,
  codeSelectedElements = null,
  nonActiveViewType = 'ghost',
  onChangeNonActiveViewType = null,
  multiSelectedNodes: propMultiSelectedNodes = null,
  onMultiSelectChange = null,
  visualMeshDaeText = null,
  visualMeshName = null,
  onLoadVisualMesh = null,
  onUnloadVisualMesh = null,
  discoveredDaeFiles = [],
  selectedDaePath = '',
  onSelectProjectDae = null,
  onOpenDaeDialog = null,
  highlightedSubmesh = null,
  onHighlightSubmesh = null,
  onUpdateSubmeshNames = null,
  onUpdateSubmeshDetails = null,
  spawnedMeshNames = null,
  isMeshesTabActive = false,
  isMechanicalTabActive = false,
  activeWorkspace = 'jbeam',
  focusCameraTrigger = null,
  onOpenMechanicalWorkspace = null,
  meshOpacity: propMeshOpacity = null,
  onMeshOpacityChange = null,
  meshWireframe: propMeshWireframe = null,
  onMeshWireframeChange = null,
  isolateMatchingMesh = true,
  onToggleIsolateMesh = null,
  viewportSource = 'activeDocument',
  hasAssembly = false,
  compositeVehicleParts = null,
  onChangeViewportSource = null,
  batchRenamePattern = '#fl',
  batchRenameIndex = 1,
  onBatchRenameNode = null,
  onUpdateBatchRenamePattern = null,
  onUpdateBatchRenameIndex = null,
  lastRenamedFeedback = null,
  onChangeBeamType = null,
  blueprintConfig = null,
  onOpenBlueprintModal = null,
  onOpenObjModal = null,
  onUndo = null,
  onRedo = null,
  onPreviewAutoLinkMounts = null,
  onAutoLinkMounts = null,
  nodeCollisionCount = 0,
  collidingNodes = [],
  suggestedPrefix = '',
  onPrefixActiveNodes = null,
  openTabsBackgroundParts = null,
  multiPartFeedback = null,
  onDismissMultiPartFeedback = null,
  hoverFocusDimming = true,
  mechanicalKinematicsPreview = null,
  workspacePath = null,
  beamngFolder = null,
  activeConfigPaints = null,
  onDetachViewport = null
}) {
  const containerRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const orbitControlsRef = useRef(null);
  const transformControlsRef = useRef(null);
  const multiSelectPivotRef = useRef(new THREE.Object3D());
  const multiDragStateRef = useRef({ pivotStart: null, nodeStarts: new Map(), mirrorStarts: new Map() });
  const isTransformInteractingRef = useRef(false);
  const blueprintGroupRef = useRef(null);
  const blueprintTexturesRef = useRef({});
  const isTransformDraggingRef = useRef(false);
  const justFinishedTransformDragRef = useRef(0);
  const structureGroupRef = useRef(null);
  const nodesGroupRef = useRef(null);
  const beamsGroupRef = useRef(null);
  const surfacesGroupRef = useRef(null);
  const frontIndicatorGroupRef = useRef(null);
  const mountingJointsGroupRef = useRef(null);
  const autoMountPreviewGroupRef = useRef(null);
  const [autoMountPreview, setAutoMountPreview] = useState(null);
  const nodePosMapRef = useRef(new Map());

  // Callback Refs to prevent stale closures during pointer event handling
  const jbeamPartsRef = useRef(jbeamParts);
  useEffect(() => { jbeamPartsRef.current = jbeamParts; }, [jbeamParts]);

  const onChangeBeamTypeRef = useRef(onChangeBeamType);
  useEffect(() => { onChangeBeamTypeRef.current = onChangeBeamType; }, [onChangeBeamType]);

  const onNodeMovedRef = useRef(onNodeMoved);
  useEffect(() => { onNodeMovedRef.current = onNodeMoved; }, [onNodeMoved]);

  const onLiveNodeMoveRef = useRef(onLiveNodeMove);
  useEffect(() => { onLiveNodeMoveRef.current = onLiveNodeMove; }, [onLiveNodeMove]);

  const onAddNodeRef = useRef(onAddNode);
  useEffect(() => { onAddNodeRef.current = onAddNode; }, [onAddNode]);

  const onAddBeamRef = useRef(onAddBeam);
  useEffect(() => { onAddBeamRef.current = onAddBeam; }, [onAddBeam]);

  const onAddTriangleRef = useRef(onAddTriangle);
  useEffect(() => { onAddTriangleRef.current = onAddTriangle; }, [onAddTriangle]);

  const onAddQuadRef = useRef(onAddQuad);
  useEffect(() => { onAddQuadRef.current = onAddQuad; }, [onAddQuad]);

  const onSubdivideBeamRef = useRef(onSubdivideBeam);
  useEffect(() => { onSubdivideBeamRef.current = onSubdivideBeam; }, [onSubdivideBeam]);

  const onQuickConnectRef = useRef(onQuickConnect);
  useEffect(() => { onQuickConnectRef.current = onQuickConnect; }, [onQuickConnect]);

  const onExtrudeNodesRef = useRef(onExtrudeNodes);
  useEffect(() => { onExtrudeNodesRef.current = onExtrudeNodes; }, [onExtrudeNodes]);

  const onSelectNodeRef = useRef(onSelectNode);
  useEffect(() => { onSelectNodeRef.current = onSelectNode; }, [onSelectNode]);

  const onSelectBeamRef = useRef(onSelectBeam);
  useEffect(() => { onSelectBeamRef.current = onSelectBeam; }, [onSelectBeam]);

  const onSelectSurfaceRef = useRef(onSelectSurface);
  useEffect(() => { onSelectSurfaceRef.current = onSelectSurface; }, [onSelectSurface]);

  const onSelectWheelRef = useRef(onSelectWheel);
  useEffect(() => { onSelectWheelRef.current = onSelectWheel; }, [onSelectWheel]);

  const onSelectTorsionBarRef = useRef(onSelectTorsionBar);
  useEffect(() => { onSelectTorsionBarRef.current = onSelectTorsionBar; }, [onSelectTorsionBar]);

  const onSelectSlideNodeRef = useRef(onSelectSlideNode);
  useEffect(() => { onSelectSlideNodeRef.current = onSelectSlideNode; }, [onSelectSlideNode]);

  const onSelectMechanismRef = useRef(onSelectMechanism);
  useEffect(() => { onSelectMechanismRef.current = onSelectMechanism; }, [onSelectMechanism]);

  const onDeleteSelectedRef = useRef(onDeleteSelected);
  useEffect(() => { onDeleteSelectedRef.current = onDeleteSelected; }, [onDeleteSelected]);

  const selectedNodeIdRef = useRef(selectedNodeId);
  useEffect(() => { selectedNodeIdRef.current = selectedNodeId; }, [selectedNodeId]);

  const selectedBeamInfoRef = useRef(selectedBeamInfo);
  useEffect(() => { selectedBeamInfoRef.current = selectedBeamInfo; }, [selectedBeamInfo]);

  const selectedBeamKeyRef = useRef(selectedBeamKey);
  useEffect(() => { selectedBeamKeyRef.current = selectedBeamKey; }, [selectedBeamKey]);

  const selectedSurfaceInfoRef = useRef(selectedSurfaceInfo);
  useEffect(() => { selectedSurfaceInfoRef.current = selectedSurfaceInfo; }, [selectedSurfaceInfo]);

  const onBatchRenameNodeRef = useRef(onBatchRenameNode);
  useEffect(() => { onBatchRenameNodeRef.current = onBatchRenameNode; }, [onBatchRenameNode]);

  const batchRenamePatternRef = useRef(batchRenamePattern);
  useEffect(() => { batchRenamePatternRef.current = batchRenamePattern; }, [batchRenamePattern]);

  const batchRenameIndexRef = useRef(batchRenameIndex);
  useEffect(() => { batchRenameIndexRef.current = batchRenameIndex; }, [batchRenameIndex]);

  const onHighlightSubmeshRef = useRef(onHighlightSubmesh);
  useEffect(() => { onHighlightSubmeshRef.current = onHighlightSubmesh; }, [onHighlightSubmesh]);

  // Face Orientation (Blue = Outward/Front, Red = Inward/Back) and Normal Vectors
  const [faceOrientation, setFaceOrientation] = useState(false);
  const [showNormals, setShowNormals] = useState(false);

  // Interactive Tools State
  const activeToolRef = useRef(activeTool);
  const symmetryEnabledRef = useRef(symmetryEnabled);
  const gridSnapRef = useRef(gridSnap);
  const [internalTool, setInternalTool] = useState(activeTool);
  const isReadOnlyMode = Boolean(isMeshesTabActive || viewportSource === 'assembly');
  const isReadOnlyModeRef = useRef(isReadOnlyMode);
  useEffect(() => {
    isReadOnlyModeRef.current = isReadOnlyMode;
    if (isReadOnlyMode) {
      if (transformControlsRef.current) transformControlsRef.current.detach();
      if (activeToolRef.current !== 'select' && activeToolRef.current !== 'boxSelect') {
        if (onToolChange) onToolChange('select');
        else setInternalTool('select');
      }
    }
  }, [isReadOnlyMode, onToolChange]);
  const [internalGridSnap, setInternalGridSnap] = useState(gridSnap);
  const [beamPreset, setBeamPreset] = useState('standard');
  const beamPresetRef = useRef('standard');
  const [nodePreset, setNodePreset] = useState('inherit');
  const nodePresetRef = useRef('inherit');
  const [surfacePreset, setSurfacePreset] = useState('inherit');
  const surfacePresetRef = useRef('inherit');

  const [pendingBeamStart, setPendingBeamStart] = useState(null);
  const pendingBeamStartRef = useRef(null);
  const [pendingTriNodes, setPendingTriNodes] = useState([]);
  const pendingTriNodesRef = useRef([]);
  const [pendingQuadNodes, setPendingQuadNodes] = useState([]);
  const pendingQuadNodesRef = useRef([]);

  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const hoveredNodeIdRef = useRef(null);
  const [hoveredNodeInfo, setHoveredNodeInfo] = useState(null);
  const hoveredNodeInfoRef = useRef(null);
  const hoveredBeamRef = useRef(null);
  const [hoveredBeamInfo, setHoveredBeamInfo] = useState(null);
  const pointerDownPosRef = useRef({ x: 0, y: 0 });
  const [cursorCoords, setCursorCoords] = useState(null);
  const [beamLength, setBeamLength] = useState(null);
  const viewPresetRef = useRef('iso');
  const daeInputRef = useRef(null);

  // Option 3: Visual Mesh (.dae) Overlay Manager & State
  const visualMeshManagerRef = useRef(null);
  if (!visualMeshManagerRef.current) {
    visualMeshManagerRef.current = new VisualMeshManager();
  }
  const shadingManagerRef = useRef(null);
  if (!shadingManagerRef.current) {
    shadingManagerRef.current = new ShadingManager();
  }
  const requestRenderRef = useRef(null);
  useEffect(() => {
    const sm = shadingManagerRef.current;
    const vmm = visualMeshManagerRef.current;
    if (sm) {
      sm.onChange = () => requestRenderRef.current?.();
    }
    return () => {
      sm?.dispose();
      vmm?.dispose();
      for (const tex of Object.values(blueprintTexturesRef.current || {})) {
        tex?.dispose?.();
      }
      blueprintTexturesRef.current = {};
    };
  }, []);
  const meshRenderModeByWorkspaceRef = useRef({
    jbeam: 'ghost',
    assembly: 'shaded',
    mechanical: 'ghost'
  });
  const [meshRenderMode, setMeshRenderMode] = useState(
    () => meshRenderModeByWorkspaceRef.current[activeWorkspace] || 'ghost'
  ); // 'ghost' | 'shaded'
  const handleSetMeshRenderMode = useCallback((nextMode) => {
    setMeshRenderMode((prev) => {
      const resolved = typeof nextMode === 'function' ? nextMode(prev) : nextMode;
      meshRenderModeByWorkspaceRef.current[activeWorkspace] = resolved;
      return resolved;
    });
  }, [activeWorkspace]);
  useEffect(() => {
    const preferred = meshRenderModeByWorkspaceRef.current[activeWorkspace] || 'ghost';
    setMeshRenderMode(preferred);
  }, [activeWorkspace]);
  const [meshVisible, setMeshVisible] = useState(true);
  const [internalMeshWireframe, setInternalMeshWireframe] = useState(false);
  const meshWireframe = propMeshWireframe !== null ? propMeshWireframe : internalMeshWireframe;
  const setMeshWireframe = onMeshWireframeChange || setInternalMeshWireframe;

  const [internalMeshOpacity, setInternalMeshOpacity] = useState(0.45);
  const meshOpacity = propMeshOpacity !== null ? propMeshOpacity : internalMeshOpacity;
  const setMeshOpacity = onMeshOpacityChange || setInternalMeshOpacity;
  const [meshStats, setMeshStats] = useState(null);
  const [internalIsolateMesh, setInternalIsolateMesh] = useState(true);

  // DAE Magnetic Vertex Snapping State (Mutually exclusive with Grid Snap)
  const [snapToMeshVertex, setSnapToMeshVertex] = useState(false);
  const snapToMeshVertexRef = useRef(false);
  useEffect(() => { snapToMeshVertexRef.current = snapToMeshVertex; }, [snapToMeshVertex]);

  // Combined Snap Mode: 'grid' or 'dae'
  const [snapMode, setSnapMode] = useState('grid');
  const snapModeRef = useRef('grid');
  useEffect(() => { snapModeRef.current = snapMode; }, [snapMode]);

  const handleToggleSnapMode = useCallback(() => {
    setSnapMode(prev => {
      const next = prev === 'grid' ? 'dae' : 'grid';
      snapModeRef.current = next;
      if (next === 'dae') {
        // Activate DAE snap and disable grid snap
        setSnapToMeshVertex(true);
        snapToMeshVertexRef.current = true;
        setInternalGridSnap(0);
        gridSnapRef.current = 0;
        if (onGridSnapChange) onGridSnapChange(0);
      } else {
        // Activate Grid snap (restore 0.1m) and disable DAE snap
        setSnapToMeshVertex(false);
        snapToMeshVertexRef.current = false;
        const restored = 0.1;
        setInternalGridSnap(restored);
        gridSnapRef.current = restored;
        if (onGridSnapChange) onGridSnapChange(restored);
      }
      return next;
    });
  }, [onGridSnapChange]);

  const handleToggleDaeSnapValue = useCallback(() => {
    setSnapToMeshVertex(prev => {
      const next = !prev;
      snapToMeshVertexRef.current = next;
      if (next) {
        setInternalGridSnap(0);
        gridSnapRef.current = 0;
        if (onGridSnapChange) onGridSnapChange(0);
      }
      return next;
    });
  }, [onGridSnapChange]);

  const handleToggleDaeSnap = handleToggleDaeSnapValue;

  // Multi-Node Selection State (Shift-Click & Box Marquee support)
  const [internalMultiSelectedNodes, setInternalMultiSelectedNodes] = useState([]);
  const multiSelectedNodes = propMultiSelectedNodes !== null ? propMultiSelectedNodes : internalMultiSelectedNodes;
  const setMultiSelectedNodes = useCallback((valOrFn) => {
    if (onMultiSelectChange) {
      if (typeof valOrFn === 'function') {
        onMultiSelectChange(valOrFn(multiSelectedNodesRef.current));
      } else {
        onMultiSelectChange(valOrFn);
      }
    }
    setInternalMultiSelectedNodes(valOrFn);
  }, [onMultiSelectChange]);

  const multiSelectedNodesRef = useRef([]);
  useEffect(() => { multiSelectedNodesRef.current = multiSelectedNodes; }, [multiSelectedNodes]);

  // Marquee Box Selection & Code Hover Overlay
  const [marqueeBox, setMarqueeBox] = useState(null);
  const isBoxSelectingRef = useRef(false);
  const codeHoverGroupRef = useRef(null);

  // PCA Symmetry Plane Detection Feedback
  const [mirrorPlaneFeedback, setMirrorPlaneFeedback] = useState(null);

  // Ghost Wheels, PressureWheels & Center of Gravity (CoG) Fitment State
  const [showPressureWheels, setShowPressureWheels] = useState(true);
  const [showGhostWheels, setShowGhostWheels] = useState(true);
  const [showCogMarker, setShowCogMarker] = useState(false);
  const [showTorsionBars, setShowTorsionBars] = useState(true);
  const [showSlideNodes, setShowSlideNodes] = useState(true);
  const [showAeroCoP, setShowAeroCoP] = useState(false);
  const [showAeroVectors, setShowAeroVectors] = useState(false);
  const [aeroStats, setAeroStats] = useState(null);
  const [showRefNodes, setShowRefNodes] = useState(false);
  const [showCamerasInternal, setShowCamerasInternal] = useState(false);
  const [refNodesData, setRefNodesData] = useState(null);
  const [camerasData, setCamerasData] = useState([]);
  const [viewportNodes, setViewportNodes] = useState({});
  const pressureWheelsGroupRef = useRef(null);
  const torsionBarsGroupRef = useRef(null);
  const slideNodesGroupRef = useRef(null);
  const mechanismsGroupRef = useRef(null);
  const envGroupRef = useRef(null);
  const lightsRef = useRef(null);
  const viewportSizeRef = useRef({ width: 800, height: 600 });
  const labelsGroupRef = useRef(null);
  const visualNodesDictRef = useRef({});
  const focusConnectedRef = useRef(null);

  const [showAxes, setShowAxes] = useState(true);
  const [xrayMode, setXrayMode] = useState(false);
  const [labelMode, setLabelMode] = useState('hovered'); // 'off' | 'hovered' | 'selected' | 'all'
  const [selectableFilter, setSelectableFilter] = useState({
    nodes: true,
    beams: true,
    triangles: true,
    wheels: true
  });
  const selectableFilterRef = useRef(selectableFilter);
  useEffect(() => { selectableFilterRef.current = selectableFilter; }, [selectableFilter]);

  const [triangleOpacity, setTriangleOpacity] = useState(() => appSettings?.triangleOpacity ?? 0.32);
  const [lightIntensity, setLightIntensity] = useState(() => appSettings?.lightIntensity ?? 1.0);

  useEffect(() => {
    if (!envGroupRef.current) return;
    envGroupRef.current.visible = true;
    const gridObj = envGroupRef.current.getObjectByName('ground_grid');
    if (gridObj) gridObj.visible = (appSettings?.showGrid !== false);
    const axesObj = envGroupRef.current.getObjectByName('origin_axes');
    if (axesObj) axesObj.visible = Boolean(showAxes);
  }, [appSettings?.showGrid, showAxes]);

  useEffect(() => {
    if (!lightsRef.current) return;
    const scale = Math.max(0.2, Math.min(2.5, Number(lightIntensity) || 1.0));
    const shadedMul = meshRenderMode === 'shaded' ? 0.35 : 1.0;
    if (lightsRef.current.hemiLight) {
      lightsRef.current.hemiLight.userData.baseIntensity = 1.35 * scale;
      lightsRef.current.hemiLight.intensity = 1.35 * scale * shadedMul;
    }
    if (lightsRef.current.dirLight1) {
      lightsRef.current.dirLight1.userData.baseIntensity = 1.35 * scale;
      lightsRef.current.dirLight1.intensity = 1.35 * scale * shadedMul;
    }
    if (lightsRef.current.dirLight2) {
      lightsRef.current.dirLight2.userData.baseIntensity = 0.55 * scale;
      lightsRef.current.dirLight2.intensity = 0.55 * scale * shadedMul;
    }
  }, [lightIntensity, meshRenderMode]);
  const aeroGroupRef = useRef(null);
  const refNodesGroupRef = useRef(null);
  const camerasGroupRef = useRef(null);
  const [showHeatmapsDropdown, setShowHeatmapsDropdown] = useState(false);
  const heatmapsMenuRef = useRef(null);
  const [showPhysicsMenu, setShowPhysicsMenu] = useState(false);
  const physicsMenuRef = useRef(null);
  const [showViewMenu, setShowViewMenu] = useState(false);
  const viewMenuRef = useRef(null);

  // Connected Topology Focus (Neighborhood X-Ray)
  const [focusConnectedTopology, setFocusConnectedTopology] = useState(true);
  const focusConnectedTopologyRef = useRef(focusConnectedTopology);
  useEffect(() => { focusConnectedTopologyRef.current = focusConnectedTopology; }, [focusConnectedTopology]);
  const focusStatsRef = useRef(null);

  // 3D View Mode Dropdown State
  const [showViewModeDropdown, setShowViewModeDropdown] = useState(false);
  const viewModeMenuRef = useRef(null);

  // Multi-Part Clash Inspector Popover & 3D Highlight Toggle
  const [showClashPopover, setShowClashPopover] = useState(false);
  const [highlightClashesIn3D, setHighlightClashesIn3D] = useState(false);
  const clashMenuRef = useRef(null);

  // DAE Visual Mesh Dropdown State
  const [showDaeDropdown, setShowDaeDropdown] = useState(false);
  const daeMenuRef = useRef(null);

  // Responsive Viewport Toolbar State
  const [viewportWidth, setViewportWidth] = useState(1200);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const overflowMenuRef = useRef(null);

  const toggleHeaderMenu = useCallback((menuName) => {
    setShowViewModeDropdown(prev => (menuName === 'viewMode' ? !prev : false));
    setShowClashPopover(prev => (menuName === 'clash' ? !prev : false));
    setShowPhysicsMenu(prev => (menuName === 'physics' ? !prev : false));
    setShowViewMenu(prev => (menuName === 'view' ? !prev : false));
    setShowDaeDropdown(prev => (menuName === 'dae' ? !prev : false));
    setShowOverflowMenu(prev => (menuName === 'overflow' ? !prev : false));
  }, []);

  // Viewport Canvas Background Tone (driven by Settings appSettings.viewportBg)
  const [localViewportBg, setLocalViewportBg] = useState(() => {
    try {
      return localStorage.getItem('jbeam_viewport_bg') || 'editorGray';
    } catch {
      return 'editorGray';
    }
  });
  const viewportBg = appSettings?.viewportBg || localViewportBg;
  const setViewportBg = useCallback((nextBg) => {
    setLocalViewportBg(nextBg);
    if (onUpdateAppSettings && appSettings) {
      onUpdateAppSettings({ ...appSettings, viewportBg: nextBg });
    }
  }, [appSettings, onUpdateAppSettings]);

  // Synchronize Scene Background with Selected Preset
  useEffect(() => {
    const preset = VIEWPORT_BG_PRESETS[viewportBg] || VIEWPORT_BG_PRESETS.editorGray;
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(preset.threeColor);
    }
    if (rendererRef.current) {
      rendererRef.current.setClearColor(preset.threeColor, 1);
    }
    if (containerRef.current) {
      containerRef.current.style.backgroundColor = preset.hex;
    }
    try {
      localStorage.setItem('jbeam_viewport_bg', viewportBg);
    } catch {
      // ignore
    }
  }, [viewportBg]);

  // Synchronize across detached & main windows
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'jbeam_viewport_bg' && e.newValue && VIEWPORT_BG_PRESETS[e.newValue]) {
        setViewportBg(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (heatmapsMenuRef.current && !heatmapsMenuRef.current.contains(e.target)) {
        setShowHeatmapsDropdown(false);
      }
      if (physicsMenuRef.current && !physicsMenuRef.current.contains(e.target)) {
        setShowPhysicsMenu(false);
      }
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target)) {
        setShowViewMenu(false);
      }
      if (viewModeMenuRef.current && !viewModeMenuRef.current.contains(e.target)) {
        setShowViewModeDropdown(false);
      }
      if (daeMenuRef.current && !daeMenuRef.current.contains(e.target)) {
        setShowDaeDropdown(false);
      }
      if (clashMenuRef.current && !clashMenuRef.current.contains(e.target)) {
        setShowClashPopover(false);
      }
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target)) {
        setShowOverflowMenu(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowHeatmapsDropdown(false);
        setShowPhysicsMenu(false);
        setShowViewMenu(false);
        setShowViewModeDropdown(false);
        setShowDaeDropdown(false);
        setShowClashPopover(false);
        setShowOverflowMenu(false);
      }
    };
    if (showHeatmapsDropdown || showPhysicsMenu || showViewMenu || showViewModeDropdown || showDaeDropdown || showClashPopover || showOverflowMenu) {
      document.addEventListener('pointerdown', handleOutsideClick);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('pointerdown', handleOutsideClick);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [showHeatmapsDropdown, showPhysicsMenu, showViewMenu, showViewModeDropdown, showDaeDropdown, showClashPopover, showOverflowMenu]);

  const [massStats, setMassStats] = useState({
    totalMassKg: 0,
    totalMassLbs: 0,
    frontWeightPercent: 50,
    rearWeightPercent: 50,
    leftWeightPercent: 50,
    rightWeightPercent: 50
  });

  const effectiveIsolateMesh = isolateMatchingMesh !== undefined ? isolateMatchingMesh : internalIsolateMesh;
  const handleToggleIsolate = onToggleIsolateMesh || (() => setInternalIsolateMesh(v => !v));

  // Resolve which nodes belong to the currently highlighted flexbody submesh
  const highlightedFlexbodyNodeIds = useMemo(() => {
    if (!highlightedSubmesh || !jbeamParts) return new Set();
    const resolved = resolveFlexbodyAssociations(jbeamParts);
    const boundNodes = resolved.getBoundNodesForMesh(highlightedSubmesh);
    return new Set(boundNodes);
  }, [highlightedSubmesh, jbeamParts]);

  // Merge external context parts from workspace assembly + other open tabs (excluding currently active/shown parts)
  // Used both for PressureWheels inheritance across folders/standalone tabs and cross-part virtual beams
  const externalWheelContextParts = useMemo(() => {
    const merged = {};
    const addSource = (src) => {
      if (!src || typeof src !== 'object') return;
      for (const pKey of Object.keys(src)) {
        if (pKey === '__meta' || (jbeamParts && jbeamParts[pKey])) continue;
        merged[pKey] = src[pKey];
      }
    };
    addSource(compositeVehicleParts);
    addSource(openTabsBackgroundParts);
    return merged;
  }, [compositeVehicleParts, openTabsBackgroundParts, jbeamParts]);

  // Extract external nodes from external context parts for cross-part virtual beams & wheel spindle lookup
  const externalNodes = useMemo(() => {
    const map = {};
    for (const pKey of Object.keys(externalWheelContextParts)) {
      const part = externalWheelContextParts[pKey];
      if (part?.nodes) {
        for (const nKey of Object.keys(part.nodes).filter(k => k !== '__meta')) {
          map[nKey] = part.nodes[nKey];
        }
      }
    }
    return map;
  }, [externalWheelContextParts]);

  // Statistics for floating 3D Heatmap Legend HUD
  const heatmapStats = useMemo(() => {
    const partKeys = jbeamParts ? Object.keys(jbeamParts).filter(k => k !== '__meta') : [];
    if (partKeys.length === 0) {
      return {
        mass: { min: '0.0 kg', mid: '0.0 kg', max: '0.0 kg' },
        stiffness: { min: '0 N/m', mid: '0 N/m', max: '0 N/m' },
        deform: { min: '0N', mid: '0N', max: '0N' },
        strength: { min: '0N', mid: '0N', max: '0N' }
      };
    }
    const allNodes = {};
    const allBeams = {};
    for (const pKey of partKeys) {
      const p = jbeamParts[pKey];
      if (p?.nodes) Object.assign(allNodes, p.nodes);
      if (p?.beams) Object.assign(allBeams, p.beams);
    }
    if (Object.keys(allNodes).length === 0 && Object.keys(allBeams).length === 0) {
      return {
        mass: { min: '0.0 kg', mid: '0.0 kg', max: '0.0 kg' },
        stiffness: { min: '0 N/m', mid: '0 N/m', max: '0 N/m' },
        deform: { min: '0N', mid: '0N', max: '0N' },
        strength: { min: '0N', mid: '0N', max: '0N' }
      };
    }
    const m = calculateNodeMassStats(allNodes);
    const s = calculateBeamStiffnessStats(allBeams);
    const d = calculateBeamDeformStats(allBeams);
    const str = calculateBeamStrengthStats(allBeams);

    const formatSpring = (val) => {
      if (val >= 1e6) return `${(val / 1e6).toFixed(1)}M N/m`;
      if (val >= 1e3) return `${Math.round(val / 1e3)}k N/m`;
      return `${Math.round(val)} N/m`;
    };

    const formatDeform = (val) => {
      if (val >= 1e6) return `${(val / 1e6).toFixed(1)}MN`;
      if (val >= 1e3) return `${Math.round(val / 1e3)}kN`;
      return `${Math.round(val)}N`;
    };

    return {
      mass: {
        min: `${m.minWeight.toFixed(1)} kg`,
        mid: `${((m.minWeight + m.maxWeight) / 2).toFixed(1)} kg`,
        max: `${m.maxWeight.toFixed(1)} kg`
      },
      stiffness: {
        min: formatSpring(s.minSpring),
        mid: formatSpring(Math.pow(10, (Math.log10(s.minSpring) + Math.log10(s.maxSpring)) / 2)),
        max: formatSpring(s.maxSpring)
      },
      deform: {
        min: formatDeform(d.minDeform),
        mid: formatDeform((d.minDeform + d.maxDeform) / 2),
        max: formatDeform(d.maxDeform)
      },
      strength: {
        min: formatDeform(str.minStrength),
        mid: formatDeform((str.minStrength + str.maxStrength) / 2),
        max: formatDeform(str.maxStrength)
      }
    };
  }, [jbeamParts]);

  // Overlay preview meshes
  const ghostMeshRef = useRef(null);
  const mirrorGhostMeshRef = useRef(null);
  const snapRingRef = useRef(null);
  const rubberBandLineRef = useRef(null);
  const triPreviewMeshRef = useRef(null);
  const normalArrowRef = useRef(null);

  useEffect(() => {
    activeToolRef.current = activeTool || internalTool;
    setInternalTool(activeTool || internalTool);
  }, [activeTool, internalTool]);

  useEffect(() => {
    symmetryEnabledRef.current = symmetryEnabled;
  }, [symmetryEnabled]);

  useEffect(() => {
    if (gridSnap !== undefined) {
      gridSnapRef.current = gridSnap;
      setInternalGridSnap(gridSnap);
    }
  }, [gridSnap]);

  useEffect(() => {
    if (transformControlsRef.current) {
      const snapVal = !snapToMeshVertex && internalGridSnap > 0 ? internalGridSnap : null;
      transformControlsRef.current.setTranslationSnap(snapVal);
    }
  }, [internalGridSnap, snapToMeshVertex]);

  useEffect(() => {
    beamPresetRef.current = beamPreset;
  }, [beamPreset]);

  useEffect(() => {
    nodePresetRef.current = nodePreset;
  }, [nodePreset]);

  useEffect(() => {
    surfacePresetRef.current = surfacePreset;
  }, [surfacePreset]);

  useEffect(() => {
    pendingBeamStartRef.current = pendingBeamStart;
  }, [pendingBeamStart]);

  useEffect(() => {
    pendingTriNodesRef.current = pendingTriNodes;
  }, [pendingTriNodes]);

  const [visibility, setVisibility] = useState({
    nodes: true,
    beams: true,
    triangles: true,
    labels: false,
    grid: true
  });
  const [viewPreset, setViewPreset] = useState('iso');
  const [isPanMode, setIsPanMode] = useState(false);
  const isPanModeRef = useRef(false);

  useEffect(() => {
    isPanModeRef.current = isPanMode;
    const orbitControls = orbitControlsRef.current;
    if (orbitControls) {
      orbitControls.mouseButtons.LEFT = isPanMode ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    }
  }, [isPanMode]);
  const [colorMode, setColorMode] = useState('default'); // 'default' (Normal creation view) or 'type' (physics classification)
  const [activeCrashGroup, setActiveCrashGroup] = useState(null);
  const [crashGroupType, setCrashGroupType] = useState('all'); // 'all', 'breakGroup', 'deformGroup'
  const crashZones = useMemo(() => extractCrashZones(jbeamParts), [jbeamParts]);

  // Smart Context-Aware Physics Detection across loaded parts
  const detectedPhysics = useMemo(() => {
    if (!jbeamParts || typeof jbeamParts !== 'object') {
      return {
        wheelCount: 0,
        torsionBarCount: 0,
        railCount: 0,
        slideNodeCount: 0,
        thrusterCount: 0,
        couplerCount: 0,
        propCount: 0,
        lightCount: 0,
        hasRailsOrSlideNodes: false,
        hasRefNodes: false,
        cameraCount: 0,
        hasAero: false
      };
    }
    let wheelCount = 0;
    let torsionBarCount = 0;
    let railCount = 0;
    let slideNodeCount = 0;
    let thrusterCount = 0;
    let couplerCount = 0;
    let propCount = 0;
    let lightCount = 0;
    let hasRailsOrSlideNodes = false;
    try {
      const wheels = extractPressureWheels(jbeamParts, externalWheelContextParts);
      wheelCount = wheels ? wheels.length : 0;
    } catch {}
    try {
      const tbars = extractTorsionBars(jbeamParts);
      torsionBarCount = tbars ? tbars.length : 0;
    } catch {}
    try {
      const { rails, slideNodes } = extractRailsAndSlideNodes(jbeamParts);
      railCount = rails ? Object.keys(rails).length : 0;
      slideNodeCount = slideNodes ? slideNodes.length : 0;
      hasRailsOrSlideNodes = Boolean(railCount > 0 || slideNodeCount > 0);
    } catch {}
    try {
      const mechs = extractMechanisms(jbeamParts);
      thrusterCount = mechs.thrusters.length;
      couplerCount = mechs.couplers.length;
      propCount = mechs.props.length;
      lightCount = mechs.lights.length;
    } catch {}
    const hasRefNodes = Boolean(refNodesData?.valid);
    const cameraCount = camerasData ? camerasData.length : 0;
    const hasAero = Boolean(aeroStats?.valid);

    return {
      wheelCount,
      torsionBarCount,
      railCount,
      slideNodeCount,
      thrusterCount,
      couplerCount,
      propCount,
      lightCount,
      hasRailsOrSlideNodes,
      hasRefNodes,
      cameraCount,
      hasAero
    };
  }, [jbeamParts, externalWheelContextParts, refNodesData, camerasData, aeroStats]);

  // Live $variables Tuning State & Resolved Parts
  const [varOverrides, setVarOverrides] = useState({});

  const declaredVariables = useMemo(() => {
    if (!jbeamParts || typeof jbeamParts !== 'object') return [];
    const seen = new Map();
    for (const [pk, part] of Object.entries(jbeamParts)) {
      if (pk === '__meta' || !part?.variablesMap) continue;
      for (const [vName, vDef] of Object.entries(part.variablesMap)) {
        if (!vDef || typeof vDef !== 'object') continue;
        const min = Number(vDef.min);
        const max = Number(vDef.max);
        const defVal = Number(vDef.val ?? vDef.default ?? 0);
        if (!Number.isFinite(defVal)) continue;
        if (!seen.has(vName)) {
          seen.set(vName, {
            name: vName,
            title: vDef.title || vName,
            unit: vDef.unit || '',
            defaultVal: defVal,
            min: Number.isFinite(min) ? min : defVal - Math.abs(defVal || 1),
            max: Number.isFinite(max) ? max : defVal + Math.abs(defVal || 1),
            step: Number(vDef.step) > 0 ? Number(vDef.step) : 0.01
          });
        }
      }
    }
    return Array.from(seen.values());
  }, [jbeamParts]);

  const tunedJbeamParts = useMemo(() => {
    const overrideKeys = Object.keys(varOverrides);
    if (!jbeamParts || overrideKeys.length === 0) return jbeamParts;

    const mergedVars = {};
    for (const v of declaredVariables) {
      mergedVars[v.name] = varOverrides[v.name] !== undefined ? varOverrides[v.name] : v.defaultVal;
    }

    const cloned = {};
    for (const [pk, part] of Object.entries(jbeamParts)) {
      if (pk === '__meta' || !part || typeof part !== 'object') {
        cloned[pk] = part;
        continue;
      }
      const nextPart = { ...part };
      if (part.nodes && typeof part.nodes === 'object') {
        const nextNodes = {};
        for (const [nk, nObj] of Object.entries(part.nodes)) {
          if (nk === '__meta' || !nObj || typeof nObj !== 'object') {
            nextNodes[nk] = nObj;
            continue;
          }
          const rawPos = nObj.__meta?.rawPositions;
          const rawProps = nObj.__meta?.rawProps;
          if (!rawPos && !rawProps) {
            nextNodes[nk] = nObj;
            continue;
          }
          const nextNode = { ...nObj };
          if (rawPos) {
            for (const [prop, expr] of Object.entries(rawPos)) {
              const ev = evaluateJBeamValue(expr, mergedVars);
              if (typeof ev === 'number' && Number.isFinite(ev)) nextNode[prop] = ev;
            }
          }
          if (rawProps) {
            for (const [prop, expr] of Object.entries(rawProps)) {
              nextNode[prop] = evaluateJBeamValue(expr, mergedVars);
            }
          }
          nextNodes[nk] = nextNode;
        }
        nextPart.nodes = nextNodes;
      }
      cloned[pk] = nextPart;
    }
    return cloned;
  }, [jbeamParts, varOverrides, declaredVariables]);

  // Helper to extract symmetric bilateral base name so matching bilateral sides (_FL & _FR, _L & _R) share colors
  const getSymmetricBaseName = (rawName) => {
    return extractSymmetricBaseName(rawName);
  };

  const {
    PART_FLEXBODY_PALETTE,
    flexbodyAssociations,
    partsAndFlexbodiesData,
    isolatedPartKeys,
    setIsolatedPartKeys,
    soloFileGroupKey,
    setSoloFileGroupKey,
    soloFamilyKey,
    setSoloFamilyKey,
    soloPartKey,
    setSoloPartKey,
    hiddenFlexbodyNames,
    setHiddenFlexbodyNames,
    soloFlexbodyName,
    setSoloFlexbodyName,
    expandedFileGroupKeys,
    setExpandedFileGroupKeys,
    expandedFamilyKeys,
    setExpandedFamilyKeys,
    expandedPartKeys,
    setExpandedPartKeys,
    explorerSearchQuery,
    setExplorerSearchQuery,
    soloFlexbodyPartKeys,
    hasActiveIsolation,
    clearAllIsolation,
    toggleHideUnhideAll,
    isPartVisible,
    toggleFileGroupVisibility,
    toggleSoloFileGroup,
    toggleExpandFileGroup,
    toggleFamilyVisibility,
    toggleSoloFamily,
    toggleExpandFamily,
    togglePartVisibility,
    toggleSoloPart,
    toggleFlexbodyVisibility,
    toggleSoloFlexbody,
    toggleExpandPart,
    filteredFileGroups,
    filteredFamilies,
    totalFilteredVariants,
    totalFilteredFlexbodies,
    activeMatchingMeshNames,
    jbeamDefinesFlexbodies
  } = usePartIsolation({
    jbeamParts,
    meshStats,
    visualMeshManagerRef
  });

  const {
    isHudOpen,
    setIsHudOpen,
    hudActiveTab,
    setHudActiveTab,
    activeHeatmap,
    setActiveHeatmap,
    isColorHudCollapsed,
    setIsColorHudCollapsed,
    typeFilters,
    setTypeFilters,
    toggleTypeFilter,
    soloTypeFilter,
    resetTypeFilterGroup,
    showAllTypes,
    hasActiveTypeFilter,
    isNormalClean,
    handleResetToNormal,
    effectiveNodeColorMode,
    effectiveBeamColorMode,
    vehicleCounts
  } = useViewportFilters({
    jbeamParts,
    externalNodes,
    colorMode,
    setColorMode,
    activeCrashGroup,
    setActiveCrashGroup,
    hasActiveIsolation,
    clearAllIsolation
  });

  const [showFrontIndicator, setShowFrontIndicator] = useState(true);

  const updateTransformGizmoAttachmentRef = useRef(null);

  // Helper to match node meshes by ID (supports scoped and unscoped IDs)
  const matchesNode = (c, id) => {
    if (!c || !id) return false;
    const cid = c.userData?.id;
    const cName = c.name;
    return cid === id ||
           cName === `node_${id}` ||
           (cid && String(id).endsWith(`_${cid}`)) ||
           (cid && String(cid).endsWith(`_${id}`)) ||
           (c.userData?.partName && (cid === `${c.userData.partName}_${id}` || id === `${c.userData.partName}_${cid}`));
  };

  // Helper to attach/detach TransformControls gizmo to selected nodes
  // Supports both 'select' and 'boxSelect' modes
  const updateTransformGizmoAttachment = useCallback((customMulti = null, customSingleId = null) => {
    if (!transformControlsRef.current || !nodesGroupRef.current) return;
    if (isReadOnlyModeRef.current) {
      transformControlsRef.current.detach();
      return;
    }
    const curTool = activeToolRef.current;
    if (curTool !== 'select' && curTool !== 'boxSelect') {
      transformControlsRef.current.detach();
      return;
    }

    const multi = customMulti !== null ? customMulti : (multiSelectedNodesRef.current || []);
    if (multi.length > 1) {
      const center = new THREE.Vector3();
      let count = 0;
      for (const nid of multi) {
        const m = nodesGroupRef.current.children.find(c => matchesNode(c, nid));
        if (m) { center.add(m.position); count++; }
      }
      if (count > 0) {
        center.multiplyScalar(1 / count);
        multiSelectPivotRef.current.position.copy(center);
        transformControlsRef.current.attach(multiSelectPivotRef.current);
      } else {
        transformControlsRef.current.detach();
      }
    } else {
      const activeNodeId = (typeof customSingleId === 'string' && customSingleId)
        ? customSingleId
        : ((typeof selectedNodeId === 'string' && selectedNodeId)
            ? selectedNodeId
            : (multi.length === 1 ? multi[0] : null));
      if (activeNodeId) {
        const targetMesh = nodesGroupRef.current.children.find(c => matchesNode(c, activeNodeId));
        if (targetMesh) {
          transformControlsRef.current.attach(targetMesh);
        } else {
          transformControlsRef.current.detach();
        }
      } else {
        transformControlsRef.current.detach();
      }
    }
  }, [selectedNodeId, multiSelectedNodes]);

  useEffect(() => {
    updateTransformGizmoAttachmentRef.current = updateTransformGizmoAttachment;
    updateTransformGizmoAttachment();
  }, [updateTransformGizmoAttachment, selectedNodeId, multiSelectedNodes, internalTool]);

  // Switch tools helper
  const handleSetTool = (newTool) => {
    setInternalTool(newTool);
    activeToolRef.current = newTool;
    if (onToolChange) onToolChange(newTool);

    // Reset pending creation states
    setPendingBeamStart(null);
    pendingBeamStartRef.current = null;
    setPendingTriNodes([]);
    pendingTriNodesRef.current = [];

    // Hide previews
    if (ghostMeshRef.current) ghostMeshRef.current.visible = false;
    if (mirrorGhostMeshRef.current) mirrorGhostMeshRef.current.visible = false;
    if (snapRingRef.current) snapRingRef.current.visible = false;
    if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
    if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
    if (normalArrowRef.current) normalArrowRef.current.visible = false;

    // Enable/disable transform gizmo depending on mode (supports both 'select' and 'boxSelect')
    if (transformControlsRef.current) {
      if ((newTool === 'select' || newTool === 'boxSelect') && nodesGroupRef.current) {
        updateTransformGizmoAttachment();
      } else {
        transformControlsRef.current.detach();
      }
    }
  };

  // Cycle Grid Snap Step (Mutually exclusive with DAE Snap)
  const cycleGridSnap = () => {
    const curIdx = GRID_SNAP_STEPS.indexOf(internalGridSnap);
    const nextIdx = (curIdx + 1) % GRID_SNAP_STEPS.length;
    const nextSnap = GRID_SNAP_STEPS[nextIdx];
    setInternalGridSnap(nextSnap);
    gridSnapRef.current = nextSnap;
    if (onGridSnapChange) onGridSnapChange(nextSnap);

    // If enabling a grid snap step, deactivate DAE vertex snap so they don't interfere
    if (nextSnap > 0) {
      setSnapToMeshVertex(false);
      snapToMeshVertexRef.current = false;
    }
  };

  // Cancel Tool Creation
  const handleCancelTool = () => {
    if (pendingBeamStartRef.current) {
      setPendingBeamStart(null);
      pendingBeamStartRef.current = null;
      if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
    } else if (pendingTriNodesRef.current.length > 0) {
      setPendingTriNodes([]);
      pendingTriNodesRef.current = [];
      if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
      if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
      if (normalArrowRef.current) normalArrowRef.current.visible = false;
    } else if (pendingQuadNodesRef.current.length > 0) {
      setPendingQuadNodes([]);
      pendingQuadNodesRef.current = [];
      if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
      if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
      if (normalArrowRef.current) normalArrowRef.current.visible = false;
    } else {
      handleSetTool('select');
    }
  };

  // Quick-Connect Selected Nodes into Beam, Triangle, or Quad ("F" key)
  const handleQuickConnect = () => {
    const nodes = multiSelectedNodesRef.current.length >= 2
      ? multiSelectedNodesRef.current
      : (selectedNodeId ? [selectedNodeId] : []);
    if (nodes.length >= 2 && onQuickConnectRef.current) {
      onQuickConnectRef.current(nodes);
    }
  };

  // Extrude Selected Nodes with Beams and Cross-Bracing ("E" key)
  const handleExtrude = (delta = [0, -0.3, 0]) => {
    const nodes = multiSelectedNodesRef.current.length > 0
      ? multiSelectedNodesRef.current
      : (selectedNodeId ? [selectedNodeId] : []);
    if (nodes.length > 0 && onExtrudeNodesRef.current) {
      onExtrudeNodesRef.current({
        nodeIds: nodes,
        delta,
        properties: BEAM_PRESETS[beamPresetRef.current]?.properties || {}
      });
    }
  };

  // Subdivide Selected Beam into Two Segments ("W" key)
  const handleSubdivideSelectedBeam = () => {
    if (selectedBeamInfo && onSubdivideBeamRef.current) {
      onSubdivideBeamRef.current(selectedBeamInfo);
    }
  };

  // Analyze Model Symmetry via Principal Component Analysis (PCA)
  const handleDetectPlanes = () => {
    if (!jbeamParts) return;
    const nodesList = [];
    const partKeys = Object.keys(jbeamParts).filter(k => k !== '__meta');
    for (const pk of partKeys) {
      const p = jbeamParts[pk];
      if (p?.nodes) {
        for (const [nid, nObj] of Object.entries(p.nodes)) {
          if (nid === '__meta') continue;
          nodesList.push({ id: nid, pos: extractNodeCoords(nObj) });
        }
      }
    }
    const planes = detectAllMirrorPlanes(nodesList);
    if (planes.length > 0) {
      const top = planes[0];
      setMirrorPlaneFeedback(`Top Symmetry: ${top.label} (${top.symmetryPercentage}% across ${top.totalNodes} nodes)`);
      setTimeout(() => setMirrorPlaneFeedback(null), 5000);
      if (onDetectMirrorPlanes) onDetectMirrorPlanes(planes);
    }
  };

  // Delete Click Helper (Handles multi-selected nodes, single nodes, beams, and surfaces)
  const handleDeleteClick = () => {
    const fn = onDeleteSelectedRef.current || onDeleteSelected;
    if (!fn) return;
    const curMulti = multiSelectedNodesRef.current;
    const curNid = selectedNodeIdRef.current || selectedNodeId;
    const curBeam = selectedBeamInfoRef.current || selectedBeamInfo || selectedBeamKeyRef.current || selectedBeamKey;
    const curSurf = selectedSurfaceInfoRef.current || selectedSurfaceInfo;

    if (curMulti && curMulti.length > 1) {
      fn('nodes', curMulti);
    } else if (curNid) {
      fn('node', curNid);
    } else if (curBeam) {
      fn('beam', curBeam);
    } else if (curSurf) {
      fn('surface', curSurf);
    }
  };

  const fitToStructureRef = useRef(null);

  useViewportScene({
    containerRef,
    sceneRef,
    cameraRef,
    rendererRef,
    orbitControlsRef,
    transformControlsRef,
    multiSelectPivotRef,
    multiDragStateRef,
    isTransformInteractingRef,
    blueprintGroupRef,
    isTransformDraggingRef,
    justFinishedTransformDragRef,
    structureGroupRef,
    nodesGroupRef,
    beamsGroupRef,
    surfacesGroupRef,
    frontIndicatorGroupRef,
    nodePosMapRef,
    jbeamPartsRef,
    onNodeMovedRef,
    onLiveNodeMoveRef,
    onAddNodeRef,
    onAddBeamRef,
    onAddTriangleRef,
    onAddQuadRef,
    onSubdivideBeamRef,
    onSelectNodeRef,
    onSelectBeamRef,
    onSelectSurfaceRef,
    onSelectWheelRef,
    onSelectTorsionBarRef,
    onSelectSlideNodeRef,
    onSelectMechanismRef,
    onBatchRenameNodeRef,
    onHighlightSubmeshRef,
    activeToolRef,
    symmetryEnabledRef,
    gridSnapRef,
    isReadOnlyModeRef,
    beamPresetRef,
    nodePresetRef,
    surfacePresetRef,
    setPendingBeamStart,
    pendingBeamStartRef,
    setPendingTriNodes,
    pendingTriNodesRef,
    setPendingQuadNodes,
    pendingQuadNodesRef,
    setHoveredNodeId,
    hoveredNodeIdRef,
    setHoveredNodeInfo,
    hoveredNodeInfoRef,
    hoveredBeamRef,
    setHoveredBeamInfo,
    pointerDownPosRef,
    setCursorCoords,
    setBeamLength,
    viewPresetRef,
    visualMeshManagerRef,
    snapToMeshVertexRef,
    snapModeRef,
    handleToggleDaeSnapValue,
    setMultiSelectedNodes,
    multiSelectedNodesRef,
    setMarqueeBox,
    isBoxSelectingRef,
    codeHoverGroupRef,
    pressureWheelsGroupRef,
    torsionBarsGroupRef,
    slideNodesGroupRef,
    mechanismsGroupRef,
    envGroupRef,
    lightsRef,
    viewportSizeRef,
    requestRenderRef,
    selectableFilterRef,
    setFocusConnectedTopology,
    setViewportWidth,
    viewportBg,
    ghostMeshRef,
    mirrorGhostMeshRef,
    snapRingRef,
    rubberBandLineRef,
    triPreviewMeshRef,
    normalArrowRef,
    setViewPreset,
    setIsPanMode,
    isPanModeRef,
    updateTransformGizmoAttachmentRef,
    matchesNode,
    handleSetTool,
    cycleGridSnap,
    handleCancelTool,
    handleQuickConnect,
    handleExtrude,
    handleDeleteClick,
    appSettings,
    selectedNodeId,
    onMultiSelectChange,
    jbeamParts,
    fitToStructureRef
  });
  // Update Blueprint 3D reference planes
  useEffect(() => {
    const group = blueprintGroupRef.current;
    if (!group) return;

    // Clear existing planes
    clearAndDisposeGroup(group);

    if (!blueprintConfig) {
      requestRenderRef.current?.();
      return;
    }

    const activeUrls = new Set();
    const planes = ['side', 'front', 'top'];
    const textureLoader = new THREE.TextureLoader();

    planes.forEach(planeType => {
      const cfg = blueprintConfig[planeType];
      if (!cfg || !cfg.enabled || !cfg.imageUrl) return;
      activeUrls.add(cfg.imageUrl);

      const existingTex = blueprintTexturesRef.current[cfg.imageUrl];
      if (existingTex) {
        const mesh = buildBlueprintMesh(planeType, cfg, existingTex);
        if (mesh) group.add(mesh);
      } else {
        textureLoader.load(
          cfg.imageUrl,
          (tex) => {
            blueprintTexturesRef.current[cfg.imageUrl] = tex;
            if (blueprintGroupRef.current) {
              const mesh = buildBlueprintMesh(planeType, cfg, tex);
              if (mesh) blueprintGroupRef.current.add(mesh);
              requestRenderRef.current?.();
            }
          },
          undefined,
          (err) => {
            console.warn('[JBeamViewport] Failed to load blueprint texture:', cfg.imageUrl, err);
          }
        );
      }
    });

    // Evict textures for removed blueprint image URLs
    for (const [url, tex] of Object.entries(blueprintTexturesRef.current)) {
      if (!activeUrls.has(url)) {
        tex?.dispose?.();
        delete blueprintTexturesRef.current[url];
      }
    }
    requestRenderRef.current?.();
  }, [blueprintConfig]);

  // Update 3D Geometry when jbeamParts or selection changes
  useEffect(() => {
    const structureGroup = structureGroupRef.current;
    if (!structureGroup) return;

    // Clear and recursively dispose previous dynamic meshes (including nested Groups & CanvasTexture labels)
    clearAndDisposeGroup(structureGroup);

    // Always clear dynamic scene element refs when geometry updates so stale elements are never accessed
    beamsGroupRef.current = null;
    nodesGroupRef.current = null;
    surfacesGroupRef.current = null;
    nodePosMapRef.current = new Map();
    hoveredBeamRef.current = null;
    hoveredNodeIdRef.current = null;
    hoveredNodeInfoRef.current = null;

    if (transformControlsRef.current) transformControlsRef.current.detach();
    if (snapRingRef.current) snapRingRef.current.visible = false;
    if (ghostMeshRef.current) ghostMeshRef.current.visible = false;
    if (mirrorGhostMeshRef.current) mirrorGhostMeshRef.current.visible = false;
    if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
    if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
    if (normalArrowRef.current) normalArrowRef.current.visible = false;

    const activeParts = tunedJbeamParts || jbeamParts;
    if (!activeParts || typeof activeParts !== 'object') return;

    const partKeys = Object.keys(activeParts).filter(k => k !== '__meta');
    if (partKeys.length === 0) return;
    let mergedNodes = {};
    let mergedBeams = {};
    let mergedTriangles = {};
    let mergedQuads = {};
    const nodePosMap = new Map();

    // Check if part is visible under active file, family, part, or flexbody isolation
    const isPartVisible = (pk) => {
      if (activeParts[pk]?.__hidden) return false;
      if (soloPartKey) return pk === soloPartKey;
      if (soloFileGroupKey) {
        const fgKey = partsAndFlexbodiesData?.partFileGroupMap?.get(pk);
        if (fgKey !== soloFileGroupKey) return false;
      }
      if (soloFamilyKey) {
        const famKey = partsAndFlexbodiesData?.partFamilyMap?.get(pk);
        if (famKey !== soloFamilyKey) return false;
      }
      if (soloFlexbodyName && soloFlexbodyPartKeys) {
        if (!soloFlexbodyPartKeys.has(pk)) return false;
      }
      return !isolatedPartKeys.has(pk);
    };

    // If soloFlexbodyName is active, resolve its bound node IDs
    const soloNodeIds = (soloFlexbodyName && flexbodyAssociations)
      ? new Set(flexbodyAssociations.getBoundNodesForMesh(soloFlexbodyName) || [])
      : null;

    for (const partKey of partKeys) {
      if (!isPartVisible(partKey)) continue;
      const part = activeParts[partKey];
      if (!part || typeof part !== 'object') continue;
      const partColor = part.__componentColor || partsAndFlexbodiesData.meshColorMap[partKey] || PART_FLEXBODY_PALETTE[partKeys.indexOf(partKey) % PART_FLEXBODY_PALETTE.length];

      if (part.nodes) {
        for (const nKey of Object.keys(part.nodes).filter(k => k !== '__meta')) {
          if (soloNodeIds && soloNodeIds.size > 0 && !soloNodeIds.has(nKey) && !soloNodeIds.has(`${partKey}_${nKey}`)) {
            continue;
          }
          const n = { ...part.nodes[nKey] };
          n.__partName = partKey;
          n.__partColor = partColor;
          n.__originalId = nKey;
          if (part.__isNonActive) {
            n.__isNonActive = true;
          }
          if (part.__tabTitle) {
            n.__tabTitle = part.__tabTitle;
          }
          const scopedKey = `${partKey}_${nKey}`;
          mergedNodes[scopedKey] = n;
          const existing = mergedNodes[nKey];
          const existingIsCommon = Boolean(existing?.__filePath?.startsWith('beamng-common://'));
          const newIsCommon = Boolean(n?.__filePath?.startsWith('beamng-common://'));
          if (!existing || (existing.__isNonActive && !n.__isNonActive) || (existingIsCommon && !newIsCommon)) {
            mergedNodes[nKey] = n;
          }
          const [px, py, pz] = extractNodeCoords(n);
          nodePosMap.set(scopedKey, beamngToThree(px, py, pz));
          if (!nodePosMap.has(nKey) || !n.__isNonActive) {
            nodePosMap.set(nKey, beamngToThree(px, py, pz));
          }
        }
      }

      if (part.beams) {
        for (const bKey of Object.keys(part.beams).filter(k => k !== '__meta')) {
          const b = { ...part.beams[bKey] };
          if (soloNodeIds && soloNodeIds.size > 0) {
            const id1 = b['id1:'] || b[0];
            const id2 = b['id2:'] || b[1];
            if (!soloNodeIds.has(id1) || !soloNodeIds.has(id2)) continue;
          }
          b.__partName = partKey;
          b.__partColor = partColor;
          b.__beamKey = bKey;
          if (part.__isNonActive) b.__isNonActive = true;
          mergedBeams[`${partKey}_${bKey}`] = b;
        }
      }
      if (part.hydros) {
        for (const hKey of Object.keys(part.hydros).filter(k => k !== '__meta')) {
          const h = { ...part.hydros[hKey] };
          if (soloNodeIds && soloNodeIds.size > 0) {
            const id1 = h['id1:'] || h[0];
            const id2 = h['id2:'] || h[1];
            if (!soloNodeIds.has(id1) || !soloNodeIds.has(id2)) continue;
          }
          h.__partName = partKey;
          h.__partColor = partColor;
          h.__beamKey = `hydro_${hKey}`;
          h.beamType = h.beamType || '|HYDRO';
          if (part.__isNonActive) h.__isNonActive = true;
          mergedBeams[`${partKey}_hydro_${hKey}`] = h;
        }
      }
      if (part.triangles) {
        for (const tKey of Object.keys(part.triangles).filter(k => k !== '__meta')) {
          const tri = { ...part.triangles[tKey] };
          if (!tri || typeof tri !== 'object') continue;
          if (soloNodeIds && soloNodeIds.size > 0) {
            const id1 = tri['id1:'] || tri[0];
            const id2 = tri['id2:'] || tri[1];
            const id3 = tri['id3:'] || tri[2];
            if (!soloNodeIds.has(id1) || !soloNodeIds.has(id2) || !soloNodeIds.has(id3)) continue;
          }
          tri.__partName = partKey;
          tri.__partColor = partColor;
          tri.__triKey = tKey;
          if (part.__isNonActive) tri.__isNonActive = true;
          mergedTriangles[`${partKey}_${tKey}`] = tri;
        }
      }
      if (part.quads) {
        for (const qKey of Object.keys(part.quads).filter(k => k !== '__meta')) {
          const quad = { ...part.quads[qKey] };
          if (!quad || typeof quad !== 'object') continue;
          if (soloNodeIds && soloNodeIds.size > 0) {
            const id1 = quad['id1:'] || quad[0];
            const id2 = quad['id2:'] || quad[1];
            const id3 = quad['id3:'] || quad[2];
            const id4 = quad['id4:'] || quad[3];
            if (!soloNodeIds.has(id1) || !soloNodeIds.has(id2) || !soloNodeIds.has(id3) || !soloNodeIds.has(id4)) continue;
          }
          quad.__partName = partKey;
          quad.__partColor = partColor;
          quad.__quadKey = qKey;
          if (part.__isNonActive) quad.__isNonActive = true;
          mergedQuads[`${partKey}_${qKey}`] = quad;
        }
      }
    }

    nodePosMapRef.current = nodePosMap;

    // Compute Connected Topology Focus (Neighborhood X-Ray)
    const rawSelectedNodeList = [];
    if (typeof selectedNodeId === 'string' && selectedNodeId) {
      rawSelectedNodeList.push(selectedNodeId);
    } else if (Array.isArray(selectedNodeId)) {
      rawSelectedNodeList.push(...selectedNodeId);
    }
    if (Array.isArray(multiSelectedNodes)) {
      rawSelectedNodeList.push(...multiSelectedNodes);
    }

    const focusConnected = (focusConnectedTopology && rawSelectedNodeList.length > 0)
      ? computeConnectedTopology(rawSelectedNodeList, mergedBeams, symmetryEnabled)
      : null;

    focusStatsRef.current = focusConnected?.enabled ? {
      beams: focusConnected.connectedBeamsCount,
      neighbors: focusConnected.neighborNodesCount
    } : null;

    // Build Triangles and Quads (Aerodynamic & Collision Surfaces)
    const hasSurfaces = Object.keys(mergedTriangles).length > 0 || Object.keys(mergedQuads).length > 0;
    if (visibility.triangles && hasSurfaces) {
      const surfacesGroup = buildTrianglesGroup(mergedTriangles, mergedNodes, mergedQuads, {
        faceOrientation,
        showNormals,
        selectedSurface: selectedSurfaceInfo,
        nonActiveViewType,
        colorMode: (colorMode === 'type' || hudActiveTab === 'type' || hasActiveTypeFilter) ? 'type' : 'default',
        typeFilters,
        focusConnected,
        triangleOpacity
      });
      structureGroup.add(surfacesGroup);
      surfacesGroupRef.current = surfacesGroup;
    } else {
      surfacesGroupRef.current = null;
    }

    // Multi-Part Linkage: Detect mounting joints between open components before building nodes/beams
    // so node highlighting & beam focus stay synchronized with the selected multi-part mode.
    let mountingJointsGroup = null;
    if (viewportSource === 'openTabs' && nonActiveViewType === 'mountPoints') {
      mountingJointsGroup = buildMountingJointsGroup(mergedNodes, 0.15);
      if (mountingJointsGroup && mountingJointsGroup.children.length > 0) {
        structureGroup.add(mountingJointsGroup);
        mountingJointsGroupRef.current = mountingJointsGroup;
      } else {
        mountingJointsGroupRef.current = null;
      }
    } else {
      mountingJointsGroupRef.current = null;
    }

    // Build Beams (including cross-part virtual connectors)
    let beamsGroup = null;
    if (visibility.beams && Object.keys(mergedBeams).length > 0) {
      beamsGroup = buildBeamsGroup(
        mergedBeams,
        mergedNodes,
        selectedBeamKey,
        effectiveBeamColorMode,
        externalNodes,
        nonActiveViewType,
        selectedBeamInfo,
        typeFilters,
        {
          focusConnected,
          activeCrashGroup,
          crashGroupType,
          beamShapeMode: '2d',
          beamThickness: appSettings?.beamThickness || 1.0,
          xray: xrayMode,
          viewportResolution: [viewportSizeRef.current.width || 800, viewportSizeRef.current.height || 600]
        }
      );
      structureGroup.add(beamsGroup);
      beamsGroupRef.current = beamsGroup;
    } else {
      beamsGroupRef.current = null;
    }

    // Build Nodes: pass scoped dictionary so only visible parts render their nodes
    const visualNodesDict = {};
    for (const partKey of partKeys) {
      if (!isPartVisible(partKey)) continue;
      const part = jbeamParts[partKey];
      if (!part?.nodes) continue;
      for (const nKey of Object.keys(part.nodes).filter(k => k !== '__meta')) {
        const scopedKey = `${partKey}_${nKey}`;
        if (mergedNodes[scopedKey]) {
          visualNodesDict[scopedKey] = mergedNodes[scopedKey];
        }
      }
    }

    // Also include external reference nodes connected by current visible beams so they render and can be inspected
    if (externalNodes && typeof externalNodes === 'object') {
      const referencedExternalIds = new Set();
      for (const bKey of Object.keys(mergedBeams).filter(k => k !== '__meta')) {
        const b = mergedBeams[bKey];
        if (!b) continue;
        const id1 = b['id1:'];
        const id2 = b['id2:'];
        if (id1 && !visualNodesDict[id1] && !visualNodesDict[`${b.__partName}_${id1}`] && externalNodes[id1]) {
          referencedExternalIds.add(id1);
        }
        if (id2 && !visualNodesDict[id2] && !visualNodesDict[`${b.__partName}_${id2}`] && externalNodes[id2]) {
          referencedExternalIds.add(id2);
        }
      }
      for (const extId of referencedExternalIds) {
        const extNode = externalNodes[extId];
        if (extNode) {
          visualNodesDict[`ext_${extId}`] = {
            ...extNode,
            id: extId,
            name: extId,
            __isExternal: true,
            __partName: extNode.__partName || 'external'
          };
        }
      }
    }

    if (visibility.nodes && Object.keys(visualNodesDict).length > 0) {
      const multiPartFocusNodeIds = viewportSource === 'openTabs'
        ? (nonActiveViewType === 'mountPoints'
            ? mountingJointsGroup?.userData?.jointNodeKeys
            : nonActiveViewType === 'crossBeams'
              ? beamsGroup?.userData?.crossEndpointKeys
              : null)
        : null;
      const clashNodeIds = (
        viewportSource === 'openTabs' &&
        highlightClashesIn3D &&
        Array.isArray(collidingNodes) &&
        collidingNodes.length > 0
      )
        ? new Set(collidingNodes.map(c => c.id))
        : null;

      const nodesGroup = buildNodesGroup(
        visualNodesDict,
        selectedNodeId,
        effectiveNodeColorMode,
        highlightedFlexbodyNodeIds,
        multiSelectedNodes,
        nonActiveViewType,
        typeFilters,
        {
          focusConnected,
          activeCrashGroup,
          crashGroupType,
          multiPartFocusNodeIds,
          clashNodeIds,
          nodeShapeMode: '2d',
          nodeScale: appSettings?.nodeScale || 1.0,
          xray: xrayMode
        }
      );
      structureGroup.add(nodesGroup);
      nodesGroupRef.current = nodesGroup;

      visualNodesDictRef.current = visualNodesDict;
      focusConnectedRef.current = focusConnected;

      // Attach TransformControls if node(s) selected and in 'select' or 'boxSelect' mode
      const activeNodeId = (typeof selectedNodeId === 'string' && selectedNodeId)
        ? selectedNodeId
        : (Array.isArray(selectedNodeId) && selectedNodeId.length === 1 ? selectedNodeId[0] : (multiSelectedNodes.length === 1 ? multiSelectedNodes[0] : null));

      if (!isReadOnlyMode && (activeToolRef.current === 'select' || activeToolRef.current === 'boxSelect') && transformControlsRef.current) {
        if (multiSelectedNodes.length > 1) {
          const center = new THREE.Vector3();
          let count = 0;
          for (const nid of multiSelectedNodes) {
            const m = nodesGroup.children.find(c => matchesNode(c, nid));
            if (m) {
              center.add(m.position);
              count++;
            }
          }
          if (count > 0) {
            center.multiplyScalar(1 / count);
            multiSelectPivotRef.current.position.copy(center);
            transformControlsRef.current.attach(multiSelectPivotRef.current);
          } else {
            transformControlsRef.current.detach();
          }
        } else if (activeNodeId) {
          const targetMesh = nodesGroup.children.find(c => matchesNode(c, activeNodeId));
          if (targetMesh) {
            transformControlsRef.current.attach(targetMesh);
          } else {
            transformControlsRef.current.detach();
          }
        } else {
          transformControlsRef.current.detach();
        }
      } else if (transformControlsRef.current) {
        transformControlsRef.current.detach();
      }

      // Calculate Mass Properties & Center of Gravity
      const calculatedMass = calculateMassProperties(mergedNodes);
      setMassStats(calculatedMass);
      setViewportNodes(mergedNodes);

      // Center of Gravity 3D Symbol (if toggled on)
      if (showCogMarker) {
        const cogGroup = buildCogMarkerGroup(calculatedMass, true);
        structureGroup.add(cogGroup);
      }

      // Visible JBeam Parts (filtered by active family, part, and flexbody isolation)
      const visibleJbeamParts = {};
      for (const pk of partKeys) {
        if (isPartVisible(pk)) {
          visibleJbeamParts[pk] = activeParts[pk];
        }
      }

      // PressureWheels Physics Skeleton & Parametric Wheels
      // If a single flexbody or non-wheel part is soloed, strictly suppress wheel physics
      const hasVisibleWheelDef = Object.values(visibleJbeamParts).some(
        p => p && (p.pressureWheels || p.hubWheels || p.wheelData || p.wheels)
      );
      const shouldRenderWheels = showPressureWheels && !soloFlexbodyName && hasVisibleWheelDef;
      const extractedWheels = shouldRenderWheels
        ? extractPressureWheels(visibleJbeamParts, externalWheelContextParts)
        : [];
      if (shouldRenderWheels && extractedWheels.length > 0) {
        const combinedWheelNodes = { ...externalNodes, ...mergedNodes };
        const effectiveGhostWheels = showGhostWheels && meshRenderMode !== 'shaded';
        const pressureWheelsGroup = buildPressureWheelsGroup(extractedWheels, combinedWheelNodes, {
          renderMode: effectiveGhostWheels ? 'both' : 'skeleton',
          visible: true,
          showLabels: visibility.labels !== false,
          showSurfaces: visibility.triangles !== false,
          selectedWheelName: selectedWheelInfo?.wheelName || selectedWheelInfo?.name
        });
        structureGroup.add(pressureWheelsGroup);
        pressureWheelsGroupRef.current = pressureWheelsGroup;
      } else {
        pressureWheelsGroupRef.current = null;
      }

      // Suspension Physics: Torsion Bars (Anti-roll / Swaybars)
      if (showTorsionBars && !soloFlexbodyName && typeFilters.kinematics?.torsionbars !== false) {
        const tbars = extractTorsionBars(visibleJbeamParts);
        if (tbars.length > 0) {
          const tbarsGroup = buildTorsionBarsGroup(tbars, mergedNodes, {
            selectedTorsionBarName: selectedTorsionBarInfo?.name,
            showLabels: visibility.labels !== false
          });
          structureGroup.add(tbarsGroup);
          torsionBarsGroupRef.current = tbarsGroup;
        } else {
          torsionBarsGroupRef.current = null;
        }
      } else {
        torsionBarsGroupRef.current = null;
      }

      // Suspension Physics: Rails & SlideNodes
      const allowRails = typeFilters.kinematics?.rails !== false;
      const allowSlideNodes = typeFilters.kinematics?.slideNodes !== false;
      if (showSlideNodes && !soloFlexbodyName && (allowRails || allowSlideNodes)) {
        const { rails, slideNodes } = extractRailsAndSlideNodes(visibleJbeamParts);
        if (Object.keys(rails).length > 0 || slideNodes.length > 0) {
          const snGroup = buildSlideNodesGroup(rails, slideNodes, mergedNodes, {
            selectedRailOrNode: selectedSlideNodeInfo?.id || selectedSlideNodeInfo?.railName,
            showRails: allowRails,
            showSlideNodes: allowSlideNodes
          });
          structureGroup.add(snGroup);
          slideNodesGroupRef.current = snGroup;
        } else {
          slideNodesGroupRef.current = null;
        }
      } else {
        slideNodesGroupRef.current = null;
      }

      // Mechanisms: Thrusters, Couplers, Props, Lights
      const allowThrusters = typeFilters.kinematics?.thrusters !== false;
      const allowCouplers = typeFilters.kinematics?.couplers !== false;
      const allowProps = typeFilters.kinematics?.props !== false;
      const allowLights = typeFilters.kinematics?.lights !== false;
      if (!soloFlexbodyName && (allowThrusters || allowCouplers || allowProps || allowLights)) {
        const mechs = extractMechanisms(visibleJbeamParts);
        if (mechs.thrusters.length > 0 || mechs.couplers.length > 0 || mechs.props.length > 0 || mechs.lights.length > 0 || mechs.triggers.length > 0) {
          const mechGroup = buildMechanismsGroup(mechs, mergedNodes, {
            showThrusters: allowThrusters,
            showCouplers: allowCouplers,
            showProps: allowProps,
            showLights: allowLights,
            showTriggers: true
          });
          structureGroup.add(mechGroup);
          mechanismsGroupRef.current = mechGroup;
        } else {
          mechanismsGroupRef.current = null;
        }
      } else {
        mechanismsGroupRef.current = null;
      }

      // Aerodynamics & Center of Pressure (CoP)
      if (!soloFlexbodyName) {
        const aeroData = calculateAerodynamics(visibleJbeamParts, mergedNodes, {
          cogBeamng: calculatedMass?.cogBeamng
        });
        setAeroStats(aeroData);

        if (showAeroCoP && aeroData.valid) {
          const aeroGroup = buildAeroVisualizerGroup(aeroData, {
            showAeroVectors,
            showLabels: visibility.labels !== false
          });
          structureGroup.add(aeroGroup);
          aeroGroupRef.current = aeroGroup;
        } else {
          aeroGroupRef.current = null;
        }
      } else {
        aeroGroupRef.current = null;
      }

      // Vehicle Reference Coordinate Triad (refNodes)
      const refData = extractRefNodes(visibleJbeamParts, mergedNodes);
      setRefNodesData(refData);
      if (showRefNodes && refData.valid) {
        const refGroup = buildRefNodesGroup(refData, {
          showLabels: visibility.labels !== false
        });
        structureGroup.add(refGroup);
        refNodesGroupRef.current = refGroup;
      } else {
        refNodesGroupRef.current = null;
      }

      // Cockpit & Driver Cameras (camerasInternal)
      const camData = extractCamerasInternal(visibleJbeamParts, mergedNodes);
      setCamerasData(camData);
      if (showCamerasInternal && camData.length > 0) {
        const camGroup = buildCameraFrustumGroup(camData, {
          showLabels: visibility.labels !== false
        });
        structureGroup.add(camGroup);
        camerasGroupRef.current = camGroup;
      } else {
        camerasGroupRef.current = null;
      }
    } else {
      nodesGroupRef.current = null;
      visualNodesDictRef.current = {};
      focusConnectedRef.current = null;
      if (transformControlsRef.current) transformControlsRef.current.detach();
    }

    // Inside Meshes tab: Hide JBeam wireframe to isolate 3D visual meshes being inspected
    structureGroup.visible = !isMeshesTabActive;
    requestRenderRef.current?.();
  }, [jbeamParts, tunedJbeamParts, appSettings?.nodeScale, appSettings?.beamThickness, triangleOpacity, xrayMode, selectedNodeId, multiSelectedNodes, selectedBeamKey, selectedBeamInfo, selectedSurfaceInfo, selectedWheelInfo, selectedTorsionBarInfo, selectedSlideNodeInfo, visibility, colorMode, typeFilters, externalNodes, externalWheelContextParts, highlightedFlexbodyNodeIds, faceOrientation, showNormals, showPressureWheels, showGhostWheels, meshRenderMode, showCogMarker, showTorsionBars, showSlideNodes, showAeroCoP, showAeroVectors, showRefNodes, showCamerasInternal, nonActiveViewType, activeTool, viewportSource, isMeshesTabActive, focusConnectedTopology, symmetryEnabled, activeCrashGroup, crashGroupType, partsAndFlexbodiesData, isolatedPartKeys, soloFileGroupKey, soloFamilyKey, soloPartKey, hiddenFlexbodyNames, soloFlexbodyName, soloFlexbodyPartKeys, flexbodyAssociations, activeHeatmap, hudActiveTab, hasActiveTypeFilter, effectiveNodeColorMode, effectiveBeamColorMode, collidingNodes, highlightClashesIn3D]);

  // Lightweight Node Labels Layer (updates smoothly on hover/selection without rebuilding beams or surfaces)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (labelsGroupRef.current) {
      scene.remove(labelsGroupRef.current);
      labelsGroupRef.current.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      });
      labelsGroupRef.current = null;
    }

    const effectiveLabelMode = labelMode || (visibility.labels ? 'all' : 'off');
    if (isMeshesTabActive || !visibility.nodes || effectiveLabelMode === 'off') return;
    const dict = visualNodesDictRef.current;
    if (!dict || Object.keys(dict).length === 0) return;

    const labelsGroup = buildNodeLabelsGroup(dict, selectedNodeId, highlightedFlexbodyNodeIds, {
      labelMode: effectiveLabelMode,
      hoveredNodeId,
      multiSelectedNodeIds: multiSelectedNodes,
      focusConnected: focusConnectedRef.current
    });
    scene.add(labelsGroup);
    labelsGroupRef.current = labelsGroup;
    requestRenderRef.current?.();
  }, [labelMode, visibility.labels, visibility.nodes, hoveredNodeId, selectedNodeId, multiSelectedNodes, highlightedFlexbodyNodeIds, isMeshesTabActive, focusConnectedTopology, viewportNodes]);

  // Live 3D Focus Highlight & Non-Hovered Dimming for Code/Structure Hover & Multi-line Selection
  useEffect(() => {
    const group = codeHoverGroupRef.current;
    if (!group) return;

    clearAndDisposeGroup(group);

    const setGroupHoverDimming = (targetGroup, shouldDim) => {
      if (!targetGroup) return;
      targetGroup.traverse((obj) => {
        if (!obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (shouldDim) {
            if (mat.userData.__hoverOrigOpacity === undefined) {
              mat.userData.__hoverOrigOpacity = mat.opacity !== undefined ? mat.opacity : 1;
              mat.userData.__hoverOrigTransparent = Boolean(mat.transparent);
            }
            mat.transparent = true;
            mat.opacity = Math.min(mat.userData.__hoverOrigOpacity, 0.14);
          } else if (mat.userData.__hoverOrigOpacity !== undefined) {
            mat.opacity = mat.userData.__hoverOrigOpacity;
            mat.transparent = mat.userData.__hoverOrigTransparent;
            delete mat.userData.__hoverOrigOpacity;
            delete mat.userData.__hoverOrigTransparent;
          }
        }
      });
    };

    const hasFocusTargets = Boolean((codeHoveredElement || codeSelectedElements) && jbeamParts);
    const shouldDimOthers = Boolean(hoverFocusDimming && hasFocusTargets);

    setGroupHoverDimming(nodesGroupRef.current, shouldDimOthers);
    setGroupHoverDimming(beamsGroupRef.current, shouldDimOthers);
    setGroupHoverDimming(surfacesGroupRef.current, shouldDimOthers);
    setGroupHoverDimming(mountingJointsGroupRef.current, shouldDimOthers);
    setGroupHoverDimming(pressureWheelsGroupRef.current, shouldDimOthers);

    if (!hasFocusTargets) return;

    const mergedNodes = { ...(externalNodes || {}) };
    for (const pKey of Object.keys(jbeamParts).filter(k => k !== '__meta')) {
      const p = jbeamParts[pKey];
      if (p?.nodes) {
        for (const nKey of Object.keys(p.nodes).filter(k => k !== '__meta')) {
          mergedNodes[nKey] = p.nodes[nKey];
        }
      }
    }

    const hoverOverlay = buildCodeHoverGroup({
      hovered: codeHoveredElement,
      selected: codeSelectedElements
    }, mergedNodes);
    while (hoverOverlay.children.length > 0) {
      group.add(hoverOverlay.children.pop());
    }
    requestRenderRef.current?.();
  }, [codeHoveredElement, codeSelectedElements, jbeamParts, externalNodes, hoverFocusDimming]);

  // Option 3: Visual Mesh (.dae) Loading & Opacity synchronization
  const applyCurrentSubmeshIsolation = useCallback(() => {
    if (!visualMeshManagerRef.current) return;

    const hiddenMeshes = new Set(hiddenFlexbodyNames);
    const partKeys = jbeamParts ? Object.keys(jbeamParts).filter(k => k !== '__meta') : [];
    for (const pk of partKeys) {
      const isPartVis = soloPartKey
        ? (pk === soloPartKey)
        : soloFileGroupKey
        ? (partsAndFlexbodiesData?.partFileGroupMap?.get(pk) === soloFileGroupKey)
        : soloFamilyKey
        ? (partsAndFlexbodiesData?.partFamilyMap?.get(pk) === soloFamilyKey)
        : !isolatedPartKeys.has(pk);
      if (!isPartVis) {
        const pData = partsAndFlexbodiesData?.parts?.find(p => p.key === pk);
        if (pData?.flexbodies) {
          for (const fb of pData.flexbodies) {
            const fbName = typeof fb === 'string' ? fb : fb.name;
            if (fbName) hiddenMeshes.add(fbName);
          }
        }
      }
    }

    let { allowedMeshNames, forceExplicit } = computeSubmeshIsolationConfig({
      effectiveIsolateMesh,
      hasActiveIsolation,
      activeMatchingMeshNames,
      jbeamDefinesFlexbodies,
      soloPartKey,
      soloFamilyKey,
      soloFlexbodyName,
      partsAndFlexbodiesData
    });

    // Mechanical X-Ray Auto-Isolation: when Mechanical tab is active without manual isolation,
    // hide body shells/doors/glass/interior so only mechanical hardware DAE submeshes render.
    if (isMechanicalTabActive && !hasActiveIsolation && !effectiveIsolateMesh) {
      const allDaeNames = visualMeshManagerRef.current.submeshNames || [];
      const mechRegex = /engine|trans|gearbox|diff|shaft|exhaust|suspension|brake|radiator|intake|turbo|header|steering|strut|spring|shock|swaybar|subframe|wheel|tire|hub|arm|knuckle|caliper|rotor|rack|coilover|axle|oilpan|intercooler|driveshaft|halfshaft/i;
      const mechMatched = allDaeNames.filter(n => mechRegex.test(n));
      if (mechMatched.length > 0) {
        allowedMeshNames = new Set(mechMatched);
        forceExplicit = true;
      }
    }

    // When PressureWheels skeleton/ghost cylinders are ON in Ghost mode, suppress wheel/tire DAE submeshes
    // so they don't clash with the parametric wheel cylinders. In Shaded mode (or when Ghost Wheels are OFF),
    // show the real 3D wheel/tire flexbody meshes positioned via syncFlexbodyInstances.
    if (showPressureWheels && showGhostWheels && meshRenderMode !== 'shaded') {
      const wheelPartRegex = /(^|[_-])(wheel|tire|rim|tyre)([_-]|$)/i;
      const ignorePartRegex = /(wheeldata|steering|flywheel|wheelwell|fender)/i;

      for (const pData of (partsAndFlexbodiesData?.parts || [])) {
        const pName = String(pData.key || '');
        if (wheelPartRegex.test(pName) && !ignorePartRegex.test(pName)) {
          for (const fb of pData.flexbodies || []) {
            const fbName = typeof fb === 'string' ? fb : fb.name;
            if (fbName) hiddenMeshes.add(fbName);
          }
        }
      }

      const allDaeNames = visualMeshManagerRef.current.submeshNames || [];
      for (const subName of allDaeNames) {
        if (wheelPartRegex.test(subName) && !ignorePartRegex.test(subName)) {
          hiddenMeshes.add(subName);
        }
      }
    }

    visualMeshManagerRef.current.applySubmeshIsolation({
      hiddenMeshNames: hiddenMeshes,
      soloMeshName: soloFlexbodyName,
      allowedMeshNames,
      forceExplicit
    });
  }, [
    effectiveIsolateMesh,
    hasActiveIsolation,
    activeMatchingMeshNames,
    jbeamDefinesFlexbodies,
    jbeamParts,
    isolatedPartKeys,
    soloFileGroupKey,
    soloFamilyKey,
    soloPartKey,
    hiddenFlexbodyNames,
    soloFlexbodyName,
    partsAndFlexbodiesData,
    showPressureWheels,
    showGhostWheels,
    meshRenderMode,
    isMechanicalTabActive
  ]);

  const applySubmeshIsolationRef = useRef(applyCurrentSubmeshIsolation);
  applySubmeshIsolationRef.current = applyCurrentSubmeshIsolation;

  useEffect(() => {
    const vmm = visualMeshManagerRef.current;
    if (!vmm) return;
    if (!visualMeshDaeText) {
      vmm.clear();
      setMeshStats(null);
      if (onUpdateSubmeshDetails) {
        onUpdateSubmeshDetails({});
      }
      if (onUpdateSubmeshNames) {
        onUpdateSubmeshNames([]);
      }
      return;
    }

    let cancelled = false;
    const list = Array.isArray(visualMeshDaeText)
      ? visualMeshDaeText
      : [{ fileName: visualMeshName || 'model.dae', content: visualMeshDaeText }];

    vmm.loadMultipleAsync(list, '', {
      opacity: meshOpacity,
      wireframe: meshWireframe
    }).then((res) => {
      if (cancelled || !res || !res.success) return;
      const activeParts = tunedJbeamParts || jbeamParts;
      vmm.syncFlexbodyInstances(activeParts);
      setMeshStats({
        meshCount: res.meshCount,
        submeshNames: res.submeshNames,
        vertices: res.totalVertices,
        triangles: res.totalTriangles,
        loadedFilesCount: res.loadedFilesCount
      });
      if (onUpdateSubmeshNames) {
        onUpdateSubmeshNames(res.submeshNames || []);
      }
      if (onUpdateSubmeshDetails) {
        onUpdateSubmeshDetails(res.submeshDetails || {});
      }
      if (isMeshesTabActive) {
        const effectiveSpawned = (spawnedMeshNames && (spawnedMeshNames.size > 0 || (Array.isArray(spawnedMeshNames) && spawnedMeshNames.length > 0)))
          ? spawnedMeshNames
          : new Set(res.submeshNames || []);
        vmm.filterSubmeshes(effectiveSpawned, true);
      } else {
        applySubmeshIsolationRef.current();
      }
      if (meshRenderMode === 'shaded' && shadingManagerRef.current) {
        const { materialOverrides } = extractShadingContext(activeParts);
        vmm.setRenderMode('shaded', shadingManagerRef.current, materialOverrides);
      } else if (shouldColorSubmeshesRef.current) {
        vmm.applyPartFlexbodyColors(partsAndFlexbodiesData.meshColorMap);
      }
      requestRenderRef.current?.();
    });

    return () => {
      cancelled = true;
    };
  }, [visualMeshDaeText]);

  useEffect(() => {
    if (frontIndicatorGroupRef.current) {
      frontIndicatorGroupRef.current.visible = showFrontIndicator;
      requestRenderRef.current?.();
    }
  }, [showFrontIndicator]);

  useEffect(() => {
    if (visualMeshManagerRef.current) {
      visualMeshManagerRef.current.setOpacity(meshOpacity);
      requestRenderRef.current?.();
    }
  }, [meshOpacity]);

  useEffect(() => {
    if (visualMeshManagerRef.current) {
      if (typeof visualMeshManagerRef.current.setVisible === 'function') {
        visualMeshManagerRef.current.setVisible(meshVisible);
      } else if (typeof visualMeshManagerRef.current.toggleVisibility === 'function') {
        visualMeshManagerRef.current.toggleVisibility(meshVisible);
      }
      requestRenderRef.current?.();
    }
  }, [meshVisible]);

  useEffect(() => {
    if (visualMeshManagerRef.current) {
      visualMeshManagerRef.current.setWireframe(meshWireframe);
      requestRenderRef.current?.();
    }
  }, [meshWireframe]);

  // Sync Shaded PBR / DDS material rendering mode
  useEffect(() => {
    const vmm = visualMeshManagerRef.current;
    const sm = shadingManagerRef.current;
    if (!vmm || !sm) return;
    if (rendererRef.current) sm.setRenderer(rendererRef.current);

    // Extract glowMap off-states, installed skin parts, and flexbody materialOverride maps from jbeamParts
    const activeParts = tunedJbeamParts || jbeamParts;
    const { glowMap, skins, materialOverrides } = extractShadingContext(activeParts);

    let cancelled = false;
    vmm.syncFlexbodyInstances(activeParts);
    applySubmeshIsolationRef.current?.();
    sm.setContext({
      workspacePath,
      beamngFolder,
      paints: activeConfigPaints,
      glowMap,
      skins
    });

    const isShaded = meshRenderMode === 'shaded';
    if (sceneRef.current) {
      // Dim flat lights under image-based lighting so RoomEnvironment IBL drives PBR shading cleanly
      for (const obj of sceneRef.current.children) {
        if (!obj?.isLight) continue;
        if (obj.userData.baseIntensity === undefined) obj.userData.baseIntensity = obj.intensity;
        obj.intensity = isShaded ? obj.userData.baseIntensity * 0.35 : obj.userData.baseIntensity;
      }
    }
    if (rendererRef.current) {
      rendererRef.current.toneMapping = isShaded ? THREE.AgXToneMapping : THREE.NoToneMapping;
      rendererRef.current.toneMappingExposure = isShaded ? 1.15 : 1.0;
    }

    if (isShaded) {
      if (sceneRef.current) {
        sceneRef.current.environment = sm.ensureEnvironment();
      }
      sm.loadMaterials(workspacePath, beamngFolder).then(() => {
        if (cancelled) return;
        vmm.setRenderMode('shaded', sm, materialOverrides);
        requestRenderRef.current?.();
      });
    } else {
      if (sceneRef.current) {
        sceneRef.current.environment = null;
      }
      vmm.setRenderMode(meshRenderMode, sm, materialOverrides);
      if (meshRenderMode === 'ghost' && shouldColorSubmeshesRef.current) {
        vmm.applyPartFlexbodyColors(partsAndFlexbodiesData.meshColorMap);
      }
      requestRenderRef.current?.();
    }

    return () => {
      cancelled = true;
    };
  }, [meshRenderMode, visualMeshDaeText, workspacePath, beamngFolder, activeConfigPaints, jbeamParts]);

  // Live 3D Steering & Suspension Kinematics Preview (non-destructive visual transform)
  useEffect(() => {
    const steer = isMechanicalTabActive ? (Number(mechanicalKinematicsPreview?.steering) || 0) : 0;
    const comp = isMechanicalTabActive ? (Number(mechanicalKinematicsPreview?.compression) || 0) : 0;
    const isActive = Math.abs(steer) > 1e-4 || Math.abs(comp) > 1e-4;

    if (pressureWheelsGroupRef.current) {
      for (const wheelGroup of pressureWheelsGroupRef.current.children) {
        if (!wheelGroup) continue;
        if (wheelGroup.userData.__mechOrigPos === undefined) {
          wheelGroup.userData.__mechOrigPos = wheelGroup.position.clone();
          wheelGroup.userData.__mechOrigRotY = wheelGroup.rotation.y;
        }
        if (isActive) {
          const isFrontWheel = /_F[LR]?$/i.test(wheelGroup.name || '') || /front/i.test(wheelGroup.name || '');
          wheelGroup.position.copy(wheelGroup.userData.__mechOrigPos);
          wheelGroup.position.y += comp;
          if (isFrontWheel && Math.abs(steer) > 1e-4) {
            // Pivot front wheel assembly around its world center
            wheelGroup.rotation.y = wheelGroup.userData.__mechOrigRotY - steer * 0.52;
          } else {
            wheelGroup.rotation.y = wheelGroup.userData.__mechOrigRotY;
          }
        } else {
          wheelGroup.position.copy(wheelGroup.userData.__mechOrigPos);
          wheelGroup.rotation.y = wheelGroup.userData.__mechOrigRotY;
        }
      }
    }

    if (nodesGroupRef.current) {
      for (const mesh of nodesGroupRef.current.children) {
        if (!mesh || mesh.userData?.type !== 'node') continue;
        if (mesh.userData.__mechOrigPos === undefined) {
          mesh.userData.__mechOrigPos = mesh.position.clone();
        }
        if (isActive) {
          const nid = String(mesh.userData.id || '').toLowerCase();
          mesh.position.copy(mesh.userData.__mechOrigPos);
          if (/^(fw|fh|rw|rh)/.test(nid)) {
            mesh.position.y += comp;
          }
          if (/^(s\d|fh6|fx5|rack|tierod)/.test(nid)) {
            mesh.position.x += steer * 0.08;
          }
        } else {
          mesh.position.copy(mesh.userData.__mechOrigPos);
        }
      }
    }
  }, [mechanicalKinematicsPreview, isMechanicalTabActive]);

  useEffect(() => {
    if (visualMeshManagerRef.current) {
      visualMeshManagerRef.current.highlightSubmesh(highlightedSubmesh);
    }
  }, [highlightedSubmesh]);

  const shouldColorSubmeshes = colorMode === 'part' || (isHudOpen && hudActiveTab === 'parts') || hasActiveIsolation;
  const shouldColorSubmeshesRef = useRef(shouldColorSubmeshes);
  shouldColorSubmeshesRef.current = shouldColorSubmeshes;

  // Synchronize 3D Visual Mesh Submesh Materials with Parts & Flexbodies Multi-Color Palette
  useEffect(() => {
    if (visualMeshManagerRef.current) {
      if (shouldColorSubmeshes) {
        visualMeshManagerRef.current.applyPartFlexbodyColors(partsAndFlexbodiesData.meshColorMap);
      } else {
        visualMeshManagerRef.current.resetMeshColors();
      }
    }
  }, [shouldColorSubmeshes, partsAndFlexbodiesData, meshStats]);

  useEffect(() => {
    // Isolate viewport when Meshes tab is active: hide JBeam physics wireframe to focus on 3D models
    if (structureGroupRef.current) {
      structureGroupRef.current.visible = !isMeshesTabActive;
    }
    if (applySubmeshIsolationRef.current) {
      applySubmeshIsolationRef.current();
    }

    if (visualMeshManagerRef.current && (visualMeshManagerRef.current.currentMesh || visualMeshManagerRef.current.allMeshes?.length > 0)) {
      if (isMeshesTabActive) {
        // Inside Meshes tab: Show ONLY the user-spawned submeshes from the Meshes panel
        const effectiveSpawned = (spawnedMeshNames && (spawnedMeshNames.size > 0 || (Array.isArray(spawnedMeshNames) && spawnedMeshNames.length > 0)))
          ? spawnedMeshNames
          : (spawnedMeshNames instanceof Set ? spawnedMeshNames : new Set(meshStats?.submeshNames || []));
        visualMeshManagerRef.current.filterSubmeshes(effectiveSpawned, true);
      } else {
        applyCurrentSubmeshIsolation();
      }
    }
  }, [
    applyCurrentSubmeshIsolation,
    visualMeshDaeText,
    spawnedMeshNames,
    isMeshesTabActive,
    meshStats
  ]);

  const handleDaeFileChosen = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target.result;
      if (onLoadVisualMesh) {
        onLoadVisualMesh(content, file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Fit View / Frame Structure (Frames JBeam nodes, beams, and loaded visual 3D model)
  const fitToStructure = useCallback(() => {
    const camera = cameraRef.current;
    const orbitControls = orbitControlsRef.current;
    if (!camera || !orbitControls) return;

    const box = new THREE.Box3();

    // 1. Include JBeam physics structure (nodes, beams, triangles) when not isolated to Meshes tab
    const structureGroup = structureGroupRef.current;
    if (!isMeshesTabActive && structureGroup && structureGroup.children.length > 0) {
      structureGroup.updateMatrixWorld(true);
      const sBox = new THREE.Box3().setFromObject(structureGroup);
      if (!sBox.isEmpty()) {
        box.union(sBox);
      }
    }

    // 2. Include visible 3D visual DAE meshes
    if (visualMeshManagerRef.current && visualMeshManagerRef.current.meshGroup) {
      const vGroup = visualMeshManagerRef.current.meshGroup;
      if (vGroup.visible) {
        vGroup.updateMatrixWorld(true);
        vGroup.traverse((child) => {
          if ((child.isMesh || child.isLine || child.isLineSegments) && child.visible && child.geometry) {
            if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
            if (child.geometry.boundingBox) {
              const geomBox = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld);
              box.union(geomBox);
            }
          }
        });
      }
    }

    // 3. Fallback to sensible vehicle bounds if both are empty or non-finite
    if (box.isEmpty() || !isFinite(box.min.x) || !isFinite(box.max.x)) {
      box.set(new THREE.Vector3(-1.2, -2.5, -0.4), new THREE.Vector3(1.2, 2.5, 1.6));
    }

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);

    const fov = camera.fov * (Math.PI / 180);
    const cameraDistance = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.35;

    // Position camera along current viewing angle or standard isometric
    const dir = new THREE.Vector3().subVectors(camera.position, orbitControls.target);
    if (dir.lengthSq() < 0.01) {
      dir.set(0.7, 0.5, 0.8);
    }
    dir.normalize();

    camera.position.copy(center).addScaledVector(dir, cameraDistance);
    orbitControls.target.copy(center);
    camera.near = Math.max(0.01, cameraDistance / 100);
    camera.far = Math.max(1000, cameraDistance * 10);
    camera.updateProjectionMatrix();
    camera.lookAt(center);
    orbitControls.update();
  }, [isMeshesTabActive]);

  useEffect(() => {
    fitToStructureRef.current = fitToStructure;
  }, [fitToStructure]);

  // Auto-fit camera framing when switching between Part and Assembly view
  const prevViewportSourceRef = useRef(viewportSource);
  useEffect(() => {
    if (prevViewportSourceRef.current !== viewportSource) {
      prevViewportSourceRef.current = viewportSource;
      const timer = setTimeout(() => {
        fitToStructure();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [viewportSource, fitToStructure]);

  // Auto-fit camera framing when switching to/from Meshes tab
  const prevIsMeshesTabActiveRef = useRef(isMeshesTabActive);
  useEffect(() => {
    if (prevIsMeshesTabActiveRef.current !== isMeshesTabActive) {
      prevIsMeshesTabActiveRef.current = isMeshesTabActive;
      const timer = setTimeout(() => {
        fitToStructureRef.current?.();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isMeshesTabActive]);

  // Camera focus on a specific 3D target position (Node, Beam, or Submesh)
  const focusOnTarget = useCallback((targetPos, radius = 0.8) => {
    const camera = cameraRef.current;
    const orbitControls = orbitControlsRef.current;
    if (!camera || !orbitControls || !targetPos) return;

    const fov = camera.fov * (Math.PI / 180);
    const cameraDistance = Math.max(1.2, Math.min(6.0, Math.abs(radius / Math.tan(fov / 2)) * 1.5));

    const dir = new THREE.Vector3().subVectors(camera.position, orbitControls.target);
    if (dir.lengthSq() < 0.01) {
      dir.set(0.7, 0.5, 0.8);
    }
    dir.normalize();

    camera.position.copy(targetPos).addScaledVector(dir, cameraDistance);
    orbitControls.target.copy(targetPos);
    camera.lookAt(targetPos);
    orbitControls.update();
  }, []);

  // React to programmatic 3D focus triggers (e.g. from Mechanical Workspace or Inspector)
  useEffect(() => {
    if (!focusCameraTrigger) return;
    const { targetNodeId, targetPos, targetSubmesh, targetBeam } = focusCameraTrigger;

    // 1. Direct 3D Vector
    if (targetPos) {
      const vec = Array.isArray(targetPos)
        ? new THREE.Vector3(targetPos[0], targetPos[1], targetPos[2])
        : targetPos;
      focusOnTarget(vec, 0.6);
      return;
    }

    // 2. Target Node ID
    const toVec3 = (pos) => (Array.isArray(pos) ? new THREE.Vector3(pos[0], pos[1], pos[2]) : new THREE.Vector3(pos.x, pos.y, pos.z));
    if (targetNodeId) {
      let foundPos = null;
      if (nodePosMapRef.current) {
        for (const [key, pos] of nodePosMapRef.current.entries()) {
          if (key === targetNodeId || key.endsWith(`_${targetNodeId}`) || targetNodeId.endsWith(`_${key}`)) {
            foundPos = toVec3(pos);
            break;
          }
        }
      }
      if (!foundPos && nodesGroupRef.current) {
        const mesh = nodesGroupRef.current.children.find(c => {
          const id = c.userData?.id;
          return id === targetNodeId || id?.endsWith(`_${targetNodeId}`) || targetNodeId.endsWith(`_${id}`);
        });
        if (mesh) {
          foundPos = mesh.position.clone();
        }
      }
      if (foundPos) {
        focusOnTarget(foundPos, 0.7);
        requestRenderRef.current?.();
        return;
      }
    }

    // 3. Target Beam (id1 <-> id2 midpoint)
    if (targetBeam?.id1 && targetBeam?.id2 && nodePosMapRef.current) {
      let p1 = null, p2 = null;
      for (const [key, pos] of nodePosMapRef.current.entries()) {
        if (!p1 && (key === targetBeam.id1 || key.endsWith(`_${targetBeam.id1}`))) {
          p1 = toVec3(pos);
        }
        if (!p2 && (key === targetBeam.id2 || key.endsWith(`_${targetBeam.id2}`))) {
          p2 = toVec3(pos);
        }
        if (p1 && p2) break;
      }
      if (p1 && p2) {
        const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
        const dist = p1.distanceTo(p2);
        focusOnTarget(mid, Math.max(0.6, dist * 0.8));
        requestRenderRef.current?.();
        return;
      }
    }

    // 4. Target Submesh
    if (targetSubmesh && visualMeshManagerRef.current) {
      const bBox = visualMeshManagerRef.current.getSubmeshBoundingBox(targetSubmesh);
      if (bBox && !bBox.isEmpty()) {
        const center = bBox.getCenter(new THREE.Vector3());
        const size = bBox.getSize(new THREE.Vector3());
        focusOnTarget(center, Math.max(size.x, size.y, size.z, 0.5));
        requestRenderRef.current?.();
      }
    }
  }, [focusCameraTrigger, focusOnTarget]);

  // Preset Views (Iso, Top, Bottom, Front, Rear, Side Left/Right)
  const setCameraPreset = (preset) => {
    const camera = cameraRef.current;
    const orbitControls = orbitControlsRef.current;
    if (!camera || !orbitControls) return;

    viewPresetRef.current = preset;
    setViewPreset(preset);

    const target = orbitControls.target.clone();
    const currentDist = camera.position.distanceTo(target);
    const distance = currentDist > 0.5 ? currentDist : 3.5;

    if (preset === 'top') {
      camera.position.set(target.x, target.y + distance, target.z - 0.0001);
    } else if (preset === 'bottom') {
      camera.position.set(target.x, target.y - distance, target.z - 0.0001);
    } else if (preset === 'front') {
      camera.position.set(target.x, target.y, target.z - distance);
    } else if (preset === 'rear') {
      camera.position.set(target.x, target.y, target.z + distance);
    } else if (preset === 'side' || preset === 'side-left') {
      camera.position.set(target.x - distance, target.y, target.z);
    } else if (preset === 'side-right') {
      camera.position.set(target.x + distance, target.y, target.z);
    } else if (preset === 'iso') {
      camera.position.set(target.x - distance * 0.7, target.y + distance * 0.5, target.z - distance * 0.8);
    }
    camera.lookAt(target);
    orbitControls.update();
    requestRenderRef.current?.();
  };

  const handleToggleAutoMountPreview = useCallback(() => {
    setAutoMountPreview((prev) => {
      if (prev) return null;
      if (!onPreviewAutoLinkMounts) return null;
      try {
        return onPreviewAutoLinkMounts();
      } catch (_) {
        return null;
      }
    });
  }, [onPreviewAutoLinkMounts]);

  const handleCloseAutoMountPreview = useCallback(() => {
    setAutoMountPreview(null);
  }, []);

  useEffect(() => {
    if (viewportSource !== 'openTabs') {
      setAutoMountPreview(null);
    }
  }, [viewportSource]);

  // Render 3D Auto-Mount preview lines & endpoint markers without rebuilding structureGroup
  useEffect(() => {
    const scene = sceneRef.current;
    if (autoMountPreviewGroupRef.current && scene) {
      scene.remove(autoMountPreviewGroupRef.current);
      autoMountPreviewGroupRef.current.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
      autoMountPreviewGroupRef.current = null;
    }

    const candidates = autoMountPreview?.candidates;
    if (!scene || !Array.isArray(candidates) || candidates.length === 0 || viewportSource !== 'openTabs') {
      return;
    }

    const group = new THREE.Group();
    group.name = 'autoMountPreviewGroup';
    const positions = [];
    const sphereGeo = new THREE.SphereGeometry(0.018, 10, 10);
    const sphereMat = new THREE.MeshBasicMaterial({ color: 0x5B9BDF, depthTest: false, transparent: true, opacity: 0.95 });

    for (const c of candidates) {
      const v1 = beamngToThree(c.p1[0], c.p1[1], c.p1[2]);
      const v2 = beamngToThree(c.p2[0], c.p2[1], c.p2[2]);
      positions.push(v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);

      const m1 = new THREE.Mesh(sphereGeo, sphereMat);
      m1.position.copy(v1);
      m1.renderOrder = 1002;
      group.add(m1);

      const m2 = new THREE.Mesh(sphereGeo, sphereMat);
      m2.position.copy(v2);
      m2.renderOrder = 1002;
      group.add(m2);
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const lineMat = new THREE.LineDashedMaterial({
      color: 0x5B9BDF,
      dashSize: 0.03,
      gapSize: 0.015,
      depthTest: false,
      transparent: true,
      opacity: 0.95
    });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.computeLineDistances();
    lines.renderOrder = 1001;
    group.add(lines);

    scene.add(group);
    autoMountPreviewGroupRef.current = group;

    return () => {
      if (autoMountPreviewGroupRef.current && sceneRef.current) {
        sceneRef.current.remove(autoMountPreviewGroupRef.current);
        autoMountPreviewGroupRef.current.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) obj.material.dispose();
        });
        autoMountPreviewGroupRef.current = null;
      }
    };
  }, [autoMountPreview, viewportSource]);

  const currentTool = activeTool || internalTool;
  const isCompactHeader = viewportWidth < 960;
  const isNarrowHeader = viewportWidth < 660;

  return (
    <div
      className={`blender-viewport-container ${isPanMode ? 'pan-mode-active' : ''}`}
      style={{ backgroundColor: (VIEWPORT_BG_PRESETS[viewportBg] || VIEWPORT_BG_PRESETS.editorGray).hex }}
    >
      {/* 3D WebGL Canvas */}
      <div ref={containerRef} className="blender-viewport-canvas" />

      {/* 3D Orientation & Spatial Navigation Gizmo */}
      {(appSettings?.showGizmo !== false) && (
        <BlenderOrientationGizmo
          cameraRef={cameraRef}
          orbitControlsRef={orbitControlsRef}
          onSetPreset={setCameraPreset}
          onFit={fitToStructure}
          viewPreset={viewPreset}
          isPanMode={isPanMode}
          onTogglePan={() => setIsPanMode(prev => !prev)}
        />
      )}

      {/* 2D Marquee Box Selection Overlay */}
      {marqueeBox && (
        <div
          className="viewport-marquee-overlay"
          style={{
            position: 'fixed',
            left: marqueeBox.x,
            top: marqueeBox.y,
            width: marqueeBox.w,
            height: marqueeBox.h,
            border: '1.5px dashed #38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.15)',
            pointerEvents: 'none',
            zIndex: 9999
          }}
        />
      )}

      {/* Top Viewport Header Bar */}
      <ViewportHeaderBar
        isAssemblyWorkspace={activeWorkspace === 'assembly'}
        isCompactHeader={isCompactHeader}
        isNarrowHeader={isNarrowHeader}
        onChangeViewportSource={onChangeViewportSource}
        isMeshesTabActive={isMeshesTabActive}
        isMechanicalTabActive={isMechanicalTabActive}
        viewportSource={viewportSource}
        viewModeMenuRef={viewModeMenuRef}
        toggleHeaderMenu={toggleHeaderMenu}
        showViewModeDropdown={showViewModeDropdown}
        setShowViewModeDropdown={setShowViewModeDropdown}
        hasAssembly={hasAssembly}
        onOpenMechanicalWorkspace={onOpenMechanicalWorkspace}
        onUndo={onUndo}
        onRedo={onRedo}
        snapMode={snapMode}
        handleToggleSnapMode={handleToggleSnapMode}
        snapToMeshVertex={snapToMeshVertex}
        handleToggleDaeSnapValue={handleToggleDaeSnapValue}
        internalGridSnap={internalGridSnap}
        cycleGridSnap={cycleGridSnap}
        symmetryEnabled={symmetryEnabled}
        onToggleSymmetry={onToggleSymmetry}
        currentTool={currentTool}
        beamPreset={beamPreset}
        setBeamPreset={setBeamPreset}
        mirrorPlaneFeedback={mirrorPlaneFeedback}
        isHudOpen={isHudOpen}
        setIsHudOpen={setIsHudOpen}
        isColorHudCollapsed={isColorHudCollapsed}
        setIsColorHudCollapsed={setIsColorHudCollapsed}
        partsAndFlexbodiesData={partsAndFlexbodiesData}
        declaredVariables={declaredVariables}
        varOverrides={varOverrides}
        setVarOverrides={setVarOverrides}
        handleDetectPlanes={handleDetectPlanes}
        appSettings={appSettings}
        onUpdateAppSettings={onUpdateAppSettings}
        focusConnectedTopology={focusConnectedTopology}
        setFocusConnectedTopology={setFocusConnectedTopology}
        isNormalClean={isNormalClean}
        hasActiveIsolation={hasActiveIsolation}
        hasActiveTypeFilter={hasActiveTypeFilter}
        activeHeatmap={activeHeatmap}
        colorMode={colorMode}
        activeCrashGroup={activeCrashGroup}
        visibility={visibility}
        setVisibility={setVisibility}
        physicsMenuRef={physicsMenuRef}
        showPhysicsMenu={showPhysicsMenu}
        setShowPhysicsMenu={setShowPhysicsMenu}
        detectedPhysics={detectedPhysics}
        showCogMarker={showCogMarker}
        setShowCogMarker={setShowCogMarker}
        massStats={massStats}
        showPressureWheels={showPressureWheels}
        setShowPressureWheels={setShowPressureWheels}
        showGhostWheels={showGhostWheels}
        setShowGhostWheels={setShowGhostWheels}
        showTorsionBars={showTorsionBars}
        setShowTorsionBars={setShowTorsionBars}
        showSlideNodes={showSlideNodes}
        setShowSlideNodes={setShowSlideNodes}
        showAeroCoP={showAeroCoP}
        setShowAeroCoP={setShowAeroCoP}
        showAeroVectors={showAeroVectors}
        setShowAeroVectors={setShowAeroVectors}
        aeroStats={aeroStats}
        showRefNodes={showRefNodes}
        setShowRefNodes={setShowRefNodes}
        showCamerasInternal={showCamerasInternal}
        setShowCamerasInternal={setShowCamerasInternal}
        refNodesData={refNodesData}
        camerasData={camerasData}
        viewMenuRef={viewMenuRef}
        showViewMenu={showViewMenu}
        setShowViewMenu={setShowViewMenu}
        showFrontIndicator={showFrontIndicator}
        setShowFrontIndicator={setShowFrontIndicator}
        faceOrientation={faceOrientation}
        setFaceOrientation={setFaceOrientation}
        showNormals={showNormals}
        setShowNormals={setShowNormals}
        viewportBg={viewportBg}
        setViewportBg={setViewportBg}
        showAxes={showAxes}
        setShowAxes={setShowAxes}
        xrayMode={xrayMode}
        setXrayMode={setXrayMode}
        labelMode={labelMode}
        setLabelMode={setLabelMode}
        selectableFilter={selectableFilter}
        setSelectableFilter={setSelectableFilter}
        triangleOpacity={triangleOpacity}
        setTriangleOpacity={setTriangleOpacity}
        lightIntensity={lightIntensity}
        setLightIntensity={setLightIntensity}
        onOpenBlueprintModal={onOpenBlueprintModal}
        onOpenObjModal={onOpenObjModal}
        blueprintConfig={blueprintConfig}
        daeMenuRef={daeMenuRef}
        showDaeDropdown={showDaeDropdown}
        setShowDaeDropdown={setShowDaeDropdown}
        visualMeshName={visualMeshName}
        meshStats={meshStats}
        meshVisible={meshVisible}
        setMeshVisible={setMeshVisible}
        meshRenderMode={meshRenderMode}
        setMeshRenderMode={handleSetMeshRenderMode}
        meshWireframe={meshWireframe}
        setMeshWireframe={setMeshWireframe}
        meshOpacity={meshOpacity}
        setMeshOpacity={setMeshOpacity}
        effectiveIsolateMesh={effectiveIsolateMesh}
        handleToggleIsolate={handleToggleIsolate}
        onToggleIsolateMesh={onToggleIsolateMesh}
        discoveredDaeFiles={discoveredDaeFiles}
        selectedDaePath={selectedDaePath}
        onSelectProjectDae={onSelectProjectDae}
        onUnloadVisualMesh={onUnloadVisualMesh}
        onOpenDaeDialog={onOpenDaeDialog}
        handleDaeFileChosen={handleDaeFileChosen}
        visualMeshDaeText={visualMeshDaeText}
        visualMeshManagerRef={visualMeshManagerRef}
        daeInputRef={daeInputRef}
        overflowMenuRef={overflowMenuRef}
        showOverflowMenu={showOverflowMenu}
        setShowOverflowMenu={setShowOverflowMenu}
        onDetachViewport={onDetachViewport}
      />

      {/* Left Vertical Tool Shelf - Hidden in 3D Meshes tab */}
      <ViewportToolShelf
        isMeshesTabActive={isMeshesTabActive}
        currentTool={currentTool}
        handleSetTool={handleSetTool}
        selectedNodeId={selectedNodeId}
        multiSelectedNodes={multiSelectedNodes}
        isReadOnlyMode={isReadOnlyMode}
        selectedBeamKey={selectedBeamKey}
        focusConnectedTopology={focusConnectedTopology}
        setFocusConnectedTopology={setFocusConnectedTopology}
        focusStatsRef={focusStatsRef}
        handleExtrude={handleExtrude}
        handleQuickConnect={handleQuickConnect}
        handleSubdivideSelectedBeam={handleSubdivideSelectedBeam}
        onDeleteSelected={onDeleteSelected}
        handleDeleteClick={handleDeleteClick}
        selectedSurfaceInfo={selectedSurfaceInfo}
        symmetryEnabled={symmetryEnabled}
        onBatchRenameNode={onBatchRenameNode}
        nodePreset={nodePreset}
        setNodePreset={setNodePreset}
        surfacePreset={surfacePreset}
        setSurfacePreset={setSurfacePreset}
        viewportSource={viewportSource}
        nonActiveViewType={nonActiveViewType}
        onChangeNonActiveViewType={onChangeNonActiveViewType}
        autoMountPreview={autoMountPreview}
        onToggleAutoMountPreview={handleToggleAutoMountPreview}
        onCloseAutoMountPreview={handleCloseAutoMountPreview}
        onAutoLinkMounts={onAutoLinkMounts}
        nodeCollisionCount={nodeCollisionCount}
        clashMenuRef={clashMenuRef}
        showClashPopover={showClashPopover}
        setShowClashPopover={setShowClashPopover}
        highlightClashesIn3D={highlightClashesIn3D}
        setHighlightClashesIn3D={setHighlightClashesIn3D}
        collidingNodes={collidingNodes}
        suggestedPrefix={suggestedPrefix}
        onPrefixActiveNodes={onPrefixActiveNodes}
      />

      {/* Dynamic Creation Prompt Banner (Modern Dark Theme Matching Rest of Studio) */}
      {currentTool !== 'select' && (
        <div className="blender-action-prompt">
          {(!jbeamParts || Object.keys(jbeamParts).filter(k => k !== '__meta').length === 0) ? (
            <div className="prompt-content-row">
              <span className="prompt-tool-badge" style={{ borderColor: 'rgba(245, 158, 11, 0.4)', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
                <NodeIcon size={12} />
                <span>Notice</span>
              </span>
              <span className="prompt-instruction-text" style={{ color: '#fbbf24' }}>
                No active JBeam file open. Open a file to start editing.
              </span>
              <button
                type="button"
                onClick={() => handleSetTool('select')}
                className="prompt-cancel-btn"
                title="Cancel (Esc)"
              >
                <CloseIcon size={10} />
                <span>Esc</span>
              </button>
            </div>
          ) : (
            <>
              {currentTool === 'addNode' && (
            <div className="prompt-content-row">
              <span className="prompt-instruction-text">
                Click in viewport to place node
                {cursorCoords && (
                  <span className="prompt-data-badge">
                    [{cursorCoords.map(c => c.toFixed(2)).join(', ')}]
                  </span>
                )}
                {symmetryEnabled && (
                  <span className="prompt-subtle-tag">+ Mirror Pair</span>
                )}
              </span>
              <span className="prompt-divider" />
              <div className="prompt-preset-group">
                <span className="prompt-preset-label">Preset</span>
                <CustomSelect
                  value={nodePreset}
                  options={Object.values(NODE_PRESETS).map(p => ({ value: p.id, label: p.label }))}
                  onChange={(val) => setNodePreset(val)}
                  compact={true}
                  searchable={false}
                  className="prompt-custom-select"
                  title="Node Physics Preset"
                />
              </div>
              <button
                type="button"
                onClick={() => handleSetTool('select')}
                className="prompt-cancel-btn"
                title="Cancel (Esc or Right-Click)"
              >
                <CloseIcon size={10} />
                <span>Esc</span>
              </button>
            </div>
          )}

          {currentTool === 'addBeam' && (
            <div className="prompt-content-row">
              <span className="prompt-instruction-text">
                {!pendingBeamStart ? (
                  'Click 1st node to start'
                ) : (
                  <>
                    Connect from <b>"{pendingBeamStart.id || pendingBeamStart}"</b>
                    {pendingBeamStart.tabTitle && (
                      <span className="prompt-comp-tag" style={{ marginLeft: 4, opacity: 0.8, fontSize: 11 }}>({pendingBeamStart.tabTitle})</span>
                    )}
                    {hoveredNodeInfo && (
                      <>
                        <span style={{ margin: '0 4px', opacity: 0.6 }}>→</span>
                        to <b>"{hoveredNodeInfo.id}"</b>
                        {hoveredNodeInfo.tabTitle && (
                          <span className="prompt-comp-tag" style={{ marginLeft: 4, opacity: 0.8, fontSize: 11 }}>({hoveredNodeInfo.tabTitle})</span>
                        )}
                        {(hoveredNodeInfo.partName !== pendingBeamStart.partName || hoveredNodeInfo.isNonActive !== pendingBeamStart.isNonActive) && (
                          <span className="prompt-crosspart-badge" style={{ marginLeft: 6, color: '#f59e0b', fontWeight: 600, fontSize: 11 }}>
                            Cross-Part {hoveredNodeInfo.id === (pendingBeamStart.id || pendingBeamStart) ? '(Auto-Prefix Clash)' : '(optional: true)'}
                          </span>
                        )}
                      </>
                    )}
                    {beamLength && (
                      <span className="prompt-data-badge" style={{ marginLeft: 6 }}>{beamLength.toFixed(3)} m</span>
                    )}
                  </>
                )}
              </span>
              <span className="prompt-divider" />
              <div className="prompt-preset-group">
                <span className="prompt-preset-label">Preset</span>
                <CustomSelect
                  value={beamPreset}
                  options={[
                    { value: 'standard', label: 'Standard (2MN/m)' },
                    { value: 'rigid', label: 'Rigid (8MN/m)' },
                    { value: 'support', label: 'Support' },
                    { value: 'light', label: 'Light (800kN/m)' },
                    { value: 'inherit', label: 'Inherit' }
                  ]}
                  onChange={(val) => setBeamPreset(val)}
                  compact={true}
                  searchable={false}
                  className="prompt-custom-select"
                  title="Beam Physics Preset"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingBeamStart(null);
                  handleSetTool('select');
                }}
                className="prompt-cancel-btn"
                title="Cancel (Esc or Right-Click)"
              >
                <CloseIcon size={10} />
                <span>Esc</span>
              </button>
            </div>
          )}

          {currentTool === 'addTri' && (
            <div className="prompt-content-row">
              <span className="prompt-instruction-text">
                Step {pendingTriNodes.length + 1} of 3:
                <span className="prompt-data-badge">
                  {pendingTriNodes.length === 0 ? 'Click 1st vertex' : pendingTriNodes.join(' → ')}
                </span>
              </span>
              <span className="prompt-divider" />
              <div className="prompt-preset-group">
                <span className="prompt-preset-label">Preset</span>
                <CustomSelect
                  value={surfacePreset}
                  options={Object.values(SURFACE_PRESETS).map(p => ({ value: p.id, label: p.label }))}
                  onChange={(val) => setSurfacePreset(val)}
                  compact={true}
                  searchable={false}
                  className="prompt-custom-select"
                  title="Triangle Surface Preset"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingTriNodes([]);
                  handleSetTool('select');
                }}
                className="prompt-cancel-btn"
                title="Cancel (Esc or Right-Click)"
              >
                <CloseIcon size={10} />
                <span>Esc</span>
              </button>
            </div>
          )}

          {currentTool === 'addQuad' && (
            <div className="prompt-content-row">
              <span className="prompt-instruction-text">
                Step {pendingQuadNodes.length + 1} of 4:
                <span className="prompt-data-badge">
                  {pendingQuadNodes.length === 0 ? 'Click 1st vertex' : pendingQuadNodes.join(' → ')}
                </span>
              </span>
              <span className="prompt-divider" />
              <div className="prompt-preset-group">
                <span className="prompt-preset-label">Preset</span>
                <CustomSelect
                  value={surfacePreset}
                  options={Object.values(SURFACE_PRESETS).map(p => ({ value: p.id, label: p.label }))}
                  onChange={(val) => setSurfacePreset(val)}
                  compact={true}
                  searchable={false}
                  className="prompt-custom-select"
                  title="Quad Surface Preset"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingQuadNodes([]);
                  handleSetTool('select');
                }}
                className="prompt-cancel-btn"
                title="Cancel (Esc or Right-Click)"
              >
                <CloseIcon size={10} />
                <span>Esc</span>
              </button>
            </div>
          )}

          {currentTool === 'extrude' && (
            <div className="prompt-content-row">
              <span className="prompt-instruction-text">
                Click destination in 3D viewport or press <kbd>E</kbd> to extend selected node(s).
              </span>
              <button
                type="button"
                onClick={() => handleSetTool('select')}
                className="prompt-cancel-btn"
                title="Cancel (Esc or Right-Click)"
              >
                <CloseIcon size={10} />
                <span>Esc</span>
              </button>
            </div>
          )}

          {currentTool === 'batchRename' && (
            <div className="prompt-content-row">
              <div className="prompt-inline-group">
                <label>Pattern:</label>
                <input
                  type="text"
                  value={batchRenamePattern}
                  onChange={(e) => onUpdateBatchRenamePattern && onUpdateBatchRenamePattern(e.target.value)}
                  className="prompt-inline-input"
                  title="Naming scheme with '#' placeholder (e.g. #fl, node_#_r, cab##)"
                  placeholder="#fl"
                />
              </div>
              <div className="prompt-inline-group">
                <label>Index:</label>
                <NumberStepper
                  min={1}
                  value={batchRenameIndex}
                  onChange={(val) => onUpdateBatchRenameIndex && onUpdateBatchRenameIndex(val)}
                  title="Next sequential index number"
                  width={54}
                />
              </div>
              <span className="prompt-data-badge" title="Next node clicked will be renamed to this">
                Next: <b>{formatBatchNodeName(batchRenamePattern, batchRenameIndex)}</b>
              </span>
              <span className="prompt-instruction-text">
                {hoveredNodeId ? (
                  <span>Rename <b>{hoveredNodeId}</b> → <b>{formatBatchNodeName(batchRenamePattern, batchRenameIndex)}</b></span>
                ) : (
                  <span>Click node in 3D to rename</span>
                )}
              </span>
              {lastRenamedFeedback && (
                <span className="prompt-toast-success">
                  {lastRenamedFeedback.oldId} → {lastRenamedFeedback.newId}
                </span>
              )}
              <button
                type="button"
                onClick={() => handleSetTool('select')}
                className="prompt-cancel-btn"
                title="Exit Batch Renamer (Esc)"
              >
                <CloseIcon size={10} />
                <span>Done</span>
              </button>
            </div>
          )}
            </>
          )}
        </div>
      )}

      {/* Multi-Part Action Result Banner (Auto-Mount / Clash Fix Feedback) */}
      {viewportSource === 'openTabs' && multiPartFeedback && (
        <div
          className={`multipart-feedback-banner type-${multiPartFeedback.type || 'info'}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="multipart-feedback-main">
            <span className="multipart-feedback-icon">
              {multiPartFeedback.type === 'mount' ? (
                <LinkIcon size={13} />
              ) : multiPartFeedback.type === 'clash' ? (
                <CheckIcon size={13} />
              ) : (
                <InfoIcon size={13} />
              )}
            </span>
            <div className="multipart-feedback-text">
              <span className="multipart-feedback-title">{multiPartFeedback.title}</span>
              {multiPartFeedback.summary && (
                <span className="multipart-feedback-summary">{multiPartFeedback.summary}</span>
              )}
            </div>
          </div>

          {Array.isArray(multiPartFeedback.items) && multiPartFeedback.items.length > 0 && (
            <div className="multipart-feedback-chips">
              {multiPartFeedback.items.map((item, idx) => (
                <span key={idx} className="multipart-feedback-chip">{item}</span>
              ))}
            </div>
          )}

          <div className="multipart-feedback-actions">
            {multiPartFeedback.type === 'mount' && nonActiveViewType !== 'crossBeams' && onChangeNonActiveViewType && (
              <button
                type="button"
                className="multipart-feedback-btn primary"
                onClick={() => onChangeNonActiveViewType('crossBeams')}
              >
                <BeamIcon size={11} />
                <span>View Cross-Beams</span>
              </button>
            )}
            {multiPartFeedback.undoable && onUndo && (
              <button
                type="button"
                className="multipart-feedback-btn"
                onClick={() => {
                  onUndo();
                  if (onDismissMultiPartFeedback) onDismissMultiPartFeedback();
                }}
              >
                <UndoIcon size={11} />
                <span>Undo</span>
              </button>
            )}
            {onDismissMultiPartFeedback && (
              <button
                type="button"
                className="multipart-feedback-close"
                onClick={onDismissMultiPartFeedback}
                title="Dismiss"
              >
                <CloseIcon size={11} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3D Unified Viewport Controls HUD */}
      <ViewportHudDrawer
        isMeshesTabActive={isMeshesTabActive}
        isHudOpen={isHudOpen}
        setIsHudOpen={setIsHudOpen}
        jbeamParts={jbeamParts}
        isColorHudCollapsed={isColorHudCollapsed}
        setIsColorHudCollapsed={setIsColorHudCollapsed}
        hudActiveTab={hudActiveTab}
        setHudActiveTab={setHudActiveTab}
        colorMode={colorMode}
        setColorMode={setColorMode}
        activeHeatmap={activeHeatmap}
        setActiveHeatmap={setActiveHeatmap}
        heatmapStats={heatmapStats}
        activeCrashGroup={activeCrashGroup}
        setActiveCrashGroup={setActiveCrashGroup}
        crashGroupType={crashGroupType}
        setCrashGroupType={setCrashGroupType}
        crashZones={crashZones}
        hasActiveIsolation={hasActiveIsolation}
        hasActiveTypeFilter={hasActiveTypeFilter}
        isNormalClean={isNormalClean}
        handleResetToNormal={handleResetToNormal}
        clearAllIsolation={clearAllIsolation}
        toggleHideUnhideAll={toggleHideUnhideAll}
        partsAndFlexbodiesData={partsAndFlexbodiesData}
        typeFilters={typeFilters}
        setTypeFilters={setTypeFilters}
        detectedPhysics={detectedPhysics}
        showTorsionBars={showTorsionBars}
        setShowTorsionBars={setShowTorsionBars}
        showSlideNodes={showSlideNodes}
        setShowSlideNodes={setShowSlideNodes}
        toggleTypeFilter={toggleTypeFilter}
        soloTypeFilter={soloTypeFilter}
        resetTypeFilterGroup={resetTypeFilterGroup}
        showAllTypes={showAllTypes}
        vehicleCounts={vehicleCounts}
        explorerSearchQuery={explorerSearchQuery}
        setExplorerSearchQuery={setExplorerSearchQuery}
        filteredFileGroups={filteredFileGroups}
        filteredFamilies={filteredFamilies}
        totalFilteredVariants={totalFilteredVariants}
        totalFilteredFlexbodies={totalFilteredFlexbodies}
        isolatedPartKeys={isolatedPartKeys}
        soloFileGroupKey={soloFileGroupKey}
        soloFamilyKey={soloFamilyKey}
        soloPartKey={soloPartKey}
        hiddenFlexbodyNames={hiddenFlexbodyNames}
        soloFlexbodyName={soloFlexbodyName}
        expandedFileGroupKeys={expandedFileGroupKeys}
        setExpandedFileGroupKeys={setExpandedFileGroupKeys}
        expandedFamilyKeys={expandedFamilyKeys}
        setExpandedFamilyKeys={setExpandedFamilyKeys}
        expandedPartKeys={expandedPartKeys}
        setExpandedPartKeys={setExpandedPartKeys}
        isPartVisible={isPartVisible}
        toggleFileGroupVisibility={toggleFileGroupVisibility}
        toggleSoloFileGroup={toggleSoloFileGroup}
        toggleExpandFileGroup={toggleExpandFileGroup}
        toggleFamilyVisibility={toggleFamilyVisibility}
        toggleSoloFamily={toggleSoloFamily}
        toggleExpandFamily={toggleExpandFamily}
        togglePartVisibility={togglePartVisibility}
        toggleSoloPart={toggleSoloPart}
        toggleFlexbodyVisibility={toggleFlexbodyVisibility}
        toggleSoloFlexbody={toggleSoloFlexbody}
        toggleExpandPart={toggleExpandPart}
        highlightedSubmesh={highlightedSubmesh}
        onHighlightSubmesh={onHighlightSubmesh}
        visualMeshManagerRef={visualMeshManagerRef}
      />


    </div>
  );
}

export default JBeamViewport;

