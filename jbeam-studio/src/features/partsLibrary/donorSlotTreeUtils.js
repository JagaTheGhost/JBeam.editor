/**
 * Pure utilities to build a BeamNG Vehicle Config - Parts style slot tree
 * from indexed donor parts and optional .pc config partsMap.
 */

export function buildDonorPartsIndex(partsList = [], vehicleId = '') {
  const partsByKey = new Map();
  const partsBySlotType = new Map();

  // Prefer vehicle's own parts over common parts if keys collide
  const sorted = [...(partsList || [])].sort((a, b) => {
    const aOwn = a.vehicleId === vehicleId ? 0 : 1;
    const bOwn = b.vehicleId === vehicleId ? 0 : 1;
    return aOwn - bOwn;
  });

  for (const p of sorted) {
    if (!p?.partKey) continue;
    if (!partsByKey.has(p.partKey)) {
      partsByKey.set(p.partKey, p);
    }
    const types =
      Array.isArray(p.slotTypes) && p.slotTypes.length > 0
        ? p.slotTypes
        : p.slotType
          ? String(p.slotType)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
    for (const st of types) {
      if (!partsBySlotType.has(st)) partsBySlotType.set(st, []);
      partsBySlotType.get(st).push(p);
    }
  }

  return { partsByKey, partsBySlotType };
}

export function findRootPartForVehicle(partsList = [], vehicleId = '', configPartsMap = null) {
  // 1. If config specifies main, use it
  if (configPartsMap && typeof configPartsMap.main === 'string' && configPartsMap.main.trim()) {
    const match = partsList.find((p) => p.partKey === configPartsMap.main.trim());
    if (match) return match;
  }

  // 2. Find parts with slotType 'main', preferring own vehicle & having slotDefs
  const mainParts = partsList.filter((p) => {
    const types = Array.isArray(p.slotTypes) ? p.slotTypes : [p.slotType];
    return types.includes('main');
  });

  if (mainParts.length > 0) {
    mainParts.sort((a, b) => {
      const aOwn = a.vehicleId === vehicleId ? 0 : 1;
      const bOwn = b.vehicleId === vehicleId ? 0 : 1;
      if (aOwn !== bOwn) return aOwn - bOwn;
      const aSlots = a.slotDefs?.length || 0;
      const bSlots = b.slotDefs?.length || 0;
      return bSlots - aSlots;
    });
    return mainParts[0];
  }

  return null;
}

function getCompatiblePartsForSlot(slotDef, partsBySlotType) {
  const allowTypes = slotDef?.allowTypes?.length ? slotDef.allowTypes : [slotDef.slotName];
  const denyTypes = new Set(slotDef?.denyTypes || []);
  const seen = new Set();
  const out = [];

  for (const allowType of allowTypes) {
    const cands = partsBySlotType.get(allowType) || [];
    for (const cand of cands) {
      if (seen.has(cand.partKey)) continue;
      const candTypes = Array.isArray(cand.slotTypes) ? cand.slotTypes : [cand.slotType];
      if (denyTypes.size > 0 && candTypes.some((t) => denyTypes.has(t))) continue;
      seen.add(cand.partKey);
      out.push(cand);
    }
  }

  out.sort((a, b) => (a.name || a.partKey).localeCompare(b.name || b.partKey));
  return out;
}

/**
 * Recursively builds the BeamNG-style slot tree.
 *
 * @param {object} params
 * @param {Array} params.partsList
 * @param {string} params.vehicleId
 * @param {object|null} params.configPartsMap - From selected .pc config (null in All Vehicle Parts mode)
 * @param {object} params.interactiveSelections - User slot overrides in All Vehicle Parts mode
 * @param {boolean} params.isConfigOnly - True when viewing a specific .pc config
 */
export function buildDonorSlotTree({
  partsList = [],
  vehicleId = '',
  configPartsMap = null,
  interactiveSelections = {},
  isConfigOnly = false
}) {
  if (!Array.isArray(partsList) || partsList.length === 0) {
    return { rootPart: null, tree: null, stats: { slots: 0, equipped: 0 } };
  }

  const rootPart = findRootPartForVehicle(partsList, vehicleId, configPartsMap);
  if (!rootPart) {
    return { rootPart: null, tree: null, stats: { slots: 0, equipped: 0 } };
  }

  const { partsByKey, partsBySlotType } = buildDonorPartsIndex(partsList, vehicleId);
  let totalSlots = 0;
  let equippedCount = 0;

  const resolvePartNode = (partObj, visited = new Set(), depth = 0) => {
    if (!partObj || visited.has(partObj.partKey) || depth > 25) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(partObj.partKey);

    const slotRows = [];
    for (const slotDef of partObj.slotDefs || []) {
      totalSlots++;
      const sName = slotDef.slotName;
      const availableParts = isConfigOnly
        ? []
        : getCompatiblePartsForSlot(slotDef, partsBySlotType);

      let chosenKey = '';
      if (isConfigOnly) {
        if (configPartsMap && Object.prototype.hasOwnProperty.call(configPartsMap, sName)) {
          chosenKey = String(configPartsMap[sName] || '').trim();
        } else {
          chosenKey = String(slotDef.defaultPart || '').trim();
        }
      } else {
        if (Object.prototype.hasOwnProperty.call(interactiveSelections, sName)) {
          chosenKey = String(interactiveSelections[sName] || '').trim();
        } else if (slotDef.defaultPart && slotDef.defaultPart !== 'none') {
          chosenKey = String(slotDef.defaultPart).trim();
        } else if (availableParts.length > 0) {
          chosenKey = '';
        }
      }

      const isEmpty = !chosenKey || chosenKey === 'none';
      const chosenPart = !isEmpty ? partsByKey.get(chosenKey) || null : null;
      if (chosenPart) equippedCount++;

      const childNode = chosenPart ? resolvePartNode(chosenPart, nextVisited, depth + 1) : null;

      slotRows.push({
        slotName: sName,
        description: slotDef.description || sName,
        allowTypes: slotDef.allowTypes || [sName],
        chosenKey: isEmpty ? '' : chosenKey,
        chosenPart,
        isEmpty,
        availableParts,
        childNode
      });
    }

    return {
      partKey: partObj.partKey,
      part: partObj,
      slots: slotRows
    };
  };

  const tree = resolvePartNode(rootPart, new Set(), 0);
  return {
    rootPart,
    tree,
    stats: { slots: totalSlots, equipped: equippedCount }
  };
}

export function donorSlotMatchesSearch(slotRow, searchLower) {
  if (!searchLower) return true;
  const sName = (slotRow.slotName || '').toLowerCase();
  const sDesc = (slotRow.description || '').toLowerCase();
  const pName = (slotRow.chosenPart?.name || slotRow.chosenKey || '').toLowerCase();
  if (sName.includes(searchLower) || sDesc.includes(searchLower) || pName.includes(searchLower)) {
    return true;
  }
  if (
    slotRow.availableParts?.some((ap) =>
      (ap.name || ap.partKey).toLowerCase().includes(searchLower)
    )
  ) {
    return true;
  }
  for (const childSlot of slotRow.childNode?.slots || []) {
    if (donorSlotMatchesSearch(childSlot, searchLower)) return true;
  }
  return false;
}
