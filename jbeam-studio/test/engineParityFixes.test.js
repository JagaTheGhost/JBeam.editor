import assert from 'node:assert';
import { decodeWithMeta } from '../src/features/jbeam/sjsonParser.js';
import { processAllParts } from '../src/features/jbeam/tableSchema.js';
import { updateNodeCoordinatesLossless } from '../src/features/jbeam/astUpdater.js';
import {
  getNodeXform,
  applyNodeXform,
  invertNodeXform
} from '../src/features/jbeam/nodeTransform.js';
import {
  extractPartsFromJBeamText,
  buildWorkspaceIndex
} from '../src/features/assembly/vehicleIndexer.js';
import {
  resolveAssemblyTree,
  getActiveAssembledParts,
  buildCompositeVehicleData,
  applyNodeOffsets
} from '../src/features/assembly/assemblyResolver.js';
import { validateJBeamDocument } from '../src/features/jbeam/jbeamValidator.js';

export async function runEngineParityFixesTests() {
  console.log('--- Running Engine Parity & Core Bugfix Tests ---');

  // Test 1: Double-offset bugfix on "$=" expression coordinates
  {
    const jbeamSource = `{
  "expr_part": {
    "variables": [
      ["name", "type", "unit", "category", "default", "min", "max", "step"],
      ["$track", "range", "m", "align", 1.0, 0.5, 1.5, 0.01]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      ["w1l", "$=$track * 0.5", 1.2, 0.35]
    ]
  }
}`;
    const bundle = decodeWithMeta(jbeamSource, 'expr.jbeam', true);
    const [parts] = processAllParts(bundle.data);
    const node = parts.expr_part.nodes.w1l;

    // Apply assembly slot offset (+0.10 in X, +0.20 in Z)
    applyNodeOffsets(node, { nodeOffset: { x: 0.1, y: 0, z: 0.2 } });
    // Un-offset evaluated posNoOffset is [0.5, 1.2, 0.35]; assembled pos is [0.6, 1.2, 0.55]
    assert.ok(Math.abs(node.posNoOffset[0] - 0.5) < 1e-6);
    assert.ok(Math.abs(node.pos[0] - 0.6) < 1e-6);
    assert.ok(Math.abs(node.pos[2] - 0.55) < 1e-6);

    // User drags w1l by +0.05m in X (world X: 0.6 -> 0.65)
    const res = updateNodeCoordinatesLossless(jbeamSource, [{ ...node, pos: [0.65, 1.2, 0.55] }]);
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.modifiedCount, 1);
    assert.ok(
      res.updatedText.includes('"$=($track * 0.5) + 0.05"'),
      `Expected delta +0.05 (not -0.05!), got:\n${res.updatedText}`
    );
    console.log('✓ Test 1: "$=" expression coordinate edit with assembly offset passed.');
  }

  // Test 2: nodeRotate + pivot + centerline nodeOffset=0 + invertNodeXform AST round-trip
  {
    const jbeamSource = `{
  "rot_part": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      ["c0", 0, 1.0, 0.5],
      ["s1", 1.0, 0.0, 0.0]
    ]
  }
}`;
    const bundle = decodeWithMeta(jbeamSource, 'rot.jbeam', true);
    const [parts] = processAllParts(bundle.data);
    const c0 = parts.rot_part.nodes.c0;
    const s1 = parts.rot_part.nodes.s1;

    // Centerline node x == 0 must NOT receive nodeOffset.x
    applyNodeOffsets(c0, { nodeOffset: { x: 0.25, y: 0, z: 0 } });
    assert.strictEqual(c0.pos[0], 0, 'Centerline x=0 node must stay at x=0 under nodeOffset');

    // Rotate s1 (1, 0, 0) by +90 deg around Z at origin -> (0, 1, 0), then move +1 in Z -> (0, 1, 1)
    const slotOpts = {
      nodeRotate1: { x: 0, y: 0, z: 90 },
      nodeMove2: { x: 0, y: 0, z: 1.0 }
    };
    applyNodeOffsets(s1, slotOpts);
    assert.ok(
      Math.abs(s1.pos[0] - 0) < 1e-5 &&
        Math.abs(s1.pos[1] - 1) < 1e-5 &&
        Math.abs(s1.pos[2] - 1) < 1e-5,
      `Expected rotated+moved [0, 1, 1], got ${JSON.stringify(s1.pos)}`
    );

    // Dragging world pos to [0, 2, 1] should invert back to raw local [2, 0, 0]
    const res = updateNodeCoordinatesLossless(jbeamSource, [{ ...s1, pos: [0, 2, 1] }]);
    assert.strictEqual(res.error, null);
    assert.ok(
      res.updatedText.includes('["s1", 2, 0, 0]'),
      `Expected raw local [2, 0, 0], got:\n${res.updatedText}`
    );
    console.log('✓ Test 2: nodeRotate + centerline nodeOffset + inverse AST round-trip passed.');
  }

  // Test 3: $components, $+ / $* / $< / $> dict merge, dynamic disable, and modifier leak detection
  {
    const mainJBeam = `{
  "veh_main": {
    "slotType": "main",
    "components": {
      "chassis": { "width": 1.6 }
    },
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ["veh_engine", ["veh_engine"], [], "eng_base", "Engine"],
      ["veh_ecu", ["veh_ecu"], [], "ecu_sport", "ECU"],
      ["veh_bumper", ["veh_bumper"], [], "bmp_std", "Bumper", {"nodeRotate": {"x": 0, "y": 0, "z": 0}}]
    ],
    "variables": [
      ["name", "type", "unit", "category", "default", "min", "max", "step"],
      ["$showBumperMesh", "range", "", "body", 0, 0, 1, 1]
    ],
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 12.5},
      ["m1", "$=$components.chassis.width * 0.5", 0, 0.5]
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamSpring": 999000},
      ["m1", "m1"]
    ]
  }
}`;
    const engJBeam = `{
  "eng_base": {
    "slotType": "veh_engine",
    "mainEngine": {
      "maxRPM": 6500,
      "torqueModMult": 1.0
    }
  },
  "ecu_sport": {
    "slotType": "veh_ecu",
    "mainEngine": {
      "$+maxRPM": 700,
      "$*torqueModMult": 1.15
    }
  },
  "bmp_std": {
    "slotType": "veh_bumper",
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      ["b1", 0.5, 2.0, 0.4]
    ],
    "beams": [
      ["id1:", "id2:"],
      ["m1", "b1"]
    ],
    "flexbodies": [
      ["mesh", "[group]:", "nonFlexMaterials"],
      {"disable": "$=$showBumperMesh == 0"},
      ["bumper_mesh", ["bmp"]]
    ]
  }
}`;
    const files = [
      { path: 'veh/main.jbeam', content: mainJBeam },
      { path: 'veh/eng.jbeam', content: engJBeam }
    ];
    const index = buildWorkspaceIndex(files);
    // Verify vehicleIndexer extracted nodeRotate slotOption
    const bmpSlot = index.partsMap.veh_main.slots.find((s) => s.name === 'veh_bumper');
    assert.ok(
      bmpSlot?.slotOptions?.nodeRotate,
      'vehicleIndexer must extract nodeRotate slotOptions'
    );

    const tree = resolveAssemblyTree('veh_main', index.partsMap, index.slotTypeMap, {});
    const activeParts = getActiveAssembledParts(tree, {});
    const readFn = async (p) => files.find((f) => f.path === p)?.content;

    // 3a: With default $showBumperMesh = 0 -> bumper_mesh is disabled
    const comp0 = await buildCompositeVehicleData(activeParts, readFn, {});
    assert.ok(
      Math.abs(comp0.veh_main.nodes.m1.pos[0] - 0.8) < 1e-6,
      '$components expression must resolve to 0.8'
    );
    assert.strictEqual(comp0.__mergedDicts.mainEngine.maxRPM, 7200, '$+maxRPM must add to 7200');
    assert.ok(
      Math.abs(comp0.__mergedDicts.mainEngine.torqueModMult - 1.15) < 1e-6,
      '$*torqueModMult must multiply to 1.15'
    );
    assert.strictEqual(
      Object.keys(comp0.bmp_std.flexbodies).filter((k) => k !== '__meta').length,
      0,
      'Flexbody with dynamic disable should be omitted when $showBumperMesh == 0'
    );

    // Modifier leak from veh_main (nodeWeight=12.5, beamSpring=999000) into bmp_std must be detected!
    assert.ok(
      comp0.__modifierLeaks.length >= 2,
      `Expected >=2 modifier leaks, got ${comp0.__modifierLeaks.length}`
    );
    assert.ok(
      comp0.__modifierLeaks.some(
        (l) =>
          l.key === 'beamSpring' &&
          l.origin.partName === 'veh_main' &&
          l.intoParts.includes('bmp_std')
      )
    );
    assert.strictEqual(
      comp0.bmp_std.beams['0'].beamSpring,
      999000,
      'Leaking beamSpring must carry over into bmp_std'
    );

    // Validator must surface the leak when given compositeVehicleParts, but NOT report leaks on standalone single-part validation
    const singleVal = validateJBeamDocument(mainJBeam, 'veh/main.jbeam');
    assert.strictEqual(singleVal.problems.filter((p) => p.source === 'Modifiers').length, 0);
    const compVal = validateJBeamDocument(mainJBeam, 'veh/main.jbeam', {
      compositeVehicleParts: comp0
    });
    assert.ok(
      compVal.problems.some((p) => p.source === 'Modifiers' && p.message.includes('beamSpring'))
    );

    // 3b: Overriding $showBumperMesh = 1 via .pc configVars brings bumper_mesh back!
    const comp1 = await buildCompositeVehicleData(activeParts, readFn, { $showBumperMesh: 1 });
    assert.strictEqual(
      Object.keys(comp1.bmp_std.flexbodies).filter((k) => k !== '__meta').length,
      1,
      'Flexbody should re-appear when .pc configVars sets $showBumperMesh = 1'
    );

    console.log(
      '✓ Test 3: $components, dict merge ops, dynamic disable, and modifier leak detection passed.'
    );
  }
}
