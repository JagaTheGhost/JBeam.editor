/*
  Three.js Triangle & Quad Surface Visualizer for JBeam Structures.
*/
import * as THREE from 'three';
import { beamngToThree } from '../coordinateUtils.js';
import { extractNodeCoords, resolveSurfaceType } from '../../../domain/jbeam/elementUtils.js';

function calcTriNormalAndArea(p1, p2, p3) {
  const v1 = new THREE.Vector3().subVectors(p2, p1);
  const v2 = new THREE.Vector3().subVectors(p3, p1);
  const cross = new THREE.Vector3().crossVectors(v1, v2);
  const len = cross.length();
  const area = len * 0.5;
  const normal = len > 1e-6 ? cross.multiplyScalar(1 / len) : new THREE.Vector3(0, 1, 0);
  return { normal, area };
}

/**
 * Creates translucent meshes for aerodynamic / collision triangles and quads.
 * Supports Face Orientation mode (Blue = Outward/Front, Red = Inward/Back),
 * normal vector arrows, and selected surface highlighting.
 */
export function buildTrianglesGroup(trianglesDict, nodesDict, quadsDict = null, options = {}) {
  const group = new THREE.Group();
  group.name = 'jbeam_surfaces_group';

  if (!nodesDict) return group;

  const {
    faceOrientation = false,
    showNormals = false,
    selectedSurface = null, // { type: 'triangle' | 'quad', nodes: string[] }
    nonActiveViewType = 'ghost',
    colorMode = 'default',
    typeFilters = null,
    focusConnected = null,
    triangleOpacity = null
  } = options;
  const hasCustomTriOpacity = triangleOpacity !== null && triangleOpacity !== undefined;
  const clampedTriOpacity = hasCustomTriOpacity
    ? Math.max(0.02, Math.min(0.95, Number(triangleOpacity) || 0.32))
    : 0.32;

  const isFocusActive = Boolean(focusConnected?.enabled);

  const isTypeMode = colorMode === 'type';
  const normalPositions = [];
  const normalEdgePositions = [];
  const normalSurfaceLookup = [];

  const aeroPositions = [];
  const aeroEdgePositions = [];
  const aeroSurfaceLookup = [];

  const pressurePositions = [];
  const pressureEdgePositions = [];
  const pressureSurfaceLookup = [];

  const positions = [];
  const edgePositions = [];
  const surfaceLookup = [];
  const normalArrowPositions = [];

  const nonActivePositions = [];
  const nonActiveEdgePositions = [];

  const selectedPositions = [];
  const selectedEdgePositions = [];

  const isSurfaceSelected = (type, nodes) => {
    if (!selectedSurface || selectedSurface.type !== type) return false;
    const selSet = new Set(selectedSurface.nodes);
    return nodes.length === selSet.size && nodes.every((n) => selSet.has(n));
  };

  const resolvePartNode = (partName, id) => {
    if (!id || !nodesDict) return null;
    if (partName && nodesDict[`${partName}_${id}`]) {
      return nodesDict[`${partName}_${id}`];
    }
    if (nodesDict[id]) {
      return nodesDict[id];
    }
    for (const k of Object.keys(nodesDict)) {
      if (k.endsWith(`_${id}`) || k === id) {
        return nodesDict[k];
      }
    }
    return null;
  };

  // 1. Process Triangles
  if (trianglesDict) {
    const triKeys = Object.keys(trianglesDict).filter((k) => k !== '__meta');
    for (const key of triKeys) {
      const tri = trianglesDict[key];
      if (!tri || typeof tri !== 'object') continue;

      const id1 = tri['id1:'] || tri.id1;
      const id2 = tri['id2:'] || tri.id2;
      const id3 = tri['id3:'] || tri.id3;
      if (!id1 || !id2 || !id3) continue;

      const n1 = resolvePartNode(tri.__partName, id1);
      const n2 = resolvePartNode(tri.__partName, id2);
      const n3 = resolvePartNode(tri.__partName, id3);
      if (!n1 || !n2 || !n3) continue;

      const p1 = beamngToThree(...extractNodeCoords(n1));
      const p2 = beamngToThree(...extractNodeCoords(n2));
      const p3 = beamngToThree(...extractNodeCoords(n3));

      const { normal, area } = calcTriNormalAndArea(p1, p2, p3);
      const isSel = isSurfaceSelected('triangle', [id1, id2, id3]);
      const isNonActive = tri.__isNonActive === true;

      const triType = resolveSurfaceType(tri);
      if (typeFilters?.surfaces && typeFilters.surfaces[triType] === false) {
        continue;
      }
      const isAeroOnly = triType === 'NONCOLLIDABLE';
      const isPressure = triType === 'PRESSURE';

      const triMeta = {
        type: 'triangle',
        key,
        id1,
        id2,
        id3,
        nodes: [id1, id2, id3],
        normal: [normal.x, normal.y, normal.z],
        area,
        partName: tri.__partName,
        isNonActive,
        range: tri.__meta?.range,
        triangleType: triType,
        dragCoef: tri.dragCoef !== undefined ? tri.dragCoef : null,
        liftCoef: tri.liftCoef !== undefined ? tri.liftCoef : null,
        groundModel: tri.groundModel || null,
        pressureGroup: tri.pressureGroup || null
      };

      if (isNonActive) {
        nonActivePositions.push(p1.x, p1.y, p1.z);
        nonActivePositions.push(p2.x, p2.y, p2.z);
        nonActivePositions.push(p3.x, p3.y, p3.z);

        nonActiveEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        nonActiveEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        nonActiveEdgePositions.push(p3.x, p3.y, p3.z, p1.x, p1.y, p1.z);
        surfaceLookup.push(triMeta);
        continue;
      }

      if (isTypeMode) {
        if (isAeroOnly) {
          aeroPositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          aeroEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          aeroEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          aeroEdgePositions.push(p3.x, p3.y, p3.z, p1.x, p1.y, p1.z);
          aeroSurfaceLookup.push(triMeta);
        } else if (isPressure) {
          pressurePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          pressureEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          pressureEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          pressureEdgePositions.push(p3.x, p3.y, p3.z, p1.x, p1.y, p1.z);
          pressureSurfaceLookup.push(triMeta);
        } else {
          normalPositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          normalEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          normalEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          normalEdgePositions.push(p3.x, p3.y, p3.z, p1.x, p1.y, p1.z);
          normalSurfaceLookup.push(triMeta);
        }
      } else {
        positions.push(p1.x, p1.y, p1.z);
        positions.push(p2.x, p2.y, p2.z);
        positions.push(p3.x, p3.y, p3.z);

        // Track surface metadata for raycasting faceIndex
        surfaceLookup.push(triMeta);

        // Triangle wireframe perimeter
        edgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        edgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        edgePositions.push(p3.x, p3.y, p3.z, p1.x, p1.y, p1.z);
      }

      // If selected in 3D/inspector
      if (isSel) {
        selectedPositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        selectedEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        selectedEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        selectedEdgePositions.push(p3.x, p3.y, p3.z, p1.x, p1.y, p1.z);
      }

      // Normal vector arrows
      if (showNormals) {
        const cx = (p1.x + p2.x + p3.x) / 3;
        const cy = (p1.y + p2.y + p3.y) / 3;
        const cz = (p1.z + p2.z + p3.z) / 3;
        const arrowLen = 0.12;

        const tipX = cx + normal.x * arrowLen;
        const tipY = cy + normal.y * arrowLen;
        const tipZ = cz + normal.z * arrowLen;

        normalArrowPositions.push(cx, cy, cz, tipX, tipY, tipZ);
      }
    }
  }

  // 2. Process Quads (split each quad into 2 coplanar triangles for surface render)
  if (quadsDict) {
    const quadKeys = Object.keys(quadsDict).filter((k) => k !== '__meta');
    for (const key of quadKeys) {
      const quad = quadsDict[key];
      if (!quad || typeof quad !== 'object') continue;

      const id1 = quad['id1:'] || quad.id1;
      const id2 = quad['id2:'] || quad.id2;
      const id3 = quad['id3:'] || quad.id3;
      const id4 = quad['id4:'] || quad.id4;
      if (!id1 || !id2 || !id3 || !id4) continue;

      const n1 = resolvePartNode(quad.__partName, id1);
      const n2 = resolvePartNode(quad.__partName, id2);
      const n3 = resolvePartNode(quad.__partName, id3);
      const n4 = resolvePartNode(quad.__partName, id4);
      if (!n1 || !n2 || !n3 || !n4) continue;

      const p1 = beamngToThree(...extractNodeCoords(n1));
      const p2 = beamngToThree(...extractNodeCoords(n2));
      const p3 = beamngToThree(...extractNodeCoords(n3));
      const p4 = beamngToThree(...extractNodeCoords(n4));

      const t1 = calcTriNormalAndArea(p1, p2, p3);
      const t2 = calcTriNormalAndArea(p1, p3, p4);
      const quadArea = t1.area + t2.area;
      const avgNormal = new THREE.Vector3().addVectors(t1.normal, t2.normal).normalize();
      const isSel = isSurfaceSelected('quad', [id1, id2, id3, id4]);
      const isNonActive = quad.__isNonActive === true;

      const quadType = resolveSurfaceType(quad);
      if (typeFilters?.surfaces && typeFilters.surfaces[quadType] === false) {
        continue;
      }
      const isAeroOnly = quadType === 'NONCOLLIDABLE';
      const isPressure = quadType === 'PRESSURE';

      const quadMeta = {
        type: 'quad',
        key,
        id1,
        id2,
        id3,
        id4,
        nodes: [id1, id2, id3, id4],
        normal: [avgNormal.x, avgNormal.y, avgNormal.z],
        area: quadArea,
        partName: quad.__partName,
        isNonActive,
        range: quad.__meta?.range,
        quadType,
        dragCoef: quad.dragCoef !== undefined ? quad.dragCoef : null,
        liftCoef: quad.liftCoef !== undefined ? quad.liftCoef : null,
        groundModel: quad.groundModel || null,
        pressureGroup: quad.pressureGroup || null
      };

      if (isNonActive) {
        nonActivePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        nonActivePositions.push(p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);

        nonActiveEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        nonActiveEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        nonActiveEdgePositions.push(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
        nonActiveEdgePositions.push(p4.x, p4.y, p4.z, p1.x, p1.y, p1.z);
        surfaceLookup.push(quadMeta);
        surfaceLookup.push(quadMeta);
        continue;
      }

      if (isTypeMode) {
        if (isAeroOnly) {
          aeroPositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          aeroPositions.push(p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
          aeroEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          aeroEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          aeroEdgePositions.push(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
          aeroEdgePositions.push(p4.x, p4.y, p4.z, p1.x, p1.y, p1.z);
          aeroSurfaceLookup.push(quadMeta);
          aeroSurfaceLookup.push(quadMeta);
        } else if (isPressure) {
          pressurePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          pressurePositions.push(p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
          pressureEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          pressureEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          pressureEdgePositions.push(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
          pressureEdgePositions.push(p4.x, p4.y, p4.z, p1.x, p1.y, p1.z);
          pressureSurfaceLookup.push(quadMeta);
          pressureSurfaceLookup.push(quadMeta);
        } else {
          normalPositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          normalPositions.push(p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
          normalEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          normalEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
          normalEdgePositions.push(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
          normalEdgePositions.push(p4.x, p4.y, p4.z, p1.x, p1.y, p1.z);
          normalSurfaceLookup.push(quadMeta);
          normalSurfaceLookup.push(quadMeta);
        }
      } else {
        // Tri 1: (p1, p2, p3)
        positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        // Tri 2: (p1, p3, p4)
        positions.push(p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);

        surfaceLookup.push(quadMeta);
        surfaceLookup.push(quadMeta);

        // Quad wireframe perimeter (p1->p2, p2->p3, p3->p4, p4->p1)
        edgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        edgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        edgePositions.push(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
        edgePositions.push(p4.x, p4.y, p4.z, p1.x, p1.y, p1.z);
      }

      if (isSel) {
        selectedPositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        selectedPositions.push(p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
        selectedEdgePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        selectedEdgePositions.push(p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        selectedEdgePositions.push(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z);
        selectedEdgePositions.push(p4.x, p4.y, p4.z, p1.x, p1.y, p1.z);
      }

      if (showNormals) {
        const cx = (p1.x + p2.x + p3.x + p4.x) / 4;
        const cy = (p1.y + p2.y + p3.y + p4.y) / 4;
        const cz = (p1.z + p2.z + p3.z + p4.z) / 4;
        const arrowLen = 0.12;

        const tipX = cx + avgNormal.x * arrowLen;
        const tipY = cy + avgNormal.y * arrowLen;
        const tipZ = cz + avgNormal.z * arrowLen;

        normalArrowPositions.push(cx, cy, cz, tipX, tipY, tipZ);
      }
    }
  }

  // Non-Active Opened Files Ghost / Wireframe Surfaces
  if (nonActivePositions.length > 0) {
    const naGeom = new THREE.BufferGeometry();
    naGeom.setAttribute('position', new THREE.Float32BufferAttribute(nonActivePositions, 3));
    naGeom.computeVertexNormals();
    naGeom.computeBoundingSphere();

    let surfColor = 0x0284c7;
    let surfOpacity = 0.25;
    let isWire = false;
    let edgeOpacity = nonActiveViewType === 'ghost' ? 0.5 : 0.4;

    if (nonActiveViewType === 'wireframe') {
      surfColor = 0x64748b;
      surfOpacity = 0.18;
      isWire = true;
    } else if (nonActiveViewType === 'cadWire') {
      surfColor = 0x334155;
      surfOpacity = 0.05;
      isWire = false;
      edgeOpacity = 0.25;
    } else if (nonActiveViewType === 'mountPoints' || nonActiveViewType === 'crossBeams') {
      surfColor = 0x1e293b;
      surfOpacity = 0.02;
      isWire = false;
      edgeOpacity = 0.07;
    } else if (nonActiveViewType === 'dimmed') {
      surfColor = 0x475569;
      surfOpacity = 0.28;
      isWire = false;
    } else {
      // Ghost: clear holographic translucent sky blue
      surfColor = 0x0284c7;
      surfOpacity = 0.25;
      isWire = false;
    }

    const naMat = new THREE.MeshBasicMaterial({
      color: surfColor,
      wireframe: isWire,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: surfOpacity,
      depthWrite: false
    });
    const naMesh = new THREE.Mesh(naGeom, naMat);
    naMesh.name = 'non_active_surfaces';
    naMesh.userData = { surfaceLookup, type: 'surface_mesh' };
    group.add(naMesh);

    if (nonActiveEdgePositions.length > 0) {
      const naEdgeGeom = new THREE.BufferGeometry();
      naEdgeGeom.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(nonActiveEdgePositions, 3)
      );
      const naEdgeMat = new THREE.LineBasicMaterial({
        color: nonActiveViewType === 'ghost' ? 0x38bdf8 : 0x94a3b8,
        transparent: true,
        opacity: edgeOpacity
      });
      const naEdgeLines = new THREE.LineSegments(naEdgeGeom, naEdgeMat);
      naEdgeLines.name = 'non_active_surfaces_edges';
      group.add(naEdgeLines);
    }
  }

  if (isTypeMode) {
    // 1. NORMAL Collision Hull (Deep Sapphire Glass)
    if (normalPositions.length > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(normalPositions, 3));
      geom.computeVertexNormals();
      geom.computeBoundingSphere();
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e3a8a, // Deep Sapphire for Physical Collision Hull
        roughness: 0.35,
        metalness: 0.1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: hasCustomTriOpacity ? Math.max(0.02, clampedTriOpacity * 0.7) : 0.22, // Translucent glass tint so internal beams remain fully visible
        depthWrite: false
      });
      const m = new THREE.Mesh(geom, mat);
      m.name = 'triangles_surface_normal';
      m.userData = { surfaceLookup: normalSurfaceLookup, type: 'surface_mesh' };
      group.add(m);

      if (normalEdgePositions.length > 0) {
        const eGeom = new THREE.BufferGeometry();
        eGeom.setAttribute('position', new THREE.Float32BufferAttribute(normalEdgePositions, 3));
        const eMat = new THREE.LineBasicMaterial({
          color: 0x3b82f6,
          transparent: true,
          opacity: 0.55
        });
        const eLines = new THREE.LineSegments(eGeom, eMat);
        eLines.name = 'surfaces_wireframe_normal';
        group.add(eLines);
      }
    }

    // 2. NONCOLLIDABLE Aerodynamics (Deep Emerald Tint)
    if (aeroPositions.length > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(aeroPositions, 3));
      geom.computeVertexNormals();
      geom.computeBoundingSphere();
      const mat = new THREE.MeshStandardMaterial({
        color: 0x065f46, // Deep Emerald Tint for Aerodynamic Only
        roughness: 0.35,
        metalness: 0.1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: hasCustomTriOpacity ? Math.max(0.02, clampedTriOpacity * 0.65) : 0.2,
        depthWrite: false
      });
      const m = new THREE.Mesh(geom, mat);
      m.name = 'triangles_surface_aero';
      m.userData = { surfaceLookup: aeroSurfaceLookup, type: 'surface_mesh' };
      group.add(m);

      if (aeroEdgePositions.length > 0) {
        const eGeom = new THREE.BufferGeometry();
        eGeom.setAttribute('position', new THREE.Float32BufferAttribute(aeroEdgePositions, 3));
        const eMat = new THREE.LineBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.65
        });
        const eLines = new THREE.LineSegments(eGeom, eMat);
        eLines.name = 'surfaces_wireframe_aero';
        group.add(eLines);
      }
    }

    // 3. PRESSURE Pneumatic Vessel (Deep Ruby Tint)
    if (pressurePositions.length > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(pressurePositions, 3));
      geom.computeVertexNormals();
      geom.computeBoundingSphere();
      const mat = new THREE.MeshStandardMaterial({
        color: 0x881337, // Deep Ruby Tint for Pressurized Volume
        roughness: 0.35,
        metalness: 0.1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: hasCustomTriOpacity ? Math.max(0.02, clampedTriOpacity * 0.7) : 0.22,
        depthWrite: false
      });
      const m = new THREE.Mesh(geom, mat);
      m.name = 'triangles_surface_pressure';
      m.userData = { surfaceLookup: pressureSurfaceLookup, type: 'surface_mesh' };
      group.add(m);

      if (pressureEdgePositions.length > 0) {
        const eGeom = new THREE.BufferGeometry();
        eGeom.setAttribute('position', new THREE.Float32BufferAttribute(pressureEdgePositions, 3));
        const eMat = new THREE.LineBasicMaterial({
          color: 0xf43f5e,
          transparent: true,
          opacity: 0.65
        });
        const eLines = new THREE.LineSegments(eGeom, eMat);
        eLines.name = 'surfaces_wireframe_pressure';
        group.add(eLines);
      }
    }

    // Normal Vector Arrows overlay
    if (showNormals && normalArrowPositions.length > 0) {
      const normGeom = new THREE.BufferGeometry();
      normGeom.setAttribute('position', new THREE.Float32BufferAttribute(normalArrowPositions, 3));
      const normMat = new THREE.LineBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.95
      });
      const normLines = new THREE.LineSegments(normGeom, normMat);
      normLines.name = 'surface_normal_arrows';
      group.add(normLines);
    }
  } else if (positions.length > 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    if (faceOrientation) {
      // Face Orientation: Blue = FrontSide (Outward), Red = BackSide (Inward)
      const frontMaterial = new THREE.MeshStandardMaterial({
        color: 0x1d4ed8, // Vibrant Blue
        roughness: 0.35,
        metalness: 0.1,
        side: THREE.FrontSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -4
      });
      const frontMesh = new THREE.Mesh(geometry, frontMaterial);
      frontMesh.name = 'triangles_surface_front';
      frontMesh.userData = { surfaceLookup, type: 'surface_mesh' };
      group.add(frontMesh);

      const backMaterial = new THREE.MeshStandardMaterial({
        color: 0xdc2626, // Alert Red
        roughness: 0.35,
        metalness: 0.1,
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -4
      });
      const backMesh = new THREE.Mesh(geometry, backMaterial);
      backMesh.name = 'triangles_surface_back';
      backMesh.userData = { surfaceLookup, type: 'surface_mesh' };
      group.add(backMesh);
    } else {
      // Normal View: Translucent Deep Royal Sapphire Glass (triadic contrast with steel beams & white nodes)
      const material = new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        roughness: 0.28,
        metalness: 0.18,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isFocusActive ? Math.min(0.12, clampedTriOpacity * 0.35) : clampedTriOpacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -4
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'triangles_surface';
      mesh.userData = { surfaceLookup, type: 'surface_mesh' };
      group.add(mesh);
    }

    // Standard surface wireframe perimeter
    if (edgePositions.length > 0) {
      const edgeGeom = new THREE.BufferGeometry();
      edgeGeom.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
      const wireframeMaterial = new THREE.LineBasicMaterial({
        color: faceOrientation ? 0xffffff : 0x818cf8,
        transparent: true,
        opacity: isFocusActive ? 0.15 : faceOrientation ? 0.6 : 0.55
      });
      const wireframeLines = new THREE.LineSegments(edgeGeom, wireframeMaterial);
      wireframeLines.name = 'surfaces_wireframe';
      group.add(wireframeLines);
    }

    // Normal Vector Arrows overlay
    if (showNormals && normalArrowPositions.length > 0) {
      const normGeom = new THREE.BufferGeometry();
      normGeom.setAttribute('position', new THREE.Float32BufferAttribute(normalArrowPositions, 3));
      const normMat = new THREE.LineBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.95
      });
      const normLines = new THREE.LineSegments(normGeom, normMat);
      normLines.name = 'surfaces_normals';
      group.add(normLines);
    }

    // Selected surface golden highlight overlay
    if (selectedPositions.length > 0) {
      const selGeom = new THREE.BufferGeometry();
      selGeom.setAttribute('position', new THREE.Float32BufferAttribute(selectedPositions, 3));
      selGeom.computeVertexNormals();
      selGeom.computeBoundingSphere();

      const selMat = new THREE.MeshStandardMaterial({
        color: 0xffd54f,
        emissive: 0xffa000,
        emissiveIntensity: 0.5,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
        depthWrite: false
      });
      const selMesh = new THREE.Mesh(selGeom, selMat);
      selMesh.name = 'selected_surface_mesh';
      selMesh.userData = { surfaceLookup, type: 'surface_mesh' };
      group.add(selMesh);

      if (selectedEdgePositions.length > 0) {
        const selEdgeGeom = new THREE.BufferGeometry();
        selEdgeGeom.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(selectedEdgePositions, 3)
        );
        const selEdgeMat = new THREE.LineBasicMaterial({
          color: 0xffeb3b,
          transparent: true,
          opacity: 0.95
        });
        const selEdgeLines = new THREE.LineSegments(selEdgeGeom, selEdgeMat);
        selEdgeLines.name = 'selected_surface_edge';
        group.add(selEdgeLines);
      }
    }
  }

  // Non-Active Opened Files Ghost / Wireframe Surfaces
  if (nonActivePositions.length > 0) {
    const naGeom = new THREE.BufferGeometry();
    naGeom.setAttribute('position', new THREE.Float32BufferAttribute(nonActivePositions, 3));
    naGeom.computeVertexNormals();
    const naMat = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      wireframe: nonActiveViewType === 'wireframe',
      side: THREE.DoubleSide,
      transparent: true,
      opacity:
        nonActiveViewType === 'dimmed'
          ? 0.25
          : nonActiveViewType === 'mountPoints' || nonActiveViewType === 'crossBeams'
            ? 0.02
            : nonActiveViewType === 'cadWire'
              ? 0.05
              : 0.12,
      depthWrite: false
    });
    const naMesh = new THREE.Mesh(naGeom, naMat);
    naMesh.name = 'non_active_surfaces';
    group.add(naMesh);

    if (nonActiveEdgePositions.length > 0) {
      const naEdgeGeom = new THREE.BufferGeometry();
      naEdgeGeom.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(nonActiveEdgePositions, 3)
      );
      const naEdgeMat = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity:
          nonActiveViewType === 'mountPoints' || nonActiveViewType === 'crossBeams' ? 0.07 : 0.2
      });
      const naEdgeLines = new THREE.LineSegments(naEdgeGeom, naEdgeMat);
      naEdgeLines.name = 'non_active_surfaces_edges';
      group.add(naEdgeLines);
    }
  }

  return group;
}

/**
 * Creates ground grid and coordinate axes.
 */
