/**
 * Suspension 3D Visualizer for JBeam Studio
 * Builds Three.js 3D meshes for:
 * 1. Torsionbars (anti-roll / swaybars): central torsion axis cylinder, torque reaction rings, and lever arms.
 * 2. Rails & Slidenodes: rail guide tubes/polylines, rail end caps, and sliding collar indicators.
 */

import * as THREE from 'three';
import { beamngToThree } from './coordinateUtils.js';

// Signature non-clashing color palette (distinct from BEAM_TYPE_COLORS)
export const KINEMATIC_COLORS = {
  TORSIONBAR_AXIS: 0x2dd4bf, // Teal-Mint (#2dd4bf) — distinct from |NORMAL green (#22c55e)
  TORSIONBAR_ARM: 0x5eead4, // Bright Teal (#5eead4)
  TORSIONBAR_CLAMP: 0xe2e8f0, // Spring-Steel Silver (#e2e8f0)
  RAIL_PATH: 0x3b82f6, // Royal Cobalt (#3b82f6) — distinct from |HYDRO cyan (#00e5ff)
  RAIL_CAP: 0x94a3b8, // Slate-Steel end-stop (#94a3b8)
  SLIDENODE_CARRIAGE: 0xfb7185, // Coral-Rose (#fb7185) — high contrast on Cobalt rails
  SELECTED: 0xffea00 // Bright Yellow (#ffea00)
};

const TORSIONBAR_AXIS_COLOR = KINEMATIC_COLORS.TORSIONBAR_AXIS;
const TORSIONBAR_ARM_COLOR = KINEMATIC_COLORS.TORSIONBAR_ARM;
const TORSIONBAR_CLAMP_COLOR = KINEMATIC_COLORS.TORSIONBAR_CLAMP;
const TORSIONBAR_SELECTED_COLOR = KINEMATIC_COLORS.SELECTED;
const RAIL_PATH_COLOR = KINEMATIC_COLORS.RAIL_PATH;
const RAIL_CAP_COLOR = KINEMATIC_COLORS.RAIL_CAP;
const SLIDENODE_COLLAR_COLOR = KINEMATIC_COLORS.SLIDENODE_CARRIAGE;
const SLIDENODE_SELECTED_COLOR = KINEMATIC_COLORS.SELECTED;

/**
 * Helper to create a 3D cylindrical segment between two Vector3 points.
 */
function createCylinderSegment(pA, pB, radiusTop, radiusBottom, radialSegments, material) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  if (len <= 0.0005) return null;
  const geom = new THREE.CylinderGeometry(radiusTop, radiusBottom, len, radialSegments);
  geom.translate(0, len / 2, 0);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.copy(pA);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return mesh;
}

/**
 * Creates a floating billboard label badge for a suspension element.
 * Headless-safe (Node.js test environments).
 */
export function createSuspensionLabelSprite(
  text,
  position,
  isSelected = false,
  badgeColor = '#00e676'
) {
  if (typeof document === 'undefined') {
    const dummy = new THREE.Sprite();
    dummy.position.copy(position);
    return dummy;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = isSelected ? 'rgba(255, 107, 0, 0.92)' : 'rgba(15, 23, 42, 0.85)';
  ctx.strokeStyle = isSelected ? '#ffffff' : badgeColor;
  ctx.lineWidth = 3;

  const r = 14;
  const w = 240;
  const h = 48;
  const x = 8;
  const y = 8;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 32);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false
  });

  const sprite = new THREE.Sprite(material);
  sprite.position.copy(position);
  sprite.scale.set(0.35, 0.088, 1);
  sprite.renderOrder = 999;
  return sprite;
}

/**
 * Builds the 3D visual group for all torsion bars (sway bars / anti-roll bars).
 *
 * @param {Array<object>} torsionBars - Array of normalized torsion bar objects
 * @param {Record<string, [number, number, number]|object>} nodesDict - Nodes dictionary
 * @param {object} [options] - Visual options
 * @param {string} [options.selectedTorsionBarName] - Currently selected torsion bar name
 * @param {boolean} [options.showLabels] - Whether to render text labels
 * @returns {THREE.Group} Three.js group
 */
export function buildTorsionBarsGroup(torsionBars, nodesDict, options = {}) {
  const group = new THREE.Group();
  group.name = 'TorsionBars_Visual_Group';

  if (!Array.isArray(torsionBars) || !nodesDict) return group;

  const selectedName = options.selectedTorsionBarName || null;
  const showLabels = options.showLabels !== false;

  for (const tb of torsionBars) {
    if (!tb || !tb.id1 || !tb.id2 || !tb.id3 || !tb.id4) continue;

    const n1 = nodesDict[tb.id1];
    const n2 = nodesDict[tb.id2];
    const n3 = nodesDict[tb.id3];
    const n4 = nodesDict[tb.id4];

    if (!n1 || !n2 || !n3 || !n4) continue;

    // Node coordinates in Three.js world
    const p1 = getNodeThreePos(n1);
    const p2 = getNodeThreePos(n2);
    const p3 = getNodeThreePos(n3);
    const p4 = getNodeThreePos(n4);

    if (!p1 || !p2 || !p3 || !p4) continue;

    const isSelected = selectedName && (tb.name === selectedName || tb.rawKey === selectedName);
    const axisColor = isSelected ? TORSIONBAR_SELECTED_COLOR : TORSIONBAR_AXIS_COLOR;
    const armColor = isSelected ? TORSIONBAR_SELECTED_COLOR : TORSIONBAR_ARM_COLOR;
    const clampColor = isSelected ? TORSIONBAR_SELECTED_COLOR : TORSIONBAR_CLAMP_COLOR;

    const tbUserData = {
      type: 'torsionbar',
      torsionBar: tb,
      name: tb.name,
      selectable: true
    };

    // 1. Central Torsion Axis (between id2 and id3)
    const axisDir = new THREE.Vector3().subVectors(p3, p2);
    const axisLength = axisDir.length();

    if (axisLength > 0.001) {
      const midPoint = new THREE.Vector3().addVectors(p2, p3).multiplyScalar(0.5);
      const axisMat = new THREE.MeshStandardMaterial({
        color: axisColor,
        roughness: 0.3,
        metalness: 0.8,
        emissive: isSelected ? 0x665500 : 0x093b35,
        emissiveIntensity: 0.55
      });

      const axisMesh = createCylinderSegment(p2, p3, 0.017, 0.017, 14, axisMat);
      if (axisMesh) {
        axisMesh.castShadow = true;
        axisMesh.receiveShadow = true;
        axisMesh.userData = tbUserData;
        group.add(axisMesh);

        // Opposing double-arc torque twist indicator at midpoint
        const arcGeom1 = new THREE.TorusGeometry(0.042, 0.0065, 8, 20, Math.PI * 0.78);
        const arcGeom2 = new THREE.TorusGeometry(0.042, 0.0065, 8, 20, Math.PI * 0.78);
        const ringMat = new THREE.MeshStandardMaterial({
          color: clampColor,
          roughness: 0.25,
          metalness: 0.85,
          emissive: axisColor,
          emissiveIntensity: 0.35
        });

        const ring1 = new THREE.Mesh(arcGeom1, ringMat);
        ring1.position.copy(midPoint);
        ring1.quaternion.copy(axisMesh.quaternion);
        ring1.rotateX(Math.PI / 2);
        ring1.userData = tbUserData;
        group.add(ring1);

        const ring2 = new THREE.Mesh(arcGeom2, ringMat);
        ring2.position.copy(midPoint);
        ring2.quaternion.copy(axisMesh.quaternion);
        ring2.rotateX(Math.PI / 2);
        ring2.rotateZ(Math.PI);
        ring2.userData = tbUserData;
        group.add(ring2);
      }

      // Billboard badge
      if (showLabels) {
        const springStr =
          tb.spring >= 1000 ? `${(tb.spring / 1000).toFixed(1)}k N/m` : `${tb.spring} N/m`;
        const labelPos = midPoint.clone().add(new THREE.Vector3(0, 0.09, 0));
        const badge = createSuspensionLabelSprite(
          `ARB: ${springStr}`,
          labelPos,
          isSelected,
          '#2dd4bf'
        );
        group.add(badge);
      }
    }

    // 2. 3D Tapered Tubular Lever Arms (id2 -> id1 and id3 -> id4) + End-Link Ball Joints
    const armMat = new THREE.MeshStandardMaterial({
      color: armColor,
      roughness: 0.32,
      metalness: 0.75,
      emissive: isSelected ? 0x665500 : 0x062e29,
      emissiveIntensity: 0.4
    });

    const arm1Mesh = createCylinderSegment(p2, p1, 0.013, 0.009, 10, armMat);
    if (arm1Mesh) {
      arm1Mesh.userData = tbUserData;
      group.add(arm1Mesh);
    }

    const arm2Mesh = createCylinderSegment(p3, p4, 0.013, 0.009, 10, armMat);
    if (arm2Mesh) {
      arm2Mesh.userData = tbUserData;
      group.add(arm2Mesh);
    }

    // End-link ball joints at id1 and id4
    const endJointGeom = new THREE.SphereGeometry(0.016, 10, 10);
    const clampMat = new THREE.MeshStandardMaterial({
      color: clampColor,
      roughness: 0.25,
      metalness: 0.9
    });
    const j1 = new THREE.Mesh(endJointGeom, clampMat);
    j1.position.copy(p1);
    j1.userData = tbUserData;
    group.add(j1);

    const j4 = new THREE.Mesh(endJointGeom, clampMat);
    j4.position.copy(p4);
    j4.userData = tbUserData;
    group.add(j4);

    // 3. Stepped Bushing Clamp Collars at pivots id2 and id3
    const axisNorm = axisLength > 0.001 ? axisDir.clone().normalize() : new THREE.Vector3(1, 0, 0);
    const collarQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      axisNorm
    );
    const bushingGeom = new THREE.CylinderGeometry(0.025, 0.025, 0.032, 12);
    const bushingMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.75,
      metalness: 0.25
    });
    const bandGeom = new THREE.CylinderGeometry(0.028, 0.028, 0.012, 12);

    for (const pivotPos of [p2, p3]) {
      const bushing = new THREE.Mesh(bushingGeom, bushingMat);
      bushing.position.copy(pivotPos);
      bushing.quaternion.copy(collarQuat);
      bushing.userData = tbUserData;
      group.add(bushing);

      const clampBand = new THREE.Mesh(bandGeom, clampMat);
      clampBand.position.copy(pivotPos);
      clampBand.quaternion.copy(collarQuat);
      clampBand.userData = tbUserData;
      group.add(clampBand);
    }
  }

  return group;
}

/**
 * Builds the 3D visual group for all rails and slidenodes.
 *
 * @param {Record<string, object>} rails - Rails map
 * @param {Array<object>} slideNodes - SlideNodes array
 * @param {Record<string, [number, number, number]|object>} nodesDict - Nodes dictionary
 * @param {object} [options] - Visual options
 * @param {string} [options.selectedRailOrNode] - Currently selected rail or slidenode
 * @returns {THREE.Group} Three.js group
 */
export function buildSlideNodesGroup(rails, slideNodes, nodesDict, options = {}) {
  const group = new THREE.Group();
  group.name = 'SlideNodes_Visual_Group';

  if (!nodesDict) return group;

  const selectedTarget = options.selectedRailOrNode || null;
  const showRails = options.showRails !== false;
  const showSlideNodes = options.showSlideNodes !== false;

  // Cache rail curves so SlideNodes can align tangentially & detect off-rail offset
  const railCurveMap = new Map();

  // --- 1. Build Rail Curves & Render Rails ---
  if (rails && typeof rails === 'object') {
    for (const [railName, rail] of Object.entries(rails)) {
      if (!rail || !Array.isArray(rail.links) || rail.links.length < 2) continue;

      const railPoints = [];
      for (const linkNodeId of rail.links) {
        const node = nodesDict[linkNodeId];
        if (node) {
          const pt = getNodeThreePos(node);
          if (pt) railPoints.push(pt);
        }
      }

      if (railPoints.length < 2) continue;

      const curve = new THREE.CatmullRomCurve3(railPoints, Boolean(rail.looped), 'centripetal');
      railCurveMap.set(railName, { curve, rail, railPoints });

      if (!showRails) continue;

      const isSelected = selectedTarget && railName === selectedTarget;
      const railColor = isSelected ? SLIDENODE_SELECTED_COLOR : RAIL_PATH_COLOR;

      // 4-sided chamfered square guide track (visually distinct from round |HYDRO cylinders)
      const tubeGeom = new THREE.TubeGeometry(
        curve,
        Math.max(railPoints.length * 8, 12),
        0.013,
        4,
        Boolean(rail.looped)
      );
      const tubeMat = new THREE.MeshStandardMaterial({
        color: railColor,
        roughness: 0.28,
        metalness: 0.85,
        flatShading: true,
        emissive: isSelected ? 0x665500 : 0x0b2545,
        emissiveIntensity: 0.45
      });

      const tubeMesh = new THREE.Mesh(tubeGeom, tubeMat);
      tubeMesh.userData = {
        type: 'rail',
        rail,
        railName,
        selectable: true
      };
      group.add(tubeMesh);

      // Waypoint diamond markers at intermediate rail link nodes
      if (railPoints.length > 2) {
        const waypointGeom = new THREE.OctahedronGeometry(0.017, 0);
        const waypointMat = new THREE.MeshStandardMaterial({
          color: RAIL_CAP_COLOR,
          metalness: 0.8,
          roughness: 0.25
        });
        const endIdx = rail.looped ? railPoints.length : railPoints.length - 1;
        for (let idx = rail.looped ? 0 : 1; idx < endIdx; idx++) {
          const wp = new THREE.Mesh(waypointGeom, waypointMat);
          wp.position.copy(railPoints[idx]);
          wp.userData = tubeMesh.userData;
          group.add(wp);
        }
      }

      // Perpendicular hex/disc end-stop flanges (if capped and not looped)
      if (rail.capped !== false && !rail.looped) {
        const flangeGeom = new THREE.CylinderGeometry(0.025, 0.025, 0.012, 6);
        const capMat = new THREE.MeshStandardMaterial({
          color: isSelected ? SLIDENODE_SELECTED_COLOR : RAIL_CAP_COLOR,
          metalness: 0.9,
          roughness: 0.2
        });

        const startTangent = curve.getTangent(0).normalize();
        const startCap = new THREE.Mesh(flangeGeom, capMat);
        startCap.position.copy(railPoints[0]);
        startCap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), startTangent);
        startCap.userData = tubeMesh.userData;
        group.add(startCap);

        const endTangent = curve.getTangent(1).normalize();
        const endCap = new THREE.Mesh(flangeGeom, capMat);
        endCap.position.copy(railPoints[railPoints.length - 1]);
        endCap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), endTangent);
        endCap.userData = tubeMesh.userData;
        group.add(endCap);
      }
    }
  }

  // --- 2. Render SlideNodes ---
  if (showSlideNodes && Array.isArray(slideNodes)) {
    const upVec = new THREE.Vector3(0, 1, 0);

    for (const sn of slideNodes) {
      if (!sn || !sn.id) continue;

      const node = nodesDict[sn.id];
      if (!node) continue;

      const pos = getNodeThreePos(node);
      if (!pos) continue;

      const isSelected =
        selectedTarget && (sn.id === selectedTarget || sn.railName === selectedTarget);
      const collarColor = isSelected ? SLIDENODE_SELECTED_COLOR : SLIDENODE_COLLAR_COLOR;

      // Resolve rail tangent & nearest point on rail curve
      const railEntry = sn.railName ? railCurveMap.get(sn.railName) : null;
      let tangent = new THREE.Vector3(1, 0, 0);
      let closestOnRail = null;

      if (railEntry) {
        const samples = 24;
        let bestDistSq = Infinity;
        let bestU = 0.5;
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const pt = railEntry.curve.getPointAt(u);
          const dSq = pt.distanceToSquared(pos);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestU = u;
            closestOnRail = pt;
          }
        }
        tangent = railEntry.curve.getTangentAt(bestU).normalize();
      }

      const carriageQuat = new THREE.Quaternion().setFromUnitVectors(upVec, tangent);
      const snUserData = {
        type: 'slidenode',
        slideNode: sn,
        rail: railEntry?.rail || null,
        selectable: true
      };

      // Rail-aligned chamfered linear-bearing carriage sleeve
      const carriageGeom = new THREE.CylinderGeometry(0.024, 0.024, 0.044, 6);
      const collarMat = new THREE.MeshStandardMaterial({
        color: collarColor,
        roughness: 0.25,
        metalness: 0.85,
        flatShading: true,
        emissive: isSelected ? 0x665500 : 0x4c1122,
        emissiveIntensity: 0.5
      });

      const carriageMesh = new THREE.Mesh(carriageGeom, collarMat);
      carriageMesh.position.copy(pos);
      carriageMesh.quaternion.copy(carriageQuat);
      carriageMesh.userData = snUserData;
      group.add(carriageMesh);

      // Opposing slide-direction chevrons (+/- along rail axis)
      const coneGeom = new THREE.ConeGeometry(0.013, 0.018, 6);
      const coneMat = new THREE.MeshStandardMaterial({
        color: isSelected ? SLIDENODE_SELECTED_COLOR : 0xfda4af,
        roughness: 0.25,
        metalness: 0.85
      });

      const conePlus = new THREE.Mesh(coneGeom, coneMat);
      conePlus.position.copy(pos).addScaledVector(tangent, 0.034);
      conePlus.quaternion.copy(carriageQuat);
      conePlus.userData = snUserData;
      group.add(conePlus);

      const coneMinus = new THREE.Mesh(coneGeom, coneMat);
      coneMinus.position.copy(pos).addScaledVector(tangent, -0.034);
      coneMinus.quaternion.setFromUnitVectors(upVec, tangent.clone().negate());
      coneMinus.userData = snUserData;
      group.add(coneMinus);

      // Dotted alignment tether if SlideNode is offset from its rail curve
      if (closestOnRail && closestOnRail.distanceTo(pos) > 0.015) {
        const tetherGeom = new THREE.BufferGeometry().setFromPoints([pos, closestOnRail]);
        const tetherMat = new THREE.LineDashedMaterial({
          color: collarColor,
          dashSize: 0.02,
          gapSize: 0.015,
          transparent: true,
          opacity: 0.8
        });
        const tetherLine = new THREE.Line(tetherGeom, tetherMat);
        tetherLine.computeLineDistances();
        tetherLine.userData = snUserData;
        group.add(tetherLine);
      }

      // Tolerance halo if tolerance > 0
      if (sn.tolerance && sn.tolerance > 0.001) {
        const tolGeom = new THREE.SphereGeometry(sn.tolerance, 12, 12);
        const tolMat = new THREE.MeshBasicMaterial({
          color: collarColor,
          wireframe: true,
          transparent: true,
          opacity: isSelected ? 0.45 : 0.25
        });
        const tolMesh = new THREE.Mesh(tolGeom, tolMat);
        tolMesh.position.copy(pos);
        group.add(tolMesh);
      }
    }
  }

  return group;
}

/**
 * Extracts Three.js Vector3 from a node definition.
 */
function getNodeThreePos(node) {
  if (Array.isArray(node)) {
    return beamngToThree(node[0], node[1], node[2]);
  }
  if (node && typeof node === 'object') {
    const x = node.x ?? node.posX ?? 0;
    const y = node.y ?? node.posY ?? 0;
    const z = node.z ?? node.posZ ?? 0;
    return beamngToThree(x, y, z);
  }
  return null;
}
