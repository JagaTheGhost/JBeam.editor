/**
 * JBeam Studio - BeamNG *.interaction.json (v2) Loader & Merger
 * Parity with lua/common/jbeam/interaction.lua:
 * - Uses JBeam Studio's SJSON parser (handles // comments and trailing commas found in vanilla files)
 * - Enforces fileversion === 2
 * - Merges common + vehicle interaction files (vehicle entries override common)
 * - Applies optional components.actionIconOverrides
 * - Formats grouped action lists compatible with TRIGGER_ACTIONS
 */
import { decodeWithMeta } from './sjsonParser.js';

export const SUPPORTED_INTERACTION_FILE_VERSION = 2;

function toPlainObject(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (k === '__meta') continue;
    out[k] = v;
  }
  return out;
}

/**
 * Parses a single *.interaction.json file using SJSON decoding.
 * Returns null if invalid or unsupported fileversion.
 */
export function parseInteractionJson(text, filePath = 'interaction.json') {
  if (!text || typeof text !== 'string') return null;
  try {
    const bundle = decodeWithMeta(text, filePath, false);
    const data = bundle?.data;
    if (!data || typeof data !== 'object') return null;
    if (data.fileversion !== SUPPORTED_INTERACTION_FILE_VERSION) {
      return null;
    }
    const actionsRaw = toPlainObject(data.actions);
    const actions = {};
    for (const [actionId, rawDef] of Object.entries(actionsRaw)) {
      if (!rawDef || typeof rawDef !== 'object') continue;
      const def = toPlainObject(rawDef);
      actions[actionId] = {
        ...def,
        source: filePath
      };
    }
    return {
      fileversion: data.fileversion,
      interactionGroups: toPlainObject(data.interactionGroups),
      actionCategories: toPlainObject(data.actionCategories),
      actions
    };
  } catch {
    return null;
  }
}

/**
 * Merges multiple parsed interaction files in priority order (later files override earlier ones),
 * and optionally applies vehicle.components.actionIconOverrides.
 *
 * @param {Array<{path: string, content: string}>} files - Ordered list (common first, vehicle last)
 * @param {Object|null} [iconOverrides=null] - Optional map of actionName -> icon string
 * @returns {{ interactionGroups: Object, actionCategories: Object, actions: Object, groupedActions: Array }}
 */
export function loadInteractionCatalog(files = [], iconOverrides = null) {
  const interactionGroups = {};
  const actionCategories = {};
  const actions = {};

  for (const file of files) {
    const parsed = parseInteractionJson(file?.content, file?.path || 'interaction.json');
    if (!parsed) continue;
    Object.assign(interactionGroups, parsed.interactionGroups);
    Object.assign(actionCategories, parsed.actionCategories);
    Object.assign(actions, parsed.actions);
  }

  if (iconOverrides && typeof iconOverrides === 'object') {
    for (const [actionName, icon] of Object.entries(iconOverrides)) {
      if (typeof icon === 'string' && actions[actionName]) {
        actions[actionName].icon = icon;
      }
    }
  }

  // Group actions by category (falling back to 'Vehicle' / 'Common')
  const groupsMap = new Map();
  const entries = Object.entries(actions).sort(
    (a, b) => (Number(a[1]?.order) || 9999) - (Number(b[1]?.order) || 9999)
  );
  for (const [id, def] of entries) {
    const catKey = typeof def.cat === 'string' && def.cat ? def.cat : 'vehicle_specific';
    const catLabel =
      (typeof actionCategories[catKey]?.title === 'string' && actionCategories[catKey].title) ||
      (catKey === 'vehicle_specific' ? 'Vehicle Interactions' : catKey);
    if (!groupsMap.has(catLabel)) {
      groupsMap.set(catLabel, []);
    }
    const label =
      typeof def.title === 'string' && def.title
        ? def.title
        : typeof def.name === 'string' && def.name
          ? def.name
          : id;
    groupsMap.get(catLabel).push({
      id,
      label,
      desc: typeof def.desc === 'string' ? def.desc : '',
      icon: typeof def.icon === 'string' ? def.icon : null,
      order: Number(def.order) || 0,
      source: def.source
    });
  }

  const groupedActions = [];
  for (const [group, list] of groupsMap.entries()) {
    groupedActions.push({ group, actions: list });
  }

  return { interactionGroups, actionCategories, actions, groupedActions };
}

/**
 * Merges dynamically loaded interaction groups ahead of a static fallback list (like TRIGGER_ACTIONS),
 * deduplicating by action id.
 */
export function mergeTriggerActionGroups(dynamicGroups = [], fallbackGroups = []) {
  const seen = new Set();
  const result = [];

  for (const grp of dynamicGroups) {
    const filtered = (grp.actions || []).filter((a) => {
      if (!a?.id || seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
    if (filtered.length > 0) result.push({ ...grp, actions: filtered });
  }

  for (const grp of fallbackGroups) {
    const filtered = (grp.actions || []).filter((a) => {
      if (!a?.id || seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
    if (filtered.length > 0) result.push({ ...grp, actions: filtered });
  }

  return result;
}
