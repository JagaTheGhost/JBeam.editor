import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const {
  parseSjsonLoose,
  categorizePart,
  extractPartsFromJbeamObj,
  scanDonorCatalogAsync,
  indexSingleVehiclePartsAsync,
  readDonorImageAsync,
  parseJbeamSjsonAsync,
  loadDonorPartPayloadAsync
} = require('../electron/ipc/partsLibraryIndexer.cjs');

/**
 * Minimal uncompressed/deflate ZIP writer for unit-testing VFS zip indexing.
 */
function createTestZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(0, 14); // crc32 (unused by beamngVfs)
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, compBuf);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    centralParts.push(central);
    offset += local.length + compBuf.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

describe('partsLibraryIndexer', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jbeam-parts-lib-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('parses SJSON with comments, trailing commas, and newline-separated entries', () => {
    const sample = `{
      // vehicle engine
      "etk_engine_i6": {
        "information": {
          "authors": "BeamNG",
          "name": "3.0L I6 Engine"
        }
        "slotType": "etk_engine",
        "flexbodies": [
          ["mesh", "[group]:", "nonFlexMaterials"],
          ["etk_engine_i6", ["etk_engine"]],
        ],
        "nodes": [
          ["id", "posX", "posY", "posZ"],
          ["e1r", -0.15, -1.4, 0.35]
          ["e1l", 0.15, -1.4, 0.35]
        ],
      }
    }`;
    const parsed = parseSjsonLoose(sample);
    expect(parsed).toBeTruthy();
    expect(parsed.etk_engine_i6.slotType).toBe('etk_engine');
    expect(parsed.etk_engine_i6.nodes.length).toBe(3);
  });

  it('parses BeamNG SJSON with leading-dot decimals, unary plus, and slotType arrays via official sjsonParser', async () => {
    const sample = `{
      "bastion_body": {
        "slotType": ["bastion_body", "bastion_body_alt"],
        "flexbodies": [
          ["mesh", "[group]:"],
          ["bastion_body", ["bastion_body"]]
        ],
        "nodes": [
          ["id", "posX", "posY", "posZ"],
          ["b1", -.5, .5, +0.25]
        ]
      }
    }`;
    const parsed = await parseJbeamSjsonAsync(sample);
    expect(parsed).toBeTruthy();
    expect(Array.isArray(parsed.bastion_body.slotType)).toBe(true);
    const extracted = extractPartsFromJbeamObj(
      parsed,
      'bastion',
      'vehicles/bastion/bastion_body.jbeam'
    );
    expect(extracted).toHaveLength(1);
    expect(extracted[0].hasFlexbody).toBe(true);
    expect(extracted[0].category).toBe('body');
  });

  it('categorizes parts accurately across vehicle subsystems', () => {
    expect(categorizePart('etk_engine_v8', { slotType: 'etk_engine' })).toBe('engine');
    expect(categorizePart('hatch_suspension_F', { slotType: 'hatch_suspension_F' })).toBe(
      'suspension'
    );
    expect(
      categorizePart('bastion_suspension_F', {
        slotType: 'bastion_suspension_F',
        pressureWheels: [['w']]
      })
    ).toBe('suspension');
    expect(
      categorizePart('bastion_brake_F', { slotType: 'bastion_brake_F', pressureWheels: [['w']] })
    ).toBe('suspension');
    expect(categorizePart('wheel_01a_17x8', { slotType: 'wheel_F_5' })).toBe('wheels');
    expect(categorizePart('barstow_bumper_F', { slotType: 'barstow_bumper_F' })).toBe('body');
    expect(categorizePart('bastion_fenderflare_RL', { slotType: 'bastion_fenderflare_RL' })).toBe(
      'body'
    );
    expect(categorizePart('bastion_doorpanel_FR', { slotType: 'bastion_doorpanel_FR' })).toBe(
      'body'
    );
    expect(categorizePart('covet_transmission_5M', { slotType: 'covet_transmission' })).toBe(
      'drivetrain'
    );
  });

  it('extracts part metadata and stats from parsed JBeam object', () => {
    const parts = extractPartsFromJbeamObj(
      {
        my_engine: {
          information: { name: 'V8 5.0L', authors: 'Test' },
          slotType: 'car_engine',
          flexbodies: [
            ['mesh', '[group]:'],
            ['v8_block', ['engine']]
          ],
          nodes: [
            ['id', 'posX', 'posY', 'posZ'],
            ['e1', 0, -1, 0.5],
            ['e2', 0, -1.2, 0.5]
          ],
          beams: [
            ['id1:', 'id2:'],
            ['e1', 'e2']
          ]
        }
      },
      'barstow',
      'vehicles/barstow/barstow_engine.jbeam'
    );

    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({
      id: 'barstow::my_engine',
      vehicleId: 'barstow',
      partKey: 'my_engine',
      name: 'V8 5.0L',
      category: 'engine',
      hasFlexbody: true,
      flexbodyMeshes: ['v8_block'],
      stats: { nodes: 2, beams: 1, triangles: 0, slots: 0 }
    });
  });

  it('indexes donor vehicle zip, configs, images, and hits disk cache on second call', async () => {
    const vehiclesDir = path.join(tmpDir, 'content', 'vehicles');
    const cacheDir = path.join(tmpDir, 'cache');
    fs.mkdirSync(vehiclesDir, { recursive: true });

    const fakePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const zipBuf = createTestZip([
      {
        name: 'vehicles/covet/info.json',
        content: JSON.stringify({
          Name: 'Ibishu Covet',
          Brand: 'Ibishu',
          Type: 'Car',
          'Body Style': 'Hatchback'
        })
      },
      { name: 'vehicles/covet/default.png', content: fakePng },
      { name: 'vehicles/covet/rally.png', content: fakePng },
      {
        name: 'vehicles/covet/info_rally.json',
        content: JSON.stringify({
          Configuration: 'Rally Gravel',
          'Config Type': 'Factory',
          Drivetrain: 'FWD'
        })
      },
      {
        name: 'vehicles/covet/rally.pc',
        content: JSON.stringify({
          parts: {
            covet_engine: 'covet_engine_15_dohc',
            covet_suspension_F: 'covet_suspension_F_rally'
          }
        })
      },
      {
        name: 'vehicles/covet/covet_engine.jbeam',
        content: `{
          "covet_engine_15_dohc": {
            "information": { "name": "1.5L DOHC I4" },
            "slotType": "covet_engine",
            "flexbodies": [["mesh", "[group]:"], ["covet_engine_dohc", ["covet_engine"]]]
          }
        }`
      }
    ]);

    const zipPath = path.join(vehiclesDir, 'covet.zip');
    fs.writeFileSync(zipPath, zipBuf);

    const first = await scanDonorCatalogAsync(tmpDir, { cacheDir });
    expect(first.fromCache).toBe(false);
    expect(first.vehicles).toHaveLength(1);
    expect(first.vehicles[0].name).toBe('Ibishu Covet');
    expect(first.vehicles[0].bodyStyle).toBe('Hatchback');
    expect(first.vehicles[0].configs).toHaveLength(1);
    expect(first.vehicles[0].configs[0].equippedPartKeys).toContain('covet_engine_15_dohc');
    expect(first.facets.bodyStyles).toContain('Hatchback');

    // Lazy per-vehicle part indexing
    const vehParts = await indexSingleVehiclePartsAsync(zipPath, 'covet', cacheDir);
    expect(vehParts).toHaveLength(1);
    expect(vehParts[0].partKey).toBe('covet_engine_15_dohc');

    const imgDataUrl = await readDonorImageAsync(zipPath, true, first.vehicles[0].previewEntry);
    expect(imgDataUrl).toMatch(/^data:image\/png;base64,/);

    const second = await scanDonorCatalogAsync(tmpDir, { cacheDir });
    expect(second.fromCache).toBe(true);
    expect(second.vehicles).toHaveLength(1);
  });

  it('resolves config-specific child slot flexbodies using .pc partsMap', async () => {
    const zipBuf = createTestZip([
      {
        name: 'vehicles/covet/covet_engine.jbeam',
        content: `{
          "covet_engine_15": {
            "slotType": "covet_engine",
            "flexbodies": [["mesh", "[group]:"], ["covet_engine_block", ["engine"]]],
            "slots": [
              ["type", "default", "description"],
              ["covet_intake", "covet_intake_na", "Intake"]
            ]
          },
          "covet_intake_na": {
            "slotType": "covet_intake",
            "flexbodies": [["mesh", "[group]:"], ["covet_intake_na_mesh", ["engine"]]]
          },
          "covet_intake_turbo": {
            "slotType": "covet_intake",
            "flexbodies": [["mesh", "[group]:"], ["covet_turbo_mesh", ["engine"]]]
          }
        }`
      }
    ]);
    const zipPath = path.join(tmpDir, 'covet_cfg_test.zip');
    fs.writeFileSync(zipPath, zipBuf);

    const payload = await loadDonorPartPayloadAsync({
      sourcePath: zipPath,
      isZip: true,
      jbeamEntry: 'vehicles/covet/covet_engine.jbeam',
      partKey: 'covet_engine_15',
      flexbodyMeshes: ['covet_engine_block'],
      configPartsMap: { covet_intake: 'covet_intake_turbo' }
    });

    expect(payload.resolvedFlexbodyMeshes).toContain('covet_engine_block');
    expect(payload.resolvedFlexbodyMeshes).toContain('covet_turbo_mesh');
    expect(payload.resolvedFlexbodyMeshes).not.toContain('covet_intake_na_mesh');
  });
});
