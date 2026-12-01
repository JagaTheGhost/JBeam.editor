import { useRef, useEffect, useCallback } from 'react';
import { createViewportSyncBridge } from '../infrastructure/viewportSync.js';

/**
 * Manages Main <-> Detached 3D Viewport synchronization over BroadcastChannel / postMessage
 * and window detach/reattach lifecycle.
 */
export function useViewportSync({
  isViewportDetached,
  setIsViewportDetached,
  detachedWindow,
  setDetachedWindow,
  setLeftSidebarOpen,
  setLeftTab,
  setRightSidebarOpen,
  setRightTab,
  syncState,
  actionHandlers
}) {
  const viewportChannelRef = useRef(null);
  const syncStateRef = useRef({});
  const actionHandlersRef = useRef({});

  syncStateRef.current = syncState;
  actionHandlersRef.current = actionHandlers;

  // Setup BroadcastChannel in Main Window for Multi-Window Real-Time Live Sync (Mount Once)
  useEffect(() => {
    let bc = null;
    try {
      bc = new BroadcastChannel('jbeam-studio-viewport-sync');
      viewportChannelRef.current = bc;
    } catch (e) {
      console.warn('[App] BroadcastChannel error:', e);
    }

    const sendSyncAll = () => {
      try {
        bc?.postMessage({
          type: 'SYNC_ALL',
          ...syncStateRef.current
        });
      } catch (e) {}
    };

    const handleChannelMessage = (data) => {
      if (!data || typeof data !== 'object') return;
      const h = actionHandlersRef.current;
      switch (data.type) {
        case 'REQUEST_SYNC':
          h.setIsViewportDetached?.(true);
          sendSyncAll();
          break;
        case 'TOGGLE_ISOLATE_MESH':
          h.setIsolateMatchingMesh?.(data.isolateMatchingMesh);
          break;
        case 'SET_VIEWPORT_SOURCE':
          h.setViewportSource?.(data.viewportSource);
          break;
        case 'SET_ACTIVE_TOOL':
          h.setActiveTool?.(data.tool);
          break;
        case 'TOGGLE_SYMMETRY':
          h.setSymmetryEnabled?.(data.symmetryEnabled);
          break;
        case 'ADD_NODE':
          h.handleAddNode?.(data.pos);
          break;
        case 'ADD_BEAM':
          h.handleAddBeam?.(data.id1, data.id2, data.presetProps, data.isCrossPart, data.options);
          break;
        case 'ADD_TRIANGLE':
          h.handleAddTriangle?.(data.n1, data.n2, data.n3);
          break;
        case 'ADD_QUAD':
          h.handleAddQuad?.(data.n1, data.n2, data.n3, data.n4);
          break;
        case 'DELETE_SELECTED':
          h.handleDeleteSelected?.(data.deleteType, data.target);
          break;
        case 'EXTRUDE_NODES':
          h.handleExtrudeNodes?.(data.nodeIds, data.offset);
          break;
        case 'QUICK_CONNECT':
          h.handleQuickConnect?.(data.nodeIds);
          break;
        case 'SUBDIVIDE_BEAM':
          h.handleSubdivideBeam?.(data.beamInfo);
          break;
        case 'CHANGE_BEAM_TYPE':
          h.handleChangeBeamType?.(data.beamKey, data.newType);
          break;
        case 'RENAME_NODE':
          h.handleRenameNode?.(data.oldId, data.newId);
          break;
        case 'BATCH_RENAME_NODE':
          h.handleBatchRenameNode?.(data.nodeId, data.newName);
          break;
        case 'HIGHLIGHT_SUBMESH':
          h.handleHighlightSubmesh?.(data.submeshName);
          break;
        case 'SELECT_SLOT_PART':
          h.handleSelectPartForSlot?.(data.slotName, data.partName);
          break;
        case 'SET_CONFIGURATION':
          h.handleSelectConfiguration?.(data.configName);
          break;
        case 'SET_ROOT_PART':
          h.handleSelectRootPart?.(data.rootPartName);
          break;
        case 'UNDO':
          h.handleUndo?.();
          break;
        case 'REDO':
          h.handleRedo?.();
          break;
        case 'SELECT_NODE':
          h.handleSelectNode?.(data.nodeId);
          break;
        case 'SELECT_BEAM':
          h.handleSelectBeam?.(data.beamInfo);
          break;
        case 'SELECT_SURFACE':
          h.handleSelectSurface?.(data.surfaceInfo);
          break;
        case 'SELECT_WHEEL':
          h.handleSelectWheel?.(data.wheelInfo);
          break;
        case 'SELECT_TORSION_BAR':
          h.handleSelectTorsionBar?.(data.tbInfo);
          break;
        case 'SELECT_SLIDENODE':
          h.handleSelectSlideNode?.(data.snInfo);
          break;
        case 'SELECT_MECHANISM':
          h.handleSelectMechanism?.(data.mechInfo);
          break;
        case 'BATCH_UPDATE_NODES':
          h.handleBatchUpdateNodes?.(data.nodeIds, data.updates);
          break;
        case 'UPDATE_APP_SETTINGS':
          if (data.settings) h.handleUpdateAppSettings?.(data.settings);
          break;
        case 'COMMIT_NODE_MOVE':
          h.handleCommitNodeMove?.(data.nodeId, data.newPosition, data.symmetry);
          break;
        case 'LIVE_NODE_MOVE':
          h.handleLiveNodeMove?.(data.nodeId, data.newPosition);
          break;
        case 'TOGGLE_PART_VISIBILITY':
          h.handleTogglePartVisibility?.(data.partName);
          break;
        case 'TOGGLE_ALL_VISIBILITY':
          h.handleToggleAllVisibility?.(data.visible);
          break;
        case 'LOAD_DAE':
          if (data.daeText) {
            h.setVisualMeshDaeText?.(data.daeText);
            h.setVisualMeshName?.(data.fileName);
          }
          break;
        case 'UNLOAD_DAE':
          h.handleUnloadDae?.();
          break;
        case 'SELECT_DISCOVERED_DAE':
          h.handleSelectDiscoveredDae?.(data.daePath);
          break;
        case 'LOAD_DAE_CONTENT':
          h.handleLoadDaeContent?.(data.content, data.name, data.fullPath);
          break;
        case 'UPLOAD_DAE_FILE':
          h.handleUploadDaeFile?.(data.fileObj);
          break;
        case 'TOGGLE_SPAWN_MESH':
          h.handleToggleSpawnMesh?.(data.meshName);
          break;
        case 'SPAWN_ALL_MESHES':
          h.handleSpawnAllMeshes?.();
          break;
        case 'DESPAWN_ALL_MESHES':
          h.handleDespawnAllMeshes?.();
          break;
        case 'SET_MESH_OPACITY':
          h.setMeshOpacity?.(data.opacity);
          break;
        case 'SET_MESH_WIREFRAME':
          h.setMeshWireframe?.(data.wireframe);
          break;
        case 'CREATE_JBEAM_FOR_MESH':
          h.handleCreateWorkspaceFile?.(data.fileName, data.content);
          break;
        case 'REATTACH_REQUESTED':
          h.setIsViewportDetached?.(false);
          h.setDetachedWindow?.(null);
          h.setLeftSidebarOpen?.(true);
          break;
        default:
          break;
      }
    };

    if (bc) {
      bc.onmessage = (e) => handleChannelMessage(e.data);
    }

    const handleWindowMsg = (e) => {
      if (e.data && e.data.channel === 'jbeam-studio-viewport-sync') {
        handleChannelMessage(e.data);
      }
    };
    window.addEventListener('message', handleWindowMsg);

    return () => {
      window.removeEventListener('message', handleWindowMsg);
      try {
        bc?.close();
      } catch (e) {}
    };
  }, []); // Run ONCE on mount! Stable lifecycle.

  // Live broadcast updates to detached window
  useEffect(() => {
    if (!isViewportDetached || !viewportChannelRef.current) return;
    try {
      viewportChannelRef.current.postMessage({
        type: 'SYNC_ALL',
        ...syncState
      });
    } catch (e) {}
  }, [
    isViewportDetached,
    syncState.viewportSource,
    syncState.parts,
    syncState.compositeVehicleParts,
    syncState.activeTabTitle,
    syncState.workspacePath,
    syncState.selectedNodeId,
    syncState.selectedBeamInfo,
    syncState.selectedSurfaceInfo,
    syncState.symmetryEnabled,
    syncState.activeTool,
    syncState.partVisibility,
    syncState.assemblyTree,
    syncState.configurations,
    syncState.activeConfigName,
    syncState.rootParts,
    syncState.activeRootPart,
    syncState.visualMeshName,
    syncState.visualMeshSubnames,
    syncState.visualMeshSubmeshDetails,
    syncState.visualMeshDaeText,
    syncState.isolateMatchingMesh,
    syncState.highlightedSubmesh,
    syncState.discoveredDaeFiles,
    syncState.selectedDaePath,
    syncState.spawnedMeshNames,
    syncState.meshOpacity,
    syncState.meshWireframe,
    syncState.appSettings
  ]);

  // Live broadcast cursor / selection changes to detached window
  useEffect(() => {
    if (!isViewportDetached || !viewportChannelRef.current) return;
    try {
      viewportChannelRef.current.postMessage({
        type: 'SYNC_SELECTION',
        selectedNodeId: syncState.selectedNodeId,
        selectedBeamInfo: syncState.selectedBeamInfo,
        selectedSurfaceInfo: syncState.selectedSurfaceInfo,
        selectedWheelInfo: syncState.selectedWheelInfo,
        selectedTorsionBarInfo: syncState.selectedTorsionBarInfo,
        selectedSlideNodeInfo: syncState.selectedSlideNodeInfo,
        selectedMechanismInfo: syncState.selectedMechanismInfo
      });
    } catch (e) {}
  }, [
    isViewportDetached,
    syncState.selectedNodeId,
    syncState.selectedBeamInfo,
    syncState.selectedSurfaceInfo,
    syncState.selectedWheelInfo,
    syncState.selectedTorsionBarInfo,
    syncState.selectedSlideNodeInfo,
    syncState.selectedMechanismInfo
  ]);

  // Viewport Detach / Reattach Handlers
  const handleReattachViewport = useCallback(() => {
    try {
      viewportChannelRef.current?.postMessage({ type: 'REATTACH' });
    } catch (e) {}
    if (detachedWindow && !detachedWindow.closed) {
      try {
        detachedWindow.close();
      } catch (e) {}
    }
    setDetachedWindow(null);
    setIsViewportDetached(false);
    setLeftSidebarOpen(true);
    setRightSidebarOpen(true);
    setRightTab('inspector');
  }, [detachedWindow]);

  const handleToggleDetachViewport = useCallback(() => {
    if (isViewportDetached) {
      handleReattachViewport();
      return;
    }

    try {
      const detachedUrl = `${window.location.origin}${window.location.pathname}?view=viewport-detached`;
      const newWin = window.open(
        detachedUrl,
        'JBeamStudio_3D_Viewport',
        'width=1280,height=850,left=120,top=60,resizable=yes,scrollbars=no'
      );
      if (newWin) {
        setDetachedWindow(newWin);
        setIsViewportDetached(true);
        // Code is the main center area; left sidebar has files explorer
        setLeftSidebarOpen(true);
        setLeftTab('files');
        setRightSidebarOpen(false);

        // Check window.closed to detect when detached window is closed by browser or OS
        const winTimer = setInterval(() => {
          try {
            if (newWin.closed) {
              clearInterval(winTimer);
              handleReattachViewport();
            }
          } catch (e) {
            clearInterval(winTimer);
            handleReattachViewport();
          }
        }, 350);
      } else {
        alert('Could not open secondary window. Please check if popups are blocked by your browser.');
      }
    } catch (err) {
      console.error('[App] Failed to open detached viewport window:', err);
      alert('Failed to open detached window: ' + err.message);
    }
  }, [isViewportDetached, handleReattachViewport]);

  return {
    handleReattachViewport,
    handleToggleDetachViewport
  };
}
