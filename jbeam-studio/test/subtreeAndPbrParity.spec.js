import { describe, it, expect } from 'vitest';
import {
  tailorSubtreeJbeam,
  bundleDonorMaterialsAndTextures
} from '../src/features/partsLibrary/partImporter.js';
import { collectSubtreePartNames } from '../src/features/assembly/assemblyTreeUtils.js';
import { pbrOf } from '../src/features/viewport/materialsParser.js';
import { buildDonorSlotTree } from '../src/features/partsLibrary/donorSlotTreeUtils.js';

describe('Subtree Import & PBR Palette Parity', () => {
  it('tailorSubtreeJbeam namespaces child slots and preserves internal cross-part node links', () => {
    const subtreeParts = {
      donor_engine: {
        slotType: 'donor_engine',
        slots: [
          ['type', 'default', 'description'],
          ['donor_transmission', 'donor_trans_auto', 'Transmission']
        ],
        nodes: [
          ['id', 'posX', 'posY', 'posZ'],
          ['e1', 0, -1, 0.5],
          ['e2', 0, -1.5, 0.5]
        ],
        beams: [
          ['id1:', 'id2:'],
          ['e1', 'e2'],
          ['e1', 'f1'] // external chassis mount
        ]
      },
      donor_trans_auto: {
        slotType: 'donor_transmission',
        nodes: [
          ['id', 'posX', 'posY', 'posZ'],
          ['t1', 0, -0.5, 0.4]
        ],
        beams: [
          ['id1:', 'id2:'],
          ['t1', 'e1'] // internal cross-part link to engine node e1
        ]
      }
    };

    const res = tailorSubtreeJbeam({
      rootPartKey: 'donor_engine',
      subtreeParts,
      newPartKey: 'mod_v8_engine',
      targetSlotType: 'mod_engine',
      subtreePrefix: 'v8_',
      nodePrefix: 'v8_'
    });

    expect(res.rootPartKey).toBe('mod_v8_engine');
    expect(res.stats.parts).toBe(2);
    expect(res.tailoredParts.mod_v8_engine.slotType).toBe('mod_engine');
    expect(res.tailoredParts.mod_v8_engine.slots[1]).toEqual([
      'v8_donor_transmission',
      'v8_donor_trans_auto',
      'Transmission'
    ]);
    expect(res.tailoredParts.v8_donor_trans_auto.slotType).toBe('v8_donor_transmission');
    // Internal cross-part beam t1 -> e1 is prefixed cleanly and NOT flagged as broken
    expect(res.tailoredParts.v8_donor_trans_auto.beams[1]).toEqual(['v8_t1', 'v8_e1']);
    expect(res.brokenMounts).toEqual(['f1']);
  });

  it('bundleDonorMaterialsAndTextures rewrites texture paths without overwriting existing mod materials', () => {
    const out = bundleDonorMaterialsAndTextures({
      matchedMaterials: {
        existing_mat: { name: 'existing_mat', Stages: [{ baseColorMap: 'old.dds' }] },
        donor_engine_mat: {
          name: 'donor_engine_mat',
          Stages: [
            {
              baseColorMap: 'vehicles/pickup/engine_c.dds',
              colorPaletteMap: 'vehicles/pickup/engine_p.dds'
            }
          ]
        }
      },
      textures: {
        'vehicles/pickup/engine_c.dds': { fileName: 'engine_c.dds', base64: 'AAAA' },
        'vehicles/pickup/engine_p.dds': { fileName: 'engine_p.dds', base64: 'BBBB' }
      },
      existingMaterials: {
        existing_mat: { name: 'existing_mat', Stages: [{ baseColorMap: 'textures/mod_keep.dds' }] }
      }
    });

    const parsed = JSON.parse(out.materialsJsonText);
    expect(out.addedMaterials).toBe(1);
    expect(parsed.existing_mat.Stages[0].baseColorMap).toBe('textures/mod_keep.dds');
    expect(parsed.donor_engine_mat.Stages[0].baseColorMap).toBe('textures/engine_c.dds');
    expect(parsed.donor_engine_mat.Stages[0].colorPaletteMap).toBe('textures/engine_p.dds');
    expect(out.textureFiles).toHaveLength(2);
  });

  it('collectSubtreePartNames gathers target part and all nested descendant parts', () => {
    const tree = {
      partName: 'frame',
      slots: [
        {
          slotName: 'engine',
          child: {
            partName: 'v8_engine',
            slots: [
              { slotName: 'trans', child: { partName: 'auto_trans', slots: [] } },
              { slotName: 'intake', child: { partName: 'turbo', slots: [] } }
            ]
          }
        },
        { slotName: 'body', child: { partName: 'suv_body', slots: [] } }
      ]
    };

    const set = collectSubtreePartNames(tree, 'v8_engine');
    expect([...set]).toEqual(['v8_engine', 'auto_trans', 'turbo']);
  });

  it('pbrOf extracts colorPaletteMap and colorPaletteUv for 3-slot paints', () => {
    const spec = pbrOf({
      name: 'car_body',
      version: 1.5,
      stages: [
        {
          baseColorMap: 'body_c.dds',
          colorPaletteMap: 'body_palette.dds',
          colorPaletteMapUseUV: 1
        }
      ],
      raw: {}
    });

    expect(spec.paint).toBe(true);
    expect(spec.colorPaletteMap).toBe('body_palette.dds');
    expect(spec.colorPaletteUv).toBe(1);
  });

  it('buildDonorSlotTree builds config-only tree and all-parts interactive slot tree', () => {
    const partsList = [
      {
        id: 'bastion::bastion',
        vehicleId: 'bastion',
        partKey: 'bastion',
        name: 'Bastion',
        slotType: 'main',
        slotTypes: ['main'],
        slotDefs: [
          {
            slotName: 'bastion_engine',
            allowTypes: ['bastion_engine'],
            denyTypes: [],
            defaultPart: 'bastion_engine_v6',
            description: 'Engine'
          },
          {
            slotName: 'bastion_body',
            allowTypes: ['bastion_body'],
            denyTypes: [],
            defaultPart: 'bastion_body',
            description: 'Body'
          }
        ]
      },
      {
        id: 'bastion::bastion_engine_v6',
        vehicleId: 'bastion',
        partKey: 'bastion_engine_v6',
        name: '3.5L V6 Engine',
        slotType: 'bastion_engine',
        slotTypes: ['bastion_engine'],
        slotDefs: [
          {
            slotName: 'bastion_transmission',
            allowTypes: ['bastion_transmission'],
            denyTypes: [],
            defaultPart: 'bastion_transmission_8A',
            description: 'Transmission'
          }
        ]
      },
      {
        id: 'bastion::bastion_engine_v8',
        vehicleId: 'bastion',
        partKey: 'bastion_engine_v8',
        name: '6.2L V8 Engine',
        slotType: 'bastion_engine',
        slotTypes: ['bastion_engine'],
        slotDefs: []
      },
      {
        id: 'bastion::bastion_transmission_8A',
        vehicleId: 'bastion',
        partKey: 'bastion_transmission_8A',
        name: '8-Speed Auto',
        slotType: 'bastion_transmission',
        slotTypes: ['bastion_transmission'],
        slotDefs: []
      }
    ];

    // Config mode: features only the config's equipped parts
    const cfgRes = buildDonorSlotTree({
      partsList,
      vehicleId: 'bastion',
      configPartsMap: { bastion_engine: 'bastion_engine_v6', bastion_body: '' },
      isConfigOnly: true
    });
    expect(cfgRes.tree.slots).toHaveLength(2);
    expect(cfgRes.tree.slots[0].chosenKey).toBe('bastion_engine_v6');
    expect(cfgRes.tree.slots[0].availableParts).toHaveLength(0);
    expect(cfgRes.tree.slots[0].childNode.slots[0].chosenKey).toBe('bastion_transmission_8A');
    expect(cfgRes.tree.slots[1].isEmpty).toBe(true);

    // All Vehicle Parts mode: lists all compatible parts for each slot
    const allRes = buildDonorSlotTree({
      partsList,
      vehicleId: 'bastion',
      isConfigOnly: false
    });
    expect(allRes.tree.slots[0].availableParts.map((p) => p.partKey)).toEqual([
      'bastion_engine_v6',
      'bastion_engine_v8'
    ]);
  });
});
