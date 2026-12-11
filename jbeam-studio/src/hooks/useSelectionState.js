import { useState, useRef, useEffect, useCallback } from 'react';

/**
 * Manages active 3D/tree element selection state, Monaco reveal-on-select,
 * and tab-switch selection clearing.
 */
export function useSelectionState({
  activeTabId,
  validationResult,
  validationResultRef,
  editorRef,
  setRightTab,
  setRightSidebarOpen,
  layoutMode,
  isViewportDetached,
  activeViewportPartsRef
}) {
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedBeamInfo, setSelectedBeamInfo] = useState(null);
  const [selectedSurfaceInfo, setSelectedSurfaceInfo] = useState(null);
  const [selectedWheelInfo, setSelectedWheelInfo] = useState(null);
  const [selectedTorsionBarInfo, setSelectedTorsionBarInfo] = useState(null);
  const [selectedSlideNodeInfo, setSelectedSlideNodeInfo] = useState(null);
  const [selectedMechanismInfo, setSelectedMechanismInfo] = useState(null);
  const [multiSelectedNodes, setMultiSelectedNodes] = useState([]);
  const [liveCoords, setLiveCoords] = useState(null);

  const isSelectingFromViewportRef = useRef(false);

  const revealLine = useCallback(
    (line) => {
      if (line && editorRef.current) {
        editorRef.current.revealLineInCenter(line);
        editorRef.current.setPosition({ lineNumber: line, column: 1 });
      }
    },
    [editorRef]
  );

  const finishViewportSelection = useCallback(() => {
    setTimeout(() => {
      isSelectingFromViewportRef.current = false;
    }, 200);
  }, []);

  // Clear selection state when switching active document tabs to avoid ghost element inspection
  useEffect(() => {
    setSelectedNodeId(null);
    setSelectedBeamInfo(null);
    setSelectedSurfaceInfo(null);
    setSelectedWheelInfo(null);
    setSelectedTorsionBarInfo(null);
    setSelectedSlideNodeInfo(null);
    setSelectedMechanismInfo(null);
    setMultiSelectedNodes([]);
    setLiveCoords(null);
  }, [activeTabId]);

  const handleLiveNodeMove = useCallback((nodeId, livePos) => {
    setLiveCoords({ id: nodeId, pos: livePos });
  }, []);

  const handleSelectNode = useCallback(
    (nodeId, preserveMulti = false) => {
      isSelectingFromViewportRef.current = true;
      setSelectedNodeId(nodeId);
      if (!preserveMulti) {
        setMultiSelectedNodes(nodeId ? [nodeId] : []);
      } else if (nodeId) {
        setMultiSelectedNodes((prev) => (prev.includes(nodeId) ? prev : [...prev, nodeId]));
      }
      if (nodeId) {
        setSelectedBeamInfo(null);
        setSelectedSurfaceInfo(null);
        setSelectedWheelInfo(null);
        setSelectedTorsionBarInfo(null);
        setSelectedSlideNodeInfo(null);
        setLiveCoords(null);
        setRightTab('inspector');
        setRightSidebarOpen(true);
      }

      const valParts = validationResultRef.current?.parts || validationResult?.parts;
      if (nodeId && editorRef.current && valParts) {
        for (const pKey of Object.keys(valParts).filter((k) => k !== '__meta')) {
          const p = valParts[pKey];
          if (p?.nodes && p.nodes[nodeId] && p.nodes[nodeId].__meta?.range) {
            revealLine(p.nodes[nodeId].__meta.range[0] + 1);
            break;
          }
        }
      }
      finishViewportSelection();
    },
    [
      editorRef,
      validationResult,
      validationResultRef,
      setRightTab,
      setRightSidebarOpen,
      revealLine,
      finishViewportSelection
    ]
  );

  const handleSelectBeam = useCallback(
    (partNameOrInfo, maybeBeamKey, maybeBeam) => {
      isSelectingFromViewportRef.current = true;
      let partName, beamKey, beam;
      if (partNameOrInfo && typeof partNameOrInfo === 'object') {
        partName = partNameOrInfo.partName;
        beamKey = partNameOrInfo.beamKey;
        beam = partNameOrInfo.beam || partNameOrInfo.beamData;
      } else {
        partName = partNameOrInfo;
        beamKey = maybeBeamKey;
        beam = maybeBeam;
      }

      const valResult = validationResultRef.current || validationResult;
      if (!beam && partName && beamKey && valResult?.parts?.[partName]?.beams) {
        beam = valResult.parts[partName].beams[beamKey];
      }
      if ((!beam || Object.keys(beam).length <= 4) && valResult?.parts) {
        const id1 = beam?.['id1:'] || partNameOrInfo?.id1;
        const id2 = beam?.['id2:'] || partNameOrInfo?.id2;
        for (const pKey of Object.keys(valResult.parts).filter((k) => k !== '__meta')) {
          const p = valResult.parts[pKey];
          if (p?.beams) {
            if (beamKey && p.beams[beamKey]) {
              beam = p.beams[beamKey];
              partName = pKey;
              break;
            }
            if (id1 && id2) {
              for (const [bk, b] of Object.entries(p.beams)) {
                if (bk === '__meta') continue;
                if (
                  (b['id1:'] === id1 && b['id2:'] === id2) ||
                  (b['id1:'] === id2 && b['id2:'] === id1)
                ) {
                  beam = b;
                  beamKey = bk;
                  partName = pKey;
                  break;
                }
              }
              if (beam) break;
            }
          }
        }
      }

      const hasBeam = Boolean(partName || beamKey || beam);
      if (hasBeam) {
        setSelectedNodeId(null);
        setMultiSelectedNodes([]);
        setSelectedSurfaceInfo(null);
        setSelectedWheelInfo(null);
        setSelectedTorsionBarInfo(null);
        setSelectedSlideNodeInfo(null);
        setSelectedBeamInfo({
          partName: partName || Object.keys(valResult?.parts || {})[0] || 'main',
          beamKey: beamKey || `${beam?.['id1:']}_${beam?.['id2:']}`,
          beam
        });
        setRightTab('inspector');
        setRightSidebarOpen(true);
      } else {
        setSelectedBeamInfo(null);
      }

      if (beam?.__meta?.range) {
        revealLine(beam.__meta.range[0] + 1);
      }
      finishViewportSelection();
    },
    [
      validationResult,
      validationResultRef,
      setRightTab,
      setRightSidebarOpen,
      revealLine,
      finishViewportSelection
    ]
  );

  const handleSelectSurface = useCallback(
    (surfaceInfo) => {
      isSelectingFromViewportRef.current = true;
      if (surfaceInfo) {
        setSelectedNodeId(null);
        setMultiSelectedNodes([]);
        setSelectedBeamInfo(null);
        setSelectedWheelInfo(null);
        setSelectedTorsionBarInfo(null);
        setSelectedSlideNodeInfo(null);
        setSelectedSurfaceInfo(surfaceInfo);
        setRightTab('inspector');
        setRightSidebarOpen(true);

        let targetLine = surfaceInfo.range ? surfaceInfo.range[0] + 1 : null;
        if (!targetLine && surfaceInfo.nodes && validationResultRef.current?.parts) {
          const parts = validationResultRef.current.parts;
          for (const pKey of Object.keys(parts).filter((k) => k !== '__meta')) {
            const p = parts[pKey];
            if (p.triangles) {
              for (const [tk, tri] of Object.entries(p.triangles)) {
                if (tk === '__meta' || !tri) continue;
                const tNodes = [
                  tri['id1:'] || tri.id1,
                  tri['id2:'] || tri.id2,
                  tri['id3:'] || tri.id3
                ];
                if (
                  surfaceInfo.nodes.length === 3 &&
                  surfaceInfo.nodes.every((n) => tNodes.includes(n))
                ) {
                  if (tri.__meta?.range) {
                    targetLine = tri.__meta.range[0] + 1;
                    surfaceInfo.range = tri.__meta.range;
                    break;
                  }
                }
              }
            }
            if (targetLine) break;
            if (p.quads) {
              for (const [qk, quad] of Object.entries(p.quads)) {
                if (qk === '__meta' || !quad) continue;
                const qNodes = [
                  quad['id1:'] || quad.id1,
                  quad['id2:'] || quad.id2,
                  quad['id3:'] || quad.id3,
                  quad['id4:'] || quad.id4
                ];
                if (
                  surfaceInfo.nodes.length === 4 &&
                  surfaceInfo.nodes.every((n) => qNodes.includes(n))
                ) {
                  if (quad.__meta?.range) {
                    targetLine = quad.__meta.range[0] + 1;
                    surfaceInfo.range = quad.__meta.range;
                    break;
                  }
                }
              }
            }
            if (targetLine) break;
          }
        }

        if (targetLine) revealLine(targetLine);
      } else {
        setSelectedSurfaceInfo(null);
      }
      finishViewportSelection();
    },
    [validationResultRef, setRightTab, setRightSidebarOpen, revealLine, finishViewportSelection]
  );

  const handleSelectWheel = useCallback(
    (wheelInfo) => {
      isSelectingFromViewportRef.current = true;
      if (wheelInfo) {
        setSelectedNodeId(null);
        setMultiSelectedNodes([]);
        setSelectedBeamInfo(null);
        setSelectedSurfaceInfo(null);
        setSelectedTorsionBarInfo(null);
        setSelectedSlideNodeInfo(null);
        setSelectedWheelInfo(wheelInfo);
        setRightTab('inspector');
        setRightSidebarOpen(true);
        if (wheelInfo.range) revealLine(wheelInfo.range[0] + 1);
      } else {
        setSelectedWheelInfo(null);
      }
      finishViewportSelection();
    },
    [setRightTab, setRightSidebarOpen, revealLine, finishViewportSelection]
  );

  const handleSelectTorsionBar = useCallback(
    (tbInfo) => {
      isSelectingFromViewportRef.current = true;
      if (tbInfo) {
        setSelectedNodeId(null);
        setMultiSelectedNodes([]);
        setSelectedBeamInfo(null);
        setSelectedSurfaceInfo(null);
        setSelectedWheelInfo(null);
        setSelectedSlideNodeInfo(null);
        setSelectedMechanismInfo(null);
        setSelectedTorsionBarInfo(tbInfo);
        setRightTab('inspector');
        setRightSidebarOpen(true);
        if (tbInfo.lineRange) revealLine(tbInfo.lineRange[0] + 1);
      } else {
        setSelectedTorsionBarInfo(null);
      }
      finishViewportSelection();
    },
    [setRightTab, setRightSidebarOpen, revealLine, finishViewportSelection]
  );

  const handleSelectSlideNode = useCallback(
    (snInfo) => {
      isSelectingFromViewportRef.current = true;
      if (snInfo) {
        setSelectedNodeId(null);
        setMultiSelectedNodes([]);
        setSelectedBeamInfo(null);
        setSelectedSurfaceInfo(null);
        setSelectedWheelInfo(null);
        setSelectedTorsionBarInfo(null);
        setSelectedMechanismInfo(null);
        setSelectedSlideNodeInfo(snInfo);
        setRightTab('inspector');
        setRightSidebarOpen(true);
        const sn = snInfo.slideNode || snInfo;
        if (sn.lineRange) revealLine(sn.lineRange[0] + 1);
      } else {
        setSelectedSlideNodeInfo(null);
      }
      finishViewportSelection();
    },
    [setRightTab, setRightSidebarOpen, revealLine, finishViewportSelection]
  );

  const handleSelectMechanism = useCallback(
    (mechInfo) => {
      isSelectingFromViewportRef.current = true;
      if (mechInfo) {
        setSelectedNodeId(null);
        setMultiSelectedNodes([]);
        setSelectedBeamInfo(null);
        setSelectedSurfaceInfo(null);
        setSelectedWheelInfo(null);
        setSelectedTorsionBarInfo(null);
        setSelectedSlideNodeInfo(null);
        setSelectedMechanismInfo(mechInfo);
        setRightTab('inspector');
        setRightSidebarOpen(true);
        const payload =
          mechInfo.thruster || mechInfo.coupler || mechInfo.prop || mechInfo.light || mechInfo;
        if (payload?.lineRange) revealLine(payload.lineRange[0] + 1);
      } else {
        setSelectedMechanismInfo(null);
      }
      finishViewportSelection();
    },
    [setRightTab, setRightSidebarOpen, revealLine, finishViewportSelection]
  );

  const handleClearSelection = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedBeamInfo(null);
    setSelectedSurfaceInfo(null);
    setSelectedWheelInfo(null);
    setSelectedTorsionBarInfo(null);
    setSelectedSlideNodeInfo(null);
    setSelectedMechanismInfo(null);
    setMultiSelectedNodes([]);
  }, []);

  const handleSelectAll = useCallback(() => {
    if ((layoutMode === 'code' || isViewportDetached) && editorRef.current?.hasTextFocus?.()) {
      editorRef.current.trigger('toolbar', 'editor.action.selectAll', null);
      return;
    }
    const parts = activeViewportPartsRef?.current;
    const allNodeIds = [];
    if (parts && typeof parts === 'object') {
      for (const pKey of Object.keys(parts)) {
        if (pKey === '__meta') continue;
        const nodes = parts[pKey]?.nodes;
        if (nodes && typeof nodes === 'object') {
          for (const nId of Object.keys(nodes)) {
            if (nId !== '__meta') allNodeIds.push(nId);
          }
        }
      }
    }
    if (allNodeIds.length > 0) {
      setMultiSelectedNodes(allNodeIds);
      setSelectedNodeId(allNodeIds[0]);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
    }
  }, [layoutMode, isViewportDetached, activeViewportPartsRef, editorRef]);

  return {
    selectedNodeId,
    setSelectedNodeId,
    selectedBeamInfo,
    setSelectedBeamInfo,
    selectedSurfaceInfo,
    setSelectedSurfaceInfo,
    selectedWheelInfo,
    setSelectedWheelInfo,
    selectedTorsionBarInfo,
    setSelectedTorsionBarInfo,
    selectedSlideNodeInfo,
    setSelectedSlideNodeInfo,
    selectedMechanismInfo,
    setSelectedMechanismInfo,
    multiSelectedNodes,
    setMultiSelectedNodes,
    liveCoords,
    setLiveCoords,
    isSelectingFromViewportRef,
    handleLiveNodeMove,
    handleSelectNode,
    handleSelectBeam,
    handleSelectSurface,
    handleSelectWheel,
    handleSelectTorsionBar,
    handleSelectSlideNode,
    handleSelectMechanism,
    handleClearSelection,
    handleSelectAll
  };
}
