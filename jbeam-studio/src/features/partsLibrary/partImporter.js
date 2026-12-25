/**
 * JBeam Studio - Parts Library Import & Project Tailoring Engine
 *
 * 1. Tailors donor JBeam (remaps slotType, namespaces node IDs, shifts coordinates,
 *    and detects donor-chassis mount beams that need attaching to the target mod).
 * 2. Merges only the requested flexbody submeshes into a single consolidated .dae
 *    file (COLLADA 1.4.1 XML) so the project stays clean and self-contained.
 * 3. Generates an optional headless Blender (.blend) sync script.
 */

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function round4(n) {
  const r = Math.round(Number(n) * 10000) / 10000;
  return r === 0 ? 0 : r;
}

function applyScaleAndRotationToPoint(x, y, z, cx, cy, cz, rotDeg, scale) {
  let px = (x - cx) * (Number(scale?.x) || 1);
  let py = (y - cy) * (Number(scale?.y) || 1);
  let pz = (z - cz) * (Number(scale?.z) || 1);

  const rx = ((Number(rotDeg?.x) || 0) * Math.PI) / 180;
  const ry = ((Number(rotDeg?.y) || 0) * Math.PI) / 180;
  const rz = ((Number(rotDeg?.z) || 0) * Math.PI) / 180;

  if (rx !== 0) {
    const c = Math.cos(rx),
      s = Math.sin(rx);
    const ny = py * c - pz * s;
    const nz = py * s + pz * c;
    py = ny;
    pz = nz;
  }
  if (ry !== 0) {
    const c = Math.cos(ry),
      s = Math.sin(ry);
    const nx = px * c + pz * s;
    const nz = -px * s + pz * c;
    px = nx;
    pz = nz;
  }
  if (rz !== 0) {
    const c = Math.cos(rz),
      s = Math.sin(rz);
    const nx = px * c - py * s;
    const ny = px * s + py * c;
    px = nx;
    py = ny;
  }

  return [px + cx, py + cy, pz + cz];
}

/**
 * Tailor a donor JBeam part to fit the active target mod.
 */
export function tailorPartJbeam({
  partKey,
  partData,
  newPartKey = '',
  targetSlotType = '',
  nodePrefix = 'lib_',
  offset = { x: 0, y: 0, z: 0 },
  rotation = { x: 0, y: 0, z: 0 },
  scale = { x: 1, y: 1, z: 1 }
}) {
  if (!partData || typeof partData !== 'object') {
    throw new Error('Invalid partData');
  }

  const outKey = String(newPartKey || `${nodePrefix}${partKey}`).trim() || partKey;
  const tailored = deepClone(partData);
  const dx = Number(offset?.x) || 0;
  const dy = Number(offset?.y) || 0;
  const dz = Number(offset?.z) || 0;
  const hasRot = Boolean(
    Number(rotation?.x) || 0 || Number(rotation?.y) || 0 || Number(rotation?.z) || 0
  );
  const hasScale = Boolean(
    Number(scale?.x ?? 1) !== 1 || Number(scale?.y ?? 1) !== 1 || Number(scale?.z ?? 1) !== 1
  );
  const prefix = String(nodePrefix || '');

  if (targetSlotType && String(targetSlotType).trim()) {
    tailored.slotType = String(targetSlotType).trim();
  }

  // Compute node centroid when rotation or scale is non-identity
  let cx = 0,
    cy = 0,
    cz = 0;
  if ((hasRot || hasScale) && Array.isArray(tailored.nodes) && tailored.nodes.length > 1) {
    let count = 0;
    for (let i = 1; i < tailored.nodes.length; i++) {
      const row = tailored.nodes[i];
      if (
        Array.isArray(row) &&
        typeof row[0] === 'string' &&
        typeof row[1] === 'number' &&
        typeof row[2] === 'number' &&
        typeof row[3] === 'number'
      ) {
        cx += row[1];
        cy += row[2];
        cz += row[3];
        count++;
      }
    }
    if (count > 0) {
      cx /= count;
      cy /= count;
      cz /= count;
    }
  }

  // 1. Collect defined node IDs and transform coordinates
  const definedNodes = new Set();
  if (Array.isArray(tailored.nodes) && tailored.nodes.length > 1) {
    for (let i = 1; i < tailored.nodes.length; i++) {
      const row = tailored.nodes[i];
      if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
      const origId = row[0];
      definedNodes.add(origId);
      row[0] = `${prefix}${origId}`;
      if (typeof row[1] === 'number' && typeof row[2] === 'number' && typeof row[3] === 'number') {
        let [nx, ny, nz] = [row[1], row[2], row[3]];
        if (hasRot || hasScale) {
          [nx, ny, nz] = applyScaleAndRotationToPoint(nx, ny, nz, cx, cy, cz, rotation, scale);
        }
        row[1] = round4(nx + dx);
        row[2] = round4(ny + dy);
        row[3] = round4(nz + dz);
      }
    }
  }

  // Helper to remap node references and track external/donor-chassis mounts
  const brokenMounts = new Set();
  const remapNodeRef = (id) => {
    if (typeof id !== 'string') return id;
    if (definedNodes.has(id)) return `${prefix}${id}`;
    brokenMounts.add(id);
    return id;
  };

  // 2. Remap beams
  if (Array.isArray(tailored.beams) && tailored.beams.length > 1) {
    for (let i = 1; i < tailored.beams.length; i++) {
      const row = tailored.beams[i];
      if (!Array.isArray(row) || row.length < 2) continue;
      row[0] = remapNodeRef(row[0]);
      row[1] = remapNodeRef(row[1]);
    }
  }

  // 3. Remap triangles & quads
  for (const section of ['triangles', 'quads']) {
    const arity = section === 'triangles' ? 3 : 4;
    if (Array.isArray(tailored[section]) && tailored[section].length > 1) {
      for (let i = 1; i < tailored[section].length; i++) {
        const row = tailored[section][i];
        if (!Array.isArray(row) || row.length < arity) continue;
        for (let k = 0; k < arity; k++) {
          row[k] = remapNodeRef(row[k]);
        }
      }
    }
  }

  // 4. Remap hydros & refNodes if present
  if (Array.isArray(tailored.hydros) && tailored.hydros.length > 1) {
    for (let i = 1; i < tailored.hydros.length; i++) {
      const row = tailored.hydros[i];
      if (Array.isArray(row) && row.length >= 2) {
        row[0] = remapNodeRef(row[0]);
        row[1] = remapNodeRef(row[1]);
      }
    }
  }

  if (Array.isArray(tailored.refNodes) && tailored.refNodes.length > 1) {
    for (let i = 1; i < tailored.refNodes.length; i++) {
      const row = tailored.refNodes[i];
      if (Array.isArray(row)) {
        for (let k = 0; k < row.length; k++) {
          if (typeof row[k] === 'string') row[k] = remapNodeRef(row[k]);
        }
      }
    }
  }

  // 5. Apply flexbody pos offset if no custom baked DAE offset was used
  // (Note: when merging into consolidated DAE we bake offset into <translate>, so flexbody stays at [0,0,0])

  const wrapped = { [outKey]: tailored };
  const jbeamText = JSON.stringify(wrapped, null, 2);

  return {
    partKey: outKey,
    tailoredPart: tailored,
    jbeamText,
    brokenMounts: [...brokenMounts],
    pivot: { x: round4(cx), y: round4(cy), z: round4(cz) },
    stats: {
      nodes: definedNodes.size,
      brokenMountCount: brokenMounts.size
    }
  };
}

/**
 * Tailor a multi-part donor subtree (e.g. Engine + Transmission + Intake) into a
 * self-contained, non-breaking subsystem JBeam object with namespaced node IDs
 * and internal child slotTypes.
 */
export function tailorSubtreeJbeam({
  rootPartKey,
  subtreeParts = {},
  newPartKey = '',
  targetSlotType = '',
  subtreePrefix = 'lib_',
  nodePrefix = 'lib_',
  offset = { x: 0, y: 0, z: 0 },
  rotation = { x: 0, y: 0, z: 0 },
  scale = { x: 1, y: 1, z: 1 },
  includePartKeys = null,
  slotTypeOverrides = {}
}) {
  const rootOrig = subtreeParts?.[rootPartKey];
  if (!rootOrig || typeof rootOrig !== 'object') {
    throw new Error('Invalid root part in subtreeParts');
  }

  const prefix = String(nodePrefix || '');
  const sPrefix = String(subtreePrefix || prefix || 'lib_');
  const outRootKey = String(newPartKey || `${sPrefix}${rootPartKey}`).trim() || rootPartKey;

  const includedSet = new Set(
    Array.isArray(includePartKeys) && includePartKeys.length > 0
      ? [rootPartKey, ...includePartKeys]
      : Object.keys(subtreeParts)
  );

  // Build partKey and slotType remap tables for all included parts
  const partKeyMap = new Map();
  const slotTypeMap = new Map();
  for (const origKey of includedSet) {
    const pObj = subtreeParts[origKey];
    if (!pObj || typeof pObj !== 'object') continue;
    if (origKey === rootPartKey) {
      partKeyMap.set(origKey, outRootKey);
    } else {
      partKeyMap.set(origKey, `${sPrefix}${origKey}`);
      const origSlotType = typeof pObj.slotType === 'string' ? pObj.slotType.trim() : '';
      if (origSlotType && !slotTypeMap.has(origSlotType)) {
        slotTypeMap.set(
          origSlotType,
          slotTypeOverrides?.[origSlotType] || `${sPrefix}${origSlotType}`
        );
      }
    }
  }

  const dx = Number(offset?.x) || 0;
  const dy = Number(offset?.y) || 0;
  const dz = Number(offset?.z) || 0;
  const hasRot = Boolean(Number(rotation?.x) || Number(rotation?.y) || Number(rotation?.z));
  const hasScale = Boolean(
    Number(scale?.x ?? 1) !== 1 || Number(scale?.y ?? 1) !== 1 || Number(scale?.z ?? 1) !== 1
  );

  // Shared centroid across all included parts in the subtree
  let cx = 0;
  let cy = 0;
  let cz = 0;
  if (hasRot || hasScale) {
    let count = 0;
    for (const origKey of includedSet) {
      const nodes = subtreeParts[origKey]?.nodes;
      if (!Array.isArray(nodes) || nodes.length <= 1) continue;
      for (let i = 1; i < nodes.length; i++) {
        const row = nodes[i];
        if (
          Array.isArray(row) &&
          typeof row[0] === 'string' &&
          typeof row[1] === 'number' &&
          typeof row[2] === 'number' &&
          typeof row[3] === 'number'
        ) {
          cx += row[1];
          cy += row[2];
          cz += row[3];
          count++;
        }
      }
    }
    if (count > 0) {
      cx /= count;
      cy /= count;
      cz /= count;
    }
  }

  // Pass 1: Collect all defined node IDs across the entire subtree
  const definedNodes = new Set();
  for (const origKey of includedSet) {
    const nodes = subtreeParts[origKey]?.nodes;
    if (!Array.isArray(nodes) || nodes.length <= 1) continue;
    for (let i = 1; i < nodes.length; i++) {
      const row = nodes[i];
      if (Array.isArray(row) && typeof row[0] === 'string') {
        definedNodes.add(row[0]);
      }
    }
  }

  const brokenMounts = new Set();
  const remapNodeRef = (id) => {
    if (typeof id !== 'string') return id;
    if (definedNodes.has(id)) return `${prefix}${id}`;
    brokenMounts.add(id);
    return id;
  };

  const outBundle = {};
  for (const origKey of includedSet) {
    const origObj = subtreeParts[origKey];
    if (!origObj || typeof origObj !== 'object') continue;
    const tailored = deepClone(origObj);
    const outKey = partKeyMap.get(origKey) || origKey;

    if (origKey === rootPartKey) {
      if (targetSlotType && String(targetSlotType).trim()) {
        tailored.slotType = String(targetSlotType).trim();
      }
    } else if (typeof tailored.slotType === 'string' && slotTypeMap.has(tailored.slotType.trim())) {
      tailored.slotType = slotTypeMap.get(tailored.slotType.trim());
    }

    // Rewrite slots / slots2 child references to keep internal hierarchy intact
    if (Array.isArray(tailored.slots) && tailored.slots.length > 1) {
      for (let i = 1; i < tailored.slots.length; i++) {
        const row = tailored.slots[i];
        if (!Array.isArray(row)) continue;
        if (typeof row[0] === 'string' && slotTypeMap.has(row[0].trim())) {
          row[0] = slotTypeMap.get(row[0].trim());
        }
        if (typeof row[1] === 'string') {
          const defKey = row[1].trim();
          if (partKeyMap.has(defKey)) row[1] = partKeyMap.get(defKey);
          else if (defKey && defKey !== 'none') row[1] = '';
        }
      }
    }
    if (Array.isArray(tailored.slots2) && tailored.slots2.length > 1) {
      for (let i = 1; i < tailored.slots2.length; i++) {
        const row = tailored.slots2[i];
        if (!Array.isArray(row)) continue;
        if (typeof row[0] === 'string' && slotTypeMap.has(row[0].trim())) {
          row[0] = slotTypeMap.get(row[0].trim());
        }
        if (Array.isArray(row[1])) {
          row[1] = row[1].map((t) =>
            typeof t === 'string' && slotTypeMap.has(t.trim()) ? slotTypeMap.get(t.trim()) : t
          );
        }
        if (typeof row[3] === 'string') {
          const defKey = row[3].trim();
          if (partKeyMap.has(defKey)) row[3] = partKeyMap.get(defKey);
          else if (defKey && defKey !== 'none') row[3] = '';
        }
      }
    }

    // Transform & prefix nodes
    if (Array.isArray(tailored.nodes) && tailored.nodes.length > 1) {
      for (let i = 1; i < tailored.nodes.length; i++) {
        const row = tailored.nodes[i];
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        row[0] = `${prefix}${row[0]}`;
        if (
          typeof row[1] === 'number' &&
          typeof row[2] === 'number' &&
          typeof row[3] === 'number'
        ) {
          let [nx, ny, nz] = [row[1], row[2], row[3]];
          if (hasRot || hasScale) {
            [nx, ny, nz] = applyScaleAndRotationToPoint(nx, ny, nz, cx, cy, cz, rotation, scale);
          }
          row[1] = round4(nx + dx);
          row[2] = round4(ny + dy);
          row[3] = round4(nz + dz);
        }
      }
    }

    // Remap beams, triangles, quads, hydros, refNodes
    if (Array.isArray(tailored.beams) && tailored.beams.length > 1) {
      for (let i = 1; i < tailored.beams.length; i++) {
        const row = tailored.beams[i];
        if (!Array.isArray(row) || row.length < 2) continue;
        row[0] = remapNodeRef(row[0]);
        row[1] = remapNodeRef(row[1]);
      }
    }
    for (const section of ['triangles', 'quads']) {
      const arity = section === 'triangles' ? 3 : 4;
      if (Array.isArray(tailored[section]) && tailored[section].length > 1) {
        for (let i = 1; i < tailored[section].length; i++) {
          const row = tailored[section][i];
          if (!Array.isArray(row) || row.length < arity) continue;
          for (let k = 0; k < arity; k++) {
            row[k] = remapNodeRef(row[k]);
          }
        }
      }
    }
    if (Array.isArray(tailored.hydros) && tailored.hydros.length > 1) {
      for (let i = 1; i < tailored.hydros.length; i++) {
        const row = tailored.hydros[i];
        if (Array.isArray(row) && row.length >= 2) {
          row[0] = remapNodeRef(row[0]);
          row[1] = remapNodeRef(row[1]);
        }
      }
    }
    if (Array.isArray(tailored.refNodes) && tailored.refNodes.length > 1) {
      for (let i = 1; i < tailored.refNodes.length; i++) {
        const row = tailored.refNodes[i];
        if (Array.isArray(row)) {
          for (let k = 0; k < row.length; k++) {
            if (typeof row[k] === 'string') row[k] = remapNodeRef(row[k]);
          }
        }
      }
    }

    outBundle[outKey] = tailored;
  }

  return {
    rootPartKey: outRootKey,
    partKeys: Object.keys(outBundle),
    tailoredParts: outBundle,
    jbeamText: JSON.stringify(outBundle, null, 2),
    brokenMounts: [...brokenMounts],
    slotRemapTable: Object.fromEntries(slotTypeMap),
    pivot: { x: round4(cx), y: round4(cy), z: round4(cz) },
    stats: {
      parts: Object.keys(outBundle).length,
      nodes: definedNodes.size,
      brokenMountCount: brokenMounts.size
    }
  };
}

/**
 * Prepare donor materials.json entries and texture files for bundling into the active mod.
 */
export function bundleDonorMaterialsAndTextures({
  matchedMaterials = {},
  textures = {},
  existingMaterials = {}
}) {
  const merged = { ...(existingMaterials || {}) };
  const texFiles = [];
  const texLookup = new Map();

  for (const [origTexPath, texInfo] of Object.entries(textures || {})) {
    if (!texInfo?.base64 || !texInfo?.fileName) continue;
    const relPath = `textures/${texInfo.fileName}`;
    texFiles.push({ relPath, base64: texInfo.base64 });
    texLookup.set(origTexPath.toLowerCase(), relPath);
    texLookup.set(texInfo.fileName.toLowerCase(), relPath);
  }

  const rewriteMapPath = (val) => {
    if (typeof val !== 'string' || !val.trim()) return val;
    const clean = val.trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    const base = clean.split('/').pop();
    return texLookup.get(clean) || texLookup.get(base) || val;
  };

  let addedMaterials = 0;
  for (const [matKey, matDef] of Object.entries(matchedMaterials || {})) {
    if (!matDef || typeof matDef !== 'object') continue;
    const outKey = matDef.name || matKey;
    if (merged[outKey]) continue; // preserve existing mod material if already defined
    const cloned = deepClone(matDef);
    if (Array.isArray(cloned.Stages)) {
      for (const st of cloned.Stages) {
        if (!st || typeof st !== 'object') continue;
        for (const k of [
          'baseColorMap',
          'diffuseMap',
          'colorMap',
          'normalMap',
          'roughnessMap',
          'metallicMap',
          'ambientOcclusionMap',
          'opacityMap',
          'colorPaletteMap'
        ]) {
          if (typeof st[k] === 'string') st[k] = rewriteMapPath(st[k]);
        }
      }
    }
    merged[outKey] = cloned;
    addedMaterials++;
  }

  return {
    materialsJsonText: JSON.stringify(merged, null, 2),
    textureFiles: texFiles,
    addedMaterials
  };
}

/**
 * Extract top-level XML child blocks matching `<tagName ... id="...">...</tagName>`.
 */
function extractXmlBlocksByTag(xmlText, tagName) {
  const blocks = [];
  const openRe = new RegExp(`<${tagName}\\b[^>]*>`, 'g');
  let match;
  while ((match = openRe.exec(xmlText)) !== null) {
    const start = match.index;
    const openTag = match[0];
    if (openTag.endsWith('/>')) {
      blocks.push({ full: openTag, attrs: openTag });
      continue;
    }
    const closeTag = `</${tagName}>`;
    let depth = 1;
    let cursor = start + openTag.length;
    while (depth > 0 && cursor < xmlText.length) {
      const nextOpen = xmlText.indexOf(`<${tagName}`, cursor);
      const nextClose = xmlText.indexOf(closeTag, cursor);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        cursor = nextOpen + tagName.length + 1;
      } else {
        depth--;
        cursor = nextClose + closeTag.length;
      }
    }
    if (depth === 0) {
      blocks.push({ full: xmlText.slice(start, cursor), attrs: openTag });
    }
  }
  return blocks;
}

function getAttr(tagStr, attrName) {
  const m = tagStr.match(new RegExp(`${attrName}="([^"]*)"`, 'i'));
  return m ? m[1] : '';
}

function createEmptyColladaDoc() {
  return `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset>
    <contributor>
      <authoring_tool>JBeam Studio Parts Library</authoring_tool>
    </contributor>
    <unit name="meter" meter="1"/>
    <up_axis>Z_UP</up_axis>
  </asset>
  <library_images>
  </library_images>
  <library_effects>
  </library_effects>
  <library_materials>
  </library_materials>
  <library_geometries>
  </library_geometries>
  <library_visual_scenes>
    <visual_scene id="Scene" name="Scene">
    </visual_scene>
  </library_visual_scenes>
  <scene>
    <instance_visual_scene url="#Scene"/>
  </scene>
</COLLADA>`;
}

function insertIntoLibrarySection(docXml, closingTag, snippet) {
  if (!snippet || !docXml.includes(closingTag)) return docXml;
  const idx = docXml.lastIndexOf(closingTag);
  return `${docXml.slice(0, idx)}    ${snippet}\n  ${docXml.slice(idx)}`;
}

/**
 * Merge only the specified mesh nodes & their geometries/materials/effects/images
 * from a donor .dae into an existing consolidated .dae (or create a new one).
 */
export function mergeSubmeshesIntoConsolidatedDae(
  existingDaeXml,
  donorDaeXml,
  targetMeshNames = [],
  offset = { x: 0, y: 0, z: 0 },
  rotation = { x: 0, y: 0, z: 0 },
  scale = { x: 1, y: 1, z: 1 },
  pivot = { x: 0, y: 0, z: 0 }
) {
  let baseDoc =
    existingDaeXml && existingDaeXml.includes('<COLLADA')
      ? existingDaeXml
      : createEmptyColladaDoc();

  if (!donorDaeXml) return baseDoc;

  const wanted = new Set(
    (targetMeshNames || []).map((n) => String(n).toLowerCase()).filter(Boolean)
  );

  // Find matching <node> elements in donor <library_visual_scenes>
  const visualSceneStart = donorDaeXml.indexOf('<library_visual_scenes');
  const visualSceneEnd = donorDaeXml.indexOf('</library_visual_scenes>');
  const vsSlice =
    visualSceneStart !== -1 && visualSceneEnd !== -1
      ? donorDaeXml.slice(visualSceneStart, visualSceneEnd)
      : '';

  const donorNodes = extractXmlBlocksByTag(vsSlice, 'node');
  const matchedNodes = donorNodes.filter((n) => {
    const idLow = getAttr(n.attrs, 'id').toLowerCase();
    const nameLow = getAttr(n.attrs, 'name').toLowerCase();
    if (wanted.size === 0) return n.full.includes('<instance_geometry');
    return (
      wanted.has(idLow) ||
      wanted.has(nameLow) ||
      [...wanted].some((w) => idLow.includes(w) || nameLow.includes(w))
    );
  });

  if (matchedNodes.length === 0) return baseDoc;

  const neededGeoIds = new Set();
  const neededMatIds = new Set();

  const dx = round4(offset?.x || 0);
  const dy = round4(offset?.y || 0);
  const dz = round4(offset?.z || 0);

  for (const node of matchedNodes) {
    const geoMatches = [...node.full.matchAll(/<instance_geometry[^>]*url="#([^"]+)"/g)];
    for (const gm of geoMatches) neededGeoIds.add(gm[1]);
    const matMatches = [...node.full.matchAll(/<instance_material[^>]*target="#([^"]+)"/g)];
    for (const mm of matMatches) neededMatIds.add(mm[1]);

    const nodeId = getAttr(node.attrs, 'id') || getAttr(node.attrs, 'name');
    if (nodeId && baseDoc.includes(`id="${nodeId}"`)) continue;

    const donorUpMatch = donorDaeXml.match(/<up_axis>([^<]+)<\/up_axis>/i);
    const donorIsYup = donorUpMatch && donorUpMatch[1].trim().toUpperCase() === 'Y_UP';

    const dx = round4(offset?.x || 0);
    const dy = round4(offset?.y || 0);
    const dz = round4(offset?.z || 0);
    const rx = round4(rotation?.x || 0);
    const ry = round4(rotation?.y || 0);
    const rz = round4(rotation?.z || 0);
    const sx = round4(scale?.x ?? 1);
    const sy = round4(scale?.y ?? 1);
    const sz = round4(scale?.z ?? 1);
    const px = round4(pivot?.x || 0);
    const py = round4(pivot?.y || 0);
    const pz = round4(pivot?.z || 0);

    const hasRotOrScale = rx !== 0 || ry !== 0 || rz !== 0 || sx !== 1 || sy !== 1 || sz !== 1;
    const hasOffset = dx !== 0 || dy !== 0 || dz !== 0;

    let nodeXml = node.full;
    if (donorIsYup) {
      nodeXml = `<node id="${nodeId || 'donor'}_yup" name="${nodeId || 'donor'}_yup">\n      <rotate sid="yup_to_zup">1 0 0 90</rotate>\n      ${nodeXml}\n    </node>`;
    }

    if (hasOffset || hasRotOrScale) {
      const transformTags = [];
      if (hasOffset) {
        transformTags.push(`<translate sid="library_offset">${dx} ${dy} ${dz}</translate>`);
      }
      if (hasRotOrScale) {
        if (px !== 0 || py !== 0 || pz !== 0) {
          transformTags.push(`<translate sid="library_pivot_in">${px} ${py} ${pz}</translate>`);
        }
        if (rz !== 0) transformTags.push(`<rotate sid="library_rotZ">0 0 1 ${rz}</rotate>`);
        if (ry !== 0) transformTags.push(`<rotate sid="library_rotY">0 1 0 ${ry}</rotate>`);
        if (rx !== 0) transformTags.push(`<rotate sid="library_rotX">1 0 0 ${rx}</rotate>`);
        if (sx !== 1 || sy !== 1 || sz !== 1) {
          transformTags.push(`<scale sid="library_scale">${sx} ${sy} ${sz}</scale>`);
        }
        if (px !== 0 || py !== 0 || pz !== 0) {
          transformTags.push(`<translate sid="library_pivot_out">${-px} ${-py} ${-pz}</translate>`);
        }
      }
      nodeXml = `<node id="${nodeId || 'donor'}_xform" name="${nodeId || 'donor'}_xform">\n      ${transformTags.join('\n      ')}\n      ${nodeXml}\n    </node>`;
    }
    baseDoc = insertIntoLibrarySection(baseDoc, '</visual_scene>', nodeXml);
  }

  // Copy referenced geometries
  const donorGeos = extractXmlBlocksByTag(donorDaeXml, 'geometry');
  for (const geo of donorGeos) {
    const gid = getAttr(geo.attrs, 'id');
    if (neededGeoIds.has(gid) && !baseDoc.includes(`id="${gid}"`)) {
      baseDoc = insertIntoLibrarySection(baseDoc, '</library_geometries>', geo.full);
    }
  }

  // Copy referenced materials & their effects
  const neededEffectIds = new Set();
  const donorMats = extractXmlBlocksByTag(donorDaeXml, 'material');
  for (const mat of donorMats) {
    const mid = getAttr(mat.attrs, 'id');
    if (neededMatIds.has(mid)) {
      const effMatch = mat.full.match(/<instance_effect[^>]*url="#([^"]+)"/);
      if (effMatch) neededEffectIds.add(effMatch[1]);
      if (!baseDoc.includes(`id="${mid}"`)) {
        baseDoc = insertIntoLibrarySection(baseDoc, '</library_materials>', mat.full);
      }
    }
  }

  const donorEffects = extractXmlBlocksByTag(donorDaeXml, 'effect');
  for (const eff of donorEffects) {
    const eid = getAttr(eff.attrs, 'id');
    if (neededEffectIds.has(eid) && !baseDoc.includes(`id="${eid}"`)) {
      baseDoc = insertIntoLibrarySection(baseDoc, '</library_effects>', eff.full);
    }
  }

  return baseDoc;
}

/**
 * Generate a headless Blender Python script to append the extracted .dae part
 * into an existing .blend file under a clean Parts_Library collection.
 */
export function generateBlenderSyncScript({
  daePath,
  blendPath,
  collectionName = 'Parts_Library'
}) {
  const safeDae = String(daePath || '').replace(/\\/g, '/');
  const safeBlend = String(blendPath || '').replace(/\\/g, '/');
  return `# Run headless: blender -b "${safeBlend}" --python sync_part.py
import bpy

bpy.ops.wm.open_mainfile(filepath=r"${safeBlend}")
before = set(bpy.data.objects)
bpy.ops.wm.collada_import(filepath=r"${safeDae}")
imported = [obj for obj in bpy.data.objects if obj not in before]

col = bpy.data.collections.get("${collectionName}")
if col is None:
    col = bpy.data.collections.new("${collectionName}")
    bpy.context.scene.collection.children.link(col)

for obj in imported:
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)

bpy.ops.wm.save_mainfile()
print(f"Synced {len(imported)} objects into ${collectionName}")
`;
}
