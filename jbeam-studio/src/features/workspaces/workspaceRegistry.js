/**
 * JBeam Studio - Extensible Workspace Registry & Persistence
 *
 * Defines the top-level workspaces (JBeam, Assembly, Mechanical) and provides
 * schema-driven metadata, future workspace extension points, per-workspace layout
 * persistence, and pure configuration comparison helpers.
 */

export const WORKSPACE_STORAGE_KEY = 'jbeam_editor_workspaces_v1';
export const WORKSPACE_PREFS_VERSION = 1;

export const WORKSPACES = [
  {
    id: 'jbeam',
    label: 'JBeam',
    shortcut: 'Ctrl+Alt+1',
    description: 'Spatial node, beam & surface modeling alongside live AST JBeam code',
    capabilities: {
      usesKeepAliveViewport: true,
      usesCodeEditor: true,
      usesStatusBar: true,
      preferredViewportSource: null, // preserves user's Document / Open Tabs / Assembled toggle
      preferredMeshRenderMode: 'ghost'
    },
    defaults: {
      leftSidebarOpen: true,
      rightSidebarOpen: true,
      bottomPanelOpen: false
    }
  },
  {
    id: 'assembly',
    label: 'Assembly',
    shortcut: 'Ctrl+Alt+2',
    description:
      'Vehicle Configurator: full-width Slot Tree, 3D Shaded Showcase, Tuning, Paints & Diff',
    capabilities: {
      usesKeepAliveViewport: true,
      usesCodeEditor: false,
      usesStatusBar: true,
      preferredViewportSource: 'assembly',
      preferredMeshRenderMode: 'shaded'
    },
    defaults: {
      leftWidth: 365,
      rightWidth: 345,
      rightSubTab: 'tuning', // 'tuning' | 'paint' | 'compare'
      showJBeamOverlay: false
    }
  },
  {
    id: 'mechanical',
    label: 'Mechanical',
    shortcut: 'Ctrl+Alt+3',
    description:
      'Powertrain & Drivetrain Lab: Flow Topology, Interactive Dyno, Gearing, Balance & 3D X-Ray',
    capabilities: {
      usesKeepAliveViewport: true,
      usesCodeEditor: true, // optional Reveal-in-Code drawer
      usesStatusBar: true,
      preferredViewportSource: 'assembly',
      preferredMeshRenderMode: 'ghost'
    },
    defaults: {
      leftWidth: 295,
      rightWidth: 335,
      centerView: 'flow_dyno', // 'flow_dyno' | 'dyno_focus' | 'suspension_balance'
      xraySplitOpen: false,
      codeSplitOpen: false
    }
  },
  {
    id: 'systems',
    label: 'Systems',
    shortcut: 'Ctrl+Alt+4',
    description: 'Triggers, Light Cones, GlowMaps, Props, Cameras & Openables Studio',
    capabilities: {
      usesKeepAliveViewport: true,
      usesCodeEditor: true,
      usesStatusBar: true,
      preferredViewportSource: null,
      preferredMeshRenderMode: 'shaded'
    },
    defaults: {
      leftWidth: 280,
      rightWidth: 335,
      viewMode: 'split', // combined '3D & Code' split view
      activeFilter: 'all' // 'all' | 'triggers' | 'lights' | 'props' | 'cameras'
    }
  }
];

export const VALID_WORKSPACE_IDS = WORKSPACES.map((w) => w.id);

export const FUTURE_WORKSPACE_TEMPLATES = [
  {
    id: 'gauges',
    label: 'Gauges & UI',
    status: 'planned',
    description: 'Dashboard HTML/SVG props, needles & glow-map authoring'
  },
  {
    id: 'shading',
    label: 'Materials',
    status: 'planned',
    description: 'PBR materials.json & Flexbody UV texture inspector'
  }
];

export const DEFAULT_WORKSPACE_PREFS = {
  version: WORKSPACE_PREFS_VERSION,
  activeWorkspace: 'jbeam',
  assembly: {
    leftWidth: 365,
    rightWidth: 345,
    rightSubTab: 'tuning',
    showJBeamOverlay: false
  },
  mechanical: {
    leftWidth: 275,
    rightWidth: 420,
    centerView: 'powertrain',
    companionTab: 'split' // 'inspector' | 'split' (3D & Code)
  },
  systems: {
    leftWidth: 280,
    rightWidth: 335,
    viewMode: 'split', // combined '3D & Code' split view
    activeFilter: 'all' // 'all' | 'triggers' | 'lights' | 'props' | 'cameras'
  },
  parts_library: {
    leftWidth: 270,
    rightWidth: 420,
    browseMode: 'vehicles',
    pageSize: 24
  }
};

function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function getSafeStorage(storageOverride = null) {
  if (storageOverride) return storageOverride;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function getWorkspaceById(id) {
  return WORKSPACES.find((w) => w.id === id) || WORKSPACES[0];
}

export function sanitizeWorkspacePrefs(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_WORKSPACE_PREFS,
      assembly: { ...DEFAULT_WORKSPACE_PREFS.assembly },
      mechanical: { ...DEFAULT_WORKSPACE_PREFS.mechanical },
      systems: { ...DEFAULT_WORKSPACE_PREFS.systems },
      parts_library: { ...DEFAULT_WORKSPACE_PREFS.parts_library }
    };
  }
  if (raw.version !== undefined && raw.version !== WORKSPACE_PREFS_VERSION) {
    return {
      ...DEFAULT_WORKSPACE_PREFS,
      assembly: { ...DEFAULT_WORKSPACE_PREFS.assembly },
      mechanical: { ...DEFAULT_WORKSPACE_PREFS.mechanical },
      systems: { ...DEFAULT_WORKSPACE_PREFS.systems },
      parts_library: { ...DEFAULT_WORKSPACE_PREFS.parts_library }
    };
  }

  const validRightSubTabs = ['tuning', 'paint', 'compare'];
  const validCenterViews = ['powertrain', 'suspension'];
  const validCompanionTabs = ['inspector', 'split'];
  const validSystemsViewModes = ['split'];
  const validSystemsFilters = ['all', 'triggers', 'lights', 'props', 'cameras'];

  // Migrate legacy mechanical centerView keys cleanly
  const normalizeCenterView = (v) => {
    if (v === 'flow_dyno' || v === 'dyno_focus' || v === 'compare') return 'powertrain';
    if (v === 'suspension_balance') return 'suspension';
    return validCenterViews.includes(v) ? v : DEFAULT_WORKSPACE_PREFS.mechanical.centerView;
  };

  const activeWorkspace = VALID_WORKSPACE_IDS.includes(raw.activeWorkspace)
    ? raw.activeWorkspace
    : DEFAULT_WORKSPACE_PREFS.activeWorkspace;

  const rawAssembly = raw.assembly && typeof raw.assembly === 'object' ? raw.assembly : {};
  const rawMechanical = raw.mechanical && typeof raw.mechanical === 'object' ? raw.mechanical : {};
  const rawSystems = raw.systems && typeof raw.systems === 'object' ? raw.systems : {};
  const rawPartsLib =
    raw.parts_library && typeof raw.parts_library === 'object' ? raw.parts_library : {};
  const validBrowseModes = ['vehicles', 'parts', 'chassis'];

  return {
    version: WORKSPACE_PREFS_VERSION,
    activeWorkspace,
    assembly: {
      leftWidth: clampNumber(
        rawAssembly.leftWidth,
        260,
        560,
        DEFAULT_WORKSPACE_PREFS.assembly.leftWidth
      ),
      rightWidth: clampNumber(
        rawAssembly.rightWidth,
        260,
        520,
        DEFAULT_WORKSPACE_PREFS.assembly.rightWidth
      ),
      rightSubTab: validRightSubTabs.includes(rawAssembly.rightSubTab)
        ? rawAssembly.rightSubTab
        : DEFAULT_WORKSPACE_PREFS.assembly.rightSubTab,
      showJBeamOverlay: Boolean(rawAssembly.showJBeamOverlay)
    },
    mechanical: {
      leftWidth: clampNumber(
        rawMechanical.leftWidth,
        220,
        440,
        DEFAULT_WORKSPACE_PREFS.mechanical.leftWidth
      ),
      rightWidth: clampNumber(
        rawMechanical.rightWidth,
        280,
        820,
        DEFAULT_WORKSPACE_PREFS.mechanical.rightWidth
      ),
      centerView: normalizeCenterView(rawMechanical.centerView),
      companionTab: validCompanionTabs.includes(rawMechanical.companionTab)
        ? rawMechanical.companionTab
        : rawMechanical.companionTab === 'xray' ||
            rawMechanical.companionTab === 'code' ||
            rawMechanical.xraySplitOpen ||
            rawMechanical.codeSplitOpen
          ? 'split'
          : DEFAULT_WORKSPACE_PREFS.mechanical.companionTab
    },
    systems: {
      leftWidth: clampNumber(
        rawSystems.leftWidth,
        220,
        440,
        DEFAULT_WORKSPACE_PREFS.systems.leftWidth
      ),
      rightWidth: clampNumber(
        rawSystems.rightWidth,
        260,
        520,
        DEFAULT_WORKSPACE_PREFS.systems.rightWidth
      ),
      viewMode: 'split',
      activeFilter: validSystemsFilters.includes(rawSystems.activeFilter)
        ? rawSystems.activeFilter
        : DEFAULT_WORKSPACE_PREFS.systems.activeFilter
    },
    parts_library: {
      leftWidth: clampNumber(
        rawPartsLib.leftWidth,
        220,
        420,
        DEFAULT_WORKSPACE_PREFS.parts_library.leftWidth
      ),
      rightWidth: clampNumber(
        rawPartsLib.rightWidth,
        300,
        680,
        DEFAULT_WORKSPACE_PREFS.parts_library.rightWidth
      ),
      browseMode: validBrowseModes.includes(rawPartsLib.browseMode)
        ? rawPartsLib.browseMode
        : DEFAULT_WORKSPACE_PREFS.parts_library.browseMode,
      pageSize: clampNumber(
        rawPartsLib.pageSize,
        12,
        60,
        DEFAULT_WORKSPACE_PREFS.parts_library.pageSize
      )
    }
  };
}

export function loadWorkspacePrefs(storageOverride = null) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return sanitizeWorkspacePrefs(null);
  try {
    const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return sanitizeWorkspacePrefs(null);
    return sanitizeWorkspacePrefs(JSON.parse(raw));
  } catch {
    return sanitizeWorkspacePrefs(null);
  }
}

export function saveWorkspacePrefs(prefs, storageOverride = null) {
  const sanitized = sanitizeWorkspacePrefs({ ...prefs, version: WORKSPACE_PREFS_VERSION });
  const storage = getSafeStorage(storageOverride);
  if (storage) {
    try {
      storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore quota / security errors
    }
  }
  return sanitized;
}

/**
 * Computes structured differences between two .pc assembly tabs (slots & $vars)
 * for side-by-side comparison inside the Assembly workspace.
 */
export function computeConfigDiff(activeTab, compareTab) {
  if (!activeTab || !compareTab) {
    return { slotDiffs: [], varDiffs: [], sameRoot: true };
  }

  const aSlots = activeTab.slotSelections || {};
  const bSlots = compareTab.slotSelections || {};
  const slotKeys = new Set([...Object.keys(aSlots), ...Object.keys(bSlots)]);
  const slotDiffs = [];

  for (const slot of Array.from(slotKeys).sort()) {
    const activeVal = aSlots[slot] ?? '';
    const compareVal = bSlots[slot] ?? '';
    if (activeVal !== compareVal) {
      slotDiffs.push({
        slot,
        activeVal,
        compareVal
      });
    }
  }

  const aVars = activeTab.configVars || {};
  const bVars = compareTab.configVars || {};
  const varKeys = new Set([...Object.keys(aVars), ...Object.keys(bVars)]);
  const varDiffs = [];

  for (const varName of Array.from(varKeys).sort()) {
    const activeVal = aVars[varName];
    const compareVal = bVars[varName];
    if (activeVal !== compareVal) {
      varDiffs.push({
        varName,
        activeVal: activeVal !== undefined ? activeVal : null,
        compareVal: compareVal !== undefined ? compareVal : null
      });
    }
  }

  return {
    slotDiffs,
    varDiffs,
    sameRoot: (activeTab.rootPart || '') === (compareTab.rootPart || '')
  };
}
