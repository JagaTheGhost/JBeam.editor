/**
 * 3D Mechanism Visualizer for Thrusters, Couplers, and Props
 * Gives each non-beam JBeam mechanism a distinct 3D silhouette & color.
 */

import * as THREE from 'three';
import { beamngToThree } from './coordinateUtils.js';
import { computeTriggerPlacement } from '../jbeam/triggersMath.js';

export const MECHANISM_COLORS = {
  THRUSTER_NOZZLE: 0xf43f5e, // Rose-Crimson (#f43f5e)
  THRUSTER_PLUME: 0xfb923c, // Thrust Amber (#fb923c)
  COUPLER_RING: 0xa855f7, // Vivid Violet (#a855f7)
  PROP_SPINDLE: 0x38bdf8, // Sky-Cyan (#38bdf8)
  LIGHT_HEAD: 0xfde047, // Warm Headlight Yellow (#fde047)
  LIGHT_TAIL: 0xef4444 // Taillight / Brake Red (#ef4444)
};

function getNodePos(node) {
  if (!node) return null;
  if (Array.isArray(node)) return beamngToThree(node[0], node[1], node[2]);
  if (typeof node === 'object') {
    const x = node.x ?? node.posX ?? 0;
    const y = node.y ?? node.posY ?? 0;
    const z = node.z ?? node.posZ ?? 0;
    return beamngToThree(x, y, z);
  }
  return null;
}

/**
 * Builds a Three.js group containing 3D indicators for thrusters, couplers, and props.
 */
export function buildMechanismsGroup(
  { thrusters = [], couplers = [], props = [], lights = [], triggers = [] },
  nodesDict,
  options = {}
) {
  const group = new THREE.Group();
  group.name = 'Mechanisms_Visual_Group';
  if (!nodesDict) return group;

  const showThrusters = options.showThrusters !== false;
  const showCouplers = options.showCouplers !== false;
  const showProps = options.showProps !== false;
  const showLights = options.showLights !== false;
  const showTriggers = options.showTriggers !== false;
  const upVec = new THREE.Vector3(0, 1, 0);

  // 1. Thrusters: Rocket/Jet Nozzle Cone + Glowing Thrust Plume Arrow (id1 -> id2)
  if (showThrusters && thrusters.length > 0) {
    const nozzleMat = new THREE.MeshStandardMaterial({
      color: MECHANISM_COLORS.THRUSTER_NOZZLE,
      metalness: 0.75,
      roughness: 0.25,
      emissive: 0x4c0519,
      emissiveIntensity: 0.4
    });
    const plumeMat = new THREE.MeshStandardMaterial({
      color: MECHANISM_COLORS.THRUSTER_PLUME,
      emissive: MECHANISM_COLORS.THRUSTER_PLUME,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.85
    });

    for (const th of thrusters) {
      const p1 = getNodePos(nodesDict[th.id1]);
      const p2 = getNodePos(nodesDict[th.id2]);
      if (!p1 || !p2) continue;
      const dir = new THREE.Vector3().subVectors(p2, p1);
      if (dir.lengthSq() < 1e-6) continue;
      dir.normalize();

      const quat = new THREE.Quaternion().setFromUnitVectors(upVec, dir);
      const userData = { type: 'thruster', thruster: th, selectable: true };

      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.055, 10), nozzleMat);
      nozzle.position.copy(p1).addScaledVector(dir, 0.02);
      nozzle.quaternion.copy(quat);
      nozzle.userData = userData;
      group.add(nozzle);

      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.085, 8), plumeMat);
      plume.position.copy(p1).addScaledVector(dir, -0.045);
      plume.quaternion.setFromUnitVectors(upVec, dir.clone().negate());
      plume.userData = userData;
      group.add(plume);
    }
  }

  // 2. Couplers: Interlocking Latch Ring + Coupling Radius Halo
  if (showCouplers && couplers.length > 0) {
    const ringMat = new THREE.MeshStandardMaterial({
      color: MECHANISM_COLORS.COUPLER_RING,
      metalness: 0.85,
      roughness: 0.2,
      emissive: 0x3b0764,
      emissiveIntensity: 0.45
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: MECHANISM_COLORS.COUPLER_RING,
      wireframe: true,
      transparent: true,
      opacity: 0.28
    });

    for (const cp of couplers) {
      const p1 = getNodePos(nodesDict[cp.id1]);
      if (!p1) continue;
      const userData = { type: 'coupler', coupler: cp, selectable: true };

      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 8, 18), ringMat);
      ring1.position.copy(p1);
      ring1.userData = userData;
      group.add(ring1);

      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 8, 18), ringMat);
      ring2.position.copy(p1);
      ring2.rotation.x = Math.PI / 2;
      ring2.userData = userData;
      group.add(ring2);

      const radius = Math.min(0.25, Math.max(0.04, Number(cp.couplerRadius) || 0.06));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 10), haloMat);
      halo.position.copy(p1);
      group.add(halo);
    }
  }

  // 3. Props: Pivot Anchor Spindle + Orientation Axis (idRef -> idX / idY)
  if (showProps && props.length > 0) {
    const spindleMat = new THREE.MeshStandardMaterial({
      color: MECHANISM_COLORS.PROP_SPINDLE,
      metalness: 0.8,
      roughness: 0.25,
      emissive: 0x082f49,
      emissiveIntensity: 0.45
    });

    for (const pr of props) {
      const pRef = getNodePos(nodesDict[pr.idRef]);
      if (!pRef) continue;
      const userData = { type: 'prop', prop: pr, selectable: true };

      const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), spindleMat);
      hub.position.copy(pRef);
      hub.userData = userData;
      group.add(hub);

      const pX = pr.idX ? getNodePos(nodesDict[pr.idX]) : null;
      const pY = pr.idY ? getNodePos(nodesDict[pr.idY]) : null;
      if (pX && pY) {
        const vx = new THREE.Vector3().subVectors(pX, pRef).normalize();
        const vy = new THREE.Vector3().subVectors(pY, pRef).normalize();
        const vz = new THREE.Vector3().crossVectors(vx, vy).normalize();
        if (vz.lengthSq() > 0.01) {
          const spindle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.006, 0.006, 0.09, 8),
            spindleMat
          );
          spindle.position.copy(pRef).addScaledVector(vz, 0.045);
          spindle.quaternion.setFromUnitVectors(upVec, vz);
          spindle.userData = userData;
          group.add(spindle);
        }
      }
    }
  }

  // 4. Lights / Spotlights: Emitter Lens + Aim Cone Frustum
  if (showLights && lights.length > 0) {
    for (const lt of lights) {
      const pRef = getNodePos(nodesDict[lt.idRef]);
      if (!pRef) continue;
      const isRear = /tail|brake|reverse|rear|signal_r/i.test(lt.func || '');
      const color = isRear ? MECHANISM_COLORS.LIGHT_TAIL : MECHANISM_COLORS.LIGHT_HEAD;
      const userData = { type: 'light', light: lt, selectable: true };

      const lensMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.75,
        roughness: 0.2
      });
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), lensMat);
      lens.position.copy(pRef);
      lens.userData = userData;
      group.add(lens);

      const pX = lt.idX ? getNodePos(nodesDict[lt.idX]) : null;
      const pY = lt.idY ? getNodePos(nodesDict[lt.idY]) : null;
      let aimDir = new THREE.Vector3(0, 0, isRear ? 1 : -1);
      if (pX && pY) {
        const vx = new THREE.Vector3().subVectors(pX, pRef).normalize();
        const vy = new THREE.Vector3().subVectors(pY, pRef).normalize();
        const vz = new THREE.Vector3().crossVectors(vx, vy).normalize();
        if (vz.lengthSq() > 0.01) aimDir = vz;
      }

      const coneGeom = new THREE.ConeGeometry(0.065, 0.16, 12, 1, true);
      const coneMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const cone = new THREE.Mesh(coneGeom, coneMat);
      cone.position.copy(pRef).addScaledVector(aimDir, 0.08);
      cone.quaternion.setFromUnitVectors(upVec, aimDir.clone().negate());
      cone.userData = userData;
      group.add(cone);
    }
  }

  // 5. Triggers (triggers2 & legacy triggers): oriented box or sphere interaction zones
  if (showTriggers && triggers.length > 0) {
    for (const tr of triggers) {
      const placed = computeTriggerPlacement(tr, nodesDict);
      if (!placed) continue;
      const trigColor =
        Array.isArray(placed.color) && placed.color.length >= 3
          ? new THREE.Color(placed.color[0], placed.color[1], placed.color[2])
          : new THREE.Color(0xff9800);
      const userData = { type: 'trigger', trigger: tr, placement: placed, selectable: true };

      const centerThree = beamngToThree(placed.center[0], placed.center[1], placed.center[2]);
      if (placed.type === 'sphere') {
        const geom = new THREE.SphereGeometry(placed.radius, 14, 12);
        const fill = new THREE.Mesh(
          geom,
          new THREE.MeshBasicMaterial({
            color: trigColor,
            transparent: true,
            opacity: 0.28,
            depthWrite: false
          })
        );
        fill.position.copy(centerThree);
        fill.userData = userData;
        group.add(fill);

        const wire = new THREE.Mesh(
          geom,
          new THREE.MeshBasicMaterial({
            color: trigColor,
            wireframe: true,
            transparent: true,
            opacity: 0.75
          })
        );
        wire.position.copy(centerThree);
        wire.userData = userData;
        group.add(wire);
      } else {
        const geom = new THREE.BoxGeometry(
          Math.max(0.01, placed.size[0]),
          Math.max(0.01, placed.size[1]),
          Math.max(0.01, placed.size[2])
        );
        const axX = beamngToThree(
          placed.frame.X[0],
          placed.frame.X[1],
          placed.frame.X[2]
        ).normalize();
        const axY = beamngToThree(
          placed.frame.Y[0],
          placed.frame.Y[1],
          placed.frame.Y[2]
        ).normalize();
        const axZ = beamngToThree(
          placed.frame.Z[0],
          placed.frame.Z[1],
          placed.frame.Z[2]
        ).normalize();
        const basis = new THREE.Matrix4().makeBasis(axX, axY, axZ);

        const fill = new THREE.Mesh(
          geom,
          new THREE.MeshBasicMaterial({
            color: trigColor,
            transparent: true,
            opacity: 0.25,
            depthWrite: false
          })
        );
        fill.position.copy(centerThree);
        fill.quaternion.setFromRotationMatrix(basis);
        fill.userData = userData;
        group.add(fill);

        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geom),
          new THREE.LineBasicMaterial({ color: trigColor, transparent: true, opacity: 0.9 })
        );
        edges.position.copy(centerThree);
        edges.quaternion.setFromRotationMatrix(basis);
        edges.userData = userData;
        group.add(edges);
      }
    }
  }

  return group;
}
