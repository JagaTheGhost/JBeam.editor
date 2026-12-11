/*
  Three.js Environment, Front Indicator, Code Hover, and Mounting Joint Visualizers.
*/
import * as THREE from 'three';
import { beamngToThree } from '../coordinateUtils.js';
import { HOVER_COLOR } from '../../../domain/jbeam/constants.js';
import { extractNodeCoords } from '../../../domain/jbeam/elementUtils.js';

export function buildEnvironmentGroup() {
  const group = new THREE.Group();
  group.name = 'environment_group';

  // Harmonized neutral ground grid for dark/gray editor theme
  const gridHelper = new THREE.GridHelper(16, 32, 0x5e6878, 0x2e3440);
  gridHelper.position.y = 0;
  gridHelper.name = 'ground_grid';
  if (gridHelper.material) {
    if (Array.isArray(gridHelper.material)) {
      gridHelper.material.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.75;
      });
    } else {
      gridHelper.material.transparent = true;
      gridHelper.material.opacity = 0.75;
    }
  }
  group.add(gridHelper);

  const axesHelper = new THREE.AxesHelper(1.2);
  axesHelper.name = 'origin_axes';
  group.add(axesHelper);

  return group;
}

/**
 * Creates visual indicators marking the forward (-Y in BeamNG) direction of the vehicle.
 * BeamNG forward is -Y, which maps to -Z in Three.js coordinates.
 */
export function buildFrontIndicatorGroup() {
  const group = new THREE.Group();
  group.name = 'front_direction_indicator_group';

  // 1. Sleek Tapered Ground Centerline (-Z Front in Three.js = -Y Front in BeamNG)
  const shaftShape = new THREE.Shape();
  shaftShape.moveTo(-0.006, 1.8); // Tapered rear tail
  shaftShape.lineTo(0.006, 1.8);
  shaftShape.lineTo(0.014, -2.05); // Slightly wider toward front arrow
  shaftShape.lineTo(-0.014, -2.05);
  shaftShape.closePath();

  const shaftGeom = new THREE.ShapeGeometry(shaftShape);
  const shaftMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const shaftMesh = new THREE.Mesh(shaftGeom, shaftMat);
  shaftMesh.rotation.x = Math.PI / 2;
  shaftMesh.position.y = 0.005;
  group.add(shaftMesh);

  // Subtle 1m longitudinal scale ticks & Rear T-stop crossbar
  const tickGeom = new THREE.PlaneGeometry(0.14, 0.012);
  const tickMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  for (const zTick of [-1.0, 1.0]) {
    const tick = new THREE.Mesh(tickGeom, tickMat);
    tick.rotation.x = -Math.PI / 2;
    tick.position.set(0, 0.005, zTick);
    group.add(tick);
  }

  const rearStopGeom = new THREE.PlaneGeometry(0.24, 0.016);
  const rearStopMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const rearStop = new THREE.Mesh(rearStopGeom, rearStopMat);
  rearStop.rotation.x = -Math.PI / 2;
  rearStop.position.set(0, 0.006, 1.8);
  group.add(rearStop);

  // 2. Primary Beveled 3D Studio Arrowhead (pointing forward to -Z)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, -2.82); // Sharp front apex
  arrowShape.lineTo(-0.3, -2.3); // Left swept wingtip
  arrowShape.lineTo(-0.11, -2.37); // Left inner notch
  arrowShape.lineTo(0, -2.47); // Center notch
  arrowShape.lineTo(0.11, -2.37); // Right inner notch
  arrowShape.lineTo(0.3, -2.3); // Right swept wingtip
  arrowShape.closePath();

  const arrowGeom = new THREE.ExtrudeGeometry(arrowShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2
  });
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.35,
    transparent: true,
    opacity: 0.92
  });
  const arrowMesh = new THREE.Mesh(arrowGeom, arrowMat);
  arrowMesh.rotation.x = Math.PI / 2;
  arrowMesh.position.y = 0.018;
  group.add(arrowMesh);

  // 3. Clean Detached Trailing Pulse Chevron (no shaft overlap)
  const chevronShape = new THREE.Shape();
  chevronShape.moveTo(0, -2.26);
  chevronShape.lineTo(-0.19, -1.94);
  chevronShape.lineTo(-0.13, -1.94);
  chevronShape.lineTo(0, -2.15);
  chevronShape.lineTo(0.13, -1.94);
  chevronShape.lineTo(0.19, -1.94);
  chevronShape.closePath();

  const chevronGeom = new THREE.ShapeGeometry(chevronShape);
  const chevronMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const chevronMesh = new THREE.Mesh(chevronGeom, chevronMat);
  chevronMesh.rotation.x = Math.PI / 2;
  chevronMesh.position.y = 0.006;
  group.add(chevronMesh);

  // 4. Refined Glass-Pill Billboard Badges
  if (typeof document !== 'undefined') {
    const makeBadge = (text, accentHex, pos, scale) => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.80)';
      ctx.roundRect(16, 18, 480, 92, 46);
      ctx.fill();

      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3;
      ctx.roundRect(16, 18, 480, 92, 46);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 38px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 65);

      const texture = new THREE.CanvasTexture(canvas);
      texture.minFilter = THREE.LinearFilter;
      const mat = new THREE.SpriteMaterial({
        map: texture,
        depthTest: false,
        transparent: true
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(pos[0], pos[1], pos[2]);
      sprite.scale.set(scale[0], scale[1], 1);
      return sprite;
    };

    const frontBadge = makeBadge('▲ FRONT (-Y)', '#38bdf8', [0, 0.28, -3.15], [0.64, 0.16]);
    if (frontBadge) group.add(frontBadge);

    const rearBadge = makeBadge('▼ REAR (+Y)', '#f59e0b', [0, 0.24, 2.15], [0.56, 0.14]);
    if (rearBadge) group.add(rearBadge);
  }

  return group;
}

/**
 * Builds a dynamic 3D focus/highlight overlay group for code-hovered elements (node, beam, triangle, quad).
 * Fully decoupled from user selection states and compatible with 3D multi-select.
 *
 * @param {object|Array} input - Hovered element, multi-element range, array, or { hovered, selected }
 * @param {object} nodesDict
 * @returns {THREE.Group}
 */
export function buildCodeHoverGroup(input, nodesDict) {
  const group = new THREE.Group();
  group.name = 'code_hover_overlay_group';
  group.renderOrder = 999;
  if (!input || !nodesDict) return group;

  const nodesToRender = [];
  const beamsToRender = [];
  const trianglesToRender = [];
  const quadsToRender = [];

  const seenNodeIds = new Set();
  const seenBeamKeys = new Set();
  const seenTriKeys = new Set();
  const seenQuadKeys = new Set();

  function ingestElement(el, isHovered = false) {
    if (!el || !el.type) return;
    if (el.type === 'node' && el.id) {
      if (!seenNodeIds.has(el.id)) {
        seenNodeIds.add(el.id);
        nodesToRender.push({ ...el, isHovered });
      }
    } else if (el.type === 'beam') {
      const bKey = el.beamKey || `${el.id1}_${el.id2}`;
      if (!seenBeamKeys.has(bKey)) {
        seenBeamKeys.add(bKey);
        beamsToRender.push({ ...el, isHovered });
      }
    } else if (el.type === 'triangle' && el.nodes?.length >= 3) {
      const tKey = el.key || el.nodes.join('_');
      if (!seenTriKeys.has(tKey)) {
        seenTriKeys.add(tKey);
        trianglesToRender.push({ ...el, isHovered });
      }
    } else if (el.type === 'quad' && el.nodes?.length >= 4) {
      const qKey = el.key || el.nodes.join('_');
      if (!seenQuadKeys.has(qKey)) {
        seenQuadKeys.add(qKey);
        quadsToRender.push({ ...el, isHovered });
      }
    }
  }

  function ingestCollection(col, isHovered = false) {
    if (!col) return;
    if (Array.isArray(col)) {
      col.forEach((item) => ingestElement(item, isHovered));
    } else if (col.type) {
      ingestElement(col, isHovered);
    } else if (col.nodes || col.beams || col.triangles || col.quads || col.all) {
      if (Array.isArray(col.nodes)) col.nodes.forEach((item) => ingestElement(item, isHovered));
      if (Array.isArray(col.beams)) col.beams.forEach((item) => ingestElement(item, isHovered));
      if (Array.isArray(col.triangles))
        col.triangles.forEach((item) => ingestElement(item, isHovered));
      if (Array.isArray(col.quads)) col.quads.forEach((item) => ingestElement(item, isHovered));
    }
  }

  if (input.hovered !== undefined || input.selected !== undefined) {
    if (input.selected) ingestCollection(input.selected, false);
    if (input.hovered) ingestCollection(input.hovered, true);
  } else {
    ingestCollection(input, false);
  }

  // 1. Render Triangles and Quads (Faces + Wireframe Boundary Edges + Corner Vertex Spheres)
  const surfacePositions = [];
  const edgePositions = [];
  const cornerVertexNodeIds = new Set();

  for (const tri of trianglesToRender) {
    const nodeIds = tri.nodes || [];
    const validPoints = nodeIds
      .filter((nid) => nodesDict[nid])
      .map((nid) => beamngToThree(...extractNodeCoords(nodesDict[nid])));

    if (validPoints.length >= 3) {
      const [p0, p1, p2] = validPoints;
      surfacePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);

      edgePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      edgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      edgePositions.push(p2.x, p2.y, p2.z, p0.x, p0.y, p0.z);
    }
  }

  for (const quad of quadsToRender) {
    const nodeIds = quad.nodes || [];
    const validPoints = nodeIds
      .filter((nid) => nodesDict[nid])
      .map((nid) => beamngToThree(...extractNodeCoords(nodesDict[nid])));

    if (validPoints.length >= 4) {
      const [p0, p1, p2, p3] = validPoints;
      // Tri 1
      surfacePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      // Tri 2
      surfacePositions.push(p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);

      edgePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      edgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      edgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
      edgePositions.push(p3.x, p3.y, p3.z, p0.x, p0.y, p0.z);
    }
  }

  if (surfacePositions.length > 0) {
    const surfaceGeom = new THREE.BufferGeometry();
    surfaceGeom.setAttribute('position', new THREE.Float32BufferAttribute(surfacePositions, 3));
    surfaceGeom.computeVertexNormals();
    const surfaceMat = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.5,
      depthTest: false,
      depthWrite: false
    });
    const surfaceMesh = new THREE.Mesh(surfaceGeom, surfaceMat);
    surfaceMesh.renderOrder = 999;
    group.add(surfaceMesh);

    const edgeGeom = new THREE.BufferGeometry();
    edgeGeom.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x00e5ff,
      linewidth: 2,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false
    });
    const edgeLines = new THREE.LineSegments(edgeGeom, edgeMat);
    edgeLines.renderOrder = 999;
    group.add(edgeLines);
  }

  // 2. Render Beams (Axial LineSegments + Volume Cylinders)
  const beamLinePositions = [];

  for (const b of beamsToRender) {
    const { id1, id2 } = b;
    if (id1 && id2 && nodesDict[id1] && nodesDict[id2]) {
      const p1 = beamngToThree(...extractNodeCoords(nodesDict[id1]));
      const p2 = beamngToThree(...extractNodeCoords(nodesDict[id2]));

      beamLinePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);

      // Volume cylinder
      const distance = p1.distanceTo(p2);
      if (distance > 0.001) {
        const cylGeom = new THREE.CylinderGeometry(0.022, 0.022, distance, 8);
        const cylMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.7,
          depthTest: false,
          depthWrite: false
        });
        const cylMesh = new THREE.Mesh(cylGeom, cylMat);
        const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
        cylMesh.position.copy(mid);
        cylMesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3().subVectors(p2, p1).normalize()
        );
        cylMesh.renderOrder = 999;
        group.add(cylMesh);
      }
    }
  }

  if (beamLinePositions.length > 0) {
    const bGeom = new THREE.BufferGeometry();
    bGeom.setAttribute('position', new THREE.Float32BufferAttribute(beamLinePositions, 3));
    const bMat = new THREE.LineBasicMaterial({
      color: 0x00ffff,
      linewidth: 3,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
      depthWrite: false
    });
    const bLine = new THREE.LineSegments(bGeom, bMat);
    bLine.renderOrder = 999;
    group.add(bLine);
  }

  // 3. Render Nodes (Glowing Spheres + Cyan Rings)
  for (const n of nodesToRender) {
    if (n.id && nodesDict[n.id]) {
      const [px, py, pz] = extractNodeCoords(nodesDict[n.id]);
      const pos = beamngToThree(px, py, pz);

      const sphereGeom = new THREE.SphereGeometry(0.048, 16, 16);
      const sphereMat = new THREE.MeshBasicMaterial({
        color: 0x00ffff,
        transparent: true,
        opacity: 0.8,
        depthTest: false,
        depthWrite: false
      });
      const sphereMesh = new THREE.Mesh(sphereGeom, sphereMat);
      sphereMesh.position.copy(pos);
      sphereMesh.renderOrder = 999;
      group.add(sphereMesh);

      const ringGeom = new THREE.RingGeometry(0.065, 0.09, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false
      });
      const ringMesh = new THREE.Mesh(ringGeom, ringMat);
      ringMesh.position.copy(pos);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.renderOrder = 999;
      group.add(ringMesh);
    }
  }

  return group;
}

/**
 * Detects coincident and proximity interface mounting points between the active component
 * and open counterpart components in Multi-Part Linkage mode.
 *
 * Renders glowing neon green joint indicators with connecting lines, allowing modders
 * to instantly identify and connect inter-component mounting points.
 */
export function buildMountingJointsGroup(mergedNodes, maxDistanceMeters = 0.15) {
  const group = new THREE.Group();
  group.name = 'jbeam_mounting_joints_group';

  if (!mergedNodes || typeof mergedNodes !== 'object') return group;

  const nodeKeys = Object.keys(mergedNodes).filter((k) => k !== '__meta');
  const activeNodes = [];
  const counterpartNodes = [];

  for (const k of nodeKeys) {
    const n = mergedNodes[k];
    if (!n || typeof n !== 'object') continue;
    const [x, y, z] = extractNodeCoords(n);
    const pos = beamngToThree(x, y, z);
    const nId = n.id || n.name || k;
    const entry = { key: k, id: nId, node: n, pos, partName: n.__partName || '' };
    if (n.__isNonActive) {
      counterpartNodes.push(entry);
    } else {
      activeNodes.push(entry);
    }
  }

  if (activeNodes.length === 0 || counterpartNodes.length === 0) {
    return group;
  }

  // Find candidate proximity pairs (within maxDistanceMeters)
  const proximityPairs = [];
  const jointNodeKeys = new Set();
  const maxDistSq = maxDistanceMeters * maxDistanceMeters;

  for (const act of activeNodes) {
    for (const cnp of counterpartNodes) {
      const distSq = act.pos.distanceToSquared(cnp.pos);
      if (distSq <= maxDistSq) {
        const dist = Math.sqrt(distSq);
        proximityPairs.push({
          activeNode: act,
          counterpartNode: cnp,
          dist,
          midPoint: act.pos.clone().add(cnp.pos).multiplyScalar(0.5)
        });
        jointNodeKeys.add(act.key);
        jointNodeKeys.add(act.id);
        jointNodeKeys.add(cnp.key);
        jointNodeKeys.add(cnp.id);
      }
    }
  }

  if (proximityPairs.length === 0) {
    group.userData = { proximityPairs: [], jointNodeKeys };
    return group;
  }

  // Visual geometries and materials
  const ringGeom = new THREE.TorusGeometry(0.032, 0.0055, 8, 18);
  const jointMaterial = new THREE.MeshBasicMaterial({
    color: 0x00e676, // Neon Emerald Green
    transparent: true,
    opacity: 0.96
  });

  const linePositions = [];
  const lineColors = [];

  for (const pair of proximityPairs) {
    // 1. Torus ring at midpoint
    const ring = new THREE.Mesh(ringGeom, jointMaterial);
    ring.position.copy(pair.midPoint);
    ring.rotation.x = Math.PI / 2;
    ring.name = `joint_ring_${pair.activeNode.id}_${pair.counterpartNode.id}`;
    ring.userData = {
      type: 'mounting_joint',
      activeId: pair.activeNode.id,
      counterpartId: pair.counterpartNode.id,
      distance: pair.dist
    };
    group.add(ring);

    // 2. Connecting line between the two candidate mount nodes
    linePositions.push(pair.activeNode.pos.x, pair.activeNode.pos.y, pair.activeNode.pos.z);
    linePositions.push(
      pair.counterpartNode.pos.x,
      pair.counterpartNode.pos.y,
      pair.counterpartNode.pos.z
    );
    lineColors.push(0, 0.95, 0.5, 0, 0.95, 0.5);
  }

  if (linePositions.length > 0) {
    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    lineGeom.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      linewidth: 2,
      transparent: true,
      opacity: 0.95
    });
    const lines = new THREE.LineSegments(lineGeom, lineMat);
    group.add(lines);
  }

  group.userData = { proximityPairs, jointNodeKeys };
  return group;
}
