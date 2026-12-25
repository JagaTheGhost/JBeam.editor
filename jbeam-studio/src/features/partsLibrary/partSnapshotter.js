/**
 * JBeam Studio - Offscreen 2D Part Snapshotter
 *
 * Uses ONE shared offscreen WebGLRenderer to lazily render 240x180 PNG snapshots
 * of donor parts (flexbody mesh or JBeam wireframe fallback) and caches them to
 * disk via Electron IPC so the Parts Library grid scrolls at 60fps.
 */

import * as THREE from 'three';
import { beamngToThree } from '../viewport/coordinateUtils.js';
import { disposeObject3D } from '../viewport/disposeUtils.js';
import { buildAllDaeMeshes } from '../viewport/daeParser.js';
import { parseDds } from '../viewport/ddsParser.js';
import { pbrOf } from '../viewport/materialsParser.js';

let sharedRenderer = null;
let sharedScene = null;
let sharedCamera = null;
const renderQueue = [];
let isProcessingQueue = false;

function ensureOffscreenRenderer() {
  if (sharedRenderer) return;
  const width = 240;
  const height = 180;
  sharedRenderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });
  sharedRenderer.setSize(width, height, false);
  sharedRenderer.setPixelRatio(1);
  sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;

  sharedScene = new THREE.Scene();
  sharedScene.background = new THREE.Color('#1a1d24');

  const amb = new THREE.AmbientLight(0xffffff, 0.75);
  sharedScene.add(amb);
  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  key.position.set(4, 6, 5);
  sharedScene.add(key);
  const rim = new THREE.DirectionalLight(0x88b4ff, 0.55);
  rim.position.set(-4, 2, -5);
  sharedScene.add(rim);

  sharedCamera = new THREE.PerspectiveCamera(38, width / height, 0.05, 500);
}

function decodePayloadTexture(texPath, texturesDict, renderer, srgb = false, cache = null) {
  if (!texPath || !texturesDict || !renderer) return null;
  const norm = String(texPath).trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const cacheKey = `${norm}:${srgb ? 'srgb' : 'lin'}`;
  if (cache?.has(cacheKey)) return cache.get(cacheKey);

  const texInfo = texturesDict[norm];
  if (!texInfo?.base64) return null;

  try {
    const bin = atob(texInfo.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    let threeTex = null;
    if (texInfo.ext === '.dds') {
      threeTex = parseDds(bytes.buffer, renderer, srgb);
    } else if (
      typeof Image !== 'undefined' &&
      (texInfo.ext === '.png' ||
        texInfo.ext === '.jpg' ||
        texInfo.ext === '.jpeg' ||
        texInfo.ext === '.webp')
    ) {
      const mime =
        texInfo.ext === '.png'
          ? 'image/png'
          : texInfo.ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
      const img = new Image();
      const tex = new THREE.Texture(img);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      img.onload = () => {
        tex.needsUpdate = true;
      };
      img.src = `data:${mime};base64,${texInfo.base64}`;
      threeTex = tex;
    }
    if (threeTex) {
      threeTex.wrapS = THREE.RepeatWrapping;
      threeTex.wrapT = THREE.RepeatWrapping;
      threeTex.needsUpdate = true;
      cache?.set(cacheKey, threeTex);
      return threeTex;
    }
  } catch {
    /* ignore undecodable texture */
  }
  return null;
}

function createMaterialForName(
  matName,
  materialsDict = {},
  renderStyle = 'pbr',
  texturesDict = null,
  renderer = null,
  texCache = null
) {
  if (renderStyle === 'flat') {
    return new THREE.MeshLambertMaterial({
      color: 0x9aa4b2,
      side: THREE.DoubleSide
    });
  }

  const rawKey = String(matName || '').toLowerCase();
  const cleanKey = rawKey.replace(/-material$/i, '').replace(/_material$/i, '');
  if (cleanKey === 'invis') {
    return new THREE.MeshBasicMaterial({ visible: false });
  }
  const matDef = materialsDict[rawKey] || materialsDict[cleanKey];
  const wireframe = renderStyle === 'wireframe';

  if (matDef) {
    const normalized = {
      name: matDef.name || cleanKey,
      version: Number(matDef.version) || 1,
      stages: Array.isArray(matDef.Stages)
        ? matDef.Stages
        : Array.isArray(matDef.stages)
          ? matDef.stages
          : [],
      raw: matDef
    };
    const sp = pbrOf(normalized);
    let map = null;
    let normalMap = null;
    let roughnessMap = null;
    let metalnessMap = null;
    let aoMap = null;

    if (!wireframe && texturesDict && renderer) {
      if (sp.baseColorMap) {
        map = decodePayloadTexture(sp.baseColorMap, texturesDict, renderer, true, texCache);
      }
      if (sp.normalMap) {
        normalMap = decodePayloadTexture(sp.normalMap, texturesDict, renderer, false, texCache);
      }
      if (sp.roughnessMap) {
        roughnessMap = decodePayloadTexture(
          sp.roughnessMap,
          texturesDict,
          renderer,
          false,
          texCache
        );
      }
      if (sp.metallicMap) {
        metalnessMap = decodePayloadTexture(
          sp.metallicMap,
          texturesDict,
          renderer,
          false,
          texCache
        );
      }
      if (sp.aoMap) {
        aoMap = decodePayloadTexture(sp.aoMap, texturesDict, renderer, false, texCache);
      }
    }

    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(sp.baseColor[0], sp.baseColor[1], sp.baseColor[2]),
      map,
      normalMap,
      roughnessMap,
      metalnessMap,
      aoMap,
      metalness: sp.metallic,
      roughness: sp.roughness,
      clearcoat: sp.clearcoat,
      clearcoatRoughness: sp.clearcoatRoughness,
      opacity: sp.baseColor[3],
      transparent: sp.transparent,
      alphaTest: sp.alphaTest,
      depthWrite: !sp.transparent,
      envMapIntensity: 1.0,
      wireframe,
      side: THREE.DoubleSide
    });
  }

  let color = 0xb9bec6;
  let metalness = 0.1;
  let roughness = 0.55;
  let opacity = 1;
  let transparent = false;

  if (/rubber|tire|tyre|trim|plastic/.test(cleanKey)) {
    color = 0x25282e;
    metalness = 0.05;
    roughness = 0.85;
  } else if (/chrome|exhaust|steel|bolt/.test(cleanKey)) {
    color = 0xcfd6e0;
    metalness = 0.55;
    roughness = 0.36;
  } else if (/glass|windshield|lens/.test(cleanKey)) {
    color = 0x8cb8d8;
    metalness = 0.08;
    roughness = 0.2;
    opacity = 0.55;
    transparent = true;
  } else if (/alu|alloy|engine|block/.test(cleanKey)) {
    color = 0xb0bac8;
    metalness = 0.32;
    roughness = 0.52;
  }

  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity: 1.0,
    opacity,
    transparent,
    wireframe,
    side: THREE.DoubleSide
  });
}

/**
 * Build a Three.js Group containing either the matching DAE submeshes (via BeamNG daeParser)
 * with per-group PBR (.dds) / Flat / Wireframe materials, or a JBeam wireframe fallback.
 */
export function buildPartPreviewGroup(payload, targetMeshNames = [], options = {}) {
  const { renderStyle = 'pbr', wireframe = false, renderer = null } = options;
  const effectiveStyle = wireframe ? 'wireframe' : renderStyle;
  const root = new THREE.Group();
  const wanted = new Set(
    (targetMeshNames || []).map((n) => String(n).trim().toLowerCase()).filter(Boolean)
  );
  const materialsDict =
    payload?.materials && typeof payload.materials === 'object' && !Array.isArray(payload.materials)
      ? payload.materials
      : {};
  const texturesDict =
    payload?.textures && typeof payload.textures === 'object' ? payload.textures : null;
  const texCache = new Map();

  // Align daeParser Z-up BeamNG coordinates to Three.js (-x, z, y)
  const meshWrapper = new THREE.Group();
  meshWrapper.rotation.y = Math.PI;
  const modelScene = new THREE.Group();
  modelScene.rotation.x = -Math.PI / 2;
  meshWrapper.add(modelScene);

  const matCache = new Map();
  const getMat = (name) => {
    const k = String(name || 'default').toLowerCase();
    if (!matCache.has(k)) {
      matCache.set(
        k,
        createMaterialForName(k, materialsDict, effectiveStyle, texturesDict, renderer, texCache)
      );
    }
    return matCache.get(k);
  };

  let addedMesh = false;
  if (Array.isArray(payload?.daeFiles) && payload.daeFiles.length > 0) {
    for (const dae of payload.daeFiles) {
      if (!dae?.content) continue;
      try {
        const { meshes } = buildAllDaeMeshes(dae.content, false);
        for (const m of meshes) {
          if (!m?.pos || m.pos.length === 0) continue;
          const nameLow = String(m.name || '')
            .trim()
            .toLowerCase()
            .replace(/_lod\d+$/i, '');

          const isMatch =
            wanted.size === 0 ||
            wanted.has(nameLow) ||
            [...wanted].some((w) => nameLow === w || nameLow.includes(w) || w.includes(nameLow));
          if (!isMatch) continue;

          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
          if (m.nrm && m.nrm.length === m.pos.length) {
            geom.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3));
          } else {
            geom.computeVertexNormals();
          }
          if (m.uv && m.uv.length > 0) {
            geom.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
          }

          let meshMaterial;
          if (Array.isArray(m.groups) && m.groups.length > 0) {
            const mats = [];
            for (const g of m.groups) {
              geom.addGroup(g.start, g.count, mats.length);
              mats.push(getMat(g.material || m.name));
            }
            meshMaterial = mats.length === 1 ? mats[0] : mats;
          } else {
            meshMaterial = getMat(m.name);
          }

          const meshObj = new THREE.Mesh(geom, meshMaterial);
          meshObj.name = m.name || 'part_mesh';
          modelScene.add(meshObj);
          addedMesh = true;
        }
      } catch {
        /* ignore malformed dae */
      }
    }
  }

  if (addedMesh) {
    root.add(meshWrapper);
  }

  // Fallback: JBeam node/beam wireframe if no flexbody mesh was found
  if (!addedMesh && payload?.partData) {
    const nodesMap = new Map();
    const rawNodes = Array.isArray(payload.partData.nodes) ? payload.partData.nodes.slice(1) : [];
    for (const row of rawNodes) {
      if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
      const x = Number(row[1]);
      const y = Number(row[2]);
      const z = Number(row[3]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        nodesMap.set(row[0], beamngToThree(x, y, z));
      }
    }

    const linePositions = [];
    const rawBeams = Array.isArray(payload.partData.beams) ? payload.partData.beams.slice(1) : [];
    for (const row of rawBeams) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const a = nodesMap.get(row[0]);
      const b = nodesMap.get(row[1]);
      if (a && b) {
        linePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }

    if (linePositions.length > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const lines = new THREE.LineSegments(geom, new THREE.LineBasicMaterial({ color: 0x3b82f6 }));
      root.add(lines);
    }
  }

  return root;
}

async function processQueue() {
  if (isProcessingQueue) return;
  isProcessingQueue = true;

  try {
    while (renderQueue.length > 0) {
      const task = renderQueue.shift();
      if (!task) continue;
      const { part, vehicle, beamngFolder, resolve } = task;

      try {
        const cached = await window.jbeamAPI?.getPartsLibraryThumbnail?.(part.id);
        if (cached) {
          resolve(cached);
          continue;
        }

        const payload = await window.jbeamAPI?.loadPartsLibraryPart?.({
          sourcePath: vehicle.sourcePath,
          isZip: vehicle.isZip,
          jbeamEntry: part.jbeamEntry,
          partKey: part.partKey,
          flexbodyMeshes: part.flexbodyMeshes,
          beamngFolder
        });

        if (!payload || payload.error) {
          resolve(null);
          continue;
        }

        ensureOffscreenRenderer();
        const group = buildPartPreviewGroup(payload, part.flexbodyMeshes);
        const box = new THREE.Box3().setFromObject(group);

        if (box.isEmpty()) {
          disposeObject3D(group);
          resolve(null);
          continue;
        }

        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.25);

        group.position.sub(center);
        sharedScene.add(group);

        const dist = maxDim * 1.85;
        sharedCamera.position.set(dist * 0.85, dist * 0.55, dist * 0.85);
        sharedCamera.lookAt(0, 0, 0);
        sharedCamera.updateProjectionMatrix();

        sharedRenderer.render(sharedScene, sharedCamera);
        const dataUrl = sharedRenderer.domElement.toDataURL('image/png');

        sharedScene.remove(group);
        disposeObject3D(group);

        await window.jbeamAPI?.savePartsLibraryThumbnail?.(part.id, dataUrl);
        resolve(dataUrl);
      } catch {
        resolve(null);
      }

      // Yield to browser main thread between snapshots
      await new Promise((r) => setTimeout(r, 16));
    }
  } finally {
    isProcessingQueue = false;
  }
}

/**
 * Enqueue a part for lazy 2D thumbnail generation (returns cached PNG data URL if available).
 */
export function enqueuePartSnapshot(part, vehicle, beamngFolder) {
  return new Promise((resolve) => {
    renderQueue.push({ part, vehicle, beamngFolder, resolve });
    processQueue();
  });
}
