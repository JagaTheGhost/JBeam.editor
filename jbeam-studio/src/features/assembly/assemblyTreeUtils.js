/**
 * Pure helper utilities for AssemblyManager slot tree filtering, formatting, and paint color conversion.
 */

export function safeFormatStr(val, fallback = '') {
  if (val == null) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (typeof val === 'object') {
    if (typeof val.txt === 'string') return val.txt;
    if (typeof val.description === 'string') return val.description;
    if (typeof val.name === 'string') return val.name;
    if (typeof val.title === 'string') return val.title;
    return fallback;
  }
  return String(val);
}

/**
 * Strips raw BeamNG localization prefixes (e.g. "ui.vehicleconfig.information.name: BRAND BRAND")
 * and extracts user-friendly readable titles.
 */
export function cleanLocalizationString(rawStr, fallback = '') {
  if (!rawStr) return fallback;
  let str = safeFormatStr(rawStr, fallback);
  if (!str) return fallback;
  if (str.includes(':')) {
    const afterColon = str.split(':').slice(1).join(':').trim();
    if (afterColon && !afterColon.startsWith('ui.')) {
      return afterColon;
    }
  }
  if (str.startsWith('ui.')) {
    const parts = str.split('.');
    return parts[parts.length - 1];
  }
  return str;
}

/**
 * Recursively collects { [slotName]: chosenPart } for a slot and all nested child slots.
 */
export function collectSlotSubtreeSelections(slotItem, acc = {}) {
  if (!slotItem) return acc;
  if (slotItem.slotName && slotItem.slotName !== 'root') {
    acc[slotItem.slotName] = slotItem.isNone ? '' : safeFormatStr(slotItem.chosenPart, '');
  }
  const childSlots = slotItem.child?.slots || [];
  for (const sub of childSlots) {
    collectSlotSubtreeSelections(sub, acc);
  }
  return acc;
}

/**
 * Finds `targetPartName` inside an assemblyTree and returns a Set of that part
 * plus all descendant partNames in its subtree.
 */
export function collectSubtreePartNames(rootNode, targetPartName) {
  const out = new Set();
  if (!rootNode || !targetPartName) return out;

  const gather = (partNode) => {
    if (!partNode) return;
    if (partNode.partName) out.add(partNode.partName);
    for (const slot of partNode.slots || []) {
      if (slot?.child) gather(slot.child);
    }
  };

  const findTarget = (partNode) => {
    if (!partNode) return false;
    if (partNode.partName === targetPartName) {
      gather(partNode);
      return true;
    }
    for (const slot of partNode.slots || []) {
      if (slot?.child && findTarget(slot.child)) return true;
    }
    return false;
  };

  findTarget(rootNode);
  if (out.size === 0) out.add(targetPartName);
  return out;
}

/**
 * Checks recursively whether a slot node or any of its descendants match the search filter / diff / populated filters.
 */
export function slotNodeMatchesFilters(
  slotItem,
  filterLower,
  onlyChanged,
  onlyPopulated,
  compareSelections
) {
  if (!slotItem) return false;
  const sSlotName = safeFormatStr(slotItem.slotName, '').toLowerCase();
  const sDesc = safeFormatStr(slotItem.description, '').toLowerCase();
  const sChosen = safeFormatStr(slotItem.chosenPart, '').toLowerCase();

  const matchesText =
    !filterLower ||
    sSlotName.includes(filterLower) ||
    sDesc.includes(filterLower) ||
    sChosen.includes(filterLower);

  const isPopulatedOk =
    !onlyPopulated || slotItem.slotName === 'root' || (!slotItem.isNone && Boolean(sChosen));

  const isDifferent =
    !onlyChanged ||
    !compareSelections ||
    (slotItem.slotName !== 'root' &&
      (compareSelections[slotItem.slotName] ?? '') !==
        (slotItem.isNone ? '' : safeFormatStr(slotItem.chosenPart, '')));

  if (matchesText && isPopulatedOk && (!onlyChanged || isDifferent)) {
    return true;
  }

  const childSlots = slotItem.child?.slots || [];
  for (const sub of childSlots) {
    if (slotNodeMatchesFilters(sub, filterLower, onlyChanged, onlyPopulated, compareSelections)) {
      return true;
    }
  }
  return false;
}

export function rgbaArrayToHex(baseColor) {
  if (!Array.isArray(baseColor) || baseColor.length < 3) return '#ffffff';
  const toHex = (n) =>
    Math.max(0, Math.min(255, Math.round((Number(n) || 0) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(baseColor[0])}${toHex(baseColor[1])}${toHex(baseColor[2])}`;
}

export function hexToRgbaArray(hex, alpha = 1) {
  const clean = (hex || '#ffffff').replace('#', '');
  if (clean.length !== 6) return [1, 1, 1, alpha];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [Number(r.toFixed(3)), Number(g.toFixed(3)), Number(b.toFixed(3)), alpha];
}

/**
 * Error boundary for Assembly tree
 */
