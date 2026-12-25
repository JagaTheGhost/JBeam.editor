import { describe, it, expect } from 'vitest';
import { buildWorkspaceIndex } from '../src/features/assembly/vehicleIndexer.js';
import {
  resolveAssemblyTree,
  partFitsSlot,
  mergeCompatibilitySections
} from '../src/features/assembly/assemblyResolver.js';
import { compileVehicle } from '../src/domain/compiler/compileVehicle.js';
import { irToCompositeParts } from '../src/domain/compiler/irAdapters.js';
import { extractSystemsOverview } from '../src/features/systems/systemsExtractor.js';
import { computeTriggerPlacement } from '../src/features/jbeam/triggersMath.js';

describe('Assembly Part Matching & Triggers Parity', () => {
  it('enforces allowTypes and denyTypes on selected parts in resolveAssemblyTree', () => {
    const files = [
      {
        path: 'vehicles/car/car.jbeam',
        content: `{
          "car_main": {
            "slotType": "main",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["car_bumper_F", ["car_bumper_F"], ["car_bumper_heavy"], "bumper_stock", "Front Bumper"]
            ]
          },
          "bumper_stock": { "slotType": "car_bumper_F" },
          "bumper_heavy": { "slotType": ["car_bumper_F", "car_bumper_heavy"] },
          "wrong_door": { "slotType": "car_door_FL" }
        }`
      }
    ];
    const index = buildWorkspaceIndex(files);

    expect(partFitsSlot(index.partsMap.bumper_stock, index.partsMap.car_main.slots[0])).toBe(true);
    expect(partFitsSlot(index.partsMap.bumper_heavy, index.partsMap.car_main.slots[0])).toBe(false);
    expect(partFitsSlot(index.partsMap.wrong_door, index.partsMap.car_main.slots[0])).toBe(false);

    const deniedTree = resolveAssemblyTree('car_main', index.partsMap, index.slotTypeMap, {
      car_bumper_F: 'bumper_heavy'
    });
    expect(deniedTree.slots[0].child).toBeNull();
    expect(deniedTree.slots[0].chosenPart).toBe('');

    const wrongTree = resolveAssemblyTree('car_main', index.partsMap, index.slotTypeMap, {
      car_bumper_F: 'wrong_door'
    });
    expect(wrongTree.slots[0].child).toBeNull();
  });

  it('resolves relative .pc partsTree slotPaths in compileVehicle', () => {
    const files = [
      {
        path: 'vehicles/car/car.jbeam',
        content: `{
          "car_main": {
            "slotType": "main",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["branch_a", ["branch_a"], [], "part_a", "Branch A"],
              ["branch_b", ["branch_b"], [], "part_b", "Branch B"]
            ]
          },
          "part_a": {
            "slotType": "branch_a",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["shared_slot", ["shared_type"], [], "opt_1", "Shared"]
            ]
          },
          "part_b": {
            "slotType": "branch_b",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["shared_slot", ["shared_type"], [], "opt_1", "Shared"]
            ]
          },
          "opt_1": { "slotType": "shared_type" },
          "opt_2": { "slotType": "shared_type" }
        }`
      }
    ];

    const ir = compileVehicle({
      files,
      config: {
        mainPartName: 'car_main',
        parts: {
          '/branch_a/shared_slot/': 'opt_2',
          '/branch_b/shared_slot/': 'opt_1'
        }
      }
    });

    const aShared = ir.partsTree.slots[0].child.slots[0];
    const bShared = ir.partsTree.slots[1].child.slots[0];
    expect(aShared.chosenPart).toBe('opt_2');
    expect(bShared.chosenPart).toBe('opt_1');
  });

  it('appends triggers2 into triggers without overwriting existing rows', () => {
    const partData = {
      triggers: { 0: { id: 'legacy_trig' } },
      triggers2: { 0: { id: 'modern_trig' } }
    };
    mergeCompatibilitySections(partData);
    expect(partData.triggers2).toBeUndefined();
    expect(partData.triggers['0'].id).toBe('legacy_trig');
    expect(partData.triggers['1'].id).toBe('modern_trig');
  });

  it('applies trigger translation and rotation offsets in computeTriggerPlacement', () => {
    const nodesDict = {
      n0: { posX: 0, posY: 0, posZ: 0 },
      nx: { posX: 1, posY: 0, posZ: 0 },
      ny: { posX: 0, posY: 1, posZ: 0 }
    };
    const placed = computeTriggerPlacement(
      {
        id: 't1',
        'idRef:': 'n0',
        'idX:': 'nx',
        'idY:': 'ny',
        type: 'sphere',
        size: 0.1,
        baseTranslation: [0, 0, 0],
        translation: [0.25, 0, 0.5]
      },
      nodesDict
    );
    expect(placed).not.toBeNull();
    expect(placed.origin[0]).toBeCloseTo(0.25, 4);
    expect(placed.origin[1]).toBeCloseTo(0.5, 4);
  });

  it('overwrites duplicate node IDs instead of double-counting and resolves beam/tri CIDs', () => {
    const files = [
      {
        path: 'vehicles/car/car.jbeam',
        content: `{
          "car_main": {
            "slotType": "main",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["car_addon", ["car_addon"], [], "addon_1", "Addon"]
            ],
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              {"nodeWeight": 10},
              ["n1", 0, 0, 0],
              ["n2", 1, 0, 0]
            ],
            "beams": [
              ["id1:", "id2:"],
              ["n1", "n2"],
              ["n1", "missing_node"]
            ],
            "triangles": [
              ["id1:", "id2:", "id3:"],
              ["n1", "n2", "n3"]
            ]
          },
          "addon_1": {
            "slotType": "car_addon",
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              {"nodeWeight": 15},
              ["n2", 1.5, 0, 0],
              ["n3", 0, 1, 0]
            ]
          }
        }`
      }
    ];

    const ir = compileVehicle({
      files,
      config: { mainPartName: 'car_main', parts: {} }
    });

    // n1 (10kg) + n2 overridden (15kg) + n3 (15kg) = 3 nodes, 40kg total
    expect(ir.nodes).toHaveLength(3);
    expect(ir.stats.totalMassKg).toBe(40);
    expect(ir.nodes[ir.nodesById.n2].pos[0]).toBeCloseTo(1.5, 4);
    expect(ir.beams[0].cid1).toBe(0);
    expect(ir.beams[0].cid2).toBe(1);
    expect(ir.beams[1].cid2).toBeNull();
    expect(ir.triangles[0].cid3).toBe(2);
    expect(
      ir.diagnostics.some((d) => d.stage === 'links' && d.message.includes('missing_node'))
    ).toBe(true);
  });

  it('enforces coreSlot, seeds vehicle.options defaults, and preserves nested slotOptions', () => {
    const files = [
      {
        path: 'vehicles/car/car.jbeam',
        content: `{
          "car_main": {
            "slotType": "main",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["car_body", ["car_body"], [], "body_std", "Body", {"coreSlot": true, "nodeMove": {"x": 0, "y": 0, "z": 1.0}}]
            ]
          },
          "body_std": {
            "slotType": "car_body",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["car_sub", ["car_sub"], [], "sub_a", "Sub", {"nodeMove": {"x": 0.5, "y": 0, "z": 0}}]
            ],
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              ["b1", 0, 0, 0]
            ]
          },
          "sub_a": {
            "slotType": "car_sub",
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              ["s1", 0, 0, 0]
            ]
          }
        }`
      }
    ];

    const ir = compileVehicle({
      files,
      config: {
        mainPartName: 'car_main',
        parts: { car_body: 'none' }
      }
    });

    // coreSlot forces body_std even when selection is 'none'
    expect(ir.partsTree.slots[0].chosenPart).toBe('body_std');
    // vehicle.options defaults seeded
    expect(ir.options.nodeWeight).toBe(25);
    expect(ir.options.beamSpring).toBe(4300000);
    // b1 has parent nodeMove z=1.0, s1 has child nodeMove x=0.5
    expect(ir.nodes[ir.nodesById.b1].pos[2]).toBeCloseTo(1.0, 4);
    expect(ir.nodes[ir.nodesById.s1].pos[0]).toBeCloseTo(0.5, 4);
  });

  it('preserves slotType, slots2, triggerEventLinks, actionsEnabled, couplers, and glowMap through irToCompositeParts', () => {
    const files = [
      {
        path: 'vehicles/car/car.jbeam',
        content: `{
          "car_main": {
            "slotType": "main",
            "slots2": [
              ["name", "allowTypes", "denyTypes", "default", "description"],
              ["car_door_FL", ["car_door_FL"], [], "door_fl", "Front Left Door"]
            ],
            "glowMap": {
              "car_hl": {"simpleFunction": "lowbeam", "off": "hl_off", "on": "hl_on"}
            }
          },
          "door_fl": {
            "slotType": "car_door_FL",
            "nodes": [
              ["id", "posX", "posY", "posZ"],
              ["d1", 0.7, -0.5, 0.8],
              ["d2", 0.7, 0.2, 0.8],
              ["d3", 0.7, -0.5, 1.1]
            ],
            "actionsEnabled": [["id"], ["doorLatch_FL"]],
            "triggers2": [
              ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
              ["door_handle_FL", "d1", "d2", "d3", "box", [0.1, 0.1, 0.1], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]
            ],
            "triggerEventLinks2": [
              ["triggerId:triggers2", "triggerInput", "inputAction"],
              ["door_handle_FL", "action0", "doorLatch_FL"]
            ],
            "couplers": [
              ["id1:", "id2:", "couplerTag"],
              ["d1", "", "doorLatch_FL"]
            ]
          }
        }`
      }
    ];

    const ir = compileVehicle({ files, config: { mainPartName: 'car_main', parts: {} } });
    const composite = irToCompositeParts(ir);

    expect(composite.car_main.slotType).toBe('main');
    expect(composite.car_main.slots2).toBeDefined();
    expect(composite.car_main.glowMap.car_hl.simpleFunction).toBe('lowbeam');
    expect(composite.door_fl.slotType).toBe('car_door_FL');
    expect(composite.door_fl.triggerEventLinks['0'].inputAction).toBe('doorLatch_FL');
    expect(composite.door_fl.actionsEnabled['0'].id).toBe('doorLatch_FL');
    expect(composite.door_fl.couplers['0'].couplerTag).toBe('doorLatch_FL');

    const overview = extractSystemsOverview(composite);
    expect(overview.triggers).toHaveLength(1);
    expect(overview.triggers[0].actions[0].action).toBe('doorLatch_FL');
    expect(overview.couplers).toHaveLength(1);
    expect(overview.glowMaps).toHaveLength(1);
  });
});
