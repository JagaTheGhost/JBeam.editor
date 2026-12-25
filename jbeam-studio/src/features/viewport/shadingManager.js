/**
 * Shaded PBR Material & Environment Manager for JBeam Studio
 * Resolves BeamNG *.materials.json definitions, DDS/PNG textures, .pc paints,
 * glowMap off-states, and studio IBL lighting for Collada meshes.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { parseMaterialsJson, indexMaterials, pbrOf, textureCandidates } from './materialsParser.js';
import { parseDds } from './ddsParser.js';

export class ShadingManager {
  constructor() {
    this.index = new Map();
    this.indexKey = '';
    this.loading = null;
    this.mats = new Map();
    this.tex = new Map();
    this.envTex = null;
    this.renderer = null;
    this.onChange = null;
    this.glow = new Map();
    this.skins = [];
    this.paints = [];
    this.workspacePath = null;
    this.beamngFolder = null;
    this.missing = new Set();
    this._invisMat = null;
    this._fallbackMat = null;
  }

  setRenderer(renderer) {
    this.renderer = renderer;
  }

  setContext({ workspacePath, beamngFolder, paints, glowMap, skins } = {}) {
    let changed = false;
    if (workspacePath !== undefined && workspacePath !== this.workspacePath) {
      this.workspacePath = workspacePath;
      changed = true;
    }
    if (beamngFolder !== undefined && beamngFolder !== this.beamngFolder) {
      this.beamngFolder = beamngFolder;
      changed = true;
    }
    const nextPaints = Array.isArray(paints) ? paints : [];
    if (JSON.stringify(nextPaints) !== JSON.stringify(this.paints)) {
      this.paints = nextPaints;
      this.clearMaterials();
    }
    const nextGlow = glowMap instanceof Map ? glowMap : new Map(Object.entries(glowMap || {}));
    if (JSON.stringify([...nextGlow]) !== JSON.stringify([...this.glow])) {
      this.glow = nextGlow;
      this.clearMaterials();
    }
    const nextSkins = Array.isArray(skins) ? skins : [];
    if (JSON.stringify(nextSkins) !== JSON.stringify(this.skins)) {
      this.skins = nextSkins;
      this.clearMaterials();
    }
    if (changed) {
      this.indexKey = '';
      this.loading = null;
    }
  }

  async loadMaterials(workspacePath = this.workspacePath, beamngFolder = this.beamngFolder) {
    const key = `${workspacePath || ''}|${beamngFolder || ''}`;
    if (key === this.indexKey && this.loading) return this.loading;
    this.indexKey = key;
    this.clearMaterials();

    this.loading = (async () => {
      const api = typeof window !== 'undefined' ? window.jbeamAPI : null;
      if (!api?.readWorkspaceMaterials) {
        this.index = new Map();
        return;
      }
      try {
        const files = await api.readWorkspaceMaterials(workspacePath, beamngFolder);
        const defs = [];
        for (const f of files || []) {
          if (f?.content) {
            defs.push(...parseMaterialsJson(f.content, f.path || 'materials.json'));
          }
        }
        this.index = indexMaterials(defs);
      } catch (err) {
        console.warn('[ShadingManager] Failed to load materials:', err);
        this.index = new Map();
      }
    })();

    return this.loading;
  }

  ensureEnvironment() {
    if (this.envTex || !this.renderer) return this.envTex;
    let envScene = null;
    try {
      const pm = new THREE.PMREMGenerator(this.renderer);
      // In Three.js r160, RoomEnvironment defaults its ceiling PointLight to intensity=5 unless _useLegacyLights=false (900),
      // which would otherwise make PBR studio reflections nearly pitch black.
      envScene = new RoomEnvironment({ _useLegacyLights: false });
      this.envTex = pm.fromScene(envScene, 0.04).texture;
      pm.dispose();
    } catch {
      this.envTex = null;
    } finally {
      envScene?.dispose?.();
    }
    return this.envTex;
  }

  getPaint(slotIndex = 0) {
    const p = this.paints?.[slotIndex] ?? this.paints?.[0];
    const c = p?.baseColor;
    if (Array.isArray(c) && c.length >= 3) {
      return {
        color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace),
        metallic: typeof p.metallic === 'number' ? p.metallic : undefined,
        roughness: typeof p.roughness === 'number' ? p.roughness : undefined,
        clearcoat: typeof p.clearcoat === 'number' ? p.clearcoat : undefined,
        clearcoatRoughness:
          typeof p.clearcoatRoughness === 'number' ? p.clearcoatRoughness : undefined
      };
    }
    return {
      color: new THREE.Color().setRGB(0.36, 0.4, 0.46, THREE.SRGBColorSpace),
      metallic: undefined,
      roughness: undefined
    };
  }

  resolveMaterialName(rawName, override = null) {
    const findKey = (n) => {
      if (!n) return '';
      const low = n.toLowerCase();
      if (this.index.has(low) || low === 'invis') return n;
      const stripped = n.replace(/-material$/i, '');
      if (stripped !== n && this.index.has(stripped.toLowerCase())) return stripped;
      return '';
    };
    let n = String(rawName || '').trim();
    if (!n) return '';
    const o = override?.get?.(n.toLowerCase());
    if (o && findKey(o)) n = findKey(o);
    const g = this.glow.get(n.toLowerCase());
    if (g && findKey(g)) n = findKey(g);
    const resolvedBase = findKey(n) || n.replace(/-material$/i, '');
    for (const s of this.skins || []) {
      const sk = `${resolvedBase}.${s.slot}.${s.name}`;
      if (this.index.has(sk.toLowerCase())) return sk;
    }
    return resolvedBase;
  }

  getMaterial(rawName, override = null) {
    const name = this.resolveMaterialName(rawName, override);
    const key = name.toLowerCase();
    if (!key) return this.fallback();
    if (key === 'invis') return this.invisible();

    let mat = this.mats.get(key);
    if (mat) return mat;

    const def = this.index.get(key);
    if (!def) {
      this.missing.add(name);
      mat = this.fallback();
    } else {
      mat = this.buildMaterial(pbrOf(def));
    }
    this.mats.set(key, mat);
    return mat;
  }

  static _pixels = new Map();
  static pixel(v) {
    let t = ShadingManager._pixels.get(v);
    if (!t) {
      t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1);
      t._isSharedShadingTex = true;
      t.needsUpdate = true;
      ShadingManager._pixels.set(v, t);
    }
    return t;
  }

  invisible() {
    if (!this._invisMat) {
      this._invisMat = new THREE.MeshBasicMaterial({ visible: false });
      this._invisMat.name = 'invis';
      this._invisMat._isSharedShadingMat = true;
    }
    return this._invisMat;
  }

  fallback() {
    if (!this._fallbackMat) {
      this._fallbackMat = new THREE.MeshStandardMaterial({
        color: 0xb9bec6,
        roughness: 0.55,
        metalness: 0.1,
        side: THREE.DoubleSide
      });
      this._fallbackMat._isSharedShadingMat = true;
    }
    return this._fallbackMat;
  }

  buildMaterial(sp) {
    const m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(sp.baseColor[0], sp.baseColor[1], sp.baseColor[2]),
      metalness: sp.metallic,
      roughness: sp.roughness,
      transparent: sp.transparent,
      opacity: sp.baseColor[3],
      alphaTest: sp.alphaTest,
      side: THREE.DoubleSide,
      depthWrite: !sp.transparent,
      clearcoat: sp.clearcoat,
      clearcoatRoughness: sp.clearcoatRoughness,
      vertexColors: sp.vertexColors
    });
    m.name = sp.name;
    m._isSharedShadingMat = true;

    const hasPalette = Boolean(sp.colorPaletteMap);
    const pt = sp.paint ? this.getPaint(0) : null;
    const pt1 = sp.paint ? this.getPaint(1) : null;
    const pt2 = sp.paint ? this.getPaint(2) : null;
    const layered = Boolean(pt && sp.paintMask);
    const paintU = {
      paintColor: { value: pt ? pt.color.clone() : new THREE.Color(1, 1, 1) },
      paintMetal: { value: pt?.metallic ?? 0.55 },
      paintRough: { value: pt?.roughness ?? 0.32 }
    };
    const paletteU = hasPalette
      ? {
          paletteMap: { value: ShadingManager.pixel(0) },
          p0Color: { value: pt ? pt.color.clone() : new THREE.Color(1, 1, 1) },
          p1Color: { value: pt1 ? pt1.color.clone() : new THREE.Color(1, 1, 1) },
          p2Color: { value: pt2 ? pt2.color.clone() : new THREE.Color(1, 1, 1) },
          p0Metal: { value: pt?.metallic ?? sp.metallic },
          p1Metal: { value: pt1?.metallic ?? sp.metallic },
          p2Metal: { value: pt2?.metallic ?? sp.metallic },
          p0Rough: { value: pt?.roughness ?? sp.roughness },
          p1Rough: { value: pt1?.roughness ?? sp.roughness },
          p2Rough: { value: pt2?.roughness ?? sp.roughness }
        }
      : null;
    if (layered && m.clearcoat === 0) m.clearcoat = 1e-4;
    if (pt && !layered && !hasPalette) {
      m.color.multiply(pt.color);
      if (pt.metallic !== undefined && !sp.metallicMap) m.metalness = pt.metallic;
      if (pt.roughness !== undefined && !sp.roughnessMap) m.roughness = pt.roughness;
    }

    // Multi-stage PBR layer (e.g. painted Stage 1 over bare/primer Stage 0, or livery/decal layer)
    const L = sp.layer;
    const layerU = L
      ? {
          layerColor: { value: ShadingManager.pixel(255) },
          layerMask: { value: ShadingManager.pixel(0) },
          layerMetal: { value: ShadingManager.pixel(255) },
          layerTint: {
            value: L.paintTint
              ? this.getPaint().color.clone()
              : new THREE.Color(L.color[0], L.color[1], L.color[2])
          },
          layerMetalF: { value: L.metallic },
          layerRoughF: { value: L.roughness }
        }
      : null;

    const uvv = (k) => (k ? 'vLayerUv1' : 'vLayerUv0');
    const layerFrag = L
      ? `
  float layerA = texture2D( layerMask, ${uvv(L.maskUv)} ).r${L.maskUv || L.colorUv ? ' * vLayerHas1' : ''};
  vec4 layerC = texture2D( layerColor, ${uvv(L.colorUv)} );
  diffuseColor.rgb = mix( diffuseColor.rgb, layerC.rgb * layerTint${L.vertexColors ? ' * vLayerCol' : ''}, layerA );
  metalnessFactor = mix( metalnessFactor, layerMetalF * texture2D( layerMetal, ${uvv(L.metallicUv)} ).r, layerA );
  roughnessFactor = mix( roughnessFactor, layerRoughF, layerA );`
      : '';

    const rebuildZ = (chunk, v) =>
      chunk.replace(
        new RegExp(`(vec3 ${v} = [^;]*;)`),
        `$1 ${v}.z = sqrt( max( 0.0, 1.0 - dot( ${v}.xy, ${v}.xy ) ) );`
      );

    const needsLayerUv = Boolean(layerU || paletteU);
    const palFrag = paletteU
      ? `
  vec4 pal = texture2D( paletteMap, ${uvv(sp.colorPaletteUv)} );
  float palSum = clamp( pal.r + pal.g + pal.b, 0.0, 1.0 );
  vec3 palCol = pal.r * p0Color + pal.g * p1Color + pal.b * p2Color;
  float palMet = (pal.r * p0Metal + pal.g * p1Metal + pal.b * p2Metal) / max(palSum, 0.0001);
  float palRgh = (pal.r * p0Rough + pal.g * p1Rough + pal.b * p2Rough) / max(palSum, 0.0001);
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * palCol, palSum );
  metalnessFactor = mix( metalnessFactor, palMet, palSum );
  roughnessFactor = mix( roughnessFactor, palRgh, palSum );`
      : '';

    m.onBeforeCompile = (sh) => {
      const C = THREE.ShaderChunk;
      Object.assign(sh.uniforms, paintU);
      if (paletteU) {
        Object.assign(sh.uniforms, paletteU);
        sh.fragmentShader =
          'uniform sampler2D paletteMap;\nuniform vec3 p0Color;\nuniform vec3 p1Color;\nuniform vec3 p2Color;\nuniform float p0Metal;\nuniform float p1Metal;\nuniform float p2Metal;\nuniform float p0Rough;\nuniform float p1Rough;\nuniform float p2Rough;\n' +
          sh.fragmentShader;
      }
      if (layerU) {
        Object.assign(sh.uniforms, layerU);
      }
      if (needsLayerUv) {
        sh.vertexShader =
          'attribute vec2 luv0;\nattribute vec2 luv1;\nattribute float lhas1;\nattribute vec3 lcol;\nvarying vec2 vLayerUv0;\nvarying vec2 vLayerUv1;\nvarying float vLayerHas1;\nvarying vec3 vLayerCol;\n' +
          sh.vertexShader.replace(
            '#include <uv_vertex>',
            '#include <uv_vertex>\n  vLayerUv0 = luv0;\n  vLayerUv1 = luv1;\n  vLayerHas1 = lhas1;\n  vLayerCol = lcol;'
          );
        sh.fragmentShader =
          'varying vec2 vLayerUv0;\nvarying vec2 vLayerUv1;\nvarying float vLayerHas1;\nvarying vec3 vLayerCol;\n' +
          sh.fragmentShader;
      }
      if (layerU) {
        sh.fragmentShader =
          'uniform sampler2D layerColor;\nuniform sampler2D layerMask;\nuniform sampler2D layerMetal;\nuniform vec3 layerTint;\nuniform float layerMetalF;\nuniform float layerRoughF;\n' +
          sh.fragmentShader;
        if (L?.clearcoatOnLayer) {
          sh.fragmentShader = sh.fragmentShader.replace(
            '#include <lights_physical_fragment>',
            '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= layerA;\n#endif'
          );
        }
      }
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          C.roughnessmap_fragment.replace('texelRoughness.g', 'texelRoughness.r')
        )
        .replace(
          '#include <metalnessmap_fragment>',
          C.metalnessmap_fragment.replace('texelMetalness.b', 'texelMetalness.r') +
            (layered
              ? `
#ifdef USE_CLEARCOATMAP
  float paintMask = texture2D( clearcoatMap, vClearcoatMapUv ).r;
  diffuseColor.rgb = mix( diffuseColor.rgb, paintColor, paintMask );
  metalnessFactor = mix( metalnessFactor, paintMetal, paintMask );
  roughnessFactor = mix( roughnessFactor, paintRough, paintMask );
#endif`
              : '') +
            palFrag +
            layerFrag
        )
        .replace(
          '#include <alphamap_fragment>',
          C.alphamap_fragment.replace('vAlphaMapUv ).g', 'vAlphaMapUv ).r')
        )
        .replace('#include <normal_fragment_maps>', rebuildZ(C.normal_fragment_maps, 'mapN'))
        .replace(
          '#include <clearcoat_normal_fragment_maps>',
          rebuildZ(C.clearcoat_normal_fragment_maps, 'clearcoatMapN')
        );
      if (layered) {
        sh.fragmentShader =
          'uniform vec3 paintColor;\nuniform float paintMetal;\nuniform float paintRough;\n' +
          sh.fragmentShader;
      }
    };
    m.customProgramCacheKey = () =>
      `beamng-pbr${layered ? '-layered' : ''}${hasPalette ? `-pal${sp.colorPaletteUv || 0}` : ''}${L ? `-layer${L.colorUv}${L.maskUv}${L.metallicUv}${L.clearcoatOnLayer ? 'c' : ''}${L.vertexColors ? 'v' : ''}` : ''}`;

    if (paletteU && sp.colorPaletteMap) {
      this.loadTexture(sp.colorPaletteMap, false).then((t) => {
        if (!t || m._disposed) return;
        paletteU.paletteMap.value = t;
        this.onChange?.();
      });
    }

    if (L && layerU) {
      const bindLayerTex = (u, texPath, srgb) => {
        if (!texPath) return;
        this.loadTexture(texPath, srgb).then((t) => {
          if (!t || m._disposed) return;
          u.value = t;
          this.onChange?.();
        });
      };
      bindLayerTex(layerU.layerColor, L.colorMap, true);
      bindLayerTex(layerU.layerMask, L.mask, false);
      bindLayerTex(layerU.layerMetal, L.metallicMap, false);
    }

    const bindTex = (slot, texPath, srgb) => {
      if (!texPath) return;
      this.loadTexture(texPath, srgb).then((t0) => {
        if (!t0 || m._disposed) return;
        let t = t0;
        if (slot !== 'clearcoatMap' && sp.uv1?.[slot]) {
          t = t0.clone();
          t.channel = 1;
          t._isUv1Clone = true;
          t.needsUpdate = true;
        }
        m[slot] = t;
        if (slot === 'normalMap') {
          m.normalScale.set(1, -1);
          if (m.clearcoat > 0) {
            m.clearcoatNormalMap = t;
            m.clearcoatNormalScale.set(1, -1);
          }
        }
        if (slot === 'roughnessMap') m.roughness = 1;
        if (slot === 'metalnessMap') m.metalness = 1;
        m.needsUpdate = true;
        this.onChange?.();
      });
    };

    bindTex('map', sp.baseColorMap, true);
    bindTex('normalMap', sp.normalMap, false);
    bindTex('roughnessMap', sp.roughnessMap, false);
    bindTex('metalnessMap', sp.metallicMap, false);
    bindTex('aoMap', sp.aoMap, false);
    bindTex('alphaMap', sp.opacityMap, false);
    if (layered) bindTex('clearcoatMap', sp.paintMask, false);

    return m;
  }

  loadTexture(texPath, srgb) {
    const key = `${texPath.toLowerCase()}|${srgb ? 's' : 'l'}`;
    if (this.tex.has(key)) return this.tex.get(key);

    const p = (async () => {
      const api = typeof window !== 'undefined' ? window.jbeamAPI : null;
      const r = this.renderer;
      if (!api?.resolveBeamngAsset || !r) return null;

      const candidates = textureCandidates(texPath);
      // Try each candidate individually so an undecodable .tga/.png falls through cleanly to .dds
      for (const cand of candidates) {
        const res = await api
          .resolveBeamngAsset([cand], this.workspacePath, this.beamngFolder)
          .catch(() => null);
        if (!res?.found || !res.data) continue;

        const bytes = res.data instanceof Uint8Array ? res.data : new Uint8Array(res.data);
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

        if (/\.dds$/i.test(res.resolvedPath || cand)) {
          const ddsTex = parseDds(buf, r, srgb);
          if (ddsTex) {
            ddsTex._isSharedShadingTex = true;
            return ddsTex;
          }
          continue;
        }
        try {
          const bmp = await createImageBitmap(new Blob([buf]), {
            imageOrientation: 'none',
            premultiplyAlpha: 'none',
            colorSpaceConversion: 'none'
          });
          const t = new THREE.Texture(bmp);
          t._isSharedShadingTex = true;
          t.flipY = false;
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
          t.needsUpdate = true;
          return t;
        } catch {
          /* continue to next candidate (e.g. .dds fallback) */
        }
      }
      return null;
    })();

    this.tex.set(key, p);
    return p;
  }

  clearMaterials() {
    const texSlots = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'aoMap',
      'alphaMap',
      'clearcoatMap',
      'clearcoatNormalMap'
    ];
    for (const m of this.mats.values()) {
      m._disposed = true;
      for (const slot of texSlots) {
        const t = m[slot];
        if (t && t._isUv1Clone) {
          t.dispose?.();
          m[slot] = null;
        }
      }
      m.dispose?.();
    }
    this.mats.clear();
    this.missing.clear();
  }

  dispose() {
    this.clearMaterials();
    for (const p of this.tex.values()) {
      p.then((t) => {
        if (t?.image && typeof t.image.close === 'function') {
          t.image.close();
        }
        t?.dispose?.();
      });
    }
    this.tex.clear();
    this.envTex?.dispose?.();
    this.envTex = null;
    this._invisMat?.dispose?.();
    this._invisMat = null;
    this._fallbackMat?.dispose?.();
    this._fallbackMat = null;
  }
}

/**
 * Extracts BeamNG glowMap off-states, skin overrides, and flexbody materialOverride maps
 * from parsed or assembled JBeam parts (handling both raw and tableSchema-normalized part options).
 */
export function extractShadingContext(targetParts) {
  const glowMap = new Map();
  const skins = [];
  const materialOverrides = new Map();
  if (!targetParts || typeof targetParts !== 'object') {
    return { glowMap, skins, materialOverrides };
  }
  for (const pKey of Object.keys(targetParts)) {
    if (pKey === '__meta') continue;
    const p = targetParts[pKey];
    if (!p || typeof p !== 'object') continue;

    const rawSkinName = p.skinName ?? p.options?.skinName;
    const rawGlobalSkin = p.globalSkin ?? p.options?.globalSkin;
    const skinName =
      typeof rawSkinName === 'string' && rawSkinName
        ? rawSkinName
        : typeof rawGlobalSkin === 'string' && rawGlobalSkin
          ? rawGlobalSkin
          : '';
    if (skinName) {
      const rawSlot = p.slotType ?? p.options?.slotType ?? '';
      const slotArr = Array.isArray(rawSlot) ? rawSlot.map(String) : [String(rawSlot)];
      const st = slotArr.find((t) => t.includes('skin_') || t === 'paint_design');
      if (st) {
        const rawSkinType = p.skinType ?? p.options?.skinType;
        skins.push({
          slot:
            st === 'paint_design'
              ? 'skin'
              : typeof rawSkinType === 'string' && rawSkinType
                ? rawSkinType
                : st,
          name: skinName
        });
      }
    }

    if (p.glowMap && typeof p.glowMap === 'object') {
      for (const [mName, gm] of Object.entries(p.glowMap)) {
        if (mName !== '__meta' && gm && typeof gm === 'object' && typeof gm.off === 'string') {
          glowMap.set(mName.toLowerCase(), gm.off);
        }
      }
    }

    if (p.flexbodies && typeof p.flexbodies === 'object') {
      for (const fb of Object.values(p.flexbodies)) {
        if (!fb || typeof fb !== 'object' || !fb.mesh) continue;
        if (
          Array.isArray(fb.materialOverride) ||
          (fb.materialOverride && typeof fb.materialOverride === 'object')
        ) {
          const ovMap = new Map();
          const pairs = Array.isArray(fb.materialOverride)
            ? fb.materialOverride
            : Object.values(fb.materialOverride);
          for (const pair of pairs) {
            const src = Array.isArray(pair) ? pair[0] : pair?.[0];
            const dst = Array.isArray(pair) ? pair[1] : pair?.[1];
            if (typeof src === 'string' && typeof dst === 'string') {
              ovMap.set(src.toLowerCase(), dst);
            }
          }
          if (ovMap.size > 0) {
            materialOverrides.set(String(fb.mesh).trim().toLowerCase(), ovMap);
          }
        }
      }
    }
  }
  return { glowMap, skins, materialOverrides };
}
