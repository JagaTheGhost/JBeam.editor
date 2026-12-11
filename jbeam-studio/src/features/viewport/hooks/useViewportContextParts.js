import { useState, useMemo } from 'react';
import {
  calculateNodeMassStats,
  calculateBeamStiffnessStats,
  calculateBeamDeformStats,
  calculateBeamStrengthStats
} from '../visualizers.js';
import { resolveFlexbodyAssociations } from '../../jbeam/flexbodyUtils.js';
import { extractPressureWheels } from '../../jbeam/pressureWheelsParser.js';
import {
  extractTorsionBars,
  extractRailsAndSlideNodes
} from '../../jbeam/suspensionPhysicsParser.js';
import { extractMechanisms } from '../../jbeam/mechanismParser.js';
import { evaluateJBeamValue } from '../../jbeam/expressionParser.js';

/**
 * Computes derived viewport context: flexbody node highlights, external cross-part
 * context/nodes, heatmap legend statistics, smart physics detection, and live $variables tuning.
 */
export function useViewportContextParts({
  jbeamParts,
  highlightedSubmesh,
  compositeVehicleParts,
  openTabsBackgroundParts,
  refNodesData,
  camerasData,
  aeroStats
}) {
  const highlightedFlexbodyNodeIds = useMemo(() => {
    if (!highlightedSubmesh || !jbeamParts) return new Set();
    const resolved = resolveFlexbodyAssociations(jbeamParts);
    const boundNodes = resolved.getBoundNodesForMesh(highlightedSubmesh);
    return new Set(boundNodes);
  }, [highlightedSubmesh, jbeamParts]);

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

  const externalNodes = useMemo(() => {
    const map = {};
    for (const pKey of Object.keys(externalWheelContextParts)) {
      const part = externalWheelContextParts[pKey];
      if (part?.nodes) {
        for (const nKey of Object.keys(part.nodes).filter((k) => k !== '__meta')) {
          map[nKey] = part.nodes[nKey];
        }
      }
    }
    return map;
  }, [externalWheelContextParts]);

  const heatmapStats = useMemo(() => {
    const partKeys = jbeamParts ? Object.keys(jbeamParts).filter((k) => k !== '__meta') : [];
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

  return {
    highlightedFlexbodyNodeIds,
    externalWheelContextParts,
    externalNodes,
    heatmapStats,
    detectedPhysics,
    varOverrides,
    setVarOverrides,
    declaredVariables,
    tunedJbeamParts
  };
}
