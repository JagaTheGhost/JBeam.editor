import assert from 'node:assert/strict';
import {
  LAYOUT_STORAGE_KEY,
  LAYOUT_PREFS_VERSION,
  DEFAULT_LAYOUT_PREFS,
  sanitizeLayoutPrefs,
  loadLayoutPrefs,
  saveLayoutPrefs
} from '../src/utils/appSettings.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    }
  };
}

export function runLayoutPersistenceTests() {
  console.log('--- Running Layout Persistence & Sanitization Tests ---');

  // 1. Defaults on empty/missing storage
  const storage = createMemoryStorage();
  const initial = loadLayoutPrefs(storage);
  assert.deepEqual(initial, DEFAULT_LAYOUT_PREFS);

  // 2. Round-trip save and load
  const saved = saveLayoutPrefs(
    {
      leftTab: 'assembly',
      rightTab: 'structure',
      leftSidebarOpen: false,
      rightSidebarOpen: true,
      bottomPanelOpen: false,
      leftSidebarWidth: 420,
      rightSidebarWidth: 380,
      bottomPanelHeight: 240,
      layoutMode: 'viewport',
      splitRatio: 62
    },
    storage
  );

  assert.equal(saved.version, LAYOUT_PREFS_VERSION);
  const loaded = loadLayoutPrefs(storage);
  assert.deepEqual(loaded, saved);
  assert.equal(loaded.leftTab, 'assembly');
  assert.equal(loaded.layoutMode, 'viewport');
  assert.equal(loaded.splitRatio, 62);

  // 3. Rejects outdated version & corrupted JSON safely
  storage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ version: 999, leftTab: 'assembly' }));
  assert.deepEqual(loadLayoutPrefs(storage), DEFAULT_LAYOUT_PREFS);

  storage.setItem(LAYOUT_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadLayoutPrefs(storage), DEFAULT_LAYOUT_PREFS);

  // 4. Sanitizes invalid enums and clamps out-of-range dimensions
  const clamped = sanitizeLayoutPrefs({
    version: LAYOUT_PREFS_VERSION,
    leftTab: 'code', // deprecated in left sidebar -> falls back to 'files'
    rightTab: 'unknown', // invalid -> falls back to 'inspector'
    leftSidebarOpen: 'yes', // non-boolean -> falls back to true
    rightSidebarOpen: false,
    bottomPanelOpen: true,
    leftSidebarWidth: 50, // below min 180 -> clamped to 180
    rightSidebarWidth: 9999, // above max 520 -> clamped to 520
    bottomPanelHeight: NaN, // NaN -> fallback 170
    layoutMode: 'invalid', // invalid -> fallback 'hybrid'
    splitRatio: 99 // above max 85 -> clamped to 85
  });

  assert.equal(clamped.leftTab, 'files');
  assert.equal(clamped.rightTab, 'inspector');
  assert.equal(clamped.leftSidebarOpen, true);
  assert.equal(clamped.rightSidebarOpen, false);
  assert.equal(clamped.leftSidebarWidth, 180);
  assert.equal(clamped.rightSidebarWidth, 520);
  assert.equal(clamped.bottomPanelHeight, 170);
  assert.equal(clamped.layoutMode, 'hybrid');
  assert.equal(clamped.splitRatio, 85);

  console.log('✓ Layout persistence, versioning, clamping & fallback tests passed!');
}
