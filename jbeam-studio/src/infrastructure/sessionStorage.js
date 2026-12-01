/**
 * Infrastructure boundary for browser/Electron localStorage session persistence.
 * Preserves existing storage keys and data contracts while keeping callers
 * independent of direct localStorage / JSON error handling.
 */

export const STORAGE_KEYS = {
  OPEN_TABS: 'jbeam_studio_open_tabs',
  ACTIVE_TAB_ID: 'jbeam_studio_active_tab_id',
  WORKSPACE_PATH: 'jbeam_studio_workspace_path',
  BETA_CAUTION_SUPPRESSED: 'jbeam_beta_caution_suppressed_version',
  VIEWPORT_BG: 'jbeam_viewport_bg'
};

function getStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadSavedOpenTabs() {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEYS.OPEN_TABS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOpenTabs(tabs) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    if (!tabs || tabs.length === 0) {
      storage.removeItem(STORAGE_KEYS.OPEN_TABS);
    } else {
      storage.setItem(STORAGE_KEYS.OPEN_TABS, JSON.stringify(tabs));
    }
    return true;
  } catch {
    return false;
  }
}

export function loadActiveTabId() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(STORAGE_KEYS.ACTIVE_TAB_ID) || null;
  } catch {
    return null;
  }
}

export function saveActiveTabId(tabId) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    if (!tabId) {
      storage.removeItem(STORAGE_KEYS.ACTIVE_TAB_ID);
    } else {
      storage.setItem(STORAGE_KEYS.ACTIVE_TAB_ID, String(tabId));
    }
    return true;
  } catch {
    return false;
  }
}

export function loadSavedWorkspacePath() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(STORAGE_KEYS.WORKSPACE_PATH) || null;
  } catch {
    return null;
  }
}

export function saveWorkspacePath(folderPath) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    if (!folderPath) {
      storage.removeItem(STORAGE_KEYS.WORKSPACE_PATH);
    } else {
      storage.setItem(STORAGE_KEYS.WORKSPACE_PATH, String(folderPath));
    }
    return true;
  } catch {
    return false;
  }
}

export function isBetaCautionSuppressed(appVersion) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    return storage.getItem(STORAGE_KEYS.BETA_CAUTION_SUPPRESSED) === appVersion;
  } catch {
    return false;
  }
}

export function setBetaCautionSuppressed(appVersion, suppressed = true) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    if (suppressed && appVersion) {
      storage.setItem(STORAGE_KEYS.BETA_CAUTION_SUPPRESSED, appVersion);
    } else {
      storage.removeItem(STORAGE_KEYS.BETA_CAUTION_SUPPRESSED);
    }
    return true;
  } catch {
    return false;
  }
}

export function loadViewportBgPreset(fallback = 'editorGray') {
  const storage = getStorage();
  if (!storage) return fallback;
  try {
    return storage.getItem(STORAGE_KEYS.VIEWPORT_BG) || fallback;
  } catch {
    return fallback;
  }
}

export function saveViewportBgPreset(presetId) {
  const storage = getStorage();
  if (!storage) return false;
  try {
    if (presetId) {
      storage.setItem(STORAGE_KEYS.VIEWPORT_BG, String(presetId));
    }
    return true;
  } catch {
    return false;
  }
}
