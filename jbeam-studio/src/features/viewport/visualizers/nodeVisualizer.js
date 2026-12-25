/*
  Three.js Node & Billboard Label Visualizers for JBeam Structures.
*/
import * as THREE from 'three';
import { beamngToThree } from '../coordinateUtils.js';
import { SELECTION_COLOR, NODE_DEFAULT_COLOR } from '../../../domain/jbeam/constants.js';
import {
  extractNodeCoords,
  resolveBaseNodeType,
  resolveNodeType
} from '../../../domain/jbeam/elementUtils.js';

// Shared high-DPI 2D disc texture & SpriteMaterial pool (2 triangles per node instead of 512)
let cachedNodeDiscTexture = null;
const cachedNodeSpriteMats = new Map();

function getNodeDiscTexture() {
  if (cachedNodeDiscTexture) return cachedNodeDiscTexture;
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 5;

  ctx.clearRect(0, 0, size, size);
  // Crisp 2D circle with slightly thicker dark-slate border matching the editor theme
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.stroke();

  // Subtle thin outer rim so dark circles remain distinct on dark backgrounds
  ctx.beginPath();
  ctx.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex._isSharedShadingTex = true; // Prevent disposeUtils from nulling out shared node disc texture
  cachedNodeDiscTexture = tex;
  return tex;
}

export function getNodeSpriteMaterial(colorHex, opacity = 1.0, depthWrite = true) {
  const key = `${colorHex}|${opacity}|${depthWrite ? 1 : 0}`;
  let mat = cachedNodeSpriteMats.get(key);
  if (!mat) {
    mat = new THREE.SpriteMaterial({
      map: getNodeDiscTexture(),
      color: colorHex,
      transparent: true,
      opacity,
      alphaTest: 0.12,
      depthWrite
    });
    mat._isSharedShadingMat = true; // Prevent disposeUtils from disposing pooled SpriteMaterial
    cachedNodeSpriteMats.set(key, mat);
  }
  return mat;
}

export function buildNodesGroup(
  nodesDict,
  selectedNodeId = null,
  colorMode = 'type',
  highlightedNodeIds = null,
  multiSelectedNodeIds = null,
  nonActiveStyle = 'ghost',
  typeFilters = null,
  options = {}
) {
  const group = new THREE.Group();
  group.name = 'jbeam_nodes_group';

  if (!nodesDict || typeof nodesDict !== 'object') return group;

  const focusConnected = options?.focusConnected;
  const isFocusActive = Boolean(focusConnected?.enabled);
  const multiPartFocusNodeIds =
    options?.multiPartFocusNodeIds instanceof Set ? options.multiPartFocusNodeIds : null;
  const clashNodeIds = options?.clashNodeIds instanceof Set ? options.clashNodeIds : null;
  const isMultiPartSubduedMode =
    nonActiveStyle === 'mountPoints' || nonActiveStyle === 'crossBeams';

  const nodeShapeMode = options?.nodeShapeMode || '2d';
  const use2DSprites = nodeShapeMode === '2d' && typeof document !== 'undefined';
  const sphereGeometry =
    nodeShapeMode === '3d'
      ? new THREE.SphereGeometry(0.033, 16, 16)
      : new THREE.SphereGeometry(0.033, 6, 4);
  const nodeScale = Number(options?.nodeScale) > 0 ? Number(options.nodeScale) : 1.0;
  const nodeShapeGeometries =
    nodeShapeMode === '3d'
      ? {
          collisionOnly: sphereGeometry,
          selfCollision: new THREE.OctahedronGeometry(0.038, 0),
          nonCollidable: new THREE.BoxGeometry(0.042, 0.042, 0.042),
          wheelHub: (() => {
            const g = new THREE.CylinderGeometry(0.034, 0.034, 0.044, 6);
            g.rotateZ(Math.PI / 2);
            return g;
          })(),
          mount: new THREE.TetrahedronGeometry(0.042, 0),
          fixed: new THREE.BoxGeometry(0.052, 0.052, 0.052)
        }
      : null;
  const defaultMaterial = new THREE.MeshStandardMaterial({
    color: NODE_DEFAULT_COLOR,
    roughness: 0.28,
    metalness: 0.15,
    emissive: 0x1a202c,
    emissiveIntensity: 0.25
  });
  const selectedMaterial = new THREE.MeshStandardMaterial({
    color: SELECTION_COLOR,
    emissive: 0xffa000,
    emissiveIntensity: 0.22,
    roughness: 0.25,
    metalness: 0.1
  });
  const neighborMaterial = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, // Electric Sky Blue for connected 1-hop neighbor nodes
    emissive: 0x0284c7,
    emissiveIntensity: 0.25,
    roughness: 0.25,
    metalness: 0.3
  });
  const dimmedNodeMaterial = new THREE.MeshStandardMaterial({
    color: 0x475569, // Slate gray
    roughness: 0.8,
    metalness: 0.1,
    transparent: true,
    opacity: 0.14,
    depthWrite: false
  });
  const highlightedMaterial = new THREE.MeshStandardMaterial({
    color: 0x00e5ff, // Bright radiant cyan for active flexbody driver nodes
    emissive: 0x00b4d8,
    emissiveIntensity: 0.28,
    roughness: 0.25,
    metalness: 0.2
  });
  const fixedMaterial = new THREE.MeshStandardMaterial({
    color: 0xff0033, // High-contrast Alert Red for fixed nodes
    roughness: 0.3,
    metalness: 0.2
  });

  const partMaterials = {};
  const massMaterials = new Map();
  const typeMaterials = new Map();

  // If mass heatmap mode is active, precompute min/max node weights
  let minWeight = Infinity;
  let maxWeight = -Infinity;
  const isMassMode = colorMode === 'mass' || colorMode === 'massHeatmap';
  const isTypeMode = colorMode === 'type';

  if (isMassMode) {
    const nodeKeys = Object.keys(nodesDict).filter((k) => k !== '__meta');
    for (const key of nodeKeys) {
      const node = nodesDict[key];
      const w = Number(node?.nodeWeight) || 5.0;
      if (w < minWeight) minWeight = w;
      if (w > maxWeight) maxWeight = w;
    }
    if (minWeight === Infinity) minWeight = 5.0;
    if (maxWeight === -Infinity) maxWeight = 5.0;
    if (maxWeight <= minWeight) maxWeight = minWeight + 1.0;
  }

  // Thermal Turbo/Jet Color Gradient Helper: t in [0, 1]
  const getMassHeatmapColor = (weight) => {
    const t = Math.max(0, Math.min(1, (weight - minWeight) / (maxWeight - minWeight)));
    const color = new THREE.Color();
    if (t < 0.25) {
      // Blue -> Cyan
      const factor = t / 0.25;
      color.setRGB(0, 0.5 * factor, 1);
    } else if (t < 0.5) {
      // Cyan -> Green
      const factor = (t - 0.25) / 0.25;
      color.setRGB(0, 0.5 + 0.5 * factor, 1 - factor);
    } else if (t < 0.75) {
      // Green -> Yellow
      const factor = (t - 0.5) / 0.25;
      color.setRGB(factor, 1, 0);
    } else {
      // Yellow -> Red
      const factor = (t - 0.75) / 0.25;
      color.setRGB(1, 1 - factor, 0);
    }
    return color;
  };

  const multiSet =
    multiSelectedNodeIds instanceof Set
      ? multiSelectedNodeIds
      : new Set(
          Array.isArray(multiSelectedNodeIds)
            ? multiSelectedNodeIds
            : Array.isArray(selectedNodeId)
              ? selectedNodeId
              : []
        );

  const nodeKeys = Object.keys(nodesDict).filter((k) => k !== '__meta');
  for (const key of nodeKeys) {
    const node = nodesDict[key];
    if (!node || typeof node !== 'object') continue;

    const nodeId = node.id || node.name || key;
    const [px, py, pz] = extractNodeCoords(node);
    const worldPos = beamngToThree(px, py, pz);
    const isPrimarySelected =
      typeof selectedNodeId === 'string' &&
      (selectedNodeId === nodeId ||
        selectedNodeId === key ||
        selectedNodeId === `${node.__partName}_${nodeId}` ||
        (node.__partName && selectedNodeId.replace(`${node.__partName}_`, '') === nodeId));
    const isMultiSelected =
      multiSet.has(nodeId) ||
      multiSet.has(key) ||
      (node.__partName &&
        (multiSet.has(`${node.__partName}_${nodeId}`) ||
          Array.from(multiSet).some((id) => id.replace(`${node.__partName}_`, '') === nodeId)));
    const isSelected = isPrimarySelected || isMultiSelected;
    const isHighlighted =
      highlightedNodeIds &&
      (highlightedNodeIds instanceof Set
        ? highlightedNodeIds.has(nodeId)
        : Array.isArray(highlightedNodeIds)
          ? highlightedNodeIds.includes(nodeId)
          : false);
    const isFixed = node.fixed === true;
    const isNonActive = node.__isNonActive === true;

    const isNeighbor =
      isFocusActive &&
      (focusConnected.neighborNodeIds.has(nodeId) ||
        focusConnected.neighborNodeIds.has(key) ||
        (node.__partName &&
          (focusConnected.neighborNodeIds.has(`${node.__partName}_${nodeId}`) ||
            Array.from(focusConnected.neighborNodeIds).some(
              (id) => id.replace(`${node.__partName}_`, '') === nodeId
            ))));

    const isExternalNode = Boolean(node?.__isExternal === true || node?.__isNonActive === true);
    const resolvedNodeType = resolveNodeType(node, nodeId);
    const baseNodeType = isExternalNode ? resolveBaseNodeType(node, nodeId) : resolvedNodeType;
    if (
      typeFilters?.nodes &&
      (typeFilters.nodes[resolvedNodeType] === false ||
        (isExternalNode && typeFilters.nodes[baseNodeType] === false))
    ) {
      continue;
    }

    const isClashNode = Boolean(
      clashNodeIds && !isNonActive && (clashNodeIds.has(nodeId) || clashNodeIds.has(key))
    );
    const isMultiPartHighlighted = Boolean(
      isMultiPartSubduedMode &&
      multiPartFocusNodeIds &&
      (multiPartFocusNodeIds.has(key) ||
        multiPartFocusNodeIds.has(nodeId) ||
        (node.__partName && multiPartFocusNodeIds.has(`${node.__partName}_${nodeId}`)))
    );

    let nodeMaterial = defaultMaterial;
    if (isSelected) {
      nodeMaterial = selectedMaterial;
    } else if (isClashNode) {
      if (!partMaterials.__clashRed) {
        partMaterials.__clashRed = new THREE.MeshStandardMaterial({
          color: 0xf43f5e,
          emissive: 0xe11d48,
          emissiveIntensity: 0.75,
          roughness: 0.25,
          metalness: 0.2
        });
      }
      nodeMaterial = partMaterials.__clashRed;
    } else if (isNeighbor) {
      nodeMaterial = neighborMaterial;
    } else if (isFocusActive) {
      nodeMaterial = dimmedNodeMaterial;
    } else if (isMultiPartHighlighted) {
      const mpKey = nonActiveStyle === 'crossBeams' ? '__mpCrossFocus' : '__mpMountFocus';
      if (!partMaterials[mpKey]) {
        partMaterials[mpKey] = new THREE.MeshStandardMaterial({
          color: nonActiveStyle === 'crossBeams' ? 0xffd600 : 0x00e676,
          emissive: nonActiveStyle === 'crossBeams' ? 0xb45309 : 0x059669,
          emissiveIntensity: 0.65,
          roughness: 0.2,
          metalness: 0.25
        });
      }
      nodeMaterial = partMaterials[mpKey];
    } else if (isMultiPartSubduedMode) {
      if (!partMaterials.__mpDimmed) {
        partMaterials.__mpDimmed = new THREE.MeshStandardMaterial({
          color: 0x475569,
          roughness: 0.8,
          metalness: 0.1,
          transparent: true,
          opacity: 0.16,
          depthWrite: false
        });
      }
      nodeMaterial = partMaterials.__mpDimmed;
    } else if (isHighlighted) {
      nodeMaterial = highlightedMaterial;
    } else if (isMassMode) {
      const weight = Number(node.nodeWeight) || 5.0;
      const weightBucket = Math.round(weight * 10) / 10;
      if (!massMaterials.has(weightBucket)) {
        massMaterials.set(
          weightBucket,
          new THREE.MeshStandardMaterial({
            color: getMassHeatmapColor(weightBucket),
            roughness: 0.35,
            metalness: 0.2
          })
        );
      }
      nodeMaterial = massMaterials.get(weightBucket);
    } else if (colorMode === 'type') {
      // Differentiate Node Physics Types with distinct non-overlapping colors.
      // External/non-active nodes keep their underlying physics type color and receive a violet diamond cage.
      if (baseNodeType === 'wheelHub') {
        if (!typeMaterials.has('wheelHub')) {
          typeMaterials.set(
            'wheelHub',
            new THREE.MeshStandardMaterial({
              color: 0xfde047, // Lemon Gold (distinct from Amber |SUPPORT)
              roughness: 0.25,
              metalness: 0.4
            })
          );
        }
        nodeMaterial = typeMaterials.get('wheelHub');
      } else if (baseNodeType === 'mount') {
        if (!typeMaterials.has('mount')) {
          typeMaterials.set(
            'mount',
            new THREE.MeshStandardMaterial({
              color: 0xfb7185, // Coral Rose (distinct from Orange |ANISOTROPIC & Red |BROKEN)
              roughness: 0.25,
              metalness: 0.3
            })
          );
        }
        nodeMaterial = typeMaterials.get('mount');
      } else if (baseNodeType === 'nonCollidable') {
        if (!typeMaterials.has('nonCollidable')) {
          typeMaterials.set(
            'nonCollidable',
            new THREE.MeshStandardMaterial({
              color: 0x64748b, // Muted Graphite for Non-Collidable nodes
              roughness: 0.6,
              transparent: true,
              opacity: 0.55
            })
          );
        }
        nodeMaterial = typeMaterials.get('nonCollidable');
      } else if (baseNodeType === 'selfCollision') {
        if (!typeMaterials.has('selfCollision')) {
          typeMaterials.set(
            'selfCollision',
            new THREE.MeshStandardMaterial({
              color: 0x60a5fa, // Clear Azure Blue (distinct from Sky |HYDRO)
              roughness: 0.25,
              metalness: 0.2
            })
          );
        }
        nodeMaterial = typeMaterials.get('selfCollision');
      } else if (baseNodeType === 'fixed') {
        nodeMaterial = fixedMaterial;
      } else {
        if (!typeMaterials.has('collisionOnly')) {
          typeMaterials.set(
            'collisionOnly',
            new THREE.MeshStandardMaterial({
              color: 0xf1f5f9, // Crisp Ice White for Standard Collision
              roughness: 0.3,
              metalness: 0.3
            })
          );
        }
        nodeMaterial = typeMaterials.get('collisionOnly');
      }
    } else if (isNonActive) {
      if (node.__componentColor && nonActiveStyle === 'cadWire') {
        const compHex = parseInt(node.__componentColor.replace('#', '0x'), 16);
        if (!partMaterials[compHex]) {
          partMaterials[compHex] = new THREE.MeshStandardMaterial({
            color: compHex,
            roughness: 0.35,
            metalness: 0.2
          });
        }
        nodeMaterial = partMaterials[compHex];
      } else if (nonActiveStyle === 'wireframe') {
        nodeMaterial = new THREE.MeshBasicMaterial({
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.65
        });
      } else if (nonActiveStyle === 'dimmed') {
        nodeMaterial = new THREE.MeshStandardMaterial({
          color: 0x64748b,
          roughness: 0.6,
          transparent: true,
          opacity: 0.6
        });
      } else {
        nodeMaterial = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          roughness: 0.4,
          transparent: true,
          opacity: 0.55
        });
      }
    } else if (isFixed) {
      nodeMaterial = fixedMaterial;
    } else if (colorMode === 'part' && node.__partColor) {
      if (!partMaterials[node.__partColor]) {
        partMaterials[node.__partColor] = new THREE.MeshStandardMaterial({
          color: parseInt(node.__partColor.replace('#', '0x'), 16),
          roughness: 0.3,
          metalness: 0.2
        });
      }
      nodeMaterial = partMaterials[node.__partColor];
    }

    let mesh;
    if (use2DSprites) {
      const hexColor = nodeMaterial?.color ? nodeMaterial.color.getHex() : NODE_DEFAULT_COLOR;
      const op =
        nodeMaterial?.transparent && typeof nodeMaterial.opacity === 'number'
          ? nodeMaterial.opacity
          : 1.0;
      const dw = op >= 0.99;
      mesh = new THREE.Sprite(getNodeSpriteMaterial(hexColor, op, dw));
      mesh.position.copy(worldPos);
    } else {
      const nodeGeometry =
        (nodeShapeGeometries && nodeShapeGeometries[baseNodeType]) || sphereGeometry;
      mesh = new THREE.Mesh(nodeGeometry, nodeMaterial);
      mesh.position.copy(worldPos);
    }
    mesh.name = `node_${nodeId}`;
    mesh.userData = {
      type: 'node',
      id: nodeId,
      nodeData: node,
      initialBeamngPos: [px, py, pz],
      isHighlighted: Boolean(isHighlighted),
      isNonActive: Boolean(isNonActive),
      isExternal: isExternalNode,
      baseNodeType,
      isNeighborNode: Boolean(isNeighbor),
      isDimmedByFocus: Boolean(isFocusActive && !isSelected && !isNeighbor),
      partName: node.__partName,
      tabTitle: node.__tabTitle || node.__partName,
      uniqueKey: `${node.__partName || (node.__isNonActive ? 'bg' : 'active')}_${nodeId}`,
      componentColor: node.__componentColor,
      componentIndex: node.__componentIndex
    };

    let massScale = 1.0;
    if (isMassMode) {
      const weight = Number(node.nodeWeight) || 5.0;
      const t = Math.max(0, Math.min(1, (weight - minWeight) / (maxWeight - minWeight)));
      massScale = 0.75 + 1.25 * t; // Dynamic radius: 0.75x for light up to 2.0x for heavy nodes
    }

    const spriteBase = use2DSprites ? 0.072 : 1.0;
    if (isSelected) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale * 1.22);
    } else if (isClashNode) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale * 1.25);
    } else if (isMultiPartHighlighted) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale * 1.2);
    } else if (isMultiPartSubduedMode) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale * 0.52);
    } else if (isNeighbor) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale * 1.12);
    } else if (isFocusActive) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale * 0.65);
    } else if (isHighlighted) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale * 1.15);
    } else if (use2DSprites || isMassMode || nodeScale !== 1.0) {
      mesh.scale.setScalar(spriteBase * massScale * nodeScale);
    }

    mesh.renderOrder = 12;
    group.add(mesh);
  }

  group.renderOrder = 12;
  if (options?.xray) {
    group.renderOrder = 520;
    group.traverse((obj) => {
      if (!obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m.depthTest = false;
      }
      if (!obj.renderOrder || obj.renderOrder < 520) {
        obj.renderOrder = 520;
      }
    });
  }

  return group;
}

/**
 * Creates billboard text sprites for node names.
 * Supports options.labelMode: 'off' | 'hovered' | 'selected' | 'all'
 */
export function buildNodeLabelsGroup(
  nodesDict,
  selectedNodeId = null,
  highlightedNodeIds = null,
  options = {}
) {
  const group = new THREE.Group();
  group.name = 'jbeam_node_labels_group';

  if (!nodesDict || typeof nodesDict !== 'object') return group;
  if (typeof document === 'undefined') return group;

  const labelMode = options?.labelMode || 'all';
  if (labelMode === 'off') return group;

  const focusConnected = options?.focusConnected;
  const isFocusActive = Boolean(focusConnected?.enabled);
  const hoveredNodeId = options?.hoveredNodeId || null;
  const multiSet = new Set(
    Array.isArray(options?.multiSelectedNodeIds) ? options.multiSelectedNodeIds : []
  );
  if (typeof selectedNodeId === 'string' && selectedNodeId) multiSet.add(selectedNodeId);
  if (Array.isArray(selectedNodeId)) selectedNodeId.forEach((id) => id && multiSet.add(id));

  const nodeKeys = Object.keys(nodesDict).filter((k) => k !== '__meta');

  // Prioritize selected and highlighted nodes
  const priorityKeys = [];
  const normalKeys = [];
  for (const k of nodeKeys) {
    const node = nodesDict[k];
    const nId = node?.id || node?.name || k;
    const isSel = multiSet.has(nId) || multiSet.has(k);
    const isHov = Boolean(hoveredNodeId && (hoveredNodeId === nId || hoveredNodeId === k));
    const isHi = Boolean(
      highlightedNodeIds &&
      (highlightedNodeIds instanceof Set
        ? highlightedNodeIds.has(nId)
        : highlightedNodeIds.includes(nId))
    );
    const isConn = Boolean(
      isFocusActive &&
      (focusConnected.selectedNodeIds.has(nId) || focusConnected.neighborNodeIds.has(nId))
    );

    if (labelMode === 'hovered') {
      if (isHov) priorityKeys.push(k);
    } else if (labelMode === 'selected') {
      if (isSel || isHov || isHi || isConn) priorityKeys.push(k);
    } else {
      if (isSel || isHov || isHi || isConn) priorityKeys.push(k);
      else if (!isFocusActive) normalKeys.push(k);
    }
  }
  const keysToRender =
    labelMode === 'hovered' || labelMode === 'selected' || isFocusActive
      ? priorityKeys
      : [...priorityKeys, ...normalKeys].slice(0, 300);

  for (const key of keysToRender) {
    const node = nodesDict[key];
    if (!node || typeof node !== 'object') continue;

    const nodeId = node.id || node.name || key;
    const [px, py, pz] = extractNodeCoords(node);
    const worldPos = beamngToThree(px, py, pz);
    const isSelected = selectedNodeId === nodeId;
    const isHighlighted =
      highlightedNodeIds &&
      (highlightedNodeIds instanceof Set
        ? highlightedNodeIds.has(nodeId)
        : Array.isArray(highlightedNodeIds)
          ? highlightedNodeIds.includes(nodeId)
          : false);

    // Create canvas texture for label
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');

    if (isSelected) {
      ctx.fillStyle = 'rgba(255, 235, 59, 0.95)';
    } else if (isHighlighted) {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.92)';
    } else {
      ctx.fillStyle = 'rgba(30, 30, 36, 0.82)';
    }
    ctx.roundRect(2, 2, 124, 32, 6);
    ctx.fill();

    if (isSelected) {
      ctx.strokeStyle = '#ff6f00';
    } else if (isHighlighted) {
      ctx.strokeStyle = '#0097a7';
    } else {
      ctx.strokeStyle = '#555';
    }
    ctx.lineWidth = 2;
    ctx.roundRect(2, 2, 124, 32, 6);
    ctx.stroke();

    ctx.fillStyle = isSelected || isHighlighted ? '#000000' : '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nodeId, 64, 18);

    const texture = new THREE.CanvasTexture(canvas);
    const spriteMaterial = new THREE.SpriteMaterial({
      map: texture,
      depthTest: false,
      transparent: true
    });
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.position.copy(worldPos);
    sprite.position.y += 0.055; // Offset slightly above node sphere
    sprite.scale.set(0.18, 0.05, 1);
    group.add(sprite);
  }

  return group;
}

/**
 * Generates vertex coordinate pairs for technical CAD Dash-Dot chain lines (— · — · —).
 * Explicitly differentiates external inter-part linkages from standard dashed support beams (- - -).
 */
