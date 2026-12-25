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
 * Helper to create a crisp 2D line segment between two Vector3 points.
 */
function create2DSegment(pA, pB, colorHex, opacity = 1.0, dashed = false) {
  if (pA.distanceToSquared(pB) <= 1e-6) return null;
  const geom = new THREE.BufferGeometry().setFromPoints([pA, pB]);
  const mat = dashed
    ? new THREE.LineDashedMaterial({
        color: colorHex,
        dashSize: 0.035,
        gapSize: 0.02,
        transparent: true,
        opacity
      })
    : new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: opacity < 1,
        opacity
      });
  const line = new THREE.Line(geom, mat);
  if (dashed) line.computeLineDistances();
  return line;
}

/**
 * Helper to create a crisp 2D ring (LineLoop) centered at `center` perpendicular to `normal`.
 */
function create2DRing(center, normal, radius, colorHex, opacity = 0.9, segments = 24) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: opacity < 1,
    opacity
  });
  const loop = new THREE.LineLoop(geom, mat);
  loop.position.copy(center);
  if (normal && normal.lengthSq() > 1e-6) {
    loop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal.clone().normalize());
  }
  return loop;
}

/**
 * Helper to create a flat 2D diamond marker around `center`.
 */
function create2DDiamondMarker(center, radius, colorHex, opacity = 0.95) {
  const pts = [
    new THREE.Vector3(0, radius, 0),
    new THREE.Vector3(radius, 0, 0),
    new THREE.Vector3(0, -radius, 0),
    new THREE.Vector3(-radius, 0, 0)
  ];
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: opacity < 1, opacity });
  const loop = new THREE.LineLoop(geom, mat);
  loop.position.copy(center);
  return loop;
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
      const axisLine = create2DSegment(p2, p3, axisColor, 0.95);
      if (axisLine) {
        axisLine.userData = tbUserData;
        group.add(axisLine);

        const torqueRing = create2DRing(midPoint, axisDir, 0.045, clampColor, 0.85, 24);
        torqueRing.userData = tbUserData;
        group.add(torqueRing);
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

    // 2. Crisp 2D Lever Arms (id2 -> id1 and id3 -> id4) + 2D Joint Diamonds
    const arm1 = create2DSegment(p2, p1, armColor, 0.92);
    if (arm1) {
      arm1.userData = tbUserData;
      group.add(arm1);
    }
    const arm2 = create2DSegment(p3, p4, armColor, 0.92);
    if (arm2) {
      arm2.userData = tbUserData;
      group.add(arm2);
    }

    for (const endPos of [p1, p4]) {
      const jm = create2DDiamondMarker(endPos, 0.022, clampColor, 0.9);
      jm.userData = tbUserData;
      group.add(jm);
    }

    // 3. 2D Pivot Rings at id2 and id3
    const axisNorm = axisLength > 0.001 ? axisDir.clone().normalize() : new THREE.Vector3(1, 0, 0);
    for (const pivotPos of [p2, p3]) {
      const pRing = create2DRing(pivotPos, axisNorm, 0.028, clampColor, 0.88, 16);
      pRing.userData = tbUserData;
      group.add(pRing);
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

      // Crisp 2D polyline guide track (replaces heavy 3D TubeGeometry)
      const curvePts = curve.getPoints(Math.max(railPoints.length * 8, 12));
      const railGeom = new THREE.BufferGeometry().setFromPoints(curvePts);
      const railMat = new THREE.LineBasicMaterial({
        color: railColor,
        transparent: true,
        opacity: isSelected ? 1.0 : 0.92
      });
      const railUserData = {
        type: 'rail',
        rail,
        railName,
        selectable: true
      };
      const railLine = rail.looped
        ? new THREE.LineLoop(railGeom, railMat)
        : new THREE.Line(railGeom, railMat);
      railLine.userData = railUserData;
      group.add(railLine);

      // 2D diamond waypoint markers at intermediate rail link nodes
      if (railPoints.length > 2) {
        const endIdx = rail.looped ? railPoints.length : railPoints.length - 1;
        for (let idx = rail.looped ? 0 : 1; idx < endIdx; idx++) {
          const wp = create2DDiamondMarker(railPoints[idx], 0.022, RAIL_CAP_COLOR, 0.9);
          wp.userData = railUserData;
          group.add(wp);
        }
      }

      // 2D perpendicular end-stop rings (if capped and not looped)
      if (rail.capped !== false && !rail.looped) {
        const capColor = isSelected ? SLIDENODE_SELECTED_COLOR : RAIL_CAP_COLOR;
        const startCap = create2DRing(railPoints[0], curve.getTangent(0), 0.028, capColor, 0.9, 16);
        startCap.userData = railUserData;
        group.add(startCap);

        const endCap = create2DRing(
          railPoints[railPoints.length - 1],
          curve.getTangent(1),
          0.028,
          capColor,
          0.9,
          16
        );
        endCap.userData = railUserData;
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

      // Crisp 2D linear-bearing ring + diamond marker (replaces 3D cylinder & cones)
      const collarRing = create2DRing(pos, tangent, 0.032, collarColor, 0.95, 20);
      collarRing.userData = snUserData;
      group.add(collarRing);

      const snMarker = create2DDiamondMarker(pos, 0.024, collarColor, 0.95);
      snMarker.userData = snUserData;
      group.add(snMarker);

      // 2D dashed alignment tether if SlideNode is offset from its rail curve
      if (closestOnRail && closestOnRail.distanceTo(pos) > 0.015) {
        const tetherLine = create2DSegment(pos, closestOnRail, collarColor, 0.85, true);
        if (tetherLine) {
          tetherLine.userData = snUserData;
          group.add(tetherLine);
        }
      }

      // 2D tolerance ring if tolerance > 0 (replaces heavy 3D wireframe sphere)
      if (sn.tolerance && sn.tolerance > 0.001) {
        const tolRing = create2DRing(
          pos,
          tangent,
          sn.tolerance,
          collarColor,
          isSelected ? 0.65 : 0.35,
          24
        );
        group.add(tolRing);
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
