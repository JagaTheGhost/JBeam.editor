/*
  JBeam Studio - Vehicle Assembly Indexer
  Discovers, indexes, and categorizes JBeam parts, slots, and .pc configurations
  across any BeamNG vehicle mod directory.
*/

import { decodeWithMeta } from '../jbeam/sjsonParser.js';
import { loadInteractionCatalog } from '../jbeam/interactionLoader.js';
import { toJsArray as toJsArrayNullable } from '../../domain/jbeam/elementUtils.js';

export function safeStringVal(val, fallback = '') {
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
  return fallback;
}

export function toJsArray(obj) {
  return toJsArrayNullable(obj) || [];
}

const SLOT_META_KEYS = new Set([
  'name',
  'type',
  'allowTypes',
  'denyTypes',
  'default',
  'description',
  'coreSlot',
  'maxRecursion'
]);

function normalizeSlotTypes(rawSlotType) {
  if (typeof rawSlotType === 'string') {
    return rawSlotType ? [rawSlotType] : ['main'];
  }
  if (Array.isArray(rawSlotType) || (rawSlotType && typeof rawSlotType === 'object')) {
    const arr = toJsArray(rawSlotType)
      .map((v) => safeStringVal(v))
      .filter(Boolean);
    return arr.length > 0 ? arr : ['main'];
  }
  return ['main'];
}

function hasSlotEntries(raw) {
  if (!raw || typeof raw !== 'object') return false;
  return toJsArray(raw).length > 0;
}

/**
 * Parses all parts and their slot definitions from a JBeam document text.
 *
 * @param {string} text - JBeam file text content
 * @param {string} filePath - Path or filename of the JBeam file
 * @returns {Array<Object>} List of indexed part descriptors
 */
export function extractPartsFromJBeamText(text, filePath) {
  if (!text || typeof text !== 'string') return [];
  const parts = [];

  try {
    const bundle = decodeWithMeta(text, filePath, false);
    if (!bundle?.data || typeof bundle.data !== 'object') return [];

    const partNames = Object.keys(bundle.data).filter((k) => k !== '__meta');
    for (const partName of partNames) {
      const part = bundle.data[partName];
      if (!part || typeof part !== 'object') continue;

      const rawSlotType = part.slotType !== undefined ? part.slotType : part.options?.slotType;
      const slotTypes = normalizeSlotTypes(rawSlotType);
      const useSlots2 = hasSlotEntries(part.slots2);
      const slotsRaw = useSlots2 ? part.slots2 : hasSlotEntries(part.slots) ? part.slots : null;
      const slotsList = [];

      if (slotsRaw && typeof slotsRaw === 'object') {
        const slotRows = toJsArray(slotsRaw);
        let header = null;
        let startIdx = 0;
        let localModifiers = {};

        for (let r = 0; r < slotRows.length; r++) {
          const entry = slotRows[r];
          if (!entry || typeof entry !== 'object') continue;
          const isArrRow =
            Array.isArray(entry) || entry.__meta?.type === 'array' || entry[0] !== undefined;
          if (!isArrRow) {
            for (const [mk, mv] of Object.entries(entry)) {
              if (mk !== '__meta') localModifiers[mk] = mv;
            }
            startIdx = r + 1;
            continue;
          }
          const firstRowArr = toJsArray(entry);
          if (useSlots2) {
            if (firstRowArr.includes('name')) {
              header = firstRowArr;
              startIdx = r + 1;
            } else {
              header = ['name', 'allowTypes', 'denyTypes', 'default', 'description'];
              startIdx = r;
            }
          } else if (firstRowArr[0] === 'type' || firstRowArr[0] === 'name') {
            header = firstRowArr;
            startIdx = r + 1;
          } else {
            // Headerless legacy v1 slots table
            header = ['type', 'default', 'description'];
            startIdx = r;
          }
          break;
        }

        if (header) {
          for (let i = startIdx; i < slotRows.length; i++) {
            const rawRow = slotRows[i];
            if (!rawRow || typeof rawRow !== 'object') continue;
            const isArrRow =
              Array.isArray(rawRow) || rawRow.__meta?.type === 'array' || rawRow[0] !== undefined;
            if (!isArrRow) {
              for (const [mk, mv] of Object.entries(rawRow)) {
                if (mk !== '__meta') localModifiers[mk] = mv;
              }
              continue;
            }

            const rowArr = toJsArray(rawRow);
            if (rowArr.length === 0) continue;

            const slotObj = { ...localModifiers };
            for (let h = 0; h < header.length; h++) {
              if (header[h]) slotObj[header[h]] = rowArr[h];
            }

            // Extract inline trailing option dictionary (at header.length or last plain dict cell)
            for (let cellIdx = rowArr.length - 1; cellIdx >= 0; cellIdx--) {
              const item = rowArr[cellIdx];
              if (
                item &&
                typeof item === 'object' &&
                !Array.isArray(item) &&
                item.__meta?.type !== 'array'
              ) {
                for (const [ok, ov] of Object.entries(item)) {
                  if (ok !== '__meta') slotObj[ok] = ov;
                }
                break;
              }
            }

            const rawSlotName = slotObj.name || slotObj.type;
            const slotName = safeStringVal(rawSlotName);
            if (slotName) {
              let allowTypes = toJsArray(slotObj.allowTypes || slotObj.type)
                .map((t) => safeStringVal(t))
                .filter(Boolean);
              if (allowTypes.length === 0 && typeof slotObj.type === 'string' && slotObj.type) {
                allowTypes = [slotObj.type];
              } else if (allowTypes.length === 0 && !useSlots2) {
                allowTypes = [slotName];
              }

              const denyTypes = toJsArray(slotObj.denyTypes)
                .map((t) => safeStringVal(t))
                .filter(Boolean);

              const slotOptions = {};
              let hasOptions = false;
              for (const [ok, ov] of Object.entries(slotObj)) {
                if (!SLOT_META_KEYS.has(ok) && ok !== '__meta' && ov !== undefined) {
                  slotOptions[ok] = ov;
                  hasOptions = true;
                }
              }

              slotsList.push({
                name: slotName,
                allowTypes,
                denyTypes,
                default: safeStringVal(slotObj.default, ''),
                description: safeStringVal(slotObj.description, slotName),
                coreSlot: Boolean(slotObj.coreSlot),
                maxRecursion:
                  typeof slotObj.maxRecursion === 'number' ? slotObj.maxRecursion : undefined,
                slotOptions: hasOptions ? slotOptions : null
              });
            }
          }
        }
      }

      // Count nodes, beams, triangles in this part and collect node IDs
      let nodeCount = 0;
      let beamCount = 0;
      let triCount = 0;
      const nodeIds = [];

      if (part.nodes && (Array.isArray(part.nodes) || typeof part.nodes === 'object')) {
        const nRows = toJsArray(part.nodes);
        if (nRows.length > 0) {
          const header = toJsArray(nRows[0]);
          let idIdx = header.indexOf('id');
          if (idIdx === -1) idIdx = header.indexOf('name');
          if (idIdx === -1) idIdx = 0;

          for (let i = 1; i < nRows.length; i++) {
            const row = toJsArray(nRows[i]);
            if (row.length === 0) continue;
            if (typeof row[0] === 'object' && !Array.isArray(row[0])) continue;
            const nid = row[idIdx];
            if (typeof nid === 'string' && nid.length > 0) {
              nodeIds.push(nid);
            }
          }
        }
        nodeCount =
          nodeIds.length > 0
            ? nodeIds.length
            : Object.keys(part.nodes).filter((k) => k !== '__meta' && k !== '0').length;
      }
      if (part.beams && (Array.isArray(part.beams) || typeof part.beams === 'object')) {
        const bKeys = Object.keys(part.beams).filter((k) => k !== '__meta' && k !== '0');
        beamCount = bKeys.length;
      }
      if (part.triangles && (Array.isArray(part.triangles) || typeof part.triangles === 'object')) {
        const tKeys = Object.keys(part.triangles).filter((k) => k !== '__meta' && k !== '0');
        triCount = tKeys.length;
      }

      parts.push({
        partName,
        filePath,
        slotType: slotTypes[0],
        slotTypes,
        slots: slotsList,
        nodeIds,
        nodeCount,
        beamCount,
        triCount,
        information: part.information || {}
      });
    }
  } catch (err) {
    console.warn(`[VehicleIndexer] Error parsing ${filePath}:`, err.message);
  }

  return parts;
}

function flattenPartsTree(treeNode, parentPath = '/', outParts = {}) {
  if (!treeNode || typeof treeNode !== 'object') return outParts;
  const children = treeNode.children;
  if (children && typeof children === 'object') {
    for (const [slotId, childNode] of Object.entries(children)) {
      if (!childNode || typeof childNode !== 'object') continue;
      const slotPath = `${parentPath}${slotId}/`;
      const chosen = childNode.chosenPartName ?? childNode.partName;
      if (typeof chosen === 'string') {
        outParts[slotPath] = chosen === 'none' ? '' : chosen;
        if (outParts[slotId] === undefined) {
          outParts[slotId] = chosen === 'none' ? '' : chosen;
        }
      }
      flattenPartsTree(childNode, slotPath, outParts);
    }
  }
  return outParts;
}

function normalizePcPaints(pc) {
  if (Array.isArray(pc.paints)) return pc.paints;
  if (Array.isArray(pc.colors)) {
    return pc.colors
      .filter((c) => Array.isArray(c) || (c && typeof c === 'object'))
      .map((c) => {
        if (Array.isArray(c)) {
          return {
            baseColor: [
              Number(c[0]) || 0,
              Number(c[1]) || 0,
              Number(c[2]) || 0,
              c[3] !== undefined ? Number(c[3]) : 1
            ],
            metallic: typeof c[4] === 'number' ? c[4] : undefined,
            roughness: typeof c[5] === 'number' ? c[5] : undefined,
            clearcoat: typeof c[6] === 'number' ? c[6] : undefined,
            clearcoatRoughness: typeof c[7] === 'number' ? c[7] : undefined
          };
        }
        return c;
      });
  }
  return [];
}

/**
 * Parses a BeamNG .pc vehicle configuration file.
 * Supports modern format 2 ({ parts, vars }), partsTree format, and legacy flat slot->part maps.
 *
 * @param {string} text - .pc JSON text
 * @param {string} filePath - Path or filename
 * @returns {Object|null} Configuration descriptor
 */
export function parseVehicleConfiguration(text, filePath) {
  if (!text || typeof text !== 'string') return null;
  try {
    const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    let pc = null;
    try {
      pc = JSON.parse(cleanText);
    } catch {
      // BeamNG .pc files frequently contain comments, trailing commas, or SJSON loose syntax
      const decoded = decodeWithMeta(cleanText, filePath, false);
      pc = decoded?.data;
    }
    if (!pc || typeof pc !== 'object' || Array.isArray(pc)) return null;

    let parts = {};
    let mainPartName = pc.mainPartName || pc.model || '';
    if (pc.parts && typeof pc.parts === 'object' && !Array.isArray(pc.parts)) {
      parts = { ...pc.parts };
      delete parts.__meta;
    } else if (pc.partsTree && typeof pc.partsTree === 'object') {
      parts = flattenPartsTree(pc.partsTree, '/');
      if (!mainPartName && typeof pc.partsTree.chosenPartName === 'string') {
        mainPartName = pc.partsTree.chosenPartName;
      }
    } else if (pc.format === undefined) {
      // Legacy flat .pc format: entire root object is { slotName: partName }
      for (const [k, v] of Object.entries(pc)) {
        if (k !== '__meta' && typeof v === 'string') {
          parts[k] = v;
        }
      }
    }

    return {
      fileName: filePath.split(/[\\/]/).pop(),
      filePath,
      configurationName: pc.Configuration || filePath.split(/[\\/]/).pop().replace(/\.pc$/i, ''),
      model: pc.model || '',
      mainPartName,
      parts,
      partsTree: pc.partsTree || null,
      vars: pc.vars && typeof pc.vars === 'object' ? pc.vars : {},
      paints: normalizePcPaints(pc),
      licenseName: pc.licenseName || ''
    };
  } catch (err) {
    console.warn(`[VehicleIndexer] Error parsing PC file ${filePath}:`, err.message);
    return null;
  }
}

/**
 * Indexes an entire collection of workspace files.
 *
 * @param {Array<{path: string, content: string}>} files - Array of path and text pairs
 * @returns {Object} Complete index of parts, slot types, configurations, and root parts
 */
export function buildWorkspaceIndex(files, workspacePath = '') {
  const partsMap = {};
  const slotTypeMap = {};
  const configurations = [];
  const rootParts = [];
  const nodeToPartMap = {}; // Maps nodeId -> defining partName
  const interactionFiles = [];
  let defaultPc = '';

  const inferVehicleName = () => {
    const ws = String(workspacePath || '')
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop();
    if (ws && ws.toLowerCase() !== 'vehicles' && ws.toLowerCase() !== 'common') {
      return ws.toLowerCase();
    }
    for (const f of files || []) {
      const m = String(f.path || '').match(/(?:^|[\\/])vehicles[\\/]([^\\/]+)[\\/]/i);
      if (m && m[1] && m[1].toLowerCase() !== 'common') return m[1].toLowerCase();
    }
    return '';
  };
  const vehicleHint = inferVehicleName();

  for (const file of files) {
    const lowerPath = String(file.path || '').toLowerCase();
    if (lowerPath.endsWith('.jbeam')) {
      const extracted = extractPartsFromJBeamText(file.content, file.path);
      for (const p of extracted) {
        partsMap[p.partName] = p;

        if (p.nodeIds) {
          for (const nid of p.nodeIds) {
            if (!nodeToPartMap[nid]) {
              nodeToPartMap[nid] = p.partName;
            }
          }
        }

        const types = p.slotTypes && p.slotTypes.length > 0 ? p.slotTypes : [p.slotType || 'main'];
        for (const st of types) {
          if (!slotTypeMap[st]) slotTypeMap[st] = [];
          if (!slotTypeMap[st].some((x) => x.partName === p.partName)) {
            slotTypeMap[st].push(p);
          }
        }

        if (types.includes('main') && !rootParts.some((x) => x.partName === p.partName)) {
          rootParts.push(p);
        }
      }
    } else if (lowerPath.endsWith('.pc')) {
      const config = parseVehicleConfiguration(file.content, file.path);
      if (config) {
        configurations.push(config);
      }
    } else if (lowerPath.endsWith('.interaction.json')) {
      interactionFiles.push({ path: file.path, content: file.content });
    } else if (
      lowerPath.endsWith('/info.json') ||
      lowerPath === 'info.json' ||
      lowerPath.endsWith('\\info.json')
    ) {
      try {
        const cleanInfo =
          typeof file.content === 'string' && file.content.charCodeAt(0) === 0xfeff
            ? file.content.slice(1)
            : file.content;
        const parsedInfo = decodeWithMeta(cleanInfo, file.path, false)?.data;
        if (
          parsedInfo &&
          typeof parsedInfo.default_pc === 'string' &&
          parsedInfo.default_pc.trim()
        ) {
          defaultPc = parsedInfo.default_pc.trim();
        }
      } catch {
        /* ignore invalid info.json */
      }
    }
  }

  // Prioritize primary vehicle core root part over auxiliary/common main parts
  rootParts.sort((a, b) => {
    const aCommon = a.isCommonPart ? 1 : 0;
    const bCommon = b.isCommonPart ? 1 : 0;
    if (aCommon !== bCommon) return aCommon - bCommon;
    if (vehicleHint) {
      const aName = (a.partName || '').toLowerCase();
      const bName = (b.partName || '').toLowerCase();
      const aExact = aName === vehicleHint ? 0 : aName.startsWith(`${vehicleHint}_`) ? 1 : 2;
      const bExact = bName === vehicleHint ? 0 : bName.startsWith(`${vehicleHint}_`) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
    }
    const slotDiff = (b.slots?.length || 0) - (a.slots?.length || 0);
    if (slotDiff !== 0) return slotDiff;
    return (a.partName || '').localeCompare(b.partName || '');
  });

  // Sort configurations alphabetically by name
  configurations.sort((a, b) => a.configurationName.localeCompare(b.configurationName));

  // Common interaction files first so vehicle-specific overrides win (matches lua/common/jbeam/interaction.lua)
  interactionFiles.sort((a, b) => {
    const aCommon = /\/common\/|\\common\\/i.test(String(a.path || '')) ? 0 : 1;
    const bCommon = /\/common\/|\\common\\/i.test(String(b.path || '')) ? 0 : 1;
    return aCommon - bCommon;
  });
  const interactionCatalog =
    interactionFiles.length > 0 ? loadInteractionCatalog(interactionFiles) : null;

  return {
    partsMap,
    slotTypeMap,
    configurations,
    rootParts,
    nodeToPartMap,
    defaultPc,
    interactionCatalog
  };
}

export default {
  extractPartsFromJBeamText,
  parseVehicleConfiguration,
  buildWorkspaceIndex
};
