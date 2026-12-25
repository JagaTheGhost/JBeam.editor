/*
  JBeam Studio - JBeam Variables Manager
  Extracts, sanitizes, and evaluates variables across JBeam parts, slot configurations,
  and vehicle user configurations (.pc).
*/

import { evaluateExpression, parseSafe, evaluateJBeamValue, clamp } from './expressionParser.js';

/**
 * Extracts declared variables from a part's "variables" table.
 *
 * @param {Object} part - JBeam part object
 * @returns {Object} Map of variable definitions keyed by variable name (e.g. "$track")
 */
export function extractPartVariables(part) {
  const result = {};
  if (!part || !part.variables) return result;

  const rawVars = part.variables;
  const rows = [];

  if (Array.isArray(rawVars)) {
    rows.push(...rawVars);
  } else if (typeof rawVars === 'object') {
    const keys = Object.keys(rawVars)
      .filter((k) => k !== '__meta' && !isNaN(Number(k)))
      .sort((a, b) => Number(a) - Number(b));
    for (const k of keys) {
      rows.push(rawVars[k]);
    }
  }

  if (rows.length === 0) return result;

  // Check if rows are raw array rows (possibly with leading modifier dicts) or already tableSchema-processed variable dicts
  let header = null;
  let startIndex = 0;
  let rowModifiers = {};

  const isPositionalRow = (r) => Array.isArray(r) || r[0] !== undefined;
  const toPositionalArray = (r) =>
    Array.isArray(r)
      ? r
      : Object.keys(r)
          .filter((k) => k !== '__meta' && !isNaN(Number(k)))
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => r[k]);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || typeof r !== 'object') continue;
    if (isPositionalRow(r)) {
      const headerArr = toPositionalArray(r);
      if (headerArr.includes('name') || headerArr.includes('default')) {
        header = headerArr;
        startIndex = i + 1;
      } else {
        startIndex = i;
      }
      break;
    }
    if (typeof r.name === 'string') {
      // Already tableSchema-processed variable dict row
      startIndex = i;
      break;
    }
    // Leading modifier dict inside raw variables table
    for (const [mk, mv] of Object.entries(r)) {
      if (mk !== '__meta') rowModifiers[mk] = mv;
    }
    startIndex = i + 1;
  }

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== 'object') continue;

    let varDef;
    if (isPositionalRow(row)) {
      const rowArr = toPositionalArray(row);
      varDef = { ...rowModifiers };
      if (header) {
        for (let h = 0; h < header.length; h++) {
          const col = header[h];
          if (col && rowArr[h] !== undefined) {
            varDef[col] = rowArr[h];
          }
        }
        // Also support inline trailing option dict in header+1 position
        if (rowArr.length > header.length) {
          const inlineOpts = rowArr[header.length];
          if (inlineOpts && typeof inlineOpts === 'object' && !Array.isArray(inlineOpts)) {
            for (const [ok, ov] of Object.entries(inlineOpts)) {
              if (ok !== '__meta') varDef[ok] = ov;
            }
          }
        }
      } else {
        // Standard fallback schema: [name, type, unit, category, default, min, max, step]
        varDef.name = rowArr[0];
        varDef.type = rowArr[1] || 'range';
        varDef.unit = rowArr[2] || '';
        varDef.category = rowArr[3] || 'alignment';
        varDef.default = rowArr[4] !== undefined ? rowArr[4] : 0;
        varDef.min = rowArr[5];
        varDef.max = rowArr[6];
        varDef.step = rowArr[7];
      }
    } else if (typeof row.name === 'string') {
      // Already tableSchema-processed variable dict
      varDef = { ...rowModifiers, ...row };
    } else {
      // Modifier dict row inside variables table
      for (const [mk, mv] of Object.entries(row)) {
        if (mk !== '__meta') rowModifiers[mk] = mv;
      }
      continue;
    }

    if (varDef.name && typeof varDef.name === 'string') {
      const name = varDef.name.startsWith('$') ? varDef.name : '$' + varDef.name;
      varDef.name = name;
      if (varDef.type === 'range' || varDef.type === undefined) {
        if (
          typeof varDef.default === 'string' &&
          varDef.default.trim() !== '' &&
          !isNaN(Number(varDef.default))
        ) {
          varDef.default = Number(varDef.default);
        }
        if (
          typeof varDef.min === 'string' &&
          varDef.min.trim() !== '' &&
          !isNaN(Number(varDef.min))
        ) {
          varDef.min = Number(varDef.min);
        }
        if (
          typeof varDef.max === 'string' &&
          varDef.max.trim() !== '' &&
          !isNaN(Number(varDef.max))
        ) {
          varDef.max = Number(varDef.max);
        }
      }
      varDef.val = varDef.default !== undefined ? varDef.default : 0;
      result[name] = varDef;
    }
  }

  return result;
}

/**
 * Sanitizes variable definitions, bounds checking them against min/max limits
 * and merging user configuration overrides (e.g. from .pc).
 *
 * @param {Object} declaredVariables - Definitions from extractPartVariables
 * @param {Object} [userVars={}] - User configuration values (from .pc or slot options)
 * @returns {Object} Cleaned dictionary of { [varName]: numericValue }
 */
export function sanitizeVariables(declaredVariables = {}, userVars = {}) {
  const result = {};

  // Copy raw user variables first
  for (const [k, v] of Object.entries(userVars)) {
    const normKey = k.startsWith('$') ? k : '$' + k;
    result[normKey] = typeof v === 'object' && v?.val !== undefined ? v.val : v;
  }

  for (const [name, def] of Object.entries(declaredVariables)) {
    let val = def.default;
    if (userVars[name] !== undefined) {
      val = userVars[name];
    } else if (userVars[name.slice(1)] !== undefined) {
      val = userVars[name.slice(1)];
    }

    if (typeof val === 'object' && val?.val !== undefined) {
      val = val.val;
    }

    if (typeof val === 'number') {
      if (typeof def.min === 'number' && typeof def.max === 'number') {
        val = clamp(val, def.min, def.max);
      }
    }

    result[name] = val;
    def.val = val;
  }

  return result;
}

/**
 * Iteratively resolves interdependent slot variables up to a maximum recursion limit.
 *
 * @param {Object} slotVars - Raw slot variable overrides
 * @param {Object} [baseVariables={}] - Base vehicle variables
 * @param {number} [maxIters=50] - Loop limit
 * @returns {Object} Fully resolved slot variables
 */
export function resolveSlotVariables(slotVars = {}, baseVariables = {}, maxIters = 50) {
  const working = { ...baseVariables };
  const unresolved = { ...slotVars };
  const resolved = {};

  for (let iter = 0; iter < maxIters; iter++) {
    let progress = false;

    for (const [key, rawVal] of Object.entries(unresolved)) {
      if (typeof rawVal === 'string' && rawVal.startsWith('$=')) {
        const [code, val] = parseSafe(rawVal, working);
        if (code === 0 && val !== undefined) {
          progress = true;
          resolved[key] = val;
          working[key] = val;
          delete unresolved[key];
        }
      } else if (typeof rawVal === 'string' && rawVal.startsWith('$')) {
        const direct = working[rawVal] !== undefined ? working[rawVal] : working[rawVal.slice(1)];
        if (direct !== undefined) {
          progress = true;
          const val = typeof direct === 'object' && direct?.val !== undefined ? direct.val : direct;
          resolved[key] = val;
          working[key] = val;
          delete unresolved[key];
        }
      } else {
        progress = true;
        resolved[key] = rawVal;
        working[key] = rawVal;
        delete unresolved[key];
      }
    }

    if (!progress || Object.keys(unresolved).length === 0) break;
  }

  // Any remaining expressions evaluated with whatever variables are available
  for (const [key, rawVal] of Object.entries(unresolved)) {
    if (typeof rawVal === 'string' && rawVal.startsWith('$=')) {
      const [code, val] = parseSafe(rawVal, working);
      if (code === 0 && val !== undefined) {
        resolved[key] = val;
      }
    } else {
      resolved[key] = rawVal;
    }
  }

  return resolved;
}

function resolveComponentRedirect(str, variables) {
  if (typeof str !== 'string' || !str.startsWith('$>>')) return str;
  const pathStr = str.slice(3);
  const parts = pathStr.split('.').filter(Boolean);
  if (parts[0] !== 'components') return str;
  const root = variables?.$components;
  if (!root || typeof root !== 'object') return str;
  let cur = root;
  for (let i = 1; i < parts.length; i++) {
    if (cur && typeof cur === 'object' && parts[i] in cur) {
      cur = cur[parts[i]];
    } else {
      return str;
    }
  }
  return cur;
}

/**
 * Deep walks a data structure and resolves all "$=" expressions, "$>>components.*" redirects,
 * "$." prefix/suffix expansions, and simple "$var" substitutions (on both values and keys).
 * Preserves the original formula in __meta.unresolved where appropriate.
 *
 * @param {any} data - JBeam table or object
 * @param {Object} variables - Combined resolved variables dictionary
 * @returns {any} Evaluated data structure
 */
export function applyVariablesToData(data, variables = {}) {
  if (data === null || data === undefined) return data;

  if (typeof data === 'string') {
    if (data.startsWith('$>>')) {
      return resolveComponentRedirect(data, variables);
    }
    return evaluateJBeamValue(data, variables);
  }

  if (Array.isArray(data)) {
    return data.map((item) => applyVariablesToData(item, variables));
  }

  if (typeof data === 'object') {
    const result = {};
    for (const [k, v] of Object.entries(data)) {
      if (k === 'variables' || k === '__meta') {
        // Do not alter the declared variables table schema or recurse into cyclic __meta pointers
        result[k] = v;
      } else {
        let finalKey = k;
        if (
          typeof k === 'string' &&
          k.startsWith('$') &&
          !k.startsWith('$>>') &&
          k[1] !== '+' &&
          k[1] !== '*' &&
          k[1] !== '<' &&
          k[1] !== '>'
        ) {
          const evalKey = evaluateJBeamValue(k, variables);
          if (typeof evalKey === 'string' && evalKey !== '' && evalKey !== k) {
            finalKey = evalKey;
          }
        }
        result[finalKey] = applyVariablesToData(v, variables);
      }
    }
    return result;
  }

  return data;
}

function isPlainDict(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function mergeDeepDict(dst, src) {
  for (const [k, v] of Object.entries(src)) {
    if (k === '__meta') continue;
    if (isPlainDict(v) && isPlainDict(dst[k])) {
      mergeDeepDict(dst[k], v);
    } else {
      dst[k] = v;
    }
  }
  return dst;
}

/**
 * Merges "components" sections across parts (BeamNG variables.lua processComponents),
 * resolving any expressions against the current variable scope.
 * Exposed as "$components" in expressions (e.g. "$=$components.chassis.wheelbase").
 */
export function mergePartComponents(partsList = [], variables = {}) {
  const components = {};
  for (const part of partsList) {
    if (!part || typeof part !== 'object' || !isPlainDict(part.components)) continue;
    const evaluated = applyVariablesToData(part.components, variables);
    mergeDeepDict(components, evaluated);
  }
  return components;
}

/**
 * Merges a dictionary section (e.g., combustionEngine, turbocharger) across parts,
 * honoring BeamNG's "$+key", "$*key", "$<key", "$>key" merge operators.
 */
export function mergeDictSection(target = {}, source = {}, variables = {}) {
  if (!isPlainDict(source)) return target;
  const evaluated = applyVariablesToData(source, variables);
  for (const [k, val] of Object.entries(evaluated)) {
    if (k === '__meta') continue;
    if (typeof val === 'number' && k.length > 2 && k[0] === '$') {
      const op = k[1];
      if (op === '+' || op === '*' || op === '<' || op === '>') {
        const actual = k.slice(2);
        const existingMod = target[k];
        let existing = target[actual];
        let destKey = actual;
        if (typeof existingMod === 'number') {
          existing = existingMod;
          destKey = k;
        }
        if (typeof existing === 'number') {
          if (op === '+') target[destKey] = existing + val;
          else if (op === '*') target[destKey] = existing * val;
          else if (op === '<') target[destKey] = Math.min(existing, val);
          else if (op === '>') target[destKey] = Math.max(existing, val);
          continue;
        }
      }
    }
    target[k] = val;
  }
  return target;
}

const SKIP_EVAL_SECTIONS = new Set([
  '__meta',
  'options',
  'variables',
  'information',
  'slotType',
  'slots',
  'slots2',
  'maxIDs',
  'validTables',
  'variablesMap',
  'components'
]);

function isEvalStringOrNestedObj(val) {
  if (typeof val === 'string') return val.startsWith('$=') || (val.length >= 2 && val[0] === '$');
  if (isPlainDict(val)) {
    return Object.entries(val).some(([k, v]) => k !== '__meta' && isEvalStringOrNestedObj(v));
  }
  if (Array.isArray(val)) {
    return val.some((v) => isEvalStringOrNestedObj(v));
  }
  return false;
}

/**
 * Resolves node 3D coordinates, table row properties, and dynamic "disable" flags
 * across a part's sections using provided variables.
 * Ensures node.pos = [Number(node.posX), Number(node.posY), Number(node.posZ)] is valid.
 *
 * @param {Object} part - Processed JBeam part
 * @param {Object} variables - Combined variable values (including $components if assembled)
 */
export function resolvePartNodesAndBeams(part, variables = {}) {
  if (!part || typeof part !== 'object') return;

  // Evaluate expressions across all processed table sections and drop dynamically disabled rows
  for (const [sectionName, section] of Object.entries(part)) {
    if (SKIP_EVAL_SECTIONS.has(sectionName) || !isPlainDict(section)) continue;
    // Skip raw dictionary sections unless they are processed table maps
    const isTable =
      Boolean(part.validTables?.[sectionName]) ||
      sectionName === 'nodes' ||
      sectionName === 'beams' ||
      sectionName === 'triangles' ||
      sectionName === 'quads' ||
      sectionName === 'flexbodies' ||
      sectionName === 'props';
    if (!isTable) continue;

    const rowKeys = Object.keys(section).filter((k) => k !== '__meta');
    for (const k of rowKeys) {
      const row = section[k];
      if (!row || typeof row !== 'object') continue;

      for (const [prop, val] of Object.entries(row)) {
        if (prop === '__meta') continue;

        let targetProp = prop;
        if (
          prop.startsWith('$=') ||
          (prop.length >= 2 &&
            prop[0] === '$' &&
            prop[1] !== '+' &&
            prop[1] !== '*' &&
            prop[1] !== '<' &&
            prop[1] !== '>')
        ) {
          const evalKey = evaluateJBeamValue(prop, variables);
          if (typeof evalKey === 'string' && evalKey !== '' && evalKey !== prop) {
            targetProp = evalKey;
            delete row[prop];
          }
        }

        if (isEvalStringOrNestedObj(val)) {
          if (sectionName === 'nodes') {
            if (!row.__meta) row.__meta = {};
            const isCoord =
              targetProp === 'posX' ||
              targetProp === 'posY' ||
              targetProp === 'posZ' ||
              targetProp === 'rx' ||
              targetProp === 'ry' ||
              targetProp === 'rz';
            if (isCoord) {
              if (!row.__meta.rawPositions) row.__meta.rawPositions = {};
              row.__meta.rawPositions[targetProp] = val;
            } else {
              if (!row.__meta.rawProps) row.__meta.rawProps = {};
              row.__meta.rawProps[targetProp] = val;
            }
          } else if (sectionName === 'beams') {
            if (!row.__meta) row.__meta = {};
            if (!row.__meta.rawProps) row.__meta.rawProps = {};
            row.__meta.rawProps[targetProp] = val;
          }
          const evaluated = evaluateJBeamValue(val, variables);
          if (
            sectionName === 'nodes' &&
            (targetProp === 'posX' ||
              targetProp === 'posY' ||
              targetProp === 'posZ' ||
              targetProp === 'rx' ||
              targetProp === 'ry' ||
              targetProp === 'rz')
          ) {
            row[targetProp] =
              typeof evaluated === 'number'
                ? evaluated
                : !isNaN(Number(evaluated))
                  ? Number(evaluated)
                  : val;
          } else {
            row[targetProp] = evaluated;
          }
        } else if (targetProp !== prop) {
          row[targetProp] = val;
        }
      }

      // Filter rows dynamically disabled via evaluated variable/expression (e.g. {"disable": "$=$hasBumper == 0"})
      if (row.disable === true || (isPlainDict(row.variables) && row.variables.disable === true)) {
        delete section[k];
        continue;
      }
    }
  }

  // Standardize node coordinates after expression resolution
  if (part.nodes) {
    const nodeKeys = Object.keys(part.nodes).filter((k) => k !== '__meta');
    for (const k of nodeKeys) {
      const node = part.nodes[k];
      if (!node || typeof node !== 'object') continue;

      const toNumOrOriginal = (v) => {
        if (typeof v === 'number') return v;
        const n = Number(v);
        return isNaN(n) ? v : n;
      };
      const x =
        node.posX !== undefined
          ? node.posX
          : node.rx !== undefined
            ? node.rx
            : node.pos
              ? node.pos[0]
              : 0;
      const y =
        node.posY !== undefined
          ? node.posY
          : node.ry !== undefined
            ? node.ry
            : node.pos
              ? node.pos[1]
              : 0;
      const z =
        node.posZ !== undefined
          ? node.posZ
          : node.rz !== undefined
            ? node.rz
            : node.pos
              ? node.pos[2]
              : 0;
      node.posX = toNumOrOriginal(x);
      node.posY = toNumOrOriginal(y);
      node.posZ = toNumOrOriginal(z);
      node.pos = [
        toNumOrOriginal(node.posX),
        toNumOrOriginal(node.posY),
        toNumOrOriginal(node.posZ)
      ];
    }
  }
}

export default {
  extractPartVariables,
  sanitizeVariables,
  resolveSlotVariables,
  applyVariablesToData,
  mergePartComponents,
  mergeDictSection,
  resolvePartNodesAndBeams
};
