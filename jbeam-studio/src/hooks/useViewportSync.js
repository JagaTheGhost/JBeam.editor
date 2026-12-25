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
  syncState,
  actionHandlers
}) {
  const viewportBridgeRef = useRef(null);
  const winTimerRef = useRef(null);
  const syncStateRef = useRef({});
  const actionHandlersRef = useRef({});

  syncStateRef.current = syncState;
  actionHandlersRef.current = actionHandlers;

  // Setup BroadcastChannel + window.postMessage bridge in Main Window (Mount Once)
  useEffect(() => {
    const sendSyncAll = () => {
      viewportBridgeRef.current?.send({
        type: 'SYNC_ALL',
        ...syncStateRef.current
      });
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
        case 'SET_GRID_SNAP':
          h.setGridSnap?.(data.gridSnap);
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
        case 'BATCH_RENAME_NODE':
          h.handleBatchRenameNode?.(data.nodeId, data.newName);
          break;
        case 'HIGHLIGHT_SUBMESH':
          h.handleHighlightSubmesh?.(data.submeshName);
          break;
        case 'UNDO':
          h.handleUndo?.();
          break;
        case 'REDO':
          h.handleRedo?.();
          break;
        case 'SAVE_ACTIVE_FILE':
          h.handleSaveActiveFile?.();
          break;
        case 'SYNC_CAMERA_STATE':
          if (data.cameraState) h.setCameraState?.(data.cameraState);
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
        case 'SET_MESH_OPACITY':
          h.setMeshOpacity?.(data.opacity);
          break;
        case 'SET_MESH_WIREFRAME':
          h.setMeshWireframe?.(data.wireframe);
          break;
        case 'MECH_NODE_CLICKED':
          h.handleMechNodeClicked?.(data.nodeId);
          break;
        case 'MECH_CLEAR_SELECTION':
          h.handleMechClearSelection?.();
          break;
        case 'SYS_SELECT_ITEM':
          h.handleSysSelectItem?.(data.item);
          break;
        case 'SYS_SET_TOOL_MODE':
          h.setSysToolMode?.(data.toolMode);
          break;
        case 'SYS_SET_GIZMO_MODE':
          h.setSysGizmoMode?.(data.gizmoMode);
          break;
        case 'SYS_TOGGLE_LAYER_VIS':
          h.handleSysToggleLayerVis?.(data.key);
          break;
        case 'SYS_SET_MESH_RENDER_MODE':
          h.setSysMeshRenderMode?.(data.mode);
          break;
        case 'SYS_TOGGLE_LIGHT_SWITCH':
          h.handleSysToggleLightSwitch?.(data.key);
          break;
        case 'SYS_TOGGLE_OPENABLE':
          h.handleSysToggleOpenable?.(data.item);
          break;
        case 'SYS_TOGGLE_SOLO_PART':
          h.handleSysToggleSoloPart?.();
          break;
        case 'SYS_UPDATE_ITEM_TRANSFORM':
          h.handleSysUpdateItemTransform?.(data.item, data.transform);
          break;
        case 'SYS_PLACE_NEW_ITEM':
          h.handleSysPlaceNewItem?.(data.item);
          break;
        case 'SYS_CREATE_FROM_FORM':
          h.handleSysCreateFromForm?.(data.payload);
          break;
        case 'SYS_CLEAR_PENDING_PLACEMENT':
          h.handleSysClearPendingPlacement?.();
          break;
        case 'SYS_DELETE_ITEM':
          h.handleSysDeleteItem?.(data.item);
          break;
        case 'SYS_SELECT_CONFIG_FILE':
          h.handleSysSelectConfigFile?.(data.cfgFile);
          break;
        case 'PL_CHANGE_TRANSFORM':
          h.handlePartsLibraryTransform?.(data.transform);
          break;
        case 'REATTACH_REQUESTED':
          h.setIsViewportDetached?.(false);
          h.setDetachedWindow?.(null);
          break;
        default:
          break;
      }
    };

    const bridge = createViewportSyncBridge({
      onMessage: handleChannelMessage
    });
    viewportBridgeRef.current = bridge;

    return () => {
      if (winTimerRef.current) {
        clearInterval(winTimerRef.current);
        winTimerRef.current = null;
      }
      bridge.close();
      viewportBridgeRef.current = null;
    };
  }, []); // Run ONCE on mount! Stable lifecycle.

  // Live broadcast structural/scene updates to detached window (selection clicks use lightweight SYNC_SELECTION below)
  useEffect(() => {
    if (!isViewportDetached || !viewportBridgeRef.current) return;
    viewportBridgeRef.current.send({
      type: 'SYNC_ALL',
      ...syncState
    });
  }, [
    isViewportDetached,
    syncState.activeWorkspace,
    syncState.viewportSource,
    syncState.parts,
    syncState.compositeVehicleParts,
    syncState.activeTabTitle,
    syncState.workspacePath,
    syncState.beamngFolder,
    syncState.activeConfigPaints,
    syncState.symmetryEnabled,
    syncState.activeTool,
    syncState.gridSnap,
    syncState.partVisibility,
    syncState.visualMeshName,
    syncState.visualMeshDaeText,
    syncState.isolateMatchingMesh,
    syncState.highlightedSubmesh,
    syncState.discoveredDaeFiles,
    syncState.selectedDaePath,
    syncState.spawnedMeshNames,
    syncState.meshOpacity,
    syncState.meshWireframe,
    syncState.appSettings,
    syncState.mechanicalState,
    syncState.systemsState,
    syncState.partsLibraryState
  ]);

  // Live broadcast cursor / selection changes to detached window
  useEffect(() => {
    if (!isViewportDetached || !viewportBridgeRef.current) return;
    viewportBridgeRef.current.send({
      type: 'SYNC_SELECTION',
      selectedNodeId: syncState.selectedNodeId,
      selectedBeamInfo: syncState.selectedBeamInfo,
      selectedSurfaceInfo: syncState.selectedSurfaceInfo,
      selectedWheelInfo: syncState.selectedWheelInfo,
      selectedTorsionBarInfo: syncState.selectedTorsionBarInfo,
      selectedSlideNodeInfo: syncState.selectedSlideNodeInfo,
      selectedMechanismInfo: syncState.selectedMechanismInfo
    });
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
    if (winTimerRef.current) {
      clearInterval(winTimerRef.current);
      winTimerRef.current = null;
    }
    viewportBridgeRef.current?.send({ type: 'REATTACH' });
    if (detachedWindow && !detachedWindow.closed) {
      try {
        detachedWindow.close();
      } catch (e) {}
    }
    setDetachedWindow(null);
    setIsViewportDetached(false);
  }, [detachedWindow, setDetachedWindow, setIsViewportDetached]);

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

        if (winTimerRef.current) clearInterval(winTimerRef.current);
        // Check window.closed to detect when detached window is closed by browser or OS
        winTimerRef.current = setInterval(() => {
          try {
            if (newWin.closed) {
              clearInterval(winTimerRef.current);
              winTimerRef.current = null;
              handleReattachViewport();
            }
          } catch (e) {
            clearInterval(winTimerRef.current);
            winTimerRef.current = null;
            handleReattachViewport();
          }
        }, 350);
      } else {
        alert(
          'Could not open secondary window. Please check if popups are blocked by your browser.'
        );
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
