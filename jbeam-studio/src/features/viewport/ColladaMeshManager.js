/**
 * Collada Visual Mesh (.dae) Manager for JBeam Studio
 * Loads, styles, and aligns 3D vehicle visual meshes with JBeam physics structures.
 * Uses pure-JS Z-up DAE parsing (with Web Worker off-thread support) instead of Three.js ColladaLoader.
 */
import * as THREE from 'three';
import { beamngToThree } from './coordinateUtils.js';
import { flexbodyQuatToThree } from '../jbeam/triggersMath.js';
import { buildAllDaeMeshes } from './daeParser.js';

function normalizeSubmeshName(str) {
  if (!str) return '';
  return String(str)
    .trim()
    .toLowerCase()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\.\d+$/, '')
    .replace(/_lod\d+$/i, '');
}

export class VisualMeshManager {
  constructor() {
    this.meshGroup = new THREE.Group();
    this.meshGroup.name = 'jbeam_visual_mesh_overlay';
    // BeamNG DAE models (baked to BeamNG Z-up by daeParser) align 1:1 with beamngToThree(bx, by, bz) = (-bx, bz, by)
    // via modelScene.rotation.x = -Math.PI / 2 combined with meshGroup.rotation.y = Math.PI.
    this.meshGroup.rotation.y = Math.PI;
    this.currentMesh = null;
    this.loadedModels = new Map(); // fileName -> THREE.Group (model scene)
    this.flexInstanceGroup = new THREE.Group();
    this.flexInstanceGroup.name = 'jbeam_flexbody_instances';
    // Cancel meshGroup.rotation.y = Math.PI so flexInstanceGroup operates in (-x, z, y) Three.js world space
    this.flexInstanceGroup.rotation.y = Math.PI;
    this.flexInstanceMeshes = [];
    this.flexInstanceSig = '';
    this.opacity = 0.45;
    this.isVisible = true;
    this.isWireframe = false;
    this.renderMode = 'ghost'; // 'ghost' | 'shaded'
    this.shadingManager = null;
    this.materialOverrides = new Map();
    this.materials = [];
    this.allMeshes = [];
    this.submeshMap = new Map();
    this.submeshNames = [];
    this.submeshDetails = new Map();
    this.totalVertices = 0;
    this.totalTriangles = 0;
    this.highlightedSubmesh = null;
    this._focusBoxHelper = null;
    this._focusedMeshNames = null;
    this._worker = null;
    this._workerReqId = 0;
  }

  _getWorker() {
    if (typeof Worker === 'undefined') return null;
    if (!this._worker) {
      try {
        this._worker = new Worker(new URL('./dae.worker.js', import.meta.url), { type: 'module' });
      } catch {
        this._worker = null;
      }
    }
    return this._worker;
  }

  _ingestParsedDaeMeshes(meshes, fileName, options = {}) {
    const baseColor = options.color || 0x8ea2b0;
    const isOpaqueGhost = this.opacity >= 0.99;

    const modelScene = new THREE.Group();
    modelScene.name = `collada_vehicle_scene_${fileName.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    // Rotate BeamNG Z-up (+Z up, -Y front) into Three.js before meshGroup.rotation.y = Math.PI -> (-x, z, y)
    modelScene.rotation.x = -Math.PI / 2;

    for (const dm of meshes) {
      if (!dm || !dm.pos || dm.pos.length === 0) continue;
      const meshName = dm.name || `mesh_${this.materials.length}`;

      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(dm.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(dm.nrm, 3));

      const uv0 = dm.uv ? new THREE.BufferAttribute(dm.uv, 2) : null;
      const uv1 = dm.uv2 ? new THREE.BufferAttribute(dm.uv2, 2) : uv0;
      if (uv0) {
        g.setAttribute('uv', uv0);
        g.setAttribute('luv0', uv0);
      }
      if (uv1) {
        g.setAttribute('uv1', uv1);
        g.setAttribute('luv1', uv1);
      }

      const vertCount = dm.pos.length / 3;
      g.setAttribute(
        'lhas1',
        new THREE.BufferAttribute(new Float32Array(vertCount).fill(dm.uv2 ? 1 : 0), 1)
      );
      const colAttr = new THREE.BufferAttribute(
        dm.col || new Float32Array(dm.pos.length).fill(1),
        3
      );
      g.setAttribute('color', colAttr);
      g.setAttribute('lcol', colAttr);

      const matNames = [];
      for (let k = 0; k < dm.groups.length; k++) {
        const gr = dm.groups[k];
        g.addGroup(gr.start, gr.count, k);
        matNames.push(gr.material || '');
      }
      g.userData = { ...(g.userData || {}), uvPreparedForBeamng: true };

      const ghostMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.4,
        metalness: 0.2,
        transparent: !isOpaqueGhost,
        opacity: this.opacity,
        depthWrite: isOpaqueGhost,
        side: THREE.DoubleSide,
        wireframe: this.isWireframe
      });
      this.materials.push(ghostMat);

      const mesh = new THREE.Mesh(g, ghostMat);
      mesh.name = meshName;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.userData = {
        daeFileName: fileName,
        originalMaterialNames: matNames.length > 0 ? matNames : [''],
        ghostMaterial: ghostMat
      };

      modelScene.add(mesh);
      this.allMeshes.push(mesh);

      if (!this.submeshMap.has(meshName)) {
        this.submeshMap.set(meshName, mesh);
      }
      if (!this.submeshNames.includes(meshName)) {
        this.submeshNames.push(meshName);
      }

      const submeshVerts = vertCount;
      const submeshTris = Math.round(vertCount / 3);
      this.totalVertices += submeshVerts;
      this.totalTriangles += submeshTris;

      let bbox = null;
      try {
        g.computeBoundingBox();
        if (g.boundingBox) {
          const b = g.boundingBox;
          bbox = {
            min: { x: b.min.x, y: b.min.y, z: b.min.z },
            max: { x: b.max.x, y: b.max.y, z: b.max.z },
            size: {
              x: Math.abs(b.max.x - b.min.x),
              y: Math.abs(b.max.y - b.min.y),
              z: Math.abs(b.max.z - b.min.z)
            },
            center: {
              x: (b.min.x + b.max.x) / 2,
              y: (b.min.y + b.max.y) / 2,
              z: (b.min.z + b.max.z) / 2
            }
          };
        }
      } catch {
        /* ignore bbox errors */
      }

      this.submeshDetails.set(meshName, {
        name: meshName,
        vertices: submeshVerts,
        triangles: submeshTris,
        daeFile: fileName,
        bbox
      });
    }

    this.loadedModels.set(fileName, modelScene);
    this.currentMesh = options.append ? this.meshGroup : modelScene;
    this.meshGroup.add(modelScene);
    this.meshGroup.visible = this.isVisible;
  }

  /**
   * Parses Collada XML text and builds a styled visual mesh hierarchy.
   * @param {string} daeContent - Raw XML string of .dae file
   * @param {string} basePath - Base directory path for texture resolution
   * @param {object} options - { opacity, color, wireframe, fileName, append }
   * @returns {object} - Status and metadata
   */
  loadFromText(daeContent, basePath = '', options = {}) {
    const isAppend = Boolean(options.append);
    if (!isAppend) {
      this.clear();
    }

    const targetOpacity = options.opacity !== undefined ? options.opacity : this.opacity;
    this.opacity = targetOpacity;
    this.isWireframe = Boolean(options.wireframe);
    const fileName =
      options.fileName ||
      (typeof basePath === 'string' && basePath.endsWith('.dae')
        ? basePath.split(/[\\/]/).pop()
        : 'model.dae');

    try {
      if (typeof daeContent !== 'string' || !daeContent.trim()) {
        throw new Error('Empty Collada content');
      }
      const { meshes } = buildAllDaeMeshes(daeContent, false);
      this._ingestParsedDaeMeshes(meshes, fileName, options);

      return {
        success: true,
        meshGroup: this.meshGroup,
        meshCount: this.materials.length,
        submeshNames: this.submeshNames,
        submeshDetails: Object.fromEntries(this.submeshDetails.entries()),
        totalVertices: this.totalVertices,
        totalTriangles: Math.round(this.totalTriangles),
        loadedFilesCount: this.loadedModels.size
      };
    } catch (err) {
      console.error('[VisualMeshManager] Failed to parse Collada mesh:', err);
      return {
        success: false,
        error: err.message
      };
    }
  }

  /**
   * Offloads Collada (.dae) parsing to a Web Worker in browser/Electron environments,
   * falling back to synchronous parsing in headless environments.
   */
  async loadMultipleAsync(fileList, basePath = '', options = {}) {
    const worker = this._getWorker();
    if (!worker) {
      return this.loadMultipleFromText(fileList, basePath, options);
    }

    this.clear();
    if (!Array.isArray(fileList) || fileList.length === 0) {
      return {
        success: true,
        meshGroup: this.meshGroup,
        meshCount: 0,
        submeshNames: [],
        submeshDetails: {},
        totalVertices: 0,
        totalTriangles: 0,
        loadedFilesCount: 0
      };
    }

    const targetOpacity = options.opacity !== undefined ? options.opacity : this.opacity;
    this.opacity = targetOpacity;
    this.isWireframe = Boolean(options.wireframe);

    const parseInWorker = (text) =>
      new Promise((resolve, reject) => {
        const id = ++this._workerReqId;
        const onMsg = (ev) => {
          if (ev.data?.id !== id) return;
          cleanup();
          if (ev.data.error) reject(new Error(ev.data.error));
          else resolve(ev.data);
        };
        const onErr = (err) => {
          cleanup();
          reject(err);
        };
        const cleanup = () => {
          worker.removeEventListener('message', onMsg);
          worker.removeEventListener('error', onErr);
        };
        worker.addEventListener('message', onMsg);
        worker.addEventListener('error', onErr);
        worker.postMessage({ id, type: 'buildAll', text, local: false });
      });

    if (!this._parsedDaeCache) this._parsedDaeCache = new Map();
    const getDaeCacheKey = (fileName, content) =>
      `${fileName}:${content.length}:${content.slice(0, 64)}:${content.slice(-64)}`;

    let loadedCount = 0;
    const errors = [];
    for (let i = 0; i < fileList.length; i++) {
      const item = fileList[i];
      const content = typeof item === 'string' ? item : item?.content;
      const fileName =
        (typeof item === 'object' ? item.fileName || item.name : null) || `model_${i + 1}.dae`;
      if (!content || typeof content !== 'string') continue;

      try {
        const cacheKey = getDaeCacheKey(fileName, content);
        let parsedMeshes = this._parsedDaeCache.get(cacheKey);
        if (!parsedMeshes) {
          const res = await parseInWorker(content);
          parsedMeshes = res.meshes || [];
          if (this._parsedDaeCache.size >= 48) {
            const oldest = this._parsedDaeCache.keys().next().value;
            this._parsedDaeCache.delete(oldest);
          }
          this._parsedDaeCache.set(cacheKey, parsedMeshes);
        }
        this._ingestParsedDaeMeshes(parsedMeshes, fileName, {
          ...options,
          fileName,
          append: true
        });
        loadedCount++;
      } catch (err) {
        errors.push(`${fileName}: ${err?.message || err}`);
      }
    }

    return {
      success: loadedCount > 0,
      meshGroup: this.meshGroup,
      meshCount: this.materials.length,
      submeshNames: this.submeshNames,
      submeshDetails: Object.fromEntries(this.submeshDetails.entries()),
      totalVertices: this.totalVertices,
      totalTriangles: Math.round(this.totalTriangles),
      loadedFilesCount: loadedCount,
      errors: errors.length > 0 ? errors : undefined
    };
  }

  /**
   * Parses multiple Collada XML texts and combines them into the visual mesh hierarchy.
   * Enables simultaneous viewing and inspection of vehicles split across multiple .dae files.
   * @param {Array<{fileName?: string, name?: string, content: string, path?: string}|string>} fileList
   * @param {string} basePath
   * @param {object} options
   * @returns {object}
   */
  loadMultipleFromText(fileList, basePath = '', options = {}) {
    this.clear();

    if (!Array.isArray(fileList) || fileList.length === 0) {
      return {
        success: true,
        meshGroup: this.meshGroup,
        meshCount: 0,
        submeshNames: [],
        submeshDetails: {},
        totalVertices: 0,
        totalTriangles: 0,
        loadedFilesCount: 0
      };
    }

    let loadedCount = 0;
    const errors = [];

    for (let i = 0; i < fileList.length; i++) {
      const item = fileList[i];
      const content = typeof item === 'string' ? item : item?.content;
      const fileName =
        (typeof item === 'object' ? item.fileName || item.name : null) || `model_${i + 1}.dae`;

      if (!content || typeof content !== 'string') continue;

      const res = this.loadFromText(content, basePath, {
        ...options,
        fileName,
        append: true
      });

      if (res && res.success) {
        loadedCount++;
      } else if (res && res.error) {
        errors.push(`${fileName}: ${res.error}`);
      }
    }

    return {
      success: loadedCount > 0,
      meshGroup: this.meshGroup,
      meshCount: this.materials.length,
      submeshNames: this.submeshNames,
      submeshDetails: Object.fromEntries(this.submeshDetails.entries()),
      totalVertices: this.totalVertices,
      totalTriangles: Math.round(this.totalTriangles),
      loadedFilesCount: loadedCount,
      errors: errors.length > 0 ? errors : undefined
    };
  }

  /**
   * Updates opacity across all loaded visual submeshes in real time.
   * @param {number} opacity - 0.0 to 1.0
   */
  setOpacity(opacity) {
    this.opacity = Math.max(0.01, Math.min(1, opacity));
    if (this.renderMode !== 'ghost') return;
    const isSolid = this.opacity >= 0.99;
    for (const mat of this.materials) {
      mat.opacity = this.opacity;
      // Do NOT set mat.needsUpdate = true on every frame!
      // Opacity is a standard WebGL shader uniform. Setting needsUpdate forces
      // expensive shader re-compilation across all submeshes, causing UI freezes.
      if (mat.transparent !== !isSolid) {
        mat.transparent = !isSolid;
        mat.depthWrite = isSolid;
        mat.needsUpdate = true;
      }
    }
  }

  /**
   * Switches visual mesh render mode between 'ghost' (adjustable opacity up to 100% solid)
   * and 'shaded' (BeamNG *.materials.json PBR + DDS textures + .pc paints).
   * @param {'ghost'|'shaded'} mode
   * @param {import('./shadingManager.js').ShadingManager|null} [shadingManager]
   * @param {Map<string, Map<string, string>>|null} [materialOverrides]
   */
  setRenderMode(mode = 'ghost', shadingManager = null, materialOverrides = null) {
    const nextMode = mode === 'shaded' ? 'shaded' : mode === 'flat' ? 'flat' : 'ghost';
    this.renderMode = nextMode;
    if (shadingManager) this.shadingManager = shadingManager;
    if (materialOverrides instanceof Map) this.materialOverrides = materialOverrides;

    const allRenderedMeshes = [...this.allMeshes, ...this.flexInstanceMeshes];
    for (const mesh of allRenderedMeshes) {
      if (!mesh || mesh.userData?.isHelperLine) continue;
      const ghostMat = mesh.userData?.ghostMaterial;
      if (!ghostMat) continue;

      if (nextMode === 'shaded' && this.shadingManager) {
        const names = mesh.userData?.originalMaterialNames || [''];
        const normMesh = (mesh.name || '').trim().toLowerCase();
        const ov =
          mesh.userData?.instanceMaterialOverride ||
          this.materialOverrides?.get?.(normMesh) ||
          null;
        if (names.length > 1) {
          const mats = names.map((n) => {
            const m = this.shadingManager.getMaterial(n, ov);
            if (m && m.wireframe !== undefined) m.wireframe = this.isWireframe;
            return m;
          });
          mesh.material = mats;
        } else {
          const m = this.shadingManager.getMaterial(names[0], ov);
          if (m && m.wireframe !== undefined) m.wireframe = this.isWireframe;
          mesh.material = m;
        }
      } else if (nextMode === 'flat') {
        mesh.material = ghostMat;
        ghostMat.color.setHex(0x9aa4b2);
        ghostMat.roughness = 0.9;
        ghostMat.metalness = 0.04;
        ghostMat.flatShading = true;
        ghostMat.opacity = 1.0;
        ghostMat.transparent = false;
        ghostMat.depthWrite = true;
        ghostMat.wireframe = this.isWireframe;
        ghostMat.needsUpdate = true;
      } else {
        const isOpaque = this.opacity >= 0.99;
        mesh.material = ghostMat;
        ghostMat.color.setHex(0x8ea2b0);
        ghostMat.roughness = 0.4;
        ghostMat.metalness = 0.2;
        ghostMat.flatShading = false;
        ghostMat.needsUpdate = true;
        ghostMat.opacity = this.opacity;
        ghostMat.transparent = !isOpaque;
        ghostMat.depthWrite = isOpaque;
        ghostMat.wireframe = this.isWireframe;
        ghostMat.needsUpdate = true;
      }
    }
  }

  /**
   * Sets visibility of the visual mesh overlay.
   * @param {boolean} visible
   */
  setVisible(visible) {
    this.isVisible = Boolean(visible);
    this.meshGroup.visible = this.isVisible;
  }

  /**
   * Toggles or sets visibility of the visual mesh overlay.
   * @param {boolean} [visible]
   */
  toggleVisibility(visible) {
    if (visible !== undefined) {
      this.setVisible(visible);
    } else {
      this.setVisible(!this.isVisible);
    }
  }

  /**
   * Toggles wireframe rendering of the visual mesh.
   * @param {boolean} wireframe
   */
  setWireframe(wireframe) {
    this.isWireframe = Boolean(wireframe);
    for (const mat of this.materials) {
      mat.wireframe = this.isWireframe;
      mat.needsUpdate = true;
    }
    if (this.renderMode === 'shaded') {
      for (const mesh of [...this.allMeshes, ...this.flexInstanceMeshes]) {
        if (!mesh || mesh.userData?.isHelperLine || !mesh.material) continue;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && m.wireframe !== undefined && m.wireframe !== this.isWireframe) {
            m.wireframe = this.isWireframe;
            m.needsUpdate = true;
          }
        }
      }
    }
  }

  /**
   * Checks if a submesh exists in the loaded model.
   * @param {string} meshName
   * @returns {boolean}
   */
  hasSubmesh(meshName) {
    if (!meshName) return false;
    if (this.submeshMap.has(meshName)) return true;
    const clean = String(meshName).trim().toLowerCase();
    for (const [key] of this.submeshMap) {
      if (key.trim().toLowerCase() === clean) return true;
    }
    return false;
  }

  /**
   * Filters submeshes so that only matching submeshes are visible in 3D.
   * If allowedNames is null, undefined, or empty (and not forceExplicit), ALL submeshes are visible.
   * If forceExplicit is true, only explicitly matching submeshes are visible (empty set = 0 visible).
   * Matching supports BeamNG flexbody conventions, duplicate (.001) suffixes, and LOD suffixes.
   * @param {string[]|Set<string>|null} allowedNames
   * @param {boolean} forceExplicit
   * @returns {number} count of visible matching submeshes
   */
  filterSubmeshes(allowedNames, forceExplicit = false) {
    const meshes = [...this.allMeshes, ...this.flexInstanceMeshes];
    if (
      !allowedNames ||
      (Array.isArray(allowedNames) && allowedNames.length === 0) ||
      (allowedNames instanceof Set && allowedNames.size === 0)
    ) {
      if (forceExplicit) {
        for (const mesh of meshes) {
          mesh.visible = false;
        }
        return 0;
      }
      let count = 0;
      for (const mesh of meshes) {
        if (
          !mesh.userData?.isHelperLine &&
          (mesh.userData?.isFlexInstance || !mesh.userData?.replacedByFlexInstances)
        ) {
          mesh.visible = true;
          count++;
        } else {
          mesh.visible = false;
        }
      }
      return count;
    }

    const normalizedTargets = new Set();
    const rawList = Array.isArray(allowedNames) ? allowedNames : Array.from(allowedNames);
    for (const n of rawList) {
      const clean = normalizeSubmeshName(n);
      if (clean) normalizedTargets.add(clean);
    }

    let matchCount = 0;
    for (const mesh of meshes) {
      if (
        mesh.userData?.isHelperLine ||
        (!mesh.userData?.isFlexInstance && mesh.userData?.replacedByFlexInstances)
      ) {
        mesh.visible = false;
        continue;
      }

      const candidateNames = [];
      if (mesh.name) candidateNames.push(mesh.name);

      let p = mesh.parent;
      while (p && p !== this.meshGroup && !p.name?.startsWith('collada_vehicle_scene')) {
        const pName = (p.name || '').trim();
        if (
          pName &&
          pName !== 'Scene' &&
          pName !== 'RootNode' &&
          p.children &&
          p.children.length <= 8
        ) {
          candidateNames.push(pName);
        }
        p = p.parent;
      }

      let matches = false;
      for (const rawCandidate of candidateNames) {
        const lowerName = (rawCandidate || '').trim().toLowerCase();
        const normName = normalizeSubmeshName(lowerName);

        if (normalizedTargets.has(lowerName) || normalizedTargets.has(normName)) {
          matches = true;
          break;
        }

        for (const target of normalizedTargets) {
          if (
            normName === target ||
            normName.startsWith(target + '_') ||
            normName.startsWith(target + '.') ||
            normName.endsWith('_' + target)
          ) {
            matches = true;
            break;
          }
        }
        if (matches) break;
      }

      mesh.visible = matches;
      if (matches) matchCount++;
    }

    if (!forceExplicit && matchCount === 0 && meshes.length > 0) {
      for (const mesh of meshes) {
        if (
          !mesh.userData?.isHelperLine &&
          (mesh.userData?.isFlexInstance || !mesh.userData?.replacedByFlexInstances)
        ) {
          mesh.visible = true;
          matchCount++;
        }
      }
    }

    return matchCount;
  }

  /**
   * Instantiates and positions transformed or multi-slot flexbodies (wheels, tires, hubs, spoilers).
   * Keeps untransformed single-instance DAE submeshes in place and clones shared/offset ones.
   */
  syncFlexbodyInstances(jbeamParts) {
    const readVec3 = (v, d = 0) => {
      if (Array.isArray(v)) {
        return [Number(v[0]) || d, Number(v[1]) || d, Number(v[2]) || d];
      }
      if (v && typeof v === 'object') {
        return [
          v.x !== undefined ? Number(v.x) || 0 : d,
          v.y !== undefined ? Number(v.y) || 0 : d,
          v.z !== undefined ? Number(v.z) || 0 : d
        ];
      }
      return [d, d, d];
    };

    const flexList = [];
    // Prefer authoritative canonical VehicleIR flexbodies when present (zero disabled/leaked rows)
    const ir = jbeamParts?.__ir;
    if (ir && Array.isArray(ir.flexbodies)) {
      const hiddenPaths = new Set();
      if (jbeamParts && typeof jbeamParts === 'object') {
        for (const [pKey, part] of Object.entries(jbeamParts)) {
          if (pKey === '__meta' || !part?.__hidden) continue;
          if (part.__partPath) hiddenPaths.add(part.__partPath);
        }
      }
      for (const fb of ir.flexbodies) {
        if (!fb || fb.disable === true || typeof fb.mesh !== 'string' || !fb.mesh.trim()) continue;
        if (fb.partPath && hiddenPaths.has(fb.partPath)) continue;
        const pos = readVec3(fb.pos, 0);
        const rot = readVec3(fb.rot, 0);
        const scale = readVec3(fb.scale, 1);
        const meshName = fb.mesh.trim();
        let ovMap = null;
        let ovSig = '';
        if (
          Array.isArray(fb.materialOverride) ||
          (fb.materialOverride && typeof fb.materialOverride === 'object')
        ) {
          const pairs = Array.isArray(fb.materialOverride)
            ? fb.materialOverride
            : Object.values(fb.materialOverride);
          const m = new Map();
          const sigParts = [];
          for (const pair of pairs) {
            const src = Array.isArray(pair) ? pair[0] : pair?.[0];
            const dst = Array.isArray(pair) ? pair[1] : pair?.[1];
            if (typeof src === 'string' && typeof dst === 'string') {
              m.set(src.toLowerCase(), dst);
              sigParts.push(`${src.toLowerCase()}=${dst}`);
            }
          }
          if (m.size > 0) {
            ovMap = m;
            ovSig = sigParts.sort().join(';');
          }
        }
        flexList.push({ meshName, pos, rot, scale, ovMap, ovSig });
      }
    } else if (jbeamParts && typeof jbeamParts === 'object') {
      for (const [pKey, part] of Object.entries(jbeamParts)) {
        if (
          pKey === '__meta' ||
          part?.__hidden ||
          !part?.flexbodies ||
          typeof part.flexbodies !== 'object'
        )
          continue;
        for (const fb of Object.values(part.flexbodies)) {
          if (
            !fb ||
            typeof fb !== 'object' ||
            fb.disable === true ||
            typeof fb.mesh !== 'string' ||
            !fb.mesh.trim()
          )
            continue;
          const pos = readVec3(fb.pos, 0);
          const rot = readVec3(fb.rot, 0);
          const scale = readVec3(fb.scale, 1);
          const meshName = fb.mesh.trim();
          let ovMap = null;
          let ovSig = '';
          if (
            Array.isArray(fb.materialOverride) ||
            (fb.materialOverride && typeof fb.materialOverride === 'object')
          ) {
            const pairs = Array.isArray(fb.materialOverride)
              ? fb.materialOverride
              : Object.values(fb.materialOverride);
            const m = new Map();
            const sigParts = [];
            for (const pair of pairs) {
              const src = Array.isArray(pair) ? pair[0] : pair?.[0];
              const dst = Array.isArray(pair) ? pair[1] : pair?.[1];
              if (typeof src === 'string' && typeof dst === 'string') {
                m.set(src.toLowerCase(), dst);
                sigParts.push(`${src.toLowerCase()}=${dst}`);
              }
            }
            if (m.size > 0) {
              ovMap = m;
              ovSig = sigParts.sort().join(';');
            }
          }
          flexList.push({ meshName, pos, rot, scale, ovMap, ovSig });
        }
      }
    }

    const activeFlexNames = new Set(
      flexList.map((f) => normalizeSubmeshName(f.meshName)).filter(Boolean)
    );
    const hasAssemblyFlexFilter = Boolean(jbeamParts?.__ir || flexList.length > 0);
    for (const m of this.allMeshes) {
      if (!m || m.userData?.isHelperLine) continue;
      if (!hasAssemblyFlexFilter) {
        if (m.userData?.hiddenByAssembly) {
          m.visible = true;
          m.userData.hiddenByAssembly = false;
        }
        continue;
      }
      const norm = normalizeSubmeshName(m.name || '');
      if (norm && activeFlexNames.has(norm)) {
        if (m.userData?.hiddenByAssembly) {
          m.visible = true;
          m.userData.hiddenByAssembly = false;
        }
      } else {
        m.visible = false;
        m.userData.hiddenByAssembly = true;
      }
    }

    const counts = new Map();
    for (const f of flexList) {
      const k = f.meshName.toLowerCase();
      counts.set(k, (counts.get(k) || 0) + 1);
    }

    const needsInstance = (f) => {
      if ((counts.get(f.meshName.toLowerCase()) || 0) > 1) return true;
      if (f.ovMap && f.ovMap.size > 0) return true;
      if (Math.abs(f.pos[0]) > 1e-4 || Math.abs(f.pos[1]) > 1e-4 || Math.abs(f.pos[2]) > 1e-4)
        return true;
      if (Math.abs(f.rot[0]) > 1e-3 || Math.abs(f.rot[1]) > 1e-3 || Math.abs(f.rot[2]) > 1e-3)
        return true;
      if (
        Math.abs(f.scale[0] - 1) > 1e-4 ||
        Math.abs(f.scale[1] - 1) > 1e-4 ||
        Math.abs(f.scale[2] - 1) > 1e-4
      )
        return true;
      return false;
    };

    const activeInstSpecs = flexList.filter(needsInstance);
    const sig = activeInstSpecs
      .map(
        (f) => `${f.meshName}:${f.pos.join(',')}:${f.rot.join(',')}:${f.scale.join(',')}:${f.ovSig}`
      )
      .join('|');

    if (sig === this.flexInstanceSig && this.flexInstanceMeshes.length > 0) {
      return;
    }
    this.flexInstanceSig = sig;

    // Clear previous instances & reset template flags
    while (this.flexInstanceGroup.children.length > 0) {
      this.flexInstanceGroup.remove(this.flexInstanceGroup.children[0]);
    }
    for (const tm of this.flexInstanceMeshes) {
      const gm = tm.userData?.ghostMaterial;
      if (gm) {
        const idx = this.materials.indexOf(gm);
        if (idx >= 0) this.materials.splice(idx, 1);
        gm.dispose?.();
      }
    }
    this.flexInstanceMeshes = [];
    for (const m of this.allMeshes) {
      if (m?.userData) m.userData.replacedByFlexInstances = false;
    }

    if (activeInstSpecs.length === 0 || this.allMeshes.length === 0) {
      if (this.flexInstanceGroup.parent)
        this.flexInstanceGroup.parent.remove(this.flexInstanceGroup);
      return;
    }

    if (this.flexInstanceGroup.parent !== this.meshGroup) {
      this.meshGroup.add(this.flexInstanceGroup);
    }
    this.meshGroup.updateWorldMatrix(true, true);
    const invMeshGroup = this.meshGroup.matrixWorld.clone().invert();

    const findSourceMeshes = (meshName) => {
      const low = meshName.toLowerCase();
      const normTarget = normalizeSubmeshName(meshName);
      const exact = this.submeshMap.get(meshName) || this.submeshMap.get(low);
      const exactMatches = exact
        ? [exact]
        : this.allMeshes.filter((m) => (m.name || '').trim().toLowerCase() === low);
      const roots =
        exactMatches.length > 0
          ? exactMatches
          : this.allMeshes.filter((m) => normalizeSubmeshName(m.name || '') === normTarget);
      const out = [];
      for (const r of roots) {
        if (!r) continue;
        if (r.isMesh) out.push(r);
        else
          r.traverse((c) => {
            if (c.isMesh && !c.userData?.isHelperLine) out.push(c);
          });
      }
      return out;
    };

    for (const f of activeInstSpecs) {
      const srcs = findSourceMeshes(f.meshName);
      if (!srcs.length) continue;

      const holder = new THREE.Group();
      const p3 = beamngToThree(f.pos[0], f.pos[1], f.pos[2]);
      const q3 = flexbodyQuatToThree(f.rot);
      holder.position.copy(p3);
      holder.quaternion.set(q3.x, q3.y, q3.z, q3.w);
      holder.scale.set(f.scale[0] || 1, f.scale[2] || 1, f.scale[1] || 1);

      const daePivot = new THREE.Group();
      daePivot.rotation.y = Math.PI;
      holder.add(daePivot);

      for (const srcMesh of srcs) {
        srcMesh.userData.replacedByFlexInstances = true;
        srcMesh.visible = false;

        srcMesh.updateWorldMatrix(true, false);
        const relMat = invMeshGroup.clone().multiply(srcMesh.matrixWorld);
        const ghostMat =
          (srcMesh.userData?.ghostMaterial || this.materials[0])?.clone() ||
          new THREE.MeshStandardMaterial({
            color: 0x8ea2b0,
            roughness: 0.4,
            metalness: 0.2,
            transparent: this.opacity < 0.99,
            opacity: this.opacity,
            side: THREE.DoubleSide
          });
        this.materials.push(ghostMat);

        const clone = new THREE.Mesh(srcMesh.geometry, ghostMat);
        clone.name = f.meshName;
        clone.matrixAutoUpdate = false;
        clone.matrix.copy(relMat);
        clone.userData = {
          daeFileName: srcMesh.userData?.daeFileName,
          originalMaterialNames: srcMesh.userData?.originalMaterialNames,
          ghostMaterial: ghostMat,
          instanceMaterialOverride: f.ovMap,
          isFlexInstance: true
        };
        daePivot.add(clone);
        this.flexInstanceMeshes.push(clone);
      }

      this.flexInstanceGroup.add(holder);
    }

    if (this.renderMode === 'shaded' && this.shadingManager) {
      this.setRenderMode('shaded', this.shadingManager, this.materialOverrides);
    }
  }

  /**
   * Returns list of all submesh names that match candidate names.
   * @param {string[]|Set<string>} candidates
   * @returns {string[]}
   */
  getMatchingSubmeshes(candidates) {
    if (!candidates) return [];
    const normalizedTargets = new Set();
    const rawList = Array.isArray(candidates) ? candidates : Array.from(candidates);
    for (const n of rawList) {
      if (!n) continue;
      const clean = String(n)
        .trim()
        .toLowerCase()
        .replace(/^['"]|['"]$/g, '')
        .replace(/\.\d+$/, '')
        .replace(/_lod\d+$/i, '');
      if (clean) normalizedTargets.add(clean);
    }

    const isStrictMeshSplit = (normName, target) => {
      if (normName === target) return true;
      if (normName.startsWith(target + '.')) return true;
      if (normName.startsWith(target + '_')) {
        const suffix = normName.slice(target.length + 1);
        return suffix === 'mesh' || /^sub\d+$/.test(suffix) || /^\d+$/.test(suffix);
      }
      return false;
    };

    const matches = [];
    for (const name of this.submeshNames) {
      const lowerName = name.trim().toLowerCase();
      const normName = lowerName.replace(/\.\d+$/, '').replace(/_lod\d+$/i, '');
      let isMatch = normalizedTargets.has(lowerName) || normalizedTargets.has(normName);
      if (!isMatch) {
        for (const target of normalizedTargets) {
          if (isStrictMeshSplit(normName, target)) {
            isMatch = true;
            break;
          }
        }
      }
      if (isMatch) matches.push(name);
    }
    return matches;
  }

  /**
   * Applies granular submesh isolation and visibility filtering.
   * Matches submesh names with fuzzy suffixes, parent groups, and exact names.
   * @param {object} options
   * @param {Set<string>|string[]|null} [options.hiddenMeshNames] - Submeshes to explicitly hide
   * @param {string|null} [options.soloMeshName] - If set, only this submesh is shown
   * @param {Set<string>|string[]|null} [options.allowedMeshNames] - If set, only submeshes in this set are shown
   * @param {boolean} [options.forceExplicit] - If true, empty allowedMeshNames hides all submeshes without fallback
   * @returns {number} Count of visible submeshes
   */
  applySubmeshIsolation({
    hiddenMeshNames = null,
    soloMeshName = null,
    allowedMeshNames = null,
    forceExplicit = false
  } = {}) {
    const normalize = (str) => {
      if (!str) return '';
      return String(str)
        .trim()
        .toLowerCase()
        .replace(/^['"]|['"]$/g, '')
        .replace(/\.\d+$/, '')
        .replace(/_lod\d+$/i, '');
    };

    const normHidden = new Set();
    if (hiddenMeshNames) {
      const list = hiddenMeshNames instanceof Set ? hiddenMeshNames : Array.from(hiddenMeshNames);
      for (const n of list) {
        const c = normalize(n);
        if (c) normHidden.add(c);
      }
    }

    const normAllowed = allowedMeshNames ? new Set() : null;
    if (allowedMeshNames) {
      const list =
        allowedMeshNames instanceof Set ? allowedMeshNames : Array.from(allowedMeshNames);
      for (const n of list) {
        const c = normalize(n);
        if (c) normAllowed.add(c);
      }
    }

    const normSolo = soloMeshName ? normalize(soloMeshName) : null;

    let visibleCount = 0;
    const hasFlexWheelInstances = this.flexInstanceMeshes.some((fm) =>
      /(?:^|[_-])(wheel|tire|rim|tyre|hubcap|spare)(?:[_-]|\d|$)/i.test(fm.name || '')
    );
    for (const mesh of [...this.allMeshes, ...this.flexInstanceMeshes]) {
      if (mesh.userData?.isHelperLine) {
        mesh.visible = false;
        continue;
      }
      if (!mesh.userData?.isFlexInstance && mesh.userData?.replacedByFlexInstances) {
        mesh.visible = false;
        continue;
      }
      if (
        hasFlexWheelInstances &&
        !mesh.userData?.isFlexInstance &&
        /(?:^|[_-])(wheel|tire|rim|tyre|hubcap|spare)(?:[_-]|\d|$)/i.test(mesh.name || '') &&
        !/(steeringwheel|flywheel|wheelwell|wheeldata)/i.test(mesh.name || '')
      ) {
        mesh.visible = false;
        continue;
      }

      const candidateNames = [];
      if (mesh.name) candidateNames.push(mesh.name);
      let p = mesh.parent;
      while (p && p !== this.meshGroup && !p.name?.startsWith('collada_vehicle_scene')) {
        const pName = (p.name || '').trim();
        if (
          pName &&
          pName !== 'Scene' &&
          pName !== 'RootNode' &&
          p.children &&
          p.children.length <= 8
        ) {
          candidateNames.push(pName);
        }
        p = p.parent;
      }

      const isStrictMeshSplit = (n, t) => {
        if (n === t) return true;
        if (n.startsWith(t + '.')) return true;
        if (n.startsWith(t + '_')) {
          const suffix = n.slice(t.length + 1);
          return suffix === 'mesh' || /^sub\d+$/.test(suffix) || /^\d+$/.test(suffix);
        }
        return false;
      };

      const matchesTarget = (targetSetOrSingle) => {
        if (!targetSetOrSingle) return false;
        for (const raw of candidateNames) {
          const l = raw.trim().toLowerCase();
          const n = normalize(l);
          if (typeof targetSetOrSingle === 'string') {
            if (l === targetSetOrSingle || isStrictMeshSplit(n, targetSetOrSingle)) {
              return true;
            }
          } else {
            if (targetSetOrSingle.has(l) || targetSetOrSingle.has(n)) return true;
            for (const t of targetSetOrSingle) {
              if (isStrictMeshSplit(n, t)) return true;
            }
          }
        }
        return false;
      };

      let isVisible = true;
      if (normSolo) {
        isVisible = matchesTarget(normSolo);
      } else {
        if (normAllowed && (normAllowed.size > 0 || forceExplicit)) {
          isVisible = normAllowed.size > 0 ? matchesTarget(normAllowed) : false;
        }
        if (isVisible && normHidden.size > 0) {
          if (matchesTarget(normHidden)) {
            isVisible = false;
          }
        }
      }

      mesh.visible = isVisible;
      if (isVisible) visibleCount++;
    }

    // Safety fallback: if not explicitly scoped and 0 submeshes matched, restore body meshes
    if (
      !forceExplicit &&
      visibleCount === 0 &&
      !normSolo &&
      (!normAllowed || normAllowed.size === 0) &&
      (this.allMeshes.length > 0 || this.flexInstanceMeshes.length > 0)
    ) {
      for (const mesh of [...this.allMeshes, ...this.flexInstanceMeshes]) {
        if (!mesh.userData?.isHelperLine && !mesh.userData?.replacedByFlexInstances) {
          mesh.visible = true;
          visibleCount++;
        }
      }
    }

    return visibleCount;
  }

  /**
   * Applies individual colors to submeshes (e.g. for multi-part / flexbody visualization).
   * @param {Record<string, string|number>|Map<string, string|number>|null} meshColorMap - Map of mesh/flexbody name to hex color
   */
  applyPartFlexbodyColors(meshColorMap) {
    if (this.renderMode === 'shaded') {
      this.customMeshColorMap = meshColorMap || null;
      return;
    }
    if (
      !meshColorMap ||
      (typeof meshColorMap === 'object' && Object.keys(meshColorMap).length === 0)
    ) {
      this.resetMeshColors();
      return;
    }

    this.isMultiColorMode = true;
    this.customMeshColorMap = meshColorMap;

    // Build normalized lookup map: lowercase clean name -> hex number
    const colorLookup = new Map();
    const entries =
      meshColorMap instanceof Map ? meshColorMap.entries() : Object.entries(meshColorMap);
    for (const [key, colorVal] of entries) {
      if (!key) continue;
      const cleanKey = String(key)
        .trim()
        .toLowerCase()
        .replace(/^['"]|['"]$/g, '')
        .replace(/\.\d+$/, '')
        .replace(/_lod\d+$/i, '');
      const hexNum =
        typeof colorVal === 'number' ? colorVal : parseInt(String(colorVal).replace('#', ''), 16);
      if (!Number.isNaN(hexNum)) {
        colorLookup.set(cleanKey, hexNum);
      }
    }

    for (const mesh of [...this.allMeshes, ...this.flexInstanceMeshes]) {
      if (!mesh || !mesh.material) continue;
      const rawName = (mesh.name || '').trim().toLowerCase();
      const normName = rawName.replace(/\.\d+$/, '').replace(/_lod\d+$/i, '');

      let matchedColor = colorLookup.get(rawName) ?? colorLookup.get(normName);
      if (matchedColor === undefined) {
        for (const [target, col] of colorLookup.entries()) {
          if (
            normName === target ||
            normName.startsWith(target + '_') ||
            normName.startsWith(target + '.')
          ) {
            matchedColor = col;
            break;
          }
        }
      }

      if (matchedColor !== undefined) {
        mesh.material.color.setHex(matchedColor);
        mesh.material.opacity = Math.max(0.75, this.opacity);
        mesh.material.needsUpdate = true;
      } else {
        // Dim unassociated / unmatched meshes slightly so colored parts stand out
        mesh.material.color.setHex(0x505a66);
        mesh.material.opacity = this.opacity * 0.35;
        mesh.material.needsUpdate = true;
      }
    }
  }

  /**
   * Resets all submesh materials back to the standard uniform ghost color and opacity.
   */
  resetMeshColors() {
    this.isMultiColorMode = false;
    this.customMeshColorMap = null;
    if (this.renderMode === 'shaded') return;
    const baseColor = 0x8ea2b0;
    for (const mesh of [...this.allMeshes, ...this.flexInstanceMeshes]) {
      if (mesh && mesh.material && !Array.isArray(mesh.material)) {
        mesh.material.color?.setHex(baseColor);
        mesh.material.opacity = this.opacity;
        mesh.material.needsUpdate = true;
      }
    }
  }

  /**
   * BeamNG-style subtree focus: renders `focusedMeshNames` in full PBR (or solid)
   * with an orange bounding box, while ghosting all other meshes as translucent silhouettes.
   * Pass null/empty to clear focus and restore normal renderMode.
   * @param {Iterable<string>|null} focusedMeshNames
   */
  setSubtreeFocus(focusedMeshNames = null) {
    const cleanSet = new Set();
    if (focusedMeshNames) {
      for (const n of focusedMeshNames) {
        const norm = normalizeSubmeshName(n);
        if (norm) cleanSet.add(norm);
      }
    }

    if (this._focusBoxHelper) {
      this._focusBoxHelper.parent?.remove(this._focusBoxHelper);
      this._focusBoxHelper.dispose?.();
      this._focusBoxHelper = null;
    }

    if (cleanSet.size === 0) {
      this._focusedMeshNames = null;
      this.setRenderMode(this.renderMode, this.shadingManager, this.materialOverrides);
      return;
    }

    this._focusedMeshNames = cleanSet;
    const allRenderedMeshes = [...this.allMeshes, ...this.flexInstanceMeshes];
    const focusBox = new THREE.Box3();
    let hasBounds = false;

    for (const mesh of allRenderedMeshes) {
      if (!mesh || mesh.userData?.isHelperLine || !mesh.visible) continue;
      const ghostMat = mesh.userData?.ghostMaterial;
      if (!ghostMat) continue;

      const normMesh = normalizeSubmeshName(mesh.name || '');
      const isFocused = cleanSet.has(normMesh);

      if (isFocused) {
        if (this.shadingManager) {
          const names = mesh.userData?.originalMaterialNames || [''];
          const ov =
            mesh.userData?.instanceMaterialOverride ||
            this.materialOverrides?.get?.((mesh.name || '').trim().toLowerCase()) ||
            null;
          mesh.material =
            names.length > 1
              ? names.map((n) => this.shadingManager.getMaterial(n, ov))
              : this.shadingManager.getMaterial(names[0], ov);
        } else {
          mesh.material = ghostMat;
          ghostMat.color.setHex(0xcbd5e1);
          ghostMat.opacity = 1.0;
          ghostMat.transparent = false;
          ghostMat.depthWrite = true;
          ghostMat.wireframe = false;
          ghostMat.needsUpdate = true;
        }
        mesh.updateWorldMatrix(true, false);
        focusBox.expandByObject(mesh);
        hasBounds = true;
      } else {
        mesh.material = ghostMat;
        ghostMat.color.setHex(0x64748b);
        ghostMat.roughness = 0.6;
        ghostMat.metalness = 0.1;
        ghostMat.opacity = 0.14;
        ghostMat.transparent = true;
        ghostMat.depthWrite = false;
        ghostMat.wireframe = false;
        ghostMat.needsUpdate = true;
      }
    }

    if (hasBounds && !focusBox.isEmpty()) {
      // Box3Helper expects world-space coords; attach to meshGroup's parent (scene) if available
      const helper = new THREE.Box3Helper(focusBox, 0xff7b00);
      helper.name = 'assembly_subtree_focus_box';
      const targetParent = this.meshGroup.parent || this.meshGroup;
      targetParent.add(helper);
      this._focusBoxHelper = helper;
    }
  }

  /**
   * Selectively highlights a single submesh (e.g. for flexbody binding inspection)
   * while maintaining ghost opacity for the rest of the vehicle.
   * @param {string|null} meshName
   */
  highlightSubmesh(meshName) {
    this.highlightedSubmesh = meshName;
    if (this.renderMode === 'shaded') return;
    if (!meshName && this.isMultiColorMode && this.customMeshColorMap) {
      this.applyPartFlexbodyColors(this.customMeshColorMap);
      return;
    }
    for (const mesh of this.allMeshes) {
      if (mesh.material) {
        if (meshName && mesh.name === meshName) {
          mesh.material.color.setHex(0x00e5ff); // Cyan highlight
          mesh.material.opacity = Math.max(0.7, this.opacity);
          mesh.material.needsUpdate = true;
        } else {
          mesh.material.color.setHex(0x8ea2b0); // Default slate ghost
          mesh.material.opacity = meshName ? this.opacity * 0.4 : this.opacity;
          mesh.material.needsUpdate = true;
        }
      }
    }
  }

  /**
   * Returns geometry statistics (vertices, triangles) for a specific submesh.
   * @param {string} meshName
   * @returns {{name: string, vertices: number, triangles: number}|null}
   */
  getSubmeshStats(meshName) {
    if (!meshName) return null;
    return this.submeshDetails.get(meshName) || null;
  }

  getSubmeshBoundingBox(meshName) {
    if (!meshName) return null;
    const low = String(meshName).trim().toLowerCase();
    const target =
      this.submeshMap.get(meshName) ||
      this.allMeshes.find((m) => (m.name || '').trim().toLowerCase() === low);
    if (!target) return null;
    this.meshGroup.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(target);
    return box.isEmpty() ? null : box;
  }

  /**
   * Finds the closest vertex on any loaded visual mesh to a given 3D world position.
   * Enables magnetic vertex snapping from JBeam nodes to visual 3D model geometry.
   *
   * @param {THREE.Vector3} worldPoint - Target point in world space
   * @param {number} [maxDistance=0.25] - Maximum search radius in meters
   * @returns {{found: boolean, point: THREE.Vector3|null, distance: number, submesh: string|null}}
   */
  findClosestVertex(worldPoint, maxDistance = 0.25) {
    if (!worldPoint || !this.allMeshes || this.allMeshes.length === 0) {
      return { found: false, point: null, distance: Infinity, submesh: null };
    }

    let closestDist = maxDistance;
    let closestPoint = null;
    let closestSubmesh = null;

    const tempV = new THREE.Vector3();
    const box = new THREE.Box3();

    for (const mesh of this.allMeshes) {
      if (!mesh || !mesh.visible || !mesh.geometry) continue;
      const posAttr = mesh.geometry.attributes?.position;
      if (!posAttr) continue;

      // Ensure world matrix and bounding box are computed
      mesh.updateWorldMatrix(true, false);
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);

      // Distance from point to bounding box; if greater than closestDist, skip entire mesh
      const boxDist = box.distanceToPoint(worldPoint);
      if (boxDist > closestDist) continue;

      const count = posAttr.count;
      for (let i = 0; i < count; i++) {
        tempV.fromBufferAttribute(posAttr, i);
        tempV.applyMatrix4(mesh.matrixWorld);

        const d = tempV.distanceTo(worldPoint);
        if (d < closestDist) {
          closestDist = d;
          closestPoint = tempV.clone();
          closestSubmesh = mesh.name;
        }
      }
    }

    if (closestPoint) {
      return {
        found: true,
        point: closestPoint,
        distance: closestDist,
        submesh: closestSubmesh
      };
    }

    return { found: false, point: null, distance: Infinity, submesh: null };
  }

  /**
   * Directly raycasts against loaded 3D visual submeshes from the camera ray,
   * snapping to the exact 3D surface point and magnetically locking to the closest
   * vertex on the hit mesh within magneticRadius.
   *
   * @param {THREE.Raycaster} raycaster
   * @param {number} [magneticRadius=0.35]
   * @returns {{found: boolean, point: THREE.Vector3|null, surfacePoint: THREE.Vector3|null, isVertex: boolean, submesh: string|null, distance: number}}
   */
  snapRayToMesh(raycaster, magneticRadius = 0.35) {
    if (!raycaster || !this.allMeshes || this.allMeshes.length === 0) {
      return {
        found: false,
        point: null,
        surfacePoint: null,
        isVertex: false,
        submesh: null,
        distance: Infinity
      };
    }

    const visibleMeshes = this.allMeshes.filter((m) => m && m.visible && m.geometry);
    if (visibleMeshes.length === 0) {
      return {
        found: false,
        point: null,
        surfacePoint: null,
        isVertex: false,
        submesh: null,
        distance: Infinity
      };
    }

    const hits = raycaster.intersectObjects(visibleMeshes, false);
    if (!hits || hits.length === 0) {
      return {
        found: false,
        point: null,
        surfacePoint: null,
        isVertex: false,
        submesh: null,
        distance: Infinity
      };
    }

    const firstHit = hits[0];
    const hitPoint = firstHit.point.clone();
    const hitMesh = firstHit.object;

    let closestVertex = null;
    let closestDist = magneticRadius;
    const tempV = new THREE.Vector3();

    // 1. Inspect the 3 vertices of the intersected triangle face
    if (firstHit.face && hitMesh.geometry?.attributes?.position) {
      const posAttr = hitMesh.geometry.attributes.position;
      const faceIndices = [firstHit.face.a, firstHit.face.b, firstHit.face.c];
      for (const idx of faceIndices) {
        tempV.fromBufferAttribute(posAttr, idx).applyMatrix4(hitMesh.matrixWorld);
        const d = tempV.distanceTo(hitPoint);
        if (d < closestDist) {
          closestDist = d;
          closestVertex = tempV.clone();
        }
      }
    }

    // 2. Search neighboring vertices on the hit mesh within magneticRadius
    if (hitMesh.geometry?.attributes?.position) {
      const posAttr = hitMesh.geometry.attributes.position;
      const count = posAttr.count;
      const step = count > 20000 ? Math.ceil(count / 20000) : 1;
      for (let i = 0; i < count; i += step) {
        tempV.fromBufferAttribute(posAttr, i).applyMatrix4(hitMesh.matrixWorld);
        const d = tempV.distanceTo(hitPoint);
        if (d < closestDist) {
          closestDist = d;
          closestVertex = tempV.clone();
        }
      }
    }

    const finalPoint = closestVertex || hitPoint;

    return {
      found: true,
      point: finalPoint,
      surfacePoint: hitPoint,
      isVertex: Boolean(closestVertex),
      submesh: hitMesh.name,
      distance: closestDist
    };
  }

  /**
   * Resets all submesh highlights back to default ghost styling.
   */
  resetHighlights() {
    this.highlightSubmesh(null);
  }

  /**
   * Cleans up all geometries, materials, and children in the mesh group.
   */
  clear() {
    while (this.flexInstanceGroup.children.length > 0) {
      this.flexInstanceGroup.remove(this.flexInstanceGroup.children[0]);
    }
    if (this.flexInstanceGroup.parent) {
      this.flexInstanceGroup.parent.remove(this.flexInstanceGroup);
    }
    this.flexInstanceMeshes = [];
    this.flexInstanceSig = '';
    while (this.meshGroup.children.length > 0) {
      const child = this.meshGroup.children[0];
      this.meshGroup.remove(child);
      child.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
        // Never dispose shared ShadingManager PBR materials; only dispose mesh-owned ghostMaterials below.
        if (node.material) node.material = null;
      });
    }
    for (const mat of this.materials) {
      mat?.dispose?.();
    }
    this.materials = [];
    this.allMeshes = [];
    this.submeshMap.clear();
    this.submeshNames = [];
    this.submeshDetails.clear();
    this.loadedModels.clear();
    this.totalVertices = 0;
    this.totalTriangles = 0;
    this.highlightedSubmesh = null;
    this.currentMesh = null;
  }

  dispose() {
    this.clear();
    if (this._worker) {
      this._worker.terminate();
      this._worker = null;
    }
  }
}

export default VisualMeshManager;
