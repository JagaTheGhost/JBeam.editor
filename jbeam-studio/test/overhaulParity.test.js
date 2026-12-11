import assert from 'node:assert';
import {
  decodeWithMeta,
  decodeWithMetaWithDiagnostics
} from '../src/features/jbeam/sjsonParser.js';
import { parseSafe } from '../src/features/jbeam/expressionParser.js';
import { processAllParts } from '../src/features/jbeam/tableSchema.js';
import { extractPartVariables, resolvePartNodesAndBeams } from '../src/features/jbeam/variables.js';
import {
  parseVehicleConfiguration,
  buildWorkspaceIndex
} from '../src/features/assembly/vehicleIndexer.js';
import {
  resolveAssemblyTree,
  getActiveAssembledParts,
  getAssembledPartsWithVisibility,
  buildCompositeVehicleData
} from '../src/features/assembly/assemblyResolver.js';
import { readDae, buildAllDaeMeshes } from '../src/features/viewport/daeParser.js';
import { calculateMassProperties } from '../src/features/viewport/cogCalculator.js';
import {
  extractTorsionBars,
  extractRailsAndSlideNodes
} from '../src/features/jbeam/suspensionPhysicsParser.js';
import { toJsArray, getRowsList, stripMetaDeep } from '../src/domain/jbeam/elementUtils.js';

export async function runOverhaulParityTests() {
  console.log('--- Running Overhaul Parity & Regression Tests ---');

  // 1. SJSON: BOM, escapes, leading dot, Infinity, real Array with non-enumerable __meta, __proto__ guard
  {
    const sjsonInput = `\uFEFF{
      "__proto__": {"polluted": true},
      "part_a": {
        "arr": [.5, -inf, "\\u0041\\/B"],
        "nodes": [["id", "posX", "posY", "posZ"], ["n1", .25, -0.5, Infinity]]
      }
    }`;
    const bundle = decodeWithMetaWithDiagnostics(sjsonInput, 'test.jbeam');
    assert.ok(
      bundle && bundle.data && bundle.errors.length === 0,
      'BOM + .5 + inf + escapes should parse cleanly'
    );
    assert.ok(Array.isArray(bundle.data.part_a.arr), 'Decoded SJSON array must be a real Array');
    assert.ok(
      bundle.data.part_a.arr.__meta && bundle.data.part_a.arr.__meta.type === 'array',
      'Array must preserve non-enumerable __meta'
    );
    assert.strictEqual(
      Object.prototype.propertyIsEnumerable.call(bundle.data.part_a.arr, '__meta'),
      false,
      '__meta must remain non-enumerable'
    );
    assert.strictEqual(bundle.data.part_a.arr[0], 0.5);
    assert.strictEqual(bundle.data.part_a.arr[1], -Infinity);
    assert.strictEqual(bundle.data.part_a.arr[2], 'A/B');
    assert.strictEqual({}.polluted, undefined, '__proto__ must not pollute Object.prototype');

    // Error recovery without aborting
    const badBundle = decodeWithMetaWithDiagnostics('{"good": 1, "bad": [1, 2', 'bad.jbeam');
    assert.ok(badBundle.errors.length > 0, 'Malformed SJSON should record diagnostics');
    assert.strictEqual(badBundle.data.good, 1, 'Recovery should keep valid keys');
  }
  console.log('✓ Test 1: SJSON BOM, escapes, inf/.5, real Arrays & __proto__ guard passed.');

  // 2. Expression Parser: floor division, Lua table constructors & 1-based indexing, hyperbolic, log2-arg, smoothmin
  {
    assert.strictEqual(parseSafe('$=7 // 2')[1], 3);
    assert.strictEqual(parseSafe('$={10, 20, 30}[2]')[1], 20);
    assert.ok(Math.abs(parseSafe('$=log(8, 2)')[1] - 3) < 1e-9);
    assert.ok(Math.abs(parseSafe('$=sinh(0)')[1]) < 1e-9);
    assert.strictEqual(parseSafe('$=modf(3.75)')[1], 3);
    const sm = parseSafe('$=smoothmin(1, 2, 0.5)')[1];
    assert.ok(Math.abs(sm - 1) < 1e-9, `smoothmin(1,2,0.5) expected 1, got ${sm}`);
  }
  console.log(
    '✓ Test 2: Expression parser Lua operators, 1-based table indexing & functions passed.'
  );

  // 3. TableSchema & Variables: FLT_MAX inside arrays, skin meta preservation, range coercion, $ keys
  {
    const doc = `{
      "skin_part": {
        "slotType": "paint_design",
        "globalSkin": "custom",
        "skinName": "race_livery",
        "variables": [
          ["name", "type", "unit", "category", "default", "min", "max", "title", "description"],
          {"stepDis": 0.1},
          ["$rideHeight", "range", "m", "Suspension", "0.25", "0.10", "0.40", "Height", ""]
        ],
        "nodes": [
          ["id", "posX", "posY", "posZ", "beamStrength"],
          ["n0", 0, 0, "$rideHeight", "FLT_MAX"],
          ["n1", 0, 1, "$=0.5", "MINUS_FLT_MAX"]
        ],
        "beams": [
          ["id1:", "id2:", "beamSpring"],
          {"$customScale": "$=$rideHeight * 100"},
          ["n0", "n1", 1000]
        ]
      }
    }`;
    const bundle = decodeWithMetaWithDiagnostics(doc, 'skin.jbeam');
    const [processed] = processAllParts(bundle.data, { deferDisable: true });
    const part = processed.skin_part;
    assert.strictEqual(
      part.options?.globalSkin,
      'custom',
      'globalSkin must be preserved in part.options'
    );
    assert.strictEqual(
      part.options?.skinName,
      'race_livery',
      'skinName must be preserved in part.options'
    );
    const vars = extractPartVariables(part);
    assert.strictEqual(vars.$rideHeight.default, 0.25, 'String range default must coerce cleanly');
    resolvePartNodesAndBeams(part, { $rideHeight: 0.3 });
    const n0 = Object.values(part.nodes).find((n) => n.id === 'n0');
    const n1 = Object.values(part.nodes).find((n) => n.id === 'n1');
    const b0 = Object.values(part.beams).find((b) => b['id1:'] === 'n0');
    assert.strictEqual(n0.posZ, 0.3);
    assert.strictEqual(n0.beamStrength, Infinity);
    assert.strictEqual(n1.beamStrength, -Infinity);
    assert.strictEqual(b0.$customScale, 30, '$-prefixed dynamic modifier keys must evaluate');
  }
  console.log('✓ Test 3: TableSchema FLT_MAX, skin options, variable coercion & $ keys passed.');

  // 4. VehicleIndexer & AssemblyResolver: array slotType, denyTypes, partsTree, colors, info.json, hidden parts
  {
    const rootJbeam = `{
      "test_body": {
        "slotType": "main",
        "slots2": [
          ["name", "allowTypes", "denyTypes", "default", "description"],
          ["slot_door", ["door_common", "door_alt"], ["door_banned"], "door_good", "Door"]
        ],
        "nodes": [["id", "posX", "posY", "posZ"], ["b1", 0, 0, 0]]
      }
    }`;
    const goodDoor = `{
      "door_good": {
        "slotType": ["door_common", "door_extra"],
        "nodes": [["id", "posX", "posY", "posZ"], ["d1", 1, 0, 0]]
      },
      "door_bad": {
        "slotType": ["door_common", "door_banned"],
        "nodes": [["id", "posX", "posY", "posZ"], ["d2", 2, 0, 0]]
      }
    }`;
    const infoJson = `{"default_pc": "race.pc"}`;
    const pcText = JSON.stringify({
      partsTree: {
        chosenPartName: 'test_body',
        children: {
          slot_door: { chosenPartName: 'door_good' }
        }
      },
      colors: [[1, 0, 0, 1, 0.8, 0.2, 1, 0.05]]
    });

    const files = [
      { path: '/veh/body.jbeam', content: rootJbeam },
      { path: '/veh/doors.jbeam', content: goodDoor },
      { path: '/veh/info.json', content: infoJson },
      { path: '/veh/race.pc', content: pcText }
    ];
    const index = buildWorkspaceIndex(files);
    assert.strictEqual(index.defaultPc, 'race.pc');
    assert.strictEqual(index.configurations[0].parts.slot_door, 'door_good');
    assert.strictEqual(index.configurations[0].paints[0].metallic, 0.8);

    const tree = resolveAssemblyTree(
      'test_body',
      index.partsMap,
      index.slotTypeMap,
      index.configurations[0].parts
    );
    const doorSlot = tree.slots.find((s) => s.slotName === 'slot_door');
    assert.ok(doorSlot.availableParts.includes('door_good'));
    assert.ok(
      !doorSlot.availableParts.includes('door_bad'),
      'denyTypes must filter against candidate slotTypes array'
    );

    const vis = { door_good: false };
    assert.strictEqual(
      getActiveAssembledParts(tree, vis).some((p) => p.partName === 'door_good'),
      false
    );
    const allWithVis = getAssembledPartsWithVisibility(tree, vis);
    assert.strictEqual(allWithVis.find((p) => p.partName === 'door_good')?.hidden, true);
    const fileMap = new Map(files.map((f) => [f.path, f.content]));
    const composite = await buildCompositeVehicleData(allWithVis, (fp) => fileMap.get(fp));
    assert.strictEqual(
      composite.door_good.__hidden,
      true,
      'Hidden part stays assembled for cross-part physics with __hidden: true'
    );
  }
  console.log(
    '✓ Test 4: Assembly array slotType, denyTypes, partsTree, info.json & hidden parts passed.'
  );

  // 5. DAE Parser: Y_UP conversion, single-quoted attrs, multi-primitive groups, uv1 & vertex color
  {
    const daeXml = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns='http://www.collada.org/2005/11/COLLADASchema' version='1.4.1'>
  <asset><unit meter='1' name='meter'/><up_axis>Y_UP</up_axis></asset>
  <library_materials>
    <material id='matA-material' name='car_paint'><instance_effect url='#fxA'/></material>
    <material id='matB-material' name='car_glass'><instance_effect url='#fxB'/></material>
  </library_materials>
  <library_geometries>
    <geometry id='mesh-geom' name='test_mesh'>
      <mesh>
        <source id='pos'>
          <float_array id='pos-arr' count='9'>1 2 3 4 5 6 7 8 9</float_array>
          <technique_common><accessor source='#pos-arr' count='3' stride='3'><param name='X' type='float'/><param name='Y' type='float'/><param name='Z' type='float'/></accessor></technique_common>
        </source>
        <source id='uv0'>
          <float_array id='uv0-arr' count='6'>0 0 1 0 0 1</float_array>
          <technique_common><accessor source='#uv0-arr' count='3' stride='2'><param name='S' type='float'/><param name='T' type='float'/></accessor></technique_common>
        </source>
        <source id='uv1'>
          <float_array id='uv1-arr' count='6'>0.1 0.2 0.3 0.4 0.5 0.6</float_array>
          <technique_common><accessor source='#uv1-arr' count='3' stride='2'><param name='S' type='float'/><param name='T' type='float'/></accessor></technique_common>
        </source>
        <source id='col'>
          <float_array id='col-arr' count='9'>1 0 0 0 1 0 0 0 1</float_array>
          <technique_common><accessor source='#col-arr' count='3' stride='3'><param name='R' type='float'/><param name='G' type='float'/><param name='B' type='float'/></accessor></technique_common>
        </source>
        <vertices id='verts'><input semantic='POSITION' source='#pos'/></vertices>
        <triangles material='symA' count='1'>
          <input semantic='VERTEX' source='#verts' offset='0'/>
          <input semantic='TEXCOORD' source='#uv0' offset='0' set='0'/>
          <input semantic='TEXCOORD' source='#uv1' offset='0' set='1'/>
          <input semantic='COLOR' source='#col' offset='0'/>
          <p>0 1 2</p>
        </triangles>
        <triangles material='symB' count='1'>
          <input semantic='VERTEX' source='#verts' offset='0'/>
          <p>0 1 2</p>
        </triangles>
      </mesh>
    </geometry>
  </library_geometries>
  <library_visual_scenes>
    <visual_scene id='Scene'>
      <node id='test_mesh' name='test_mesh'>
        <instance_geometry url='#mesh-geom'>
          <bind_material><technique_common>
            <instance_material symbol='symA' target='#matA-material'/>
            <instance_material symbol='symB' target='#matB-material'/>
          </technique_common></bind_material>
        </instance_geometry>
      </node>
    </visual_scene>
  </library_visual_scenes>
</COLLADA>`;
    const parsed = readDae(daeXml);
    assert.ok(parsed.names.includes('test_mesh'));
    const all = buildAllDaeMeshes(daeXml);
    const m = all.meshes.find((x) => x.name === 'test_mesh');
    assert.ok(m, 'buildAllDaeMeshes must produce test_mesh');
    assert.strictEqual(
      m.groups.length,
      2,
      'Multi-primitive geometry must keep both material groups'
    );
    assert.strictEqual(m.groups[0].material, 'car_paint');
    assert.strictEqual(m.groups[1].material, 'car_glass');
    assert.ok(m.uv && m.uv2 && m.col, 'Both UV sets and vertex colors must be preserved');
    // Y_UP to Z_UP: (1, 2, 3) -> (1, -3, 2)
    assert.ok(
      Math.abs(m.pos[0] - 1) < 1e-5 &&
        Math.abs(m.pos[1] + 3) < 1e-5 &&
        Math.abs(m.pos[2] - 2) < 1e-5,
      'Y_UP -> Z_UP rotation check'
    );
  }
  console.log(
    '✓ Test 5: DAE Y_UP conversion, single-quote XML, multi-primitive, uv1 & color passed.'
  );

  // 6. Contracts & Utils: SuspensionParser <-> MechanicalExtractor fields, elementUtils, CoG coordinates
  {
    const part = {
      rails: { steeringrack: { 'links:': ['fh6r', 'fh6l'], capped: true } },
      torsionbars: [
        ['id1:', 'id2:', 'id3:', 'id4:'],
        ['a1', 'a2', 'a3', 'a4']
      ]
    };
    const { rails } = extractRailsAndSlideNodes({ susp_part: part });
    assert.deepStrictEqual(rails.steeringrack.nodes, ['fh6r', 'fh6l']);
    assert.strictEqual(rails.steeringrack.partName, 'susp_part');
    const tbs = extractTorsionBars({ susp_part: part });
    assert.deepStrictEqual(tbs[0].nodes, ['a1', 'a2', 'a3', 'a4']);
    assert.strictEqual(tbs[0].partName, 'susp_part');

    const cog = calculateMassProperties({ n1: { posX: 0, posY: 2.0, posZ: 0.5, nodeWeight: 100 } });
    // beamngToThree: (bx=0, by=2, bz=0.5) -> Three (0, 0.5, 2.0) -> z === beamngY === +2.0
    assert.strictEqual(cog.cogThree.z, 2.0);
    assert.strictEqual(cog.cogBeamng[1], 2.0);

    assert.deepStrictEqual(toJsArray({ 1: 'b', 0: 'a' }), ['a', 'b']);
    assert.strictEqual(getRowsList([1, 2]).length, 2);
    assert.deepStrictEqual(stripMetaDeep({ a: 1, __meta: { range: [0] } }), { a: 1 });
  }
  console.log('✓ Test 6: Suspension contracts, CoG parity & shared elementUtils passed.');

  console.log('All Overhaul Parity & Regression tests passed!');
}
