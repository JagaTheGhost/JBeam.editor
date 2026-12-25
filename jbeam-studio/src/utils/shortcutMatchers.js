const WORKSPACE_SHORTCUT_MAP = {
  Digit1: 'jbeam',
  Digit2: 'assembly',
  Digit3: 'mechanical',
  Digit4: 'systems',
  Digit5: 'parts_library'
};

const WORKSPACE_KEY_MAP = {
  1: 'jbeam',
  2: 'assembly',
  3: 'mechanical',
  4: 'systems',
  5: 'parts_library'
};

export function matchWorkspaceShortcut(e) {
  if (!e || !(e.ctrlKey || e.metaKey) || !e.altKey || e.shiftKey) return null;
  return WORKSPACE_SHORTCUT_MAP[e.code] || WORKSPACE_KEY_MAP[e.key] || null;
}

const APP_SHORTCUT_MAP = {
  s: 'save',
  n: 'newFile',
  o: 'openFile',
  w: 'closeTab',
  b: 'toggleLeftSidebar',
  j: 'toggleRightSidebar',
  r: 'reloadVehicle',
  '`': 'toggleBottomPanel',
  '\\': 'cycleLayout'
};

export function matchAppShortcut(e) {
  if (!e || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return null;
  const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
  return APP_SHORTCUT_MAP[key] || null;
}

export function matchSettingsShortcut(e) {
  return Boolean(e && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === ',');
}

export function isViewportEditableTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function' && target.closest('.monaco-editor')) return true;
  return false;
}

export function hasViewportModifier(e) {
  return Boolean(e && (e.ctrlKey || e.metaKey || e.altKey));
}
