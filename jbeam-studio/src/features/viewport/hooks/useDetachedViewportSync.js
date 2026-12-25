import { useState, useEffect, useRef, useCallback } from 'react';
import { loadAppSettings, saveAppSettings } from '../../../utils/appSettings.js';
import {
  createViewportSyncBridge,
  VIEWPORT_SYNC_CHANNEL
} from '../../../infrastructure/viewportSync.js';

/**
 * Manages BroadcastChannel + window.opener synchronization, initial SYNC_REQUEST,
 * camera state preservation, shortcut forwarding, and remote action forwarding
 * for the standalone Detached 3D Viewport window.
 */
export function useDetachedViewportSync() {
  const [activeWorkspace, setActiveWorkspace] = useState('jbeam');
  const [jbeamParts, setJbeamParts] = useState(null);
  const [compositeVehicleParts, setCompositeVehicleParts] = useState(null);
  const [activeTabTitle, setActiveTabTitle] = useState('Syncing with JBeam.editor...');
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedBeamInfo, setSelectedBeamInfo] = useState(null);
  const [selectedSurfaceInfo, setSelectedSurfaceInfo] = useState(null);
  const [selectedWheelInfo, setSelectedWheelInfo] = useState(null);
  const [selectedTorsionBarInfo, setSelectedTorsionBarInfo] = useState(null);
  const [selectedSlideNodeInfo, setSelectedSlideNodeInfo] = useState(null);
  const [selectedMechanismInfo, setSelectedMechanismInfo] = useState(null);
  const [appSettings, setAppSettings] = useState(() => loadAppSettings());
  const [symmetryEnabled, setSymmetryEnabled] = useState(true);
  const [activeTool, setActiveTool] = useState('select');
  const [gridSnap, setGridSnap] = useState(0.1);
  const [initialCameraState, setInitialCameraState] = useState(null);

  // Visual Mesh Overlay (.dae)
  const [workspacePath, setWorkspacePath] = useState('');
  const [beamngFolder, setBeamngFolder] = useState('');
  const [activeConfigPaints, setActiveConfigPaints] = useState(null);
  const [discoveredDaeFiles, setDiscoveredDaeFiles] = useState([]);
  const [selectedDaePath, setSelectedDaePath] = useState('');
  const [spawnedMeshNames, setSpawnedMeshNames] = useState(new Set());
  const [meshOpacity, setMeshOpacity] = useState(0.45);
  const [meshWireframe, setMeshWireframe] = useState(false);
  const [visualMeshDaeText, setVisualMeshDaeText] = useState(null);
  const [visualMeshName, setVisualMeshName] = useState(null);
  const [highlightedSubmesh, setHighlightedSubmesh] = useState(null);
  const [isolateMatchingMesh, setIsolateMatchingMesh] = useState(true);
  const [viewportSource, setViewportSource] = useState('activeDocument');

  // Part Visibility
  const [partVisibility, setPartVisibility] = useState({});
  const [isMaximized, setIsMaximized] = useState(false);

  // Workspace-Specific Viewport States
  const [mechanicalState, setMechanicalState] = useState(null);
  const [systemsState, setSystemsState] = useState(null);
  const [partsLibraryState, setPartsLibraryState] = useState(null);

  const bridgeRef = useRef(null);
  const cameraSyncTimerRef = useRef(null);

  const sendMessage = useCallback((msg) => {
    bridgeRef.current?.send(msg);
  }, []);

  // Set document title & detached favicon
  useEffect(() => {
    document.title = activeTabTitle
      ? `3D Viewport — ${activeTabTitle}`
      : 'JBeam.editor — 3D Viewport';
    try {
      let link = document.querySelector("link[rel~='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.type = 'image/png';
      link.href = './icons/detached-logo.png';
    } catch (e) {}
  }, [activeTabTitle]);

  // Setup communication channel via viewportSync infrastructure bridge
  useEffect(() => {
    const handleIncomingMessage = (data) => {
      if (!data || typeof data !== 'object') return;
      switch (data.type) {
        case 'SYNC_ALL':
          if (data.activeWorkspace) setActiveWorkspace(data.activeWorkspace);
          setJbeamParts(data.parts ?? null);
          setCompositeVehicleParts(data.compositeVehicleParts ?? null);
          if (data.activeTabTitle !== undefined) setActiveTabTitle(data.activeTabTitle);
          if (data.selectedNodeId !== undefined) setSelectedNodeId(data.selectedNodeId);
          if (data.selectedBeamInfo !== undefined) setSelectedBeamInfo(data.selectedBeamInfo);
          if (data.selectedSurfaceInfo !== undefined) {
            setSelectedSurfaceInfo(data.selectedSurfaceInfo);
          }
          if (data.selectedWheelInfo !== undefined) setSelectedWheelInfo(data.selectedWheelInfo);
          if (data.selectedTorsionBarInfo !== undefined) {
            setSelectedTorsionBarInfo(data.selectedTorsionBarInfo);
          }
          if (data.selectedSlideNodeInfo !== undefined) {
            setSelectedSlideNodeInfo(data.selectedSlideNodeInfo);
          }
          if (data.selectedMechanismInfo !== undefined) {
            setSelectedMechanismInfo(data.selectedMechanismInfo);
          }
          if (data.symmetryEnabled !== undefined) setSymmetryEnabled(data.symmetryEnabled);
          if (data.activeTool !== undefined) setActiveTool(data.activeTool);
          if (data.gridSnap !== undefined) setGridSnap(data.gridSnap);
          if (data.initialCameraState) {
            setInitialCameraState((prev) => prev || data.initialCameraState);
          }
          if (data.workspacePath !== undefined) setWorkspacePath(data.workspacePath || '');
          if (data.beamngFolder !== undefined) setBeamngFolder(data.beamngFolder || '');
          if (data.activeConfigPaints !== undefined) setActiveConfigPaints(data.activeConfigPaints);
          if (data.visualMeshName !== undefined) setVisualMeshName(data.visualMeshName);
          if (data.visualMeshDaeText !== undefined) setVisualMeshDaeText(data.visualMeshDaeText);
          if (data.isolateMatchingMesh !== undefined) {
            setIsolateMatchingMesh(data.isolateMatchingMesh);
          }
          if (data.highlightedSubmesh !== undefined) setHighlightedSubmesh(data.highlightedSubmesh);
          if (data.viewportSource !== undefined) setViewportSource(data.viewportSource);
          if (data.partVisibility !== undefined) setPartVisibility(data.partVisibility || {});
          if (data.discoveredDaeFiles !== undefined) {
            setDiscoveredDaeFiles(data.discoveredDaeFiles || []);
          }
          if (data.selectedDaePath !== undefined) setSelectedDaePath(data.selectedDaePath || '');
          if (data.spawnedMeshNames !== undefined) {
            setSpawnedMeshNames(new Set(data.spawnedMeshNames));
          }
          if (data.meshOpacity !== undefined) setMeshOpacity(data.meshOpacity);
          if (data.meshWireframe !== undefined) setMeshWireframe(data.meshWireframe);
          if (data.mechanicalState !== undefined) setMechanicalState(data.mechanicalState);
          if (data.systemsState !== undefined) setSystemsState(data.systemsState);
          if (data.partsLibraryState !== undefined) setPartsLibraryState(data.partsLibraryState);
          if (data.appSettings) {
            setAppSettings(data.appSettings);
            saveAppSettings(data.appSettings);
          }
          break;
        case 'SET_VIEWPORT_SOURCE':
          if (data.viewportSource) setViewportSource(data.viewportSource);
          break;
        case 'SYNC_SELECTION':
          if (data.selectedNodeId !== undefined) setSelectedNodeId(data.selectedNodeId);
          if (data.selectedBeamInfo !== undefined) setSelectedBeamInfo(data.selectedBeamInfo);
          if (data.selectedSurfaceInfo !== undefined) {
            setSelectedSurfaceInfo(data.selectedSurfaceInfo);
          }
          if (data.selectedWheelInfo !== undefined) setSelectedWheelInfo(data.selectedWheelInfo);
          if (data.selectedTorsionBarInfo !== undefined) {
            setSelectedTorsionBarInfo(data.selectedTorsionBarInfo);
          }
          if (data.selectedSlideNodeInfo !== undefined) {
            setSelectedSlideNodeInfo(data.selectedSlideNodeInfo);
          }
          if (data.selectedMechanismInfo !== undefined) {
            setSelectedMechanismInfo(data.selectedMechanismInfo);
          }
          break;
        case 'SET_SPAWNED_MESH_NAMES':
          if (data.spawnedMeshNames !== undefined) {
            setSpawnedMeshNames(new Set(data.spawnedMeshNames));
          }
          break;
        case 'REATTACH':
          window.close();
          break;
        default:
          break;
      }
    };

    const bridge = createViewportSyncBridge({
      onMessage: handleIncomingMessage
    });
    bridgeRef.current = bridge;

    bridge.send({ type: 'REQUEST_SYNC' });

    const syncTimer = setTimeout(() => {
      bridgeRef.current?.send({ type: 'REQUEST_SYNC' });
    }, 250);

    return () => {
      clearTimeout(syncTimer);
      if (cameraSyncTimerRef.current) clearTimeout(cameraSyncTimerRef.current);
      bridge.close();
      bridgeRef.current = null;
    };
  }, []);

  // Track Electron window maximize state
  useEffect(() => {
    let cleanup = null;
    if (typeof window !== 'undefined' && window.jbeamAPI) {
      window.jbeamAPI.isWindowMaximized?.().then((max) => setIsMaximized(Boolean(max)));
      cleanup = window.jbeamAPI.onWindowMaximizedChange?.((max) => setIsMaximized(Boolean(max)));
    }
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, []);

  // Sync camera state back to main window so reattach preserves camera framing
  const handleCameraStateChange = useCallback(
    (cameraState) => {
      if (!cameraState) return;
      if (cameraSyncTimerRef.current) clearTimeout(cameraSyncTimerRef.current);
      cameraSyncTimerRef.current = setTimeout(() => {
        sendMessage({ type: 'SYNC_CAMERA_STATE', cameraState });
      }, 80);
    },
    [sendMessage]
  );

  // Selection Handlers
  const handleSelectNode = useCallback(
    (nodeId) => {
      setSelectedNodeId(nodeId);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
      setSelectedWheelInfo(null);
      setSelectedTorsionBarInfo(null);
      setSelectedSlideNodeInfo(null);
      setSelectedMechanismInfo(null);
      sendMessage({ type: 'SELECT_NODE', nodeId });
    },
    [sendMessage]
  );

  const handleSelectBeam = useCallback(
    (beamInfo) => {
      setSelectedBeamInfo(beamInfo);
      setSelectedNodeId(null);
      setSelectedSurfaceInfo(null);
      setSelectedWheelInfo(null);
      setSelectedTorsionBarInfo(null);
      setSelectedSlideNodeInfo(null);
      setSelectedMechanismInfo(null);
      sendMessage({ type: 'SELECT_BEAM', beamInfo });
    },
    [sendMessage]
  );

  const handleSelectSurface = useCallback(
    (surfaceInfo) => {
      setSelectedSurfaceInfo(surfaceInfo);
      setSelectedNodeId(null);
      setSelectedBeamInfo(null);
      setSelectedWheelInfo(null);
      setSelectedTorsionBarInfo(null);
      setSelectedSlideNodeInfo(null);
      setSelectedMechanismInfo(null);
      sendMessage({ type: 'SELECT_SURFACE', surfaceInfo });
    },
    [sendMessage]
  );

  const handleSelectWheel = useCallback(
    (wheelInfo) => {
      setSelectedWheelInfo(wheelInfo);
      setSelectedNodeId(null);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
      setSelectedTorsionBarInfo(null);
      setSelectedSlideNodeInfo(null);
      setSelectedMechanismInfo(null);
      sendMessage({ type: 'SELECT_WHEEL', wheelInfo });
    },
    [sendMessage]
  );

  const handleSelectTorsionBar = useCallback(
    (tbInfo) => {
      setSelectedTorsionBarInfo(tbInfo);
      setSelectedNodeId(null);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
      setSelectedWheelInfo(null);
      setSelectedSlideNodeInfo(null);
      setSelectedMechanismInfo(null);
      sendMessage({ type: 'SELECT_TORSION_BAR', tbInfo });
    },
    [sendMessage]
  );

  const handleSelectSlideNode = useCallback(
    (snInfo) => {
      setSelectedSlideNodeInfo(snInfo);
      setSelectedNodeId(null);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
      setSelectedWheelInfo(null);
      setSelectedTorsionBarInfo(null);
      setSelectedMechanismInfo(null);
      sendMessage({ type: 'SELECT_SLIDENODE', snInfo });
    },
    [sendMessage]
  );

  const handleSelectMechanism = useCallback(
    (mechInfo) => {
      setSelectedMechanismInfo(mechInfo);
      setSelectedNodeId(null);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
      setSelectedWheelInfo(null);
      setSelectedTorsionBarInfo(null);
      setSelectedSlideNodeInfo(null);
      sendMessage({ type: 'SELECT_MECHANISM', mechInfo });
    },
    [sendMessage]
  );

  const handleUpdateAppSettings = useCallback(
    (nextSettings) => {
      setAppSettings(nextSettings);
      saveAppSettings(nextSettings);
      sendMessage({ type: 'UPDATE_APP_SETTINGS', settings: nextSettings });
    },
    [sendMessage]
  );

  const handleCommitNodeMove = useCallback(
    (nodeId, newPosition, symmetry) => {
      sendMessage({ type: 'COMMIT_NODE_MOVE', nodeId, newPosition, symmetry });
    },
    [sendMessage]
  );

  const handleLiveNodeMove = useCallback(
    (nodeId, newPosition) => {
      sendMessage({ type: 'LIVE_NODE_MOVE', nodeId, newPosition });
    },
    [sendMessage]
  );

  const handleTogglePartVisibility = useCallback(
    (partName) => {
      setPartVisibility((prev) => ({
        ...prev,
        [partName]: prev[partName] === false ? true : false
      }));
      sendMessage({ type: 'TOGGLE_PART_VISIBILITY', partName });
    },
    [sendMessage]
  );

  const handleDockToMainWindow = useCallback(() => {
    try {
      sendMessage({ type: 'REATTACH_REQUESTED' });
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(
          { channel: VIEWPORT_SYNC_CHANNEL, type: 'REATTACH_REQUESTED' },
          '*'
        );
      }
    } catch (e) {}
    window.close();
  }, [sendMessage]);

  // Keyboard shortcuts: Ctrl+W / Ctrl+Shift+D docks back; Ctrl+Z/Y/S forward to main window.
  // Escape is intentionally left to JBeamViewport for tool/selection cancel.
  useEffect(() => {
    const handleKeyDown = (e) => {
      const targetTag = e.target?.tagName?.toLowerCase();
      const isTyping = targetTag === 'input' || targetTag === 'textarea' || e.target?.isContentEditable;
      if (isTyping) return;

      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === 'w' || (e.shiftKey && key === 'd'))) {
        e.preventDefault();
        handleDockToMainWindow();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        sendMessage({ type: e.shiftKey ? 'REDO' : 'UNDO' });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        sendMessage({ type: 'REDO' });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 's') {
        e.preventDefault();
        sendMessage({ type: 'SAVE_ACTIVE_FILE' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDockToMainWindow, sendMessage]);

  // Ensure reattach is signaled if window is closed directly
  useEffect(() => {
    const handleBeforeUnload = () => {
      try {
        sendMessage({ type: 'REATTACH_REQUESTED' });
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(
            { channel: VIEWPORT_SYNC_CHANNEL, type: 'REATTACH_REQUESTED' },
            '*'
          );
        }
      } catch (e) {}
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [sendMessage]);

  const handleToggleIsolateMesh = useCallback(() => {
    setIsolateMatchingMesh((prev) => {
      const next = !prev;
      sendMessage({ type: 'TOGGLE_ISOLATE_MESH', isolateMatchingMesh: next });
      return next;
    });
  }, [sendMessage]);

  const handleChangeViewportSource = useCallback(
    (src) => {
      setViewportSource(src);
      sendMessage({ type: 'SET_VIEWPORT_SOURCE', viewportSource: src });
    },
    [sendMessage]
  );

  const handleHighlightSubmesh = useCallback(
    (submeshName) => {
      setHighlightedSubmesh(submeshName);
      sendMessage({ type: 'HIGHLIGHT_SUBMESH', submeshName });
    },
    [sendMessage]
  );

  // Editing Action Forwarders
  const handleAddNode = useCallback(
    (pos) => sendMessage({ type: 'ADD_NODE', pos }),
    [sendMessage]
  );
  const handleAddBeam = useCallback(
    (id1, id2, presetProps, isCrossPart = false, options = {}) => {
      sendMessage({ type: 'ADD_BEAM', id1, id2, presetProps, isCrossPart, options });
    },
    [sendMessage]
  );
  const handleAddTriangle = useCallback(
    (n1, n2, n3) => sendMessage({ type: 'ADD_TRIANGLE', n1, n2, n3 }),
    [sendMessage]
  );
  const handleAddQuad = useCallback(
    (n1, n2, n3, n4) => sendMessage({ type: 'ADD_QUAD', n1, n2, n3, n4 }),
    [sendMessage]
  );
  const handleDeleteSelected = useCallback(
    (deleteType, target) => sendMessage({ type: 'DELETE_SELECTED', deleteType, target }),
    [sendMessage]
  );
  const handleExtrudeNodes = useCallback(
    (nodeIds, offset) => sendMessage({ type: 'EXTRUDE_NODES', nodeIds, offset }),
    [sendMessage]
  );
  const handleQuickConnect = useCallback(
    (nodeIds) => sendMessage({ type: 'QUICK_CONNECT', nodeIds }),
    [sendMessage]
  );
  const handleSubdivideBeam = useCallback(
    (beamInfo) => sendMessage({ type: 'SUBDIVIDE_BEAM', beamInfo }),
    [sendMessage]
  );
  const handleChangeBeamType = useCallback(
    (beamKey, newType) => sendMessage({ type: 'CHANGE_BEAM_TYPE', beamKey, newType }),
    [sendMessage]
  );
  const handleBatchRenameNode = useCallback(
    (nodeId, newName) => sendMessage({ type: 'BATCH_RENAME_NODE', nodeId, newName }),
    [sendMessage]
  );
  const handleUndo = useCallback(() => sendMessage({ type: 'UNDO' }), [sendMessage]);
  const handleRedo = useCallback(() => sendMessage({ type: 'REDO' }), [sendMessage]);

  // Visual Mesh Overlay Forwarders
  const handleUnloadDae = useCallback(() => {
    setVisualMeshDaeText(null);
    setVisualMeshName(null);
    setHighlightedSubmesh(null);
    sendMessage({ type: 'UNLOAD_DAE' });
  }, [sendMessage]);

  const handleLoadDaeContent = useCallback(
    (content, name, fullPath = '') => {
      setVisualMeshDaeText(content);
      setVisualMeshName(name);
      if (fullPath) setSelectedDaePath(fullPath);
      sendMessage({ type: 'LOAD_DAE_CONTENT', content, name, fullPath });
    },
    [sendMessage]
  );

  const handleSelectDiscoveredDae = useCallback(
    (daePath) => {
      setSelectedDaePath(daePath);
      sendMessage({ type: 'SELECT_DISCOVERED_DAE', daePath });
    },
    [sendMessage]
  );

  const handleSetMeshOpacity = useCallback(
    (opacity) => {
      setMeshOpacity(opacity);
      sendMessage({ type: 'SET_MESH_OPACITY', opacity });
    },
    [sendMessage]
  );

  const handleSetMeshWireframe = useCallback(
    (wireframe) => {
      setMeshWireframe(wireframe);
      sendMessage({ type: 'SET_MESH_WIREFRAME', wireframe });
    },
    [sendMessage]
  );

  // Mechanical Workspace Forwarders
  const handleMechNodeClicked = useCallback(
    (nodeId) => sendMessage({ type: 'MECH_NODE_CLICKED', nodeId }),
    [sendMessage]
  );
  const handleMechClearSelection = useCallback(
    () => sendMessage({ type: 'MECH_CLEAR_SELECTION' }),
    [sendMessage]
  );

  // Systems Workspace Forwarders
  const handleSysSelectItem = useCallback(
    (item) => sendMessage({ type: 'SYS_SELECT_ITEM', item }),
    [sendMessage]
  );
  const handleSysChangeToolMode = useCallback(
    (toolMode) => sendMessage({ type: 'SYS_SET_TOOL_MODE', toolMode }),
    [sendMessage]
  );
  const handleSysChangeGizmoMode = useCallback(
    (gizmoMode) => sendMessage({ type: 'SYS_SET_GIZMO_MODE', gizmoMode }),
    [sendMessage]
  );
  const handleSysToggleLayerVis = useCallback(
    (key) => sendMessage({ type: 'SYS_TOGGLE_LAYER_VIS', key }),
    [sendMessage]
  );
  const handleSysChangeMeshRenderMode = useCallback(
    (mode) => sendMessage({ type: 'SYS_SET_MESH_RENDER_MODE', mode }),
    [sendMessage]
  );
  const handleSysToggleLightSwitch = useCallback(
    (key) => sendMessage({ type: 'SYS_TOGGLE_LIGHT_SWITCH', key }),
    [sendMessage]
  );
  const handleSysToggleOpenable = useCallback(
    (item) => sendMessage({ type: 'SYS_TOGGLE_OPENABLE', item }),
    [sendMessage]
  );
  const handleSysToggleSoloPart = useCallback(
    () => sendMessage({ type: 'SYS_TOGGLE_SOLO_PART' }),
    [sendMessage]
  );
  const handleSysUpdateItemTransform = useCallback(
    (item, transform) => sendMessage({ type: 'SYS_UPDATE_ITEM_TRANSFORM', item, transform }),
    [sendMessage]
  );
  const handleSysPlaceNewItem = useCallback(
    (item) => sendMessage({ type: 'SYS_PLACE_NEW_ITEM', item }),
    [sendMessage]
  );
  const handleSysCreateFromForm = useCallback(
    (payload) => sendMessage({ type: 'SYS_CREATE_FROM_FORM', payload }),
    [sendMessage]
  );
  const handleSysClearPendingPlacement = useCallback(
    () => sendMessage({ type: 'SYS_CLEAR_PENDING_PLACEMENT' }),
    [sendMessage]
  );
  const handleSysDeleteItem = useCallback(
    (item) => sendMessage({ type: 'SYS_DELETE_ITEM', item }),
    [sendMessage]
  );
  const handleSysSelectConfigFile = useCallback(
    (cfgFile) => sendMessage({ type: 'SYS_SELECT_CONFIG_FILE', cfgFile }),
    [sendMessage]
  );

  // Parts Library Forwarder
  const handlePartsLibraryTransform = useCallback(
    (transform) => sendMessage({ type: 'PL_CHANGE_TRANSFORM', transform }),
    [sendMessage]
  );

  return {
    activeWorkspace,
    jbeamParts,
    compositeVehicleParts,
    activeTabTitle,
    selectedNodeId,
    selectedBeamInfo,
    selectedSurfaceInfo,
    selectedWheelInfo,
    selectedTorsionBarInfo,
    selectedSlideNodeInfo,
    selectedMechanismInfo,
    appSettings,
    symmetryEnabled,
    setSymmetryEnabled,
    activeTool,
    setActiveTool,
    gridSnap,
    setGridSnap,
    initialCameraState,
    handleCameraStateChange,
    workspacePath,
    beamngFolder,
    activeConfigPaints,
    discoveredDaeFiles,
    selectedDaePath,
    spawnedMeshNames,
    meshOpacity,
    meshWireframe,
    visualMeshDaeText,
    visualMeshName,
    highlightedSubmesh,
    isolateMatchingMesh,
    viewportSource,
    isMaximized,
    partVisibility,
    sendMessage,
    handleSelectNode,
    handleSelectBeam,
    handleSelectSurface,
    handleSelectWheel,
    handleSelectTorsionBar,
    handleSelectSlideNode,
    handleSelectMechanism,
    handleUpdateAppSettings,
    handleCommitNodeMove,
    handleLiveNodeMove,
    handleTogglePartVisibility,
    handleDockToMainWindow,
    handleToggleIsolateMesh,
    handleChangeViewportSource,
    handleHighlightSubmesh,
    handleAddNode,
    handleAddBeam,
    handleAddTriangle,
    handleAddQuad,
    handleDeleteSelected,
    handleExtrudeNodes,
    handleQuickConnect,
    handleSubdivideBeam,
    handleChangeBeamType,
    handleBatchRenameNode,
    handleUndo,
    handleRedo,
    handleUnloadDae,
    handleLoadDaeContent,
    handleSelectDiscoveredDae,
    handleSetMeshOpacity,
    handleSetMeshWireframe,
    mechanicalState,
    systemsState,
    partsLibraryState,
    handleMechNodeClicked,
    handleMechClearSelection,
    handleSysSelectItem,
    handleSysChangeToolMode,
    handleSysChangeGizmoMode,
    handleSysToggleLayerVis,
    handleSysChangeMeshRenderMode,
    handleSysToggleLightSwitch,
    handleSysToggleOpenable,
    handleSysToggleSoloPart,
    handleSysUpdateItemTransform,
    handleSysPlaceNewItem,
    handleSysCreateFromForm,
    handleSysClearPendingPlacement,
    handleSysDeleteItem,
    handleSysSelectConfigFile,
    handlePartsLibraryTransform
  };
}
