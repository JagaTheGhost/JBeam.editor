/*
  Three.js Beam Geometry & Material Visualizer for JBeam Structures.
*/
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { beamngToThree } from '../coordinateUtils.js';
import { getCrashGroupColor, normalizeGroupList } from '../../jbeam/crashZonesParser.js';
import { BEAM_TYPE_COLORS, SELECTION_COLOR } from '../../../domain/jbeam/constants.js';
import { extractNodeCoords, normalizeBeamType } from '../../../domain/jbeam/elementUtils.js';

export function generateDashDotPositions(
  pos1,
  pos2,
  dashLen = 0.045,
  gapLen = 0.016,
  dotLen = 0.01
) {
  const dir = new THREE.Vector3().subVectors(pos2, pos1);
  const totalLen = dir.length();
  if (totalLen <= 0.001) {
    return [pos1.x, pos1.y, pos1.z, pos2.x, pos2.y, pos2.z];
  }
  dir.normalize();

  const coords = [];
  if (totalLen < 0.04) {
    const mid = pos1.clone().lerp(pos2, 0.65);
    coords.push(pos1.x, pos1.y, pos1.z, mid.x, mid.y, mid.z);
    coords.push(mid.x, mid.y, mid.z, pos2.x, pos2.y, pos2.z);
    return coords;
  }

  let current = 0;
  while (current < totalLen) {
    // 1. Dash
    const dashEnd = Math.min(current + dashLen, totalLen);
    const p1 = pos1.clone().addScaledVector(dir, current);
    const p2 = pos1.clone().addScaledVector(dir, dashEnd);
    coords.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);

    current += dashLen + gapLen;
    if (current >= totalLen) break;

    // 2. Dot
    const dotEnd = Math.min(current + dotLen, totalLen);
    const p3 = pos1.clone().addScaledVector(dir, current);
    const p4 = pos1.clone().addScaledVector(dir, dotEnd);
    coords.push(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);

    current += dotLen + gapLen;
  }
  return coords;
}

/**
 * Creates line segments for beams, color-coded by type or assembly part.
 * Supports specialized BeamNG physics beam types:
 *  - |SUPPORT: Rendered as dashed Amber line segments (LineDashedMaterial)
 *  - |HYDRO: Rendered as Electric Blue lines with 3D actuator sleeve meshes
 *  - |BOUNDED: Vivid Purple limit beams
 *  - |ANISOTROPIC / |TIRESIDE: Coral Red directional stiffness
 *  - |NORMAL: Standard chassis & structural members (Emerald Green)
 *  - |VIRTUAL: External inter-part mount linkages rendered as technical Dash-Dot chain lines
 */
export function buildBeamsGroup(
  beamsDict,
  nodesDict,
  selectedBeamKey = null,
  colorMode = 'type',
  externalNodesDict = {},
  nonActiveStyle = 'ghost',
  selectedBeamInfo = null,
  typeFilters = null,
  options = {}
) {
  const group = new THREE.Group();
  group.name = 'jbeam_beams_group';

  if (!beamsDict || !nodesDict) return group;

  const focusConnected = options?.focusConnected;
  const isFocusActive = Boolean(focusConnected?.enabled);
  const multiPartFocusNodeIds =
    options?.multiPartFocusNodeIds instanceof Set ? options.multiPartFocusNodeIds : null;
  const clashNodeIds = options?.clashNodeIds instanceof Set ? options.clashNodeIds : null;
  const isMultiPartSubduedMode =
    nonActiveStyle === 'mountPoints' || nonActiveStyle === 'crossBeams';

  // Solid line segments (Normal, Hydro, Bounded, Anisotropic, etc.)
  const positions = [];
  const colors = [];
  let solidVertexIndex = 0;

  // Dashed line segments (Support anti-inversion beams)
  const supportPositions = [];
  const supportColors = [];
  let supportVertexIndex = 0;

  // Technical CAD Dash-Dot chain line segments (External Chassis Mount Linkages)
  const virtualPositions = [];
  const virtualColors = [];
  let virtualVertexIndex = 0;
  const externalAnchorPositions = [];
  const crossEndpointKeys = new Set();

  // Non-active opened files ghost lines
  const nonActivePositions = [];

  const isStiffnessMode = colorMode === 'stiffness' || colorMode === 'stiffnessHeatmap';
  const isDeformMode = colorMode === 'deform' || colorMode === 'deformHeatmap';
  const isStrengthMode = colorMode === 'strength' || colorMode === 'strengthHeatmap';
  const isCrashZonesMode = colorMode === 'crashZones';
  const isTypeMode = colorMode === 'type';
  const activeCrashGroup = options?.activeCrashGroup || null;
  const crashGroupType = options?.crashGroupType || 'all';

  let minSpring = Infinity;
  let maxSpring = -Infinity;
  let minDeform = Infinity;
  let maxDeform = -Infinity;
  let minStrength = Infinity;
  let maxStrength = -Infinity;

  if (isStiffnessMode || isDeformMode || isStrengthMode) {
    const bKeys = Object.keys(beamsDict).filter((k) => k !== '__meta');
    for (const bk of bKeys) {
      const b = beamsDict[bk];
      if (!b || typeof b !== 'object') continue;
      if (isStiffnessMode) {
        let s = Number(b.beamSpring);
        if (isNaN(s) || s <= 0) s = 1000000;
        if (s < minSpring) minSpring = s;
        if (s > maxSpring) maxSpring = s;
      }
      if (isDeformMode) {
        let d = Number(b.beamDeform);
        if (!isNaN(d) && d > 0 && d < 1e9) {
          if (d < minDeform) minDeform = d;
          if (d > maxDeform) maxDeform = d;
        }
      }
      if (isStrengthMode) {
        let str = Number(b.beamStrength);
        if (!isNaN(str) && str > 0 && str < 1e9) {
          if (str < minStrength) minStrength = str;
          if (str > maxStrength) maxStrength = str;
        }
      }
    }
    if (minSpring === Infinity) minSpring = 500000;
    if (maxSpring === -Infinity) maxSpring = 20000000;
    if (maxSpring <= minSpring) maxSpring = minSpring + 100000;

    if (minDeform === Infinity) minDeform = 10000;
    if (maxDeform === -Infinity) maxDeform = 100000;
    if (maxDeform <= minDeform) maxDeform = minDeform + 5000;

    if (minStrength === Infinity) minStrength = 20000;
    if (maxStrength === -Infinity) maxStrength = 200000;
    if (maxStrength <= minStrength) maxStrength = minStrength + 10000;
  }

  const logMinSpring = Math.log10(Math.max(1000, minSpring));
  const logMaxSpring = Math.log10(Math.max(logMinSpring + 0.1, maxSpring));

  const getStiffnessHeatmapColor = (spring) => {
    const s = Math.max(1000, Number(spring) || 1000000);
    const logS = Math.log10(s);
    const t = Math.max(0, Math.min(1, (logS - logMinSpring) / (logMaxSpring - logMinSpring)));
    const c = new THREE.Color();
    if (t < 0.25) {
      // Soft compliance: Blue -> Cyan
      const factor = t / 0.25;
      c.setRGB(0, 0.4 + 0.6 * factor, 1);
    } else if (t < 0.5) {
      // Light structural: Cyan -> Green
      const factor = (t - 0.25) / 0.25;
      c.setRGB(0, 1, 1 - factor);
    } else if (t < 0.75) {
      // Medium structural: Green -> Yellow
      const factor = (t - 0.5) / 0.25;
      c.setRGB(factor, 1, 0);
    } else {
      // Rigid chassis & hubs: Yellow -> Crimson Red
      const factor = (t - 0.75) / 0.25;
      c.setRGB(1, 1 - factor * 0.85, 0.1 * (1 - factor));
    }
    return c;
  };

  const getDeformHeatmapColor = (deform, strength) => {
    // Unbreakable or very high strength (FLT_MAX)
    const isUnbreakable =
      deform === 'FLT_MAX' ||
      strength === 'FLT_MAX' ||
      Number(deform) >= 1e9 ||
      Number(strength) >= 1e9;
    if (isUnbreakable) {
      return new THREE.Color(0x00e5ff); // Electric Cyan for unbreakable safety cell
    }
    const d = Number(deform) || 25000;
    const t = Math.max(0, Math.min(1, (d - minDeform) / (maxDeform - minDeform)));
    const c = new THREE.Color();
    if (t < 0.33) {
      // Sacrificial crumple zone: Red -> Orange
      const factor = t / 0.33;
      c.setRGB(1, 0.3 * factor, 0);
    } else if (t < 0.66) {
      // Moderate deform: Orange -> Amber/Yellow
      const factor = (t - 0.33) / 0.33;
      c.setRGB(1, 0.3 + 0.7 * factor, 0);
    } else {
      // High resistance: Yellow -> Lime Green
      const factor = (t - 0.66) / 0.34;
      c.setRGB(1 - factor * 0.8, 1, 0.2 * factor);
    }
    return c;
  };

  const getStrengthHeatmapColor = (strength) => {
    const isUnbreakable = strength === 'FLT_MAX' || Number(strength) >= 1e9;
    if (isUnbreakable) {
      return new THREE.Color(0x00e5ff); // Electric Cyan
    }
    const s = Number(strength) || 50000;
    const t = Math.max(0, Math.min(1, (s - minStrength) / (maxStrength - minStrength)));
    const c = new THREE.Color();
    if (t < 0.25) {
      // Brittle / breakable attachments: Pure Crimson Red
      c.setRGB(1, 0.1, 0.15);
    } else if (t < 0.5) {
      // Light shear resistance: Orange
      const factor = (t - 0.25) / 0.25;
      c.setRGB(1, 0.3 + 0.4 * factor, 0.1);
    } else if (t < 0.75) {
      // Moderate strength: Amber -> Yellow
      const factor = (t - 0.5) / 0.25;
      c.setRGB(1, 0.7 + 0.3 * factor, 0.1);
    } else {
      // Heavy structural members: Lime Green -> Emerald
      const factor = (t - 0.75) / 0.25;
      c.setRGB(1 - factor * 0.8, 1, 0.3 * factor);
    }
    return c;
  };

  const hydroSegments = [];
  const boundedSegments = [];
  const anisoSegments = [];
  const lbeamSegments = [];
  const beamSegments = [];
  const colorHelper = new THREE.Color();
  let selectedEndpoints = null;

  const resolvePartNode = (partName, id) => {
    if (!id || !nodesDict) return null;
    if (partName && nodesDict[`${partName}_${id}`]) {
      return { node: nodesDict[`${partName}_${id}`], isLocal: true };
    }
    if (nodesDict[id]) {
      const isLocal = !nodesDict[id].__partName || nodesDict[id].__partName === partName;
      return { node: nodesDict[id], isLocal };
    }
    for (const k of Object.keys(nodesDict)) {
      if (k.endsWith(`_${id}`) || k === id) {
        return { node: nodesDict[k], isLocal: false };
      }
    }
    if (externalNodesDict && externalNodesDict[id]) {
      return { node: externalNodesDict[id], isLocal: false };
    }
    return null;
  };

  const beamKeys = Object.keys(beamsDict).filter((k) => k !== '__meta');
  for (const key of beamKeys) {
    const beam = beamsDict[key];
    if (!beam || typeof beam !== 'object') continue;

    const id1 = beam['id1:'];
    const id2 = beam['id2:'];
    if (!id1 || !id2) continue;

    const res1 = resolvePartNode(beam.__partName, id1);
    const res2 = resolvePartNode(beam.__partName, id2);
    if (!res1 || !res2) continue;

    const node1 = res1.node;
    const node2 = res2.node;
    const isCrossPart =
      !res1.isLocal ||
      !res2.isLocal ||
      Boolean(node1.__isNonActive) !== Boolean(node2.__isNonActive);

    const [x1, y1, z1] = extractNodeCoords(node1);
    const [x2, y2, z2] = extractNodeCoords(node2);
    const pos1 = beamngToThree(x1, y1, z1);
    const pos2 = beamngToThree(x2, y2, z2);

    const isSelected =
      (selectedBeamKey &&
        (selectedBeamKey === key ||
          selectedBeamKey === beam.__beamKey ||
          String(selectedBeamKey) === String(beam.__beamKey) ||
          (beam.__partName && selectedBeamKey === `${beam.__partName}_${beam.__beamKey}`) ||
          (beam.__partName && key === `${beam.__partName}_${selectedBeamKey}`) ||
          selectedBeamKey === `${id1}_${id2}` ||
          selectedBeamKey === `${id2}_${id1}`)) ||
      (selectedBeamInfo &&
        ((selectedBeamInfo.beamKey &&
          (selectedBeamInfo.beamKey === key ||
            selectedBeamInfo.beamKey === beam.__beamKey ||
            String(selectedBeamInfo.beamKey) === String(beam.__beamKey) ||
            (beam.__partName &&
              selectedBeamInfo.beamKey === `${beam.__partName}_${beam.__beamKey}`) ||
            (beam.__partName && key === `${beam.__partName}_${selectedBeamInfo.beamKey}`) ||
            selectedBeamInfo.beamKey === `${id1}_${id2}` ||
            selectedBeamInfo.beamKey === `${id2}_${id1}`)) ||
          (selectedBeamInfo.partName &&
            beam.__partName &&
            selectedBeamInfo.partName === beam.__partName &&
            (selectedBeamInfo.beamKey === key ||
              selectedBeamInfo.beamKey === beam.__beamKey ||
              String(selectedBeamInfo.beamKey) === String(beam.__beamKey))) ||
          (selectedBeamInfo.id1 &&
            selectedBeamInfo.id2 &&
            ((selectedBeamInfo.id1 === id1 && selectedBeamInfo.id2 === id2) ||
              (selectedBeamInfo.id1 === id2 && selectedBeamInfo.id2 === id1))) ||
          (selectedBeamInfo.beam &&
            ((selectedBeamInfo.beam['id1:'] === id1 && selectedBeamInfo.beam['id2:'] === id2) ||
              (selectedBeamInfo.beam['id1:'] === id2 && selectedBeamInfo.beam['id2:'] === id1)))));

    if (isSelected) {
      selectedEndpoints = { pos1, pos2 };
    }

    const isConnectedBeam =
      isFocusActive &&
      (focusConnected.connectedBeamKeys.has(key) ||
        (beam.__beamKey && focusConnected.connectedBeamKeys.has(beam.__beamKey)) ||
        (beam.__partName &&
          beam.__beamKey &&
          focusConnected.connectedBeamKeys.has(`${beam.__partName}_${beam.__beamKey}`)) ||
        focusConnected.connectedBeamKeys.has(`${id1}_${id2}`) ||
        focusConnected.connectedBeamKeys.has(`${id2}_${id1}`) ||
        focusConnected.selectedNodeIds.has(id1) ||
        focusConnected.selectedNodeIds.has(id2));

    const actualBeamType = normalizeBeamType(beam.beamType);
    const normType = isCrossPart ? '|VIRTUAL' : actualBeamType;
    if (
      typeFilters?.beams &&
      (typeFilters.beams[normType] === false ||
        (isCrossPart && typeFilters.beams[actualBeamType] === false))
    ) {
      continue;
    }

    const isSupport = normType === '|SUPPORT';
    const isHydro = normType === '|HYDRO';
    const isNonActive = beam.__isNonActive === true;

    // Cross-part beams connecting to external parts ALWAYS render with technical Dash-Dot chain lines (— · — · —)!
    if (isCrossPart) {
      const dashDotCoords =
        nonActiveStyle === 'crossBeams'
          ? [pos1.x, pos1.y, pos1.z, pos2.x, pos2.y, pos2.z]
          : generateDashDotPositions(pos1, pos2);
      let crossColor;
      if (isSelected) {
        crossColor = new THREE.Color(SELECTION_COLOR);
      } else if (nonActiveStyle === 'crossBeams') {
        crossColor = new THREE.Color(0xffd600); // Vivid Gold for Cross-Beams emphasis
      } else if (nonActiveStyle === 'mountPoints') {
        crossColor = new THREE.Color(0x00e676); // Neon Green for active links in Mount Points mode
      } else if (colorMode === 'type') {
        // Keep dash-dot (-·-·-) pattern to denote external linkage, while coloring by actual BeamNG physics type!
        crossColor = new THREE.Color(
          BEAM_TYPE_COLORS[actualBeamType] || BEAM_TYPE_COLORS['|NORMAL']
        );
      } else if (colorMode === 'default') {
        // Distinct Electric Orchid Purple in Normal View so external linkages NEVER clash with Cyan normal or Amber support beams
        crossColor = new THREE.Color(0xc084fc);
      } else {
        crossColor = isNonActive ? new THREE.Color(0xd97706) : new THREE.Color(0xc084fc);
      }

      if (isFocusActive && !isConnectedBeam && !isSelected) {
        crossColor.multiplyScalar(0.14);
      }

      const numPoints = dashDotCoords.length / 3;
      for (let ci = 0; ci < dashDotCoords.length; ci += 3) {
        virtualPositions.push(dashDotCoords[ci], dashDotCoords[ci + 1], dashDotCoords[ci + 2]);
        virtualColors.push(crossColor.r, crossColor.g, crossColor.b);
      }

      const extPos = !res1.isLocal ? pos1 : pos2;
      externalAnchorPositions.push({ pos: extPos, color: crossColor });
      if (nonActiveStyle === 'crossBeams') {
        const actPos = !res1.isLocal ? pos2 : pos1;
        externalAnchorPositions.push({ pos: actPos, color: crossColor });
      }
      crossEndpointKeys.add(id1);
      crossEndpointKeys.add(id2);
      if (beam.__partName) {
        crossEndpointKeys.add(`${beam.__partName}_${id1}`);
        crossEndpointKeys.add(`${beam.__partName}_${id2}`);
      }

      beamSegments.push({
        key,
        id1,
        id2,
        partName: beam.__partName,
        beamKey: beam.__beamKey || key,
        beamType: '|VIRTUAL',
        isSupport: false,
        isVirtual: true,
        isNonActive,
        isConnectedByFocus: Boolean(isConnectedBeam),
        externalNodeId: !res1.isLocal ? id1 : id2,
        beamData: beam,
        pos1,
        pos2,
        vertexIdx1: virtualVertexIndex,
        vertexIdx2: virtualVertexIndex + numPoints
      });
      virtualVertexIndex += numPoints;
      continue;
    }

    if (isNonActive) {
      if (
        nonActiveStyle === 'cadWire' ||
        nonActiveStyle === 'mountPoints' ||
        nonActiveStyle === 'crossBeams'
      ) {
        if (isSelected) {
          colorHelper.setHex(SELECTION_COLOR);
        } else {
          const compHex = parseInt((beam.__componentColor || '#f59e0b').replace('#', '0x'), 16);
          colorHelper.setHex(compHex);
          if (nonActiveStyle === 'mountPoints' || nonActiveStyle === 'crossBeams') {
            colorHelper.multiplyScalar(0.18); // Heavily dim background parts so joints & cross-beams stand out
          }
          if (isFocusActive && !isConnectedBeam && !isSelected) {
            colorHelper.multiplyScalar(0.14);
          }
        }

        positions.push(pos1.x, pos1.y, pos1.z);
        positions.push(pos2.x, pos2.y, pos2.z);
        colors.push(colorHelper.r, colorHelper.g, colorHelper.b);
        colors.push(colorHelper.r, colorHelper.g, colorHelper.b);

        beamSegments.push({
          key,
          id1,
          id2,
          partName: beam.__partName,
          beamKey: beam.__beamKey || key,
          beamType: normType,
          isSupport: false,
          isVirtual: false,
          isNonActive: true,
          isConnectedByFocus: Boolean(isConnectedBeam),
          componentColor: beam.__componentColor,
          beamData: beam,
          pos1,
          pos2,
          vertexIdx1: solidVertexIndex,
          vertexIdx2: solidVertexIndex + 1
        });
        solidVertexIndex += 2;
        continue;
      }

      // Legacy fallback (ghost / wireframe / dimmed) for backwards compatibility
      nonActivePositions.push(pos1.x, pos1.y, pos1.z, pos2.x, pos2.y, pos2.z);
      beamSegments.push({
        key,
        id1,
        id2,
        partName: beam.__partName,
        beamKey: beam.__beamKey || key,
        beamType: normType,
        isSupport,
        isVirtual: false,
        isNonActive: true,
        beamData: beam,
        pos1,
        pos2
      });
      continue;
    }

    let hexColor = 0x38bdf8;
    if (isSelected) {
      hexColor = SELECTION_COLOR;
      colorHelper.setHex(hexColor);
    } else if (colorMode === 'part' && beam.__partColor) {
      hexColor = parseInt(beam.__partColor.replace('#', '0x'), 16);
      colorHelper.setHex(hexColor);
    } else if (isStiffnessMode) {
      colorHelper.copy(getStiffnessHeatmapColor(beam.beamSpring));
    } else if (isDeformMode) {
      colorHelper.copy(getDeformHeatmapColor(beam.beamDeform, beam.beamStrength));
    } else if (isStrengthMode) {
      colorHelper.copy(getStrengthHeatmapColor(beam.beamStrength));
    } else if (isCrashZonesMode) {
      const rawBreak = beam.breakGroup || beam['breakGroup:'];
      const rawDeform = beam.deformGroup || beam['deformGroup:'];
      const bList = normalizeGroupList(rawBreak);
      const dList = normalizeGroupList(rawDeform);
      const allGroups =
        crashGroupType === 'break'
          ? bList
          : crashGroupType === 'deform'
            ? dList
            : [...bList, ...dList];

      if (allGroups.length > 0) {
        if (activeCrashGroup) {
          if (allGroups.includes(activeCrashGroup)) {
            colorHelper.setStyle(getCrashGroupColor(activeCrashGroup));
          } else {
            colorHelper.setHex(0x334155).multiplyScalar(0.4);
          }
        } else {
          colorHelper.setStyle(getCrashGroupColor(allGroups[0]));
        }
      } else {
        colorHelper.setHex(0x334155).multiplyScalar(activeCrashGroup ? 0.3 : 0.7);
      }
    } else if (isTypeMode) {
      if (BEAM_TYPE_COLORS[normType]) {
        hexColor = BEAM_TYPE_COLORS[normType];
      } else {
        hexColor = BEAM_TYPE_COLORS['|NORMAL'];
      }
      colorHelper.setHex(hexColor);
    } else {
      // Normal / Default creation view: clear vivid green wireframe (distinct from White nodes and Blue surfaces)
      // Support beams receive dashed warm amber tone for visual differentiation
      hexColor = isSupport ? 0xf59e0b : 0x22c55e;
      colorHelper.setHex(hexColor);
    }

    if (isFocusActive && !isConnectedBeam && !isSelected) {
      colorHelper.multiplyScalar(0.14);
    } else if (isMultiPartSubduedMode && !isSelected && !isCrossPart) {
      colorHelper.multiplyScalar(0.2);
    }

    if (isCrossPart) {
      virtualPositions.push(pos1.x, pos1.y, pos1.z);
      virtualPositions.push(pos2.x, pos2.y, pos2.z);
      virtualColors.push(colorHelper.r, colorHelper.g, colorHelper.b);
      virtualColors.push(colorHelper.r, colorHelper.g, colorHelper.b);

      beamSegments.push({
        key,
        id1,
        id2,
        partName: beam.__partName,
        beamKey: beam.__beamKey || key,
        beamType: '|VIRTUAL',
        isSupport: false,
        isVirtual: true,
        externalNodeId: !res1.isLocal ? id1 : id2,
        beamData: beam,
        pos1,
        pos2,
        vertexIdx1: virtualVertexIndex,
        vertexIdx2: virtualVertexIndex + 1
      });
      virtualVertexIndex += 2;
    } else if (isSupport) {
      supportPositions.push(pos1.x, pos1.y, pos1.z);
      supportPositions.push(pos2.x, pos2.y, pos2.z);
      supportColors.push(colorHelper.r, colorHelper.g, colorHelper.b);
      supportColors.push(colorHelper.r, colorHelper.g, colorHelper.b);

      beamSegments.push({
        key,
        id1,
        id2,
        partName: beam.__partName,
        beamKey: beam.__beamKey || key,
        beamType: normType,
        isSupport: true,
        isVirtual: false,
        isConnectedByFocus: Boolean(isConnectedBeam),
        beamData: beam,
        pos1,
        pos2,
        vertexIdx1: supportVertexIndex,
        vertexIdx2: supportVertexIndex + 1
      });
      supportVertexIndex += 2;
    } else {
      positions.push(pos1.x, pos1.y, pos1.z);
      positions.push(pos2.x, pos2.y, pos2.z);
      colors.push(colorHelper.r, colorHelper.g, colorHelper.b);
      colors.push(colorHelper.r, colorHelper.g, colorHelper.b);

      const segment = {
        key,
        id1,
        id2,
        partName: beam.__partName,
        beamKey: beam.__beamKey || key,
        beamType: normType,
        isSupport: false,
        isVirtual: false,
        isConnectedByFocus: Boolean(isConnectedBeam),
        beamData: beam,
        pos1,
        pos2,
        vertexIdx1: solidVertexIndex,
        vertexIdx2: solidVertexIndex + 1
      };
      beamSegments.push(segment);
      if (isHydro) {
        hydroSegments.push(segment);
      } else if (normType === '|BOUNDED') {
        boundedSegments.push(segment);
      } else if (normType === '|ANISOTROPIC') {
        anisoSegments.push(segment);
      } else if (normType === '|LBEAM') {
        lbeamSegments.push(segment);
      }
      solidVertexIndex += 2;
    }
  }

  const beamShapeMode = options?.beamShapeMode || '2d';
  const beamThickness = Number(options?.beamThickness) > 0 ? Number(options.beamThickness) : 1.0;
  const xray = Boolean(options?.xray);
  const vpRes = options?.viewportResolution;
  const useWide2DLines = Boolean(
    beamShapeMode !== '3d' &&
    typeof document !== 'undefined' &&
    vpRes &&
    Number(vpRes[0]) > 0 &&
    Number(vpRes[1]) > 0
  );
  const resVec = useWide2DLines ? new THREE.Vector2(Number(vpRes[0]), Number(vpRes[1])) : null;

  // 1. Regular beams (3D InstancedMesh tubes OR scalable 2D LineSegments2 / headless LineSegments)
  if (positions.length > 0) {
    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.Float32BufferAttribute(positions, 3);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    group.userData.positionAttr = posAttr;

    if (beamShapeMode === '3d') {
      const segCount = positions.length / 6;
      const rodGeom = new THREE.CylinderGeometry(
        0.0048 * beamThickness,
        0.0048 * beamThickness,
        1,
        8
      );
      const rodMat = new THREE.MeshStandardMaterial({
        roughness: 0.45,
        metalness: 0.12,
        transparent: true,
        opacity: isMultiPartSubduedMode ? 0.28 : isTypeMode ? 0.95 : 0.84
      });
      const instanced = new THREE.InstancedMesh(rodGeom, rodMat, segCount);
      instanced.name = '3d_beams_instanced';
      group.userData.instancedBeams = instanced;

      const dummy = new THREE.Object3D();
      const pA = new THREE.Vector3();
      const pB = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      const col = new THREE.Color();

      for (let i = 0; i < segCount; i++) {
        const pi = i * 6;
        pA.set(positions[pi], positions[pi + 1], positions[pi + 2]);
        pB.set(positions[pi + 3], positions[pi + 4], positions[pi + 5]);
        dir.subVectors(pB, pA);
        const len = dir.length();
        dummy.position.addVectors(pA, pB).multiplyScalar(0.5);
        if (len > 0.0001) {
          dummy.quaternion.setFromUnitVectors(up, dir.divideScalar(len));
          dummy.scale.set(1, len, 1);
        } else {
          dummy.scale.set(0, 0, 0);
        }
        dummy.updateMatrix();
        instanced.setMatrixAt(i, dummy.matrix);
        col.setRGB(colors[pi], colors[pi + 1], colors[pi + 2]);
        instanced.setColorAt(i, col);
      }
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      group.add(instanced);
    } else if (useWide2DLines) {
      const wideGeom = new LineSegmentsGeometry();
      wideGeom.setPositions(posAttr.array);
      wideGeom.setColors(colors);
      const wideMat = new LineMaterial({
        vertexColors: true,
        linewidth: 1.5 * beamThickness,
        worldUnits: false,
        transparent: true,
        opacity: isMultiPartSubduedMode
          ? 0.22
          : nonActiveStyle === 'cadWire'
            ? 0.88
            : isTypeMode
              ? 0.95
              : 0.62,
        resolution: resVec
      });
      const wideLines = new LineSegments2(wideGeom, wideMat);
      wideLines.name = 'beams_lines';
      group.add(wideLines);
      group.userData.wideBeamsGeom = wideGeom;
      group.userData.wideBeamsMat = wideMat;
    } else {
      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        linewidth: 1.5,
        transparent: true,
        opacity: isMultiPartSubduedMode
          ? 0.18
          : nonActiveStyle === 'cadWire'
            ? 0.85
            : isTypeMode
              ? 0.92
              : 0.52
      });

      const lines = new THREE.LineSegments(geometry, material);
      lines.name = 'beams_lines';
      group.add(lines);
    }
  }

  // 2. Support Beams (3D Segmented Dashed Blocks OR scalable 2D dashed lines)
  if (supportPositions.length > 0) {
    const supportGeometry = new THREE.BufferGeometry();
    const supportPosAttr = new THREE.Float32BufferAttribute(supportPositions, 3);
    supportGeometry.setAttribute('position', supportPosAttr);
    supportGeometry.setAttribute('color', new THREE.Float32BufferAttribute(supportColors, 3));
    group.userData.supportPosAttr = supportPosAttr;

    if (beamShapeMode === '3d') {
      const segCount = supportPositions.length / 6;
      const dashesPerSeg = 4;
      const dashGeom = new THREE.BoxGeometry(0.009 * beamThickness, 1, 0.009 * beamThickness);
      const dashMat = new THREE.MeshStandardMaterial({
        roughness: 0.45,
        metalness: 0.12,
        transparent: true,
        opacity: isMultiPartSubduedMode ? 0.28 : isTypeMode ? 0.95 : 0.84
      });
      const instancedDashes = new THREE.InstancedMesh(dashGeom, dashMat, segCount * dashesPerSeg);
      instancedDashes.name = '3d_support_dashes_instanced';
      group.userData.instancedSupportDashes = instancedDashes;

      const dummy = new THREE.Object3D();
      const pA = new THREE.Vector3();
      const pB = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      const col = new THREE.Color();
      let idx = 0;

      for (let i = 0; i < segCount; i++) {
        const pi = i * 6;
        pA.set(supportPositions[pi], supportPositions[pi + 1], supportPositions[pi + 2]);
        pB.set(supportPositions[pi + 3], supportPositions[pi + 4], supportPositions[pi + 5]);
        dir.subVectors(pB, pA);
        const len = dir.length();
        const dashLen = len > 0.001 ? len / (dashesPerSeg * 2) : 0;
        if (len > 0.001) {
          dummy.quaternion.setFromUnitVectors(up, dir.clone().divideScalar(len));
        }
        col.setRGB(supportColors[pi], supportColors[pi + 1], supportColors[pi + 2]);
        for (let d = 0; d < dashesPerSeg; d++) {
          const t = (d + 0.5) / dashesPerSeg;
          dummy.position.lerpVectors(pA, pB, t);
          dummy.scale.set(1, dashLen, 1);
          dummy.updateMatrix();
          instancedDashes.setMatrixAt(idx, dummy.matrix);
          instancedDashes.setColorAt(idx, col);
          idx++;
        }
      }
      instancedDashes.instanceMatrix.needsUpdate = true;
      if (instancedDashes.instanceColor) instancedDashes.instanceColor.needsUpdate = true;
      group.add(instancedDashes);
    } else if (useWide2DLines) {
      const wideSupGeom = new LineSegmentsGeometry();
      wideSupGeom.setPositions(supportPosAttr.array);
      wideSupGeom.setColors(supportColors);
      const wideSupMat = new LineMaterial({
        vertexColors: true,
        dashed: true,
        dashSize: 0.04,
        gapSize: 0.025,
        dashScale: 1,
        linewidth: 1.5 * beamThickness,
        worldUnits: false,
        transparent: true,
        opacity: isMultiPartSubduedMode ? 0.22 : isTypeMode ? 0.94 : 0.58,
        resolution: resVec
      });
      const wideSupLines = new LineSegments2(wideSupGeom, wideSupMat);
      wideSupLines.computeLineDistances();
      wideSupLines.name = 'support_beams_lines';
      group.add(wideSupLines);
      group.userData.wideSupportGeom = wideSupGeom;
      group.userData.wideSupportLines = wideSupLines;
    } else {
      const dashedMat = new THREE.LineDashedMaterial({
        vertexColors: true,
        dashSize: 0.04,
        gapSize: 0.025,
        linewidth: 1.5,
        transparent: true,
        opacity: isMultiPartSubduedMode ? 0.18 : isTypeMode ? 0.92 : 0.5
      });

      const supportLines = new THREE.LineSegments(supportGeometry, dashedMat);
      supportLines.computeLineDistances();
      supportLines.name = 'support_beams_lines';
      group.add(supportLines);
      group.userData.supportLines = supportLines;
    }
  }

  // 3. Technical CAD Dash-Dot Chain Lines (External Chassis Mount Linkages: — · — · —)
  if (virtualPositions.length > 0) {
    const virtualGeometry = new THREE.BufferGeometry();
    const virtualPosAttr = new THREE.Float32BufferAttribute(virtualPositions, 3);
    virtualGeometry.setAttribute('position', virtualPosAttr);
    virtualGeometry.setAttribute('color', new THREE.Float32BufferAttribute(virtualColors, 3));

    if (useWide2DLines) {
      const wideVirtGeom = new LineSegmentsGeometry();
      wideVirtGeom.setPositions(virtualPosAttr.array);
      wideVirtGeom.setColors(virtualColors);
      const wideVirtMat = new LineMaterial({
        vertexColors: true,
        linewidth: (isMultiPartSubduedMode ? 2.5 : 2) * beamThickness,
        worldUnits: false,
        transparent: true,
        opacity: isMultiPartSubduedMode || isTypeMode ? 1.0 : 0.82,
        resolution: resVec
      });
      const wideVirtLines = new LineSegments2(wideVirtGeom, wideVirtMat);
      wideVirtLines.name = 'virtual_beams_lines';
      group.add(wideVirtLines);
      group.userData.wideVirtualGeom = wideVirtGeom;
      group.userData.virtualPosAttr = virtualPosAttr;
    } else {
      const virtualMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        linewidth: isMultiPartSubduedMode ? 2.5 : 2,
        transparent: true,
        opacity: isMultiPartSubduedMode || isTypeMode ? 1.0 : 0.78
      });

      const virtualLines = new THREE.LineSegments(virtualGeometry, virtualMat);
      virtualLines.name = 'virtual_beams_lines';
      group.add(virtualLines);

      group.userData.virtualPosAttr = virtualPosAttr;
      group.userData.virtualLines = virtualLines;
    }
  }
  group.userData.crossEndpointKeys = crossEndpointKeys;

  // 4. External Mount Anchor Rings (Distinct Visual Indicators on Foreign Nodes)
  if (externalAnchorPositions.length > 0) {
    const anchorGroup = new THREE.Group();
    anchorGroup.name = 'virtual_mount_anchors';

    const uniqueAnchors = new Map();
    for (const item of externalAnchorPositions) {
      const aKey = `${item.pos.x.toFixed(3)}_${item.pos.y.toFixed(3)}_${item.pos.z.toFixed(3)}`;
      if (!uniqueAnchors.has(aKey)) {
        uniqueAnchors.set(aKey, item);
      }
    }

    const torusGeom = new THREE.TorusGeometry(
      nonActiveStyle === 'crossBeams' ? 0.026 : 0.018,
      nonActiveStyle === 'crossBeams' ? 0.0045 : 0.003,
      8,
      16
    );
    for (const [, item] of uniqueAnchors) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: item.color.getHex(),
        transparent: true,
        opacity: isTypeMode ? 0.95 : 0.8
      });
      const ringMesh = new THREE.Mesh(torusGeom, ringMat);
      ringMesh.position.copy(item.pos);
      ringMesh.rotation.x = Math.PI / 2; // Flat horizontal ring around external node
      anchorGroup.add(ringMesh);
    }
    group.add(anchorGroup);
  }

  // 4. Non-Active Opened Files Ghost / Wireframe Beams
  if (nonActivePositions.length > 0) {
    const naGeom = new THREE.BufferGeometry();
    naGeom.setAttribute('position', new THREE.Float32BufferAttribute(nonActivePositions, 3));
    let naMat;
    if (nonActiveStyle === 'wireframe') {
      naMat = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        linewidth: 1.5,
        transparent: true,
        opacity: 0.65
      });
    } else if (nonActiveStyle === 'dimmed') {
      naMat = new THREE.LineBasicMaterial({
        color: 0x64748b,
        linewidth: 1,
        transparent: true,
        opacity: 0.55
      });
    } else {
      // Default: Ghost mode (holographic sky blue tint)
      naMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        linewidth: 1.5,
        transparent: true,
        opacity: 0.5
      });
    }
    const naLines = new THREE.LineSegments(naGeom, naMat);
    naLines.name = 'non_active_ghost_beams';
    group.add(naLines);
  }

  // 5. Hydro Actuators (Steering & Suspension Cylinders)
  if (hydroSegments.length > 0) {
    const hydroGroup = new THREE.Group();
    hydroGroup.name = 'hydro_actuators_group';
    const upVec = new THREE.Vector3(0, 1, 0);

    for (const h of hydroSegments) {
      const dist = h.pos1.distanceTo(h.pos2);
      const sleeveLen = Math.min(0.12, Math.max(0.035, dist * 0.3));
      const sleeveRadius = 0.014;
      const cylGeom = new THREE.CylinderGeometry(sleeveRadius, sleeveRadius, sleeveLen, 8);
      const cylMat = new THREE.MeshStandardMaterial({
        color: 0x00e5ff,
        metalness: 0.8,
        roughness: 0.25,
        emissive: 0x003355,
        emissiveIntensity: 0.35,
        transparent: Boolean(isFocusActive && !h.isConnectedByFocus),
        opacity: isFocusActive && !h.isConnectedByFocus ? 0.25 : 1.0
      });
      const cylMesh = new THREE.Mesh(cylGeom, cylMat);
      const mid = new THREE.Vector3().addVectors(h.pos1, h.pos2).multiplyScalar(0.5);
      cylMesh.position.copy(mid);
      cylMesh.quaternion.setFromUnitVectors(
        upVec,
        new THREE.Vector3().subVectors(h.pos2, h.pos1).normalize()
      );
      hydroGroup.add(cylMesh);
    }
    group.add(hydroGroup);
  }

  // 6. Bounded Beams (Shock/Bumpstop Damper Body + Dual Travel-Limit Collars)
  if (boundedSegments.length > 0) {
    const boundedGroup = new THREE.Group();
    boundedGroup.name = 'bounded_limiters_group';
    const upVec = new THREE.Vector3(0, 1, 0);

    for (const b of boundedSegments) {
      const dist = b.pos1.distanceTo(b.pos2);
      if (dist <= 0.005) continue;
      const dir = new THREE.Vector3().subVectors(b.pos2, b.pos1).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(upVec, dir);
      const mid = new THREE.Vector3().addVectors(b.pos1, b.pos2).multiplyScalar(0.5);
      const dimmed = Boolean(isFocusActive && !b.isConnectedByFocus);

      const mat = new THREE.MeshStandardMaterial({
        color: 0xd946ef,
        metalness: 0.75,
        roughness: 0.3,
        emissive: 0x4a044e,
        emissiveIntensity: 0.35,
        transparent: dimmed,
        opacity: dimmed ? 0.25 : 1.0
      });

      const bodyLen = Math.min(0.1, Math.max(0.03, dist * 0.26));
      const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, bodyLen, 8), mat);
      bodyMesh.position.copy(mid);
      bodyMesh.quaternion.copy(quat);
      boundedGroup.add(bodyMesh);

      const collarGeom = new THREE.CylinderGeometry(0.019, 0.019, 0.01, 8);
      for (const sign of [-1, 1]) {
        const collar = new THREE.Mesh(collarGeom, mat);
        collar.position.copy(mid).addScaledVector(dir, sign * (bodyLen * 0.55));
        collar.quaternion.copy(quat);
        boundedGroup.add(collar);
      }
    }
    group.add(boundedGroup);
  }

  // 7. Anisotropic Beams (Directional Stiffness Diamond Sleeve)
  if (anisoSegments.length > 0) {
    const anisoGroup = new THREE.Group();
    anisoGroup.name = 'anisotropic_beams_group';
    const upVec = new THREE.Vector3(0, 1, 0);

    for (const a of anisoSegments) {
      const dist = a.pos1.distanceTo(a.pos2);
      if (dist <= 0.005) continue;
      const dir = new THREE.Vector3().subVectors(a.pos2, a.pos1).normalize();
      const mid = new THREE.Vector3().addVectors(a.pos1, a.pos2).multiplyScalar(0.5);
      const dimmed = Boolean(isFocusActive && !a.isConnectedByFocus);

      const mat = new THREE.MeshStandardMaterial({
        color: 0xff6b00,
        metalness: 0.7,
        roughness: 0.3,
        flatShading: true,
        emissive: 0x431407,
        emissiveIntensity: 0.35,
        transparent: dimmed,
        opacity: dimmed ? 0.25 : 1.0
      });

      const diamondGeom = new THREE.OctahedronGeometry(0.018, 0);
      diamondGeom.scale(0.85, 1.5, 0.85);
      const diamondMesh = new THREE.Mesh(diamondGeom, mat);
      diamondMesh.position.copy(mid);
      diamondMesh.quaternion.setFromUnitVectors(upVec, dir);
      anisoGroup.add(diamondMesh);
    }
    group.add(anisoGroup);
  }

  // 8. L-Beams (Center Bracket + Dashed Tether to id3 Reference Node)
  if (lbeamSegments.length > 0) {
    const lbeamGroup = new THREE.Group();
    lbeamGroup.name = 'lbeam_limiters_group';
    const upVec = new THREE.Vector3(0, 1, 0);

    for (const lb of lbeamSegments) {
      const dist = lb.pos1.distanceTo(lb.pos2);
      if (dist <= 0.005) continue;
      const dir = new THREE.Vector3().subVectors(lb.pos2, lb.pos1).normalize();
      const mid = new THREE.Vector3().addVectors(lb.pos1, lb.pos2).multiplyScalar(0.5);
      const dimmed = Boolean(isFocusActive && !lb.isConnectedByFocus);

      const mat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.85,
        roughness: 0.25,
        transparent: dimmed,
        opacity: dimmed ? 0.25 : 1.0
      });
      const bracketMesh = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.022), mat);
      bracketMesh.position.copy(mid);
      bracketMesh.quaternion.setFromUnitVectors(upVec, dir);
      lbeamGroup.add(bracketMesh);

      const id3 = lb.beamData?.['id3:'] || lb.beamData?.id3;
      if (id3) {
        const res3 = resolvePartNode(lb.partName, String(id3).trim());
        if (res3) {
          const [x3, y3, z3] = extractNodeCoords(res3.node);
          const pos3 = beamngToThree(x3, y3, z3);
          const tetherGeom = new THREE.BufferGeometry().setFromPoints([mid, pos3]);
          const tetherMat = new THREE.LineDashedMaterial({
            color: 0x94a3b8,
            dashSize: 0.025,
            gapSize: 0.015,
            transparent: true,
            opacity: dimmed ? 0.2 : 0.75
          });
          const tetherLine = new THREE.Line(tetherGeom, tetherMat);
          tetherLine.computeLineDistances();
          lbeamGroup.add(tetherLine);
        }
      }
    }
    group.add(lbeamGroup);
  }

  group.userData.beamSegments = beamSegments;

  // 4. High-visibility glowing beam cylinder and endpoint spheres for selected beam
  if (selectedEndpoints) {
    const { pos1, pos2 } = selectedEndpoints;
    const distance = pos1.distanceTo(pos2);
    const cylGroup = new THREE.Group();
    cylGroup.name = 'selected_beam_highlight';

    // 4a. Outer Vibrant Gold Cylinder (DepthTest false to always stay visible on top)
    const cylGeom = new THREE.CylinderGeometry(0.024, 0.024, distance, 12);
    const cylMat = new THREE.MeshBasicMaterial({
      color: SELECTION_COLOR,
      depthTest: false,
      transparent: true,
      opacity: 0.95
    });
    const cylMesh = new THREE.Mesh(cylGeom, cylMat);
    cylMesh.renderOrder = 998;

    // 4b. Inner Crisp White Core Line for intense contrast
    const coreGeom = new THREE.CylinderGeometry(0.009, 0.009, distance, 8);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      transparent: true,
      opacity: 0.95
    });
    const coreMesh = new THREE.Mesh(coreGeom, coreMat);
    coreMesh.renderOrder = 999;

    const midpoint = new THREE.Vector3().addVectors(pos1, pos2).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(pos2, pos1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    cylMesh.position.copy(midpoint);
    cylMesh.quaternion.copy(quat);
    coreMesh.position.copy(midpoint);
    coreMesh.quaternion.copy(quat);

    cylGroup.add(cylMesh);
    cylGroup.add(coreMesh);

    // 4c. Highlight spheres at both endpoint nodes so the connected nodes are immediately recognizable
    const endGeom = new THREE.SphereGeometry(0.034, 12, 12);
    const endMat = new THREE.MeshBasicMaterial({
      color: SELECTION_COLOR,
      depthTest: false,
      transparent: true,
      opacity: 0.95
    });
    const end1 = new THREE.Mesh(endGeom, endMat);
    end1.position.copy(pos1);
    end1.renderOrder = 1000;
    const end2 = new THREE.Mesh(endGeom, endMat);
    end2.position.copy(pos2);
    end2.renderOrder = 1000;

    cylGroup.add(end1);
    cylGroup.add(end2);

    group.add(cylGroup);
  }

  if (xray) {
    group.renderOrder = 500;
    group.traverse((obj) => {
      if (!obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m.depthTest = false;
      }
      if (!obj.renderOrder || obj.renderOrder < 500) {
        obj.renderOrder = 500;
      }
    });
  }

  return group;
}

/**
 * Calculates normal vector and surface area for 3 points in 3D space.
 */
