import { useState, useEffect, useRef, useCallback } from 'react';
import { loadAppSettings, saveAppSettings } from '../../../utils/appSettings.js';
import {
  createViewportSyncBridge,
  VIEWPORT_SYNC_CHANNEL
} from '../../../infrastructure/viewportSync.js';

/**
 * Manages BroadcastChannel + window.opener synchronization, initial SYNC_REQUEST,
 * beforeunload cleanup, and remote action forwarding for DetachedViewportApp.
 */
export function useDetachedViewportSync() {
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
  const [liveCoords, setLiveCoords] = useState(null);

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
  const [visualMeshSubnames, setVisualMeshSubnames] = useState([]);
  const [visualMeshSubmeshDetails, setVisualMeshSubmeshDetails] = useState({});
  const [highlightedSubmesh, setHighlightedSubmesh] = useState(null);
  const [isolateMatchingMesh, setIsolateMatchingMesh] = useState(true);
  const [viewportSource, setViewportSource] = useState('activeDocument');

  // Assembly State
  const [partVisibility, setPartVisibility] = useState({});
  const [assemblyTree, setAssemblyTree] = useState([]);
  const [configurations, setConfigurations] = useState([]);
  const [activeConfigName, setActiveConfigName] = useState(null);
  const [rootParts, setRootParts] = useState([]);
  const [activeRootPart, setActiveRootPart] = useState(null);

  const bridgeRef = useRef(null);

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
          if (data.parts !== undefined) setJbeamParts(data.parts);
          if (data.compositeVehicleParts !== undefined)
            setCompositeVehicleParts(data.compositeVehicleParts);
          if (data.activeTabTitle !== undefined)
            setActiveTabTitle(data.activeTabTitle || 'untitled.jbeam');
          if (data.selectedNodeId !== undefined) setSelectedNodeId(data.selectedNodeId);
          if (data.selectedBeamInfo !== undefined) setSelectedBeamInfo(data.selectedBeamInfo);
          if (data.selectedSurfaceInfo !== undefined)
            setSelectedSurfaceInfo(data.selectedSurfaceInfo);
          if (data.symmetryEnabled !== undefined) setSymmetryEnabled(data.symmetryEnabled);
          if (data.activeTool !== undefined) setActiveTool(data.activeTool);
          if (data.partVisibility !== undefined) setPartVisibility(data.partVisibility);
          if (data.assemblyTree !== undefined) setAssemblyTree(data.assemblyTree);
          if (data.configurations !== undefined) setConfigurations(data.configurations);
          if (data.activeConfigName !== undefined) setActiveConfigName(data.activeConfigName);
          if (data.rootParts !== undefined) setRootParts(data.rootParts);
          if (data.activeRootPart !== undefined) setActiveRootPart(data.activeRootPart);
          if (data.visualMeshName !== undefined) setVisualMeshName(data.visualMeshName);
          if (data.visualMeshSubnames !== undefined) setVisualMeshSubnames(data.visualMeshSubnames);
          if (data.visualMeshSubmeshDetails !== undefined)
            setVisualMeshSubmeshDetails(data.visualMeshSubmeshDetails);
          if (data.visualMeshDaeText !== undefined) setVisualMeshDaeText(data.visualMeshDaeText);
          if (data.isolateMatchingMesh !== undefined)
            setIsolateMatchingMesh(data.isolateMatchingMesh);
          if (data.highlightedSubmesh !== undefined) setHighlightedSubmesh(data.highlightedSubmesh);
          if (data.viewportSource !== undefined) setViewportSource(data.viewportSource);
          if (data.workspacePath !== undefined) setWorkspacePath(data.workspacePath);
          if (data.beamngFolder !== undefined) setBeamngFolder(data.beamngFolder);
          if (data.activeConfigPaints !== undefined) setActiveConfigPaints(data.activeConfigPaints);
          if (data.discoveredDaeFiles !== undefined) setDiscoveredDaeFiles(data.discoveredDaeFiles);
          if (data.selectedDaePath !== undefined) setSelectedDaePath(data.selectedDaePath);
          if (data.spawnedMeshNames !== undefined) {
            setSpawnedMeshNames(
              new Set(
                Array.isArray(data.spawnedMeshNames)
                  ? data.spawnedMeshNames
                  : Array.from(data.spawnedMeshNames || [])
              )
            );
          }
          if (data.meshOpacity !== undefined) setMeshOpacity(data.meshOpacity);
          if (data.meshWireframe !== undefined) setMeshWireframe(data.meshWireframe);
          if (data.appSettings !== undefined) setAppSettings(saveAppSettings(data.appSettings));
          break;

        case 'SET_VIEWPORT_SOURCE':
          if (data.viewportSource !== undefined) setViewportSource(data.viewportSource);
          break;

        case 'SYNC_SELECTION':
          if (data.selectedNodeId !== undefined) setSelectedNodeId(data.selectedNodeId);
          if (data.selectedBeamInfo !== undefined) setSelectedBeamInfo(data.selectedBeamInfo);
          if (data.selectedSurfaceInfo !== undefined)
            setSelectedSurfaceInfo(data.selectedSurfaceInfo);
          if (data.selectedWheelInfo !== undefined) setSelectedWheelInfo(data.selectedWheelInfo);
          if (data.selectedTorsionBarInfo !== undefined)
            setSelectedTorsionBarInfo(data.selectedTorsionBarInfo);
          if (data.selectedSlideNodeInfo !== undefined)
            setSelectedSlideNodeInfo(data.selectedSlideNodeInfo);
          if (data.selectedMechanismInfo !== undefined)
            setSelectedMechanismInfo(data.selectedMechanismInfo);
          break;

        case 'SET_SPAWNED_MESH_NAMES':
          if (data.spawnedMeshNames !== undefined) {
            setSpawnedMeshNames(
              new Set(
                Array.isArray(data.spawnedMeshNames)
                  ? data.spawnedMeshNames
                  : Array.from(data.spawnedMeshNames || [])
              )
            );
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
      onMessage: handleIncomingMessage,
      getFallbackTarget: () => window.opener
    });
    bridgeRef.current = bridge;

    // Request initial state from main window immediately and after a short tick
    bridge.send({ type: 'REQUEST_SYNC' });
    const retryTimer = setTimeout(() => {
      bridge.send({ type: 'REQUEST_SYNC' });
    }, 150);

    return () => {
      clearTimeout(retryTimer);
      bridge.close();
      bridgeRef.current = null;
    };
  }, []);

  // Viewport Interaction Handlers
  const handleSelectNode = useCallback(
    (nodeId) => {
      setSelectedNodeId(nodeId);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
      setSelectedWheelInfo(null);
      sendMessage({ type: 'SELECT_NODE', nodeId });
    },
    [sendMessage]
  );

  const handleSelectBeam = useCallback(
    (partNameOrInfo, maybeBeamKey, maybeBeam) => {
      let beamInfo = null;
      if (partNameOrInfo && typeof partNameOrInfo === 'object') {
        beamInfo = partNameOrInfo;
      } else if (typeof partNameOrInfo === 'string' && maybeBeamKey !== undefined) {
        beamInfo = { partName: partNameOrInfo, beamKey: maybeBeamKey, beam: maybeBeam };
      } else if (typeof partNameOrInfo === 'string') {
        const parts = partNameOrInfo.split('-');
        beamInfo = { beamKey: partNameOrInfo, id1: parts[0], id2: parts[1] };
      }
      setSelectedBeamInfo(beamInfo);
      setSelectedNodeId(null);
      setSelectedSurfaceInfo(null);
      setSelectedWheelInfo(null);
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
      const saved = saveAppSettings(nextSettings);
      setAppSettings(saved);
      sendMessage({ type: 'UPDATE_APP_SETTINGS', settings: saved });
    },
    [sendMessage]
  );

  const handleBatchUpdateNodes = useCallback(
    (nodeIds, updates) => {
      sendMessage({ type: 'BATCH_UPDATE_NODES', nodeIds, updates });
    },
    [sendMessage]
  );

  const handleCommitNodeMove = useCallback(
    (nodeId, newPosition, symmetry) => {
      setLiveCoords(null);
      sendMessage({ type: 'COMMIT_NODE_MOVE', nodeId, newPosition, symmetry });
    },
    [sendMessage]
  );

  const handleLiveNodeMove = useCallback(
    (nodeId, newPosition) => {
      setLiveCoords({ nodeId, ...newPosition });
      sendMessage({ type: 'LIVE_NODE_MOVE', nodeId, newPosition });
    },
    [sendMessage]
  );

  const handleTogglePartVisibility = useCallback(
    (partName) => {
      setPartVisibility((prev) => {
        const updated = { ...prev, [partName]: prev[partName] === false ? true : false };
        return updated;
      });
      sendMessage({ type: 'TOGGLE_PART_VISIBILITY', partName });
    },
    [sendMessage]
  );

  const handleToggleAllVisibility = useCallback(
    (visible) => {
      setPartVisibility((prev) => {
        const updated = {};
        Object.keys(prev).forEach((k) => {
          updated[k] = visible;
        });
        return updated;
      });
      sendMessage({ type: 'TOGGLE_ALL_VISIBILITY', visible });
    },
    [sendMessage]
  );

  // Window Controls State (frameless custom header)
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.jbeamAPI?.isWindowMaximized) {
      window.jbeamAPI
        .isWindowMaximized()
        .then(setIsMaximized)
        .catch(() => {});
    }
    if (typeof window !== 'undefined' && window.jbeamAPI?.onWindowMaximizedChange) {
      return window.jbeamAPI.onWindowMaximizedChange(setIsMaximized);
    }
  }, []);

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

  // Handle keyboard shortcuts (Escape or Ctrl+W to dock back into main window)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' || (e.ctrlKey && e.key.toLowerCase() === 'w')) {
        e.preventDefault();
        handleDockToMainWindow();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDockToMainWindow]);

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

  // Viewport Source Switcher
  const handleChangeViewportSource = useCallback(
    (src) => {
      setViewportSource(src);
      sendMessage({ type: 'SET_VIEWPORT_SOURCE', viewportSource: src });
    },
    [sendMessage]
  );

  // Submesh Highlighting
  const handleHighlightSubmesh = useCallback(
    (submeshName) => {
      setHighlightedSubmesh(submeshName);
      sendMessage({ type: 'HIGHLIGHT_SUBMESH', submeshName });
    },
    [sendMessage]
  );

  // 3D Visual Authoring Tools (add, delete, extrude, connect, subdivide)
  const handleAddNode = useCallback(
    (beamngPos) => {
      sendMessage({ type: 'ADD_NODE', pos: beamngPos });
    },
    [sendMessage]
  );

  const handleAddBeam = useCallback(
    (id1, id2, presetProps, isCrossPart, options) => {
      sendMessage({ type: 'ADD_BEAM', id1, id2, presetProps, isCrossPart, options });
    },
    [sendMessage]
  );

  const handleAddTriangle = useCallback(
    (n1, n2, n3) => {
      sendMessage({ type: 'ADD_TRIANGLE', n1, n2, n3 });
    },
    [sendMessage]
  );

  const handleAddQuad = useCallback(
    (n1, n2, n3, n4) => {
      sendMessage({ type: 'ADD_QUAD', n1, n2, n3, n4 });
    },
    [sendMessage]
  );

  const handleDeleteSelected = useCallback(
    (type, target) => {
      sendMessage({ type: 'DELETE_SELECTED', deleteType: type, target });
    },
    [sendMessage]
  );

  const handleExtrudeNodes = useCallback(
    (nodeIds, offset) => {
      sendMessage({ type: 'EXTRUDE_NODES', nodeIds, offset });
    },
    [sendMessage]
  );

  const handleQuickConnect = useCallback(
    (nodeIds) => {
      sendMessage({ type: 'QUICK_CONNECT', nodeIds });
    },
    [sendMessage]
  );

  const handleSubdivideBeam = useCallback(
    (beamInfo) => {
      sendMessage({ type: 'SUBDIVIDE_BEAM', beamInfo });
    },
    [sendMessage]
  );

  const handleChangeBeamType = useCallback(
    (beamKey, newType) => {
      sendMessage({ type: 'CHANGE_BEAM_TYPE', beamKey, newType });
    },
    [sendMessage]
  );

  const handleRenameNode = useCallback(
    (oldId, newId) => {
      sendMessage({ type: 'RENAME_NODE', oldId, newId });
    },
    [sendMessage]
  );

  const handleBatchRenameNode = useCallback(
    (nodeId, newName) => {
      sendMessage({ type: 'BATCH_RENAME_NODE', nodeId, newName });
    },
    [sendMessage]
  );

  const handleSelectSlotPart = useCallback(
    (slotName, partName) => {
      sendMessage({ type: 'SELECT_SLOT_PART', slotName, partName });
    },
    [sendMessage]
  );

  const handleSelectConfig = useCallback(
    (configName) => {
      setActiveConfigName(configName);
      sendMessage({ type: 'SET_CONFIGURATION', configName });
    },
    [sendMessage]
  );

  const handleSelectRootPart = useCallback(
    (rootPartName) => {
      setActiveRootPart(rootPartName);
      sendMessage({ type: 'SET_ROOT_PART', rootPartName });
    },
    [sendMessage]
  );

  const handleUndo = useCallback(() => {
    sendMessage({ type: 'UNDO' });
  }, [sendMessage]);

  const handleRedo = useCallback(() => {
    sendMessage({ type: 'REDO' });
  }, [sendMessage]);

  // DAE Loader & Mesh Panel Actions
  const handleOpenDaeDialog = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.dae';
    input.onchange = (e) => {
      const file = e.target.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const text = event.target.result;
          setVisualMeshDaeText(text);
          setVisualMeshName(file.name);
          setSelectedDaePath(file.name);
          sendMessage({ type: 'LOAD_DAE', daeText: text, fileName: file.name });
        };
        reader.readAsText(file);
      }
    };
    input.click();
  }, [sendMessage]);

  const handleUnloadDae = useCallback(() => {
    setVisualMeshDaeText(null);
    setVisualMeshName(null);
    setVisualMeshSubnames([]);
    setVisualMeshSubmeshDetails({});
    setSpawnedMeshNames(new Set());
    setSelectedDaePath('__none__');
    sendMessage({ type: 'UNLOAD_DAE' });
  }, [sendMessage]);

  const handleLoadDaeContent = useCallback(
    (content, name, fullPath) => {
      setVisualMeshDaeText(content);
      setVisualMeshName(name);
      setSelectedDaePath(fullPath || name);
      sendMessage({ type: 'LOAD_DAE_CONTENT', content, name, fullPath });
    },
    [sendMessage]
  );

  const handleUpdateSubmeshNames = useCallback((names) => {
    setVisualMeshSubnames(names);
    setSpawnedMeshNames((prev) => {
      // If no submeshes currently spawned or if count changed, default to spawning all
      if (!prev || prev.size === 0 || (names && names.length > 0 && prev.size !== names.length)) {
        return new Set(names);
      }
      return prev;
    });
  }, []);

  const handleSelectDiscoveredDae = useCallback(
    async (daePath) => {
      if (!daePath || daePath === '__none__') {
        setSelectedDaePath('__none__');
        handleUnloadDae();
        return;
      }
      setSelectedDaePath(daePath);
      sendMessage({ type: 'SELECT_DISCOVERED_DAE', daePath });

      try {
        const fileName = daePath.split(/[\\/]/).pop();
        const matched = (discoveredDaeFiles || []).find(
          (d) => d.path === daePath || d.name === daePath || d.name === fileName
        );
        if (matched?.content) {
          handleLoadDaeContent(matched.content, fileName, daePath);
          return;
        }
        const targetPath = matched?.path || daePath;
        if (window.jbeamAPI?.readFile) {
          const res = await window.jbeamAPI.readFile(targetPath);
          if (res && res.success && res.content) {
            handleLoadDaeContent(res.content, fileName, targetPath);
          }
        }
      } catch (err) {
        console.error('Failed to load selected DAE in detached window:', err);
      }
    },
    [discoveredDaeFiles, handleLoadDaeContent, handleUnloadDae, sendMessage]
  );

  const handleUploadDaeFile = useCallback(
    (fileObj) => {
      sendMessage({ type: 'UPLOAD_DAE_FILE', fileObj });
    },
    [sendMessage]
  );

  const handleToggleSpawnMesh = useCallback(
    (meshName) => {
      setSpawnedMeshNames((prev) => {
        const next = new Set(prev);
        if (next.has(meshName)) next.delete(meshName);
        else next.add(meshName);
        sendMessage({ type: 'TOGGLE_SPAWN_MESH', meshName, spawnedMeshNames: Array.from(next) });
        return next;
      });
    },
    [sendMessage]
  );

  const handleSpawnAllMeshes = useCallback(() => {
    const all = new Set(visualMeshSubnames);
    setSpawnedMeshNames(all);
    sendMessage({ type: 'SPAWN_ALL_MESHES', spawnedMeshNames: Array.from(all) });
  }, [visualMeshSubnames, sendMessage]);

  const handleDespawnAllMeshes = useCallback(() => {
    setSpawnedMeshNames(new Set());
    sendMessage({ type: 'DESPAWN_ALL_MESHES', spawnedMeshNames: [] });
  }, [sendMessage]);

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

  const handleCreateJBeamForMesh = useCallback(
    async ({ fileName, content, targetMesh, targetMeshes }) => {
      sendMessage({ type: 'CREATE_JBEAM_FOR_MESH', fileName, content, targetMesh, targetMeshes });
      const meshesToAdd =
        targetMeshes && targetMeshes.length > 0 ? targetMeshes : targetMesh ? [targetMesh] : [];
      if (meshesToAdd.length > 0) {
        setSpawnedMeshNames((prev) => new Set([...prev, ...meshesToAdd]));
      }
    },
    [sendMessage]
  );

  return {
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
    liveCoords,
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
    visualMeshSubnames,
    visualMeshSubmeshDetails,
    highlightedSubmesh,
    isolateMatchingMesh,
    viewportSource,
    setViewportSource,
    isMaximized,
    partVisibility,
    assemblyTree,
    configurations,
    activeConfigName,
    rootParts,
    activeRootPart,
    sendMessage,
    handleSelectNode,
    handleSelectBeam,
    handleSelectSurface,
    handleSelectWheel,
    handleSelectTorsionBar,
    handleSelectSlideNode,
    handleSelectMechanism,
    handleUpdateAppSettings,
    handleBatchUpdateNodes,
    handleCommitNodeMove,
    handleLiveNodeMove,
    handleTogglePartVisibility,
    handleToggleAllVisibility,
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
    handleRenameNode,
    handleBatchRenameNode,
    handleSelectSlotPart,
    handleSelectConfig,
    handleSelectRootPart,
    handleUndo,
    handleRedo,
    handleOpenDaeDialog,
    handleUnloadDae,
    handleLoadDaeContent,
    handleUpdateSubmeshNames,
    handleSelectDiscoveredDae,
    handleUploadDaeFile,
    handleToggleSpawnMesh,
    handleSpawnAllMeshes,
    handleDespawnAllMeshes,
    handleSetMeshOpacity,
    handleSetMeshWireframe,
    handleCreateJBeamForMesh,
    setVisualMeshSubmeshDetails
  };
}
