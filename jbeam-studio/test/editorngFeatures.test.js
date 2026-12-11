/**
 * Automated unit tests for the 4 EditorNG-inspired features in JBeam Studio:
 *   1. Shaded PBR & DDS Material View (ddsParser, materialsParser, ColladaMeshManager.setRenderMode)
 *   2. Generic Suspension Kinematics Solver (suspensionSolver)
 *   3. 0.40-Era System Placers & 3D Trigger Visualization (triggersMath, systemPlacers, mechanismParser, mechanismVisualizer)
 *   4. Interactive Powertrain & Torque Curve Editor (powertrainCurves, astUpdater torque table writers)
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { parseDds } from '../src/features/viewport/ddsParser.js';
import {
  parseMaterialsJson,
  indexMaterials,
  pbrOf,
  textureCandidates
} from '../src/features/viewport/materialsParser.js';
import { ShadingManager } from '../src/features/viewport/shadingManager.js';
import { VisualMeshManager } from '../src/features/viewport/ColladaMeshManager.js';
import { analyzeSuspensionKinematics } from '../src/features/suspension/suspensionSolver.js';
import {
  triggerFrame,
  computeTriggerPlacement,
  flexbodyQuatToThree
} from '../src/features/jbeam/triggersMath.js';
import {
  triggerRow,
  triggerLinkRows,
  bulbSlotRow,
  occupantSlotRow,
  rigidifierPosition,
  rigidifierBeams
} from '../src/features/jbeam/systemPlacers.js';
import { extractMechanisms } from '../src/features/jbeam/mechanismParser.js';
import { buildMechanismsGroup } from '../src/features/viewport/mechanismVisualizer.js';
import {
  computeEngineCurves,
  peakOfCurve,
  solveTorqueLayerScale,
  HP,
  kW
} from '../src/features/powertrain/powertrainCurves.js';
import {
  updateTorqueTablePointLossless,
  scaleTorqueTableLossless,
  insertRowsIntoSectionLossless
} from '../src/features/jbeam/astUpdater.js';
import { decodeWithMeta } from '../src/features/jbeam/sjsonParser.js';
import { processAllParts } from '../src/features/jbeam/tableSchema.js';

function makeUncompressedBgraDds(width = 2, height = 2) {
  const buf = new ArrayBuffer(128 + width * height * 4);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x20534444, true); // 'DDS '
  dv.setUint32(4, 124, true);
  dv.setUint32(12, height, true);
  dv.setUint32(16, width, true);
  dv.setUint32(28, 1, true); // mipCount
  dv.setUint32(80, 0x41, true); // DDPF_RGB | DDPF_ALPHAPIXELS
  dv.setUint32(88, 32, true); // bpp
  dv.setUint32(92, 0x00ff0000, true); // R
  dv.setUint32(96, 0x0000ff00, true); // G
  dv.setUint32(100, 0x000000ff, true); // B
  dv.setUint32(104, 0xff000000, true); // A
  const px = new Uint8Array(buf, 128);
  // First pixel BGRA = (10, 20, 30, 255) -> RGBA = (30, 20, 10, 255)
  px[0] = 10;
  px[1] = 20;
  px[2] = 30;
  px[3] = 255;
  return buf;
}

function makeDx10Dxt5Dds(width = 4, height = 4, dxgi = 78) {
  const buf = new ArrayBuffer(148 + 16);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x20534444, true);
  dv.setUint32(4, 124, true);
  dv.setUint32(12, height, true);
  dv.setUint32(16, width, true);
  dv.setUint32(28, 1, true);
  dv.setUint32(80, 0x4, true); // DDPF_FOURCC
  // 'DX10' little endian
  dv.setUint32(84, 0x30315844, true);
  dv.setUint32(128, dxgi, true); // DXGI_FORMAT_BC3_UNORM_SRGB = 78
  return buf;
}

function makeBc4Ati1Dds(width = 4, height = 4, a0 = 200, a1 = 60) {
  const buf = new ArrayBuffer(128 + 8);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x20534444, true);
  dv.setUint32(4, 124, true);
  dv.setUint32(12, height, true);
  dv.setUint32(16, width, true);
  dv.setUint32(28, 1, true);
  dv.setUint32(80, 0x4, true); // DDPF_FOURCC
  dv.setUint32(84, 0x31495441, true); // 'ATI1'
  const blk = new Uint8Array(buf, 128);
  blk[0] = a0;
  blk[1] = a1;
  // pixel 0 -> index 0 (a0), pixel 1 -> index 1 (a1), remaining -> index 0
  blk[2] = 0b001_000;
  return buf;
}

function testPbrAndDdsSupport() {
  console.log(
    '  - Testing DDS parser, materials.json PBR parser, and ColladaMeshManager render modes...'
  );

  // 1. Invalid DDS rejected safely
  assert.equal(parseDds(new ArrayBuffer(16), null), null);

  // 2. Uncompressed 32-bit BGRA -> swizzled RGBA DataTexture without WebGL renderer
  const bgraTex = parseDds(makeUncompressedBgraDds(2, 2), null, true);
  assert.ok(bgraTex, 'Expected uncompressed 32-bit BGRA DDS to parse');
  assert.equal(bgraTex.image.width, 2);
  assert.equal(bgraTex.image.height, 2);
  assert.equal(bgraTex.image.data[0], 30);
  assert.equal(bgraTex.image.data[1], 20);
  assert.equal(bgraTex.image.data[2], 10);
  assert.equal(bgraTex.image.data[3], 255);
  assert.equal(bgraTex.colorSpace, THREE.SRGBColorSpace);

  // 3. Compressed DX10 BC3 with mock WebGL extension support
  const mockRenderer = {
    extensions: {
      has: (ext) =>
        ext === 'WEBGL_compressed_texture_s3tc' || ext === 'WEBGL_compressed_texture_s3tc_srgb'
    }
  };
  const dxt5Tex = parseDds(makeDx10Dxt5Dds(4, 4, 78), mockRenderer, false);
  assert.ok(dxt5Tex, 'Expected DX10 BC3 DDS to parse with S3TC extension');
  assert.equal(dxt5Tex.format, THREE.RGBA_S3TC_DXT5_Format);
  assert.equal(dxt5Tex.colorSpace, THREE.SRGBColorSpace);
  // Missing srgb extension falls back cleanly to NoColorSpace instead of 0x0000 WebGL error
  const dxt5Fallback = parseDds(
    makeDx10Dxt5Dds(4, 4, 78),
    { extensions: { has: (ext) => ext === 'WEBGL_compressed_texture_s3tc' } },
    false
  );
  assert.equal(dxt5Fallback.colorSpace, THREE.NoColorSpace);
  // Missing base extension returns null gracefully
  assert.equal(
    parseDds(makeDx10Dxt5Dds(4, 4, 78), { extensions: { has: () => false } }, false),
    null
  );

  // 3b. BC4 (ATI1) decodes cleanly to RGBA DataTexture (avoids Three r160 RED_RGTC1_Format 0x0000 bug)
  const bc4Tex = parseDds(
    makeBc4Ati1Dds(4, 4, 200, 60),
    { extensions: { has: () => true } },
    false
  );
  assert.ok(bc4Tex && bc4Tex.isDataTexture, 'Expected BC4 ATI1 DDS to decode to DataTexture');
  assert.equal(bc4Tex.format, THREE.RGBAFormat);
  assert.equal(bc4Tex.image.data[0], 200);
  assert.equal(bc4Tex.image.data[4], 60);

  // 4. materials.json parser + pbrOf + textureCandidates
  const matJson = `{
    // Trailing comment allowed
    "car_paint": {
      "name": "car_paint",
      "mapTo": "etk800_body",
      "class": "Material",
      "version": 1.5,
      "Stages": [
        {
          "baseColorMap": "/vehicles/etk800/etk800_b.png",
          "normalMap": "/vehicles/etk800/etk800_nm.png",
          "metallicFactor": 0.25,
          "roughnessFactor": 0.35,
          "clearCoatFactor": 1.0,
          "clearCoatRoughnessFactor": 0.04,
          "instanceDiffuse": true,
        },
        {},
      ],
    }
  }`;
  const defs = parseMaterialsJson(matJson, 'main.materials.json');
  assert.equal(defs.length, 1);
  const idx = indexMaterials(defs);
  assert.ok(idx.has('etk800_body'));
  assert.ok(idx.has('car_paint'));
  const spec = pbrOf(idx.get('etk800_body'));
  assert.equal(spec.baseColorMap, 'vehicles/etk800/etk800_b.png');
  assert.equal(spec.clearcoat, 1.0);
  assert.equal(spec.paint, true);
  const candidates = textureCandidates(spec.baseColorMap);
  assert.deepEqual(candidates, ['vehicles/etk800/etk800_b.png', 'vehicles/etk800/etk800_b.dds']);

  // 5. VisualMeshManager.setRenderMode('ghost' | 'shaded') & ghost opacity slider
  const mgr = new VisualMeshManager();
  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0x8ea2b0,
    transparent: true,
    opacity: 0.4
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ghostMat);
  mesh.name = 'body_panel';
  mesh.userData = {
    ghostMaterial: ghostMat,
    originalMaterialNames: ['etk800_body']
  };
  mgr.allMeshes = [mesh];
  mgr.materials = [ghostMat];
  const shadedMat = new THREE.MeshPhysicalMaterial({ color: 0xff2200 });
  const fakeShadingMgr = {
    getMaterial: (name) => (name === 'etk800_body' ? shadedMat : ghostMat)
  };
  mgr.setRenderMode('shaded', fakeShadingMgr);
  assert.equal(mgr.renderMode, 'shaded');
  assert.equal(mesh.material, shadedMat);

  // Adjusting Ghost Opacity to 100% makes Ghost mode opaque solid cleanly
  mgr.setRenderMode('ghost');
  assert.equal(mgr.renderMode, 'ghost');
  assert.equal(mesh.material, ghostMat);
  mgr.setOpacity(1.0);
  assert.equal(ghostMat.transparent, false);
  assert.equal(ghostMat.opacity, 1);
  mgr.setOpacity(0.45);
  assert.equal(ghostMat.transparent, true);
  assert.ok(Math.abs(ghostMat.opacity - 0.45) < 1e-6);

  // 6. ShadingManager skins resolution & layered PBR stage builder
  const layeredJson = `{
    "bastion_main": {
      "name": "bastion_main",
      "mapTo": "bastion_main",
      "class": "Material",
      "version": 1.5,
      "activeLayers": 2,
      "Stages": [
        { "baseColorFactor": [0.1, 0.1, 0.1, 1], "roughnessFactor": 0.6 },
        { "baseColorMap": "vehicles/bastion/skin_b.png", "opacityMap": "vehicles/bastion/skin_o.png", "instanceDiffuse": true, "clearCoatFactor": 1.0 }
      ]
    },
    "bastion_main.skin.police": {
      "name": "bastion_main.skin.police",
      "mapTo": "bastion_main.skin.police",
      "class": "Material",
      "version": 1.5,
      "Stages": [{ "baseColorFactor": [0.9, 0.9, 0.9, 1], "roughnessFactor": 0.25 }]
    }
  }`;
  const sm = new ShadingManager();
  sm.index = indexMaterials(parseMaterialsJson(layeredJson, 'skin.materials.json'));
  sm.setContext({ skins: [{ slot: 'skin', name: 'police' }] });
  assert.equal(sm.resolveMaterialName('bastion_main-material'), 'bastion_main.skin.police');
  sm.setContext({ skins: [] });
  const baseMat = sm.getMaterial('bastion_main');
  assert.ok(
    baseMat.customProgramCacheKey().includes('-layer'),
    'Expected layered PBR shader cache key'
  );

  // 7. Flexbody wheel instancing & positioning (syncFlexbodyInstances + flexbodyQuatToThree)
  const wMgr = new VisualMeshManager();
  const wGhost = new THREE.MeshStandardMaterial({ color: 0x8ea2b0 });
  const wMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.6), wGhost);
  wMesh.name = 'wheel_15x10';
  wMesh.userData = { ghostMaterial: wGhost, originalMaterialNames: ['wheel_mat'] };
  wMgr.meshGroup.add(wMesh);
  wMgr.allMeshes = [wMesh];
  wMgr.materials = [wGhost];
  wMgr.submeshMap.set('wheel_15x10', wMesh);
  wMgr.syncFlexbodyInstances({
    wheel_FL: {
      flexbodies: {
        0: { mesh: 'wheel_15x10', pos: { x: 0.8, y: -1.4, z: 0.34 }, rot: { x: 0, y: 0, z: 0 } }
      }
    },
    wheel_FR: {
      flexbodies: {
        0: { mesh: 'wheel_15x10', pos: { x: -0.8, y: -1.4, z: 0.34 }, rot: { x: 0, y: 0, z: 180 } }
      }
    }
  });
  assert.equal(wMgr.flexInstanceMeshes.length, 2, 'Expected FL & FR wheel flexbody instances');
  assert.equal(wMesh.userData.replacedByFlexInstances, true);
  const q180 = flexbodyQuatToThree([0, 0, 180]);
  const flipped = new THREE.Vector3(-1, 0, 0).applyQuaternion(
    new THREE.Quaternion(q180.x, q180.y, q180.z, q180.w)
  );
  assert.ok(Math.abs(flipped.x - 1) < 1e-4, '180° Z rotation flips left wheel to right side');
}

function testSuspensionKinematicsSolver() {
  console.log(
    '  - Testing generic suspension kinematics solver (double wishbone + steering + heave)...'
  );

  // Build synthetic chassis (rigid) + FL/FR wheels + wishbones + tie rods through the real SJSON + tableSchema pipeline
  const rawJbeam = JSON.stringify({
    veh_chassis: {
      slotType: 'main',
      nodes: [
        ['id', 'posX', 'posY', 'posZ', { nodeWeight: 40 }],
        ['ch_fl_l1', 0.3, -1.35, 0.25],
        ['ch_fl_l2', 0.3, -1.05, 0.25],
        ['ch_fl_u1', 0.38, -1.32, 0.55],
        ['ch_fl_u2', 0.38, -1.08, 0.55],
        ['ch_fl_str', 0.32, -1.2, 0.72],
        ['ch_fl_rk', 0.28, -1.1, 0.3],
        ['ch_fr_l1', -0.3, -1.35, 0.25],
        ['ch_fr_l2', -0.3, -1.05, 0.25],
        ['ch_fr_u1', -0.38, -1.32, 0.55],
        ['ch_fr_u2', -0.38, -1.08, 0.55],
        ['ch_fr_str', -0.32, -1.2, 0.72],
        ['ch_fr_rk', -0.28, -1.1, 0.3],
        ['ch_rl', 0.4, 1.3, 0.35],
        ['ch_rr', -0.4, 1.3, 0.35]
      ]
    },
    veh_suspension_F: {
      slotType: 'veh_suspension_F',
      nodes: [
        ['id', 'posX', 'posY', 'posZ', { nodeWeight: 8 }],
        ['fh1l', 0.72, -1.2, 0.26],
        ['fh2l', 0.68, -1.2, 0.54],
        ['fh3l', 0.7, -1.08, 0.3],
        ['fw1l', 0.8, -1.2, 0.35],
        ['fw1ll', 0.65, -1.2, 0.35],
        ['fh1r', -0.72, -1.2, 0.26],
        ['fh2r', -0.68, -1.2, 0.54],
        ['fh3r', -0.7, -1.08, 0.3],
        ['fw1r', -0.8, -1.2, 0.35],
        ['fw1rr', -0.65, -1.2, 0.35]
      ],
      beams: [
        ['id1:', 'id2:'],
        { beamSpring: 10000000, beamDamp: 100 },
        ['fh1l', 'fh2l'],
        ['fh1l', 'fh3l'],
        ['fh2l', 'fh3l'],
        ['fh1l', 'fw1l'],
        ['fh2l', 'fw1l'],
        ['fh3l', 'fw1l'],
        ['fh1l', 'fw1ll'],
        ['fh2l', 'fw1ll'],
        ['fh3l', 'fw1ll'],
        ['fw1l', 'fw1ll'],
        ['ch_fl_l1', 'fh1l'],
        ['ch_fl_l2', 'fh1l'],
        ['ch_fl_u1', 'fh2l'],
        ['ch_fl_u2', 'fh2l'],
        ['fh1r', 'fh2r'],
        ['fh1r', 'fh3r'],
        ['fh2r', 'fh3r'],
        ['fh1r', 'fw1r'],
        ['fh2r', 'fw1r'],
        ['fh3r', 'fw1r'],
        ['fh1r', 'fw1rr'],
        ['fh2r', 'fw1rr'],
        ['fh3r', 'fw1rr'],
        ['fw1r', 'fw1rr'],
        ['ch_fr_l1', 'fh1r'],
        ['ch_fr_l2', 'fh1r'],
        ['ch_fr_u1', 'fh2r'],
        ['ch_fr_u2', 'fh2r'],
        { beamType: '|BOUNDED', beamSpring: 35000, beamDamp: 2500 },
        ['ch_fl_str', 'fh1l'],
        ['ch_fr_str', 'fh1r']
      ],
      hydros: [
        ['id1:', 'id2:'],
        { inputSource: 'steering', inLimit: 0.85, outLimit: 1.15 },
        ['ch_fl_rk', 'fh3l'],
        { inputSource: 'steering', inLimit: 1.15, outLimit: 0.85 },
        ['ch_fr_rk', 'fh3r']
      ],
      pressureWheels: [
        ['name', 'hubGroup', 'group', 'node1:', 'node2:', 'nodeS', 'nodeArm:', 'wheelDir'],
        { radius: 0.34, tireWidth: 0.23 },
        ['FL', 'w_fl', 't_fl', 'fw1ll', 'fw1l', 9999, 'fh1l', 1],
        ['FR', 'w_fr', 't_fr', 'fw1rr', 'fw1r', 9999, 'fh1r', -1]
      ]
    }
  });
  const [parts] = processAllParts(decodeWithMeta(rawJbeam, 'susp.jbeam', true).data);

  const res = analyzeSuspensionKinematics(parts, { steps: 11, sweep: 0.06 });
  assert.ok(res, 'Expected suspension analysis result');
  assert.equal(res.axles.length, 1);
  const front = res.axles[0];
  assert.equal(front.axle, 'front');
  assert.equal(front.corners.length, 2);

  const fl = front.corners.find((c) => c.corner.name === 'FL');
  assert.ok(fl, 'Expected FL corner metrics');
  assert.ok(Number.isFinite(fl.camber), 'Expected finite static camber');
  assert.ok(Number.isFinite(fl.kpi), 'Expected finite KPI');
  assert.ok(Number.isFinite(fl.caster), 'Expected finite caster');
  assert.ok(Number.isFinite(fl.scrub), 'Expected finite scrub radius');
  assert.ok(front.curves?.FL?.camber?.length === 11, 'Expected 11 heave sweep samples');
  // In negative/positive bump, double wishbone camber gains negative in bump
  assert.ok(res.steering && res.steering.left.length > 5, 'Expected steering sweep curve');
}

function testSystemPlacersAndTriggers3D() {
  console.log(
    '  - Testing 0.40 system placers, trigger frame math, mechanism extraction, and 3D meshes...'
  );

  // 1. Trigger placement & quaternion frame
  const nodesDict = {
    refN: { pos: [0.5, 0.0, 0.6] },
    xN: { pos: [1.0, 0.0, 0.6] },
    yN: { pos: [0.5, 0.5, 0.6] }
  };
  const frame = triggerFrame([0.5, 0, 0.6], [1, 0, 0.6], [0.5, 0.5, 0.6], [0, 0, 0]);
  assert.ok(frame);
  const normZ = Math.hypot(frame.Z[0], frame.Z[1], frame.Z[2]);
  const dotXY = frame.X[0] * frame.Y[0] + frame.X[1] * frame.Y[1] + frame.X[2] * frame.Y[2];
  const dotYZ = frame.Y[0] * frame.Z[0] + frame.Y[1] * frame.Z[1] + frame.Y[2] * frame.Z[2];
  assert.ok(
    Math.abs(normZ - 1) < 1e-4 && Math.abs(dotXY) < 1e-4 && Math.abs(dotYZ) < 1e-4,
    'Expected orthonormal X/Y/Z basis'
  );

  const boxSpec = {
    id: 'door_FL',
    'idRef:': 'refN',
    'idX:': 'xN',
    'idY:': 'yN',
    type: 'box',
    size: [0.14, 0.08, 0.06],
    baseTranslation: [0.05, 0.02, 0.01],
    baseRotation: [0, 0, 0],
    color: [0.2, 0.8, 1.0]
  };
  const placed = computeTriggerPlacement(boxSpec, nodesDict);
  assert.ok(placed && placed.type === 'box');
  assert.equal(placed.id, 'door_FL');

  // 2. Generators produce valid JBeam rows
  const tRowStr = triggerRow({
    id: 'door_FL',
    idRef: 'refN',
    idX: 'xN',
    idY: 'yN',
    type: 'box',
    size: { x: 0.1, y: 0.1, z: 0.1 },
    pos: { x: 0.55, y: 0.05, z: 0.65 },
    mesh: 'door_FL',
    color: [0.9, 0.6, 0.1, 1]
  });
  assert.ok(tRowStr.includes('"door_FL"'));
  assert.ok(tRowStr.includes('"baseTranslationGlobal"'));

  const links = triggerLinkRows({ id: 'door_FL', action: 'door_FL', action2: 'common:horn' });
  assert.equal(links.length, 2);
  assert.ok(links[0].includes('"action0"'));
  assert.ok(links[1].includes('"action2"'));

  const bulbStr = bulbSlotRow({
    slotName: 'headlight_L_bulb',
    bulb: 'bulb_headlight_generic',
    description: 'Left Headlight Bulb',
    electric: 'lowhighbeam',
    nodeRef: 'refN',
    nodeX: 'xN',
    nodeY: 'yN',
    deformGroup: 'headlight_L_break',
    pos: { x: 0.6, y: -1.8, z: 0.7 },
    rot: { x: 0, y: 0, z: 180 },
    shadow: true
  });
  assert.ok(bulbStr.includes('bulb_headlight_generic'));
  assert.ok(bulbStr.includes('"$electric"'));

  const attach = {
    FL: 'f_l',
    FR: 'f_r',
    RL: 'r_l',
    RR: 'r_r',
    TL: 't_l',
    TR: 't_r'
  };
  const occStr = occupantSlotRow({
    slotName: 'seat_occupant_FL',
    description: 'Driver Occupant',
    seatID: 'driver',
    nodeMove: { x: 0.35, y: -0.2, z: 0.45 },
    recline: 18,
    dragCoef: 4,
    highlightMesh: 'seat_FL',
    rigidifier: 'occ_rig_FL',
    noSelfCol: true,
    attach
  });
  assert.ok(occStr.includes('"seat_occupant"'));
  assert.ok(occStr.includes('"$occupant_Node2SelfCol"'));

  const rigPos = rigidifierPosition({
    FL: { x: 0.5, y: -0.5, z: 0.2 },
    FR: { x: 0.2, y: -0.5, z: 0.2 },
    RL: { x: 0.5, y: 0.0, z: 0.25 },
    RR: { x: 0.2, y: 0.0, z: 0.25 },
    TL: { x: 0.5, y: 0.1, z: 0.85 },
    TR: { x: 0.2, y: 0.1, z: 0.85 }
  });
  assert.ok(Number.isFinite(rigPos.x) && rigPos.z > 0.5);
  assert.equal(rigidifierBeams('occ_rig_FL', attach).length, 9);

  // 3. mechanismParser extracts triggers2 and buildMechanismsGroup creates Three.js trigger meshes
  const samplePart = {
    nodes: nodesDict,
    triggers2: [
      ['id', 'idRef:', 'idX:', 'idY:', 'type', 'size', 'baseTranslation', 'baseRotation'],
      ['door_FL', 'refN', 'xN', 'yN', 'box', [0.12, 0.12, 0.12], [0.05, 0, 0], [0, 0, 0]],
      ['horn_btn', 'refN', 'xN', 'yN', 'sphere', 0.06, [0.1, 0.1, 0.1], [0, 0, 0]]
    ]
  };
  const mechs = extractMechanisms({ test_part: samplePart });
  assert.equal(mechs.triggers.length, 2);
  const group = buildMechanismsGroup(mechs, nodesDict);
  const triggerMeshes = group.children.filter((c) => c.userData?.type === 'trigger');
  assert.ok(triggerMeshes.length >= 2, 'Expected Three.js meshes/edges built for triggers2');
}

function testPowertrainDynoAndLosslessWrites() {
  console.log(
    '  - Testing powertrain Catmull-Rom + boost curves, layer scaling solver, and lossless AST torque writes...'
  );

  const eng = {
    maxRPM: 7000,
    idleRPM: 800,
    friction: 10,
    dynamicFriction: 0.02,
    torque: [
      ['rpm', 'torque'],
      [0, 0],
      [1000, 160],
      [2500, 260],
      [4500, 320],
      [6000, 290],
      [7000, 230]
    ],
    torqueModMult: [
      ['rpm', 'torque'],
      [0, 1],
      [7000, 1]
    ],
    torqueModIntake: [
      ['rpm', 'torque'],
      [0, 0],
      [5000, 20],
      [7000, 15]
    ]
  };
  const turbo = {
    wastegateStart: 12,
    wastegateLimit: 14,
    maxExhaustPower: 40000,
    backPressureCoef: 0.0005,
    frictionCoef: 0.01,
    pressurePSI: [
      ['turboRPM', 'psi'],
      [0, 0],
      [40000, 6],
      [80000, 14],
      [120000, 18]
    ],
    engineDef: [
      ['turboRPM_eng', 'turboEfficiency', 'exhaustFactor'],
      [0, 0.2, 0.2],
      [2500, 0.72, 0.65],
      [4500, 0.78, 0.9],
      [7000, 0.74, 1.0]
    ]
  };

  const curves = computeEngineCurves(eng, turbo, null, null);
  assert.ok(curves);
  assert.equal(curves.hasTurbo, true);
  assert.ok(curves.final.length > 6000);

  const [peakTq] = peakOfCurve(curves.final);
  const [peakHp] = peakOfCurve(curves.final, (t, r) => HP(kW(t, r)));
  assert.ok(peakTq > 320, `Expected turbo-boosted torque > 320 Nm, got ${peakTq}`);
  assert.ok(peakHp > 250, `Expected peak HP > 250 HP, got ${peakHp}`);

  // Solve scale factor on torqueModMult to reach 400 HP target peak
  const scale = solveTorqueLayerScale(eng, turbo, null, null, 'torqueModMult', 400, (t, r) =>
    HP(kW(t, r))
  );
  assert.ok(scale !== null && Number.isFinite(scale) && scale > 1.0);

  // Verify AST lossless torque point update & layer scaling preserve comments
  const jbeamSrc = `{
  "etk_engine": {
    "mainEngine": {
      // Base engine dyno points
      "torque": [
        ["rpm", "torque"],
        [0, 0],
        [1000, 160], // low-end
        [4500, 320],
      ],
      "torqueModMult": [
        ["rpm", "torque"],
        [0, 1],
        [4500, 1],
      ]
    }
  }
}`;

  const ptRes = updateTorqueTablePointLossless(
    jbeamSrc,
    'etk_engine',
    'mainEngine',
    'torque',
    2,
    4600,
    365
  );
  assert.equal(ptRes.error, null);
  assert.ok(ptRes.updatedText.includes('// low-end'), 'Inline comment must be preserved');
  const parsedPt = decodeWithMeta(ptRes.updatedText, 'eng.jbeam', false).data;
  const tRow = parsedPt.etk_engine.mainEngine.torque[3]; // header(0), row0(1), row1(2), row2(3)
  assert.equal(tRow[0], 4600);
  assert.equal(tRow[1], 365);

  const scaleRes = scaleTorqueTableLossless(
    ptRes.updatedText,
    'etk_engine',
    'mainEngine',
    'torqueModMult',
    1.25
  );
  assert.equal(scaleRes.error, null);
  const parsedScaled = decodeWithMeta(scaleRes.updatedText, 'eng.jbeam', false).data;
  assert.ok(Math.abs(parsedScaled.etk_engine.mainEngine.torqueModMult[2][1] - 1.25) < 1e-4);

  // Also test insertRowsIntoSectionLossless creating a missing triggers2 section
  const insRes = insertRowsIntoSectionLossless(
    `{\n  "etk_door": {\n    "nodes": [\n      ["id", "posX", "posY", "posZ"]\n    ]\n  }\n}`,
    'etk_door',
    'triggers2',
    ['{"id":"door_FL","idRef:":"d1","idX:":"d2","idY:":"d3","type":"box","size":[0.1,0.1,0.1]}'],
    ['id', 'idRef:', 'idX:', 'idY:', 'type', 'size']
  );
  assert.ok(!insRes.error, `Unexpected insertRowsIntoSectionLossless error: ${insRes.error}`);
  assert.ok(insRes.updatedText.includes('"triggers2"'));
  assert.ok(insRes.updatedText.includes('"door_FL"'));
}

export async function runEditorngFeaturesTests() {
  console.log(
    'Running EditorNG Feature Tests (PBR/DDS, Suspension Solver, 0.40 Placers, Powertrain Dyno)...'
  );
  testPbrAndDdsSupport();
  testSuspensionKinematicsSolver();
  testSystemPlacersAndTriggers3D();
  testPowertrainDynoAndLosslessWrites();
  console.log('✅ EditorNG Feature Tests passed.');
}
