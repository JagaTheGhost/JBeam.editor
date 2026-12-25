/*
  JBeam Studio - Assembly Resolver
  Resolves slot hierarchies, manages part selection states, and builds
  composite multi-part vehicle structures with distinct color coding.
*/

import { decodeWithMeta } from '../jbeam/sjsonParser.js';
import { processPart } from '../jbeam/tableSchema.js';
import { evaluateJBeamValue } from '../jbeam/expressionParser.js';
import {
  sanitizeVariables,
  resolveSlotVariables,
  resolvePartNodesAndBeams,
  mergePartComponents,
  mergeDictSection
} from '../jbeam/variables.js';
import { getNodeXform, applyNodeXform, flexbodyXform } from '../jbeam/nodeTransform.js';
import { detectModifierLeaks } from '../jbeam/modifierLeaks.js';

export const PART_PALETTE = [
  '#00e5ff', // Vibrant Cyan
  '#ff9100', // Vibrant Orange
  '#00e676', // Emerald Green
  '#d500f9', // Neon Purple
  '#ffd600', // Bright Yellow
  '#2979ff', // Electric Blue
  '#ff1744', // Crimson Red
  '#76ff03', // Lime Green
  '#b388ff', // Soft Violet
  '#1de9b6', // Bright Teal
  '#ff6d00', // Deep Amber
  '#00b0ff' // Sky Blue
];

/**
 * Assigns a deterministic palette color based on part name index.
 */
export function getPartColor(partName, index = 0) {
  if (!partName) return PART_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < partName.length; i++) {
    hash = (hash << 5) - hash + partName.charCodeAt(i);
    hash |= 0;
  }
  const colorIndex = Math.abs(hash + index) % PART_PALETTE.length;
  return PART_PALETTE[colorIndex];
}

export function partFitsSlot(partInfo, slot) {
  if (!partInfo || !slot) return false;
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

/**
 * Recursively resolves a nested slot hierarchy tree starting from a root part.
 *
 * @param {string} rootPartName - Name of root vehicle part (slotType: 'main')
 * @param {Object} partsMap - Index of all parts in workspace
 * @param {Object} slotTypeMap - Mapping of slotType to part descriptors
 * @param {Object} activeSelections - Mapping of slotName to selected partName
 * @param {Set} [visited] - Recursion cycle guard
 * @param {number} [depth=0] - Recursion depth
 * @param {Object|null} [accumulatedOptions=null] - Inherited slot options (e.g. nodeOffset, nodeMove)
 * @returns {Object|null} Hierarchical assembly tree node
 */
export function resolveAssemblyTree(
  rootPartName,
  partsMap,
  slotTypeMap,
  activeSelections = {},
  visited = new Set(),
  depth = 0,
  accumulatedOptions = null,
  configVars = null,
  slotPathPrefix = '/',
  slotRecursion = new Map()
) {
  if (!rootPartName || visited.has(rootPartName) || depth > 50) return null;
  visited.add(rootPartName);

  const partInfo = partsMap[rootPartName];
  if (!partInfo) return null;

  const resolvedNode = {
    partName: rootPartName,
    partPath: slotPathPrefix,
    description: partInfo.information?.name?.txt || partInfo.information?.name || rootPartName,
    slotType: partInfo.slotType,
    filePath: partInfo.filePath,
    color: getPartColor(rootPartName, depth),
    nodeCount: partInfo.nodeCount,
    beamCount: partInfo.beamCount,
    triCount: partInfo.triCount,
    slotOptions: accumulatedOptions,
    slots: []
  };

  for (const slot of partInfo.slots || []) {
    const nextRecursion = (slotRecursion.get(slot.name) || 0) + 1;
    if (typeof slot.maxRecursion === 'number' && nextRecursion > slot.maxRecursion) {
      continue;
    }

    // Determine compatible parts for this slot (denyTypes matches candidate slotTypes, not partName)
    const compatibleParts = [];
    for (const allowedType of slot.allowTypes || []) {
      const candidates = slotTypeMap[allowedType] || [];
      for (const cand of candidates) {
        const candTypes =
          cand.slotTypes && cand.slotTypes.length > 0
            ? cand.slotTypes
            : cand.slotType
              ? [cand.slotType]
              : [];
        const isDenied =
          Array.isArray(slot.denyTypes) &&
          slot.denyTypes.length > 0 &&
          candTypes.some((t) => slot.denyTypes.includes(t));
        if (!isDenied && !compatibleParts.includes(cand.partName)) {
          compatibleParts.push(cand.partName);
        }
      }
    }

    const currentSlotPath = `${slotPathPrefix}${slot.name}/`;
    // Support full slot-path overrides first, then flat slot-name keys
    let chosenPartName = activeSelections[currentSlotPath];
    if (chosenPartName === undefined) {
      chosenPartName = activeSelections[slot.name];
    }
    if (chosenPartName === undefined) {
      chosenPartName = slot.default;
    }
    if (typeof chosenPartName === 'string' && chosenPartName.startsWith('$=')) {
      if (configVars) {
        const evalVars = {
          ...(accumulatedOptions?.variables || {}),
          ...configVars,
          ...(slot.slotOptions?.variables || {})
        };
        const evaluated = evaluateJBeamValue(chosenPartName, evalVars);
        chosenPartName =
          typeof evaluated === 'string' && !evaluated.startsWith('$=') ? evaluated : '';
      } else {
        chosenPartName = '';
      }
    }

    // BeamNG slotSystem.lua: coreSlot cannot be left empty if a default exists
    if (
      slot.coreSlot &&
      (!chosenPartName || chosenPartName === '' || chosenPartName === 'none') &&
      slot.default
    ) {
      chosenPartName = slot.default;
      if (typeof chosenPartName === 'string' && chosenPartName.startsWith('$=') && configVars) {
        const evalVars = {
          ...(accumulatedOptions?.variables || {}),
          ...configVars,
          ...(slot.slotOptions?.variables || {})
        };
        const evaluated = evaluateJBeamValue(chosenPartName, evalVars);
        chosenPartName =
          typeof evaluated === 'string' && !evaluated.startsWith('$=') ? evaluated : '';
      }
    }

    // If an empty string or "none" was chosen
    const isNone = chosenPartName === '' || chosenPartName === 'none';

    let childSubtree = null;
    const candidatePart = !isNone && chosenPartName ? partsMap[chosenPartName] : null;
    const fitsSlot = candidatePart ? partFitsSlot(candidatePart, slot) : false;
    if (candidatePart && fitsSlot) {
      // BeamNG overwrite semantics: child slotOptions override parent slotOptions, while variables merge
      const childAccumulated = {
        ...(accumulatedOptions || {}),
        ...(slot.slotOptions || {})
      };

      if (accumulatedOptions?.variables && slot.slotOptions?.variables) {
        childAccumulated.variables = {
          ...accumulatedOptions.variables,
          ...slot.slotOptions.variables
        };
      }

      const nextSlotRecursion = new Map(slotRecursion);
      nextSlotRecursion.set(slot.name, nextRecursion);

      childSubtree = resolveAssemblyTree(
        chosenPartName,
        partsMap,
        slotTypeMap,
        activeSelections,
        new Set(visited),
        depth + 1,
        childAccumulated,
        configVars,
        currentSlotPath,
        nextSlotRecursion
      );
    }

    resolvedNode.slots.push({
      slotName: slot.name,
      slotPath: currentSlotPath,
      description: slot.description || slot.name,
      allowTypes: slot.allowTypes,
      coreSlot: slot.coreSlot,
      defaultPart: slot.default || '',
      chosenPart: isNone ? '' : fitsSlot || !candidatePart ? chosenPartName : '',
      isNone: isNone || (Boolean(candidatePart) && !fitsSlot),
      availableParts: compatibleParts,
      slotOptions: slot.slotOptions,
      child: childSubtree
    });
  }

  return resolvedNode;
}

/**
 * Traverses an assembly tree and collects all chosen parts (including hidden parts marked via `hidden: true`)
 * so full vehicle physics, cross-part beams, modifiers, and $components stay intact when parts are visually hidden.
 */
export function getAssembledPartsWithVisibility(treeNode, partVisibility = {}) {
  const result = [];
  if (!treeNode) return result;

  function traverse(node) {
    if (!node) return;
    const visKey =
      node.partPath && partVisibility[node.partPath] !== undefined
        ? node.partPath
        : node.partName;
    const isVisible = partVisibility[visKey] !== false; // default visible
    result.push({
      partName: node.partName,
      partPath: node.partPath || null,
      filePath: node.filePath,
      color: node.color,
      slotOptions: node.slotOptions || null,
      hidden: !isVisible
    });

    for (const s of node.slots || []) {
      if (s.child) {
        traverse(s.child);
      }
    }
  }

  traverse(treeNode);
  return result;
}

/**
 * Traverses an assembly tree and collects all active chosen part names.
 *
 * @param {Object} treeNode - Root node of assembly tree
 * @param {Object} [partVisibility] - Map of partName -> boolean
 * @returns {Array<{partName: string, filePath: string, color: string, slotOptions: Object|null}>}
 */
export function getActiveAssembledParts(treeNode, partVisibility = {}) {
  const result = [];
  if (!treeNode) return result;

  function traverse(node) {
    if (!node) return;
    const visKey =
      node.partPath && partVisibility[node.partPath] !== undefined
        ? node.partPath
        : node.partName;
    const isVisible = partVisibility[visKey] !== false; // default visible
    if (isVisible) {
      result.push({
        partName: node.partName,
        partPath: node.partPath || null,
        filePath: node.filePath,
        color: node.color,
        slotOptions: node.slotOptions || null
      });
    }

    for (const s of node.slots || []) {
      if (s.child) {
        traverse(s.child);
      }
    }
  }

  traverse(treeNode);
  return result;
}

/**
 * Applies BeamNG nodeRotate / nodeOffset / nodeMove formulas to a node.
 * Supports numbered suffixes (nodeRotate1, nodeOffset2, nodeMove2), pivot points (px/py/pz),
 * ignoreNodeOffset, bilateral X-sign reflection, and "$var" / "$=" expressions.
 */
export function applyNodeOffsets(node, slotOptions = null, variables = {}) {
  if (!node) return;
  const px =
    Number(
      node.posX !== undefined
        ? node.posX
        : node.pos && node.pos[0] !== undefined
          ? node.pos[0]
          : node.rx !== undefined
            ? node.rx
            : 0
    ) || 0;
  const py =
    Number(
      node.posY !== undefined
        ? node.posY
        : node.pos && node.pos[1] !== undefined
          ? node.pos[1]
          : node.ry !== undefined
            ? node.ry
            : 0
    ) || 0;
  const pz =
    Number(
      node.posZ !== undefined
        ? node.posZ
        : node.pos && node.pos[2] !== undefined
          ? node.pos[2]
          : node.rz !== undefined
            ? node.rz
            : 0
    ) || 0;

  const transformSource = {};
  const collectXformKeys = (src) => {
    if (!src || typeof src !== 'object') return;
    for (const [k, v] of Object.entries(src)) {
      if (k === 'ignoreNodeOffset' || /^node(Offset|Move|Rotate)\d*$/.test(k)) {
        transformSource[k] = v;
      }
    }
  };
  collectXformKeys(slotOptions);
  collectXformKeys(node);

  const evalNum = (v) => {
    if (typeof v === 'number') return v;
    const ev = evaluateJBeamValue(v, variables);
    const n = Number(ev);
    return Number.isFinite(n) ? n : NaN;
  };

  const xf = getNodeXform(transformSource, evalNum);
  const finalPos = applyNodeXform(xf, px, py, pz);

  node.posNoOffset = [px, py, pz];
  node.totalOffset = [finalPos.x - px, finalPos.y - py, finalPos.z - pz];
  node.__nodeXform = xf;
  node.pos = [finalPos.x, finalPos.y, finalPos.z];
  node.posX = finalPos.x;
  node.posY = finalPos.y;
  node.posZ = finalPos.z;
}

// Bounded cross-call cache of raw decoded AST bundles (keyed by filePath, validated by exact text)
const rawBundleCache = new Map();
const MAX_PARSED_BUNDLE_CACHE = 800;

function cloneRawWithMeta(val) {
  if (val === null || typeof val !== 'object') return val;
  const out = Array.isArray(val) ? [] : {};
  for (const k of Object.keys(val)) {
    if (k === '__meta') continue;
    out[k] = cloneRawWithMeta(val[k]);
  }
  if (val.__meta) {
    const metaCopy = { ...val.__meta };
    if (Array.isArray(out)) {
      Object.defineProperty(out, '__meta', {
        value: metaCopy,
        enumerable: false,
        writable: true,
        configurable: true
      });
    } else {
      out.__meta = metaCopy;
    }
  }
  return out;
}

const SKIP_DICT_SECTIONS = new Set([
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

/**
 * Loads, parses, and merges full structural data for all active assembled parts.
 *
 * @param {Array<{partName: string, filePath: string, color: string}>} activeParts
 * @param {Function} readFileFn - Async or sync function reading file text given filePath
 * @param {Object} [configVars={}] - User vehicle configuration variables (from .pc)
 * @returns {Promise<Object>} Merged composite parts object ready for JBeamViewport
 */
const SCALING_IGNORE_SECTIONS = new Set([
  'maxIDs',
  'options',
  'slotType',
  'skinName',
  'globalSkin',
  'skinType',
  'validTables'
]);

/**
 * BeamNG scaling.lua parity: multiplies numeric `<key>` by `scale<key>` and removes `scale<key>`.
 */
export function applyScalingModifiers(partData) {
  if (!partData || typeof partData !== 'object') return;
  for (const [secKey, secVal] of Object.entries(partData)) {
    if (
      SCALING_IGNORE_SECTIONS.has(secKey) ||
      secKey.startsWith('__') ||
      !secVal ||
      typeof secVal !== 'object' ||
      Array.isArray(secVal)
    ) {
      continue;
    }
    const stack = [secVal];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object') continue;
      for (const [k, v] of Object.entries(cur)) {
        if (k === '__meta' || k.startsWith('__')) continue;
        if (typeof v === 'number' && k.startsWith('scale') && k.length > 5) {
          const baseKey = k.slice(5);
          if (typeof cur[baseKey] === 'number') {
            cur[baseKey] = cur[baseKey] * v;
          }
          delete cur[k];
        } else if (v && typeof v === 'object') {
          stack.push(v);
        }
      }
    }
  }
}

/**
 * BeamNG sectionMerger.lua parity: merges `triggers2` -> `triggers` and `rails2` -> `rails`.
 */
export function mergeCompatibilitySections(partData) {
  if (!partData || typeof partData !== 'object') return;
  for (const [source, target] of [
    ['triggers2', 'triggers'],
    ['rails2', 'rails']
  ]) {
    const srcSec = partData[source];
    if (!srcSec || typeof srcSec !== 'object') continue;
    if (!partData[target] || typeof partData[target] !== 'object') {
      partData[target] = {};
    }
    let nextIdx = 0;
    for (const tk of Object.keys(partData[target])) {
      if (tk === '__meta') continue;
      const n = Number(tk);
      if (Number.isInteger(n) && n >= nextIdx) nextIdx = n + 1;
    }
    for (const [k, v] of Object.entries(srcSec)) {
      if (k === '__meta') continue;
      const n = Number(k);
      if (Number.isInteger(n) && n >= 0) {
        partData[target][String(nextIdx++)] = v;
      } else {
        partData[target][k] = v;
      }
    }
    delete partData[source];
  }
}

export async function buildCompositeVehicleData(activeParts, readFileFn, configVars = {}) {
  const compositeParts = {};
  const loadedEntries = [];
  const vehicleDefaultVars = {};
  const callRawCache = new Map(); // filePath -> raw bundle.data within this call
  const modifierCarryOver = {}; // sectionName -> { local, origins } carried in assembly order

  // Pass 0: Prefetch all unique file paths concurrently (avoids sequential disk I/O stalls on large vanilla vehicles)
  const uniqueFilePaths = [];
  const seenPaths = new Set();
  for (const item of activeParts) {
    if (item?.filePath && !seenPaths.has(item.filePath)) {
      seenPaths.add(item.filePath);
      uniqueFilePaths.push(item.filePath);
    }
  }
  const fileTextByPath = new Map();
  await Promise.all(
    uniqueFilePaths.map(async (fp) => {
      try {
        const text = await readFileFn(fp);
        if (text) fileTextByPath.set(fp, text);
      } catch (err) {
        console.warn(`[AssemblyResolver] Error reading file ${fp}:`, err);
      }
    })
  );

  // Pass 1: Decode and run tableSchema in assembly tree order (preserving modifier carry-over)
  for (const item of activeParts) {
    try {
      let rawFileData = callRawCache.get(item.filePath);
      if (!rawFileData) {
        const text = fileTextByPath.get(item.filePath);
        if (!text) continue;

        const cached = rawBundleCache.get(item.filePath);
        if (cached && cached.text === text) {
          rawFileData = cached.data;
        } else {
          const bundle = decodeWithMeta(text, item.filePath, true);
          if (!bundle?.data) continue;
          rawFileData = bundle.data;
          if (rawBundleCache.size >= MAX_PARSED_BUNDLE_CACHE) {
            const oldestKey = rawBundleCache.keys().next().value;
            rawBundleCache.delete(oldestKey);
          }
          rawBundleCache.set(item.filePath, { text, data: rawFileData });
        }
        callRawCache.set(item.filePath, rawFileData);
      }

      if (rawFileData && rawFileData[item.partName]) {
        const partData = cloneRawWithMeta(rawFileData[item.partName]);
        processPart(item.partName, partData, [], {
          deferDisable: true,
          modifierCarryOver,
          filePath: item.filePath
        });
        if (partData.variablesMap) {
          for (const [vName, vDef] of Object.entries(partData.variablesMap)) {
            if (vehicleDefaultVars[vName] === undefined && vDef?.default !== undefined) {
              vehicleDefaultVars[vName] = vDef.default;
            }
          }
        }
        loadedEntries.push({ item, partData });
      }
    } catch (err) {
      console.warn(`[AssemblyResolver] Error loading part ${item.partName}:`, err);
    }
  }

  // Merge $components across assembled parts before resolving expressions (include slot-level variables)
  const preComponentVars = {
    ...vehicleDefaultVars,
    ...(configVars || {})
  };
  for (const { item } of loadedEntries) {
    if (item.slotOptions?.variables && typeof item.slotOptions.variables === 'object') {
      Object.assign(
        preComponentVars,
        resolveSlotVariables(item.slotOptions.variables, preComponentVars)
      );
    }
  }
  const mergedComponents = mergePartComponents(
    loadedEntries.map((e) => e.partData),
    preComponentVars
  );
  const mergedDicts = {};

  // Pass 2: Resolve variables, $components, expressions, dynamic disable flags, and node/flexbody/prop transforms
  for (const { item, partData } of loadedEntries) {
    try {
      partData.__color = item.color;
      partData.__filePath = item.filePath;
      partData.__partName = item.partName;
      partData.__hidden = Boolean(item.hidden);
      partData.__slotOptions = item.slotOptions || null;

      const baseVars = {
        ...vehicleDefaultVars,
        ...(configVars || {}),
        $components: mergedComponents
      };
      const slotVars = item.slotOptions?.variables || {};
      const combinedVars = {
        ...baseVars,
        ...resolveSlotVariables(slotVars, baseVars)
      };
      const activeVars = sanitizeVariables(partData.variablesMap || {}, combinedVars);
      activeVars.$components = mergedComponents;
      partData.__activeVars = activeVars;

      const resolvedSlotOptions = item.slotOptions
        ? evaluateJBeamValue(item.slotOptions, activeVars)
        : null;
      partData.__slotOptions = resolvedSlotOptions;

      resolvePartNodesAndBeams(partData, activeVars);
      mergeCompatibilitySections(partData);
      applyScalingModifiers(partData);

      // Merge dictionary sections (engine, turbocharger, etc.) with $+, $*, $<, $> support
      for (const [secName, secVal] of Object.entries(partData)) {
        if (SKIP_DICT_SECTIONS.has(secName) || secName.startsWith('__')) continue;
        if (partData.validTables?.[secName]) continue;
        if (secVal && typeof secVal === 'object' && !Array.isArray(secVal)) {
          if (!mergedDicts[secName]) mergedDicts[secName] = {};
          mergeDictSection(mergedDicts[secName], secVal, activeVars);
        }
      }

      // If the slot itself has disable === true, suppress emitted table rows of this part
      if (resolvedSlotOptions?.disable === true) {
        for (const secName of Object.keys(partData)) {
          if (
            partData.validTables?.[secName] &&
            partData[secName] &&
            typeof partData[secName] === 'object'
          ) {
            for (const rk of Object.keys(partData[secName])) {
              if (rk !== '__meta') delete partData[secName][rk];
            }
          }
        }
      }

      // Tag all nodes with owning part info & color, and apply BeamNG nodeRotate/nodeOffset/nodeMove
      if (partData.nodes) {
        for (const nKey of Object.keys(partData.nodes)) {
          if (nKey === '__meta') continue;
          const node = partData.nodes[nKey];
          node.__partName = item.partName;
          node.__partColor = item.color;
          node.__filePath = item.filePath;
          applyNodeOffsets(node, resolvedSlotOptions, activeVars);
        }
      }

      // Transform flexbody pos/rot with nodeRotate/nodeOffset/nodeMove (meshs.lua parity)
      if (partData.flexbodies) {
        let sumNodeX = 0;
        let countNodeX = 0;
        if (partData.nodes) {
          for (const nKey of Object.keys(partData.nodes)) {
            if (nKey === '__meta') continue;
            const nx = Number(partData.nodes[nKey]?.pos?.[0] ?? partData.nodes[nKey]?.x);
            if (Number.isFinite(nx)) {
              sumNodeX += nx;
              countNodeX++;
            }
          }
        }
        const refNodeX = countNodeX > 0 ? sumNodeX / countNodeX : 0;
        const evalNum = (v) => {
          const ev = evaluateJBeamValue(v, activeVars);
          const n = Number(ev);
          return Number.isFinite(n) ? n : NaN;
        };
        for (const fKey of Object.keys(partData.flexbodies)) {
          if (fKey === '__meta') continue;
          const fb = partData.flexbodies[fKey];
          if (!fb || typeof fb !== 'object') continue;
          const fbSource = { ...(resolvedSlotOptions || {}), ...fb };
          const fbXf = getNodeXform(fbSource, evalNum);
          if (!fbXf.identity) {
            const p = fb.pos || {};
            const r = fb.rot || {};
            const res = flexbodyXform(
              fbXf,
              Number(p.x) || 0,
              Number(p.y) || 0,
              Number(p.z) || 0,
              Number(r.x) || 0,
              Number(r.y) || 0,
              Number(r.z) || 0,
              Math.abs(refNodeX) > 0.05 ? refNodeX : 0
            );
            if (res) {
              fb.pos = res.pos;
              if (res.rot) fb.rot = res.rot;
            }
          }
        }
      }

      // Transform props baseTranslationGlobal* with nodeRotate/nodeOffset/nodeMove
      if (partData.props) {
        const evalNum = (v) => {
          const ev = evaluateJBeamValue(v, activeVars);
          const n = Number(ev);
          return Number.isFinite(n) ? n : NaN;
        };
        for (const pKey of Object.keys(partData.props)) {
          if (pKey === '__meta') continue;
          const pr = partData.props[pKey];
          if (!pr || typeof pr !== 'object') continue;
          const pSource = { ...(resolvedSlotOptions || {}), ...pr };
          const pXf = getNodeXform(pSource, evalNum);
          if (!pXf.identity) {
            for (const gk of [
              'baseTranslationGlobal',
              'baseTranslationGlobalElastic',
              'baseTranslationGlobalRigid'
            ]) {
              if (pr[gk] && typeof pr[gk] === 'object') {
                const g = pr[gk];
                const q = applyNodeXform(pXf, Number(g.x) || 0, Number(g.y) || 0, Number(g.z) || 0);
                pr[gk] = q;
              }
            }
          }
        }
      }

      // Tag all beams with owning part info & color
      if (partData.beams) {
        for (const bKey of Object.keys(partData.beams)) {
          if (bKey === '__meta') continue;
          partData.beams[bKey].__partName = item.partName;
          partData.beams[bKey].__partColor = item.color;
          partData.beams[bKey].__filePath = item.filePath;
        }
      }

      // Tag all triangles with owning part info & color
      if (partData.triangles) {
        for (const tKey of Object.keys(partData.triangles)) {
          if (tKey === '__meta') continue;
          partData.triangles[tKey].__partName = item.partName;
          partData.triangles[tKey].__partColor = item.color;
          partData.triangles[tKey].__filePath = item.filePath;
        }
      }

      // Tag all quads with owning part info & color
      if (partData.quads) {
        for (const qKey of Object.keys(partData.quads)) {
          if (qKey === '__meta') continue;
          partData.quads[qKey].__partName = item.partName;
          partData.quads[qKey].__partColor = item.color;
          partData.quads[qKey].__filePath = item.filePath;
        }
      }

      // Avoid silently overwriting duplicate reused parts (e.g. L/R light bulbs, shared wheels/tires/emitters)
      let instanceKey = item.partName;
      if (Object.prototype.hasOwnProperty.call(compositeParts, instanceKey)) {
        instanceKey = item.partPath ? `${item.partName}@${item.partPath}` : `${item.partName}#2`;
        let dupIdx = 2;
        while (Object.prototype.hasOwnProperty.call(compositeParts, instanceKey)) {
          dupIdx += 1;
          instanceKey = `${item.partName}#${dupIdx}`;
        }
      }
      partData.__partPath = item.partPath || null;
      partData.__instanceKey = instanceKey;

      compositeParts[instanceKey] = partData;
    } catch (err) {
      console.warn(`[AssemblyResolver] Error resolving part ${item.partName}:`, err);
    }
  }

  // BeamNG loader.lua global vehicle.options defaults
  if (!mergedDicts.options) mergedDicts.options = {};
  if (mergedDicts.options.beamSpring === undefined) mergedDicts.options.beamSpring = 4300000;
  if (mergedDicts.options.beamDeform === undefined) mergedDicts.options.beamDeform = 220000;
  if (mergedDicts.options.beamDamp === undefined) mergedDicts.options.beamDamp = 580;
  if (mergedDicts.options.nodeWeight === undefined) mergedDicts.options.nodeWeight = 25;
  if (mergedDicts.options.beamStrength === undefined) mergedDicts.options.beamStrength = Infinity;

  Object.defineProperty(compositeParts, '__mergedDicts', {
    value: mergedDicts,
    enumerable: false,
    configurable: true
  });
  Object.defineProperty(compositeParts, '__modifierLeaks', {
    value: detectModifierLeaks(compositeParts),
    enumerable: false,
    configurable: true
  });

  return compositeParts;
}

/**
 * Deterministic spawn hash matching BeamNG loader.lua's cache key concept.
 * Deliberately excludes `hidden` so toggling part visibility does not trigger a full vehicle rebuild.
 */
export function computeAssemblyHash(activeParts = [], configVars = {}) {
  const partsSig = activeParts.map((p) => ({
    n: p.partName,
    p: p.partPath || '',
    f: p.filePath || '',
    o: p.slotOptions || null
  }));
  const str = JSON.stringify({ parts: partsSig, vars: configVars || {} });
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export default {
  PART_PALETTE,
  getPartColor,
  resolveAssemblyTree,
  getActiveAssembledParts,
  getAssembledPartsWithVisibility,
  buildCompositeVehicleData,
  applyNodeOffsets,
  computeAssemblyHash
};
