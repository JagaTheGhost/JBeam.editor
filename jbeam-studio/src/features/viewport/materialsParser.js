/**
 * BeamNG *.materials.json parser and PBR specification extractor for the Shaded 3D view.
 * Handles BeamNG 1.5 PBR materials (baseColorMap, metallic/roughness/AO/opacity maps, clearcoat,
 * paint layers) as well as legacy stage materials (colorMap/diffuseMap, instanceDiffuse).
 * Parses BeamNG materials.json / main.materials.json into PBR material descriptors.
 */
import { decodeWithMeta } from '../jbeam/sjsonParser.js';
import { stripMetaDeep } from '../../domain/jbeam/elementUtils.js';

/**
 * Parses a BeamNG *.materials.json string (tolerant of comments and trailing commas).
 * @param {string} text
 * @param {string} file
 * @returns {Array<object>}
 */
export function parseMaterialsJson(text, file = 'materials.json') {
  if (!text || typeof text !== 'string') return [];
  const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let obj = null;
  try {
    const bundle = decodeWithMeta(cleanText, file, false);
    if (
      bundle?.data &&
      typeof bundle.data === 'object' &&
      (!bundle.errors || bundle.errors.length === 0)
    ) {
      obj = stripMetaDeep(bundle.data);
    } else {
      try {
        obj = JSON.parse(cleanText);
      } catch {
        if (bundle?.data && typeof bundle.data === 'object') {
          obj = stripMetaDeep(bundle.data);
        }
      }
    }
  } catch {
    try {
      obj = JSON.parse(cleanText);
    } catch {
      return [];
    }
  }
  if (!obj || typeof obj !== 'object') return [];

  const out = [];
  for (const [key, m] of Object.entries(obj)) {
    if (!m || typeof m !== 'object' || (m.class && String(m.class).toLowerCase() !== 'material')) {
      continue;
    }
    const name = typeof m.name === 'string' ? m.name : key;
    const rawStages = Array.isArray(m.Stages) ? m.Stages : [];
    out.push({
      name,
      mapTo: typeof m.mapTo === 'string' && m.mapTo ? m.mapTo : name,
      file,
      version: typeof m.version === 'number' ? m.version : 0,
      stages: rawStages.map((x) => (x && typeof x === 'object' ? x : {})),
      raw: m
    });
  }
  return out;
}

/**
 * Indexes materials by mapTo and name (later definitions win like BeamNG load order).
 * @param {Array<object>} defs
 * @returns {Map<string, object>}
 */
export function indexMaterials(defs) {
  const map = new Map();
  for (const d of defs || []) {
    if (!d?.mapTo) continue;
    map.set(d.mapTo.toLowerCase(), d);
    if (d.name && !map.has(d.name.toLowerCase())) {
      map.set(d.name.toLowerCase(), d);
    }
  }
  return map;
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const cleanPath = (v) =>
  typeof v === 'string' && v.trim() ? v.trim().replace(/\\/g, '/').replace(/^\/+/, '') : undefined;

function uvSets(s) {
  const one = (...keys) => keys.some((k) => typeof s[k] === 'number' && s[k] >= 1);
  return {
    map: one('baseColorMapUseUV', 'diffuseMapUseUV', 'colorMapUseUV'),
    normalMap: one('normalMapUseUV'),
    roughnessMap: one('roughnessMapUseUV'),
    metalnessMap: one('metallicMapUseUV'),
    aoMap: one('ambientOcclusionMapUseUV'),
    alphaMap: one('opacityMapUseUV')
  };
}

/**
 * Converts a parsed MatDef into a normalized Three.js-ready PBR spec.
 * @param {object} d
 */
export function pbrOf(d) {
  const st = d.stages || [];
  const s0 = st[0] ?? {};
  const raw = d.raw || {};
  const spec = {
    name: d.name,
    baseColor: [1, 1, 1, 1],
    metallic: 0,
    roughness: 0.6,
    paint: false,
    clearcoat: 0,
    clearcoatRoughness: 0.08,
    vertexColors: s0.vertColor === true,
    uv1: uvSets(s0),
    transparent: raw.translucent === true,
    alphaTest: raw.alphaTest === true ? Math.max(0.05, num(raw.alphaRef, 127) / 255) : 0,
    doubleSided: raw.doubleSided === true
  };

  const isPbr =
    d.version >= 1.5 ||
    st.some((x) => 'baseColorMap' in x || 'baseColorFactor' in x || 'metallicFactor' in x);

  if (isPbr) {
    const bc = Array.isArray(s0.baseColorFactor) ? s0.baseColorFactor : null;
    if (bc) spec.baseColor = [num(bc[0], 1), num(bc[1], 1), num(bc[2], 1), num(bc[3], 1)];
    spec.baseColorMap = cleanPath(s0.baseColorMap);
    spec.metallic = num(s0.metallicFactor, s0.metallicMap ? 1 : 0);
    spec.roughness = num(s0.roughnessFactor, s0.roughnessMap ? 1 : 0.6);
    spec.metallicMap = cleanPath(s0.metallicMap);
    spec.roughnessMap = cleanPath(s0.roughnessMap);
    spec.normalMap = cleanPath(s0.normalMap);
    spec.aoMap = cleanPath(s0.ambientOcclusionMap);
    spec.opacityMap = cleanPath(s0.opacityMap);
    if (typeof s0.opacityFactor === 'number' && s0.opacityFactor < 1) {
      spec.baseColor[3] = s0.opacityFactor;
      spec.transparent = true;
    }

    spec.paint = st.some(
      (x) =>
        x.instanceDiffuse === true || x.instanceBaseColor === true || Boolean(x.colorPaletteMap)
    );
    spec.clearcoat = Math.max(0, ...st.map((x) => num(x.clearCoatFactor, 0)));
    const ccr = st
      .map((x) => x.clearCoatRoughnessFactor)
      .find((x) => typeof x === 'number' && x < 1);
    if (typeof ccr === 'number') spec.clearcoatRoughness = Math.max(0.02, ccr);

    const pi = st.findIndex(
      (x) =>
        x.instanceDiffuse === true || x.instanceBaseColor === true || Boolean(x.colorPaletteMap)
    );
    const paletteStage = st.find((x) => Boolean(x.colorPaletteMap));
    if (paletteStage) {
      spec.colorPaletteMap = cleanPath(paletteStage.colorPaletteMap);
      spec.colorPaletteUv = num(paletteStage.colorPaletteMapUseUV, 0) >= 1 ? 1 : 0;
    }
    const layers = num(raw.activeLayers, st.filter((x) => Object.keys(x).length > 0).length);
    const paintTex =
      pi > 0 &&
      pi < layers &&
      Boolean(cleanPath(st[pi].opacityMap)) &&
      Boolean(cleanPath(st[pi].baseColorMap));

    if (pi > 0 && pi < layers && cleanPath(st[pi].opacityMap) && !paintTex) {
      spec.paintMask = cleanPath(st[pi].opacityMap);
    }
    if (paintTex) spec.paint = false;

    const isPaint = (x) =>
      x.instanceDiffuse === true || x.instanceBaseColor === true || Boolean(x.colorPaletteMap);
    const li = paintTex
      ? pi
      : st.findIndex(
          (x, i) =>
            i > 0 &&
            i < layers &&
            !isPaint(x) &&
            Boolean(cleanPath(x.opacityMap)) &&
            (Boolean(cleanPath(x.baseColorMap)) || Array.isArray(x.baseColorFactor))
        );

    if (li > 0) {
      const L = st[li];
      const lbc = Array.isArray(L.baseColorFactor) ? L.baseColorFactor : null;
      const uv = (k) => (num(L[k], 0) >= 1 ? 1 : 0);
      spec.layer = {
        colorMap: cleanPath(L.baseColorMap),
        colorUv: uv(L.baseColorMapUseUV !== undefined ? 'baseColorMapUseUV' : 'diffuseMapUseUV'),
        color: lbc ? [num(lbc[0], 1), num(lbc[1], 1), num(lbc[2], 1)] : [1, 1, 1],
        mask: cleanPath(L.opacityMap),
        maskUv: uv('opacityMapUseUV'),
        metallic: num(L.metallicFactor, L.metallicMap ? 1 : spec.metallic),
        metallicMap: cleanPath(L.metallicMap),
        metallicUv: uv('metallicMapUseUV'),
        roughness: num(L.roughnessFactor, spec.roughness),
        clearcoatOnLayer: !(num(s0.clearCoatFactor, 0) > 0) && num(L.clearCoatFactor, 0) > 0,
        vertexColors: L.vertColor === true,
        paintTint: isPaint(L)
      };
    }
  } else {
    const paintStage = st.find((x) => x.instanceDiffuse === true);
    const colorStage = paintStage ?? st.find((x) => x.colorMap || x.diffuseMap || x.baseTexture);
    const c = colorStage ?? s0;
    spec.baseColorMap = cleanPath(c.colorMap ?? c.diffuseMap ?? c.baseTexture);
    const dc = Array.isArray(c.diffuseColor) ? c.diffuseColor : null;
    if (dc) spec.baseColor = [num(dc[0], 1), num(dc[1], 1), num(dc[2], 1), num(dc[3], 1)];
    spec.normalMap = cleanPath(st.find((x) => x.normalMap)?.normalMap);
    spec.roughness = num(c.roughnessFactor ?? s0.roughnessFactor, 0.55);
    spec.paint = Boolean(paintStage);
    if (spec.paint) {
      spec.metallic = 0.4;
      spec.clearcoat = 1;
    }
  }

  const blends =
    raw.translucent === true &&
    String(raw.translucentBlendOp ?? 'LerpAlpha').toLowerCase() !== 'none';
  if (!blends && !spec.alphaTest) {
    spec.baseColor[3] = 1;
    spec.opacityMap = undefined;
    spec.transparent = false;
  } else if (!blends) {
    spec.transparent = false;
    if (!spec.opacityMap)
      spec.alphaTest = Math.min(spec.alphaTest, Math.max(0, spec.baseColor[3] - 0.001));
  } else {
    spec.transparent = Boolean(spec.opacityMap) || spec.baseColor[3] < 1;
  }

  return spec;
}

/**
 * Candidate texture paths in BeamNG's lookup order (.png -> cooked .dds).
 * @param {string} p
 * @returns {string[]}
 */
export function textureCandidates(p) {
  if (!p) return [];
  const clean = p.replace(/\\/g, '/').replace(/^\/+/, '');
  const out = [clean];
  if (/\.(png|jpe?g|tga)$/i.test(clean)) {
    out.push(clean.replace(/\.(png|jpe?g|tga)$/i, '.dds'));
  }
  if (!/\.\w+$/.test(clean)) {
    out.push(`${clean}.dds`, `${clean}.png`);
  }
  return out;
}
