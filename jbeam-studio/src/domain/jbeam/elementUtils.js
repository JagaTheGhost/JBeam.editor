/**
 * Pure JBeam element coordinate, type classification, and counting utilities.
 * Independent of React, Three.js, and DOM APIs.
 */

import { BEAM_TYPE_COLORS } from './constants.js';

/**
 * Converts a decoded SJSON array (native JS Array or legacy indexed object) into a plain JS Array,
 * or returns null when the input is not an array-like container.
 */
export function toJsArray(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (Array.isArray(obj)) return obj;
  if (Object.prototype.hasOwnProperty.call(obj, '0')) {
    const arr = [];
    for (let i = 0; obj[i] !== undefined; i++) arr.push(obj[i]);
    return arr;
  }
  if (obj.__meta?.type === 'array' && Object.keys(obj).length === 1) {
    return [];
  }
  const numKeys = Object.keys(obj).filter((k) => k !== '__meta' && /^\d+$/.test(k));
  if (numKeys.length > 0) {
    return numKeys.sort((a, b) => Number(a) - Number(b)).map((k) => obj[k]);
  }
  return null;
}

/**
 * Extracts ordered rows from either a native JS Array or a post-tableSchema object dictionary.
 */
export function getRowsList(section) {
  if (!section || typeof section !== 'object') return [];
  if (Array.isArray(section)) return section;
  return Object.entries(section)
    .filter(([k, v]) => k !== '__meta' && v !== undefined && v !== null)
    .sort(([a], [b]) => {
      const na = /^\d+$/.test(a);
      const nb = /^\d+$/.test(b);
      if (na && nb) return Number(a) - Number(b);
      if (na) return -1;
      if (nb) return 1;
      return 0;
    })
    .map(([, v]) => v);
}

/**
 * Recursively clones an AST object/array while stripping all `__meta` metadata properties.
 */
export function stripMetaDeep(val) {
  if (val === null || typeof val !== 'object') return val;
  if (val.__meta?.type === 'array' || Array.isArray(val)) {
    if (Array.isArray(val)) return val.map(stripMetaDeep);
    const keys = Object.keys(val)
      .filter((k) => k !== '__meta' && !isNaN(Number(k)))
      .sort((a, b) => Number(a) - Number(b));
    return keys.map((k) => stripMetaDeep(val[k]));
  }
  const out = {};
  for (const k of Object.keys(val)) {
    if (k === '__meta') continue;
    out[k] = stripMetaDeep(val[k]);
  }
  return out;
}

/**
 * Safely extracts [x, y, z] coordinates from a node object, handling posX/posY/posZ,
 * pos array, rx/ry/rz, and preventing any undefined property access crashes.
 */
export function extractNodeCoords(node) {
  if (!node || typeof node !== 'object') return [0, 0, 0];
  const x =
    node.posX !== undefined
      ? node.posX
      : node.pos && node.pos[0] !== undefined
        ? node.pos[0]
        : node.rx !== undefined
          ? node.rx
          : 0;
  const y =
    node.posY !== undefined
      ? node.posY
      : node.pos && node.pos[1] !== undefined
        ? node.pos[1]
        : node.ry !== undefined
          ? node.ry
          : 0;
  const z =
    node.posZ !== undefined
      ? node.posZ
      : node.pos && node.pos[2] !== undefined
        ? node.pos[2]
        : node.rz !== undefined
          ? node.rz
          : 0;
  return [Number(x) || 0, Number(y) || 0, Number(z) || 0];
}

/**
 * Resolves the underlying BeamNG node physics role regardless of external/non-active origin.
 */
export function resolveBaseNodeType(node, nodeId = '') {
  if (node?.fixed === true) return 'fixed';
  const idStr = String(nodeId || node?.id || node?.name || '');
  if (/^(fw1|hub_f|fh1|rw1|hub_r|rh1|wheel_|wh_).*$/i.test(idStr)) return 'wheelHub';
  if (
    /^(em1|tra1|e1|e2|e3|e4|rdiff|fdiff).*$/i.test(idStr) ||
    (node?.group &&
      Array.isArray(node.group) &&
      node.group.some((g) => typeof g === 'string' && /engine|mount|trans/i.test(g)))
  )
    return 'mount';
  if (node?.collision === false) return 'nonCollidable';
  if (node?.selfCollision === true) return 'selfCollision';
  return 'collisionOnly';
}

/**
 * Resolves node physics role classification.
 */
export function resolveNodeType(node, nodeId = '') {
  if (node?.__isExternal === true || node?.__isNonActive === true) return 'external';
  return resolveBaseNodeType(node, nodeId);
}

/**
 * Resolves surface physics type (NORMALTYPE, NONCOLLIDABLE, PRESSURE).
 */
export function resolveSurfaceType(surface) {
  const t = String(
    surface?.triangleType || surface?.quadType || surface?.type || 'NORMALTYPE'
  ).toUpperCase();
  if (t === 'NONCOLLIDABLE') return 'NONCOLLIDABLE';
  if (t === 'PRESSURE') return 'PRESSURE';
  return 'NORMALTYPE';
}

/**
 * Normalizes beam type string or integer ID into standard BeamNG type string.
 */
export function normalizeBeamType(type) {
  if (type === undefined || type === null || type === '') return '|NORMAL';
  if (typeof type === 'number') {
    switch (type) {
      case 0:
        return '|NORMAL';
      case 1:
        return '|ANISOTROPIC';
      case 2:
        return '|BOUNDED';
      case 3:
        return '|PRESSURED';
      case 4:
        return '|LBEAM';
      case 6:
        return '|HYDRO';
      case 7:
        return '|SUPPORT';
      default:
        return '|NORMAL';
    }
  }
  const s = String(type).trim().toUpperCase();
  if (s.startsWith('|')) {
    const sub = s.slice(1);
    if (sub === 'TIRESIDE') return '|ANISOTROPIC';
    if (BEAM_TYPE_COLORS[`|${sub}`]) return `|${sub}`;
    return '|NORMAL';
  }
  if (s === 'TIRESIDE') return '|ANISOTROPIC';
  if (BEAM_TYPE_COLORS[`|${s}`]) return `|${s}`;
  return '|NORMAL';
}

/**
 * Computes dynamic element counts by physics type for filtering and HUD display.
 * Accurately detects external connection beams (|VIRTUAL) and foreign reference nodes.
 */
export function countVehicleElementTypes(
  beamsDict = {},
  nodesDict = {},
  trianglesDict = {},
  quadsDict = {},
  externalNodesDict = {}
) {
  const beamCounts = {
    '|NORMAL': 0,
    '|SUPPORT': 0,
    '|HYDRO': 0,
    '|BOUNDED': 0,
    '|ANISOTROPIC': 0,
    '|PRESSURED': 0,
    '|VIRTUAL': 0
  };
  const nodeCounts = {
    collisionOnly: 0,
    selfCollision: 0,
    nonCollidable: 0,
    wheelHub: 0,
    mount: 0,
    fixed: 0,
    external: 0
  };
  const surfaceCounts = {
    NORMALTYPE: 0,
    NONCOLLIDABLE: 0,
    PRESSURE: 0
  };

  const isLocalNode = (id, partName) => {
    if (!id || !nodesDict) return false;
    if (partName && nodesDict[`${partName}_${id}`]) return true;
    if (nodesDict[id]) {
      return !nodesDict[id].__partName || nodesDict[id].__partName === partName;
    }
    for (const k of Object.keys(nodesDict)) {
      if (k === id || k.endsWith(`_${id}`)) return true;
    }
    return false;
  };

  const referencedExternalNodes = new Set();

  for (const k of Object.keys(beamsDict || {}).filter((k) => k !== '__meta')) {
    const b = beamsDict[k];
    if (!b || typeof b !== 'object') continue;
    const id1 = b['id1:'];
    const id2 = b['id2:'];
    const norm = normalizeBeamType(b.beamType);

    const isExternal1 = id1
      ? !isLocalNode(id1, b.__partName) || (externalNodesDict && !!externalNodesDict[id1])
      : false;
    const isExternal2 = id2
      ? !isLocalNode(id2, b.__partName) || (externalNodesDict && !!externalNodesDict[id2])
      : false;
    const isCrossPart =
      b.__isCrossPart === true ||
      b.isVirtual === true ||
      (id1 && id2 && (isExternal1 || isExternal2));

    if (id1 && isExternal1) referencedExternalNodes.add(id1);
    if (id2 && isExternal2) referencedExternalNodes.add(id2);

    if (isCrossPart) {
      beamCounts['|VIRTUAL'] = (beamCounts['|VIRTUAL'] || 0) + 1;
    } else if (beamCounts[norm] !== undefined) {
      beamCounts[norm]++;
    } else {
      beamCounts['|NORMAL']++;
    }
  }

  nodeCounts.external = referencedExternalNodes.size;

  for (const k of Object.keys(nodesDict || {}).filter((k) => k !== '__meta')) {
    const n = nodesDict[k];
    if (!n || typeof n !== 'object') continue;
    if (n.__isExternal === true || n.__isNonActive === true) {
      nodeCounts.external++;
      continue;
    }
    const nid = n.id || n.name || k;
    const type = resolveNodeType(n, nid);
    if (nodeCounts[type] !== undefined) nodeCounts[type]++;
  }

  const countSurfs = (dict) => {
    for (const k of Object.keys(dict || {}).filter((k) => k !== '__meta')) {
      const s = dict[k];
      if (!s || typeof s !== 'object') continue;
      const type = resolveSurfaceType(s);
      if (surfaceCounts[type] !== undefined) surfaceCounts[type]++;
    }
  };
  countSurfs(trianglesDict);
  countSurfs(quadsDict);

  return { beamCounts, nodeCounts, surfaceCounts };
}
