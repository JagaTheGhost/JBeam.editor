/**
 * Pure JBeam physics statistics and connected topology analysis.
 * Independent of React, Three.js, and DOM APIs.
 */

import { getSymmetricNodeId } from '../../features/jbeam/symmetryUtils.js';

/**
 * Helper to compute node mass statistics for heatmap visualization and legends.
 */
export function calculateNodeMassStats(nodesDict) {
  let minWeight = Infinity;
  let maxWeight = -Infinity;
  let totalWeight = 0;
  let count = 0;
  const nodeKeys = Object.keys(nodesDict || {}).filter((k) => k !== '__meta');
  for (const key of nodeKeys) {
    const node = nodesDict[key];
    const w = Number(node?.nodeWeight) || 5.0;
    if (w < minWeight) minWeight = w;
    if (w > maxWeight) maxWeight = w;
    totalWeight += w;
    count++;
  }
  if (minWeight === Infinity) minWeight = 5.0;
  if (maxWeight === -Infinity) maxWeight = 5.0;
  if (maxWeight <= minWeight) maxWeight = minWeight + 1.0;
  return { minWeight, maxWeight, totalWeight, count };
}

/**
 * Helper to compute beam stiffness (beamSpring) statistics for heatmap visualization.
 */
export function calculateBeamStiffnessStats(beamsDict) {
  let minSpring = Infinity;
  let maxSpring = -Infinity;
  let count = 0;
  const beamKeys = Object.keys(beamsDict || {}).filter((k) => k !== '__meta');
  for (const key of beamKeys) {
    const beam = beamsDict[key];
    if (!beam || typeof beam !== 'object') continue;
    let s = Number(beam.beamSpring);
    if (isNaN(s) || s <= 0) s = 1000000;
    if (s < minSpring) minSpring = s;
    if (s > maxSpring) maxSpring = s;
    count++;
  }
  if (minSpring === Infinity) minSpring = 500000;
  if (maxSpring === -Infinity) maxSpring = 20000000;
  if (maxSpring <= minSpring) maxSpring = minSpring + 100000;
  return { minSpring, maxSpring, count };
}

/**
 * Helper to compute beam deform / crash yield threshold statistics for heatmap visualization.
 */
export function calculateBeamDeformStats(beamsDict) {
  let minDeform = Infinity;
  let maxDeform = -Infinity;
  let count = 0;
  const beamKeys = Object.keys(beamsDict || {}).filter((k) => k !== '__meta');
  for (const key of beamKeys) {
    const beam = beamsDict[key];
    if (!beam || typeof beam !== 'object') continue;
    let d = Number(beam.beamDeform);
    if (!isNaN(d) && d > 0 && d < 1e9) {
      if (d < minDeform) minDeform = d;
      if (d > maxDeform) maxDeform = d;
      count++;
    }
  }
  if (minDeform === Infinity) minDeform = 10000;
  if (maxDeform === -Infinity) maxDeform = 100000;
  if (maxDeform <= minDeform) maxDeform = minDeform + 5000;
  return { minDeform, maxDeform, count };
}

/**
 * Helper to compute beam yield / break strength statistics for heatmap visualization.
 */
export function calculateBeamStrengthStats(beamsDict) {
  let minStrength = Infinity;
  let maxStrength = -Infinity;
  let count = 0;
  const beamKeys = Object.keys(beamsDict || {}).filter((k) => k !== '__meta');
  for (const key of beamKeys) {
    const beam = beamsDict[key];
    if (!beam || typeof beam !== 'object') continue;
    let s = Number(beam.beamStrength);
    if (!isNaN(s) && s > 0 && s < 1e9) {
      if (s < minStrength) minStrength = s;
      if (s > maxStrength) maxStrength = s;
      count++;
    }
  }
  if (minStrength === Infinity) minStrength = 20000;
  if (maxStrength === -Infinity) maxStrength = 200000;
  if (maxStrength <= minStrength) maxStrength = minStrength + 10000;
  return { minStrength, maxStrength, count };
}

/**
 * Analyzes connected topology for a set of selected nodes.
 * Identifies directly connected beams and 1-hop neighbor nodes.
 * Supports symmetry (X-Mirror) to symmetrically include mirrored nodes and their connections.
 *
 * @param {string|string[]|Set<string>} selectedNodeIds - Node ID or list of IDs
 * @param {object} beamsDict - Dictionary of beams (e.g. mergedBeams)
 * @param {boolean} symmetryEnabled - Whether bilateral symmetry is active
 * @returns {object} { enabled, selectedNodeIds, neighborNodeIds, connectedBeamKeys, connectedBeamsCount, neighborNodesCount }
 */
export function computeConnectedTopology(selectedNodeIds, beamsDict, symmetryEnabled = false) {
  if (!selectedNodeIds || !beamsDict) {
    return {
      enabled: false,
      selectedNodeIds: new Set(),
      neighborNodeIds: new Set(),
      connectedBeamKeys: new Set(),
      connectedBeamsCount: 0,
      neighborNodesCount: 0
    };
  }

  const rawList =
    selectedNodeIds instanceof Set
      ? Array.from(selectedNodeIds)
      : Array.isArray(selectedNodeIds)
        ? selectedNodeIds
        : [selectedNodeIds];

  const validRawList = rawList.filter((id) => id && typeof id === 'string' && id.trim().length > 0);
  if (validRawList.length === 0) {
    return {
      enabled: false,
      selectedNodeIds: new Set(),
      neighborNodeIds: new Set(),
      connectedBeamKeys: new Set(),
      connectedBeamsCount: 0,
      neighborNodesCount: 0
    };
  }

  const selectedSet = new Set();
  for (const raw of validRawList) {
    selectedSet.add(raw);
    const parts = raw.split('_');
    if (parts.length > 1) {
      selectedSet.add(parts.slice(1).join('_'));
    }
    if (symmetryEnabled) {
      const baseId = parts.length > 1 ? parts.slice(1).join('_') : raw;
      const mirrorId = getSymmetricNodeId(baseId);
      if (mirrorId && mirrorId !== baseId) {
        selectedSet.add(mirrorId);
        if (parts.length > 1) {
          selectedSet.add(`${parts[0]}_${mirrorId}`);
        }
      }
    }
  }

  const neighborSet = new Set();
  const connectedBeamKeys = new Set();
  let uniqueBeamCount = 0;

  const isMatchingNode = (id, partName) => {
    if (!id) return false;
    if (selectedSet.has(id)) return true;
    if (partName && selectedSet.has(`${partName}_${id}`)) return true;
    for (const s of selectedSet) {
      if (s === id || s.endsWith(`_${id}`) || id.endsWith(`_${s}`)) return true;
    }
    return false;
  };

  const beamKeys = Object.keys(beamsDict).filter((k) => k !== '__meta');
  for (const bKey of beamKeys) {
    const beam = beamsDict[bKey];
    if (!beam || typeof beam !== 'object') continue;
    const id1 = beam['id1:'];
    const id2 = beam['id2:'];
    if (!id1 || !id2) continue;

    const match1 = isMatchingNode(id1, beam.__partName);
    const match2 = isMatchingNode(id2, beam.__partName);

    if (match1 || match2) {
      uniqueBeamCount++;
      connectedBeamKeys.add(bKey);
      if (beam.__beamKey) connectedBeamKeys.add(beam.__beamKey);
      if (beam.__partName && beam.__beamKey) {
        connectedBeamKeys.add(`${beam.__partName}_${beam.__beamKey}`);
      }
      connectedBeamKeys.add(`${id1}_${id2}`);
      connectedBeamKeys.add(`${id2}_${id1}`);

      if (match1 && !match2) {
        neighborSet.add(id2);
        if (beam.__partName) neighborSet.add(`${beam.__partName}_${id2}`);
      } else if (match2 && !match1) {
        neighborSet.add(id1);
        if (beam.__partName) neighborSet.add(`${beam.__partName}_${id1}`);
      }
    }
  }

  return {
    enabled: true,
    selectedNodeIds: selectedSet,
    neighborNodeIds: neighborSet,
    connectedBeamKeys,
    connectedBeamsCount: uniqueBeamCount,
    neighborNodesCount: neighborSet.size
  };
}
