/**
 * JBeam Studio - Canonical Vehicle Compiler (EditorNG/BeamNG Loader Parity)
 * Faithful port of BeamNG's lua/common/jbeam/loader.lua & EditorNG's assemble.ts:
 *   1. Pre-seed global `options` from all top-level scalar keys across all parts FIRST.
 *   2. Deep-merge `$components` across parts BEFORE resolving part scopes.
 *   3. Chain `part.scope` down the slot tree (`parent.scope` + `resolveSlotVariables`),
 *      and strip `coreSlot` / `variables` from `slotOptions`.
 *   4. Pre-order bracketed `emit(part)`: push `slotOpts` ONLY onto `subtreeSections`,
 *      track per-key `tb.origin` modifier origins, and explicitly reset `slotOpts` to `""` on exit.
 *   5. Drop `disable === true` (and `variables.disable === true`) AND discard rows with
 *      `cells.length > hlen + 1` DURING row emission (before CID assignment/linking/rendering).
 *   6. Every mounted instance is uniquely keyed by `partPath` (never colliding `partName`).
 */

import { decodeWithMeta } from '../../features/jbeam/sjsonParser.js';
import { evaluateJBeamValue } from '../../features/jbeam/expressionParser.js';
import { extractPartVariables, resolveSlotVariables } from '../../features/jbeam/variables.js';
import { getNodeXform, applyNodeXform, flexbodyXform } from '../../features/jbeam/nodeTransform.js';
import { loadInteractionCatalog } from '../../features/jbeam/interactionLoader.js';
import {
  buildWorkspaceIndex,
  parseVehicleConfiguration
} from '../../features/assembly/vehicleIndexer.js';
import { computeAssemblyHash } from '../../features/assembly/assemblyResolver.js';

const SKIP_SECTIONS = new Set([
  '__meta',
  'variables',
  'information',
  'slotType',
  'slots',
  'slots2',
  'components',
  'maxIDs',
  'validTables',
  'variablesMap'
]);

const SCALING_IGNORE = new Set([
  'maxIDs',
  'options',
  'slotType',
  'skinName',
  'globalSkin',
  'skinType',
  'validTables'
]);

const SLOT_OPTION_KEYS = [
  'nodeOffset',
  'nodeMove',
  'nodeRotate',
  'ignoreNodeOffset',
  'partOrigin',
  'partPath'
];

function isDict(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function mergeDeep(dst, src) {
  for (const k of Object.keys(src)) {
    if (k === '__meta') continue;
    const v = src[k];
    if (isDict(v) && isDict(dst[k])) mergeDeep(dst[k], v);
    else dst[k] = v;
  }
  return dst;
}

function cloneRaw(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    const out = val.map(cloneRaw);
    if (val.__meta) {
      Object.defineProperty(out, '__meta', {
        value: { ...val.__meta },
        enumerable: false,
        writable: true,
        configurable: true
      });
    }
    return out;
  }
  const out = {};
  for (const k of Object.keys(val)) {
    if (k === '__meta') continue;
    out[k] = cloneRaw(val[k]);
  }
  if (val.__meta) out.__meta = { ...val.__meta };
  return out;
}

function getArrayRows(section) {
  if (!section || typeof section !== 'object') return [];
  if (Array.isArray(section)) return section;
  return Object.keys(section)
    .filter((k) => k !== '__meta' && !isNaN(Number(k)))
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => section[k]);
}

function isTableSection(val) {
  if (!val || typeof val !== 'object') return false;
  if (Array.isArray(val)) return true;
  if (val.__meta?.type === 'array') return true;
  const keys = Object.keys(val).filter((k) => k !== '__meta');
  return keys.length > 0 && keys.every((k) => !isNaN(Number(k)));
}

function toVec3(v, fallback = 0) {
  if (Array.isArray(v)) {
    return {
      x: Number.isFinite(Number(v[0])) ? Number(v[0]) : fallback,
      y: Number.isFinite(Number(v[1])) ? Number(v[1]) : fallback,
      z: Number.isFinite(Number(v[2])) ? Number(v[2]) : fallback
    };
  }
  if (v && typeof v === 'object') {
    return {
      x: v.x !== undefined && Number.isFinite(Number(v.x)) ? Number(v.x) : fallback,
      y: v.y !== undefined && Number.isFinite(Number(v.y)) ? Number(v.y) : fallback,
      z: v.z !== undefined && Number.isFinite(Number(v.z)) ? Number(v.z) : fallback
    };
  }
  return { x: fallback, y: fallback, z: fallback };
}

function evalTreeValue(val, vars) {
  if (typeof val === 'string') {
    if (val === 'FLT_MAX') return Infinity;
    if (val === 'MINUS_FLT_MAX') return -Infinity;
    if (val.charCodeAt(0) === 36 /* $ */) {
      const c = val.charCodeAt(1);
      if (c === 43 || c === 60 || c === 62) return val;
      const res = evaluateJBeamValue(val, vars);
      return res === null ? undefined : res;
    }
    return val;
  }
  if (Array.isArray(val)) return val.map((item) => evalTreeValue(item, vars));
  if (isDict(val)) {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === '__meta' || k === '__proto__') continue;
      let nextKey = k;
      if (k.charCodeAt(0) === 36 /* $ */) {
        const c = k.charCodeAt(1);
        if (c !== 43 && c !== 60 && c !== 62 && c !== 42) {
          const nk = evaluateJBeamValue(k, vars);
          if (typeof nk === 'string' || typeof nk === 'number') nextKey = String(nk);
        }
      }
      out[nextKey] = evalTreeValue(v, vars);
    }
    return out;
  }
  return val;
}

function dropOrigins(tb, keys) {
  let next = null;
  for (const k of keys) {
    if (!(k in tb.origin)) continue;
    if (!next) next = { ...tb.origin };
    delete next[k];
  }
  if (next) tb.origin = next;
}

function buildFlatSelectionFromPartsTree(partsTree, out = {}, prefix = '/') {
  if (!partsTree || typeof partsTree !== 'object') return out;
  const children = partsTree.children || {};
  for (const [slotId, child] of Object.entries(children)) {
    if (!child || typeof child !== 'object') continue;
    const slotPath = `${prefix}${slotId}/`;
    if (typeof child.chosenPartName === 'string') {
      out[slotPath] = child.chosenPartName;
      out[slotId] = child.chosenPartName;
    }
    buildFlatSelectionFromPartsTree(child, out, slotPath);
  }
  return out;
}

function partFitsSlot(partInfo, slot) {
  const candTypes =
    partInfo.slotTypes && partInfo.slotTypes.length > 0
      ? partInfo.slotTypes
      : partInfo.slotType
        ? [partInfo.slotType]
        : [];
  const allowTypes = slot.allowTypes || (slot.type ? [slot.type] : []);
  const denyTypes = slot.denyTypes || [];
  const allowed = candTypes.some((t) => allowTypes.includes(t));
  if (!allowed) return false;
  if (denyTypes.length > 0 && candTypes.some((t) => denyTypes.includes(t))) return false;
  return true;
}

function applyScalingToDicts(dicts) {
  for (const [secKey, secVal] of Object.entries(dicts)) {
    if (SCALING_IGNORE.has(secKey) || !isDict(secVal)) continue;
    const stack = [secVal];
    while (stack.length > 0) {
      const cur = stack.pop();
      for (const [k, v] of Object.entries(cur)) {
        if (typeof v === 'number' && k.startsWith('scale') && k.length > 5) {
          const baseKey = k.slice(5);
          if (typeof cur[baseKey] === 'number') cur[baseKey] *= v;
          delete cur[k];
        } else if (isDict(v)) {
          stack.push(v);
        }
      }
    }
  }
}

function computePeakEngineStats(mergedDicts, powertrainDevices) {
  let peakPowerHp = null;
  let peakTorqueNm = null;

  const candidates = powertrainDevices.filter(
    (d) =>
      d.type === 'combustionEngine' || d.type === 'combustionEngineMF' || d.type === 'electricMotor'
  );
  if (candidates.length === 0 && mergedDicts.mainEngine) {
    candidates.push({ name: 'mainEngine', type: 'combustionEngine' });
  }

  for (const dev of candidates) {
    const spec = dev?.name ? mergedDicts[dev.name] : null;
    const torqueRows = spec?.torque ? getArrayRows(spec.torque) : [];
    if (torqueRows.length === 0) continue;
    let maxT = -Infinity;
    let maxHp = -Infinity;
    for (const row of torqueRows) {
      const arr = Array.isArray(row) ? row : null;
      const rpm = Number(arr ? arr[0] : (row?.rpm ?? row?.[0]));
      const tq = Number(arr ? arr[1] : (row?.torque ?? row?.[1]));
      if (!Number.isFinite(rpm) || !Number.isFinite(tq)) continue;
      if (tq > maxT) maxT = tq;
      const hp = ((tq * rpm) / 9549) * 1.34102;
      if (hp > maxHp) maxHp = hp;
    }
    if (Number.isFinite(maxHp) && maxHp > (peakPowerHp || 0)) {
      peakPowerHp = Math.round(maxHp);
      peakTorqueNm = Number.isFinite(maxT) && maxT > 0 ? Math.round(maxT) : peakTorqueNm;
    }
  }
  return { peakPowerHp, peakTorqueNm };
}

function emitPartRows(tb, part, sectionName, rawTable, diagnostics) {
  const items = getArrayRows(rawTable);
  if (items.length === 0) return;

  const h = items[0];
  if (tb.header === null) {
    if (isTableSection(h)) {
      tb.header = getArrayRows(h).map((x) => String(x ?? ''));
      tb.headerPart = part.partName;
    } else if (isDict(h)) {
      for (const row of items) {
        if (!isDict(row)) continue;
        const o = evalTreeValue(row, part.scope);
        tb.local = Object.assign({}, tb.local, o);
        const origin = { ...tb.origin };
        for (const k of Object.keys(o)) {
          origin[k] = { part: part.partName, partPath: part.partPath, file: part.filePath };
        }
        tb.origin = origin;
      }
      return;
    } else {
      diagnostics.push({
        severity: 'error',
        stage: 'table-header',
        message: `Section "${sectionName}" in ${part.partName}: first row must be header array.`
      });
      tb.header = [];
    }
  } else if (isTableSection(h) && tb.header.length > 0) {
    const hh = getArrayRows(h).map((x) => (typeof x === 'string' ? x : ''));
    if (
      hh.length > 0 &&
      hh[0] === tb.header[0] &&
      (hh.length !== tb.header.length || hh.some((x, i) => x !== tb.header[i]))
    ) {
      diagnostics.push({
        severity: 'warning',
        stage: 'header-mismatch',
        message: `Section "${sectionName}" header in ${part.partName} differs from ${tb.headerPart}`
      });
    }
  }

  const header = tb.header;
  const hlen = header.length;
  for (let r = 1; r < items.length; r++) {
    const row = items[r];
    if (row === null || typeof row !== 'object') continue;

    if (!isTableSection(row) && isDict(row)) {
      const o = evalTreeValue(row, part.scope);
      tb.local = Object.assign({}, tb.local, o);
      const origin = { ...tb.origin };
      for (const k of Object.keys(o)) {
        origin[k] = { part: part.partName, partPath: part.partPath, file: part.filePath };
      }
      tb.origin = origin;
      continue;
    }

    const cells = getArrayRows(row);
    // BeamNG rule: discard rows wider than header + 1 inline options cell
    if (hlen > 0 && cells.length > hlen + 1) {
      diagnostics.push({
        severity: 'warning',
        stage: 'row-too-long',
        message: `Section "${sectionName}" in ${part.partName}: row has ${cells.length} cells (max ${hlen + 1}); discarded.`
      });
      continue;
    }

    const v = Object.assign({}, tb.local);
    let n = cells.length;
    if (hlen > 0 && n === hlen + 1) {
      const last = cells[n - 1];
      if (!isTableSection(last) && isDict(last)) {
        Object.assign(v, evalTreeValue(last, part.scope));
      }
      n = hlen;
    } else if (hlen === 0 && n > 0) {
      const last = cells[n - 1];
      if (!isTableSection(last) && isDict(last)) {
        Object.assign(v, evalTreeValue(last, part.scope));
        n -= 1;
      }
    }

    for (let c = 0; c < n; c++) {
      const key = header[c];
      if (key === undefined) continue;
      v[key] = evalTreeValue(cells[c], part.scope);
    }

    // BeamNG/EditorNG rule: drop disabled rows DURING emission (before CID assignment/linking)
    if (v.disable === true || (isDict(v.variables) && v.variables.disable === true)) {
      continue;
    }

    tb.rows.push({
      v,
      partOrigin: part.partName,
      partPath: part.partPath,
      filePath: part.filePath,
      mods: tb.origin
    });
  }
}

export function compileVehicle({
  files = [],
  config = null,
  model = '',
  workspaceIndex = null,
  daePaths = []
} = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const diagnostics = [];

  const index = workspaceIndex || buildWorkspaceIndex(files);
  const parsedConfig =
    typeof config === 'string'
      ? parseVehicleConfiguration(config, 'config.pc') || {}
      : config && typeof config === 'object'
        ? config
        : {};

  const fileTextByPath = new Map();
  const interactionFiles = [];
  for (const f of files) {
    if (!f?.path) continue;
    const low = f.path.toLowerCase();
    if (low.endsWith('.jbeam')) fileTextByPath.set(f.path, f.content);
    else if (low.endsWith('.interaction.json')) interactionFiles.push(f);
  }

  const rawAstByFile = new Map();
  const getRawPart = (partName, filePath) => {
    if (!filePath) return null;
    if (!rawAstByFile.has(filePath)) {
      const text = fileTextByPath.get(filePath);
      if (!text) return null;
      try {
        const bundle = decodeWithMeta(text, filePath, true);
        rawAstByFile.set(filePath, bundle?.data || null);
      } catch (err) {
        diagnostics.push({
          severity: 'error',
          stage: 'decode',
          message: `Failed to decode ${filePath}: ${err.message}`
        });
        rawAstByFile.set(filePath, null);
      }
    }
    const fileData = rawAstByFile.get(filePath);
    return fileData?.[partName] ? cloneRaw(fileData[partName]) : null;
  };

  const mainPartName =
    parsedConfig.mainPartName && index.partsMap[parsedConfig.mainPartName]
      ? parsedConfig.mainPartName
      : index.rootParts[0]?.partName || parsedConfig.mainPartName || '';

  if (!mainPartName || !index.partsMap[mainPartName]) {
    diagnostics.push({
      severity: 'error',
      stage: 'findParts',
      message: `Main part "${mainPartName || '(none)'}" not found in workspace index.`
    });
  }

  const selections = parsedConfig.partsTree
    ? { ...buildFlatSelectionFromPartsTree(parsedConfig.partsTree), ...(parsedConfig.parts || {}) }
    : { ...(parsedConfig.parts || {}) };
  const configVars =
    parsedConfig.vars && typeof parsedConfig.vars === 'object' ? parsedConfig.vars : {};

  // Stage 1: findParts (keyed by unique partPath; builds parent -> children tree)
  const activePartsList = [];
  const activePartsByPath = {};

  const walkSlots = (
    partName,
    partPath,
    depth,
    parentPart,
    slotOptsRaw,
    slotRecursion,
    ancestorSet
  ) => {
    if (!partName || depth > 50 || ancestorSet.has(partName)) return null;
    const partInfo = index.partsMap[partName];
    if (!partInfo) {
      diagnostics.push({
        severity: 'warning',
        stage: 'findParts',
        message: `Missing part "${partName}" at ${partPath}`
      });
      return null;
    }

    const nextAncestors = new Set(ancestorSet);
    nextAncestors.add(partName);

    const activePart = {
      partName,
      partPath,
      filePath: partInfo.filePath || null,
      slotType: partInfo.slotType,
      parent: parentPart,
      children: [],
      slotOptionsRaw: slotOptsRaw ? { ...slotOptsRaw } : {},
      slotOptions: {},
      scope: {},
      depth,
      rawPart: null
    };
    activePartsList.push(activePart);
    activePartsByPath[partPath] = {
      partName,
      partPath,
      filePath: activePart.filePath,
      slotType: activePart.slotType,
      depth
    };
    if (parentPart) parentPart.children.push(activePart);

    const treeNode = {
      partName,
      partPath,
      slotType: partInfo.slotType,
      filePath: activePart.filePath,
      slots: []
    };

    for (const slot of partInfo.slots || []) {
      const nextRec = (slotRecursion.get(slot.name) || 0) + 1;
      if (typeof slot.maxRecursion === 'number' && nextRec > slot.maxRecursion) continue;

      const slotPath = partPath === '/' ? `/${slot.name}/` : `${partPath}${slot.name}/`;
      const rootPrefix = `/${mainPartName}`;
      const relSlotPath = slotPath.startsWith(rootPrefix + '/')
        ? slotPath.slice(rootPrefix.length)
        : slotPath;
      let chosen = selections[slotPath];
      if (chosen === undefined) chosen = selections[relSlotPath];
      if (chosen === undefined) chosen = selections[slot.name];
      if (chosen === undefined) chosen = slot.default;

      if (typeof chosen === 'string' && chosen.startsWith('$=')) {
        const evalVars = { ...(slotOptsRaw?.variables || {}), ...configVars };
        const evaluated = evaluateJBeamValue(chosen, evalVars);
        chosen = typeof evaluated === 'string' && !evaluated.startsWith('$=') ? evaluated : '';
      }

      // BeamNG slotSystem.lua: coreSlot cannot be left empty if a default exists
      if (slot.coreSlot && (!chosen || chosen === '' || chosen === 'none') && slot.default) {
        chosen = slot.default;
        if (typeof chosen === 'string' && chosen.startsWith('$=')) {
          const evalVars = { ...(slotOptsRaw?.variables || {}), ...configVars };
          const evaluated = evaluateJBeamValue(chosen, evalVars);
          chosen = typeof evaluated === 'string' && !evaluated.startsWith('$=') ? evaluated : '';
        }
      }

      const isNone = !chosen || chosen === '' || chosen === 'none';
      let childTree = null;

      if (!isNone) {
        const candInfo = index.partsMap[chosen];
        if (!candInfo) {
          diagnostics.push({
            severity: 'warning',
            stage: 'findParts',
            message: `Slot "${slot.name}" (${slotPath}) references missing part "${chosen}"`
          });
        } else if (partFitsSlot(candInfo, slot)) {
          const nextSlotRec = new Map(slotRecursion);
          nextSlotRec.set(slot.name, nextRec);
          childTree = walkSlots(
            chosen,
            slotPath,
            depth + 1,
            activePart,
            slot.slotOptions || null,
            nextSlotRec,
            nextAncestors
          );
        }
      }

      treeNode.slots.push({
        slotName: slot.name,
        slotPath,
        defaultPart: slot.default || '',
        chosenPart: isNone ? '' : chosen,
        coreSlot: Boolean(slot.coreSlot),
        child: childTree
      });
    }

    return treeNode;
  };

  const partsTree = mainPartName
    ? walkSlots(mainPartName, `/${mainPartName}/`, 0, null, null, new Map(), new Set())
    : null;

  for (const ap of activePartsList) {
    ap.rawPart = getRawPart(ap.partName, ap.filePath) || {};
  }

  // Stage 2: Pass 1 variable collection (EditorNG resolveScopes parity)
  const byVarName = new Map();
  const scope1 = new Map();
  let runningScope = { ...configVars };

  for (const ap of activePartsList) {
    const baseScope = ap.parent ? scope1.get(ap.parent) || runningScope : runningScope;
    const partVars = extractPartVariables(ap.rawPart);
    if (activePartsByPath[ap.partPath]) {
      activePartsByPath[ap.partPath].variablesMap = partVars;
    }
    let nextScope = baseScope;
    const keys = Object.keys(partVars);
    if (keys.length > 0) {
      nextScope = { ...baseScope };
      for (const k of keys) {
        const def = partVars[k];
        const norm = k.startsWith('$') ? k : '$' + k;
        let val = def?.default;
        if (configVars[norm] !== undefined) val = configVars[norm];
        else if (configVars[norm.slice(1)] !== undefined) val = configVars[norm.slice(1)];
        if (
          typeof val === 'number' &&
          typeof def?.min === 'number' &&
          typeof def?.max === 'number'
        ) {
          val = Math.min(Math.max(val, Math.min(def.min, def.max)), Math.max(def.min, def.max));
        }
        nextScope[norm] = val;
        byVarName.set(norm, val);
      }
      runningScope = nextScope;
    }
    scope1.set(ap, nextScope);
  }

  const vars = { ...configVars };
  for (const [k, v] of byVarName.entries()) vars[k] = v;

  // Stage 3: Deep-merge $components across parts BEFORE Pass 2 scopes
  const components = {};
  for (const ap of activePartsList) {
    const rawComp = ap.rawPart?.components;
    if (!isDict(rawComp)) continue;
    const evaluated = evalTreeValue(rawComp, { ...(scope1.get(ap) || {}), ...vars });
    if (isDict(evaluated)) mergeDeep(components, evaluated);
  }
  vars.$components = components;

  // Stage 4: Pass 2 chained part.scope (parent.scope + resolveSlotVariables)
  // & strip coreSlot / variables from resolved slotOptions
  for (const ap of activePartsList) {
    if (ap.parent) {
      const parentScope = ap.parent.scope;
      const sv = ap.slotOptionsRaw?.variables
        ? resolveSlotVariables(ap.slotOptionsRaw.variables, parentScope)
        : {};
      ap.scope = Object.keys(sv).length > 0 ? { ...parentScope, ...sv } : parentScope;
    } else {
      ap.scope = vars;
    }

    const resolvedOpts = evalTreeValue(ap.slotOptionsRaw || {}, ap.scope);
    if (isDict(resolvedOpts)) {
      delete resolvedOpts.coreSlot;
      delete resolvedOpts.variables;
      for (const k of SLOT_OPTION_KEYS) {
        if (resolvedOpts[k] === '') delete resolvedOpts[k];
      }
      ap.slotOptions = resolvedOpts;
    } else {
      ap.slotOptions = {};
    }
    if (activePartsByPath[ap.partPath]) {
      activePartsByPath[ap.partPath].slotOptions = ap.slotOptions;
      activePartsByPath[ap.partPath].activeVars = ap.scope;
      if (ap.rawPart?.slots !== undefined) activePartsByPath[ap.partPath].slots = ap.rawPart.slots;
      if (ap.rawPart?.slots2 !== undefined)
        activePartsByPath[ap.partPath].slots2 = ap.rawPart.slots2;
      if (ap.rawPart?.information !== undefined) {
        activePartsByPath[ap.partPath].information = ap.rawPart.information;
      }
    }
  }

  // Stage 5: Pre-seed global `options` from all top-level scalar keys across all parts FIRST,
  // then apply BeamNG loader.lua vehicle.options defaults before table emission
  const options = {};
  for (const ap of activePartsList) {
    for (const [secName, secVal] of Object.entries(ap.rawPart || {})) {
      if (SKIP_SECTIONS.has(secName) || secName === 'slotType') continue;
      if (typeof secVal !== 'object' || secVal === null) {
        options[secName] = evalTreeValue(secVal, ap.scope);
      }
    }
  }
  if (options.nodeWeight === undefined) options.nodeWeight = 25;
  if (options.beamSpring === undefined) options.beamSpring = 4300000;
  if (options.beamDamp === undefined) options.beamDamp = 580;
  if (options.beamDeform === undefined) options.beamDeform = 220000;
  if (options.beamStrength === undefined) options.beamStrength = Infinity;
  if (options.beamPrecompression === undefined) options.beamPrecompression = 1;
  const rootPart = activePartsList[0] || null;
  if (rootPart) {
    options.partOrigin = rootPart.partName;
    options.partPath = rootPart.partPath;
  }

  // Stage 6: Pre-order bracketed emit(part) with subtreeSections & slotOptionReset
  const tables = new Map();
  const dicts = {};

  const tableFor = (name) => {
    let tb = tables.get(name);
    if (!tb) {
      tb = {
        header: null,
        headerPart: null,
        rows: [],
        local: Object.assign({}, options),
        origin: {}
      };
      tables.set(name, tb);
    }
    return tb;
  };

  const subtreeSections = new Map();
  const collectTouched = (ap) => {
    const set = new Set();
    for (const [name, val] of Object.entries(ap.rawPart || {})) {
      if (SKIP_SECTIONS.has(name)) continue;
      if (isTableSection(val)) set.add(name);
    }
    for (const c of ap.children) {
      for (const s of collectTouched(c)) set.add(s);
    }
    subtreeSections.set(ap, set);
    return set;
  };
  if (rootPart) collectTouched(rootPart);

  const emit = (ap) => {
    const isRoot = !ap.parent;
    const slotOpts = isRoot
      ? {}
      : { ...ap.slotOptions, partOrigin: ap.partName, partPath: ap.partPath };
    const touched = subtreeSections.get(ap) || new Set();

    const savedSlotState = isRoot ? null : new Map();
    if (!isRoot) {
      const slotKeys = Object.keys(slotOpts);
      for (const secName of touched) {
        const tb = tableFor(secName);
        const prevLocal = {};
        const prevOrigin = {};
        for (const k of slotKeys) {
          if (Object.prototype.hasOwnProperty.call(tb.local, k)) {
            prevLocal[k] = tb.local[k];
          }
          if (Object.prototype.hasOwnProperty.call(tb.origin, k)) {
            prevOrigin[k] = tb.origin[k];
          }
        }
        savedSlotState.set(secName, { prevLocal, prevOrigin });
        tb.local = Object.assign({}, tb.local, slotOpts);
        dropOrigins(tb, slotKeys);
      }
    }

    for (const [name, val] of Object.entries(ap.rawPart || {})) {
      if (SKIP_SECTIONS.has(name)) continue;
      if (isTableSection(val)) {
        emitPartRows(tableFor(name), ap, name, val, diagnostics);
      } else if (isDict(val)) {
        if (!dicts[name]) dicts[name] = {};
        const target = dicts[name];
        const src = evalTreeValue(val, ap.scope);
        for (const k of Object.keys(src)) {
          const v = src[k];
          if (typeof v === 'number' && k.charCodeAt(0) === 36 /* $ */) {
            const actual = k.slice(2);
            const existingMod = target[k];
            let existing = target[actual];
            let destKey = actual;
            if (typeof existingMod === 'number') {
              existing = existingMod;
              destKey = k;
            }
            if (typeof existing === 'number') {
              const op = k.charCodeAt(1);
              if (op === 43 /* + */) target[destKey] = existing + v;
              else if (op === 42 /* * */) target[destKey] = existing * v;
              else if (op === 60 /* < */) target[destKey] = Math.min(existing, v);
              else if (op === 62 /* > */) target[destKey] = Math.max(existing, v);
              else target[k] = v;
            } else {
              target[k] = v;
            }
          } else {
            target[k] = v;
          }
        }
      }
    }

    for (const c of ap.children) emit(c);

    // Restore previous parent slotOpts on subtree exit (preserves nested slot transforms)
    if (!isRoot && savedSlotState) {
      const slotKeys = Object.keys(slotOpts);
      for (const secName of touched) {
        const tb = tableFor(secName);
        const saved = savedSlotState.get(secName);
        const nextLocal = { ...tb.local };
        const nextOrigin = { ...tb.origin };
        for (const k of slotKeys) {
          if (saved && Object.prototype.hasOwnProperty.call(saved.prevLocal, k)) {
            nextLocal[k] = saved.prevLocal[k];
          } else {
            nextLocal[k] = '';
          }
          if (saved && Object.prototype.hasOwnProperty.call(saved.prevOrigin, k)) {
            nextOrigin[k] = saved.prevOrigin[k];
          } else {
            delete nextOrigin[k];
          }
        }
        tb.local = nextLocal;
        tb.origin = nextOrigin;
      }
    }
  };

  if (rootPart) emit(rootPart);

  // Stage 7: scaling.lua parity on dictionary sections
  applyScalingToDicts(dicts);

  // Stage 8: SectionMerger & CID assignment -> canonical VehicleIR
  const getRows = (name) => tables.get(name)?.rows || [];
  const mergeRows = (a, b) => [...getRows(a), ...getRows(b)];

  const nodes = [];
  const nodesById = {};
  for (const row of getRows('nodes')) {
    const n = row.v;
    const id = n.id ?? n.name;
    if (typeof id !== 'string' || !id) continue;
    const px = Number(n.posX),
      py = Number(n.posY),
      pz = Number(n.posZ);
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      diagnostics.push({
        severity: 'error',
        stage: 'nodes',
        message: `Invalid position for node "${id}" in ${row.partPath}`
      });
      continue;
    }
    const xf = getNodeXform(n);
    const p = applyNodeXform(xf, px, py, pz);
    const existingCid = nodesById[id];
    if (existingCid !== undefined) {
      // BeamNG node-merge rule: later part in assembly order overwrites the existing node at the same ID
      nodes[existingCid] = {
        cid: existingCid,
        id,
        pos: [p.x, p.y, p.z],
        nodeWeight: Number.isFinite(Number(n.nodeWeight)) ? Number(n.nodeWeight) : 25,
        group: n.group || '',
        partOrigin: row.partOrigin,
        partPath: row.partPath,
        filePath: row.filePath
      };
    } else {
      const cid = nodes.length;
      nodesById[id] = cid;
      nodes.push({
        cid,
        id,
        pos: [p.x, p.y, p.z],
        nodeWeight: Number.isFinite(Number(n.nodeWeight)) ? Number(n.nodeWeight) : 25,
        group: n.group || '',
        partOrigin: row.partOrigin,
        partPath: row.partPath,
        filePath: row.filePath
      });
    }
  }

  const beams = [];
  for (const row of getRows('beams')) {
    const b = row.v;
    const rawId1 = b['id1:'] ?? b.id1;
    const rawId2 = b['id2:'] ?? b.id2;
    if (!rawId1 || !rawId2) continue;
    const id1 = String(rawId1);
    const id2 = String(rawId2);
    const cid1 = nodesById[id1] ?? null;
    const cid2 = nodesById[id2] ?? null;
    if (cid1 === null || cid2 === null) {
      diagnostics.push({
        severity: 'warning',
        stage: 'links',
        message: `Beam in ${row.partPath} references missing node "${cid1 === null ? id1 : id2}"`
      });
    } else if (id1 === id2) {
      diagnostics.push({
        severity: 'warning',
        stage: 'links',
        message: `Degenerate zero-node beam "${id1}" -> "${id2}" in ${row.partPath}`
      });
    }
    beams.push({
      cid: beams.length,
      id1,
      id2,
      cid1,
      cid2,
      beamType: b.beamType || '|NORMAL',
      beamSpring: b.beamSpring,
      beamDamp: b.beamDamp,
      beamDeform: b.beamDeform,
      beamStrength: b.beamStrength,
      breakGroup: b.breakGroup || null,
      deformGroup: b.deformGroup || null,
      partOrigin: row.partOrigin,
      partPath: row.partPath,
      filePath: row.filePath
    });
  }

  const triangles = [];
  for (const r of getRows('triangles')) {
    const t = r.v;
    const raw1 = t['id1:'] ?? t.id1;
    const raw2 = t['id2:'] ?? t.id2;
    const raw3 = t['id3:'] ?? t.id3;
    if (!raw1 || !raw2 || !raw3) continue;
    const id1 = String(raw1);
    const id2 = String(raw2);
    const id3 = String(raw3);
    const cid1 = nodesById[id1] ?? null;
    const cid2 = nodesById[id2] ?? null;
    const cid3 = nodesById[id3] ?? null;
    if (cid1 === null || cid2 === null || cid3 === null) {
      const missing = [
        cid1 === null ? id1 : null,
        cid2 === null ? id2 : null,
        cid3 === null ? id3 : null
      ]
        .filter(Boolean)
        .join(', ');
      diagnostics.push({
        severity: 'warning',
        stage: 'links',
        message: `Triangle in ${r.partPath} references missing node(s): ${missing}`
      });
    } else if (id1 === id2 || id2 === id3 || id1 === id3) {
      diagnostics.push({
        severity: 'warning',
        stage: 'links',
        message: `Degenerate triangle [${id1}, ${id2}, ${id3}] in ${r.partPath}`
      });
    }
    triangles.push({
      ...t,
      cid1,
      cid2,
      cid3,
      partOrigin: r.partOrigin,
      partPath: r.partPath,
      filePath: r.filePath
    });
  }

  const quads = [];
  for (const r of getRows('quads')) {
    const q = r.v;
    const raw1 = q['id1:'] ?? q.id1;
    const raw2 = q['id2:'] ?? q.id2;
    const raw3 = q['id3:'] ?? q.id3;
    const raw4 = q['id4:'] ?? q.id4;
    if (!raw1 || !raw2 || !raw3 || !raw4) continue;
    const cid1 = nodesById[String(raw1)] ?? null;
    const cid2 = nodesById[String(raw2)] ?? null;
    const cid3 = nodesById[String(raw3)] ?? null;
    const cid4 = nodesById[String(raw4)] ?? null;
    if (cid1 === null || cid2 === null || cid3 === null || cid4 === null) {
      diagnostics.push({
        severity: 'warning',
        stage: 'links',
        message: `Quad in ${r.partPath} references missing node(s)`
      });
    }
    quads.push({
      ...q,
      cid1,
      cid2,
      cid3,
      cid4,
      partOrigin: r.partOrigin,
      partPath: r.partPath,
      filePath: r.filePath
    });
  }

  const torsionbars = getRows('torsionbars').map((r) => ({
    ...r.v,
    partOrigin: r.partOrigin,
    partPath: r.partPath
  }));
  const slidenodes = getRows('slidenodes').map((r) => ({
    ...r.v,
    partOrigin: r.partOrigin,
    partPath: r.partPath
  }));
  const rails = { ...(dicts.rails || {}), ...(dicts.rails2 || {}) };
  const hydros = getRows('hydros')
    .filter((r) => r.v['id1:'] || r.v.id1)
    .map((r) => ({ ...r.v, partOrigin: r.partOrigin, partPath: r.partPath }));

  const refRow = getRows('refNodes')[0];
  const refNodes = refRow
    ? { ...refRow.v, partOrigin: refRow.partOrigin, partPath: refRow.partPath }
    : null;

  // Flexbodies (disabled rows already dropped during emitPartRows!)
  const flexbodies = [];
  for (const row of getRows('flexbodies')) {
    const fb = row.v;
    if (typeof fb.mesh !== 'string' || !fb.mesh.trim()) continue;
    const rawPos = toVec3(fb.pos, 0);
    const rawRot = toVec3(fb.rot, 0);
    const rawScale = toVec3(fb.scale, 1);
    const xf = getNodeXform(fb);
    let pos = rawPos;
    let rot = rawRot;
    if (!xf.identity) {
      const res = flexbodyXform(xf, rawPos.x, rawPos.y, rawPos.z, rawRot.x, rawRot.y, rawRot.z);
      if (res) {
        pos = res.pos;
        if (res.rot) rot = res.rot;
      }
    }
    flexbodies.push({
      mesh: fb.mesh.trim(),
      groups: Array.isArray(fb['[group]:']) ? fb['[group]:'] : fb.group || [],
      pos: [pos.x, pos.y, pos.z],
      rot: [rot.x, rot.y, rot.z],
      scale: [rawScale.x, rawScale.y, rawScale.z],
      disable: false,
      materialOverride: fb.materialOverride || null,
      deformGroup: fb.deformGroup || null,
      partOrigin: row.partOrigin,
      partPath: row.partPath,
      filePath: row.filePath
    });
  }

  // Props & Lights (exact photometric conversion; disabled rows already dropped!)
  const props = [];
  for (const row of getRows('props')) {
    const pr = row.v;
    if (typeof pr.mesh !== 'string') continue;
    const isSpot = pr.mesh === 'SPOTLIGHT';
    const isPoint = pr.mesh === 'POINTLIGHT';
    const lightBrightness =
      isSpot && Number(pr.lightIntensityCd) > 0
        ? Number(pr.lightIntensityCd) / 5000
        : isPoint && Number(pr.lightIntensityLm) > 0
          ? Number(pr.lightIntensityLm) / 5000 / (4 * Math.PI)
          : Number(pr.lightBrightness) || 1;
    props.push({
      ...pr,
      isLight: isSpot || isPoint,
      lightBrightness,
      partOrigin: row.partOrigin,
      partPath: row.partPath,
      filePath: row.filePath
    });
  }

  const triggers = mergeRows('triggers', 'triggers2').map((r) => ({
    ...r.v,
    partOrigin: r.partOrigin,
    partPath: r.partPath
  }));
  const triggerEventLinks = mergeRows('triggerEventLinks2', 'triggerEventLinks').map((r) => ({
    ...r.v,
    partOrigin: r.partOrigin,
    partPath: r.partPath
  }));
  const mirrors = getRows('mirrors')
    .filter((r) => r.v.mesh)
    .map((r) => ({ ...r.v, partOrigin: r.partOrigin, partPath: r.partPath }));

  const wheels = [];
  for (const wk of ['pressureWheels', 'hubWheels', 'hubWheelsTSI', 'hubWheelsTSV', 'wheels']) {
    for (const r of getRows(wk)) {
      wheels.push({ wheelSection: wk, ...r.v, partOrigin: r.partOrigin, partPath: r.partPath });
    }
  }

  const ptDevices = getRows('powertrain')
    .filter((r) => r.v.name && r.v.type)
    .map((r) => ({
      ...r.v,
      spec: dicts[r.v.name] || null,
      partOrigin: r.partOrigin,
      partPath: r.partPath
    }));
  const ptNames = new Set(ptDevices.map((d) => d.name));
  const ptEdges = [];
  const ptRoots = [];
  for (const d of ptDevices) {
    if (d.inputName && ptNames.has(d.inputName)) {
      ptEdges.push({ from: d.inputName, to: d.name, outputIndex: Number(d.inputIndex) || 1 });
    } else {
      ptRoots.push(d.name);
    }
  }

  const controller = getRows('controller').map((r) => {
    const ctrlName = r.v.name || r.v.fileName || '';
    return {
      ...r.v,
      spec: ctrlName && dicts[ctrlName] ? dicts[ctrlName] : null,
      partOrigin: r.partOrigin,
      partPath: r.partPath
    };
  });

  const couplers = getRows('couplers').map((r) => ({
    ...r.v,
    partOrigin: r.partOrigin,
    partPath: r.partPath,
    filePath: r.filePath
  }));

  const actionsEnabledRows = getRows('actionsEnabled')
    .filter((r) => typeof r.v.id === 'string' && r.v.id)
    .map((r) => ({ ...r.v, partOrigin: r.partOrigin, partPath: r.partPath, filePath: r.filePath }));
  const actionsEnabled = actionsEnabledRows.map((r) => r.id);

  const bulbSlots = [];
  for (const ap of activePartsList) {
    const sv = ap.slotOptionsRaw?.variables;
    if (!sv || typeof sv !== 'object') continue;
    const sc = ap.scope || {};
    const px = Number(sc.$posX);
    const py = Number(sc.$posY);
    const pz = Number(sc.$posZ);
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;
    const xf = getNodeXform(ap.slotOptions || {});
    const p = applyNodeXform(xf, px, py, pz);
    bulbSlots.push({
      slotName: ap.partPath.split('/').pop() || ap.partName,
      partName: ap.partName,
      parentPart: ap.parent?.partName || '',
      origin: [p.x, p.y, p.z],
      rot: [Number(sc.$rotX) || 0, Number(sc.$rotY) || 0, Number(sc.$rotZ) || 0],
      electric: String(sc.$electric || ''),
      deformGroup: String(sc.$deformGroup || ''),
      range: Number(sc.$lightRange) || 45,
      outerAngle: Number(sc.$lightOuterAngle) || 50,
      nodeRef: String(sc.$nodeRef || ''),
      nodeX: String(sc.$nodeX || ''),
      nodeY: String(sc.$nodeY || '')
    });
  }

  const cameras = {
    onboard: getRows('camerasInternal').map((r) => ({
      ...r.v,
      partOrigin: r.partOrigin,
      partPath: r.partPath,
      filePath: r.filePath
    })),
    relative: getRows('camerasRelative').map((r) => ({
      ...r.v,
      partOrigin: r.partOrigin,
      partPath: r.partPath,
      filePath: r.filePath
    })),
    orbit: dicts.cameraExternal || null,
    chase: dicts.cameraChase || null
  };

  interactionFiles.sort((a, b) => {
    const aCommon = /\/common\/|\\common\\/i.test(String(a.path || '')) ? 0 : 1;
    const bCommon = /\/common\/|\\common\\/i.test(String(b.path || '')) ? 0 : 1;
    return aCommon - bCommon;
  });
  const interactionCatalog =
    interactionFiles.length > 0
      ? loadInteractionCatalog(interactionFiles, components?.actionIconOverrides || null)
      : index.interactionCatalog || null;

  let totalMassKg = 0;
  let frontMassKg = 0;
  let rearMassKg = 0;
  for (const n of nodes) {
    totalMassKg += n.nodeWeight;
    if (n.pos[1] < 0) frontMassKg += n.nodeWeight;
    else rearMassKg += n.nodeWeight;
  }
  const { peakPowerHp, peakTorqueNm } = computePeakEngineStats(dicts, ptDevices);

  const compileTimeMs =
    Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) /
    10;

  return {
    meta: {
      source: 'js',
      spawnHash: computeAssemblyHash(activePartsList, configVars),
      model: model || parsedConfig.model || mainPartName,
      mainPartName,
      configName: parsedConfig.configurationName || '',
      compileTimeMs,
      daeSources: [...daePaths]
    },
    options,
    partsTree,
    activePartsByPath,
    variables: vars,
    components,
    nodes,
    nodesById,
    beams,
    triangles,
    quads,
    torsionbars,
    rails,
    slidenodes,
    hydros,
    couplers,
    actionsEnabled,
    actionsEnabledRows,
    bulbSlots,
    glowMap: dicts.glowMap || {},
    refNodes,
    flexbodies,
    props,
    triggers,
    triggerEventLinks,
    interactionCatalog,
    cameras,
    occupantSlots: dicts.occupantSlots || {},
    mirrors,
    wheels,
    powertrain: {
      devices: ptDevices,
      roots: ptRoots,
      edges: ptEdges
    },
    energyStorage: dicts.energyStorage || {},
    controller,
    stats: {
      totalMassKg: Math.round(totalMassKg),
      frontMassKg: Math.round(frontMassKg),
      rearMassKg: Math.round(rearMassKg),
      wheelbaseM: null,
      peakPowerHp,
      peakTorqueNm
    },
    diagnostics
  };
}
