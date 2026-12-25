/**
 * JBeam Studio - Ultimate Consolidated Test Suite
 * Single fast, zero-staleness test file covering the core invariants across:
 *   - EditorNG / BeamNG loader-parity compileVehicle() (emit bracketing, options, scope, components, disable, row-too-long, partPath)
 *   - Multi-DAE auto-resolution & OnDemandMeshIndex (local=true props vs local=false flexbodies)
 *   - SJSON *.interaction.json (v2) loader & override merge
 *   - Live BeamNG bridge adapter & parity diffing
 *   - Async worker client, LRU cacheKey memoization & Phase 4 IR adapters
 *   - Visibility-safe spawn hash & empty-flexbody viewport flood prevention
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  compileVehicle,
  compileVehicleAsync,
  clearCompilerCache,
  normalizeMeshKey,
  collectRequiredMeshNames,
  indexDaeMeshNames,
  resolveDaeSourcesForIr,
  OnDemandMeshIndex,
  diffIrWithLiveSnapshot,
  applyLiveOverridesToIr,
  irToStatsSummary,
  irToActiveFlexbodies,
  irToPowertrainSummary,
  irToInteractionGroups,
  irToDiagnostics
} from '../src/domain/compiler/index.js';
import {
  parseInteractionJson,
  loadInteractionCatalog,
  mergeTriggerActionGroups
} from '../src/features/jbeam/interactionLoader.js';
import { computeAssemblyHash } from '../src/features/assembly/assemblyResolver.js';
import { computeSubmeshIsolationConfig } from '../src/features/viewport/componentFamilyUtils.js';

describe('1. Canonical compileVehicle() — EditorNG/BeamNG emit() Parity', () => {
  it('pre-seeds global options, chains part.scope, deep-merges $components, brackets slotOpts, drops disable & oversized rows', () => {
    const files = [
      {
        path: 'car.jbeam',
        content: `{
          "u_car": {
            "slotType": "main",
            "nodeWeight": 12,
            "components": {
              "offsets": { "rear": { "x": 0, "y": 1.5, "z": 0 } }
            },
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["bulb_L", ["common_bulb"], [], "common_bulb", "Left", { "coreSlot": true, "variables": { "$px": 0.7 } }],
              ["bulb_R", ["common_bulb"], [], "common_bulb", "Right", { "coreSlot": true, "variables": { "$px": -0.7 } }],
              ["rear", ["rear_mod"], [], "rear_mod", "Rear", { "nodeOffset": "$=$components.offsets.rear" }],
              ["sibling", ["sibling_mod"], [], "sibling_mod", "Sibling"],
              ["engine", ["u_eng"], [], "u_eng", "Engine"]
            ],
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              ["f0", 0, 0, 0],
              ["too_wide", 1, 2, 3, { "extra": 1 }, "DISCARD_ME"]
            ]
          }
        }`
      },
      {
        path: 'common/bulb.jbeam',
        content: `{
          "common_bulb": {
            "slotType": "common_bulb",
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              ["b", "$px", -1.8, 0.7]
            ],
            "props": [
              ["func", "mesh", "idRef:", "idX:", "idY:", "baseRotation", "rotation", "translation", "min", "max", "offset", "multiplier"],
              ["lowhighbeam", "SPOTLIGHT", "b", "b", "b", {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, 0, 0, 0, 1, { "lightIntensityCd": 10000 }]
            ]
          }
        }`
      },
      {
        path: 'rear.jbeam',
        content: `{
          "rear_mod": {
            "slotType": "rear_mod",
            "components": {
              "offsets": { "extraFlag": true }
            },
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              ["r0", 0, 1.0, 0.5]
            ],
            "flexbodies": [
              ["mesh", "[group]:", "nonFlexMaterials"],
              ["rear_mesh", ["rear"]],
              ["disabled_fb", ["rear"], [], { "disable": true }],
              ["disabled_var_fb", ["rear"], [], { "variables": { "disable": true } }]
            ]
          }
        }`
      },
      {
        path: 'sibling.jbeam',
        content: `{
          "sibling_mod": {
            "slotType": "sibling_mod",
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              ["s0", 0, 1.0, 0.5]
            ]
          }
        }`
      },
      {
        path: 'eng.jbeam',
        content: `{
          "u_eng": {
            "slotType": "u_eng",
            "powertrain": [
              ["type", "name", "inputName", "inputIndex"],
              ["electricMotor", "auxMotor", "dummy", 0],
              ["combustionEngine", "mainEngine", "dummy", 0],
              ["shaft", "disabledShaft", "mainEngine", 1, { "disable": true }]
            ],
            "auxMotor": { "torque": [["rpm", "torque"], [1000, 5]] },
            "mainEngine": { "torque": [["rpm", "torque"], [1000, 200], [5000, 320]] }
          }
        }`
      }
    ];

    const ir = compileVehicle({
      files,
      config: { mainPartName: 'u_car', parts: {} },
      model: 'u_car'
    });

    // Global scalar option pre-seeded
    expect(ir.options.nodeWeight).toBe(12);
    expect(ir.nodes.find((n) => n.id === 'f0').nodeWeight).toBe(12);

    // Oversized row discarded with warning
    expect(ir.nodes.find((n) => n.id === 'too_wide')).toBeUndefined();
    expect(ir.diagnostics.some((d) => d.stage === 'row-too-long')).toBe(true);

    // Deep-merged $components preserved both keys
    expect(ir.components.offsets.rear.y).toBe(1.5);
    expect(ir.components.offsets.extraFlag).toBe(true);

    // Duplicate partPaths both preserved with independent scoped vars
    const bulbPaths = Object.keys(ir.activePartsByPath).filter(
      (p) => ir.activePartsByPath[p].partName === 'common_bulb'
    );
    expect(bulbPaths).toHaveLength(2);
    expect(ir.props).toHaveLength(2);
    expect(ir.props[0].lightBrightness).toBeCloseTo(2.0);

    // Bracketed slotOpts moved rear_mod but did NOT leak into sibling_mod!
    expect(ir.nodes.find((n) => n.id === 'r0').pos[1]).toBeCloseTo(2.5);
    expect(ir.nodes.find((n) => n.id === 's0').pos[1]).toBeCloseTo(1.0);

    // Disabled flexbodies & disabled powertrain rows dropped during emit()
    expect(ir.flexbodies.map((f) => f.mesh)).toEqual(['rear_mesh']);
    expect(ir.flexbodies[0].pos[1]).toBeCloseTo(1.5);
    expect(ir.powertrain.devices.map((d) => d.name)).toEqual(['auxMotor', 'mainEngine']);

    // Strongest propulsion engine chosen (ignores 5 Nm auxiliary motor)
    expect(ir.stats.peakTorqueNm).toBe(320);
  });
});

describe('2. OnDemandMeshIndex & daeResolver (local=true props, subfolder DAEs)', () => {
  it('prioritizes local subfolder DAEs over common/ and marks global props local=true', () => {
    expect(normalizeMeshKey('body_limo.001_LOD2')).toBe('body_limo.001');
    expect(normalizeMeshKey('body_limo.001')).toBe('body_limo');

    const ir = {
      flexbodies: [{ mesh: 'body_limo', disable: false }],
      props: [
        { mesh: 'SPOTLIGHT', disable: false },
        { mesh: 'steer_wheel', baseTranslationGlobal: { x: 0.4, y: -0.5, z: 0.9 } }
      ]
    };

    expect(collectRequiredMeshNames(ir)).toEqual(['body_limo', 'steer_wheel']);

    const xmlNames = indexDaeMeshNames(
      '<COLLADA><library_geometries><geometry name="body_limo.001"/></library_geometries></COLLADA>'
    );
    expect(xmlNames.has('body_limo')).toBe(true);

    const idx = new OnDemandMeshIndex();
    idx.indexFiles([
      { path: 'vehicles/common/shared.dae', meshNames: ['body_limo', 'steer_wheel'] },
      { path: 'vehicles/starlander/limo/starlander_limo.dae', meshNames: ['body_limo'] }
    ]);

    const { requests, missing } = idx.planLoadRequests(ir);
    expect(missing).toEqual([]);
    expect(requests.find((r) => r.meshName === 'body_limo')).toMatchObject({
      local: false,
      filePath: 'vehicles/starlander/limo/starlander_limo.dae'
    });
    expect(requests.find((r) => r.meshName === 'steer_wheel')).toMatchObject({
      local: true,
      filePath: 'vehicles/common/shared.dae'
    });

    const daeRes = resolveDaeSourcesForIr(ir, [
      { path: 'vehicles/common/shared.dae', meshNames: ['body_limo', 'steer_wheel'] },
      { path: 'vehicles/starlander/limo/starlander_limo.dae', meshNames: ['body_limo'] }
    ]);
    expect(daeRes.resolvedDaePaths).toEqual([
      'vehicles/starlander/limo/starlander_limo.dae',
      'vehicles/common/shared.dae'
    ]);
  });
});

describe('3. SJSON *.interaction.json (v2) Loader', () => {
  it('parses comments/trailing commas, rejects v1, merges overrides, and deduplicates fallbacks', () => {
    expect(parseInteractionJson('{ "fileversion": 1, "actions": {} }')).toBeNull();
    const catalog = loadInteractionCatalog(
      [
        {
          path: 'common_default.interaction.json',
          content: `{ "fileversion": 2, "actions": { "door": { "title": "Common" } } }`
        },
        {
          path: 'car_default.interaction.json',
          content: `{ "fileversion": 2, "actions": { // comment\n "door": { "title": "Car Door" }, } }`
        }
      ],
      { door: 'door_icon' }
    );
    expect(catalog.actions.door.title).toBe('Car Door');
    expect(catalog.actions.door.icon).toBe('door_icon');

    const merged = mergeTriggerActionGroups(catalog.groupedActions, [
      {
        group: 'Fallback',
        actions: [
          { id: 'door', label: 'Dup' },
          { id: 'hood', label: 'Hood' }
        ]
      }
    ]);
    expect(merged[1].actions.map((a) => a.id)).toEqual(['hood']);
  });
});

describe('4. Live BeamNG Bridge Adapter & Parity Diff', () => {
  it('detects sync/deltas and pulls back editorTransform as beamng-live', () => {
    const ir = {
      meta: { source: 'js' },
      activePartsByPath: { '/car/': { partName: 'car' } },
      nodes: [{ id: 'a' }],
      beams: [],
      triangles: [],
      props: [{ mesh: 'SPOTLIGHT', partOrigin: 'car', partPath: '/car/' }],
      triggers: [],
      mirrors: [],
      powertrain: { devices: [] },
      diagnostics: []
    };
    const snap = {
      compiled: {
        ok: true,
        vehicleId: 7,
        activeParts: ['car'],
        counts: { nodes: 1, beams: 0, triangles: 0, props: 1, triggers: 0, mirrors: 0 },
        props: [
          {
            pid: 0,
            mesh: 'SPOTLIGHT',
            partOrigin: 'car',
            partPath: '/car/',
            editorTransform: {
              pos: { x: 1, y: 2, z: 3 },
              rot: { x: 0, y: 0, z: 0 },
              rotationRadians: true
            }
          }
        ]
      },
      powertrain: { devices: [] },
      interactions: { ok: true, inputActions: { latch: { title: 'Latch' } } }
    };
    const diff = diffIrWithLiveSnapshot(ir, snap);
    expect(diff.inSync).toBe(true);
    const live = applyLiveOverridesToIr(ir, snap);
    expect(live.meta.source).toBe('beamng-live');
    expect(live.props[0].editorTransform.pos.z).toBe(3);
  });
});

describe('5. Async Worker Client, Cache, Hash & Flood Prevention', () => {
  beforeEach(() => clearCompilerCache());

  it('memoizes compileVehicleAsync, ignores hidden in hash, and blocks empty-flexbody DAE flood', async () => {
    const files = [
      {
        path: 'm.jbeam',
        content: `{ "m": { "slotType": "main", "nodes": [["id","posX","posY","posZ"], {"nodeWeight": 50}, ["n0",0,0,0]] } }`
      }
    ];
    const r1 = await compileVehicleAsync({ files, config: { mainPartName: 'm' }, cacheKey: 'm:1' });
    const r2 = await compileVehicleAsync({ files, config: { mainPartName: 'm' }, cacheKey: 'm:1' });
    expect(r1.fromCache).toBe(false);
    expect(r2.fromCache).toBe(true);
    expect(irToStatsSummary(r1.ir).totalMassKg).toBe(50);
    expect(irToActiveFlexbodies(r1.ir)).toEqual([]);
    expect(irToPowertrainSummary(r1.ir).devices).toEqual([]);
    expect(irToInteractionGroups(r1.ir, []).length).toBe(0);
    expect(Array.isArray(irToDiagnostics(r1.ir))).toBe(true);

    const h1 = computeAssemblyHash([{ partName: 'm', partPath: '/m/', hidden: false }], {});
    const h2 = computeAssemblyHash([{ partName: 'm', partPath: '/m/', hidden: true }], {});
    expect(h1).toBe(h2);

    const iso = computeSubmeshIsolationConfig({
      effectiveIsolateMesh: true,
      jbeamDefinesFlexbodies: false,
      activeMatchingMeshNames: []
    });
    expect(iso.forceExplicit).toBe(true);
    expect(iso.allowedMeshNames.size).toBe(0);
  });
});
