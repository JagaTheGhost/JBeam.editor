import React, { useState, useEffect, useMemo } from 'react';
import { resolveFlexbodyAssociations } from '../jbeam/flexbodyUtils.js';
import {
  WheelInspector,
  TorsionBarInspector,
  SlideNodeInspector,
  MechanismInspector
} from './panels/PhysicsEntityInspectors.jsx';
import { BeamInspector } from './panels/BeamInspector.jsx';
import { MultiNodeInspector } from './panels/MultiNodeInspector.jsx';
import { NodeInspector } from './panels/NodeInspector.jsx';
import { SurfaceInspector, SubmeshOrEmptyInspector } from './panels/SurfaceAndEmptyInspector.jsx';
import './inspectorOverrides.css';

export function ElementInspector({
  selectedNodeId,
  selectedBeamInfo,
  selectedSurfaceInfo = null,
  selectedWheelInfo = null,
  selectedTorsionBarInfo = null,
  selectedSlideNodeInfo = null,
  selectedMechanismInfo = null,
  multiSelectedNodes = [],
  onMultiSelectChange = null,
  onBatchUpdateNodes = null,
  jbeamParts,
  onNodeCoordinateChange,
  onRenameNode,
  onJumpToCode,
  liveCoords,
  symmetryEnabled,
  onToggleSymmetry,
  onSubdivideBeam,
  onFlipSurfaceNormal = null,
  visualMeshName = null,
  visualMeshSubnames = [],
  visualMeshSubmeshDetails = {},
  discoveredDaeFiles = [],
  onSelectProjectDae = null,
  onOpenDaeDialog = null,
  onUnloadVisualMesh = null,
  highlightedSubmesh = null,
  onHighlightSubmesh = null,
  onSelectNode = null,
  onSelectBeam = null,
  onUpdateBeamProperties = null,
  onUpdateNodeProperties = null,
  isolateMatchingMesh = false,
  onToggleIsolateMesh = null,
  batchRenamePattern = '#fl',
  batchRenameIndex = 1,
  onUpdateBatchRenamePattern = null,
  onUpdateBatchRenameIndex = null,
  onResetBatchRenameIndex = null,
  batchRenameActive = false,
  onToggleBatchRename = null,
  readOnly = false,
  onChangeBeamType = null,
  onDeleteSelected = null
}) {
  const [localCoords, setLocalCoords] = useState({ x: 0, y: 0, z: 0 });
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');

  // Local state for interactive beam physical properties
  const [beamPropsInput, setBeamPropsInput] = useState({
    beamSpring: '',
    beamDamp: '',
    beamDeform: '',
    beamStrength: '',
    beamPrecompression: ''
  });

  // Local state for interactive node physical properties
  const [nodePropsInput, setNodePropsInput] = useState({
    nodeWeight: '',
    frictionCoef: ''
  });

  // Local state for interactive beam subdivision tool
  const [subdivideCuts, setSubdivideCuts] = useState(1);
  const [customSubdivideNodeName, setCustomSubdivideNodeName] = useState('');

  // Reset subdivide state when selected beam changes
  useEffect(() => {
    setSubdivideCuts(1);
    setCustomSubdivideNodeName('');
  }, [selectedBeamInfo?.beamKey, selectedBeamInfo?.id1, selectedBeamInfo?.id2]);

  // Determine the effective single node being inspected
  const effectiveNodeId =
    selectedNodeId ||
    (Array.isArray(multiSelectedNodes) && multiSelectedNodes.length === 1
      ? multiSelectedNodes[0]
      : null);

  // Deeply resolve bi-directional flexbody and node group associations
  const flexbodyAssociations = useMemo(() => {
    return resolveFlexbodyAssociations(jbeamParts, {
      daeSubmeshNames: visualMeshSubnames,
      submeshDetails: visualMeshSubmeshDetails
    });
  }, [jbeamParts, visualMeshSubnames, visualMeshSubmeshDetails]);

  // Calculate connected beams for the selected node
  const connectedBeams = useMemo(() => {
    if (!effectiveNodeId || !jbeamParts) return [];
    const list = [];
    const seen = new Set();
    const partKeys = Object.keys(jbeamParts).filter((k) => k !== '__meta');
    for (const pKey of partKeys) {
      const part = jbeamParts[pKey];
      if (part?.beams) {
        for (const [bk, b] of Object.entries(part.beams)) {
          if (bk === '__meta' || !b) continue;
          const id1 = b['id1:'] || b[0];
          const id2 = b['id2:'] || b[1];
          if (id1 === effectiveNodeId || id2 === effectiveNodeId) {
            const otherId = id1 === effectiveNodeId ? id2 : id1;
            const pairKey = `${id1}__${id2}`;
            if (!seen.has(pairKey)) {
              seen.add(pairKey);
              list.push({
                partName: pKey,
                beamKey: bk,
                beam: b,
                otherNodeId: otherId,
                beamType: b.beamType || (bk.startsWith('hydro_') ? '|HYDRO' : '|NORMAL')
              });
            }
          }
        }
      }
    }
    return list;
  }, [effectiveNodeId, jbeamParts]);

  // Reset rename state when selected node changes or readOnly becomes active
  useEffect(() => {
    setIsEditingName(false);
    setNameInput(effectiveNodeId || '');
  }, [effectiveNodeId]);

  useEffect(() => {
    if (readOnly) {
      setIsEditingName(false);
    }
  }, [readOnly]);

  // Locate selected node in active parts (robust against prefixing and cross-component namespaces)
  let foundNode = null;
  let foundPartName = null;

  if (effectiveNodeId && jbeamParts) {
    const partKeys = Object.keys(jbeamParts).filter((k) => k !== '__meta');
    for (const pKey of partKeys) {
      const part = jbeamParts[pKey];
      if (part?.nodes) {
        if (part.nodes[effectiveNodeId]) {
          foundNode = part.nodes[effectiveNodeId];
          foundPartName = pKey;
          break;
        }
        if (part.nodes[`${pKey}_${effectiveNodeId}`]) {
          foundNode = part.nodes[`${pKey}_${effectiveNodeId}`];
          foundPartName = pKey;
          break;
        }
        for (const [nk, nd] of Object.entries(part.nodes)) {
          if (nk === '__meta') continue;
          if (
            nk === effectiveNodeId ||
            nd?.id === effectiveNodeId ||
            nd?.name === effectiveNodeId ||
            `${pKey}_${nk}` === effectiveNodeId ||
            nk === effectiveNodeId.replace(`${pKey}_`, '')
          ) {
            foundNode = nd;
            foundPartName = pKey;
            break;
          }
        }
        if (foundNode) break;
      }
    }
  }

  // Fallback: if effectiveNodeId exists, never drop down to Structure Summary while a node is selected!
  if (!foundNode && effectiveNodeId) {
    foundNode = {
      id: effectiveNodeId,
      name: effectiveNodeId,
      posX: localCoords.x,
      posY: localCoords.y,
      posZ: localCoords.z,
      pos: [localCoords.x, localCoords.y, localCoords.z]
    };
    foundPartName = jbeamParts ? Object.keys(jbeamParts).filter((k) => k !== '__meta')[0] : 'main';
  }

  // Synchronize local coordinate state with selection / live coords
  useEffect(() => {
    if (liveCoords && liveCoords.id === effectiveNodeId) {
      const lx = Number(liveCoords.pos[0] || 0);
      const ly = Number(liveCoords.pos[1] || 0);
      const lz = Number(liveCoords.pos[2] || 0);
      setLocalCoords((prev) => {
        if (prev.x === lx && prev.y === ly && prev.z === lz) return prev;
        return { x: lx, y: ly, z: lz };
      });
    } else if (foundNode) {
      const rawX =
        foundNode.posX !== undefined
          ? foundNode.posX
          : foundNode.pos
            ? foundNode.pos[0]
            : foundNode.rx !== undefined
              ? foundNode.rx
              : 0;
      const rawY =
        foundNode.posY !== undefined
          ? foundNode.posY
          : foundNode.pos
            ? foundNode.pos[1]
            : foundNode.ry !== undefined
              ? foundNode.ry
              : 0;
      const rawZ =
        foundNode.posZ !== undefined
          ? foundNode.posZ
          : foundNode.pos
            ? foundNode.pos[2]
            : foundNode.rz !== undefined
              ? foundNode.rz
              : 0;
      const px = Number(rawX || 0);
      const py = Number(rawY || 0);
      const pz = Number(rawZ || 0);
      setLocalCoords((prev) => {
        if (prev.x === px && prev.y === py && prev.z === pz) return prev;
        return { x: px, y: py, z: pz };
      });
    }
  }, [
    effectiveNodeId,
    foundNode?.id,
    foundNode?.posX,
    foundNode?.posY,
    foundNode?.posZ,
    foundNode?.pos?.[0],
    foundNode?.pos?.[1],
    foundNode?.pos?.[2],
    liveCoords?.id,
    liveCoords?.pos?.[0],
    liveCoords?.pos?.[1],
    liveCoords?.pos?.[2]
  ]);

  const handleCoordInput = (axis, value) => {
    if (readOnly) return;
    const num = parseFloat(value);
    const updated = { ...localCoords, [axis]: isNaN(num) ? 0 : num };
    setLocalCoords(updated);
    if (onNodeCoordinateChange && effectiveNodeId) {
      onNodeCoordinateChange(effectiveNodeId, [updated.x, updated.y, updated.z]);
    }
  };

  // 1. BEAM INSPECTOR
  let inspectedBeam = selectedBeamInfo?.beam;
  let inspectedPartName = selectedBeamInfo?.partName;
  let inspectedBeamKey = selectedBeamInfo?.beamKey;

  if (selectedBeamInfo && jbeamParts) {
    const targetId1 = selectedBeamInfo.id1 || selectedBeamInfo.beam?.['id1:'];
    const targetId2 = selectedBeamInfo.id2 || selectedBeamInfo.beam?.['id2:'];

    if (!inspectedBeam || Object.keys(inspectedBeam).length <= 4) {
      for (const pKey of Object.keys(jbeamParts).filter((k) => k !== '__meta')) {
        const part = jbeamParts[pKey];
        if (part?.beams) {
          if (inspectedBeamKey && part.beams[inspectedBeamKey]) {
            inspectedBeam = part.beams[inspectedBeamKey];
            inspectedPartName = pKey;
            break;
          }
          if (targetId1 && targetId2) {
            for (const [bk, b] of Object.entries(part.beams)) {
              if (bk === '__meta') continue;
              if (
                (b['id1:'] === targetId1 && b['id2:'] === targetId2) ||
                (b['id1:'] === targetId2 && b['id2:'] === targetId1)
              ) {
                inspectedBeam = b;
                inspectedBeamKey = bk;
                inspectedPartName = pKey;
                break;
              }
            }
            if (inspectedBeam) break;
          }
        }
      }
    }
  }

  // Fallback to selectedBeamInfo if not resolved in jbeamParts, guarding against orphaned cross-tab ghost beams
  if ((!inspectedBeam || !inspectedBeam['id1:']) && selectedBeamInfo) {
    const partKeys = jbeamParts ? Object.keys(jbeamParts).filter((k) => k !== '__meta') : [];
    const belongsToCurrentParts =
      partKeys.length === 0 ||
      (selectedBeamInfo.partName && jbeamParts[selectedBeamInfo.partName]) ||
      (selectedBeamInfo.id1 &&
        Object.values(jbeamParts).some(
          (p) =>
            p.nodes &&
            (p.nodes[selectedBeamInfo.id1] ||
              p.nodes[`${p.__partName || ''}_${selectedBeamInfo.id1}`])
        )) ||
      (selectedBeamInfo.id2 &&
        Object.values(jbeamParts).some(
          (p) =>
            p.nodes &&
            (p.nodes[selectedBeamInfo.id2] ||
              p.nodes[`${p.__partName || ''}_${selectedBeamInfo.id2}`])
        ));

    if (belongsToCurrentParts) {
      inspectedBeam = selectedBeamInfo.beam || {
        'id1:': selectedBeamInfo.id1,
        'id2:': selectedBeamInfo.id2,
        beamType: selectedBeamInfo.beamType || '|NORMAL',
        partName: inspectedPartName
      };
    } else {
      inspectedBeam = null;
    }
  }

  // Synchronize local beam & node properties with selection
  useEffect(() => {
    if (inspectedBeam) {
      const bs = inspectedBeam.beamSpring !== undefined ? String(inspectedBeam.beamSpring) : '';
      const bd = inspectedBeam.beamDamp !== undefined ? String(inspectedBeam.beamDamp) : '';
      const bdef = inspectedBeam.beamDeform !== undefined ? String(inspectedBeam.beamDeform) : '';
      const bstr =
        inspectedBeam.beamStrength === Infinity || inspectedBeam.beamStrength === 'Infinity'
          ? 'FLT_MAX'
          : inspectedBeam.beamStrength !== undefined
            ? String(inspectedBeam.beamStrength)
            : '';
      const bpre =
        inspectedBeam.beamPrecompression !== undefined
          ? String(inspectedBeam.beamPrecompression)
          : '1';
      setBeamPropsInput((prev) => {
        if (
          prev.beamSpring === bs &&
          prev.beamDamp === bd &&
          prev.beamDeform === bdef &&
          prev.beamStrength === bstr &&
          prev.beamPrecompression === bpre
        ) {
          return prev;
        }
        return {
          beamSpring: bs,
          beamDamp: bd,
          beamDeform: bdef,
          beamStrength: bstr,
          beamPrecompression: bpre
        };
      });
    }
  }, [
    inspectedBeam?.['id1:'],
    inspectedBeam?.['id2:'],
    inspectedBeam?.beamSpring,
    inspectedBeam?.beamDamp,
    inspectedBeam?.beamDeform,
    inspectedBeam?.beamStrength,
    inspectedBeam?.beamPrecompression
  ]);

  useEffect(() => {
    if (foundNode) {
      const nw = foundNode.nodeWeight !== undefined ? String(foundNode.nodeWeight) : '';
      const fc = foundNode.frictionCoef !== undefined ? String(foundNode.frictionCoef) : '';
      setNodePropsInput((prev) => {
        if (prev.nodeWeight === nw && prev.frictionCoef === fc) return prev;
        return { nodeWeight: nw, frictionCoef: fc };
      });
    }
  }, [effectiveNodeId, foundNode?.id, foundNode?.nodeWeight, foundNode?.frictionCoef]);

  // Enforce read-only when viewing Meshes or Assembly tabs
  if (readOnly) {
    onNodeCoordinateChange = null;
    onRenameNode = null;
    onBatchUpdateNodes = null;
    onSubdivideBeam = null;
    onFlipSurfaceNormal = null;
    onUpdateBeamProperties = null;
    onUpdateNodeProperties = null;
    onChangeBeamType = null;
    onToggleSymmetry = null;
    onUpdateBatchRenamePattern = null;
    onUpdateBatchRenameIndex = null;
    onResetBatchRenameIndex = null;
    onToggleBatchRename = null;
  }

  if (selectedWheelInfo) {
    return (
      <WheelInspector
        selectedWheelInfo={selectedWheelInfo}
        onJumpToCode={onJumpToCode}
        onSelectNode={onSelectNode}
        jbeamParts={jbeamParts}
      />
    );
  }

  if (selectedTorsionBarInfo) {
    return (
      <TorsionBarInspector
        selectedTorsionBarInfo={selectedTorsionBarInfo}
        onJumpToCode={onJumpToCode}
        onSelectNode={onSelectNode}
        jbeamParts={jbeamParts}
      />
    );
  }

  if (selectedSlideNodeInfo) {
    return (
      <SlideNodeInspector
        selectedSlideNodeInfo={selectedSlideNodeInfo}
        onJumpToCode={onJumpToCode}
        onSelectNode={onSelectNode}
        jbeamParts={jbeamParts}
      />
    );
  }

  if (selectedMechanismInfo) {
    return (
      <MechanismInspector
        selectedMechanismInfo={selectedMechanismInfo}
        onJumpToCode={onJumpToCode}
        onSelectNode={onSelectNode}
        jbeamParts={jbeamParts}
      />
    );
  }

  if (inspectedBeam && inspectedBeam['id1:'] && inspectedBeam['id2:']) {
    return (
      <BeamInspector
        inspectedBeam={inspectedBeam}
        inspectedPartName={inspectedPartName}
        inspectedBeamKey={inspectedBeamKey}
        jbeamParts={jbeamParts}
        beamPropsInput={beamPropsInput}
        setBeamPropsInput={setBeamPropsInput}
        onUpdateBeamProperties={onUpdateBeamProperties}
        onChangeBeamType={onChangeBeamType}
        onSelectNode={onSelectNode}
        onJumpToCode={onJumpToCode}
        onSubdivideBeam={onSubdivideBeam}
        subdivideCuts={subdivideCuts}
        setSubdivideCuts={setSubdivideCuts}
        customSubdivideNodeName={customSubdivideNodeName}
        setCustomSubdivideNodeName={setCustomSubdivideNodeName}
        symmetryEnabled={symmetryEnabled}
        onToggleSymmetry={onToggleSymmetry}
        onDeleteSelected={onDeleteSelected}
        readOnly={readOnly}
      />
    );
  }

  if (multiSelectedNodes && multiSelectedNodes.length > 1) {
    return (
      <MultiNodeInspector
        multiSelectedNodes={multiSelectedNodes}
        jbeamParts={jbeamParts}
        onBatchUpdateNodes={onBatchUpdateNodes}
        onSelectNode={onSelectNode}
        onMultiSelectChange={onMultiSelectChange}
        onDeleteSelected={onDeleteSelected}
        readOnly={readOnly}
      />
    );
  }

  if (foundNode) {
    return (
      <NodeInspector
        foundNode={foundNode}
        foundPartName={foundPartName}
        jbeamParts={jbeamParts}
        effectiveNodeId={effectiveNodeId}
        localCoords={localCoords}
        handleCoordInput={handleCoordInput}
        isEditingName={isEditingName}
        nameInput={nameInput}
        setNameInput={setNameInput}
        setIsEditingName={setIsEditingName}
        onRenameNode={onRenameNode}
        symmetryEnabled={symmetryEnabled}
        onToggleSymmetry={onToggleSymmetry}
        onJumpToCode={onJumpToCode}
        nodePropsInput={nodePropsInput}
        setNodePropsInput={setNodePropsInput}
        onUpdateNodeProperties={onUpdateNodeProperties}
        connectedBeams={connectedBeams}
        onSelectBeam={onSelectBeam}
        flexbodyAssociations={flexbodyAssociations}
        visualMeshName={visualMeshName}
        highlightedSubmesh={highlightedSubmesh}
        onHighlightSubmesh={onHighlightSubmesh}
        isolateMatchingMesh={isolateMatchingMesh}
        onToggleIsolateMesh={onToggleIsolateMesh}
        batchRenameActive={batchRenameActive}
        batchRenamePattern={batchRenamePattern}
        batchRenameIndex={batchRenameIndex}
        onUpdateBatchRenamePattern={onUpdateBatchRenamePattern}
        onUpdateBatchRenameIndex={onUpdateBatchRenameIndex}
        onResetBatchRenameIndex={onResetBatchRenameIndex}
        onToggleBatchRename={onToggleBatchRename}
        onDeleteSelected={onDeleteSelected}
        readOnly={readOnly}
      />
    );
  }

  if (selectedSurfaceInfo) {
    return (
      <SurfaceInspector
        selectedSurfaceInfo={selectedSurfaceInfo}
        jbeamParts={jbeamParts}
        symmetryEnabled={symmetryEnabled}
        onFlipSurfaceNormal={onFlipSurfaceNormal}
        onSelectNode={onSelectNode}
        onJumpToCode={onJumpToCode}
        onDeleteSelected={onDeleteSelected}
        readOnly={readOnly}
      />
    );
  }

  return (
    <SubmeshOrEmptyInspector
      highlightedSubmesh={highlightedSubmesh}
      onHighlightSubmesh={onHighlightSubmesh}
      visualMeshName={visualMeshName}
      visualMeshSubnames={visualMeshSubnames}
      visualMeshSubmeshDetails={visualMeshSubmeshDetails}
      flexbodyAssociations={flexbodyAssociations}
      isolateMatchingMesh={isolateMatchingMesh}
      onToggleIsolateMesh={onToggleIsolateMesh}
      jbeamParts={jbeamParts}
      onSelectNode={onSelectNode}
      onJumpToCode={onJumpToCode}
      discoveredDaeFiles={discoveredDaeFiles}
      onSelectProjectDae={onSelectProjectDae}
      onOpenDaeDialog={onOpenDaeDialog}
      onUnloadVisualMesh={onUnloadVisualMesh}
      batchRenameActive={batchRenameActive}
      batchRenamePattern={batchRenamePattern}
      batchRenameIndex={batchRenameIndex}
      onUpdateBatchRenamePattern={onUpdateBatchRenamePattern}
      onUpdateBatchRenameIndex={onUpdateBatchRenameIndex}
      onResetBatchRenameIndex={onResetBatchRenameIndex}
      onToggleBatchRename={onToggleBatchRename}
      readOnly={readOnly}
    />
  );
}

export default ElementInspector;
