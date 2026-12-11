import { useState, useMemo, useCallback } from 'react';
import { countVehicleElementTypes } from '../../../domain/jbeam/elementUtils.js';
import { computeEffectiveColorModes } from '../componentFamilyUtils.js';

/**
 * Manages Element Type filters, Heatmap modes, HUD tab state,
 * effective node/beam color modes, and dynamic vehicle element counts.
 */
export function useViewportFilters({
  jbeamParts,
  externalNodes,
  colorMode,
  setColorMode,
  activeCrashGroup,
  setActiveCrashGroup,
  hasActiveIsolation,
  clearAllIsolation
}) {
  const [isHudOpen, setIsHudOpen] = useState(false);
  const [hudActiveTab, setHudActiveTab] = useState('parts'); // 'parts' | 'type' | 'crash' | 'heatmap'
  const [activeHeatmap, setActiveHeatmap] = useState(null); // null | 'mass' | 'stiffness' | 'deform' | 'strength'
  const [isColorHudCollapsed, setIsColorHudCollapsed] = useState(false);
  const [typeFilters, setTypeFilters] = useState({
    beams: {
      '|NORMAL': true,
      '|SUPPORT': true,
      '|HYDRO': true,
      '|BOUNDED': true,
      '|ANISOTROPIC': true,
      '|PRESSURED': true,
      '|VIRTUAL': true
    },
    nodes: {
      collisionOnly: true,
      selfCollision: true,
      nonCollidable: true,
      wheelHub: true,
      mount: true,
      fixed: true,
      external: true
    },
    surfaces: {
      NORMALTYPE: true,
      NONCOLLIDABLE: true,
      PRESSURE: true
    },
    kinematics: {
      torsionbars: true,
      rails: true,
      slideNodes: true,
      thrusters: true,
      couplers: true,
      props: true,
      lights: true
    }
  });

  const toggleTypeFilter = useCallback((category, typeKey) => {
    setTypeFilters((prev) => ({
      ...prev,
      [category]: {
        ...prev[category],
        [typeKey]: !prev[category]?.[typeKey]
      }
    }));
  }, []);

  const soloTypeFilter = useCallback((category, typeKey) => {
    setTypeFilters((prev) => {
      const current = prev[category] || {};
      const nextGroup = {};
      for (const k of Object.keys(current)) {
        nextGroup[k] = k === typeKey;
      }
      return {
        ...prev,
        [category]: nextGroup
      };
    });
  }, []);

  const resetTypeFilterGroup = useCallback((category) => {
    setTypeFilters((prev) => {
      const current = prev[category] || {};
      const nextGroup = {};
      for (const k of Object.keys(current)) {
        nextGroup[k] = true;
      }
      return {
        ...prev,
        [category]: nextGroup
      };
    });
  }, []);

  const showAllTypes = useCallback(() => {
    setTypeFilters({
      beams: {
        '|NORMAL': true,
        '|SUPPORT': true,
        '|HYDRO': true,
        '|BOUNDED': true,
        '|ANISOTROPIC': true,
        '|PRESSURED': true,
        '|VIRTUAL': true
      },
      nodes: {
        collisionOnly: true,
        selfCollision: true,
        nonCollidable: true,
        wheelHub: true,
        mount: true,
        fixed: true,
        external: true
      },
      surfaces: {
        NORMALTYPE: true,
        NONCOLLIDABLE: true,
        PRESSURE: true
      },
      kinematics: {
        torsionbars: true,
        rails: true,
        slideNodes: true,
        thrusters: true,
        couplers: true,
        props: true,
        lights: true
      }
    });
  }, []);

  const hasActiveTypeFilter = useMemo(() => {
    if (!typeFilters) return false;
    const b = typeFilters.beams || {};
    const n = typeFilters.nodes || {};
    const s = typeFilters.surfaces || {};
    const k = typeFilters.kinematics || {};
    return (
      Object.values(b).some((v) => v === false) ||
      Object.values(n).some((v) => v === false) ||
      Object.values(s).some((v) => v === false) ||
      Object.values(k).some((v) => v === false)
    );
  }, [typeFilters]);

  const isNormalClean =
    colorMode === 'default' &&
    !activeHeatmap &&
    !hasActiveIsolation &&
    !hasActiveTypeFilter &&
    !activeCrashGroup;

  const handleResetToNormal = useCallback(() => {
    setColorMode('default');
    setActiveHeatmap(null);
    showAllTypes();
    setActiveCrashGroup(null);
    clearAllIsolation();
    setHudActiveTab('parts');
    setIsColorHudCollapsed(false);
  }, [showAllTypes, clearAllIsolation]);

  const { nodeMode: effectiveNodeColorMode, beamMode: effectiveBeamColorMode } = useMemo(() => {
    return computeEffectiveColorModes({
      activeHeatmap,
      colorMode,
      hudActiveTab,
      hasActiveTypeFilter
    });
  }, [activeHeatmap, colorMode, hudActiveTab, hasActiveTypeFilter]);

  const vehicleCounts = useMemo(() => {
    if (!jbeamParts)
      return {
        beamCounts: {},
        nodeCounts: {},
        surfaceCounts: {},
        totalBeams: 0,
        totalNodes: 0,
        totalSurfaces: 0,
        localNodeCount: 0,
        externalNodeCount: 0
      };
    const partKeys = Object.keys(jbeamParts).filter((k) => k !== '__meta');
    const beams = {};
    const nodes = {};
    const tris = {};
    const quads = {};
    for (const pk of partKeys) {
      const p = jbeamParts[pk];
      if (!p) continue;
      if (p.beams) Object.assign(beams, p.beams);
      if (p.hydros) Object.assign(beams, p.hydros);
      if (p.nodes) Object.assign(nodes, p.nodes);
      if (p.triangles) Object.assign(tris, p.triangles);
      if (p.quads) Object.assign(quads, p.quads);
    }
    const counts = countVehicleElementTypes(beams, nodes, tris, quads, externalNodes);
    const localNodeCount = Object.keys(nodes).filter((k) => k !== '__meta').length;
    const totalExternalNodes = counts.nodeCounts?.external || 0;
    return {
      ...counts,
      localNodeCount,
      externalNodeCount: totalExternalNodes,
      totalBeams: Object.keys(beams).filter((k) => k !== '__meta').length,
      totalNodes: localNodeCount + totalExternalNodes,
      totalSurfaces:
        Object.keys(tris).filter((k) => k !== '__meta').length +
        Object.keys(quads).filter((k) => k !== '__meta').length
    };
  }, [jbeamParts, externalNodes]);

  return {
    isHudOpen,
    setIsHudOpen,
    hudActiveTab,
    setHudActiveTab,
    activeHeatmap,
    setActiveHeatmap,
    isColorHudCollapsed,
    setIsColorHudCollapsed,
    typeFilters,
    setTypeFilters,
    toggleTypeFilter,
    soloTypeFilter,
    resetTypeFilterGroup,
    showAllTypes,
    hasActiveTypeFilter,
    isNormalClean,
    handleResetToNormal,
    effectiveNodeColorMode,
    effectiveBeamColorMode,
    vehicleCounts
  };
}
