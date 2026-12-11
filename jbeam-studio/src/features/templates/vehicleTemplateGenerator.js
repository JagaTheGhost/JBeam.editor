/**
 * JBeam Studio - Vehicle Mod Template Generator
 * Generates BeamNG.drive compliant starter vehicles, props, and empty scaffolds with:
 * - Parallel double-wishbone F/R suspension + triangulated ladder/unibody frame
 * - Breakable & interactable modular body parts (hood, doors, trunk/tailgate, bumpers)
 *   with breakGroup, deformGroup, triggers2, triggerEventLinks2, and advancedCouplerControl
 * - Complete powertrain (engine, fuelTank energyStorage, vehicleController, gearbox, transfercase/diffs, spindles)
 * - Numerically stable pressureWheels with 3D tire+rim flexbody meshes (wheel_F_5/R_5 compatible)
 * - Archetype-distinct multi-material Collada (.dae) 3D meshes
 * - Multiple .pc configurations (format 2) + info_<config>.json
 */

export const VEHICLE_ARCHETYPES = {
  sports: {
    id: 'sports',
    label: 'Sports / Coupe',
    description: '2.55m wheelbase, low center of gravity, stiff suspension, RWD.',
    type: 'Car',
    wheelbase: 2.55,
    trackWidth: 1.64,
    drivetrain: 'rwd',
    zFloor: 0.24,
    zRoof: 1.24,
    wheelRadius: 0.32,
    tireWidth: 0.235,
    springF: 52000,
    springR: 48000,
    maxRPM: 7600,
    peakTorque: 410,
    variantConfig: {
      file: 'sport_track',
      name: 'Track Spec',
      description: 'Stiffer track springs and wider stance.',
      trackOffset: 0.03,
      springMult: 1.25,
      paint: [0.82, 0.1, 0.12, 1.2]
    }
  },
  sedan: {
    id: 'sedan',
    label: 'Unibody Sedan',
    description: '2.75m wheelbase, balanced ride height, independent F/R suspension.',
    type: 'Car',
    wheelbase: 2.75,
    trackWidth: 1.6,
    drivetrain: 'fwd',
    zFloor: 0.28,
    zRoof: 1.4,
    wheelRadius: 0.32,
    tireWidth: 0.215,
    springF: 40000,
    springR: 38000,
    maxRPM: 6600,
    peakTorque: 310,
    variantConfig: {
      file: 'touring',
      name: 'Touring',
      description: 'Balanced highway touring setup.',
      trackOffset: 0.01,
      springMult: 0.92,
      paint: [0.16, 0.24, 0.38, 1.2]
    }
  },
  truck: {
    id: 'truck',
    label: 'Body-on-Frame Truck / 4x4',
    description: '3.25m wheelbase, ladder frame rails, high clearance, 4WD.',
    type: 'Truck',
    wheelbase: 3.25,
    trackWidth: 1.78,
    drivetrain: 'awd',
    zFloor: 0.42,
    zRoof: 1.78,
    wheelRadius: 0.4,
    tireWidth: 0.265,
    springF: 64000,
    springR: 70000,
    maxRPM: 5600,
    peakTorque: 580,
    variantConfig: {
      file: 'offroad',
      name: '4x4 Off-Road',
      description: 'Wide off-road stance and heavy-duty springs.',
      trackOffset: 0.05,
      springMult: 1.15,
      paint: [0.18, 0.42, 0.22, 1.2]
    }
  },
  race: {
    id: 'race',
    label: 'Track / GT Race Car',
    description: '2.60m wheelbase, wide 1.72m track, stiff coilovers, sequential RWD.',
    type: 'Car',
    wheelbase: 2.6,
    trackWidth: 1.72,
    drivetrain: 'rwd',
    zFloor: 0.21,
    zRoof: 1.18,
    wheelRadius: 0.33,
    tireWidth: 0.275,
    springF: 74000,
    springR: 70000,
    maxRPM: 8500,
    peakTorque: 490,
    variantConfig: {
      file: 'gt_endurance',
      name: 'GT Endurance',
      description: 'Maximum downforce wing and endurance spring rates.',
      trackOffset: 0.04,
      springMult: 1.2,
      paint: [0.95, 0.52, 0.05, 1.2]
    }
  },
  prop: {
    id: 'prop',
    label: 'Prop / Static Object',
    description: 'Rigid 3D barrier prop with breakable beacon & starter .dae.',
    type: 'Prop',
    wheelbase: 1.4,
    trackWidth: 1.2,
    drivetrain: 'rwd',
    zFloor: 0.05,
    zRoof: 1.05,
    wheelRadius: 0.3,
    tireWidth: 0.2,
    springF: 0,
    springR: 0,
    maxRPM: 0,
    peakTorque: 0,
    variantConfig: null
  },
  none: {
    id: 'none',
    label: 'No Preset',
    description: 'Minimal empty vehicle scaffold.',
    type: 'Car',
    wheelbase: 2.6,
    trackWidth: 1.64,
    drivetrain: 'rwd',
    zFloor: 0.24,
    zRoof: 1.28,
    wheelRadius: 0.32,
    tireWidth: 0.235,
    springF: 0,
    springR: 0,
    maxRPM: 0,
    peakTorque: 0,
    variantConfig: null
  }
};

export function sanitizeVehicleId(rawId) {
  if (!rawId) return 'new_vehicle';
  return (
    rawId
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '') || 'new_vehicle'
  );
}

function createMeshBuffer() {
  return { positions: [], groups: new Map() };
}

function pushTriIndices(buf, groupKey, base, tris) {
  if (!buf.groups.has(groupKey)) buf.groups.set(groupKey, []);
  const indices = buf.groups.get(groupKey);
  for (const idx of tris) indices.push(base + idx);
}

function appendBoxToGroup(
  buf,
  groupKey,
  x0,
  x1,
  y0,
  y1,
  z0,
  z1,
  topScaleX = 1.0,
  topInsetYFront = 0,
  topInsetYRear = 0,
  botScaleX = 1.0
) {
  const base = buf.positions.length / 3;
  const cx = (x0 + x1) * 0.5;
  const hwBot = (x1 - x0) * 0.5 * botScaleX;
  const hwTop = (x1 - x0) * 0.5 * topScaleX;
  const verts = [
    cx - hwBot,
    y0,
    z0,
    cx + hwBot,
    y0,
    z0,
    cx + hwBot,
    y1,
    z0,
    cx - hwBot,
    y1,
    z0,
    cx - hwTop,
    y0 + topInsetYFront,
    z1,
    cx + hwTop,
    y0 + topInsetYFront,
    z1,
    cx + hwTop,
    y1 - topInsetYRear,
    z1,
    cx - hwTop,
    y1 - topInsetYRear,
    z1
  ];
  for (const v of verts) buf.positions.push(Number(v.toFixed(4)));

  pushTriIndices(
    buf,
    groupKey,
    base,
    [
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1,
      2, 6, 1, 6, 5
    ]
  );
}

function appendCylinderX(buf, groupKey, cx, cy, cz, radius, width, segments = 20) {
  const x0 = cx - width * 0.5;
  const x1 = cx + width * 0.5;
  const base = buf.positions.length / 3;

  buf.positions.push(Number(x0.toFixed(4)), Number(cy.toFixed(4)), Number(cz.toFixed(4)));
  buf.positions.push(Number(x1.toFixed(4)), Number(cy.toFixed(4)), Number(cz.toFixed(4)));

  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const py = cy + Math.cos(a) * radius;
    const pz = cz + Math.sin(a) * radius;
    buf.positions.push(Number(x0.toFixed(4)), Number(py.toFixed(4)), Number(pz.toFixed(4)));
    buf.positions.push(Number(x1.toFixed(4)), Number(py.toFixed(4)), Number(pz.toFixed(4)));
  }

  if (!buf.groups.has(groupKey)) buf.groups.set(groupKey, []);
  const indices = buf.groups.get(groupKey);

  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    const l0 = base + 2 + i * 2;
    const r0 = base + 3 + i * 2;
    const l1 = base + 2 + next * 2;
    const r1 = base + 3 + next * 2;

    indices.push(base, l1, l0);
    indices.push(base + 1, r0, r1);
    indices.push(l0, l1, r1);
    indices.push(l0, r1, r0);
  }
}

function appendSpokedWheelX(
  buf,
  tireMat,
  rimMat,
  cx,
  cy,
  cz,
  radius,
  width,
  spokes = 5,
  segments = 20
) {
  // Outer tire with slightly narrower outer tread
  appendCylinderX(buf, tireMat, cx, cy, cz, radius, width, segments);
  // Alloy rim barrel + hub
  const rimR = radius * 0.62;
  appendCylinderX(buf, rimMat, cx, cy, cz, rimR, width * 1.01, Math.max(12, segments - 4));
  appendCylinderX(buf, rimMat, cx, cy, cz, rimR * 0.3, width * 1.05, 10);

  // 3D spokes on outer face
  const dir = cx < 0 ? -1 : 1;
  const faceX = cx + dir * (width * 0.5);
  const spokeThick = 0.024;
  for (let i = 0; i < spokes; i++) {
    const angle = (i / spokes) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const rIn = rimR * 0.25;
    const rOut = rimR * 0.94;
    const my = cy + cos * (rIn + rOut) * 0.5;
    const mz = cz + sin * (rIn + rOut) * 0.5;
    const halfLen = (rOut - rIn) * 0.5;
    const dy = cos * halfLen;
    const dz = sin * halfLen;
    const py = -sin * spokeThick * 0.5;
    const pz = cos * spokeThick * 0.5;
    const xA = faceX - dir * 0.015;
    const xB = faceX + dir * 0.012;
    const base = buf.positions.length / 3;
    const pts = [
      xA,
      my - dy - py,
      mz - dz - pz,
      xA,
      my + dy - py,
      mz + dz - pz,
      xA,
      my + dy + py,
      mz + dz + pz,
      xA,
      my - dy + py,
      mz - dz + pz,
      xB,
      my - dy - py,
      mz - dz - pz,
      xB,
      my + dy - py,
      mz + dz - pz,
      xB,
      my + dy + py,
      mz + dz + pz,
      xB,
      my - dy + py,
      mz - dz + pz
    ];
    for (const v of pts) buf.positions.push(Number(v.toFixed(4)));
    pushTriIndices(
      buf,
      rimMat,
      base,
      [
        0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1,
        2, 6, 1, 6, 5
      ]
    );
  }
}

function appendSteeringWheel(buf, rimMat, frameMat, cx, cy, cz, radius = 0.17) {
  const segs = 16;
  const tube = 0.018;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const px = cx + Math.cos(a) * radius;
    const pz = cz + Math.sin(a) * radius;
    appendBoxToGroup(buf, rimMat, px - tube, px + tube, cy - tube, cy + tube, pz - tube, pz + tube);
  }
  appendBoxToGroup(
    buf,
    frameMat,
    cx - radius * 0.9,
    cx + radius * 0.9,
    cy - 0.012,
    cy + 0.012,
    cz - 0.018,
    cz + 0.018
  );
  appendBoxToGroup(
    buf,
    frameMat,
    cx - 0.022,
    cx + 0.022,
    cy - 0.012,
    cy + 0.012,
    cz - radius * 0.9,
    cz
  );
  appendBoxToGroup(buf, frameMat, cx - 0.04, cx + 0.04, cy - 0.02, cy + 0.04, cz - 0.04, cz + 0.04);
}

/**
 * Generates an archetype-distinct Collada 1.4.1 (.dae) file with separate
 * body, frame, glass, hood, doors, trunk/tailgate, front/rear bumpers,
 * steering wheel, and 3D spoked wheel+rim submeshes.
 */
export function generateStarterDae(
  id,
  {
    archetype = 'sports',
    halfX = 0.78,
    trackWidth = 1.64,
    yFront = -1.75,
    yRear = 1.75,
    yAxleF = -1.3,
    yAxleR = 1.3,
    zFloor = 0.24,
    zRoof = 1.24,
    wheelRadius = 0.32,
    tireWidth = 0.235
  }
) {
  const submeshes = [];
  const totalLen = yRear - yFront;
  const waistZ = zFloor + (zRoof - zFloor) * 0.48;
  const paintMat = `${id}_paint-material`;
  const frameMat = `${id}_frame-material`;
  const glassMat = `${id}_glass-material`;
  const tireMat = `${id}_tire-material`;
  const rimMat = `${id}_rim-material`;
  const lightMat = `${id}_light-material`;

  const bodyBuf = createMeshBuffer();
  const frameBuf = createMeshBuffer();
  const hoodBuf = createMeshBuffer();
  const trunkBuf = createMeshBuffer();
  const doorFLBuf = createMeshBuffer();
  const doorFRBuf = createMeshBuffer();
  const bumperFBuf = createMeshBuffer();
  const bumperRBuf = createMeshBuffer();
  const steerBuf = createMeshBuffer();

  if (archetype === 'prop') {
    // Concrete/Steel Jersey Barrier + Breakable Beacon Top
    appendBoxToGroup(bodyBuf, frameMat, -halfX, halfX, yFront, yRear, zFloor, zFloor + 0.22, 0.96);
    appendBoxToGroup(
      bodyBuf,
      paintMat,
      -halfX * 0.88,
      halfX * 0.88,
      yFront * 0.92,
      yRear * 0.92,
      zFloor + 0.22,
      zFloor + 0.56,
      0.7
    );
    appendBoxToGroup(
      bodyBuf,
      frameMat,
      -halfX * 0.58,
      halfX * 0.58,
      yFront * 0.86,
      yRear * 0.86,
      zFloor + 0.56,
      zFloor + 0.66,
      0.95
    );
    submeshes.push({ id: `${id}_body`, buf: bodyBuf });

    const topBuf = createMeshBuffer();
    appendBoxToGroup(topBuf, frameMat, -0.05, 0.05, -0.05, 0.05, zFloor + 0.66, zRoof - 0.12);
    appendBoxToGroup(topBuf, lightMat, -0.1, 0.1, -0.1, 0.1, zRoof - 0.12, zRoof, 0.85);
    submeshes.push({ id: `${id}_top`, buf: topBuf });
  } else {
    const effectiveArch = archetype === 'none' ? 'sports' : archetype;

    // 1. Chassis Frame Submesh
    const railX = halfX * 0.56;
    appendBoxToGroup(
      frameBuf,
      frameMat,
      -railX - 0.07,
      -railX + 0.07,
      yFront + 0.12,
      yRear - 0.12,
      zFloor - 0.02,
      zFloor + 0.14
    );
    appendBoxToGroup(
      frameBuf,
      frameMat,
      railX - 0.07,
      railX + 0.07,
      yFront + 0.12,
      yRear - 0.12,
      zFloor - 0.02,
      zFloor + 0.14
    );
    appendBoxToGroup(
      frameBuf,
      frameMat,
      -railX,
      railX,
      yAxleF - 0.06,
      yAxleF + 0.06,
      zFloor,
      zFloor + 0.12
    );
    appendBoxToGroup(
      frameBuf,
      frameMat,
      -railX,
      railX,
      yAxleR - 0.06,
      yAxleR + 0.06,
      zFloor,
      zFloor + 0.12
    );
    appendBoxToGroup(
      frameBuf,
      frameMat,
      -halfX * 0.82,
      halfX * 0.82,
      yAxleF + 0.35,
      yAxleR - 0.35,
      zFloor,
      zFloor + 0.06
    );

    // 2. Front & Rear Bumpers (separate breakable submeshes)
    const bFStart = yFront - 0.11;
    const bFEnd = yFront + 0.16;
    const bRStart = yRear - 0.16;
    const bREnd = yRear + 0.11;
    appendBoxToGroup(
      bumperFBuf,
      paintMat,
      -halfX * 0.98,
      halfX * 0.98,
      bFStart,
      bFEnd,
      zFloor + 0.02,
      zFloor + 0.28,
      0.95,
      0.05,
      0
    );
    appendBoxToGroup(
      bumperFBuf,
      frameMat,
      -halfX * 0.6,
      halfX * 0.6,
      bFStart - 0.015,
      bFStart + 0.05,
      zFloor + 0.05,
      zFloor + 0.22
    );
    appendBoxToGroup(
      bumperRBuf,
      paintMat,
      -halfX * 0.98,
      halfX * 0.98,
      bRStart,
      bREnd,
      zFloor + 0.02,
      zFloor + 0.28,
      0.95,
      0,
      0.05
    );
    appendBoxToGroup(
      bumperRBuf,
      frameMat,
      -halfX * 0.52,
      halfX * 0.52,
      bREnd - 0.05,
      bREnd + 0.015,
      zFloor + 0.03,
      zFloor + 0.14
    );
    // Exhaust tips on rear bumper
    appendBoxToGroup(
      bumperRBuf,
      rimMat,
      -halfX * 0.68,
      -halfX * 0.58,
      bREnd - 0.02,
      bREnd + 0.04,
      zFloor + 0.04,
      zFloor + 0.1
    );
    appendBoxToGroup(
      bumperRBuf,
      rimMat,
      halfX * 0.58,
      halfX * 0.68,
      bREnd - 0.02,
      bREnd + 0.04,
      zFloor + 0.04,
      zFloor + 0.1
    );

    // Headlights & Taillights on body
    const zLight = waistZ - 0.12;
    appendBoxToGroup(
      bodyBuf,
      lightMat,
      -halfX * 0.92,
      -halfX * 0.62,
      yFront + 0.08,
      yFront + 0.18,
      zLight,
      zLight + 0.1
    );
    appendBoxToGroup(
      bodyBuf,
      lightMat,
      halfX * 0.62,
      halfX * 0.92,
      yFront + 0.08,
      yFront + 0.18,
      zLight,
      zLight + 0.1
    );
    appendBoxToGroup(
      bodyBuf,
      lightMat,
      -halfX * 0.92,
      -halfX * 0.58,
      yRear - 0.18,
      yRear - 0.08,
      zLight + 0.02,
      zLight + 0.11
    );
    appendBoxToGroup(
      bodyBuf,
      lightMat,
      halfX * 0.58,
      halfX * 0.92,
      yRear - 0.18,
      yRear - 0.08,
      zLight + 0.02,
      zLight + 0.11
    );

    let spokes = 5;
    if (effectiveArch === 'truck') {
      spokes = 6;
      const cabFrontY = yFront + totalLen * 0.28;
      const cabRearY = yFront + totalLen * 0.58;
      const bedZ = zFloor + (zRoof - zFloor) * 0.44;
      // Hood
      appendBoxToGroup(
        hoodBuf,
        paintMat,
        -halfX * 0.88,
        halfX * 0.88,
        yFront + 0.14,
        cabFrontY,
        bedZ - 0.06,
        bedZ + 0.04,
        0.94,
        0.04,
        0
      );
      // Front fenders & grille
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX,
        halfX,
        yFront + 0.14,
        cabFrontY,
        zFloor + 0.12,
        bedZ - 0.06,
        0.98
      );
      // Doors
      appendBoxToGroup(
        doorFRBuf,
        paintMat,
        -halfX * 0.99,
        -halfX * 0.85,
        cabFrontY + 0.02,
        cabRearY - 0.04,
        zFloor + 0.14,
        bedZ
      );
      appendBoxToGroup(
        doorFRBuf,
        glassMat,
        -halfX * 0.95,
        -halfX * 0.87,
        cabFrontY + 0.1,
        cabRearY - 0.08,
        bedZ,
        zRoof - 0.06,
        0.9,
        0.16,
        0.02
      );
      appendBoxToGroup(
        doorFLBuf,
        paintMat,
        halfX * 0.85,
        halfX * 0.99,
        cabFrontY + 0.02,
        cabRearY - 0.04,
        zFloor + 0.14,
        bedZ
      );
      appendBoxToGroup(
        doorFLBuf,
        glassMat,
        halfX * 0.87,
        halfX * 0.95,
        cabFrontY + 0.1,
        cabRearY - 0.08,
        bedZ,
        zRoof - 0.06,
        0.9,
        0.16,
        0.02
      );
      // Cab roof & windshield
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX * 0.88,
        halfX * 0.88,
        cabFrontY,
        cabRearY,
        bedZ,
        zRoof,
        0.88,
        0.24,
        0.05
      );
      appendBoxToGroup(
        bodyBuf,
        glassMat,
        -halfX * 0.8,
        halfX * 0.8,
        cabFrontY - 0.01,
        cabFrontY + 0.26,
        bedZ + 0.02,
        zRoof - 0.05,
        0.92,
        0.2,
        0
      );
      // Roof offroad lightbar
      appendBoxToGroup(
        frameBuf,
        frameMat,
        -halfX * 0.68,
        halfX * 0.68,
        cabFrontY + 0.16,
        cabFrontY + 0.26,
        zRoof,
        zRoof + 0.07
      );
      // Open cargo bed + separate tailgate
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX,
        halfX,
        cabRearY + 0.03,
        yRear - 0.12,
        zFloor + 0.12,
        zFloor + 0.26
      );
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX,
        -halfX + 0.14,
        cabRearY + 0.03,
        yRear - 0.12,
        zFloor + 0.26,
        bedZ
      );
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        halfX - 0.14,
        halfX,
        cabRearY + 0.03,
        yRear - 0.12,
        zFloor + 0.26,
        bedZ
      );
      appendBoxToGroup(
        trunkBuf,
        paintMat,
        -halfX + 0.14,
        halfX - 0.14,
        yRear - 0.22,
        yRear - 0.12,
        zFloor + 0.26,
        bedZ
      );
      // Bullbar
      appendBoxToGroup(
        bumperFBuf,
        frameMat,
        -halfX * 0.62,
        halfX * 0.62,
        bFStart - 0.06,
        bFStart + 0.02,
        zFloor + 0.16,
        bedZ - 0.04
      );
    } else if (effectiveArch === 'sedan') {
      spokes = 10;
      const hoodEndY = yFront + totalLen * 0.28;
      const doorEndY = yFront + totalLen * 0.66;
      const trunkStartY = yFront + totalLen * 0.74;
      appendBoxToGroup(
        hoodBuf,
        paintMat,
        -halfX * 0.84,
        halfX * 0.84,
        yFront + 0.14,
        hoodEndY,
        waistZ - 0.05,
        waistZ + 0.03,
        0.95,
        0.05,
        0
      );
      appendBoxToGroup(
        trunkBuf,
        paintMat,
        -halfX * 0.86,
        halfX * 0.86,
        trunkStartY,
        yRear - 0.12,
        waistZ - 0.04,
        waistZ + 0.04,
        0.94,
        0,
        0.04
      );
      // Lower body
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX,
        halfX,
        yFront + 0.14,
        yRear - 0.12,
        zFloor,
        waistZ,
        0.98,
        0.06,
        0.04
      );
      // Doors
      appendBoxToGroup(
        doorFRBuf,
        paintMat,
        -halfX * 1.01,
        -halfX * 0.88,
        hoodEndY + 0.02,
        doorEndY,
        zFloor + 0.06,
        waistZ
      );
      appendBoxToGroup(
        doorFRBuf,
        glassMat,
        -halfX * 0.94,
        -halfX * 0.86,
        hoodEndY + 0.18,
        doorEndY - 0.04,
        waistZ,
        zRoof - 0.05,
        0.9,
        0.24,
        0.04
      );
      appendBoxToGroup(
        doorFLBuf,
        paintMat,
        halfX * 0.88,
        halfX * 1.01,
        hoodEndY + 0.02,
        doorEndY,
        zFloor + 0.06,
        waistZ
      );
      appendBoxToGroup(
        doorFLBuf,
        glassMat,
        halfX * 0.86,
        halfX * 0.94,
        hoodEndY + 0.18,
        doorEndY - 0.04,
        waistZ,
        zRoof - 0.05,
        0.9,
        0.24,
        0.04
      );
      // Cabin & glass
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX * 0.88,
        halfX * 0.88,
        hoodEndY,
        trunkStartY,
        waistZ,
        zRoof,
        0.84,
        0.34,
        0.28
      );
      appendBoxToGroup(
        bodyBuf,
        glassMat,
        -halfX * 0.8,
        halfX * 0.8,
        hoodEndY + 0.02,
        trunkStartY - 0.02,
        waistZ + 0.03,
        zRoof - 0.04,
        0.88,
        0.3,
        0.24
      );
    } else if (effectiveArch === 'race') {
      spokes = 12;
      const hoodEndY = yFront + totalLen * 0.32;
      const doorEndY = yFront + totalLen * 0.68;
      const cabinEndY = yFront + totalLen * 0.76;
      appendBoxToGroup(
        hoodBuf,
        paintMat,
        -halfX * 0.88,
        halfX * 0.88,
        yFront + 0.14,
        hoodEndY,
        waistZ - 0.05,
        waistZ + 0.03,
        0.94,
        0.08,
        0
      );
      appendBoxToGroup(
        hoodBuf,
        frameMat,
        -halfX * 0.32,
        halfX * 0.32,
        yFront + 0.45,
        hoodEndY - 0.1,
        waistZ + 0.02,
        waistZ + 0.06,
        0.88
      );
      appendBoxToGroup(
        trunkBuf,
        paintMat,
        -halfX * 0.86,
        halfX * 0.86,
        cabinEndY,
        yRear - 0.12,
        waistZ - 0.04,
        waistZ + 0.03,
        0.92
      );
      // Widebody flares & main shell
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX * 1.05,
        halfX * 1.05,
        yFront + 0.14,
        yRear - 0.12,
        zFloor,
        waistZ,
        0.96,
        0.1,
        0.04
      );
      // Doors
      appendBoxToGroup(
        doorFRBuf,
        paintMat,
        -halfX * 1.06,
        -halfX * 0.92,
        hoodEndY + 0.02,
        doorEndY,
        zFloor + 0.06,
        waistZ
      );
      appendBoxToGroup(
        doorFRBuf,
        glassMat,
        -halfX * 0.94,
        -halfX * 0.86,
        hoodEndY + 0.22,
        doorEndY - 0.04,
        waistZ,
        zRoof - 0.05,
        0.88,
        0.3,
        0.06
      );
      appendBoxToGroup(
        doorFLBuf,
        paintMat,
        halfX * 0.92,
        halfX * 1.06,
        hoodEndY + 0.02,
        doorEndY,
        zFloor + 0.06,
        waistZ
      );
      appendBoxToGroup(
        doorFLBuf,
        glassMat,
        halfX * 0.86,
        halfX * 0.94,
        hoodEndY + 0.22,
        doorEndY - 0.04,
        waistZ,
        zRoof - 0.05,
        0.88,
        0.3,
        0.06
      );
      // Cabin + roof scoop
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX * 0.86,
        halfX * 0.86,
        hoodEndY,
        cabinEndY,
        waistZ,
        zRoof,
        0.8,
        0.4,
        0.44
      );
      appendBoxToGroup(
        bodyBuf,
        glassMat,
        -halfX * 0.78,
        halfX * 0.78,
        hoodEndY + 0.03,
        cabinEndY - 0.03,
        waistZ + 0.03,
        zRoof - 0.04,
        0.84,
        0.36,
        0.38
      );
      appendBoxToGroup(
        frameBuf,
        frameMat,
        -0.14,
        0.14,
        hoodEndY + 0.45,
        cabinEndY - 0.22,
        zRoof,
        zRoof + 0.07,
        0.85
      );
      // Front splitter + tall rear GT wing
      appendBoxToGroup(
        frameBuf,
        frameMat,
        -halfX * 1.1,
        halfX * 1.1,
        yFront - 0.16,
        yFront + 0.16,
        zFloor - 0.02,
        zFloor + 0.04
      );
      const wingZ = waistZ + 0.3;
      appendBoxToGroup(
        frameBuf,
        frameMat,
        -halfX * 0.42,
        -halfX * 0.36,
        yRear - 0.26,
        yRear - 0.08,
        waistZ,
        wingZ
      );
      appendBoxToGroup(
        frameBuf,
        frameMat,
        halfX * 0.36,
        halfX * 0.42,
        yRear - 0.26,
        yRear - 0.08,
        waistZ,
        wingZ
      );
      appendBoxToGroup(
        frameBuf,
        frameMat,
        -halfX * 1.06,
        halfX * 1.06,
        yRear - 0.32,
        yRear + 0.04,
        wingZ,
        wingZ + 0.04
      );
    } else {
      // Sports / Coupe (also used for 'none' starter DAE)
      spokes = 5;
      const hoodEndY = yFront + totalLen * 0.33;
      const doorEndY = yFront + totalLen * 0.7;
      const cabinEndY = yFront + totalLen * 0.79;
      appendBoxToGroup(
        hoodBuf,
        paintMat,
        -halfX * 0.86,
        halfX * 0.86,
        yFront + 0.14,
        hoodEndY,
        waistZ - 0.05,
        waistZ + 0.03,
        0.94,
        0.08,
        0
      );
      appendBoxToGroup(
        hoodBuf,
        frameMat,
        -halfX * 0.28,
        halfX * 0.28,
        yFront + 0.5,
        hoodEndY - 0.12,
        waistZ + 0.02,
        waistZ + 0.05,
        0.88
      );
      appendBoxToGroup(
        trunkBuf,
        paintMat,
        -halfX * 0.84,
        halfX * 0.84,
        cabinEndY,
        yRear - 0.12,
        waistZ - 0.04,
        waistZ + 0.03,
        0.92
      );
      // Main body
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX,
        halfX,
        yFront + 0.14,
        yRear - 0.12,
        zFloor,
        waistZ,
        0.97,
        0.1,
        0.04
      );
      // Doors
      appendBoxToGroup(
        doorFRBuf,
        paintMat,
        -halfX * 1.01,
        -halfX * 0.88,
        hoodEndY + 0.02,
        doorEndY,
        zFloor + 0.05,
        waistZ
      );
      appendBoxToGroup(
        doorFRBuf,
        glassMat,
        -halfX * 0.93,
        -halfX * 0.85,
        hoodEndY + 0.22,
        doorEndY - 0.04,
        waistZ,
        zRoof - 0.05,
        0.88,
        0.3,
        0.08
      );
      appendBoxToGroup(
        doorFLBuf,
        paintMat,
        halfX * 0.88,
        halfX * 1.01,
        hoodEndY + 0.02,
        doorEndY,
        zFloor + 0.05,
        waistZ
      );
      appendBoxToGroup(
        doorFLBuf,
        glassMat,
        halfX * 0.85,
        halfX * 0.93,
        hoodEndY + 0.22,
        doorEndY - 0.04,
        waistZ,
        zRoof - 0.05,
        0.88,
        0.3,
        0.08
      );
      // Fastback greenhouse & spoiler
      appendBoxToGroup(
        bodyBuf,
        paintMat,
        -halfX * 0.88,
        halfX * 0.88,
        hoodEndY,
        cabinEndY,
        waistZ,
        zRoof,
        0.82,
        0.42,
        0.44
      );
      appendBoxToGroup(
        bodyBuf,
        glassMat,
        -halfX * 0.78,
        halfX * 0.78,
        hoodEndY + 0.03,
        cabinEndY - 0.03,
        waistZ + 0.03,
        zRoof - 0.04,
        0.86,
        0.38,
        0.38
      );
      appendBoxToGroup(
        frameBuf,
        frameMat,
        -halfX * 0.9,
        halfX * 0.9,
        yRear - 0.22,
        yRear - 0.02,
        waistZ + 0.02,
        waistZ + 0.09,
        0.94
      );
    }

    // Steering wheel at driver position
    appendSteeringWheel(steerBuf, rimMat, frameMat, 0.36, yAxleF * 0.36, zFloor + 0.62, 0.17);

    submeshes.push({ id: `${id}_frame`, buf: frameBuf });
    submeshes.push({ id: `${id}_body`, buf: bodyBuf });
    submeshes.push({ id: `${id}_hood`, buf: hoodBuf });
    submeshes.push({ id: `${id}_trunk`, buf: trunkBuf });
    submeshes.push({ id: `${id}_door_FR`, buf: doorFRBuf });
    submeshes.push({ id: `${id}_door_FL`, buf: doorFLBuf });
    submeshes.push({ id: `${id}_bumper_F`, buf: bumperFBuf });
    submeshes.push({ id: `${id}_bumper_R`, buf: bumperRBuf });
    submeshes.push({ id: `${id}_steeringwheel`, buf: steerBuf });

    // 4. 3D Wheel & Spoked Alloy Rim Submeshes (at exact axle coordinates)
    const wheelX = trackWidth * 0.5;
    const wheels = [
      { id: `${id}_wheel_FR`, x: -wheelX, y: yAxleF },
      { id: `${id}_wheel_FL`, x: wheelX, y: yAxleF },
      { id: `${id}_wheel_RR`, x: -wheelX, y: yAxleR },
      { id: `${id}_wheel_RL`, x: wheelX, y: yAxleR }
    ];
    for (const w of wheels) {
      const wBuf = createMeshBuffer();
      appendSpokedWheelX(
        wBuf,
        tireMat,
        rimMat,
        w.x,
        w.y,
        wheelRadius,
        wheelRadius,
        tireWidth,
        spokes,
        20
      );
      submeshes.push({ id: w.id, buf: wBuf });
    }
  }

  const geometriesXml = submeshes
    .map(({ id: gId, buf }) => {
      const triBlocks = Array.from(buf.groups.entries())
        .map(
          ([matSym, idxs]) =>
            `        <triangles material="${matSym}" count="${idxs.length / 3}">
          <input semantic="VERTEX" source="#${gId}-vertices" offset="0"/>
          <p>${idxs.join(' ')}</p>
        </triangles>`
        )
        .join('\n');

      return `    <geometry id="${gId}-mesh" name="${gId}">
      <mesh>
        <source id="${gId}-positions">
          <float_array id="${gId}-positions-array" count="${buf.positions.length}">${buf.positions.join(' ')}</float_array>
          <technique_common>
            <accessor source="#${gId}-positions-array" count="${buf.positions.length / 3}" stride="3">
              <param name="X" type="float"/>
              <param name="Y" type="float"/>
              <param name="Z" type="float"/>
            </accessor>
          </technique_common>
        </source>
        <vertices id="${gId}-vertices">
          <input semantic="POSITION" source="#${gId}-positions"/>
        </vertices>
${triBlocks}
      </mesh>
    </geometry>`;
    })
    .join('\n');

  const sceneNodesXml = submeshes
    .map(({ id: gId, buf }) => {
      const matBindings = Array.from(buf.groups.keys())
        .map(
          (matSym) => `              <instance_material symbol="${matSym}" target="#${matSym}"/>`
        )
        .join('\n');
      return `      <node id="${gId}" name="${gId}" type="NODE">
        <instance_geometry url="#${gId}-mesh">
          <bind_material>
            <technique_common>
${matBindings}
            </technique_common>
          </bind_material>
        </instance_geometry>
      </node>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset>
    <contributor><authoring_tool>JBeam Studio Template Generator</authoring_tool></contributor>
    <unit name="meter" meter="1"/>
    <up_axis>Z_UP</up_axis>
  </asset>
  <library_effects>
    <effect id="${id}_paint-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color>0.22 0.48 0.88 1</color></diffuse></lambert></technique></profile_COMMON></effect>
    <effect id="${id}_frame-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color>0.14 0.15 0.18 1</color></diffuse></lambert></technique></profile_COMMON></effect>
    <effect id="${id}_glass-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color>0.09 0.14 0.20 1</color></diffuse></lambert></technique></profile_COMMON></effect>
    <effect id="${id}_tire-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color>0.08 0.08 0.09 1</color></diffuse></lambert></technique></profile_COMMON></effect>
    <effect id="${id}_rim-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color>0.74 0.77 0.82 1</color></diffuse></lambert></technique></profile_COMMON></effect>
    <effect id="${id}_light-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color>0.96 0.90 0.72 1</color></diffuse></lambert></technique></profile_COMMON></effect>
  </library_effects>
  <library_materials>
    <material id="${id}_paint-material" name="${id}_paint"><instance_effect url="#${id}_paint-effect"/></material>
    <material id="${id}_frame-material" name="${id}_frame"><instance_effect url="#${id}_frame-effect"/></material>
    <material id="${id}_glass-material" name="${id}_glass"><instance_effect url="#${id}_glass-effect"/></material>
    <material id="${id}_tire-material" name="${id}_tire"><instance_effect url="#${id}_tire-effect"/></material>
    <material id="${id}_rim-material" name="${id}_rim"><instance_effect url="#${id}_rim-effect"/></material>
    <material id="${id}_light-material" name="${id}_light"><instance_effect url="#${id}_light-effect"/></material>
  </library_materials>
  <library_geometries>
${geometriesXml}
  </library_geometries>
  <library_visual_scenes>
    <visual_scene id="Scene" name="Scene">
${sceneNodesXml}
    </visual_scene>
  </library_visual_scenes>
  <scene>
    <instance_visual_scene url="#Scene"/>
  </scene>
</COLLADA>
`;
}

/**
 * Generates a complete BeamNG.drive mod folder structure for a new vehicle project.
 */
export function generateVehicleModFiles({
  vehicleId = 'new_vehicle',
  vehicleName = 'New Vehicle',
  author = 'BeamModder',
  archetype = 'sports',
  drivetrain,
  wheelbase,
  trackWidth,
  useModFolderLayout = true,
  includeStarterDae = true
} = {}) {
  const id = sanitizeVehicleId(vehicleId);
  const name = (vehicleName || 'New Vehicle').trim();
  const authorName = (author || 'BeamModder').trim();
  const spec = VEHICLE_ARCHETYPES[archetype] || VEHICLE_ARCHETYPES.sports;

  const wb = Number(wheelbase) > 0 ? Number(wheelbase) : spec.wheelbase;
  const tw = Number(trackWidth) > 0 ? Number(trackWidth) : spec.trackWidth;
  const drive = drivetrain || spec.drivetrain;

  const yAxleF = Number((-wb * 0.5).toFixed(3));
  const yAxleR = Number((wb * 0.5).toFixed(3));
  const yFront = Number((yAxleF - 0.58).toFixed(3));
  const yRear = Number((yAxleR + 0.58).toFixed(3));
  const xHalf = Number((tw * 0.5 - 0.14).toFixed(3));
  const zFloor = spec.zFloor;
  const zRoof = spec.zRoof;
  const zWheel = spec.wheelRadius;
  const tireW = spec.tireWidth;
  const xWheelInner = Number((tw * 0.5 - tireW * 0.45).toFixed(3));
  const xWheelOuter = Number((tw * 0.5 + tireW * 0.45).toFixed(3));

  const prefix = useModFolderLayout ? `vehicles/${id}/` : '';
  const files = {};

  // 1. info.json
  files[`${prefix}info.json`] = JSON.stringify(
    {
      Name: name,
      Author: authorName,
      Type: spec.type,
      Description: `${name} — created with JBeam Studio`,
      default_pc: 'default',
      'Body Style': spec.type,
      Drivetrain: spec.id === 'prop' || spec.id === 'none' ? 'N/A' : drive.toUpperCase()
    },
    null,
    2
  );

  // 2. info_default.json
  files[`${prefix}info_default.json`] = JSON.stringify(
    {
      Configuration: spec.id === 'prop' ? 'Default Prop' : 'Base',
      Description:
        spec.id === 'none'
          ? 'Empty starter configuration.'
          : `Standard ${spec.label} configuration.`,
      Drivetrain: spec.id === 'prop' || spec.id === 'none' ? 'N/A' : drive.toUpperCase(),
      Value: 25000
    },
    null,
    2
  );

  // 3. main.materials.json (BeamNG PBR materials)
  files[`${prefix}main.materials.json`] = JSON.stringify(
    {
      [`${id}_paint`]: {
        name: `${id}_paint`,
        mapTo: `${id}_paint`,
        class: 'Material',
        Stages: [{ color: [0.22, 0.48, 0.88, 1.0], metallicFactor: 0.45, roughnessFactor: 0.25 }]
      },
      [`${id}_frame`]: {
        name: `${id}_frame`,
        mapTo: `${id}_frame`,
        class: 'Material',
        Stages: [{ color: [0.14, 0.15, 0.18, 1.0], metallicFactor: 0.3, roughnessFactor: 0.65 }]
      },
      [`${id}_glass`]: {
        name: `${id}_glass`,
        mapTo: `${id}_glass`,
        class: 'Material',
        Stages: [{ color: [0.09, 0.14, 0.2, 1.0], metallicFactor: 0.1, roughnessFactor: 0.08 }]
      },
      [`${id}_tire`]: {
        name: `${id}_tire`,
        mapTo: `${id}_tire`,
        class: 'Material',
        Stages: [{ color: [0.08, 0.08, 0.09, 1.0], metallicFactor: 0.0, roughnessFactor: 0.85 }]
      },
      [`${id}_rim`]: {
        name: `${id}_rim`,
        mapTo: `${id}_rim`,
        class: 'Material',
        Stages: [{ color: [0.74, 0.77, 0.82, 1.0], metallicFactor: 0.85, roughnessFactor: 0.22 }]
      },
      [`${id}_light`]: {
        name: `${id}_light`,
        mapTo: `${id}_light`,
        class: 'Material',
        Stages: [{ color: [0.96, 0.9, 0.72, 1.0], metallicFactor: 0.1, roughnessFactor: 0.15 }]
      }
    },
    null,
    2
  );

  // 4. Starter .dae
  if (includeStarterDae) {
    files[`${prefix}${id}.dae`] = generateStarterDae(id, {
      archetype: spec.id,
      halfX: xHalf + 0.08,
      trackWidth: tw,
      yFront,
      yRear,
      yAxleF,
      yAxleR,
      zFloor,
      zRoof,
      wheelRadius: zWheel,
      tireWidth: tireW
    });
  }

  // Empty / No Preset minimal scaffold
  if (spec.id === 'none') {
    files[`${prefix}default.pc`] = JSON.stringify(
      {
        format: 2,
        model: id,
        mainPartName: id,
        Configuration: 'Base',
        parts: {},
        vars: {}
      },
      null,
      2
    );

    files[`${prefix}${id}.jbeam`] = `{
  "${id}": {
    "information": {
      "authors": "${authorName}",
      "name": "${name}"
    },
    "slotType": "main",
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"]
    ],
    "refNodes": [
      ["ref:", "back:", "left:", "up:", "leftCorner:", "rightCorner:"],
      ["n1r", "n2r", "n1l", "n3r", "n1l", "n1r"]
    ],${
      includeStarterDae
        ? `
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_body", ["${id}_base"]]
    ],`
        : ''
    }
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 10.0},
      {"group": "${id}_base"},
      {"collision": true},
      {"selfCollision": true},
      ["n1r", -${xHalf}, -0.8, ${zFloor}],
      ["n1l",  ${xHalf}, -0.8, ${zFloor}],
      ["n2r", -${xHalf},  0.8, ${zFloor}],
      ["n2l",  ${xHalf},  0.8, ${zFloor}],
      ["n3r", -${xHalf}, -0.8, ${Number((zFloor + 0.45).toFixed(3))}],
      ["n3l",  ${xHalf}, -0.8, ${Number((zFloor + 0.45).toFixed(3))}],
      ["n4r", -${xHalf},  0.8, ${Number((zFloor + 0.45).toFixed(3))}],
      ["n4l",  ${xHalf},  0.8, ${Number((zFloor + 0.45).toFixed(3))}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1800000, "beamDamp": 120},
      {"beamDeform": 120000, "beamStrength": "FLT_MAX"},
      ["n1r", "n1l"], ["n2r", "n2l"], ["n1r", "n2r"], ["n1l", "n2l"],
      ["n3r", "n3l"], ["n4r", "n4l"], ["n3r", "n4r"], ["n3l", "n4l"],
      ["n1r", "n3r"], ["n1l", "n3l"], ["n2r", "n4r"], ["n2l", "n4l"],
      ["n1r", "n2l"], ["n1l", "n2r"], ["n3r", "n4l"], ["n3l", "n4r"],
      ["n1r", "n3l"], ["n1l", "n3r"], ["n2r", "n4l"], ["n2l", "n4r"],
      ["n1r", "n4r"], ["n2r", "n3r"], ["n1l", "n4l"], ["n2l", "n3l"]
    ]
  }
}
`;
    return files;
  }

  // Prop-only generation with breakable top beacon & SPOTLIGHT
  if (spec.id === 'prop') {
    const zTopBase = Number((zFloor + 0.66).toFixed(3));
    files[`${prefix}default.pc`] = JSON.stringify(
      {
        format: 2,
        model: id,
        mainPartName: id,
        Configuration: 'Default Prop',
        parts: {},
        vars: {}
      },
      null,
      2
    );

    files[`${prefix}${id}.jbeam`] = `{
  "${id}": {
    "information": {
      "authors": "${authorName}",
      "name": "${name}"
    },
    "slotType": "main",
    "refNodes": [
      ["ref:", "back:", "left:", "up:", "leftCorner:", "rightCorner:"],
      ["p1r", "p2r", "p1l", "p3r", "p1l", "p1r"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_body", ["${id}_prop"]],
      ["${id}_top", ["${id}_prop_top"]]
    ],
    "props": [
      ["func", "mesh", "idRef:", "idX:", "idY:", "baseRotation", "rotation", "translation", "min", "max", "offset", "multiplier"],
      {"lightInnerAngle": 0, "lightOuterAngle": 140, "lightBrightness": 0.4, "lightRange": 25, "lightColor": {"r": 255, "g": 170, "b": 40, "a": 255}, "lightCastShadows": false},
      ["lowhighbeam", "SPOTLIGHT", "b1r", "b1l", "b2r", {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, 0, 0, 0, 1, {"baseTranslation": {"x": 0.08, "y": 0.08, "z": 0.12}, "deformGroup": "beacon_break"}]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 10.0},
      {"group": "${id}_prop"},
      {"collision": true},
      {"selfCollision": true},
      ["p1r", -${xHalf}, ${yFront}, ${zFloor}],
      ["p1l",  ${xHalf}, ${yFront}, ${zFloor}],
      ["p2r", -${xHalf}, ${yRear},  ${zFloor}],
      ["p2l",  ${xHalf}, ${yRear},  ${zFloor}],
      ["p3r", -${xHalf}, ${yFront}, ${zTopBase}],
      ["p3l",  ${xHalf}, ${yFront}, ${zTopBase}],
      ["p4r", -${xHalf}, ${yRear},  ${zTopBase}],
      ["p4l",  ${xHalf}, ${yRear},  ${zTopBase}],
      {"nodeWeight": 2.2},
      {"group": "${id}_prop_top"},
      ["b1r", -0.10, -0.10, ${zTopBase}],
      ["b1l",  0.10, -0.10, ${zTopBase}],
      ["b2r", -0.10,  0.10, ${zRoof}],
      ["b2l",  0.10,  0.10, ${zRoof}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1400000, "beamDamp": 100},
      {"beamDeform": 95000, "beamStrength": "FLT_MAX"},
      ["p1r", "p1l"], ["p2r", "p2l"], ["p1r", "p2r"], ["p1l", "p2l"],
      ["p3r", "p3l"], ["p4r", "p4l"], ["p3r", "p4r"], ["p3l", "p4l"],
      ["p1r", "p3r"], ["p1l", "p3l"], ["p2r", "p4r"], ["p2l", "p4l"],
      ["p1r", "p2l"], ["p1l", "p2r"], ["p3r", "p4l"], ["p3l", "p4r"],
      ["p1r", "p3l"], ["p1l", "p3r"], ["p2r", "p4l"], ["p2l", "p4r"],
      ["p1r", "p4r"], ["p2r", "p3r"], ["p1l", "p4l"], ["p2l", "p3l"],
      // Breakable beacon mast
      {"beamSpring": 420000, "beamDamp": 35},
      {"beamDeform": 14000, "beamStrength": "FLT_MAX"},
      {"deformGroup": "beacon_break"},
      ["b1r", "b1l"], ["b2r", "b2l"], ["b1r", "b2r"], ["b1l", "b2l"], ["b1r", "b2l"], ["b1l", "b2r"],
      {"beamStrength": 16000},
      {"breakGroup": "beacon_mount"},
      ["b1r", "p3r"], ["b1r", "p4r"], ["b1l", "p3l"], ["b1l", "p4l"],
      ["b1r", "p3l"], ["b1l", "p4r"],
      {"breakGroup": ""},
      {"deformGroup": ""}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "metal"},
      ["p1r", "p2l", "p1l"], ["p1r", "p2r", "p2l"],
      ["p3r", "p3l", "p4l"], ["p3r", "p4l", "p4r"]
    ]
  }
}
`;
    return files;
  }

  // 5. .pc configurations (default.pc + archetype variant)
  const pcParts = {
    [`${id}_body`]: `${id}_body`,
    [`${id}_hood`]: `${id}_hood`,
    [`${id}_trunk`]: `${id}_trunk`,
    [`${id}_door_FR`]: `${id}_door_FR`,
    [`${id}_door_FL`]: `${id}_door_FL`,
    [`${id}_bumper_F`]: `${id}_bumper_F`,
    [`${id}_bumper_R`]: `${id}_bumper_R`,
    [`${id}_engine`]: `${id}_engine`,
    [`${id}_transmission`]: `${id}_transmission`,
    [`${id}_suspension_F`]: `${id}_suspension_F`,
    [`${id}_suspension_R`]: `${id}_suspension_R`,
    [`${id}_wheeldata_F`]: `${id}_wheeldata_F`,
    [`${id}_wheeldata_R`]: `${id}_wheeldata_R`,
    [`${id}_steering`]: `${id}_steering`,
    [`${id}_brake_F`]: `${id}_brake_F`,
    [`${id}_brake_R`]: `${id}_brake_R`,
    wheel_F_5: `${id}_wheel_F`,
    wheel_R_5: `${id}_wheel_R`
  };
  if (drive === 'rwd' || drive === 'awd') pcParts[`${id}_differential_R`] = `${id}_differential_R`;
  if (drive === 'fwd' || drive === 'awd') pcParts[`${id}_differential_F`] = `${id}_differential_F`;

  files[`${prefix}default.pc`] = JSON.stringify(
    {
      format: 2,
      model: id,
      mainPartName: id,
      Configuration: 'Base',
      parts: pcParts,
      vars: {
        $trackoffset_F: 0.0,
        $trackoffset_R: 0.0,
        $spring_F: spec.springF,
        $spring_R: spec.springR
      },
      paints: [
        {
          baseColor: [0.22, 0.48, 0.88, 1.2],
          clearcoat: 1,
          clearcoatRoughness: 0.06,
          metallic: 0.5,
          roughness: 0.3
        }
      ]
    },
    null,
    2
  );

  if (spec.variantConfig) {
    const vc = spec.variantConfig;
    files[`${prefix}info_${vc.file}.json`] = JSON.stringify(
      {
        Configuration: vc.name,
        Description: vc.description,
        Drivetrain: drive.toUpperCase(),
        Value: 32000
      },
      null,
      2
    );

    files[`${prefix}${vc.file}.pc`] = JSON.stringify(
      {
        format: 2,
        model: id,
        mainPartName: id,
        Configuration: vc.name,
        parts: { ...pcParts },
        vars: {
          $trackoffset_F: vc.trackOffset,
          $trackoffset_R: vc.trackOffset,
          $spring_F: Math.round(spec.springF * vc.springMult),
          $spring_R: Math.round(spec.springR * vc.springMult)
        },
        paints: [
          {
            baseColor: vc.paint,
            clearcoat: 1,
            clearcoatRoughness: 0.05,
            metallic: 0.6,
            roughness: 0.25
          }
        ]
      },
      null,
      2
    );
  }

  // 6. Main Root Chassis: <id>.jbeam
  const zRailTop = Number((zFloor + 0.36).toFixed(3));
  const zUpperArm = Number((zWheel + 0.22).toFixed(3));
  const zStrutTop = Number((zWheel + 0.42).toFixed(3));
  const yMountF1 = Number((yAxleF - 0.24).toFixed(3));
  const yMountF2 = Number((yAxleF + 0.24).toFixed(3));
  const yMountR1 = Number((yAxleR - 0.24).toFixed(3));
  const yMountR2 = Number((yAxleR + 0.24).toFixed(3));
  const xArmMount = Number((xHalf * 0.78).toFixed(3));

  files[`${prefix}${id}.jbeam`] = `{
  "${id}": {
    "information": {
      "authors": "${authorName}",
      "name": "${name}"
    },
    "slotType": "main",
    "controller": [
      ["fileName"],
      ["vehicleController", {}]
    ],
    "energyStorage": [
      ["type", "name"],
      ["fuelTank", "mainTank"]
    ],
    "mainTank": {
      "energyType": "gasoline",
      "fuelCapacity": 55,
      "startingCapacity": 55,
      "fuelLiquidDensity": 0.75
    },
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ["${id}_body", ["${id}_body"], [], "${id}_body", "Body Shell", {"coreSlot": true}],
      ["${id}_engine", ["${id}_engine"], [], "${id}_engine", "Engine & Powertrain"],
      ["${id}_suspension_F", ["${id}_suspension_F"], [], "${id}_suspension_F", "Front Suspension"],
      ["${id}_suspension_R", ["${id}_suspension_R"], [], "${id}_suspension_R", "Rear Suspension"]
    ],
    "refNodes": [
      ["ref:", "back:", "left:", "up:", "leftCorner:", "rightCorner:"],
      ["m1r", "r1r", "m1l", "m2r", "f1l", "f1r"]
    ],
    "camerasInternal": [
      ["type", "x", "y", "z", "fov", "id1:", "id2:", "id3:", "id4:", "id5:", "id6:"],
      {"nodeWeight": 1.9},
      {"selfCollision": false},
      {"collision": false},
      ["dash", 0.36, -0.10, ${Number((zFloor + 0.72).toFixed(3))}, 55, "m1r", "m1l", "m2r", "m2l", "r1r", "r1l"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_frame", ["${id}_frame"]]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 16.0},
      {"group": "${id}_frame"},
      {"collision": true},
      {"selfCollision": true},
      ["f1r", -${xHalf}, ${yFront}, ${zFloor}],
      ["f1l",  ${xHalf}, ${yFront}, ${zFloor}],
      ["f2r", -${xHalf}, ${yFront}, ${zRailTop}],
      ["f2l",  ${xHalf}, ${yFront}, ${zRailTop}],
      ["fx1r", -${xArmMount}, ${yMountF1}, ${zFloor}],
      ["fx1l",  ${xArmMount}, ${yMountF1}, ${zFloor}],
      ["fx2r", -${xArmMount}, ${yMountF2}, ${zFloor}],
      ["fx2l",  ${xArmMount}, ${yMountF2}, ${zFloor}],
      ["ux1r", -${xArmMount}, ${yMountF1}, ${zUpperArm}],
      ["ux1l",  ${xArmMount}, ${yMountF1}, ${zUpperArm}],
      ["ux2r", -${xArmMount}, ${yMountF2}, ${zUpperArm}],
      ["ux2l",  ${xArmMount}, ${yMountF2}, ${zUpperArm}],
      ["fs1r", -${xArmMount}, ${yAxleF}, ${zStrutTop}],
      ["fs1l",  ${xArmMount}, ${yAxleF}, ${zStrutTop}],
      ["m1r", -${xHalf}, 0.0, ${zFloor}],
      ["m1l",  ${xHalf}, 0.0, ${zFloor}],
      ["m2r", -${xHalf}, 0.0, ${zRailTop}],
      ["m2l",  ${xHalf}, 0.0, ${zRailTop}],
      ["rx1r", -${xArmMount}, ${yMountR1}, ${zFloor}],
      ["rx1l",  ${xArmMount}, ${yMountR1}, ${zFloor}],
      ["rx2r", -${xArmMount}, ${yMountR2}, ${zFloor}],
      ["rx2l",  ${xArmMount}, ${yMountR2}, ${zFloor}],
      ["urx1r", -${xArmMount}, ${yMountR1}, ${zUpperArm}],
      ["urx1l",  ${xArmMount}, ${yMountR1}, ${zUpperArm}],
      ["urx2r", -${xArmMount}, ${yMountR2}, ${zUpperArm}],
      ["urx2l",  ${xArmMount}, ${yMountR2}, ${zUpperArm}],
      ["rs1r", -${xArmMount}, ${yAxleR}, ${zStrutTop}],
      ["rs1l",  ${xArmMount}, ${yAxleR}, ${zStrutTop}],
      ["r1r", -${xHalf}, ${yRear}, ${zFloor}],
      ["r1l",  ${xHalf}, ${yRear}, ${zFloor}],
      ["r2r", -${xHalf}, ${yRear}, ${zRailTop}],
      ["r2l",  ${xHalf}, ${yRear}, ${zRailTop}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 3200000, "beamDamp": 180},
      {"beamDeform": 240000, "beamStrength": "FLT_MAX"},
      // Longitudinal main rails
      ["f1r", "m1r"], ["m1r", "r1r"],
      ["f1l", "m1l"], ["m1l", "r1l"],
      ["f2r", "m2r"], ["m2r", "r2r"],
      ["f2l", "m2l"], ["m2l", "r2l"],
      // Crossmembers
      ["f1r", "f1l"], ["f2r", "f2l"],
      ["m1r", "m1l"], ["m2r", "m2l"],
      ["r1r", "r1l"], ["r2r", "r2l"],
      ["fx1r", "fx1l"], ["fx2r", "fx2l"],
      ["ux1r", "ux1l"], ["ux2r", "ux2l"],
      ["rx1r", "rx1l"], ["rx2r", "rx2l"],
      ["urx1r", "urx1l"], ["urx2r", "urx2l"],
      // Vertical pillars
      ["f1r", "f2r"], ["f1l", "f2l"],
      ["m1r", "m2r"], ["m1l", "m2l"],
      ["r1r", "r2r"], ["r1l", "r2l"],
      // Full frame cross-bracing
      ["f1r", "m1l"], ["f1l", "m1r"],
      ["f2r", "m2l"], ["f2l", "m2r"],
      ["m1r", "r1l"], ["m1l", "r1r"],
      ["m2r", "r2l"], ["m2l", "r2r"],
      ["f1r", "m2r"], ["f2r", "m1r"],
      ["f1l", "m2l"], ["f2l", "m1l"],
      ["m1r", "r2r"], ["m2r", "r1r"],
      ["m1l", "r2l"], ["m2l", "r1l"],
      ["f1r", "f2l"], ["f1l", "f2r"],
      ["m1r", "m2l"], ["m1l", "m2r"],
      ["r1r", "r2l"], ["r1l", "r2r"],
      // Front lower + upper wishbone mounts & strut tower bracing
      ["fx1r", "f1r"], ["fx1r", "f2r"], ["fx1r", "fx2r"], ["fx2r", "m1r"], ["fx2r", "m2r"],
      ["fx1l", "f1l"], ["fx1l", "f2l"], ["fx1l", "fx2l"], ["fx2l", "m1l"], ["fx2l", "m2l"],
      ["ux1r", "fx1r"], ["ux1r", "f2r"], ["ux1r", "ux2r"], ["ux2r", "fx2r"], ["ux2r", "m2r"], ["ux1r", "f1r"], ["ux2r", "m1r"],
      ["ux1l", "fx1l"], ["ux1l", "f2l"], ["ux1l", "ux2l"], ["ux2l", "fx2l"], ["ux2l", "m2l"], ["ux1l", "f1l"], ["ux2l", "m1l"],
      ["fs1r", "ux1r"], ["fs1r", "ux2r"], ["fs1r", "f2r"], ["fs1r", "m2r"], ["fs1r", "fs1l"],
      ["fs1l", "ux1l"], ["fs1l", "ux2l"], ["fs1l", "f2l"], ["fs1l", "m2l"],
      // Rear lower + upper wishbone mounts & strut tower bracing
      ["rx1r", "m1r"], ["rx1r", "m2r"], ["rx1r", "rx2r"], ["rx2r", "r1r"], ["rx2r", "r2r"],
      ["rx1l", "m1l"], ["rx1l", "m2l"], ["rx1l", "rx2l"], ["rx2l", "r1l"], ["rx2l", "r2l"],
      ["urx1r", "rx1r"], ["urx1r", "m2r"], ["urx1r", "urx2r"], ["urx2r", "rx2r"], ["urx2r", "r2r"], ["urx1r", "m1r"], ["urx2r", "r1r"],
      ["urx1l", "rx1l"], ["urx1l", "m2l"], ["urx1l", "urx2l"], ["urx2l", "rx2l"], ["urx2l", "r2l"], ["urx1l", "m1l"], ["urx2l", "r1l"],
      ["rs1r", "urx1r"], ["rs1r", "urx2r"], ["rs1r", "m2r"], ["rs1r", "r2r"], ["rs1r", "rs1l"],
      ["rs1l", "urx1l"], ["rs1l", "urx2l"], ["rs1l", "m2l"], ["rs1l", "r2l"]
    ]
  }
}
`;

  // 7. Body Shell: <id>_body.jbeam (declares breakable/interactable body part slots + lights + steering wheel prop)
  const zBelt = Number((zFloor + (zRoof - zFloor) * 0.48).toFixed(3));
  const yCowl = Number((yAxleF * 0.55).toFixed(3));
  const yBpillar = Number((yAxleR * 0.35).toFixed(3));
  const xCowl = Number((xHalf * 0.92).toFixed(3));
  const xRoof = Number((xHalf * 0.82).toFixed(3));

  files[`${prefix}${id}_body.jbeam`] = `{
  "${id}_body": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Body"
    },
    "slotType": "${id}_body",
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ["${id}_hood", ["${id}_hood"], [], "${id}_hood", "Hood"],
      ["${id}_trunk", ["${id}_trunk"], [], "${id}_trunk", "${spec.id === 'truck' ? 'Tailgate' : 'Trunk Lid'}"],
      ["${id}_door_FR", ["${id}_door_FR"], [], "${id}_door_FR", "Front Right Door"],
      ["${id}_door_FL", ["${id}_door_FL"], [], "${id}_door_FL", "Front Left Door"],
      ["${id}_bumper_F", ["${id}_bumper_F"], [], "${id}_bumper_F", "Front Bumper"],
      ["${id}_bumper_R", ["${id}_bumper_R"], [], "${id}_bumper_R", "Rear Bumper"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_body", ["${id}_body", "${id}_frame"]]
    ],
    "props": [
      ["func", "mesh", "idRef:", "idX:", "idY:", "baseRotation", "rotation", "translation", "min", "max", "offset", "multiplier"],
      ["steering", "${id}_steeringwheel", "cowl_r", "cowl_l", "m2r", {"x": -20, "y": 0, "z": 0}, {"x": 0, "y": 1, "z": 0}, {"x": 0, "y": 0, "z": 0}, -450, 450, 0, 1],
      {"lightInnerAngle": 0, "lightOuterAngle": 115, "lightBrightness": 0.45, "lightRange": 85, "lightColor": {"r": 255, "g": 248, "b": 235, "a": 255}, "lightCastShadows": true},
      ["lowhighbeam", "SPOTLIGHT", "f1r", "f1l", "f2r", {"x": 180, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, 0, 0, 0, 1, {"baseTranslation": {"x": 0.14, "y": 0.12, "z": 0.0}}],
      ["lowhighbeam", "SPOTLIGHT", "f1l", "f1r", "f2l", {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, 0, 0, 0, 1, {"baseTranslation": {"x": 0.14, "y": 0.12, "z": 0.0}}],
      {"lightOuterAngle": 125, "lightBrightness": 0.25, "lightRange": 12, "lightColor": {"r": 255, "g": 25, "b": 20, "a": 255}, "lightCastShadows": false},
      ["brake", "SPOTLIGHT", "r1r", "r1l", "r2r", {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, 0, 0, 0, 1, {"baseTranslation": {"x": 0.12, "y": 0.14, "z": 0.0}}],
      ["brake", "SPOTLIGHT", "r1l", "r1r", "r2l", {"x": 180, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, 0, 0, 0, 1, {"baseTranslation": {"x": 0.12, "y": 0.14, "z": 0.0}}]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 5.5},
      {"group": "${id}_body"},
      {"collision": true},
      {"selfCollision": true},
      ["cowl_r", -${xCowl}, ${yCowl}, ${zBelt}],
      ["cowl_l",  ${xCowl}, ${yCowl}, ${zBelt}],
      ["bp_r",   -${xCowl}, ${yBpillar}, ${zBelt}],
      ["bp_l",    ${xCowl}, ${yBpillar}, ${zBelt}],
      ["rf1r",   -${xRoof}, ${Number((yAxleF * 0.15).toFixed(3))}, ${zRoof}],
      ["rf1l",    ${xRoof}, ${Number((yAxleF * 0.15).toFixed(3))}, ${zRoof}],
      ["rf2r",   -${xRoof}, ${Number((yAxleR * 0.55).toFixed(3))}, ${zRoof}],
      ["rf2l",    ${xRoof}, ${Number((yAxleR * 0.55).toFixed(3))}, ${zRoof}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1400000, "beamDamp": 90},
      {"beamDeform": 85000, "beamStrength": "FLT_MAX"},
      ["cowl_r", "cowl_l"], ["bp_r", "bp_l"], ["rf1r", "rf1l"], ["rf2r", "rf2l"],
      ["cowl_r", "bp_r"], ["cowl_l", "bp_l"],
      ["cowl_r", "rf1r"], ["cowl_l", "rf1l"],
      ["bp_r", "rf1r"], ["bp_l", "rf1l"],
      ["bp_r", "rf2r"], ["bp_l", "rf2l"],
      ["rf1r", "rf2r"], ["rf1l", "rf2l"],
      ["cowl_r", "rf1l"], ["cowl_l", "rf1r"],
      ["rf1r", "rf2l"], ["rf1l", "rf2r"],
      // Rigid body-to-frame mounts
      ["cowl_r", "f2r"], ["cowl_l", "f2l"],
      ["cowl_r", "m2r"], ["cowl_l", "m2l"],
      ["bp_r", "m2r"], ["bp_l", "m2l"],
      ["bp_r", "r2r"], ["bp_l", "r2l"],
      ["rf1r", "m2r"], ["rf1l", "m2l"],
      ["rf2r", "m2r"], ["rf2l", "m2l"],
      ["rf2r", "r2r"], ["rf2l", "r2l"]
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "metal"},
      {"dragCoef": 0.8},
      ["rf1r", "rf1l", "rf2l"],
      ["rf1r", "rf2l", "rf2r"],
      ["cowl_r", "cowl_l", "rf1l"],
      ["cowl_r", "rf1l", "rf1r"]
    ]
  }
}
`;

  // 7b. Breakable & Interactable Body Parts: <id>_bodyparts.jbeam (Hood, Trunk/Tailgate, Doors FL/FR, Bumpers F/R)
  const yHoodFront = Number((yFront + 0.14).toFixed(3));
  const yHoodRear = yCowl;
  const xHood = Number((xHalf * 0.88).toFixed(3));
  const yTrunkFront = Number((yAxleR * 0.65).toFixed(3));
  const yTrunkRear = Number((yRear - 0.12).toFixed(3));
  const xDoorOuter = Number((xHalf + 0.04).toFixed(3));

  files[`${prefix}${id}_bodyparts.jbeam`] = `{
  "${id}_hood": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Hood"
    },
    "slotType": "${id}_hood",
    "controller": [
      ["fileName"],
      ["advancedCouplerControl", {"name": "hood_coupler"}]
    ],
    "hood_coupler": {
      "couplerNodes": [
        ["cid1", "cid2", "autoCouplingStrength", "autoCouplingRadius", "autoCouplingLockRadius", "autoCouplingSpeed", "couplingStartRadius", "breakGroup"],
        ["f2r", "hd_latch", 20000, 0.015, 0.008, 0.2, 0.1, "hoodlatch"]
      ],
      "groupType": "autoCoupling",
      "openForceMagnitude": 40,
      "openForceDuration": 0.4,
      "closeForceMagnitude": 60,
      "closeForceDuration": 0.4
    },
    "triggers2": [
      ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
      ["hood", "hd1r", "hd1l", "hd2r", "box", {"x": 0.18, "y": 0.06, "z": 0.06}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": ${xHood}, "y": 0.02, "z": 0.02}, {"color": [1, 0.5, 0, 1]}]
    ],
    "actionsEnabled": [
      ["id"],
      ["hood"]
    ],
    "triggerEventLinks2": [
      ["triggerId:triggers2", "triggerInput", "inputAction"],
      ["hood", "action0", "hood"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_hood", ["${id}_hood"]]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 2.4},
      {"group": "${id}_hood"},
      {"collision": true},
      {"selfCollision": true},
      ["hd1r", -${xHood}, ${yHoodFront}, ${zBelt}],
      ["hd1l",  ${xHood}, ${yHoodFront}, ${zBelt}],
      ["hd2r", -${xHood}, ${yHoodRear},  ${zBelt}],
      ["hd2l",  ${xHood}, ${yHoodRear},  ${zBelt}],
      {"nodeWeight": 0.9},
      {"collision": false},
      {"selfCollision": false},
      ["hd_latch", -${xHalf}, ${yFront}, ${zRailTop}],
      {"collision": true},
      {"selfCollision": true},
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 650000, "beamDamp": 45},
      {"beamDeform": 18000, "beamStrength": "FLT_MAX"},
      {"deformGroup": "hood"},
      ["hd1r", "hd1l"], ["hd2r", "hd2l"],
      ["hd1r", "hd2r"], ["hd1l", "hd2l"],
      ["hd1r", "hd2l"], ["hd1l", "hd2r"],
      ["hd_latch", "hd1r"], ["hd_latch", "hd1l"], ["hd_latch", "hd2r"],
      // Breakable hinges & front latch
      {"beamSpring": 380000, "beamDamp": 35},
      {"beamDeform": 12000, "beamStrength": 18000},
      {"breakGroup": "hoodhinge_R"},
      ["hd2r", "cowl_r"], ["hd2r", "f2r"],
      {"breakGroup": "hoodhinge_L"},
      ["hd2l", "cowl_l"], ["hd2l", "f2l"],
      {"breakGroup": ""},
      {"deformGroup": ""}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "metal"},
      ["hd1r", "hd1l", "hd2l"],
      ["hd1r", "hd2l", "hd2r"]
    ]
  },
  "${id}_trunk": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} ${spec.id === 'truck' ? 'Tailgate' : 'Trunk Lid'}"
    },
    "slotType": "${id}_trunk",
    "controller": [
      ["fileName"],
      ["advancedCouplerControl", {"name": "trunk_coupler"}]
    ],
    "trunk_coupler": {
      "couplerNodes": [
        ["cid1", "cid2", "autoCouplingStrength", "autoCouplingRadius", "autoCouplingLockRadius", "autoCouplingSpeed", "couplingStartRadius", "breakGroup"],
        ["r2r", "tr_latch", 20000, 0.015, 0.008, 0.2, 0.1, "trunklatch"]
      ],
      "groupType": "autoCoupling",
      "openForceMagnitude": 35,
      "openForceDuration": 0.4,
      "closeForceMagnitude": 55,
      "closeForceDuration": 0.4
    },
    "triggers2": [
      ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
      ["trunk", "tr2r", "tr2l", "tr1r", "box", {"x": 0.18, "y": 0.06, "z": 0.06}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": ${xHood}, "y": 0.02, "z": 0.02}, {"color": [1, 0.5, 0, 1]}]
    ],
    "actionsEnabled": [
      ["id"],
      ["trunk"]
    ],
    "triggerEventLinks2": [
      ["triggerId:triggers2", "triggerInput", "inputAction"],
      ["trunk", "action0", "trunk"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_trunk", ["${id}_trunk"]]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 2.2},
      {"group": "${id}_trunk"},
      {"collision": true},
      {"selfCollision": true},
      ["tr1r", -${xHood}, ${yTrunkFront}, ${zBelt}],
      ["tr1l",  ${xHood}, ${yTrunkFront}, ${zBelt}],
      ["tr2r", -${xHood}, ${yTrunkRear},  ${zBelt}],
      ["tr2l",  ${xHood}, ${yTrunkRear},  ${zBelt}],
      {"nodeWeight": 0.9},
      {"collision": false},
      {"selfCollision": false},
      ["tr_latch", -${xHalf}, ${yRear}, ${zRailTop}],
      {"collision": true},
      {"selfCollision": true},
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 620000, "beamDamp": 40},
      {"beamDeform": 16000, "beamStrength": "FLT_MAX"},
      {"deformGroup": "trunk"},
      ["tr1r", "tr1l"], ["tr2r", "tr2l"],
      ["tr1r", "tr2r"], ["tr1l", "tr2l"],
      ["tr1r", "tr2l"], ["tr1l", "tr2r"],
      ["tr_latch", "tr2r"], ["tr_latch", "tr2l"], ["tr_latch", "tr1r"],
      // Breakable trunk hinges
      {"beamSpring": 360000, "beamDamp": 35},
      {"beamDeform": 12000, "beamStrength": 18000},
      {"breakGroup": "trunkhinge_R"},
      ["tr1r", "bp_r"], ["tr1r", "r2r"],
      {"breakGroup": "trunkhinge_L"},
      ["tr1l", "bp_l"], ["tr1l", "r2l"],
      {"breakGroup": ""},
      {"deformGroup": ""}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "metal"},
      ["tr1r", "tr1l", "tr2l"],
      ["tr1r", "tr2l", "tr2r"]
    ]
  },
  "${id}_door_FR": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Front Right Door"
    },
    "slotType": "${id}_door_FR",
    "controller": [
      ["fileName"],
      ["advancedCouplerControl", {"name": "door_FR_coupler"}]
    ],
    "door_FR_coupler": {
      "couplerNodes": [
        ["cid1", "cid2", "autoCouplingStrength", "autoCouplingRadius", "autoCouplingLockRadius", "autoCouplingSpeed", "couplingStartRadius", "breakGroup"],
        ["bp_r", "d_FR_latch", 28000, 0.015, 0.008, 0.2, 0.1, "doorFR_latch"]
      ],
      "groupType": "autoCoupling",
      "openForceMagnitude": 30,
      "openForceDuration": 0.35,
      "closeForceMagnitude": 65,
      "closeForceDuration": 0.45
    },
    "triggers2": [
      ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
      ["door_FR", "d2r", "d1r", "d3r", "box", {"x": 0.18, "y": 0.04, "z": 0.08}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0.12, "y": 0.02, "z": 0.02}, {"color": [1, 0.5, 0, 1]}]
    ],
    "actionsEnabled": [
      ["id"],
      ["door_FR"]
    ],
    "triggerEventLinks2": [
      ["triggerId:triggers2", "triggerInput", "inputAction"],
      ["door_FR", "action0", "door_FR"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_door_FR", ["${id}_door_FR"]]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 2.6},
      {"group": "${id}_door_FR"},
      {"collision": true},
      {"selfCollision": true},
      ["d1r", -${xDoorOuter}, ${yCowl}, ${zFloor}],
      ["d2r", -${xDoorOuter}, ${yBpillar}, ${zFloor}],
      ["d3r", -${xDoorOuter}, ${yCowl}, ${zBelt}],
      ["d4r", -${xDoorOuter}, ${yBpillar}, ${zBelt}],
      {"nodeWeight": 0.9},
      {"collision": false},
      {"selfCollision": false},
      ["d_FR_latch", -${xCowl}, ${yBpillar}, ${zBelt}],
      {"collision": true},
      {"selfCollision": true},
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 680000, "beamDamp": 45},
      {"beamDeform": 18000, "beamStrength": "FLT_MAX"},
      {"deformGroup": "door_FR"},
      ["d1r", "d2r"], ["d3r", "d4r"],
      ["d1r", "d3r"], ["d2r", "d4r"],
      ["d1r", "d4r"], ["d2r", "d3r"],
      ["d_FR_latch", "d4r"], ["d_FR_latch", "d2r"], ["d_FR_latch", "d3r"],
      // Breakable door hinges
      {"beamSpring": 420000, "beamDamp": 35},
      {"beamDeform": 14000, "beamStrength": 24000},
      {"breakGroup": "doorhinge_FR"},
      ["d1r", "m1r"], ["d1r", "fx2r"],
      ["d3r", "cowl_r"], ["d3r", "m2r"],
      {"breakGroup": ""},
      {"deformGroup": ""}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "metal"},
      ["d1r", "d3r", "d4r"],
      ["d1r", "d4r", "d2r"]
    ]
  },
  "${id}_door_FL": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Front Left Door"
    },
    "slotType": "${id}_door_FL",
    "controller": [
      ["fileName"],
      ["advancedCouplerControl", {"name": "door_FL_coupler"}]
    ],
    "door_FL_coupler": {
      "couplerNodes": [
        ["cid1", "cid2", "autoCouplingStrength", "autoCouplingRadius", "autoCouplingLockRadius", "autoCouplingSpeed", "couplingStartRadius", "breakGroup"],
        ["bp_l", "d_FL_latch", 28000, 0.015, 0.008, 0.2, 0.1, "doorFL_latch"]
      ],
      "groupType": "autoCoupling",
      "openForceMagnitude": 30,
      "openForceDuration": 0.35,
      "closeForceMagnitude": 65,
      "closeForceDuration": 0.45
    },
    "triggers2": [
      ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
      ["door_FL", "d2l", "d1l", "d3l", "box", {"x": 0.18, "y": 0.04, "z": 0.08}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0, "y": 0, "z": 0}, {"x": 0.12, "y": 0.02, "z": 0.02}, {"color": [1, 0.5, 0, 1]}]
    ],
    "actionsEnabled": [
      ["id"],
      ["door_FL"]
    ],
    "triggerEventLinks2": [
      ["triggerId:triggers2", "triggerInput", "inputAction"],
      ["door_FL", "action0", "door_FL"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_door_FL", ["${id}_door_FL"]]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 2.6},
      {"group": "${id}_door_FL"},
      {"collision": true},
      {"selfCollision": true},
      ["d1l",  ${xDoorOuter}, ${yCowl}, ${zFloor}],
      ["d2l",  ${xDoorOuter}, ${yBpillar}, ${zFloor}],
      ["d3l",  ${xDoorOuter}, ${yCowl}, ${zBelt}],
      ["d4l",  ${xDoorOuter}, ${yBpillar}, ${zBelt}],
      {"nodeWeight": 0.9},
      {"collision": false},
      {"selfCollision": false},
      ["d_FL_latch", ${xCowl}, ${yBpillar}, ${zBelt}],
      {"collision": true},
      {"selfCollision": true},
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 680000, "beamDamp": 45},
      {"beamDeform": 18000, "beamStrength": "FLT_MAX"},
      {"deformGroup": "door_FL"},
      ["d1l", "d2l"], ["d3l", "d4l"],
      ["d1l", "d3l"], ["d2l", "d4l"],
      ["d1l", "d4l"], ["d2l", "d3l"],
      ["d_FL_latch", "d4l"], ["d_FL_latch", "d2l"], ["d_FL_latch", "d3l"],
      // Breakable door hinges
      {"beamSpring": 420000, "beamDamp": 35},
      {"beamDeform": 14000, "beamStrength": 24000},
      {"breakGroup": "doorhinge_FL"},
      ["d1l", "m1l"], ["d1l", "fx2l"],
      ["d3l", "cowl_l"], ["d3l", "m2l"],
      {"breakGroup": ""},
      {"deformGroup": ""}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "metal"},
      ["d1l", "d4l", "d3l"],
      ["d1l", "d2l", "d4l"]
    ]
  },
  "${id}_bumper_F": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Front Bumper"
    },
    "slotType": "${id}_bumper_F",
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_bumper_F", ["${id}_bumper_F"]]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 2.2},
      {"group": "${id}_bumper_F"},
      {"collision": true},
      {"selfCollision": true},
      ["fb1r", -${xHalf}, ${Number((yFront - 0.1).toFixed(3))}, ${Number((zFloor + 0.04).toFixed(3))}],
      ["fb1l",  ${xHalf}, ${Number((yFront - 0.1).toFixed(3))}, ${Number((zFloor + 0.04).toFixed(3))}],
      ["fb2r", -${xHalf}, ${Number((yFront - 0.1).toFixed(3))}, ${Number((zFloor + 0.28).toFixed(3))}],
      ["fb2l",  ${xHalf}, ${Number((yFront - 0.1).toFixed(3))}, ${Number((zFloor + 0.28).toFixed(3))}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 620000, "beamDamp": 40},
      {"beamDeform": 16000, "beamStrength": "FLT_MAX"},
      {"deformGroup": "bumper_F"},
      ["fb1r", "fb1l"], ["fb2r", "fb2l"],
      ["fb1r", "fb2r"], ["fb1l", "fb2l"],
      ["fb1r", "fb2l"], ["fb1l", "fb2r"],
      // Breakable bumper mounts
      {"beamSpring": 340000, "beamDamp": 35},
      {"beamDeform": 12000, "beamStrength": 22000},
      {"breakGroup": "bumper_F_R"},
      ["fb1r", "f1r"], ["fb2r", "f2r"], ["fb1r", "f2r"],
      {"breakGroup": "bumper_F_L"},
      ["fb1l", "f1l"], ["fb2l", "f2l"], ["fb1l", "f2l"],
      {"breakGroup": ""},
      {"deformGroup": ""}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "plastic"},
      ["fb1r", "fb2l", "fb1l"],
      ["fb1r", "fb2r", "fb2l"]
    ]
  },
  "${id}_bumper_R": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Rear Bumper"
    },
    "slotType": "${id}_bumper_R",
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_bumper_R", ["${id}_bumper_R"]]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 2.2},
      {"group": "${id}_bumper_R"},
      {"collision": true},
      {"selfCollision": true},
      ["rb1r", -${xHalf}, ${Number((yRear + 0.1).toFixed(3))}, ${Number((zFloor + 0.04).toFixed(3))}],
      ["rb1l",  ${xHalf}, ${Number((yRear + 0.1).toFixed(3))}, ${Number((zFloor + 0.04).toFixed(3))}],
      ["rb2r", -${xHalf}, ${Number((yRear + 0.1).toFixed(3))}, ${Number((zFloor + 0.28).toFixed(3))}],
      ["rb2l",  ${xHalf}, ${Number((yRear + 0.1).toFixed(3))}, ${Number((zFloor + 0.28).toFixed(3))}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 620000, "beamDamp": 40},
      {"beamDeform": 16000, "beamStrength": "FLT_MAX"},
      {"deformGroup": "bumper_R"},
      ["rb1r", "rb1l"], ["rb2r", "rb2l"],
      ["rb1r", "rb2r"], ["rb1l", "rb2l"],
      ["rb1r", "rb2l"], ["rb1l", "rb2r"],
      // Breakable rear bumper mounts
      {"beamSpring": 340000, "beamDamp": 35},
      {"beamDeform": 12000, "beamStrength": 22000},
      {"breakGroup": "bumper_R_R"},
      ["rb1r", "r1r"], ["rb2r", "r2r"], ["rb1r", "r2r"],
      {"breakGroup": "bumper_R_L"},
      ["rb1l", "r1l"], ["rb2l", "r2l"], ["rb1l", "r2l"],
      {"breakGroup": ""},
      {"deformGroup": ""}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "plastic"},
      ["rb1r", "rb1l", "rb2l"],
      ["rb1r", "rb2l", "rb2r"]
    ]
  }
}
`;

  // 8. Engine & Powertrain: <id>_engine.jbeam
  const t = spec.peakTorque;
  const maxRpm = spec.maxRPM;
  const diffSlots = [];
  if (drive === 'fwd' || drive === 'awd') {
    diffSlots.push(
      `["${id}_differential_F", ["${id}_differential_F"], [], "${id}_differential_F", "Front Differential"]`
    );
  }
  if (drive === 'rwd' || drive === 'awd') {
    diffSlots.push(
      `["${id}_differential_R", ["${id}_differential_R"], [], "${id}_differential_R", "Rear Differential"]`
    );
  }
  const awdTransferCase =
    drive === 'awd'
      ? `,\n      ["differential", "transfercase", "gearbox", 1, {"diffType": "locked", "gearRatio": 1}]`
      : '';

  files[`${prefix}${id}_engine.jbeam`] = `{
  "${id}_engine": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Engine"
    },
    "slotType": "${id}_engine",
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ["${id}_transmission", ["${id}_transmission"], [], "${id}_transmission", "Transmission"]
    ],
    "mainEngine": {
      "torque": [
        ["rpm", "torque"],
        [0, 0],
        [600, ${Math.round(t * 0.35)}],
        [1500, ${Math.round(t * 0.72)}],
        [3000, ${Math.round(t * 0.92)}],
        [4500, ${t}],
        [6000, ${Math.round(t * 0.86)}],
        [${maxRpm}, ${Math.round(t * 0.65)}]
      ],
      "idleRPM": 800,
      "maxRPM": ${maxRpm},
      "hasRevLimiter": true,
      "revLimiterType": "rpmDrop",
      "inertia": 0.14,
      "friction": 12,
      "dynamicFriction": 0.022,
      "engineBrakeTorque": 35,
      "burnEfficiency": 0.34,
      "starterTorque": 140,
      "starterMaxRPM": 650,
      "energyStorage": "mainTank",
      "requiredEnergyType": "gasoline",
      "torqueReactionNodes:": ["e1l", "e1r", "e2r"]
    },
    "powertrain": [
      ["type", "name", "inputName", "inputIndex"],
      ["combustionEngine", "mainEngine", "dummy", 0]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 26.0},
      {"group": "${id}_engine"},
      ["e1r", -0.22, ${Number((yAxleF + 0.18).toFixed(3))}, ${Number((zFloor + 0.14).toFixed(3))}],
      ["e1l",  0.22, ${Number((yAxleF + 0.18).toFixed(3))}, ${Number((zFloor + 0.14).toFixed(3))}],
      ["e2r", -0.22, ${Number((yAxleF - 0.18).toFixed(3))}, ${Number((zFloor + 0.36).toFixed(3))}],
      ["e2l",  0.22, ${Number((yAxleF - 0.18).toFixed(3))}, ${Number((zFloor + 0.36).toFixed(3))}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1800000, "beamDamp": 120},
      {"beamDeform": 120000, "beamStrength": "FLT_MAX"},
      ["e1r", "e1l"], ["e2r", "e2l"],
      ["e1r", "e2r"], ["e1l", "e2l"],
      ["e1r", "e2l"], ["e1l", "e2r"],
      ["e1r", "fx1r"], ["e1l", "fx1l"],
      ["e2r", "f2r"], ["e2l", "f2l"],
      ["e1r", "fx2r"], ["e1l", "fx2l"]
    ]
  },
  "${id}_transmission": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} 6-Speed Gearbox"
    },
    "slotType": "${id}_transmission",
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ${diffSlots.join(',\n      ')}
    ],
    "gearbox": {
      "gearRatios": [-3.4, 0, 3.35, 2.08, 1.44, 1.08, 0.86, 0.72]
    },
    "clutch": {
      "maxTorque": ${Math.round(t * 1.6)}
    },
    "vehicleController": {
      "clutchLaunchStartRPM": 1400,
      "clutchLaunchTargetRPM": 2100,
      "lowShiftDownRPM": 1600,
      "highShiftDownRPM": ${Math.round(maxRpm * 0.55)},
      "lowShiftUpRPM": 3000,
      "highShiftUpRPM": ${Math.round(maxRpm * 0.9)}
    },
    "powertrain": [
      ["type", "name", "inputName", "inputIndex"],
      ["frictionClutch", "clutch", "mainEngine", 1],
      ["manualGearbox", "gearbox", "clutch", 1]${awdTransferCase}
    ]
  }
}
`;

  const diffFInput = drive === 'awd' ? '"transfercase", 1' : '"gearbox", 1';
  const diffRInput = drive === 'awd' ? '"transfercase", 2' : '"gearbox", 1';

  // 9. Front Double-Wishbone Suspension + Wheeldata + Steering + Brakes + Starter Wheels
  const xKnuckle = Number((xWheelInner - 0.08).toFixed(3));
  const xRack = Number((xHalf * 0.45).toFixed(3));
  const yTieRod = Number((yAxleF + 0.14).toFixed(3));

  files[`${prefix}${id}_suspension_F.jbeam`] = `{
  "${id}_suspension_F": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Front Suspension"
    },
    "slotType": "${id}_suspension_F",
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ["wheel_F_5", ["wheel_F_5"], [], "${id}_wheel_F", "Front Wheels (5-Lug)", {"nodeOffset": {"x": "$trackoffset_F", "y": 0, "z": 0}}],
      ["${id}_wheeldata_F", ["${id}_wheeldata_F"], [], "${id}_wheeldata_F", "Front Spindles", {"coreSlot": true}],
      ["${id}_steering", ["${id}_steering"], [], "${id}_steering", "Steering"],
      ["${id}_brake_F", ["${id}_brake_F"], [], "${id}_brake_F", "Front Brakes"]
    ],
    "variables": [
      ["name", "type", "unit", "category", "default", "min", "max", "title", "description"],
      ["$trackoffset_F", "range", "+m", "Wheels", 0.0, -0.05, 0.08, "Front Track Offset", "Adjusts front wheel offset"],
      ["$spring_F", "range", "N/m", "Suspension", ${spec.springF}, 20000, 120000, "Front Spring Rate", "Front coilover stiffness"]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 7.5},
      {"group": "${id}_suspension_F"},
      ["fh1r", -${xKnuckle}, ${yAxleF}, ${Number((zWheel - 0.08).toFixed(3))}],
      ["fh1l",  ${xKnuckle}, ${yAxleF}, ${Number((zWheel - 0.08).toFixed(3))}],
      ["fh2r", -${xKnuckle}, ${yAxleF}, ${zUpperArm}],
      ["fh2l",  ${xKnuckle}, ${yAxleF}, ${zUpperArm}],
      ["fh3r", -${xKnuckle}, ${yTieRod}, ${Number((zWheel - 0.03).toFixed(3))}],
      ["fh3l",  ${xKnuckle}, ${yTieRod}, ${Number((zWheel - 0.03).toFixed(3))}],
      ["st1r", -${xRack}, ${yTieRod}, ${Number((zWheel - 0.03).toFixed(3))}],
      ["st1l",  ${xRack}, ${yTieRod}, ${Number((zWheel - 0.03).toFixed(3))}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1900000, "beamDamp": 120},
      {"beamDeform": 140000, "beamStrength": "FLT_MAX"},
      // Parallel double-wishbone lower + upper A-arms
      ["fh1r", "fx1r"], ["fh1r", "fx2r"],
      ["fh1l", "fx1l"], ["fh1l", "fx2l"],
      ["fh2r", "ux1r"], ["fh2r", "ux2r"],
      ["fh2l", "ux1l"], ["fh2l", "ux2l"],
      // Knuckle rigid triangle
      ["fh1r", "fh2r"], ["fh1r", "fh3r"], ["fh2r", "fh3r"],
      ["fh1l", "fh2l"], ["fh1l", "fh3l"], ["fh2l", "fh3l"],
      // Steering rack rigid sub-frame
      ["st1r", "st1l"], ["st1r", "fx1r"], ["st1r", "fx2r"], ["st1r", "ux1r"],
      ["st1l", "fx1l"], ["st1l", "fx2l"], ["st1l", "ux1l"],
      // Front coilover springs + dampers
      {"beamSpring": "$spring_F", "beamDamp": 3600},
      ["fh1r", "fs1r"], ["fh1l", "fs1l"]
    ]
  },
  "${id}_wheeldata_F": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Front Spindles"
    },
    "slotType": "${id}_wheeldata_F",
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 6.5},
      {"group": "wheelhub_FR"},
      ["fw1r",  -${xWheelInner}, ${yAxleF}, ${zWheel}],
      ["fw1rr", -${xWheelOuter}, ${yAxleF}, ${zWheel}],
      {"group": "wheelhub_FL"},
      ["fw1l",   ${xWheelInner}, ${yAxleF}, ${zWheel}],
      ["fw1ll",  ${xWheelOuter}, ${yAxleF}, ${zWheel}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1900000, "beamDamp": 120},
      {"beamDeform": 140000, "beamStrength": "FLT_MAX"},
      ["fw1r", "fw1rr"],
      ["fw1r", "fh1r"], ["fw1rr", "fh1r"],
      ["fw1r", "fh2r"], ["fw1rr", "fh2r"],
      ["fw1r", "fh3r"], ["fw1rr", "fh3r"],
      ["fw1l", "fw1ll"],
      ["fw1l", "fh1l"], ["fw1ll", "fh1l"],
      ["fw1l", "fh2l"], ["fw1ll", "fh2l"],
      ["fw1l", "fh3l"], ["fw1ll", "fh3l"]
    ]
  },
  "${id}_wheel_F": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Front Wheels"
    },
    "slotType": "wheel_F_5",
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_wheel_FR", ["wheel_FR", "wheelhub_FR"]],
      ["${id}_wheel_FL", ["wheel_FL", "wheelhub_FL"]]
    ],
    "pressureWheels": [
      ["name", "hubGroup", "group", "node1:", "node2:", "nodeS", "nodeArm:", "wheelDir"],
      {"radius": ${zWheel}, "hubRadius": ${Number((zWheel * 0.62).toFixed(3))}, "tireWidth": ${tireW}, "hubWidth": ${Number((tireW * 0.85).toFixed(3))}, "numRays": 16},
      {"pressurePSI": 32, "maxPressurePSI": 80, "dragCoef": 5},
      {"nodeWeight": 0.22, "hubNodeWeight": 0.36},
      {"beamSpring": 65000, "beamDamp": 12, "beamDeform": 45000, "beamStrength": "FLT_MAX"},
      {"hubBeamSpring": 220000, "hubBeamDamp": 10, "hubBeamDeform": 65000, "hubBeamStrength": "FLT_MAX"},
      {"wheelSideBeamSpring": 22000, "wheelSideBeamDamp": 14},
      {"wheelTreadBeamSpring": 38000, "wheelTreadBeamDamp": 16},
      {"wheelPeripheryBeamSpring": 55000, "wheelPeripheryBeamDamp": 16},
      {"wheelReinfBeamSpring": 20000, "wheelReinfBeamDamp": 12},
      {"enableTireSideReinfBeams": true, "enableTireReinfBeams": true},
      {"frictionCoef": 1.15, "slidingFrictionCoef": 1.0, "softnessCoef": 0.65, "treadCoef": 0.65},
      ["FR", "wheelhub_FR", "wheel_FR", "fw1rr", "fw1r", 9999, "fh2r", 1],
      ["FL", "wheelhub_FL", "wheel_FL", "fw1ll", "fw1l", 9999, "fh2l", -1]
    ]
  },
  "${id}_steering": {
    "information": { "authors": "${authorName}", "name": "${name} Steering Rack" },
    "slotType": "${id}_steering",
    "hydros": [
      ["id1:", "id2:"],
      {"beamPrecompression": 1.0, "beamType": "|NORMAL", "beamLongBound": 1, "beamShortBound": 1},
      {"beamSpring": 1400000, "beamDamp": 120, "beamDeform": "FLT_MAX", "beamStrength": "FLT_MAX"},
      ["st1r", "fh3r", {"factor":  0.14, "steeringWheelLock": 450, "inRate": 1.25, "outRate": 1.25}],
      ["st1l", "fh3l", {"factor": -0.14, "steeringWheelLock": 450, "inRate": 1.25, "outRate": 1.25}]
    ]
  },
  "${id}_brake_F": {
    "information": { "authors": "${authorName}", "name": "${name} Front Disc Brakes" },
    "slotType": "${id}_brake_F",
    "pressureWheels": [
      ["name", "hubGroup", "group", "node1:", "node2:", "nodeS", "nodeArm:", "wheelDir"],
      {"brakeTorque": 2400, "parkingTorque": 0}
    ]
  }${
    drive === 'fwd' || drive === 'awd'
      ? `,
  "${id}_differential_F": {
    "information": { "authors": "${authorName}", "name": "${name} Front Differential" },
    "slotType": "${id}_differential_F",
    "powertrain": [
      ["type", "name", "inputName", "inputIndex"],
      ["differential", "differential_F", ${diffFInput}, {"diffType": "open", "gearRatio": 3.73}],
      ["shaft", "wheelaxleFL", "differential_F", 1, {"connectedWheel": "FL"}],
      ["shaft", "wheelaxleFR", "differential_F", 2, {"connectedWheel": "FR"}]
    ]
  }`
      : ''
  }
}
`;

  // 10. Rear Double-Wishbone Suspension + Wheeldata + Brakes + Starter Wheels
  const yRearToeLink = Number((yAxleR - 0.14).toFixed(3));

  files[`${prefix}${id}_suspension_R.jbeam`] = `{
  "${id}_suspension_R": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Rear Suspension"
    },
    "slotType": "${id}_suspension_R",
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ["wheel_R_5", ["wheel_R_5"], [], "${id}_wheel_R", "Rear Wheels (5-Lug)", {"nodeOffset": {"x": "$trackoffset_R", "y": 0, "z": 0}}],
      ["${id}_wheeldata_R", ["${id}_wheeldata_R"], [], "${id}_wheeldata_R", "Rear Spindles", {"coreSlot": true}],
      ["${id}_brake_R", ["${id}_brake_R"], [], "${id}_brake_R", "Rear Brakes"]
    ],
    "variables": [
      ["name", "type", "unit", "category", "default", "min", "max", "title", "description"],
      ["$trackoffset_R", "range", "+m", "Wheels", 0.0, -0.05, 0.08, "Rear Track Offset", "Adjusts rear wheel offset"],
      ["$spring_R", "range", "N/m", "Suspension", ${spec.springR}, 20000, 120000, "Rear Spring Rate", "Rear coilover stiffness"]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 7.5},
      {"group": "${id}_suspension_R"},
      ["rh1r", -${xKnuckle}, ${yAxleR}, ${Number((zWheel - 0.08).toFixed(3))}],
      ["rh1l",  ${xKnuckle}, ${yAxleR}, ${Number((zWheel - 0.08).toFixed(3))}],
      ["rh2r", -${xKnuckle}, ${yAxleR}, ${zUpperArm}],
      ["rh2l",  ${xKnuckle}, ${yAxleR}, ${zUpperArm}],
      ["rh3r", -${xKnuckle}, ${yRearToeLink}, ${Number((zWheel - 0.03).toFixed(3))}],
      ["rh3l",  ${xKnuckle}, ${yRearToeLink}, ${Number((zWheel - 0.03).toFixed(3))}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1900000, "beamDamp": 120},
      {"beamDeform": 140000, "beamStrength": "FLT_MAX"},
      // Parallel double-wishbone lower + upper A-arms
      ["rh1r", "rx1r"], ["rh1r", "rx2r"],
      ["rh1l", "rx1l"], ["rh1l", "rx2l"],
      ["rh2r", "urx1r"], ["rh2r", "urx2r"],
      ["rh2l", "urx1l"], ["rh2l", "urx2l"],
      // Rear knuckle rigid triangle + toe link
      ["rh1r", "rh2r"], ["rh1r", "rh3r"], ["rh2r", "rh3r"],
      ["rh1l", "rh2l"], ["rh1l", "rh3l"], ["rh2l", "rh3l"],
      ["rh3r", "rx1r"], ["rh3l", "rx1l"],
      // Rear coilover springs + dampers
      {"beamSpring": "$spring_R", "beamDamp": 3600},
      ["rh1r", "rs1r"], ["rh1l", "rs1l"]
    ]
  },
  "${id}_wheeldata_R": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Rear Spindles"
    },
    "slotType": "${id}_wheeldata_R",
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 6.5},
      {"group": "wheelhub_RR"},
      ["rw1r",  -${xWheelInner}, ${yAxleR}, ${zWheel}],
      ["rw1rr", -${xWheelOuter}, ${yAxleR}, ${zWheel}],
      {"group": "wheelhub_RL"},
      ["rw1l",   ${xWheelInner}, ${yAxleR}, ${zWheel}],
      ["rw1ll",  ${xWheelOuter}, ${yAxleR}, ${zWheel}],
      {"group": ""}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 1900000, "beamDamp": 120},
      {"beamDeform": 140000, "beamStrength": "FLT_MAX"},
      ["rw1r", "rw1rr"],
      ["rw1r", "rh1r"], ["rw1rr", "rh1r"],
      ["rw1r", "rh2r"], ["rw1rr", "rh2r"],
      ["rw1r", "rh3r"], ["rw1rr", "rh3r"],
      ["rw1l", "rw1ll"],
      ["rw1l", "rh1l"], ["rw1ll", "rh1l"],
      ["rw1l", "rh2l"], ["rw1ll", "rh2l"],
      ["rw1l", "rh3l"], ["rw1ll", "rh3l"]
    ]
  },
  "${id}_wheel_R": {
    "information": {
      "authors": "${authorName}",
      "name": "${name} Rear Wheels"
    },
    "slotType": "wheel_R_5",
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      ["${id}_wheel_RR", ["wheel_RR", "wheelhub_RR"]],
      ["${id}_wheel_RL", ["wheel_RL", "wheelhub_RL"]]
    ],
    "pressureWheels": [
      ["name", "hubGroup", "group", "node1:", "node2:", "nodeS", "nodeArm:", "wheelDir"],
      {"radius": ${zWheel}, "hubRadius": ${Number((zWheel * 0.62).toFixed(3))}, "tireWidth": ${tireW}, "hubWidth": ${Number((tireW * 0.85).toFixed(3))}, "numRays": 16},
      {"pressurePSI": 32, "maxPressurePSI": 80, "dragCoef": 5},
      {"nodeWeight": 0.22, "hubNodeWeight": 0.36},
      {"beamSpring": 65000, "beamDamp": 12, "beamDeform": 45000, "beamStrength": "FLT_MAX"},
      {"hubBeamSpring": 220000, "hubBeamDamp": 10, "hubBeamDeform": 65000, "hubBeamStrength": "FLT_MAX"},
      {"wheelSideBeamSpring": 22000, "wheelSideBeamDamp": 14},
      {"wheelTreadBeamSpring": 38000, "wheelTreadBeamDamp": 16},
      {"wheelPeripheryBeamSpring": 55000, "wheelPeripheryBeamDamp": 16},
      {"wheelReinfBeamSpring": 20000, "wheelReinfBeamDamp": 12},
      {"enableTireSideReinfBeams": true, "enableTireReinfBeams": true},
      {"frictionCoef": 1.15, "slidingFrictionCoef": 1.0, "softnessCoef": 0.65, "treadCoef": 0.65},
      ["RR", "wheelhub_RR", "wheel_RR", "rw1rr", "rw1r", 9999, "rh2r", 1],
      ["RL", "wheelhub_RL", "wheel_RL", "rw1ll", "rw1l", 9999, "rh2l", -1]
    ]
  },
  "${id}_brake_R": {
    "information": { "authors": "${authorName}", "name": "${name} Rear Disc Brakes" },
    "slotType": "${id}_brake_R",
    "pressureWheels": [
      ["name", "hubGroup", "group", "node1:", "node2:", "nodeS", "nodeArm:", "wheelDir"],
      {"brakeTorque": 1600, "parkingTorque": 1800}
    ]
  }${
    drive === 'rwd' || drive === 'awd'
      ? `,
  "${id}_differential_R": {
    "information": { "authors": "${authorName}", "name": "${name} Rear Differential" },
    "slotType": "${id}_differential_R",
    "powertrain": [
      ["type", "name", "inputName", "inputIndex"],
      ["differential", "differential_R", ${diffRInput}, {"diffType": "lsd", "gearRatio": 3.73}],
      ["shaft", "wheelaxleRL", "differential_R", 1, {"connectedWheel": "RL"}],
      ["shaft", "wheelaxleRR", "differential_R", 2, {"connectedWheel": "RR"}]
    ]
  }`
      : ''
  }
}
`;

  return files;
}

export default {
  VEHICLE_ARCHETYPES,
  sanitizeVehicleId,
  generateStarterDae,
  generateVehicleModFiles
};
