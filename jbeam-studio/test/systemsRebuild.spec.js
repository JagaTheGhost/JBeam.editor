import { describe, it, expect } from 'vitest';
import { decodeWithMeta } from '../src/features/jbeam/sjsonParser.js';
import { buildWorkspaceIndex } from '../src/features/assembly/vehicleIndexer.js';
import { extractSystemsOverview } from '../src/features/systems/systemsExtractor.js';
import {
  insertTriggerLossless,
  updateSystemItemInText
} from '../src/features/systems/systemsAstUpdater.js';
import { validateJBeamDocument } from '../src/features/jbeam/jbeamValidator.js';

describe('Rebuilt Systems Workspace', () => {
  it('updates glowMap string fields in-place without duplicating keys', () => {
    const src = `{
  "etk_lights": {
    "glowMap": {
      "etk_headlight": {"simpleFunction":"lowhighbeam", "off":"etk_lights_off", "on":"etk_lights_on", "on_intense":"etk_lights_intense"}
    }
  }
}`;
    const lines = src.split('\n');
    const lineIdx = lines.findIndex((l) => l.includes('"etk_headlight":'));
    const startCol = lines[lineIdx].indexOf('{');
    const endCol = lines[lineIdx].lastIndexOf('}') + 1;
    const gmItem = {
      kind: 'glowMap',
      materialKey: 'etk_headlight',
      partName: 'etk_lights',
      __meta: { range: [lineIdx, startCol, lineIdx, endCol] }
    };

    const res = updateSystemItemInText(src, gmItem, {
      simpleFunction: 'highbeam',
      on: 'etk_lights_bright'
    });
    expect(res.error).toBeNull();
    expect(res.modified).toBe(true);
    expect(res.updatedText).toContain('"simpleFunction":"highbeam"');
    expect(res.updatedText).toContain('"on":"etk_lights_bright"');
    expect(res.updatedText.match(/"simpleFunction"/g)?.length).toBe(1);
    expect(res.updatedText.match(/"on"/g)?.length).toBe(1);
  });

  it('auto-syncs actionsEnabled for non-common trigger actions and skips for common:*', () => {
    const base = `{
  "veh_body": {
    "information": { "name": "Body" }
  }
}`;
    const customRes = insertTriggerLossless(base, 'veh_body', {
      id: 'hood_latch',
      action: 'hoodCatch',
      pos: { x: 0, y: -1.8, z: 0.9 }
    });
    expect(customRes.error).toBeNull();
    expect(customRes.updatedText).toContain('"triggerEventLinks2"');
    expect(customRes.updatedText).toContain('"actionsEnabled"');
    expect(customRes.updatedText).toContain('["hoodCatch"]');

    const commonRes = insertTriggerLossless(base, 'veh_body', {
      id: 'hl_switch',
      action: 'common:toggle_headlights',
      pos: { x: 0.3, y: -0.5, z: 0.9 }
    });
    expect(commonRes.error).toBeNull();
    expect(commonRes.updatedText).not.toContain('"actionsEnabled"');
  });

  it('extracts hydros, couplers, occupants, and modular bulb nodeMove offsets', () => {
    const src = `{
  "veh_body": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      ["h1", 0.1, -1.2, 0.5],
      ["h2", 0.4, -1.2, 0.5],
      ["c1", 0.0, -1.9, 0.8]
    ],
    "hydros": [
      ["id1:", "id2:", "inputSource", "inLimit", "outLimit"],
      ["h1", "h2", "steering_input", 0.85, 1.15]
    ],
    "couplers": [
      ["id1:", "id2:", "couplerTag", "couplerRadius"],
      ["c1", "", "hoodCatch", 0.15]
    ],
    "slots2": [
      ["name", "allowTypes", "denyTypes", "default", "description"],
      ["veh_seat_FL_occupant", ["seat_occupant"], [], "occupant_generic", "Driver Seat", {"nodeMove":{"x":0.35,"y":-0.1,"z":0.7}, "variables":{"$seatID":"driver", "$occupant_camPitch":14}}],
      ["veh_hl_L_bulb", ["headlightBulb_halogen_55W"], [], "headlightBulb_halogen_55W", "Left Bulb", {"nodeMove":{"x":0.1,"y":0,"z":0.05}, "variables":{"$electric":"lowbeam", "$posX":0.6, "$posY":-1.9, "$posZ":0.7, "$rotX":0, "$rotZ":180, "$deformGroup":"hl_L_break"}}]
    ]
  }
}`;
    const decoded = decodeWithMeta(src, 'veh_body.jbeam', false).data;
    const ov = extractSystemsOverview(decoded);

    expect(ov.hydros).toHaveLength(1);
    expect(ov.hydros[0].inputSource).toBe('steering_input');
    expect(ov.couplers).toHaveLength(1);
    expect(ov.couplers[0].couplerTag).toBe('hoodCatch');
    expect(ov.occupants).toHaveLength(1);
    expect(ov.occupants[0].seatID).toBe('driver');
    expect(ov.lights).toHaveLength(1);
    expect(ov.lights[0].origin[0]).toBeCloseTo(0.7, 4);
    expect(ov.lights[0].origin[2]).toBeCloseTo(0.75, 4);
    expect(ov.lights[0].deformGroup).toBe('hl_L_break');
  });

  it('validates unlinked triggers, missing actionsEnabled, and incomplete glowMaps', () => {
    const src = `{
  "veh_test": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      ["n1", 0, 0, 0],
      ["n2", 1, 0, 0],
      ["n3", 0, 1, 0]
    ],
    "actionsEnabled": [
      ["id"]
    ],
    "triggers2": [
      ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
      ["unlinked_trig", "n1", "n2", "n3", "box", {"x":0.1,"y":0.1,"z":0.1}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}],
      ["linked_trig", "n1", "n2", "n3", "box", {"x":0.1,"y":0.1,"z":0.1}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}]
    ],
    "triggerEventLinks2": [
      ["triggerId:triggers2", "triggerInput", "inputAction"],
      ["linked_trig", "action0", "customMissingAction"]
    ],
    "glowMap": {
      "broken_glow": {"off":"mat_off", "on":"mat_on"}
    }
  }
}`;
    const res = validateJBeamDocument(src, 'veh_test.jbeam');
    const msgs = res.problems.map((p) => p.message);
    expect(msgs.some((m) => m.includes('unlinked_trig'))).toBe(true);
    expect(
      msgs.some((m) => m.includes('customMissingAction') && m.includes('actionsEnabled'))
    ).toBe(true);
    expect(msgs.some((m) => m.includes('broken_glow') && m.includes('simpleFunction'))).toBe(true);
  });

  it('extracts controllers, dynamic electricsCatalog, highlightMeshes, and skips disabled triggers', () => {
    const src = `{
  "starlander_hood": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      ["hl2r", -0.2, -1.8, 0.9],
      ["hl3r", -0.1, -1.8, 0.9],
      ["hl1r", -0.2, -1.7, 0.9]
    ],
    "controller": [
      ["fileName"],
      ["advancedCouplerControl", {"name":"hoodLatchCouplerR"}]
    ],
    "hoodLatchCouplerR": {
      "groupType": "manualClose",
      "couplerNodes": [
        ["cid1", "cid2"],
        ["hl1r", "hl2r"]
      ],
      "openForceConditions": [
        ["advancedCouplerControlName", "requiredStates"],
        ["hoodLatchCouplerL", ["detached", "broken"]]
      ]
    },
    "triggers2": [
      ["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"],
      ["hoodr", "hl2r", "hl3r", "hl1r", "box", {"x":0.03, "y":-0.05, "z":0.055}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"x":0.022, "y":0, "z":-0.01}, {"mesh":["lock_a_R", "lock_b_R"]}],
      ["disabled_trig", "hl2r", "hl3r", "hl1r", "box", {"x":0.1, "y":0.1, "z":0.1}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"x":0, "y":0, "z":0}, {"disable":true}]
    ],
    "props": [
      ["func", "mesh", "idRef:", "idX:", "idY:", "baseRotation", "rotation", "translation", "min", "max", "offset", "multiplier"],
      ["custom_boost", "boost_needle", "hl2r", "hl3r", "hl1r", {"x":0,"y":0,"z":0}, {"x":0,"y":-240,"z":0}, {"x":0,"y":0,"z":0}, 0, 2.5, 0, 1]
    ],
    "glowMap": {
      "custom_beacon": {"simpleFunction": "beacon_mode_2", "off": "b_off", "on": "b_on"}
    }
  }
}`;
    const decoded = decodeWithMeta(src, 'starlander_hood.jbeam', false).data;
    const ov = extractSystemsOverview(decoded);

    expect(ov.controllers).toHaveLength(1);
    expect(ov.controllers[0].name).toBe('hoodLatchCouplerR');
    expect(ov.controllers[0].groupType).toBe('manualClose');
    expect(ov.controllers[0].couplerNodesCount).toBe(1);
    expect(ov.triggers).toHaveLength(1);
    expect(ov.triggers[0].id).toBe('hoodr');
    expect(ov.triggers[0].highlightMeshes).toEqual(['lock_a_R', 'lock_b_R']);
    expect(ov.electricsCatalog.lightChannels.some((c) => c.id === 'beacon_mode_2')).toBe(true);
    expect(
      ov.electricsCatalog.propChannels.some((c) => c.id === 'custom_boost' && c.max === 2.5)
    ).toBe(true);
  });

  it('prioritizes folder-matching primary core root part over common and auxiliary main parts', () => {
    const files = [
      {
        path: 'vehicles/common/common_seat.jbeam',
        content: '{"common_root":{"slotType":"main","slots":[["type","default","description"]]}}'
      },
      {
        path: 'vehicles/starlander/starlander_trailer.jbeam',
        content:
          '{"starlander_trailer":{"slotType":"main","slots":[["type","default","description"]]}}'
      },
      {
        path: 'vehicles/starlander/starlander.jbeam',
        content:
          '{"starlander":{"slotType":"main","slots":[["type","default","description"],["body","starlander_body","Body"]]}}'
      }
    ];
    const index = buildWorkspaceIndex(files, 'D:/mods/vehicles/starlander');
    expect(index.rootParts[0].partName).toBe('starlander');
  });

  it('marks unresolved-node triggers and lights instead of falling back to [0,0,0.7], and applies slot transforms', () => {
    const parts = {
      veh_lightbar: {
        __slotOptions: { nodeMove: { x: 0, y: 0.5, z: 1.0 } },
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
            'missing_trig',
            'no_n1',
            'no_n2',
            'no_n3',
            'box',
            { x: 0.1, y: 0.1, z: 0.1 },
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 }
          ]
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
            'lowbeam',
            'SPOTLIGHT',
            'no_n1',
            'no_n2',
            'no_n3',
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 },
            0,
            1,
            0,
            1
          ],
          [
            'highbeam',
            'SPOTLIGHT',
            'no_n1',
            'no_n2',
            'no_n3',
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 },
            0,
            1,
            0,
            1,
            { baseTranslationGlobal: { x: 0.2, y: -0.3, z: 0.5 } }
          ]
        ]
      }
    };
    const ov = extractSystemsOverview(parts);
    expect(ov.triggers[0].unresolved).toBe(true);
    expect(ov.triggers[0].origin).toBeNull();
    const missingLight = ov.lights.find((l) => l.func === 'lowbeam');
    expect(missingLight.unresolved).toBe(true);
    expect(missingLight.origin).toBeNull();
    const globalLight = ov.lights.find((l) => l.func === 'highbeam');
    expect(globalLight.unresolved).toBe(false);
    expect(globalLight.origin[1]).toBeCloseTo(0.2, 4);
    expect(globalLight.origin[2]).toBeCloseTo(1.5, 4);
  });
});
