import { useCallback, useEffect } from 'react';
import * as THREE from 'three';
import { extractNodeCoords } from '../visualizers.js';
import { detectAllMirrorPlanes } from '../../jbeam/symmetryUtils.js';
import { BEAM_PRESETS } from '../../../domain/jbeam/constants.js';
import { GRID_SNAP_STEPS } from '../viewportConstants.js';

/**
 * Manages viewport tool switching, transform gizmo attachment, grid snap cycling,
 * quick-connect, extrude, beam subdivision, symmetry plane detection, and delete actions.
 */
export function useViewportTools({
  jbeamParts,
  selectedNodeId,
  selectedNodeIdRef,
  multiSelectedNodes,
  multiSelectedNodesRef,
  selectedBeamInfo,
  selectedBeamInfoRef,
  selectedBeamKey,
  selectedBeamKeyRef,
  selectedSurfaceInfo,
  selectedSurfaceInfoRef,
  internalTool,
  setInternalTool,
  activeToolRef,
  onToolChange,
  internalGridSnap,
  setInternalGridSnap,
  gridSnapRef,
  onGridSnapChange,
  setSnapToMeshVertex,
  snapToMeshVertexRef,
  setPendingBeamStart,
  pendingBeamStartRef,
  setPendingTriNodes,
  pendingTriNodesRef,
  setPendingQuadNodes,
  pendingQuadNodesRef,
  ghostMeshRef,
  mirrorGhostMeshRef,
  snapRingRef,
  rubberBandLineRef,
  triPreviewMeshRef,
  normalArrowRef,
  transformControlsRef,
  nodesGroupRef,
  multiSelectPivotRef,
  isReadOnlyModeRef,
  updateTransformGizmoAttachmentRef,
  beamPresetRef,
  onQuickConnectRef,
  onExtrudeNodesRef,
  onSubdivideBeamRef,
  onDeleteSelectedRef,
  onDeleteSelected,
  onDetectMirrorPlanes,
  setMirrorPlaneFeedback
}) {
  const matchesNode = useCallback((c, id) => {
    if (!c || !id) return false;
    const cid = c.userData?.id;
    const cName = c.name;
    return (
      cid === id ||
      cName === `node_${id}` ||
      (cid && String(id).endsWith(`_${cid}`)) ||
      (cid && String(cid).endsWith(`_${id}`)) ||
      (c.userData?.partName &&
        (cid === `${c.userData.partName}_${id}` || id === `${c.userData.partName}_${cid}`))
    );
  }, []);

  const updateTransformGizmoAttachment = useCallback(
    (customMulti = null, customSingleId = null) => {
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

      const multi = customMulti !== null ? customMulti : multiSelectedNodesRef.current || [];
      if (multi.length > 1) {
        const center = new THREE.Vector3();
        let count = 0;
        for (const nid of multi) {
          const m = nodesGroupRef.current.children.find((c) => matchesNode(c, nid));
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
      } else {
        const activeNodeId =
          typeof customSingleId === 'string' && customSingleId
            ? customSingleId
            : typeof selectedNodeId === 'string' && selectedNodeId
              ? selectedNodeId
              : multi.length === 1
                ? multi[0]
                : null;
        if (activeNodeId) {
          const targetMesh = nodesGroupRef.current.children.find((c) =>
            matchesNode(c, activeNodeId)
          );
          if (targetMesh) {
            transformControlsRef.current.attach(targetMesh);
          } else {
            transformControlsRef.current.detach();
          }
        } else {
          transformControlsRef.current.detach();
        }
      }
    },
    [
      selectedNodeId,
      multiSelectedNodes,
      matchesNode,
      transformControlsRef,
      nodesGroupRef,
      isReadOnlyModeRef,
      activeToolRef,
      multiSelectedNodesRef,
      multiSelectPivotRef
    ]
  );

  useEffect(() => {
    updateTransformGizmoAttachmentRef.current = updateTransformGizmoAttachment;
    updateTransformGizmoAttachment();
  }, [
    updateTransformGizmoAttachment,
    updateTransformGizmoAttachmentRef,
    selectedNodeId,
    multiSelectedNodes,
    internalTool
  ]);

  const handleSetTool = useCallback(
    (newTool) => {
      setInternalTool(newTool);
      activeToolRef.current = newTool;
      if (onToolChange) onToolChange(newTool);

      setPendingBeamStart(null);
      pendingBeamStartRef.current = null;
      setPendingTriNodes([]);
      pendingTriNodesRef.current = [];

      if (ghostMeshRef.current) ghostMeshRef.current.visible = false;
      if (mirrorGhostMeshRef.current) mirrorGhostMeshRef.current.visible = false;
      if (snapRingRef.current) snapRingRef.current.visible = false;
      if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
      if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
      if (normalArrowRef.current) normalArrowRef.current.visible = false;

      if (transformControlsRef.current) {
        if ((newTool === 'select' || newTool === 'boxSelect') && nodesGroupRef.current) {
          updateTransformGizmoAttachment();
        } else {
          transformControlsRef.current.detach();
        }
      }
    },
    [
      setInternalTool,
      activeToolRef,
      onToolChange,
      setPendingBeamStart,
      pendingBeamStartRef,
      setPendingTriNodes,
      pendingTriNodesRef,
      ghostMeshRef,
      mirrorGhostMeshRef,
      snapRingRef,
      rubberBandLineRef,
      triPreviewMeshRef,
      normalArrowRef,
      transformControlsRef,
      nodesGroupRef,
      updateTransformGizmoAttachment
    ]
  );

  const cycleGridSnap = useCallback(() => {
    const curIdx = GRID_SNAP_STEPS.indexOf(internalGridSnap);
    const nextIdx = (curIdx + 1) % GRID_SNAP_STEPS.length;
    const nextSnap = GRID_SNAP_STEPS[nextIdx];
    setInternalGridSnap(nextSnap);
    gridSnapRef.current = nextSnap;
    if (onGridSnapChange) onGridSnapChange(nextSnap);

    if (nextSnap > 0) {
      setSnapToMeshVertex(false);
      snapToMeshVertexRef.current = false;
    }
  }, [
    internalGridSnap,
    setInternalGridSnap,
    gridSnapRef,
    onGridSnapChange,
    setSnapToMeshVertex,
    snapToMeshVertexRef
  ]);

  const handleCancelTool = useCallback(() => {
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
  }, [
    pendingBeamStartRef,
    setPendingBeamStart,
    pendingTriNodesRef,
    setPendingTriNodes,
    pendingQuadNodesRef,
    setPendingQuadNodes,
    rubberBandLineRef,
    triPreviewMeshRef,
    normalArrowRef,
    handleSetTool
  ]);

  const handleQuickConnect = useCallback(() => {
    const nodes =
      multiSelectedNodesRef.current.length >= 2
        ? multiSelectedNodesRef.current
        : selectedNodeId
          ? [selectedNodeId]
          : [];
    if (nodes.length >= 2 && onQuickConnectRef.current) {
      onQuickConnectRef.current(nodes);
    }
  }, [multiSelectedNodesRef, selectedNodeId, onQuickConnectRef]);

  const handleExtrude = useCallback(
    (delta = [0, -0.3, 0]) => {
      const nodes =
        multiSelectedNodesRef.current.length > 0
          ? multiSelectedNodesRef.current
          : selectedNodeId
            ? [selectedNodeId]
            : [];
      if (nodes.length > 0 && onExtrudeNodesRef.current) {
        onExtrudeNodesRef.current({
          nodeIds: nodes,
          delta,
          properties: BEAM_PRESETS[beamPresetRef.current]?.properties || {}
        });
      }
    },
    [multiSelectedNodesRef, selectedNodeId, onExtrudeNodesRef, beamPresetRef]
  );

  const handleSubdivideSelectedBeam = useCallback(() => {
    if (selectedBeamInfo && onSubdivideBeamRef.current) {
      onSubdivideBeamRef.current(selectedBeamInfo);
    }
  }, [selectedBeamInfo, onSubdivideBeamRef]);

  const handleDetectPlanes = useCallback(() => {
    if (!jbeamParts) return;
    const nodesList = [];
    const partKeys = Object.keys(jbeamParts).filter((k) => k !== '__meta');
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
      setMirrorPlaneFeedback(
        `Top Symmetry: ${top.label} (${top.symmetryPercentage}% across ${top.totalNodes} nodes)`
      );
      setTimeout(() => setMirrorPlaneFeedback(null), 5000);
      if (onDetectMirrorPlanes) onDetectMirrorPlanes(planes);
    }
  }, [jbeamParts, setMirrorPlaneFeedback, onDetectMirrorPlanes]);

  const handleDeleteClick = useCallback(() => {
    const fn = onDeleteSelectedRef.current || onDeleteSelected;
    if (!fn) return;
    const curMulti = multiSelectedNodesRef.current;
    const curNid = selectedNodeIdRef.current || selectedNodeId;
    const curBeam =
      selectedBeamInfoRef.current ||
      selectedBeamInfo ||
      selectedBeamKeyRef.current ||
      selectedBeamKey;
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
  }, [
    onDeleteSelectedRef,
    onDeleteSelected,
    multiSelectedNodesRef,
    selectedNodeIdRef,
    selectedNodeId,
    selectedBeamInfoRef,
    selectedBeamInfo,
    selectedBeamKeyRef,
    selectedBeamKey,
    selectedSurfaceInfoRef,
    selectedSurfaceInfo
  ]);

  return {
    matchesNode,
    updateTransformGizmoAttachment,
    handleSetTool,
    cycleGridSnap,
    handleCancelTool,
    handleQuickConnect,
    handleExtrude,
    handleSubdivideSelectedBeam,
    handleDetectPlanes,
    handleDeleteClick
  };
}
