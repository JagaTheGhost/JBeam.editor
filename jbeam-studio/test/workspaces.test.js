import assert from 'node:assert/strict';
import {
  WORKSPACES,
  VALID_WORKSPACE_IDS,
  FUTURE_WORKSPACE_TEMPLATES,
  WORKSPACE_STORAGE_KEY,
  WORKSPACE_PREFS_VERSION,
  DEFAULT_WORKSPACE_PREFS,
  getWorkspaceById,
  sanitizeWorkspacePrefs,
  loadWorkspacePrefs,
  saveWorkspacePrefs,
  computeConfigDiff
} from '../src/features/workspaces/workspaceRegistry.js';
import {
  computeEngineCurves,
  peakOfCurve,
  calculateGearboxMetrics,
  resolveMechanicalEngineBundle
} from '../src/features/powertrain/powertrainCurves.js';
import { extractMechanicalOverview } from '../src/features/mechanical/mechanicalExtractor.js';
import {
  updateSectionPropertyLossless,
  insertRowsIntoSectionLossless
} from '../src/features/jbeam/astUpdater.js';
import { analyzeSuspensionKinematics } from '../src/features/suspension/suspensionSolver.js';
import { HistoryManager } from '../src/features/jbeam/historyManager.js';
import {
  extractSystemsOverview,
  evaluateGlowMapActive
} from '../src/features/systems/systemsExtractor.js';
import {
  insertTriggerLossless,
  insertPropLossless,
  updateSystemItemInText,
  deleteSystemItemInText
} from '../src/features/systems/systemsAstUpdater.js';
import { decodeWithMeta } from '../src/features/jbeam/sjsonParser.js';
import { buildCompositeVehicleData } from '../src/features/assembly/assemblyResolver.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    }
  };
}

export async function runWorkspacesTests() {
  console.log('--- Running Blender-Style Workspace Registry & Config Diff Tests ---');

  // 1. Registry schema covers core workspaces cleanly
  assert.deepEqual(VALID_WORKSPACE_IDS, [
    'jbeam',
    'assembly',
    'mechanical',
    'systems'
  ]);
  assert.equal(WORKSPACES.length, 4);
  assert.ok(FUTURE_WORKSPACE_TEMPLATES.some((f) => f.id === 'gauges'));
  assert.ok(FUTURE_WORKSPACE_TEMPLATES.some((f) => f.id === 'shading'));
  assert.ok(!FUTURE_WORKSPACE_TEMPLATES.some((f) => f.id === 'suspension'));

  assert.equal(getWorkspaceById('assembly').capabilities.preferredMeshRenderMode, 'shaded');
  assert.equal(getWorkspaceById('jbeam').capabilities.preferredMeshRenderMode, 'ghost');
  assert.equal(getWorkspaceById('unknown-id').id, 'jbeam');

  // 2. Empty/corrupt storage returns safe defaults
  const storage = createMemoryStorage();
  assert.deepEqual(loadWorkspacePrefs(storage), DEFAULT_WORKSPACE_PREFS);
  storage.setItem(WORKSPACE_STORAGE_KEY, '{bad-json');
  assert.deepEqual(loadWorkspacePrefs(storage), DEFAULT_WORKSPACE_PREFS);

  // 3. Version mismatch resets safely
  storage.setItem(
    WORKSPACE_STORAGE_KEY,
    JSON.stringify({
      version: WORKSPACE_PREFS_VERSION + 99,
      activeWorkspace: 'mechanical'
    })
  );
  assert.deepEqual(loadWorkspacePrefs(storage), DEFAULT_WORKSPACE_PREFS);

  // 4. Save/Load round-trip + clamping + invalid enum fallbacks
  const saved = saveWorkspacePrefs(
    {
      activeWorkspace: 'mechanical',
      assembly: {
        leftWidth: 999, // clamped to 560
        rightWidth: 100, // clamped to 260
        rightSubTab: 'compare',
        showJBeamOverlay: true
      },
      mechanical: {
        leftWidth: 310,
        rightWidth: 120, // clamped to 280
        centerView: 'flow_dyno', // legacy key normalized to 'powertrain'
        companionTab: 'split'
      }
    },
    storage
  );

  assert.equal(saved.activeWorkspace, 'mechanical');
  assert.equal(saved.assembly.leftWidth, 560);
  assert.equal(saved.assembly.rightWidth, 260);
  assert.equal(saved.assembly.rightSubTab, 'compare');
  assert.equal(saved.assembly.showJBeamOverlay, true);
  assert.equal(saved.mechanical.leftWidth, 310);
  assert.equal(saved.mechanical.rightWidth, 280);
  assert.equal(saved.mechanical.centerView, 'powertrain');
  assert.equal(saved.mechanical.companionTab, 'split');

  const reloaded = loadWorkspacePrefs(storage);
  assert.deepEqual(reloaded, saved);

  // Verify legacy standalone 3D/Code preferences normalize cleanly to 'split' (3D & Code)
  const migratedPrefs = sanitizeWorkspacePrefs({
    mechanical: { companionTab: 'xray' },
    systems: { viewMode: '3d' }
  });
  assert.equal(migratedPrefs.mechanical.companionTab, 'split');
  assert.equal(migratedPrefs.systems.viewMode, 'split');

  // 5. Fallback for invalid activeWorkspace
  const badWs = sanitizeWorkspacePrefs({ activeWorkspace: 'nonexistent' });
  assert.equal(badWs.activeWorkspace, 'jbeam');

  // 6. Side-by-side .pc configuration comparison diff helper
  const dragTab = {
    rootPart: 'bastion',
    slotSelections: {
      bastion_engine: 'bastion_engine_v8_6.5',
      bastion_transmission: 'bastion_transmission_8A_drag',
      bastion_body: 'bastion_body'
    },
    configVars: {
      $finaldrive_R: 3.09,
      $tirepressure_R: 18
    }
  };
  const driftTab = {
    rootPart: 'bastion',
    slotSelections: {
      bastion_engine: 'bastion_engine_v8_6.5',
      bastion_transmission: 'bastion_transmission_6M',
      bastion_differential_R: 'bastion_differential_R_welded',
      bastion_body: 'bastion_body'
    },
    configVars: {
      $finaldrive_R: 4.1,
      $tirepressure_R: 18
    }
  };

  const diff = computeConfigDiff(dragTab, driftTab);
  assert.equal(diff.sameRoot, true);
  assert.equal(diff.slotDiffs.length, 2);
  assert.deepEqual(
    diff.slotDiffs.map((d) => d.slot),
    ['bastion_differential_R', 'bastion_transmission']
  );
  assert.equal(diff.varDiffs.length, 1);
  assert.deepEqual(diff.varDiffs[0], {
    varName: '$finaldrive_R',
    activeVal: 3.09,
    compareVal: 4.1
  });

  // 7. Supercharged engine boostPSI curve & gearbox shift-drop math
  const curves = computeEngineCurves(
    {
      idleRPM: 800,
      maxRPM: 6500,
      friction: 10,
      dynamicFriction: 0.015,
      torque: [
        ['rpm', 'torque'],
        [0, 0],
        [1000, 220],
        [3000, 420],
        [5000, 460],
        [6500, 390]
      ]
    },
    null,
    {
      type: 'roots',
      gearRatio: 1.5,
      pressurePSIPer1kRPM: 2.0,
      crankLossPer1kRPM: 4,
      clutchEngageRPM: 1000
    }
  );
  assert.ok(curves?.boostPSI instanceof Float64Array);
  const [peakBoost] = peakOfCurve(curves.boostPSI);
  assert.ok(peakBoost > 5, 'Supercharged curve should compute positive PSI boost');

  const gears = calculateGearboxMetrics([3.0, 2.0, 1.5], 3.73, 6000, 0.33, 800);
  assert.equal(gears.length, 3);
  assert.equal(gears[0].rpmDrop, 0);
  assert.equal(gears[1].landingRpm, 4000);
  assert.equal(gears[1].rpmDrop, 2000);

  // 8. Non-driven free-rolling front spindles on RWD vehicles should not trigger broken link errors
  const rwdOverview = extractMechanicalOverview({
    bastion_engine: {
      powertrain: [
        ['type', 'name', 'inputName', 'inputIndex'],
        ['combustionEngine', 'mainEngine', 'dummy', 0],
        ['differential', 'differential_R', 'mainEngine', 1]
      ]
    },
    bastion_suspension_F: {
      powertrain: [
        ['type', 'name', 'inputName', 'inputIndex'],
        ['spindle', 'spindleFL', 'wheelaxleFL', 1],
        ['shaft', 'spindleFR', 'wheelaxleFR', 1]
      ]
    }
  });
  assert.equal(
    rwdOverview.powertrainIssues.filter((i) => i.severity === 'error').length,
    0,
    'Free-rolling front spindles (spindle or shaft type) should not raise broken powertrain errors'
  );

  // 9. Lossless AST section property update preserves comments & indentation
  const jbeamSample = `{
  "eng_part": {
    "mainEngine": {
      // Keep this comment intact
      "idleRPM": 750,
      "maxRPM": 6200,
    },
  }
}`;
  const updated = updateSectionPropertyLossless(
    jbeamSample,
    'eng_part',
    'mainEngine',
    'maxRPM',
    7100
  );
  assert.equal(updated.modified, true);
  assert.ok(updated.updatedText.includes('// Keep this comment intact'));
  assert.ok(updated.updatedText.includes('"maxRPM": 7100,'));
  assert.ok(updated.updatedText.includes('"idleRPM": 750,'));

  // 10. Global Multi-File HistoryManager: batch undo/redo & typing coalescing
  const hm = new HistoryManager(50);
  hm.recordEdit({
    tabId: 'tab-a',
    beforeText: 'a1',
    afterText: 'a2',
    label: 'Typing',
    typing: true
  });
  hm.recordEdit({
    tabId: 'tab-a',
    beforeText: 'a2',
    afterText: 'a3',
    label: 'Typing',
    typing: true
  });
  assert.equal(hm.undoStack.length, 1, 'Consecutive typing in same tab should coalesce');
  hm.recordBatch(
    [
      { tabId: 'tab-a', beforeText: 'a3', afterText: 'a4' },
      { tabId: 'tab-b', beforeText: 'b1', afterText: 'b2' }
    ],
    'Symmetry Cross-File Move'
  );
  assert.equal(hm.undoStack.length, 2);
  const undoneBatch = hm.undo();
  assert.equal(undoneBatch.entries.length, 2);
  assert.equal(undoneBatch.entries[1].beforeText, 'b1');
  const redoneBatch = hm.redo();
  assert.equal(redoneBatch.entries[0].afterText, 'a4');
  assert.equal(redoneBatch.entries[1].afterText, 'b2');

  // 11. Mechanical Extractor: contributing powertrain modifier parts, susp arms & DAE mesh buckets
  const richOverview = extractMechanicalOverview({
    bastion_engine_v8: {
      slotType: 'bastion_engine',
      powertrain: [
        ['type', 'name', 'inputName', 'inputIndex'],
        ['combustionEngine', 'mainEngine', 'dummy', 0]
      ],
      flexbodies: [['v8_block_custom']]
    },
    bastion_v8_ecu: {
      slotType: 'bastion_ecu',
      mainEngine: { '$+revLimiterRPM': 400 }
    },
    bastion_suspension_F: {
      slotType: 'bastion_suspension_F',
      beams: [
        ['id1:', 'id2:'],
        ['fh1l', 'fx1l', { beamType: '|NORMAL' }],
        ['fh1l', 'fs1l', { beamType: '|BOUNDED', beamSpring: 42000, beamDamp: 3200 }]
      ],
      flexbodies: [['lower_wishbone_FL']]
    }
  });
  assert.ok(richOverview.powertrainPartsList.some((p) => p.partName === 'bastion_v8_ecu'));
  assert.ok(richOverview.suspArmBeams.some((b) => b.id1 === 'fh1l' && b.id2 === 'fx1l'));
  assert.ok(richOverview.mechMeshBuckets.powertrain.includes('v8_block_custom'));
  assert.ok(richOverview.mechMeshBuckets.suspension.includes('lower_wishbone_FL'));

  // 12. Systems Workspace: extractor (triggers2, spotlights, 0.40 bulbs, cameras, openables, glowMaps) & AST sync
  const sysOverview = extractSystemsOverview({
    test_door_FR: {
      slotType: 'test_door_FR',
      flexbodies: [['test_door_panel_R']],
      nodes: {
        d9r: { posX: -0.82, posY: 0.23, posZ: 1.0 },
        d8r: { posX: -0.84, posY: -0.3, posZ: 0.99 },
        d6r: { posX: -0.91, posY: 0.21, posZ: 0.64 },
        d4r: { posX: -0.92, posY: -0.86, posZ: 0.64 }
      },
      triggers2: [
        [
          'id',
          'idRef:',
          'idX:',
          'idY:',
          'type',
          'size',
          'baseRotation',
          'rotation',
          'translation',
          'baseTranslation'
        ],
        [
          'door_FR',
          'd9r',
          'd8r',
          'd6r',
          'box',
          { x: 0.2, y: 0.02, z: 0.09 },
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          { x: 0.1, y: 0.13, z: 0.015 }
        ]
      ],
      triggerEventLinks2: [
        ['triggerId:triggers2', 'triggerInput', 'inputAction'],
        ['door_FR', 'action0', 'door_FR']
      ]
    },
    test_lights: {
      slotType: 'test_lights',
      nodes: {
        he4r: { posX: -0.7, posY: -2.1, posZ: 0.72 },
        he3r: { posX: -0.5, posY: -2.1, posZ: 0.72 },
        he2r: { posX: -0.7, posY: -2.1, posZ: 0.85 }
      },
      props: [
        [
          'func',
          'mesh',
          'idRef:',
          'idX:',
          'idY:',
          'baseRotation',
          'rotation',
          'translation',
          'min',
          'max',
          'offset',
          'multiplier'
        ],
        [
          'lowhighbeam',
          'SPOTLIGHT',
          'he4r',
          'he3r',
          'he2r',
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          0,
          1,
          0,
          1,
          { baseTranslation: { x: -0.7, y: -2.2, z: 0.72 }, lightOuterAngle: 60 }
        ]
      ],
      slots2: [
        ['name', 'allowTypes', 'denyTypes', 'default', 'description'],
        [
          'headlight_R_bulb',
          ['headlightBulb_halogen_55W'],
          [],
          'headlightBulb_halogen_55W',
          'Right Bulb',
          {
            variables: {
              $electric: 'lowbeam',
              $posX: -0.72,
              $posY: -2.2,
              $posZ: 0.73,
              $rotX: 0,
              $rotY: 0,
              $rotZ: 180
            }
          }
        ]
      ],
      glowMap: {
        test_headlight: {
          simpleFunction: { lowbeam: 1, highbeam: 1 },
          off: 'test_lights',
          on: 'test_lights_on',
          on_intense: 'test_lights_hi'
        }
      },
      camerasInternal: [
        ['type', 'x', 'y', 'z', 'fov', 'id1:', 'id2:', 'id3:', 'id4:', 'id5:', 'id6:'],
        ['hood', 0, -0.8, 1.25, 75, 'he4r', 'he3r', 'he2r', 'he4r', 'he3r', 'he2r']
      ]
    }
  });

  assert.equal(sysOverview.triggers.length, 1);
  assert.equal(sysOverview.triggers[0].openableId, 'door_FR');
  assert.equal(sysOverview.openables.length, 1);
  assert.ok(sysOverview.openables[0].flexbodyMeshes.includes('test_door_panel_R'));
  assert.equal(sysOverview.lights.length, 2);
  assert.equal(sysOverview.cameras.length, 1);
  assert.equal(
    evaluateGlowMapActive(sysOverview.glowMaps, { lowbeam: false }).get('test_headlight'),
    'test_lights'
  );
  assert.equal(
    evaluateGlowMapActive(sysOverview.glowMaps, { lowbeam: true }).get('test_headlight'),
    'test_lights_on'
  );
  assert.equal(
    evaluateGlowMapActive(sysOverview.glowMaps, { highbeam: true }).get('test_headlight'),
    'test_lights_hi'
  );

  // AST insert -> update -> delete round-trip for triggers
  const baseJbeam = `{\n  "my_part": {\n    "slotType": "my_part",\n    "nodes": [\n      ["id", "posX", "posY", "posZ"],\n      ["n1", 0, 0, 1]\n    ]\n  }\n}`;
  const trigInserted = insertTriggerLossless(baseJbeam, 'my_part', {
    id: 'trunk_btn',
    idRef: 'n1',
    idX: 'n1',
    idY: 'n1',
    action: 'trunk',
    pos: { x: 0, y: 1.5, z: 0.9 }
  });
  assert.ok(trigInserted.updatedText.includes('"triggers2"'));
  assert.ok(trigInserted.updatedText.includes('"trunk_btn"'));

  const lightInserted = insertPropLossless(trigInserted.updatedText, 'my_part', {
    mesh: 'SPOTLIGHT',
    func: 'lowhighbeam',
    idRef: 'n1',
    idX: 'n1',
    idY: 'n1',
    pos: { x: -0.6, y: -2.0, z: 0.7 }
  });
  assert.ok(lightInserted.updatedText.includes('"SPOTLIGHT"'));

  const decodedSys = decodeWithMeta(lightInserted.updatedText, 'sys.jbeam', true);
  const extracted2 = extractSystemsOverview(decodedSys.data);
  assert.equal(extracted2.triggers.length, 1);
  assert.equal(extracted2.lights.length, 1);

  const movedTrig = updateSystemItemInText(lightInserted.updatedText, extracted2.triggers[0], {
    baseTranslationGlobal: [0.25, 1.55, 0.95]
  });
  assert.ok(movedTrig.modified);
  assert.ok(movedTrig.updatedText.includes('0.25'));

  const deletedTrig = deleteSystemItemInText(lightInserted.updatedText, extracted2.triggers[0]);
  assert.ok(deletedTrig.modified);
  assert.ok(!deletedTrig.updatedText.includes('"trunk_btn"'));

  // 13. Verify extractSystemsOverview works after tableSchema/processPart turns triggers2 rows into id-keyed objects
  const compSys = await buildCompositeVehicleData(
    [{ partName: 'my_part', filePath: 'sys.jbeam' }],
    async () => lightInserted.updatedText,
    {}
  );
  const compExtracted = extractSystemsOverview(compSys);
  assert.equal(
    compExtracted.triggers.length,
    1,
    'tableSchema id-keyed triggers2 rows must be extracted'
  );
  assert.equal(compExtracted.triggers[0].id, 'trunk_btn');
  assert.equal(compExtracted.lights.length, 1);

  // 14. Verify hood/trunk openable hinge axes, child-slot flexbody attachment, & light/prop orientations
  const hingeAndLightSample = JSON.stringify({
    bastion_hood: {
      slotType: 'bastion_hood',
      slots2: [
        ['name', 'allowTypes', 'denyTypes', 'default', 'description'],
        ['bastion_hood_vents', ['bastion_hood_vents'], [], 'bastion_hood_vents', 'Vents']
      ],
      flexbodies: [
        ['mesh', '[group]:', 'nonFlexMaterials'],
        ['bastion_hood', ['bastion_hood']]
      ],
      nodes: [
        ['id', 'posX', 'posY', 'posZ'],
        ['h1', 0.5, -2.0, 0.8],
        ['h2', -0.5, -2.0, 0.8],
        ['h3', 0.5, -0.8, 0.96],
        ['h4', -0.5, -0.8, 0.96]
      ]
    },
    bastion_hood_vents: {
      slotType: 'bastion_hood_vents',
      flexbodies: [
        ['mesh', '[group]:', 'nonFlexMaterials'],
        ['bastion_hood_vent_mesh', ['bastion_hood']]
      ]
    },
    bastion_trunk: {
      slotType: 'bastion_trunk',
      flexbodies: [
        ['mesh', '[group]:', 'nonFlexMaterials'],
        ['bastion_trunk', ['bastion_trunk']]
      ],
      nodes: [
        ['id', 'posX', 'posY', 'posZ'],
        ['t1', 0.5, 1.3, 1.05],
        ['t2', -0.5, 1.3, 1.05],
        ['t3', 0.5, 2.2, 0.95],
        ['t4', -0.5, 2.2, 0.95]
      ]
    },
    test_lights_props: {
      slotType: 'test_lights_props',
      nodes: [
        ['id', 'posX', 'posY', 'posZ'],
        ['f5l', 0.4, -0.9, 0.4],
        ['f5r', -0.4, -0.9, 0.4],
        ['f6l', 0.4, -0.9, 0.9]
      ],
      props: [
        [
          'func',
          'mesh',
          'idRef:',
          'idX:',
          'idY:',
          'baseRotation',
          'rotation',
          'translation',
          'min',
          'max',
          'offset',
          'multiplier'
        ],
        [
          'lowhighbeam',
          'SPOTLIGHT',
          'f5l',
          'f5r',
          'f6l',
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          0,
          0,
          0,
          1,
          { baseRotationGlobal: { x: 90, y: 0, z: 0 }, lightRange: 50, lightOuterAngle: 45 }
        ],
        [
          'wheelspeed',
          'bastion_speedometer_needle',
          'f5l',
          'f5r',
          'f6l',
          { x: -69.5, y: 0, z: 180 },
          { x: 0, y: 0, z: -3.5 },
          { x: 0, y: 0, z: 0 },
          0,
          85,
          25,
          1
        ]
      ]
    }
  });
  const decodedHinge = decodeWithMeta(hingeAndLightSample, 'hinge.jbeam', true);
  const ovHinge = extractSystemsOverview(decodedHinge.data);
  const hoodOp = ovHinge.openables.find((o) => o.id === 'hood');
  const trunkOp = ovHinge.openables.find((o) => o.id === 'trunk');
  assert.ok(hoodOp && trunkOp, 'Hood and trunk openables should be extracted');
  assert.deepEqual(hoodOp.axis, [-1, 0, 0], 'Hood axis [-1,0,0] lifts front (-Y) upward (+Z)');
  assert.ok(
    Math.abs(hoodOp.pivot[2] - 0.96) < 0.01,
    'Hood hinge Z should come from rear cowl nodes'
  );
  assert.ok(
    hoodOp.flexbodyMeshes.includes('bastion_hood_vent_mesh'),
    'Child slot vent mesh should follow hood'
  );
  assert.deepEqual(trunkOp.axis, [1, 0, 0], 'Trunk axis [1,0,0] lifts rear (+Y) upward (+Z)');
  assert.ok(
    Math.abs(trunkOp.pivot[2] - 1.05) < 0.01,
    'Trunk hinge Z should come from front trunk-lid hinge nodes'
  );
  const spotLt = ovHinge.lights.find((l) => l.partName === 'test_lights_props');
  assert.ok(
    spotLt && spotLt.dir[2] < -0.95,
    `rx:90 spotlight should point downward (-Z), got ${spotLt?.dir}`
  );
  const needlePr = ovHinge.props.find((p) => p.mesh === 'bastion_speedometer_needle');
  assert.ok(
    needlePr && needlePr.axes.Z[1] > 0.3 && needlePr.axes.Z[2] < -0.9,
    'Prop axes Z should tilt along gauge face'
  );
  assert.ok(
    ovHinge.partSummaries.some((s) => s.partName === 'test_lights_props' && s.systemCount === 2)
  );

  // 15. Cross-vehicle compatibility: processed slots2 bulbs, filament string glowMaps, sphere triggers, trailing-comment AST, splitter gearbox, 3-wheeler/multi-axle suspension & prop fallback
  const truckAndPropJbeam = `{
    "percheron_cab_S": {
      "slotType": "percheron_cab",
      "slots2": [
        ["name", "allowTypes", "denyTypes", "default", "description"],
        ["percheron_bulb_L", ["led_amber"], [], "led_amber", "Cab Beacon Bulb", {"variables": {"$electric":"beaconSpin_L", "$posX":0.5, "$posY":-1.6, "$posZ":2.4, "$rotX":0, "$rotZ":180}}]
      ],
      "glowMap": {
        "percheron_highbeam": { "simpleFunction": "highbeam_filament", "off": "perch_off", "on": "perch_on" }
      },
      "flexbodies": [
        ["mesh", "[group]:", "nonFlexMaterials"],
        ["percheron_cab_S", ["percheron_cab"]]
      ],
      "nodes": [
        ["id", "posX", "posY", "posZ"],
        ["c1", 0.5, -2.0, 0.7],
        ["c2", -0.5, -2.0, 0.7],
        ["c3", 0.5, -0.5, 2.2]
      ]
    },
    "pigeon_tailgate": {
      "slotType": "pigeon_tailgate",
      "triggers2": [
        ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
        ["tailgate_latch", "c1", "c2", "c3", "sphere", 0.08, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"color":[1,0.5,0,1]}]
      ],
      "nodes": [
        ["id", "posX", "posY", "posZ"],
        ["tg1", 0.4, 1.3, 0.55],
        ["tg2", -0.4, 1.3, 0.55],
        ["tg3", 0.4, 1.35, 1.0]
      ]
    },
    "piano_prop": {
      "slotType": "piano",
      "nodes": [
        ["id", "posX", "posY", "posZ"],
        ["pn1", 0.5, -0.5, 0.1],
        ["pn2", -0.5, -0.5, 0.1],
        ["pn3", 0.5, 0.5, 1.1]
      ],
      "beams": [
        ["id1:", "id2:"], // trailing comment test
        ["pn1", "pn2"] // last row comment
      ]
    }
  }`;
  // 15a. Processed (tableSchema) composite vehicle extracts modular slots2 bulbs & string _filament glowMap
  const compPerch = await buildCompositeVehicleData(
    [
      { partName: 'percheron_cab_S', filePath: 'perch.jbeam' },
      { partName: 'pigeon_tailgate', filePath: 'pig.jbeam' }
    ],
    async () => truckAndPropJbeam,
    {}
  );
  const ovPerch = extractSystemsOverview(compPerch);
  assert.equal(
    ovPerch.lights.length,
    1,
    'Modular slots2 bulbs must be extracted from tableSchema-normalized composite parts'
  );
  assert.equal(ovPerch.lights[0].electric, 'lightbar');
  const activeGm = evaluateGlowMapActive(ovPerch.glowMaps, { highbeam: true });
  assert.equal(
    activeGm.get('percheron_highbeam'),
    'perch_on',
    'String simpleFunction with _filament suffix must light up'
  );
  assert.ok(
    ovPerch.openables.some((o) => o.id === 'tailgate'),
    'Tailgate openable extracted cleanly'
  );

  // 15b. Sphere trigger AST update targets baseTranslation object (index 3) and preserves {color:...}; trailing comment comma stays valid
  const sphTrig = ovPerch.triggers[0];
  const sphMoved = updateSystemItemInText(truckAndPropJbeam, sphTrig, {
    baseTranslation: [0.12, 0.34, 0.56]
  });
  assert.ok(
    sphMoved.modified && sphMoved.updatedText.includes('"color":[1,0.5,0,1]'),
    'Sphere trigger update must preserve options color object'
  );
  assert.ok(
    sphMoved.updatedText.includes('0.12'),
    'Sphere trigger update must edit baseTranslation'
  );
  const trailingInsert = insertRowsIntoSectionLossless(truckAndPropJbeam, 'piano_prop', 'beams', [
    '["pn2", "pn3"]'
  ]);
  assert.ok(
    trailingInsert.updatedText.includes('["pn1", "pn2"], // last row comment'),
    'Comma must precede inline trailing comment'
  );

  // 15c. Splitter gearbox does not overwrite main gearbox; non-engine prop returns isFallback=true & eng=null
  const compPiano = await buildCompositeVehicleData(
    [{ partName: 'piano_prop', filePath: 'piano.jbeam' }],
    async () => truckAndPropJbeam,
    {}
  );
  const pianoBundle = resolveMechanicalEngineBundle(compPiano);
  assert.equal(pianoBundle.isFallback, true);
  assert.equal(
    pianoBundle.eng,
    null,
    'Non-engine prop should return eng=null instead of fake 460 Nm engine'
  );

  const multiAxleMock = {
    percheron_chassis: {
      slotType: 'percheron_chassis',
      powertrain: [
        ['type', 'name', 'inputName', 'inputIndex'],
        ['combustionEngine', 'mainEngine', 'dummy', 0],
        ['manualGearbox', 'gearbox', 'mainEngine', 1],
        ['manualGearbox', 'tCaseRangebox', 'gearbox', 1]
      ],
      gearbox: { gearRatios: [-6.0, 0, 7.2, 4.5, 2.8, 1.8, 1.0, 0.78] },
      tCaseRangebox: { gearRatios: [1.0, 2.2] },
      nodes: [
        ['id', 'posX', 'posY', 'posZ', 'nodeWeight'],
        ['fwF_L', 0.9, -2.0, 0.45, 5],
        ['fwF_Li', 0.6, -2.0, 0.45, 5],
        ['fwF_R', -0.9, -2.0, 0.45, 5],
        ['fwF_Ri', -0.6, -2.0, 0.45, 5],
        ['fwR1_L', 0.9, 1.0, 0.45, 5],
        ['fwR1_Li', 0.6, 1.0, 0.45, 5],
        ['fwR1_R', -0.9, 1.0, 0.45, 5],
        ['fwR1_Ri', -0.6, 1.0, 0.45, 5],
        ['fwR2_L', 0.9, 2.3, 0.45, 5],
        ['fwR2_Li', 0.6, 2.3, 0.45, 5],
        ['fwR2_R', -0.9, 2.3, 0.45, 5],
        ['fwR2_Ri', -0.6, 2.3, 0.45, 5]
      ],
      pressureWheels: [
        [
          'name',
          'hubGroup',
          'group',
          'node1:',
          'node2:',
          'nodeS',
          'nodeArm:',
          'wheelDir',
          'radius'
        ],
        ['FL', '', '', 'fwF_Li', 'fwF_L', 9999, 'fwF_Li', 1, 0.45],
        ['FR', '', '', 'fwF_Ri', 'fwF_R', 9999, 'fwF_Ri', -1, 0.45],
        ['RL1', '', '', 'fwR1_Li', 'fwR1_L', 9999, 'fwR1_Li', 1, 0.45],
        ['RR1', '', '', 'fwR1_Ri', 'fwR1_R', 9999, 'fwR1_Ri', -1, 0.45],
        ['RL2', '', '', 'fwR2_Li', 'fwR2_L', 9999, 'fwR2_Li', 1, 0.45],
        ['RR2', '', '', 'fwR2_Ri', 'fwR2_R', 9999, 'fwR2_Ri', -1, 0.45]
      ]
    }
  };
  const compTruck = await buildCompositeVehicleData(
    [{ partName: 'percheron_chassis', filePath: 'perch.jbeam' }],
    async () => JSON.stringify(multiAxleMock),
    {}
  );
  const ovTruckMech = extractMechanicalOverview(compTruck, 'percheron_chassis');
  assert.equal(
    ovTruckMech.gearboxSpecs?.name,
    'gearbox',
    '2-speed rangebox must not overwrite 6-speed main gearbox'
  );
  assert.equal(ovTruckMech.gearboxSpecs?.ratios.length, 6);
  const suspMulti = analyzeSuspensionKinematics(compTruck);
  assert.equal(
    suspMulti.axles.length,
    3,
    '6x4 vehicle must produce 3 distinct axles instead of collapsing rear tandem axles'
  );

  // 16. Extended Systems Inspector & Mechanical Inspector AST Updaters
  const inspectorSample = `{
    "test_car": {
      "slotType": "main",
      "nodes": [
        ["id", "posX", "posY", "posZ"],
        ["n1", 0.5, -1.5, 0.5],
        ["n2", -0.5, -1.5, 0.5],
        ["n3", 0.5, -0.5, 0.5]
      ],
      "triggers2": [
        ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
        ["door_trig", "n1", "n2", "n3", "box", {"x":0.14, "y":0.04, "z":0.08}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"baseTranslationGlobal":{"x":0.75, "y":-0.4, "z":0.8}}]
      ],
      "triggerEventLinks2": [
        ["triggerId:triggers2", "triggerInput", "inputAction"],
        ["door_trig", "action0", "door_FL"]
      ],
      "props": [
        ["func", "mesh", "idRef:", "idX:", "idY:", "baseRotation", "rotation", "translation", "min", "max", "offset", "multiplier"],
        ["lowhighbeam", "SPOTLIGHT", "n1", "n2", "n3", {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, 0, 1, 0, 1, {"baseTranslationGlobal":{"x":0.6, "y":-2.0, "z":0.7}, "lightColor":{"r":255, "g":245, "b":220, "a":255}, "lightRange":70, "lightOuterAngle":55}],
        ["steering", "steeringwheel", "n1", "n2", "n3", {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":450}, {"x":0, "y":0, "z":0}, -1, 1, 0, 1]
      ],
      "slots2": [
        ["name", "allowTypes", "denyTypes", "default", "description"],
        ["headlight_bulb_L", ["headlightBulb_halogen_55W"], [], "headlightBulb_halogen_55W", "Left Bulb", { "coreSlot": true, "variables": { "$electric":"lowbeam", "$nodeRef":"n1", "$nodeX":"n2", "$nodeY":"n3", "$posX":0.6, "$posY":-2.0, "$posZ":0.7, "$rotX":0, "$rotY":0, "$rotZ":180 } }]
      ],
      "pressureWheels": [
        ["name", "hubGroup", "group", "node1:", "node2:", "nodeS", "nodeArm:", "wheelDir", "radius"],
        {"brakeTorque": 2100},
        ["FL", "", "", "n1", "n2", 9999, "n1", 1, 0.34]
      ]
    }
  }`;
  const sysOv16 = extractSystemsOverview(decodeWithMeta(inspectorSample, 'insp.jbeam', false).data);
  const boxTrig = sysOv16.triggers[0];
  const trigRes = updateSystemItemInText(inspectorSample, boxTrig, {
    size: [0.22, 0.06, 0.1],
    action: 'hoodCatch',
    idRef: 'n2',
    idX: 'n3'
  });
  assert.ok(trigRes.modified, 'Trigger update must modify text');
  const trigParsed = decodeWithMeta(trigRes.updatedText, 'insp_trig.jbeam', false).data;
  assert.equal(trigParsed.test_car.triggers2[1][1], 'n2');
  assert.equal(trigParsed.test_car.triggers2[1][5].x, 0.22);
  assert.equal(trigParsed.test_car.triggerEventLinks2[1][2], 'hoodCatch');

  const spotItem = sysOv16.lights.find((l) => l.kind === 'light');
  const spotRes = updateSystemItemInText(inspectorSample, spotItem, {
    lightColor: [120, 200, 255],
    range: 95,
    outerAngle: 72,
    func: 'fog',
    idY: 'n1'
  });
  assert.ok(spotRes.modified);
  const spotParsed = decodeWithMeta(spotRes.updatedText, 'insp_spot.jbeam', false).data;
  const spotRow = spotParsed.test_car.props[1];
  assert.equal(spotRow[0], 'fog');
  assert.equal(spotRow[4], 'n1');
  assert.equal(spotRow[12].lightColor.r, 120);
  assert.equal(spotRow[12].lightColor.g, 200);
  assert.equal(spotRow[12].lightColor.b, 255);
  assert.equal(spotRow[12].lightColor.a, 255);
  assert.equal(spotRow[12].lightRange, 95);
  assert.equal(spotRow[12].lightOuterAngle, 72);

  const propItem = sysOv16.props[0];
  const propRes = updateSystemItemInText(inspectorSample, propItem, {
    func: 'wheelspeed',
    rotation: [0, 360, 0],
    min: 0,
    max: 120,
    multiplier: 2.5
  });
  assert.ok(propRes.modified);
  const propParsed = decodeWithMeta(propRes.updatedText, 'insp_prop.jbeam', false).data;
  const propRow = propParsed.test_car.props[2];
  assert.equal(propRow[0], 'wheelspeed');
  assert.equal(propRow[6].y, 360);
  assert.equal(propRow[8], 0);
  assert.equal(propRow[9], 120);
  assert.equal(propRow[11], 2.5);

  const bulbItem = sysOv16.lights.find((l) => l.kind === 'bulb');
  const bulbRes = updateSystemItemInText(inspectorSample, bulbItem, {
    electric: 'highbeam',
    range: 85,
    outerAngle: 64,
    idRef: 'n3'
  });
  assert.ok(bulbRes.modified);
  const bulbParsed = decodeWithMeta(bulbRes.updatedText, 'insp_bulb.jbeam', false).data;
  const bulbVars = bulbParsed.test_car.slots2[1][5].variables;
  assert.equal(bulbVars.$electric, 'highbeam');
  assert.equal(bulbVars.$lightRange, 85);
  assert.equal(bulbVars.$lightOuterAngle, 64);
  assert.equal(bulbVars.$nodeRef, 'n3');

  const brakeRes = updateSectionPropertyLossless(
    inspectorSample,
    'test_car',
    'pressureWheels',
    'brakeTorque',
    3400
  );
  assert.ok(
    brakeRes.modified,
    'updateSectionPropertyLossless must edit nested pressureWheels brakeTorque'
  );
  const brakeParsed = decodeWithMeta(brakeRes.updatedText, 'insp_brake.jbeam', false).data;
  assert.equal(brakeParsed.test_car.pressureWheels[1].brakeTorque, 3400);

  console.log(
    '✓ Workspace registry, layout persistence, mechanical tuning, history & extractor tests passed!'
  );
}
