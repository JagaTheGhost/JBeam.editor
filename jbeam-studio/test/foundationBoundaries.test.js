import assert from 'node:assert/strict';

import {
  JBEAM_LANGUAGE_ID,
  BEAM_TYPE_COLORS,
  BEAM_PRESETS,
  NODE_PRESETS,
  SURFACE_PRESETS
} from '../src/domain/jbeam/constants.js';
import { JBEAM_LANGUAGE_ID as MONACO_LANG_ID } from '../src/features/jbeam/monacoJBeam.js';
import {
  BEAM_TYPE_COLORS as VIS_BEAM_COLORS,
  extractNodeCoords as visExtractNodeCoords,
  normalizeBeamType as visNormalizeBeamType,
  computeConnectedTopology as visComputeConnectedTopology
} from '../src/features/viewport/visualizers.js';
import {
  extractNodeCoords,
  resolveBaseNodeType,
  resolveNodeType,
  resolveSurfaceType,
  normalizeBeamType,
  countVehicleElementTypes
} from '../src/domain/jbeam/elementUtils.js';
import {
  calculateNodeMassStats,
  calculateBeamStiffnessStats,
  calculateBeamDeformStats,
  calculateBeamStrengthStats,
  computeConnectedTopology
} from '../src/domain/jbeam/statsAndTopology.js';
import {
  STORAGE_KEYS,
  loadSavedOpenTabs,
  saveOpenTabs,
  loadActiveTabId,
  saveActiveTabId,
  loadSavedWorkspacePath,
  saveWorkspacePath,
  isBetaCautionSuppressed,
  setBetaCautionSuppressed,
  loadViewportBgPreset,
  saveViewportBgPreset
} from '../src/infrastructure/sessionStorage.js';
import {
  isElectronEnvironment,
  readFileContent,
  saveFileDirect
} from '../src/infrastructure/fileSystem.js';
import {
  VIEWPORT_SYNC_CHANNEL,
  createViewportSyncBridge
} from '../src/infrastructure/viewportSync.js';
import { existsSync, readFileSync } from 'node:fs';
import { validateJBeamDocument } from '../src/features/jbeam/jbeamValidator.js';
import {
  buildNodesGroup as visBuildNodes,
  buildBeamsGroup as visBuildBeams,
  buildTrianglesGroup as visBuildTriangles,
  buildCodeHoverGroup as visBuildCodeHover
} from '../src/features/viewport/visualizers.js';
import { buildNodesGroup as directBuildNodes } from '../src/features/viewport/visualizers/nodeVisualizer.js';
import { buildBeamsGroup as directBuildBeams } from '../src/features/viewport/visualizers/beamVisualizer.js';
import { buildTrianglesGroup as directBuildTriangles } from '../src/features/viewport/visualizers/surfaceVisualizer.js';
import { buildCodeHoverGroup as directBuildCodeHover } from '../src/features/viewport/visualizers/overlayVisualizer.js';

export function runFoundationBoundariesTests() {
  console.log('--- Running Phase 2 Foundation Boundaries Tests ---');

  // 1. Constants & compatibility re-exports
  assert.equal(JBEAM_LANGUAGE_ID, 'jbeam');
  assert.equal(MONACO_LANG_ID, JBEAM_LANGUAGE_ID);
  assert.equal(VIS_BEAM_COLORS['|NORMAL'], BEAM_TYPE_COLORS['|NORMAL']);
  assert.ok(BEAM_PRESETS.standard && BEAM_PRESETS.rigid);
  assert.ok(NODE_PRESETS.chassis && SURFACE_PRESETS.aero);

  // 2. Pure elementUtils & visualizers re-export parity
  assert.deepEqual(extractNodeCoords({ posX: 1, posY: -2, posZ: 0.5 }), [1, -2, 0.5]);
  assert.deepEqual(extractNodeCoords({ pos: [0.1, 0.2, 0.3] }), [0.1, 0.2, 0.3]);
  assert.deepEqual(visExtractNodeCoords({ rx: 3, ry: 4, rz: 5 }), [3, 4, 5]);
  assert.equal(normalizeBeamType(6), '|HYDRO');
  assert.equal(visNormalizeBeamType('support'), '|SUPPORT');
  assert.equal(resolveBaseNodeType({ fixed: true }, 'n1'), 'fixed');
  assert.equal(resolveNodeType({ __isExternal: true }, 'n1'), 'external');
  assert.equal(resolveSurfaceType({ triangleType: 'PRESSURE' }), 'PRESSURE');

  const counts = countVehicleElementTypes(
    { b1: { 'id1:': 'n1', 'id2:': 'n2', beamType: '|HYDRO' } },
    { n1: { posX: 0, posY: 0, posZ: 0 }, n2: { posX: 1, posY: 0, posZ: 0, fixed: true } },
    { t1: { 'id1:': 'n1', 'id2:': 'n2', 'id3:': 'n1' } },
    {}
  );
  assert.equal(counts.beamCounts['|HYDRO'], 1);
  assert.equal(counts.nodeCounts.fixed, 1);
  assert.equal(counts.surfaceCounts.NORMALTYPE, 1);

  // 3. Stats & topology
  const massStats = calculateNodeMassStats({ a: { nodeWeight: 2 }, b: { nodeWeight: 10 } });
  assert.equal(massStats.minWeight, 2);
  assert.equal(massStats.maxWeight, 10);
  assert.equal(massStats.totalWeight, 12);

  const springStats = calculateBeamStiffnessStats({
    b1: { beamSpring: 1000000 },
    b2: { beamSpring: 5000000 }
  });
  assert.equal(springStats.minSpring, 1000000);
  assert.equal(springStats.maxSpring, 5000000);

  const deformStats = calculateBeamDeformStats({
    b1: { beamDeform: 15000 },
    b2: { beamDeform: 45000 }
  });
  assert.equal(deformStats.minDeform, 15000);
  assert.equal(deformStats.maxDeform, 45000);

  const strengthStats = calculateBeamStrengthStats({
    b1: { beamStrength: 25000 },
    b2: { beamStrength: 90000 }
  });
  assert.equal(strengthStats.minStrength, 25000);
  assert.equal(strengthStats.maxStrength, 90000);

  const topo = computeConnectedTopology(
    'n1l',
    { b1: { 'id1:': 'n1l', 'id2:': 'n2l' }, b2: { 'id1:': 'n1r', 'id2:': 'n2r' } },
    true
  );
  assert.equal(topo.enabled, true);
  assert.equal(topo.connectedBeamsCount, 2);
  assert.equal(visComputeConnectedTopology(null, {}).enabled, false);

  // 4. Infrastructure: sessionStorage (with mocked localStorage)
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  try {
    assert.deepEqual(loadSavedOpenTabs(), []);
    saveOpenTabs([{ id: 't1', filePath: 'a.jbeam' }]);
    assert.equal(loadSavedOpenTabs().length, 1);
    saveActiveTabId('t1');
    assert.equal(loadActiveTabId(), 't1');
    saveWorkspacePath('C:/mod');
    assert.equal(loadSavedWorkspacePath(), 'C:/mod');
    setBetaCautionSuppressed('v0.4Beta', true);
    assert.equal(isBetaCautionSuppressed('v0.4Beta'), true);
    saveViewportBgPreset('themeCharcoal');
    assert.equal(loadViewportBgPreset(), 'themeCharcoal');
    saveOpenTabs([]);
    assert.equal(store.has(STORAGE_KEYS.OPEN_TABS), false);
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }

  // 5. Infrastructure: fileSystem Node-safe fallback
  assert.equal(isElectronEnvironment(), false);

  // 6. Infrastructure: viewportSync bridge
  const posted = [];
  const bridge = createViewportSyncBridge({
    getFallbackTarget: () => ({
      closed: false,
      postMessage: (payload) => posted.push(payload)
    })
  });
  bridge.send({ type: 'PING', value: 42 });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].channel, VIEWPORT_SYNC_CHANNEL);
  assert.equal(posted[0].type, 'PING');
  assert.equal(posted[0].value, 42);
  bridge.close();

  // Verify async fallbacks don't throw
  assert.ok(readFileContent('test.jbeam') instanceof Promise);
  assert.ok(saveFileDirect('test.jbeam', '{}') instanceof Promise);

  // 7. Milestone 4.1: Visualizer split parity on sample-project/vehicle_frame.jbeam (with inline CI fallback)
  const sampleUrl = new URL('../sample-project/vehicle_frame.jbeam', import.meta.url);
  const sampleText = existsSync(sampleUrl)
    ? readFileSync(sampleUrl, 'utf8')
    : `{
      "test_frame": {
        "information": { "name": "Test Frame" },
        "slotType": "main",
        "nodes": [
          ["id", "posX", "posY", "posZ"],
          {"nodeWeight": 5.0},
          ["n1l", 0.5, -1.0, 0.4],
          ["n1r", -0.5, -1.0, 0.4],
          ["n2l", 0.5, 1.0, 0.4]
        ],
        "beams": [
          ["id1:", "id2:"],
          {"beamSpring": 1500000, "beamDamp": 120},
          ["n1l", "n1r"],
          ["n1l", "n2l"]
        ],
        "triangles": [
          ["id1:", "id2:", "id3:"],
          ["n1l", "n1r", "n2l"]
        ]
      }
    }`;
  const sampleVal = validateJBeamDocument(sampleText, 'vehicle_frame.jbeam');
  const firstPart = Object.values(sampleVal.parts || {}).find(
    (p) => p && typeof p === 'object' && p.nodes
  );
  assert.ok(firstPart, 'Expected parsed part in sample-project/vehicle_frame.jbeam');

  const n1 = visBuildNodes(firstPart.nodes);
  const n2 = directBuildNodes(firstPart.nodes);
  assert.equal(n1.children.length, n2.children.length);

  const b1 = visBuildBeams(firstPart.beams, firstPart.nodes);
  const b2 = directBuildBeams(firstPart.beams, firstPart.nodes);
  assert.equal(b1.children.length, b2.children.length);

  const t1 = visBuildTriangles(firstPart.triangles || {}, firstPart.nodes, firstPart.quads || {});
  const t2 = directBuildTriangles(
    firstPart.triangles || {},
    firstPart.nodes,
    firstPart.quads || {}
  );
  assert.equal(t1.children.length, t2.children.length);

  const firstNodeId = Object.keys(firstPart.nodes).find((k) => k !== '__meta');
  const h1 = visBuildCodeHover({ type: 'node', id: firstNodeId }, firstPart.nodes);
  const h2 = directBuildCodeHover({ type: 'node', id: firstNodeId }, firstPart.nodes);
  assert.equal(h1.children.length, h2.children.length);

  console.log('✓ Phase 2 Foundation & Milestone 4.1 Visualizer Parity tests passed!');
}
