/**
 * JBeam Studio - Parts Library Donor, Config & Part Indexer
 *
 * Scans BeamNG.drive vehicle archives (content/vehicles/*.zip + common.zip)
 * and unpacked vehicle folders to build a disk-cached catalog of:
 *   - Donor vehicles (info.json metadata + default.png/.jpg preview)
 *   - Vehicle configurations (.pc + info_<cfg>.json + <cfg>.png/.jpg)
 *   - Individual JBeam parts (slotType, category, flexbody meshes, node/beam counts)
 *
 * Also provides on-demand readers for vehicle/config preview images and full
 * part payloads (.jbeam + referenced .dae + materials.json).
 */

const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { pathToFileURL } = require('url');
const {
  decodeUtf8Clean,
  isDir,
  isFile,
  getZipIndexAsync,
  readZipEntriesByPredicateAsync,
  readSingleZipEntryBufferAsync,
  resolveCommonSourceAsync,
  resolveVehiclesDirsAsync
} = require('./beamngVfs.cjs');

const INDEX_CACHE_VERSION = 7;
const PARTS_CACHE_VERSION = 6;

let cachedSjsonDecode = null;
async function getOfficialSjsonDecoderAsync() {
  if (cachedSjsonDecode) return cachedSjsonDecode;
  try {
    const sharedMod = require('../../shared/sjsonParser.cjs');
    if (typeof sharedMod?.decodeWithMeta === 'function') {
      cachedSjsonDecode = sharedMod.decodeWithMeta;
      return cachedSjsonDecode;
    }
  } catch {
    // Fallback to ESM source in dev if shared module is unavailable
  }
  try {
    const parserUrl = pathToFileURL(
      path.join(__dirname, '../../src/features/jbeam/sjsonParser.js')
    ).href;
    const mod = await import(parserUrl);
    cachedSjsonDecode = mod.decodeWithMeta || mod.default?.decodeWithMeta || null;
  } catch {
    cachedSjsonDecode = null;
  }
  return cachedSjsonDecode;
}

/**
 * Strip circular __meta properties attached by sjsonParser.decodeWithMeta
 * so objects are safe for Electron IPC structuredClone and JSON.stringify.
 */
function stripSjsonMeta(val) {
  if (Array.isArray(val)) {
    return val.map(stripSjsonMeta);
  }
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === '__meta') continue;
      out[k] = stripSjsonMeta(v);
    }
    return out;
  }
  return val;
}

/**
 * Parse any BeamNG .jbeam/.pc/.json file using fast JSON.parse first,
 * then BeamNG's official SJSON parser (sjsonParser.js), then loose fallback.
 */
async function parseJbeamSjsonAsync(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  try {
    return JSON.parse(text);
  } catch {
    // Fall through to official BeamNG SJSON parser
  }
  const decodeWithMeta = await getOfficialSjsonDecoderAsync();
  if (decodeWithMeta) {
    try {
      const bundle = decodeWithMeta(text);
      if (bundle?.data && typeof bundle.data === 'object') {
        return stripSjsonMeta(bundle.data);
      }
    } catch {
      // Fall through to loose parser
    }
  }
  return parseSjsonLoose(text);
}

/**
 * Resolve BeamNG localization keys like "vehiclesData.bastion.Name" or
 * "vehiclesData.blockwall.configurations.corner" into clean readable names.
 */
function humanizeBeamngLocKey(raw, fallback = '') {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('vehiclesData.')) return trimmed;

  const parts = trimmed.split('.');
  let token = parts[parts.length - 1];
  const genericSuffixes = new Set(['Name', 'Description', 'Brand', 'Configuration', 'Config Type']);
  if (genericSuffixes.has(token)) {
    // Prefer explicit fallback (e.g. cfgKey) if it's a config, otherwise second-to-last segment
    if (fallback && (token === 'Configuration' || token === 'Config Type')) {
      token = fallback;
    } else {
      token = parts.length >= 2 ? parts[parts.length - 2] : fallback;
    }
  }
  return String(token || fallback)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/**
 * Lightweight SJSON -> JSON normalizer for BeamNG .jbeam / .pc / info.json files.
 * Strips // and /* *\/ comments, trailing commas, and inserts missing commas
 * between adjacent lines/values where SJSON allows newline separation.
 */
function parseSjsonLoose(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;

  // Fast path: valid strict JSON
  try {
    return JSON.parse(text);
  } catch {
    // Fall through to SJSON normalization
  }

  // Strip comments and normalize strings safely
  let out = '';
  let inString = false;
  let escapeNext = false;
  const len = text.length;

  for (let i = 0; i < len; i++) {
    const ch = text[i];
    const next = i + 1 < len ? text[i + 1] : '';

    if (inString) {
      out += ch;
      if (escapeNext) {
        escapeNext = false;
      } else if (ch === '\\') {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    // Line comment //
    if (ch === '/' && next === '/') {
      while (i < len && text[i] !== '\n') i++;
      out += '\n';
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') out += '\n';
        i++;
      }
      i++; // skip '/'
      continue;
    }

    out += ch;
  }

  // Remove trailing commas before } or ]
  let normalized = out.replace(/,(\s*[}\]])/g, '$1');

  // Fix BeamNG SJSON leading-dot numbers (.5 -> 0.5) and unary plus (+0.5 -> 0.5) outside strings
  normalized = normalized
    .replace(/(^|[\s,[{:])\+(\d)/g, '$1$2')
    .replace(/(^|[\s,[{:-])\.(\d)/g, '$10.$2');

  // Insert missing commas between value-end and next key/value on subsequent lines
  normalized = normalized.replace(
    /([}\]"0-9]|true|false|null)([ \t]*\r?\n[ \t]*)(?=["{\[0-9-]|true\b|false\b|null\b)/g,
    '$1,$2'
  );

  // Replace single-pass unquoted object keys? BeamNG jbeam keys are almost always quoted,
  // but just in case, handle simple `key:` patterns outside strings if JSON.parse fails.
  try {
    return JSON.parse(normalized);
  } catch {
    try {
      const withQuotedKeys = normalized.replace(
        /(^|[{,\n]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/gm,
        '$1"$2":'
      );
      return JSON.parse(withQuotedKeys.replace(/,(\s*[}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

/**
 * Categorize a JBeam part into a user-friendly Parts Library bucket.
 */
function categorizePart(partKey, partObj, relPath = '') {
  // 1. Physics-section-first identification for engines & powertrain
  if (partObj?.mainEngine && typeof partObj.mainEngine === 'object') {
    return 'engine';
  }

  // 2. SlotType (supports string or array of strings), partKey, and file path
  const rawSlot = Array.isArray(partObj?.slotType)
    ? partObj.slotType.join(' ')
    : String(partObj?.slotType || '');
  const slot = rawSlot.toLowerCase();
  const key = String(partKey || '').toLowerCase();
  const file = String(relPath || '').toLowerCase();
  const haystack = `${slot} ${key} ${file}`;
  const hasToken = (words) => new RegExp(`(?:^|[^a-z0-9])(${words})(?:$|[^a-z0-9])`).test(haystack);
  const hasSub = (words) => new RegExp(`(${words})`).test(haystack);

  if (
    hasToken(
      'engine|intake|exhaust|radiator|turbo|supercharger|ecu|intercooler|oilpan|internals|header|muffler|fueltank|n2o|nitrous|alternator|starter|exhmanifold'
    )
  ) {
    return 'engine';
  }
  if (
    hasToken(
      'transmission|transfer_case|transfercase|differential|diff|driveshaft|halfshaft|clutch|flywheel|transaxle|gearbox|axle_shaft|drivemodes'
    )
  ) {
    return 'drivetrain';
  }
  if (
    hasToken(
      'suspension|coilover|strut|shock|spring|swaybar|steering|brake|caliper|rotor|spindle|hub|axle|wishbone|controlarm|subframe|leafspring|tierod|knuckle|panhard|trackbar|wheeldata|abs|dse'
    ) ||
    hasSub('brakepad|coilover|swaybar|leafspring|controlarm|subframe|steering_rack')
  ) {
    return 'suspension';
  }
  if (hasToken('wheel|tire|tyre|hubcap|rim|lugnut|sparetire')) {
    return 'wheels';
  }
  if (Array.isArray(partObj?.powertrain) && partObj.powertrain.length > 1) {
    const ptText = partObj.powertrain
      .map((row) => (Array.isArray(row) ? row.filter((v) => typeof v === 'string').join(' ') : ''))
      .join(' ')
      .toLowerCase();
    if (/gearbox|differential|transfercase|shaft|clutch|torqueconverter|transaxle/.test(ptText)) {
      return 'drivetrain';
    }
    if (/combustionengine|electricmotor/.test(ptText)) {
      return 'engine';
    }
  }
  if (Array.isArray(partObj?.pressureWheels) || Array.isArray(partObj?.hubWheels)) {
    return 'wheels';
  }
  if (
    hasToken(
      'seat|steeringwheel|dash|dashboard|interior|gauges|console|pedal|shifter|carpet|sunvisor'
    ) ||
    hasSub('steeringwheel|dashboard')
  ) {
    return 'interior';
  }
  if (hasToken('frame|chassis|unibody|towhitch|hitch|receiver|rollbar|rollcage|cage')) {
    return 'frame';
  }
  if (
    hasToken(
      'body|bumper|fender|hood|door|trunk|tailgate|glass|windshield|mirror|spoiler|wing|roof|grille|headlight|taillight|lightbar|bed|cab|quarter|fascia|lip|skirt|diffuser|scoop|mudflap|licenseplate|flare|snorkle|snorkel|trim|badge|emblem|wiper|wipers|antenna|window'
    ) ||
    hasSub(
      'fenderflare|doorflare|doorpanel|doordetent|quarterpanel|rockerpanel|sideskirt|taillight|headlight|foglight|lightbar|windshield|licenseplate|mudflap|bedliner|tonneau|bullbar|bumperbar'
    )
  ) {
    return 'body';
  }
  return 'other';
}

/**
 * Extract searchable subtype tags (v8, v6, diesel, electric, coilover, awd, etc.)
 * from a JBeam part's key, name, slotType, file path, and powertrain/energyStorage.
 */
function extractPartTags(partKey, partObj, relPath = '') {
  const infoName = String(partObj?.information?.name || '');
  const slot = String(partObj?.slotType || '');
  const hay = `${partKey} ${infoName} ${slot} ${relPath}`.toLowerCase();
  const tags = new Set();

  const checks = [
    ['v8', /\bv8\b|_v8|v8_/],
    ['v6', /\bv6\b|_v6|v6_/],
    ['v10', /\bv10\b|_v10|v10_/],
    ['v12', /\bv12\b|_v12|v12_/],
    ['i4', /\b(i4|l4|4cyl)\b|_i4|i4_/],
    ['i6', /\b(i6|l6|6cyl)\b|_i6|i6_/],
    ['i3', /\b(i3|3cyl)\b|_i3/],
    ['flat', /\b(flat4|flat6|boxer|f4|f6)\b/],
    ['diesel', /\bdiesel\b|_diesel/],
    ['electric', /\b(electric|ev|emotor|battery)\b/],
    ['turbo', /\b(turbo|twinturbo|tt|bi_turbo)\b/],
    ['supercharger', /\b(supercharger|sc|blower)\b/],
    ['independent', /\b(independent|irs|ifs|wishbone|macpherson|multilink)\b/],
    ['solid_axle', /\b(solid|live_axle|liveaxle|beam_axle)\b/],
    ['coilover', /\b(coilover|strut)\b/],
    ['leaf_spring', /\b(leaf|leafspring)\b/],
    ['rally', /\brally\b/],
    ['offroad', /\b(offroad|crawler|baja|mud)\b/],
    ['drift', /\bdrift\b/],
    ['race', /\b(race|track|gt|hillclimb)\b/],
    ['manual', /\b(manual|5m|6m|4m)\b|_m\b/],
    ['automatic', /\b(auto|automatic|4a|5a|6a|8a)\b/],
    ['dct', /\b(dct|sequential|seq)\b/],
    ['awd', /\b(awd|4wd|4x4|transfer)\b/],
    ['rwd', /\brwd\b/],
    ['fwd', /\bfwd\b/],
    ['lsd', /\b(lsd|limited_slip|locked|welded)\b/],
    ['bumper', /\bbumper\b/],
    ['hood', /\bhood\b/],
    ['fender', /\bfender\b/],
    ['door', /\bdoor\b/],
    ['spoiler', /\b(spoiler|wing)\b/],
    ['seat', /\bseat\b/],
    ['rollcage', /\b(rollcage|rollbar)\b/]
  ];

  for (const [tag, re] of checks) {
    if (re.test(hay)) tags.add(tag);
  }

  // Detect fuel type from mainEngine.energyStorage or fuelType if present
  const eng = partObj?.mainEngine;
  if (eng && typeof eng === 'object') {
    const fuel = String(eng.energyStorage || eng.fuelType || '').toLowerCase();
    if (fuel.includes('diesel')) tags.add('diesel');
    else if (fuel.includes('electric') || fuel.includes('battery')) tags.add('electric');
    else tags.add('petrol');
  } else if (
    categorizePart(partKey, partObj, relPath) === 'engine' &&
    !tags.has('diesel') &&
    !tags.has('electric')
  ) {
    if (/\bengine\b/.test(hay) && !/\b(mount|bay|cover|radiator|exhaust|intake|ecu)\b/.test(hay)) {
      tags.add('petrol');
    }
  }

  return [...tags];
}

/**
 * Extract lightweight metadata from a parsed .jbeam object for every top-level part.
 */
function extractPartsFromJbeamObj(parsed, vehicleId, relPath) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
  const parts = [];

  for (const [partKey, partVal] of Object.entries(parsed)) {
    if (!partVal || typeof partVal !== 'object' || Array.isArray(partVal)) continue;
    // Skip non-part metadata keys if any
    if (
      !partVal.slotType &&
      !partVal.information &&
      !partVal.nodes &&
      !partVal.flexbodies &&
      !partVal.slots
    ) {
      continue;
    }

    const flexbodies = Array.isArray(partVal.flexbodies)
      ? partVal.flexbodies
          .slice(1)
          .map((row) => (Array.isArray(row) && typeof row[0] === 'string' ? row[0] : null))
          .filter(Boolean)
      : [];

    const slotsCount = Array.isArray(partVal.slots)
      ? Math.max(0, partVal.slots.length - 1)
      : Array.isArray(partVal.slots2)
        ? Math.max(0, partVal.slots2.length - 1)
        : 0;

    const nodesCount = Array.isArray(partVal.nodes)
      ? partVal.nodes
          .slice(1)
          .filter((r) => Array.isArray(r) && typeof r[0] === 'string' && !r[0].startsWith('#'))
          .length
      : 0;

    const beamsCount = Array.isArray(partVal.beams)
      ? partVal.beams.slice(1).filter((r) => Array.isArray(r) && r.length >= 2).length
      : 0;

    const trianglesCount = Array.isArray(partVal.triangles)
      ? partVal.triangles.slice(1).filter((r) => Array.isArray(r) && r.length >= 3).length
      : 0;

    const rawInfoName =
      typeof partVal.information?.name === 'string' && partVal.information.name.trim()
        ? partVal.information.name.trim()
        : partKey;
    const infoName = humanizeBeamngLocKey(rawInfoName, humanizeBeamngLocKey(partKey, partKey));

    const slotTypes = Array.isArray(partVal.slotType)
      ? partVal.slotType
          .filter((s) => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
      : typeof partVal.slotType === 'string' && partVal.slotType.trim()
        ? [partVal.slotType.trim()]
        : [];
    const slotType = slotTypes.join(', ');

    const slotDefs = [];
    for (const sKey of ['slots', 'slots2']) {
      const tbl = partVal[sKey];
      if (!Array.isArray(tbl) || tbl.length <= 1) continue;
      for (let i = 1; i < tbl.length; i++) {
        const row = tbl[i];
        if (!Array.isArray(row) || typeof row[0] !== 'string' || !row[0].trim()) continue;
        if (sKey === 'slots2') {
          const allowTypes = Array.isArray(row[1])
            ? row[1].filter((t) => typeof t === 'string' && t.trim())
            : typeof row[1] === 'string' && row[1].trim()
              ? [row[1].trim()]
              : [row[0].trim()];
          const denyTypes = Array.isArray(row[2])
            ? row[2].filter((t) => typeof t === 'string' && t.trim())
            : [];
          const defPart = typeof row[3] === 'string' ? row[3].trim() : '';
          const desc = typeof row[4] === 'string' && row[4].trim() ? row[4].trim() : row[0].trim();
          slotDefs.push({
            slotName: row[0].trim(),
            allowTypes,
            denyTypes,
            defaultPart: defPart,
            description: humanizeBeamngLocKey(desc, row[0].trim())
          });
        } else {
          const sName = row[0].trim();
          const defPart = typeof row[1] === 'string' ? row[1].trim() : '';
          const desc = typeof row[2] === 'string' && row[2].trim() ? row[2].trim() : sName;
          slotDefs.push({
            slotName: sName,
            allowTypes: [sName],
            denyTypes: [],
            defaultPart: defPart,
            description: humanizeBeamngLocKey(desc, sName)
          });
        }
      }
    }

    const category = categorizePart(partKey, partVal, relPath);
    const tags = extractPartTags(partKey, partVal, relPath);

    parts.push({
      id: `${vehicleId}::${partKey}`,
      vehicleId,
      partKey,
      name: infoName,
      authors: typeof partVal.information?.authors === 'string' ? partVal.information.authors : '',
      slotType,
      slotTypes,
      slotDefs,
      category,
      tags,
      jbeamEntry: relPath,
      flexbodyMeshes: [...new Set(flexbodies)],
      hasFlexbody: flexbodies.length > 0,
      stats: {
        nodes: nodesCount,
        beams: beamsCount,
        triangles: trianglesCount,
        slots: slotsCount
      }
    });
  }

  return parts;
}

/**
 * Find the best preview image entry from a map of lowercased entry paths.
 */
function pickVehiclePreviewEntry(entryMapLower, vehicleId) {
  const candidates = [
    `vehicles/${vehicleId}/default.png`,
    `vehicles/${vehicleId}/default.jpg`,
    `vehicles/${vehicleId}/default.jpeg`,
    `vehicles/${vehicleId}/default.webp`,
    `${vehicleId}/default.png`,
    `${vehicleId}/default.jpg`,
    `${vehicleId}/default.webp`,
    'default.png',
    'default.jpg',
    'default.webp'
  ];
  for (const c of candidates) {
    if (entryMapLower.has(c)) return entryMapLower.get(c);
  }
  // Fallback: first png/jpg/webp inside vehicles/<vehicleId>/
  for (const [low, orig] of entryMapLower.entries()) {
    if (
      (low.endsWith('.png') ||
        low.endsWith('.jpg') ||
        low.endsWith('.jpeg') ||
        low.endsWith('.webp')) &&
      !low.includes('/textures/') &&
      !low.includes('_n.') &&
      !low.includes('_s.') &&
      !low.includes('_d.')
    ) {
      return orig;
    }
  }
  return null;
}

/**
 * Index a single vehicle .zip archive.
 */
async function indexVehicleZipAsync(zipPath, fallbackVehicleId) {
  const zipIndex = await getZipIndexAsync(zipPath);
  if (!zipIndex || !zipIndex.entries || zipIndex.entries.size === 0) return null;

  const entryMapLower = new Map();
  let detectedVehicleId = fallbackVehicleId;

  for (const [low, e] of zipIndex.entries.entries()) {
    entryMapLower.set(low, e.entryName);
    const m = low.match(/^vehicles\/([^/]+)\/info\.json$/);
    if (m && m[1] !== 'common') {
      detectedVehicleId = m[1];
    }
  }

  const vehicleId = detectedVehicleId;
  const isCommon = vehicleId === 'common' || path.basename(zipPath).toLowerCase() === 'common.zip';

  // Read ONLY info.json, *.pc, info_*.json for fast vehicle + config catalog indexing
  // (.jbeam parts are indexed lazily per-vehicle when the user opens a vehicle)
  const textEntries = await readZipEntriesByPredicateAsync(
    zipPath,
    (_entryName, low) =>
      low.endsWith('.pc') ||
      low.endsWith('/info.json') ||
      low === 'info.json' ||
      /\/info_[^/]+\.json$/.test(low) ||
      /^info_[^/]+\.json$/.test(low),
    false
  );

  let infoJson = null;
  const pcFiles = new Map();
  const configInfoFiles = new Map();

  for (const { entryName: origName, content } of textEntries) {
    const low = origName.toLowerCase();
    if (low.endsWith('/info.json') || low === 'info.json') {
      const parsed = parseSjsonLoose(content);
      if (parsed && typeof parsed === 'object') infoJson = parsed;
    } else if (/\/info_([^/]+)\.json$/.test(low) || /^info_([^/]+)\.json$/.test(low)) {
      const base = path.basename(low, '.json').replace(/^info_/, '');
      const parsed = parseSjsonLoose(content);
      if (parsed && typeof parsed === 'object') configInfoFiles.set(base, parsed);
    } else if (low.endsWith('.pc')) {
      const base = path.basename(low, '.pc');
      const parsed = parseSjsonLoose(content);
      if (parsed && typeof parsed === 'object') {
        pcFiles.set(base, { entryPath: origName, data: parsed });
      }
    }
  }

  // Count .jbeam files from zip index without inflating them
  let jbeamFileCount = 0;
  for (const low of entryMapLower.keys()) {
    if (low.endsWith('.jbeam')) jbeamFileCount++;
  }

  // Build config collections
  const configs = [];
  for (const [cfgKey, pcObj] of pcFiles.entries()) {
    const cfgInfo = configInfoFiles.get(cfgKey) || {};
    const pcPartsMap =
      pcObj.data?.parts && typeof pcObj.data.parts === 'object' ? pcObj.data.parts : {};
    const equippedPartKeys = [
      ...new Set(Object.values(pcPartsMap).filter((v) => typeof v === 'string' && v))
    ];

    // Find matching config preview image
    const imgCandidates = [
      `vehicles/${vehicleId}/${cfgKey}.png`,
      `vehicles/${vehicleId}/${cfgKey}.jpg`,
      `vehicles/${vehicleId}/${cfgKey}.jpeg`,
      `vehicles/${vehicleId}/${cfgKey}.webp`,
      `${cfgKey}.png`,
      `${cfgKey}.jpg`,
      `${cfgKey}.webp`
    ];
    let previewEntry = null;
    for (const c of imgCandidates) {
      if (entryMapLower.has(c)) {
        previewEntry = entryMapLower.get(c);
        break;
      }
    }

    configs.push({
      id: `${vehicleId}::cfg::${cfgKey}`,
      configKey: cfgKey,
      name: humanizeBeamngLocKey(cfgInfo.Configuration, humanizeBeamngLocKey(cfgKey, cfgKey)),
      configType: humanizeBeamngLocKey(cfgInfo['Config Type'], ''),
      description: humanizeBeamngLocKey(cfgInfo.Description, ''),
      drivetrain: cfgInfo.Drivetrain || '',
      transmission: cfgInfo.Transmission || '',
      power: cfgInfo.Power || null,
      weight: cfgInfo.Weight || null,
      previewEntry,
      partsMap: pcPartsMap,
      equippedPartKeys
    });
  }

  configs.sort((a, b) => a.name.localeCompare(b.name));

  const previewEntry = isCommon ? null : pickVehiclePreviewEntry(entryMapLower, vehicleId);

  const vehicle = {
    id: vehicleId,
    name: isCommon
      ? 'Common Shared Parts'
      : humanizeBeamngLocKey(infoJson?.Name, humanizeBeamngLocKey(vehicleId, vehicleId)),
    brand: humanizeBeamngLocKey(infoJson?.Brand, isCommon ? 'BeamNG' : ''),
    type: isCommon ? 'Common' : humanizeBeamngLocKey(infoJson?.Type, 'Car'),
    bodyStyle: isCommon ? 'Shared' : humanizeBeamngLocKey(infoJson?.['Body Style'], ''),
    years: infoJson?.Years || null,
    country: humanizeBeamngLocKey(infoJson?.Country, ''),
    isCommon,
    sourcePath: zipPath,
    isZip: true,
    previewEntry,
    jbeamFileCount,
    partCount: jbeamFileCount,
    configCount: configs.length,
    configs
  };

  return { vehicle, parts: [] };
}

/**
 * Lazily index all .jbeam parts for a SINGLE donor vehicle (fast, ~50ms, disk-cached).
 */
async function indexSingleVehiclePartsAsync(sourcePath, vehicleId, cacheDir = null) {
  if (!sourcePath || !vehicleId) return [];

  let zipStat = null;
  try {
    const st = await fsp.stat(sourcePath);
    zipStat = { mtimeMs: st.mtimeMs, size: st.size };
  } catch {
    return [];
  }

  const safeVeh = String(vehicleId).replace(/[^a-zA-Z0-9_.-]/g, '_');
  const cacheFile = cacheDir ? path.join(cacheDir, 'vehicles', `${safeVeh}.json`) : null;
  if (cacheFile && (await isFile(cacheFile))) {
    try {
      const cached = JSON.parse(await fsp.readFile(cacheFile, 'utf8'));
      if (
        cached?.partsCacheVersion === PARTS_CACHE_VERSION &&
        cached?.mtimeMs === zipStat.mtimeMs &&
        cached?.size === zipStat.size &&
        Array.isArray(cached.parts) &&
        cached.parts.length > 0
      ) {
        return cached.parts;
      }
    } catch {
      /* ignore corrupt cache */
    }
  }

  const jbeamEntries = await readZipEntriesByPredicateAsync(
    sourcePath,
    (_entryName, low) => low.endsWith('.jbeam'),
    false
  );

  const parts = [];
  for (const { entryName, content } of jbeamEntries) {
    const parsed = await parseJbeamSjsonAsync(content);
    parts.push(...extractPartsFromJbeamObj(parsed, vehicleId, entryName));
  }

  if (cacheFile && parts.length > 0) {
    try {
      await fsp.mkdir(path.dirname(cacheFile), { recursive: true });
      await fsp.writeFile(
        cacheFile,
        JSON.stringify({
          partsCacheVersion: PARTS_CACHE_VERSION,
          mtimeMs: zipStat.mtimeMs,
          size: zipStat.size,
          parts
        }),
        'utf8'
      );
    } catch {
      /* ignore */
    }
  }

  return parts;
}

/**
 * Scan all BeamNG donor vehicles & parts (with disk cache).
 */
async function scanDonorCatalogAsync(beamngFolder, options = {}) {
  const { cacheDir = null, forceRefresh = false } = options;
  if (!beamngFolder || !(await isDir(beamngFolder))) {
    return {
      vehicles: [],
      parts: [],
      facets: { types: [], bodyStyles: [], categories: [] },
      fromCache: false
    };
  }

  const commonSource = await resolveCommonSourceAsync(beamngFolder);
  const vehiclesDirs = await resolveVehiclesDirsAsync(beamngFolder, commonSource);

  // Collect zip files to index
  const zipTargets = [];
  const seenZips = new Set();

  for (const vDir of vehiclesDirs) {
    const entries = await fsp.readdir(vDir, { withFileTypes: true }).catch(() => []);
    for (const ent of entries) {
      if (ent.isFile() && ent.name.toLowerCase().endsWith('.zip')) {
        const full = path.join(vDir, ent.name);
        const low = full.toLowerCase();
        if (!seenZips.has(low)) {
          seenZips.add(low);
          zipTargets.push({
            zipPath: full,
            vehicleId: path.basename(ent.name, path.extname(ent.name)).toLowerCase()
          });
        }
      }
    }
  }

  if (commonSource?.kind === 'zip' && commonSource.sourcePath) {
    const low = commonSource.sourcePath.toLowerCase();
    if (!seenZips.has(low)) {
      seenZips.add(low);
      zipTargets.push({ zipPath: commonSource.sourcePath, vehicleId: 'common' });
    }
  }

  // Stat zips for cache validation
  const currentStats = {};
  await Promise.all(
    zipTargets.map(async (t) => {
      try {
        const st = await fsp.stat(t.zipPath);
        currentStats[t.zipPath] = { mtimeMs: st.mtimeMs, size: st.size };
      } catch {
        /* ignore */
      }
    })
  );

  const cacheFilePath = cacheDir ? path.join(cacheDir, 'parts-library-index-v1.json') : null;
  if (!forceRefresh && cacheFilePath && (await isFile(cacheFilePath))) {
    try {
      const cached = JSON.parse(await fsp.readFile(cacheFilePath, 'utf8'));
      if (
        cached?.version === INDEX_CACHE_VERSION &&
        cached?.beamngFolder === path.resolve(beamngFolder) &&
        isZipStatsMatch(cached.zipStats, currentStats)
      ) {
        return {
          vehicles: cached.vehicles || [],
          parts: cached.parts || [],
          facets: cached.facets || buildFacets(cached.vehicles || [], cached.parts || []),
          fromCache: true
        };
      }
    } catch {
      /* ignore corrupt cache */
    }
  }

  // Build fresh index
  const vehicles = [];
  const parts = [];

  for (const target of zipTargets) {
    try {
      const res = await indexVehicleZipAsync(target.zipPath, target.vehicleId);
      if (res && (res.vehicle.jbeamFileCount > 0 || res.vehicle.configs.length > 0)) {
        vehicles.push(res.vehicle);
      }
    } catch (err) {
      console.warn(`[PartsLibrary] Failed indexing ${target.zipPath}:`, err.message);
    }
  }

  vehicles.sort((a, b) => {
    if (a.isCommon !== b.isCommon) return a.isCommon ? 1 : -1;
    return a.name.localeCompare(b.name);
  });

  const facets = buildFacets(vehicles, parts);

  if (cacheFilePath) {
    try {
      await fsp.mkdir(path.dirname(cacheFilePath), { recursive: true });
      await fsp.writeFile(
        cacheFilePath,
        JSON.stringify({
          version: INDEX_CACHE_VERSION,
          beamngFolder: path.resolve(beamngFolder),
          zipStats: currentStats,
          vehicles,
          parts,
          facets
        }),
        'utf8'
      );
    } catch (err) {
      console.warn('[PartsLibrary] Failed writing index cache:', err.message);
    }
  }

  return { vehicles, parts, facets, fromCache: false };
}

function isZipStatsMatch(prev, curr) {
  if (!prev || !curr) return false;
  const prevKeys = Object.keys(prev);
  const currKeys = Object.keys(curr);
  if (prevKeys.length !== currKeys.length) return false;
  for (const k of currKeys) {
    if (!prev[k] || prev[k].mtimeMs !== curr[k].mtimeMs || prev[k].size !== curr[k].size) {
      return false;
    }
  }
  return true;
}

function buildFacets(vehicles, parts) {
  const types = new Set();
  const bodyStyles = new Set();
  const categories = new Set();
  for (const v of vehicles) {
    if (v.type) types.add(v.type);
    if (v.bodyStyle) bodyStyles.add(v.bodyStyle);
  }
  for (const p of parts) {
    if (p.category) categories.add(p.category);
  }
  return {
    types: [...types].sort(),
    bodyStyles: [...bodyStyles].sort(),
    categories: [...categories].sort()
  };
}

/**
 * Read a vehicle/config preview image (.png/.jpg) from a donor zip or folder as a data URL.
 */
async function readDonorImageAsync(sourcePath, isZip, entryPath) {
  if (!sourcePath || !entryPath) return null;
  let buf = null;
  if (isZip) {
    const hit = await readSingleZipEntryBufferAsync(sourcePath, [entryPath.toLowerCase()]);
    buf = hit?.buf || null;
  } else {
    const full = path.join(sourcePath, entryPath);
    if (await isFile(full)) {
      buf = await fsp.readFile(full);
    }
  }
  if (!buf || !Buffer.isBuffer(buf) || buf.length === 0) return null;
  // Detect MIME from magic bytes (PNG: 89 50 4E 47, WEBP: RIFF....WEBP, JPEG: FF D8) or extension
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP';
  const ext = path.extname(entryPath).toLowerCase();
  const mime =
    isPng || ext === '.png' ? 'image/png' : isWebp || ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

// Keep common.zip cached separately from the 2-vehicle LRU so shared DAEs aren't re-inflated
let commonDaeCacheRecord = null;
let commonDaeCachePath = null;
const daeZipCacheMap = new Map();
async function getZipDaeAndMaterialsCachedAsync(zipToSearch) {
  const isCommonZip = path.basename(zipToSearch).toLowerCase() === 'common.zip';
  if (isCommonZip && commonDaeCacheRecord && commonDaeCachePath === zipToSearch) {
    return commonDaeCacheRecord;
  }
  if (!isCommonZip && daeZipCacheMap.has(zipToSearch)) {
    return daeZipCacheMap.get(zipToSearch);
  }
  const allEntries = await readZipEntriesByPredicateAsync(
    zipToSearch,
    (_entryName, low) => low.endsWith('.dae') || low.endsWith('materials.json'),
    false
  );
  const entries = [];
  const materials = {};
  for (const item of allEntries) {
    if (item.entryName.toLowerCase().endsWith('.dae')) {
      entries.push(item);
    } else {
      const parsedMat = parseSjsonLoose(item.content);
      if (parsedMat && typeof parsedMat === 'object') {
        for (const [matKey, matVal] of Object.entries(parsedMat)) {
          if (matVal && typeof matVal === 'object') {
            materials[matKey.toLowerCase()] = matVal;
            if (typeof matVal.mapTo === 'string' && matVal.mapTo.trim()) {
              materials[matVal.mapTo.trim().toLowerCase()] = matVal;
            }
          }
        }
      }
    }
  }
  const record = { entries, materials };
  if (isCommonZip) {
    commonDaeCachePath = zipToSearch;
    commonDaeCacheRecord = record;
  } else {
    if (daeZipCacheMap.size >= 2) {
      const oldestKey = daeZipCacheMap.keys().next().value;
      daeZipCacheMap.delete(oldestKey);
    }
    daeZipCacheMap.set(zipToSearch, record);
  }
  return record;
}

function sliceColladaSubmeshes(daeXml, meshNeedles) {
  if (!daeXml || !Array.isArray(meshNeedles) || meshNeedles.length === 0) return null;
  const daeLow = daeXml.toLowerCase();
  if (!meshNeedles.some((n) => n && daeLow.includes(String(n).toLowerCase()))) return null;
  const vsStart = daeXml.indexOf('<library_visual_scenes');
  const vsEnd = daeXml.indexOf('</library_visual_scenes>');
  if (vsStart === -1 || vsEnd === -1) return null;

  const vsSlice = daeXml.slice(vsStart, vsEnd);
  const extractBlocks = (src, tag) => {
    const out = [];
    const re = new RegExp(`<${tag}\\b[^>]*>`, 'g');
    let m;
    while ((m = re.exec(src)) !== null) {
      const start = m.index;
      const open = m[0];
      if (open.endsWith('/>')) {
        out.push({ full: open, attrs: open });
        continue;
      }
      const close = `</${tag}>`;
      let depth = 1;
      let cur = start + open.length;
      while (depth > 0 && cur < src.length) {
        const no = src.indexOf(`<${tag}`, cur);
        const nc = src.indexOf(close, cur);
        if (nc === -1) break;
        if (no !== -1 && no < nc) {
          depth++;
          cur = no + tag.length + 1;
        } else {
          depth--;
          cur = nc + close.length;
        }
      }
      if (depth === 0) out.push({ full: src.slice(start, cur), attrs: open });
    }
    return out;
  };
  const getAttr = (s, k) => {
    const m = s.match(new RegExp(`${k}="([^"]*)"`, 'i'));
    return m ? m[1] : '';
  };

  const wanted = new Set(meshNeedles.map((n) => n.toLowerCase()));
  const nodes = extractBlocks(vsSlice, 'node').filter((n) => {
    // Only match leaf/direct geometry nodes, not huge outer wrapper nodes
    if (!n.full.includes('<instance_geometry')) return false;
    const idLow = getAttr(n.attrs, 'id').toLowerCase();
    const nameLow = getAttr(n.attrs, 'name').toLowerCase();
    return (
      wanted.has(idLow) ||
      wanted.has(nameLow) ||
      [...wanted].some(
        (w) => idLow === w || nameLow === w || idLow.includes(w) || nameLow.includes(w)
      )
    );
  });

  const geoIds = new Set();
  const cleanNodes = [];
  for (const n of nodes) {
    // Strip <bind_material> so ColladaLoader doesn't fail on omitted <library_materials>
    const stripped = n.full.replace(/<bind_material>[\s\S]*?<\/bind_material>/g, '');
    // Avoid duplicating outer wrapper nodes if a child node already matched
    if (stripped.split('<instance_geometry').length - 1 > 4) continue;
    cleanNodes.push(stripped);
    for (const gm of stripped.matchAll(/<instance_geometry[^>]*url="#([^"]+)"/g)) {
      geoIds.add(gm[1]);
    }
  }

  // Fallback: match <geometry> directly by id/name if no <node> matched
  const allGeos = extractBlocks(daeXml, 'geometry');
  const geos = [];
  for (const g of allGeos) {
    const gid = getAttr(g.attrs, 'id');
    const gname = getAttr(g.attrs, 'name');
    const gidLow = gid.toLowerCase();
    const gnameLow = gname.toLowerCase();
    const directMatch =
      wanted.has(gidLow) ||
      wanted.has(gnameLow) ||
      [...wanted].some((w) => gidLow.includes(w) || gnameLow.includes(w));

    if (geoIds.has(gid) || (cleanNodes.length === 0 && directMatch)) {
      geos.push(g.full);
      if (cleanNodes.length === 0) {
        cleanNodes.push(
          `<node id="${gname || gid}" name="${gname || gid}"><instance_geometry url="#${gid}"/></node>`
        );
      }
    }
  }
  if (geos.length === 0) return null;

  const upMatch = daeXml.match(/<up_axis>([^<]+)<\/up_axis>/i);
  const upAxis = upMatch ? upMatch[1] : 'Z_UP';

  return `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset><unit name="meter" meter="1"/><up_axis>${upAxis}</up_axis></asset>
  <library_geometries>${geos.join('\n')}</library_geometries>
  <library_visual_scenes><visual_scene id="Scene" name="Scene">${cleanNodes.join(
    '\n'
  )}</visual_scene></library_visual_scenes>
  <scene><instance_visual_scene url="#Scene"/></scene>
</COLLADA>`;
}

/**
 * Collect child part keys from a part's `slots` / `slots2` table,
 * preferring the selected .pc config's `partsMap[slotType]` when available.
 */
function extractChildSlotEntries(partData, configPartsMap = null) {
  const entries = [];
  const seen = new Set();
  for (const key of ['slots', 'slots2']) {
    const tbl = partData?.[key];
    if (!Array.isArray(tbl) || tbl.length <= 1) continue;
    for (let i = 1; i < tbl.length; i++) {
      const row = tbl[i];
      if (!Array.isArray(row)) continue;
      // slots: [type, default, description] | slots2: [name, allowTypes, denyTypes, default, description]
      const slotName = typeof row[0] === 'string' ? row[0].trim() : '';
      const def = key === 'slots2' ? row[3] : row[1];
      const desc = key === 'slots2' ? row[4] : row[2];
      const fromConfig =
        slotName && configPartsMap && typeof configPartsMap[slotName] === 'string'
          ? configPartsMap[slotName].trim()
          : '';
      const chosen = fromConfig || (typeof def === 'string' ? def.trim() : '');
      if (chosen && chosen !== 'none' && !seen.has(chosen)) {
        seen.add(chosen);
        entries.push({
          slotName,
          slotType:
            key === 'slots2' ? (Array.isArray(row[1]) ? row[1][0] : row[1]) || slotName : slotName,
          chosenPart: chosen,
          description: typeof desc === 'string' ? desc : slotName
        });
      }
    }
  }
  return entries;
}

function extractChildSlotParts(partData, configPartsMap = null) {
  return extractChildSlotEntries(partData, configPartsMap).map((e) => e.chosenPart);
}

/**
 * Load full part payload (parsed JBeam part, .pc-aware child slot flexbodies, sliced .dae XMLs, .dds textures)
 * for live 3D inspection and import/tailoring without shipping 100MB DAEs over IPC.
 */
async function loadDonorPartPayloadAsync({
  sourcePath,
  extraSourcePaths = [],
  isZip,
  jbeamEntry,
  partKey,
  flexbodyMeshes = [],
  configPartsMap = null,
  beamngFolder = null
}) {
  if (!sourcePath || !jbeamEntry || !partKey) return null;

  let jbeamText = null;
  if (isZip) {
    const hit = await readSingleZipEntryBufferAsync(sourcePath, [jbeamEntry.toLowerCase()]);
    jbeamText = hit?.buf ? decodeUtf8Clean(hit.buf) : null;
  } else {
    const full = path.join(sourcePath, jbeamEntry);
    if (await isFile(full)) jbeamText = decodeUtf8Clean(await fsp.readFile(full));
  }

  if (!jbeamText) return null;
  const parsedFile = await parseJbeamSjsonAsync(jbeamText);
  const partData = parsedFile?.[partKey] || null;
  if (!partData) return null;

  // Gather flexbodies & full subtree parts from this part + up to 6 levels of child slots (.pc config overrides default)
  const resolvedMeshSet = new Set(
    (flexbodyMeshes || []).map((m) => String(m).trim()).filter(Boolean)
  );
  const subtreeParts = { [partKey]: partData };
  const buildSubtreeNode = (pk, slotName = '', slotDesc = '', pObj = null) => {
    const info = pObj?.information;
    const rawName = info?.name?.txt || info?.name || pk;
    const nodesCount = Array.isArray(pObj?.nodes) ? Math.max(0, pObj.nodes.length - 1) : 0;
    const beamsCount = Array.isArray(pObj?.beams) ? Math.max(0, pObj.beams.length - 1) : 0;
    return {
      partKey: pk,
      slotName,
      slotType: typeof pObj?.slotType === 'string' ? pObj.slotType : slotName,
      name: typeof rawName === 'string' ? rawName : pk,
      description: slotDesc || slotName,
      stats: { nodes: nodesCount, beams: beamsCount },
      children: []
    };
  };
  const subtreeTree = buildSubtreeNode(partKey, '', '', partData);

  // Build quick lookup of parts in current file + all other .jbeam files in vehicle & common zips
  const level1Entries = extractChildSlotEntries(partData, configPartsMap);
  if (level1Entries.length > 0) {
    const partLookup = new Map();
    for (const [k, v] of Object.entries(parsedFile)) {
      if (v && typeof v === 'object') partLookup.set(k, v);
    }

    const jbeamSourcesToScan = [];
    if (sourcePath)
      jbeamSourcesToScan.push({ src: sourcePath, skipEntry: jbeamEntry.toLowerCase() });
    for (const extra of extraSourcePaths || []) {
      if (extra && extra.toLowerCase() !== sourcePath.toLowerCase()) {
        jbeamSourcesToScan.push({ src: extra, skipEntry: null });
      }
    }
    if (beamngFolder) {
      const commonSource = await resolveCommonSourceAsync(beamngFolder);
      if (
        commonSource?.kind === 'zip' &&
        !jbeamSourcesToScan.some(
          (s) => s.src.toLowerCase() === commonSource.sourcePath.toLowerCase()
        )
      ) {
        jbeamSourcesToScan.push({ src: commonSource.sourcePath, skipEntry: null });
      }
    }

    for (const { src, skipEntry } of jbeamSourcesToScan) {
      if (src.toLowerCase().endsWith('.zip')) {
        const otherJbeams = await readZipEntriesByPredicateAsync(
          src,
          (_entryName, low) => low.endsWith('.jbeam') && (!skipEntry || low !== skipEntry),
          false
        );
        for (const { content } of otherJbeams) {
          const parsedOther = await parseJbeamSjsonAsync(content);
          if (!parsedOther || typeof parsedOther !== 'object') continue;
          for (const [k, v] of Object.entries(parsedOther)) {
            if (v && typeof v === 'object' && !partLookup.has(k)) {
              partLookup.set(k, v);
            }
          }
        }
      }
    }

    const visited = new Set([partKey]);
    const walkSubtree = (parentObj, parentTreeNode, depth) => {
      if (depth >= 12) return;
      const entries = extractChildSlotEntries(parentObj, configPartsMap);
      for (const entry of entries) {
        const ck = entry.chosenPart;
        if (visited.has(ck)) continue;
        visited.add(ck);
        const childObj = partLookup.get(ck);
        if (!childObj) continue;
        subtreeParts[ck] = childObj;
        if (Array.isArray(childObj.flexbodies)) {
          for (const row of childObj.flexbodies.slice(1)) {
            if (Array.isArray(row) && typeof row[0] === 'string' && row[0].trim()) {
              resolvedMeshSet.add(row[0].trim());
            }
          }
        }
        const childNode = buildSubtreeNode(ck, entry.slotName, entry.description, childObj);
        parentTreeNode.children.push(childNode);
        walkSubtree(childObj, childNode, depth + 1);
      }
    };
    walkSubtree(partData, subtreeTree, 0);
  }

  const resolvedFlexbodyMeshes = [...resolvedMeshSet];
  const meshNeedles = resolvedFlexbodyMeshes.map((m) => m.toLowerCase()).filter(Boolean);
  const remainingNeedles = new Set(meshNeedles);
  const daeFiles = [];
  const mergedMaterials = {};

  const searchZipForMeshes = async (zipToSearch, fromCommon = false) => {
    if (remainingNeedles.size === 0) return;
    const { entries, materials } = await getZipDaeAndMaterialsCachedAsync(zipToSearch);
    Object.assign(mergedMaterials, materials);

    const needlesArr = [...remainingNeedles];
    for (const { entryName, content } of entries) {
      const sliced = sliceColladaSubmeshes(content, needlesArr);
      if (sliced) {
        daeFiles.push({ entryPath: entryName, content: sliced, fromCommon });
        const slicedLow = sliced.toLowerCase();
        for (const n of needlesArr) {
          if (slicedLow.includes(n)) remainingNeedles.delete(n);
        }
      }
    }
  };

  if (isZip && remainingNeedles.size > 0) {
    await searchZipForMeshes(sourcePath, false);
  }

  // Fallback 1: common.zip (for shared brakes, hubs, wheels, tires, seats, etc.)
  if (remainingNeedles.size > 0 && beamngFolder) {
    const commonSource = await resolveCommonSourceAsync(beamngFolder);
    if (commonSource?.kind === 'zip' && commonSource.sourcePath !== sourcePath) {
      await searchZipForMeshes(commonSource.sourcePath, true);
    }
  }

  // Fallback 2: Cross-vehicle zip matching mesh token (e.g. autobuggy_sbr_transaxle -> sbr.zip)
  if (remainingNeedles.size > 0 && beamngFolder) {
    const commonSource = await resolveCommonSourceAsync(beamngFolder);
    const vehiclesDirs = await resolveVehiclesDirsAsync(beamngFolder, commonSource);
    const tokens = new Set();
    for (const needle of remainingNeedles) {
      for (const tok of needle.split(/[^a-z0-9]+/)) {
        if (tok.length >= 3) tokens.add(tok);
      }
    }
    for (const vDir of vehiclesDirs) {
      if (remainingNeedles.size === 0) break;
      for (const tok of tokens) {
        const candidateZip = path.join(vDir, `${tok}.zip`);
        if (
          candidateZip.toLowerCase() !== sourcePath.toLowerCase() &&
          (await isFile(candidateZip))
        ) {
          await searchZipForMeshes(candidateZip, false);
          if (remainingNeedles.size === 0) break;
        }
      }
    }
  }

  // Collect referenced material names from sliced DAE files and load their .dds/.png textures on demand
  const usedMatNames = new Set();
  for (const dae of daeFiles) {
    for (const m of dae.content.matchAll(/\bmaterial="([^"]+)"/g)) {
      const clean = m[1]
        .trim()
        .toLowerCase()
        .replace(/-material$/i, '')
        .replace(/_material$/i, '');
      if (clean) usedMatNames.add(clean);
    }
  }

  const allMaterials = mergedMaterials;
  const matchedMaterials = {};
  const neededTexturePaths = new Set();

  for (const matName of usedMatNames) {
    const def = allMaterials[matName];
    if (!def) continue;
    matchedMaterials[matName] = def;
    const stage = Array.isArray(def.Stages) ? def.Stages[0] : null;
    if (stage && typeof stage === 'object') {
      for (const mapKey of [
        'baseColorMap',
        'diffuseMap',
        'colorMap',
        'normalMap',
        'roughnessMap',
        'metallicMap',
        'opacityMap'
      ]) {
        const val = stage[mapKey];
        if (typeof val === 'string' && val.trim()) {
          neededTexturePaths.add(val.trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase());
        }
      }
    }
  }

  const textures = {};
  if (neededTexturePaths.size > 0 && isZip) {
    const zipsToSearch = [sourcePath];
    if (beamngFolder) {
      const commonSource = await resolveCommonSourceAsync(beamngFolder);
      if (commonSource?.kind === 'zip' && commonSource.sourcePath !== sourcePath) {
        zipsToSearch.push(commonSource.sourcePath);
      }
    }

    for (const zp of zipsToSearch) {
      const idx = await getZipIndexAsync(zp);
      if (!idx?.entries) continue;

      for (const texPath of [...neededTexturePaths]) {
        if (textures[texPath]) continue;
        const baseName = path.posix.basename(texPath);
        const candidates = [
          texPath,
          texPath.replace(/\.[^.]+$/, '.dds'),
          texPath.replace(/\.[^.]+$/, '.png'),
          `vehicles/${pathKeyFromZip(zp)}/${baseName}`,
          `vehicles/common/${baseName}`
        ];
        // Also match any entry ending with /<baseName>
        for (const normEntry of idx.entries.keys()) {
          if (normEntry.endsWith(`/${baseName}`) || normEntry === baseName) {
            candidates.push(normEntry);
          }
        }
        const hit = await readSingleZipEntryBufferAsync(zp, candidates);
        if (hit?.buf && Buffer.isBuffer(hit.buf)) {
          textures[texPath] = {
            entryPath: hit.entryName,
            fileName: path.posix.basename(hit.entryName),
            ext: path.extname(hit.entryName).toLowerCase(),
            base64: hit.buf.toString('base64')
          };
        }
      }
    }
  }

  return {
    partKey,
    partData,
    subtreeParts,
    subtreeTree,
    jbeamEntry,
    resolvedFlexbodyMeshes,
    daeFiles,
    materials: allMaterials,
    matchedMaterials,
    textures
  };
}

function pathKeyFromZip(zipPath) {
  return path.basename(zipPath, path.extname(zipPath)).toLowerCase();
}

/**
 * Index parts across all donor vehicles (using per-vehicle disk cache so it's fast).
 */
async function indexAllDonorPartsAsync(vehicles, cacheDir = null) {
  if (!Array.isArray(vehicles) || vehicles.length === 0) return [];
  const allParts = [];
  for (const v of vehicles) {
    if (!v?.sourcePath || !v?.id) continue;
    try {
      const vehParts = await indexSingleVehiclePartsAsync(v.sourcePath, v.id, cacheDir);
      for (const p of vehParts) {
        const slotLow = String(p.slotType || '').toLowerCase();
        const isMetaSlot =
          slotLow === 'paint_design' ||
          slotLow.startsWith('skin_') ||
          slotLow.includes('licenseplate_design') ||
          slotLow.startsWith('soundscape') ||
          (slotLow === 'main' && (p.stats?.nodes || 0) === 0 && !p.hasFlexbody);
        allParts.push({ ...p, isMetaSlot });
      }
    } catch {
      /* ignore unreadable vehicle */
    }
  }
  return allParts;
}

module.exports = {
  parseSjsonLoose,
  parseJbeamSjsonAsync,
  categorizePart,
  extractPartTags,
  extractPartsFromJbeamObj,
  scanDonorCatalogAsync,
  indexSingleVehiclePartsAsync,
  indexAllDonorPartsAsync,
  readDonorImageAsync,
  loadDonorPartPayloadAsync
};
