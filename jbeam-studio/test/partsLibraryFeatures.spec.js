import { describe, it, expect } from 'vitest';
import {
  filterDonorVehicles,
  filterDonorParts,
  sortDonorParts,
  paginateItems,
  loadCustomFilterPresets,
  saveCustomFilterPresets
} from '../src/features/partsLibrary/partsFilterUtils.js';
import {
  tailorPartJbeam,
  mergeSubmeshesIntoConsolidatedDae,
  generateBlenderSyncScript
} from '../src/features/partsLibrary/partImporter.js';

describe('Parts Library Filtering & Presets', () => {
  const vehicles = [
    { id: 'covet', name: 'Ibishu Covet', brand: 'Ibishu', type: 'Car', bodyStyle: 'Hatchback' },
    { id: 'd15', name: 'Gavril D-Series', brand: 'Gavril', type: 'Truck', bodyStyle: 'Pickup' }
  ];
  const vehMap = new Map(vehicles.map((v) => [v.id, v]));
  const parts = [
    {
      id: 'covet::covet_engine_15',
      vehicleId: 'covet',
      partKey: 'covet_engine_15',
      name: '1.5L I4',
      category: 'engine',
      hasFlexbody: true,
      flexbodyMeshes: ['covet_engine']
    },
    {
      id: 'covet::covet_bumper_F',
      vehicleId: 'covet',
      partKey: 'covet_bumper_F',
      name: 'Front Bumper',
      category: 'body',
      hasFlexbody: true,
      flexbodyMeshes: ['covet_bumper_F']
    },
    {
      id: 'd15::pickup_engine_v8',
      vehicleId: 'd15',
      partKey: 'pickup_engine_v8',
      name: '5.5L V8',
      category: 'engine',
      hasFlexbody: false,
      flexbodyMeshes: []
    }
  ];

  it('filters vehicles by type, bodyStyle, multi-select arrays, and search', () => {
    expect(filterDonorVehicles(vehicles, { bodyStyle: 'Hatchback' })).toHaveLength(1);
    expect(filterDonorVehicles(vehicles, { vehicleType: 'Truck' })).toHaveLength(1);
    expect(filterDonorVehicles(vehicles, { search: 'gavril' })).toHaveLength(1);
    expect(filterDonorVehicles(vehicles, { vehicleTypes: ['Car', 'Truck'] })).toHaveLength(2);
    expect(
      filterDonorVehicles(vehicles, { vehicleTypes: ['Car', 'Truck'], bodyStyles: ['Pickup'] }).map(
        (v) => v.id
      )
    ).toEqual(['d15']);
  });

  it('filters parts by config equippedPartKeys and category', () => {
    const filtered = filterDonorParts(parts, vehMap, {
      selectedVehicleId: 'covet',
      equippedPartKeys: ['covet_engine_15'],
      category: 'engine'
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].partKey).toBe('covet_engine_15');
  });

  it('paginates items and persists custom filter presets', () => {
    const page2 = paginateItems([1, 2, 3, 4, 5], 2, 2);
    expect(page2.items).toEqual([3, 4]);
    expect(page2.totalPages).toBe(3);

    const mem = new Map();
    const storage = {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => mem.set(k, v)
    };
    const presets = [
      { id: 'p1', name: 'Hatch Engines', filters: { bodyStyle: 'Hatchback', category: 'engine' } }
    ];
    saveCustomFilterPresets(presets, storage);
    expect(loadCustomFilterPresets(storage)).toEqual(presets);
  });

  it('orders all parts by category before pagination when groupByCategory is enabled', () => {
    const sample = [
      { id: '1', name: 'Alpha Body', category: 'body' },
      { id: '2', name: 'Zeta Engine', category: 'engine' },
      { id: '3', name: 'Beta Suspension', category: 'suspension' },
      { id: '4', name: 'Alpha Engine', category: 'engine' }
    ];
    const sorted = sortDonorParts(sample, 'name', vehMap, true);
    expect(sorted.map((p) => p.id)).toEqual(['4', '2', '3', '1']);
    const p1 = paginateItems(sorted, 1, 2);
    const p2 = paginateItems(sorted, 2, 2);
    expect(p1.items.every((p) => p.category === 'engine')).toBe(true);
    expect(p2.items.map((p) => p.category)).toEqual(['suspension', 'body']);
  });

  it('includes common.zip parts belonging to a donor vehicle and hides skin_* meta slots', () => {
    const mixed = [
      {
        id: 'bastion::bastion_body',
        vehicleId: 'bastion',
        partKey: 'bastion_body',
        slotType: 'bastion_body',
        category: 'body',
        jbeamEntry: 'vehicles/bastion/bastion_body.jbeam',
        stats: { nodes: 100 }
      },
      {
        id: 'common::bastion_engine_v6',
        vehicleId: 'common',
        partKey: 'bastion_engine_v6',
        slotType: 'bastion_engine',
        category: 'engine',
        jbeamEntry: 'vehicles/common/bastion/bastion_engine_v6.jbeam',
        stats: { nodes: 12 }
      },
      {
        id: 'common::tire_F',
        vehicleId: 'common',
        partKey: 'tire_F',
        slotType: 'tire_F',
        category: 'wheels',
        jbeamEntry: 'vehicles/common/tires/tire_F.jbeam',
        stats: { nodes: 0 }
      },
      {
        id: 'common::taxi_ad',
        vehicleId: 'common',
        partKey: 'taxi_ad',
        slotType: 'skin_taxi_ad',
        category: 'other',
        jbeamEntry: 'vehicles/common/adcarrier.jbeam',
        stats: { nodes: 0 }
      },
      {
        id: 'common::unrelated',
        vehicleId: 'common',
        partKey: 'unrelated',
        slotType: 'etk_engine',
        category: 'engine',
        jbeamEntry: 'vehicles/common/etk/etk_engine.jbeam',
        stats: { nodes: 10 }
      }
    ];
    const allVeh = filterDonorParts(mixed, vehMap, {
      selectedVehicleId: 'bastion',
      vehicleConfigPartKeys: ['bastion_body', 'bastion_engine_v6', 'tire_F']
    });
    expect(allVeh.map((p) => p.partKey)).toEqual(['bastion_body', 'bastion_engine_v6', 'tire_F']);

    const cfgOnly = filterDonorParts(mixed, vehMap, {
      selectedVehicleId: 'bastion',
      equippedPartKeys: ['bastion_engine_v6']
    });
    expect(cfgOnly.map((p) => p.partKey)).toEqual(['bastion_engine_v6']);
  });
});

describe('Part Import & Tailoring Engine', () => {
  it('tailors JBeam nodes, offsets coordinates, and reports broken donor chassis mounts', () => {
    const partData = {
      slotType: 'barstow_engine',
      nodes: [
        ['id', 'posX', 'posY', 'posZ'],
        ['e1r', -0.1, -1.5, 0.3],
        ['e1l', 0.1, -1.5, 0.3]
      ],
      beams: [
        ['id1:', 'id2:'],
        ['e1r', 'e1l'],
        ['e1r', 'f1r'] // f1r is on the donor chassis, not in this part
      ]
    };

    const res = tailorPartJbeam({
      partKey: 'barstow_engine_v8',
      partData,
      newPartKey: 'my_v8',
      targetSlotType: 'hatch_engine',
      nodePrefix: 'v8_',
      offset: { x: 0, y: 0.25, z: 0.1 }
    });

    expect(res.partKey).toBe('my_v8');
    expect(res.tailoredPart.slotType).toBe('hatch_engine');
    expect(res.tailoredPart.nodes[1]).toEqual(['v8_e1r', -0.1, -1.25, 0.4]);
    expect(res.tailoredPart.beams[1]).toEqual(['v8_e1r', 'v8_e1l']);
    expect(res.brokenMounts).toEqual(['f1r']);
  });

  it('merges only targeted submeshes into a single consolidated DAE with offset', () => {
    const donorDae = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA version="1.4.1">
  <library_effects><effect id="eff1"></effect><effect id="eff2"></effect></library_effects>
  <library_materials><material id="mat1"><instance_effect url="#eff1"/></material><material id="mat2"><instance_effect url="#eff2"/></material></library_materials>
  <library_geometries><geometry id="geo_eng"></geometry><geometry id="geo_hood"></geometry></library_geometries>
  <library_visual_scenes>
    <visual_scene id="Scene">
      <node id="my_engine" name="my_engine">
        <instance_geometry url="#geo_eng"><bind_material><technique_common><instance_material symbol="m1" target="#mat1"/></technique_common></bind_material></instance_geometry>
      </node>
      <node id="my_hood" name="my_hood">
        <instance_geometry url="#geo_hood"><bind_material><technique_common><instance_material symbol="m2" target="#mat2"/></technique_common></bind_material></instance_geometry>
      </node>
    </visual_scene>
  </library_visual_scenes>
</COLLADA>`;

    const merged = mergeSubmeshesIntoConsolidatedDae(null, donorDae, ['my_engine'], {
      x: 0,
      y: 0.5,
      z: 0
    });
    expect(merged).toContain('id="my_engine"');
    expect(merged).toContain('id="geo_eng"');
    expect(merged).toContain('id="mat1"');
    expect(merged).toContain('<translate sid="library_offset">0 0.5 0</translate>');
    expect(merged).not.toContain('id="my_hood"');
    expect(merged).not.toContain('id="geo_hood"');

    // Incremental merge with rotation & scale
    const merged2 = mergeSubmeshesIntoConsolidatedDae(
      merged,
      donorDae,
      ['my_hood'],
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 90 },
      { x: 1.5, y: 1.5, z: 1.5 }
    );
    expect(merged2).toContain('id="my_engine"');
    expect(merged2).toContain('id="my_hood"');
    expect(merged2).toContain('<rotate sid="library_rotZ">0 0 1 90</rotate>');
    expect(merged2).toContain('<scale sid="library_scale">1.5 1.5 1.5</scale>');
  });

  it('scales and rotates JBeam nodes around centroid when importing', () => {
    const res = tailorPartJbeam({
      partKey: 'bar',
      partData: {
        slotType: 's',
        nodes: [
          ['id', 'posX', 'posY', 'posZ'],
          ['a', -1, 0, 0],
          ['b', 1, 0, 0]
        ]
      },
      newPartKey: 'scaled_bar',
      nodePrefix: 'p_',
      offset: { x: 0, y: 2, z: 0 },
      rotation: { x: 0, y: 0, z: 90 },
      scale: { x: 2, y: 1, z: 1 }
    });
    expect(res.tailoredPart.nodes[1]).toEqual(['p_a', 0, 0, 0]);
    expect(res.tailoredPart.nodes[2]).toEqual(['p_b', 0, 4, 0]);
  });

  it('generates Blender sync script', () => {
    const py = generateBlenderSyncScript({
      daePath: 'C:\\mod\\library_parts.dae',
      blendPath: 'C:\\mod\\car.blend'
    });
    expect(py).toContain('bpy.ops.wm.collada_import');
    expect(py).toContain('Parts_Library');
  });
});
