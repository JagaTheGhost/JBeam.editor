/**
 * App-Wide Settings Store for JBeam.editor
 * Persists user preferences in localStorage ('jbeam_editor_settings').
 */

export const SETTINGS_STORAGE_KEY = 'jbeam_editor_settings';

export const DEFAULT_APP_SETTINGS = {
  // General
  restoreWorkspaceOnStartup: true,
  autoCheckUpdates: true,
  confirmDeletes: true,
  autoLoadCommonParts: true,
  includeCommonInSlotDropdowns: false,
  defaultAuthor: 'BeamModder',
  maxRecentWorkspaces: 8,

  // Accessibility
  uiScale: 1,
  highContrastUi: false,
  reducedMotion: false,
  alwaysShowFocusRings: false,
  largeHitTargets: false,

  // Code Editor (Monaco)
  editorFontSize: 13,
  editorTabSize: 2,
  editorWordWrap: 'off',
  editorMinimap: true,
  editorLineNumbers: 'on',
  editorBracketGuides: true,
  editorHoverDocs: true,
  editorWhitespace: 'none', // 'none' | 'selection' | 'boundary'
  editorFontLigatures: false,
  editorSmoothScrolling: true,
  editorAutoCloseBrackets: true,
  editorHighlightActiveLine: true,

  // 3D Viewport & Shapes
  nodeShapeMode: '2d', // '2d' clean scalable spheres ('3d' supported in visualizers)
  beamShapeMode: '2d', // '2d' clean scalable lines ('3d' supported in visualizers)
  nodeScale: 1.0, // 0.4 - 2.5
  beamThickness: 1.0, // 0.5 - 3.0
  triangleOpacity: 0.32, // 0.04 - 0.90
  lightIntensity: 1.0, // 0.4 - 2.0
  showGrid: true,
  showGizmo: true,
  viewportFov: 45, // 30 - 75
  viewportPixelRatioCap: 2, // 1 | 1.5 | 2
  renderQualityPreset: 'balanced', // 'performance' | 'balanced' | 'ultra'
  viewportAntialias: true,
  viewportToneMapping: 'aces', // 'aces' | 'neutral' | 'none'
  daeOpacityDefault: 1.0, // 0.2 - 1.0
  viewportProjection: 'perspective', // 'perspective' | 'orthographic'
  cameraSensitivity: 1.0, // 0.4 - 2.0
  showNodeLabelsDefault: false,
  showBackfaces: true,

  // Modeling & Physics
  viewportBg: 'editorGray',
  defaultSymmetry: true,
  symmetryTolerance: 0.01,
  defaultGridSnap: 0.1,
  strictValidation: false,
  autoHighlightCodeOn3DSelect: true,
  autoSelectMirrorPair: false,
  defaultNodeWeight: 5.0,
  defaultBeamSpring: 1500000,
  defaultBeamDamp: 120,

  // Live SimConnection
  simHost: '127.0.0.1',
  simPort: 64256,
  autoReloadSimOnSave: false,
  simPollIntervalMs: 100,

  // BeamNG.drive Common Parts Access (Permission-gated)
  beamngCommonAccess: 'ask', // 'ask' | 'granted' | 'denied'
  beamngGamePath: '',

  // Feedback & Diagnostics Backend URL (empty = built-in HTTPS default)
  feedbackApiUrl: '',

  // Privacy & Diagnostics Preferences (Phase 7)
  defaultAttachDiagnostics: false,
  diagnosticLogRetentionFiles: 5,
  crashDumpRetentionCount: 5
};

export const LAYOUT_STORAGE_KEY = 'jbeam_editor_layout';
export const LAYOUT_PREFS_VERSION = 1;

export const DEFAULT_LAYOUT_PREFS = {
  version: LAYOUT_PREFS_VERSION,
  leftTab: 'files', // 'files' | 'assembly' | 'meshes'
  rightTab: 'inspector', // 'inspector' | 'structure'
  leftSidebarOpen: true,
  rightSidebarOpen: true,
  bottomPanelOpen: true,
  leftSidebarWidth: 300, // 300 - 900
  rightSidebarWidth: 340, // 340 - 520
  bottomPanelHeight: 170, // 80 - 450
  layoutMode: 'hybrid', // 'viewport' | 'code' | 'hybrid'
  splitRatio: 50 // 15 - 85
};

const VALID_LEFT_TABS = new Set(['files', 'assembly', 'meshes']);
const VALID_RIGHT_TABS = new Set(['inspector', 'structure']);
const VALID_LAYOUT_MODES = new Set(['viewport', 'code', 'hybrid']);

function clampFinite(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function sanitizeLayoutPrefs(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== LAYOUT_PREFS_VERSION) {
    return { ...DEFAULT_LAYOUT_PREFS };
  }
  return {
    version: LAYOUT_PREFS_VERSION,
    leftTab: VALID_LEFT_TABS.has(raw.leftTab) ? raw.leftTab : DEFAULT_LAYOUT_PREFS.leftTab,
    rightTab: VALID_RIGHT_TABS.has(raw.rightTab) ? raw.rightTab : DEFAULT_LAYOUT_PREFS.rightTab,
    leftSidebarOpen:
      typeof raw.leftSidebarOpen === 'boolean'
        ? raw.leftSidebarOpen
        : DEFAULT_LAYOUT_PREFS.leftSidebarOpen,
    rightSidebarOpen:
      typeof raw.rightSidebarOpen === 'boolean'
        ? raw.rightSidebarOpen
        : DEFAULT_LAYOUT_PREFS.rightSidebarOpen,
    bottomPanelOpen:
      typeof raw.bottomPanelOpen === 'boolean'
        ? raw.bottomPanelOpen
        : DEFAULT_LAYOUT_PREFS.bottomPanelOpen,
    leftSidebarWidth: clampFinite(
      raw.leftSidebarWidth,
      300,
      900,
      DEFAULT_LAYOUT_PREFS.leftSidebarWidth
    ),
    rightSidebarWidth: clampFinite(
      raw.rightSidebarWidth,
      340,
      520,
      DEFAULT_LAYOUT_PREFS.rightSidebarWidth
    ),
    bottomPanelHeight: clampFinite(
      raw.bottomPanelHeight,
      80,
      450,
      DEFAULT_LAYOUT_PREFS.bottomPanelHeight
    ),
    layoutMode: VALID_LAYOUT_MODES.has(raw.layoutMode)
      ? raw.layoutMode
      : DEFAULT_LAYOUT_PREFS.layoutMode,
    splitRatio: clampFinite(raw.splitRatio, 15, 85, DEFAULT_LAYOUT_PREFS.splitRatio)
  };
}

export function loadLayoutPrefs(
  storage = typeof window !== 'undefined' ? window.localStorage : null
) {
  if (!storage) return { ...DEFAULT_LAYOUT_PREFS };
  try {
    const raw = storage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYOUT_PREFS };
    return sanitizeLayoutPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_LAYOUT_PREFS };
  }
}

export function saveLayoutPrefs(
  prefs,
  storage = typeof window !== 'undefined' ? window.localStorage : null
) {
  const sanitized = sanitizeLayoutPrefs({ ...(prefs || {}), version: LAYOUT_PREFS_VERSION });
  if (storage) {
    try {
      storage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore quota errors
    }
  }
  return sanitized;
}

export function loadAppSettings() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_APP_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_APP_SETTINGS };
    return { ...DEFAULT_APP_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(settings) {
  const merged = { ...DEFAULT_APP_SETTINGS, ...(settings || {}) };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore quota errors
    }
  }
  return merged;
}
