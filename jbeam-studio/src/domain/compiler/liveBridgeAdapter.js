/**
 * JBeam Studio - Phase 3 Live BeamNG VehicleIR Adapter & Parity Diff Engine
 * Connects offline JS compileVehicle() IR with snapshots produced by
 * beamng-extension/lua/ge/extensions/jbeamStudioBridge.lua (over BN01 or JSON snapshot).
 */

/**
 * Compares a JS-compiled VehicleIR against a live BeamNG snapshot from jbeamStudioBridge.
 *
 * @param {Object} ir - Offline VehicleIR from compileVehicle()
 * @param {Object} snapshot - Output of jbeamStudioBridge.dumpSnapshot()
 * @returns {{
 *   inSync: boolean,
 *   countDeltas: Record<string, { js: number, beamng: number, delta: number }>,
 *   partsOnlyInJs: string[],
 *   partsOnlyInBeamng: string[],
 *   propTransforms: Array<{ pid: number|null, mesh: string, partOrigin: string|null, partPath: string|null, editorTransform: Object }>,
 *   diagnostics: Array<{ severity: string, stage: string, message: string }>
 * }}
 */
export function diffIrWithLiveSnapshot(ir, snapshot) {
  const diagnostics = [];
  const compiled = snapshot?.compiled;
  if (!ir || !compiled || compiled.ok === false) {
    return {
      inSync: false,
      countDeltas: {},
      partsOnlyInJs: [],
      partsOnlyInBeamng: [],
      propTransforms: [],
      diagnostics: [
        {
          severity: 'warning',
          stage: 'live-diff',
          message: compiled?.error || 'Live BeamNG snapshot is missing or invalid.'
        }
      ]
    };
  }

  // Unique part names from IR
  const jsPartsSet = new Set(
    Object.values(ir.activePartsByPath || {})
      .map((p) => p?.partName)
      .filter(Boolean)
  );
  const bngPartsSet = new Set(Array.isArray(compiled.activeParts) ? compiled.activeParts : []);

  const partsOnlyInJs = [...jsPartsSet].filter((p) => !bngPartsSet.has(p)).sort();
  const partsOnlyInBeamng = [...bngPartsSet].filter((p) => !jsPartsSet.has(p)).sort();

  const bngCounts = compiled.counts || {};
  const bngPtCount = Array.isArray(snapshot?.powertrain?.devices)
    ? snapshot.powertrain.devices.length
    : null;

  const pairs = [
    ['nodes', (ir.nodes || []).length, Number(bngCounts.nodes) || 0],
    ['beams', (ir.beams || []).length, Number(bngCounts.beams) || 0],
    ['triangles', (ir.triangles || []).length, Number(bngCounts.triangles) || 0],
    ['props', (ir.props || []).length, Number(bngCounts.props) || 0],
    ['triggers', (ir.triggers || []).length, Number(bngCounts.triggers) || 0],
    ['mirrors', (ir.mirrors || []).length, Number(bngCounts.mirrors) || 0]
  ];
  if (bngPtCount !== null) {
    pairs.push(['powertrain', (ir.powertrain?.devices || []).length, bngPtCount]);
  }

  const countDeltas = {};
  let hasDelta = partsOnlyInJs.length > 0 || partsOnlyInBeamng.length > 0;
  for (const [key, jsVal, bngVal] of pairs) {
    const delta = jsVal - bngVal;
    countDeltas[key] = { js: jsVal, beamng: bngVal, delta };
    if (delta !== 0) {
      hasDelta = true;
      diagnostics.push({
        severity: 'warning',
        stage: 'live-diff',
        message: `${key} count mismatch: JS=${jsVal}, BeamNG=${bngVal} (delta ${delta > 0 ? '+' : ''}${delta})`
      });
    }
  }

  if (partsOnlyInJs.length > 0) {
    diagnostics.push({
      severity: 'warning',
      stage: 'live-diff',
      message: `Parts only in JS compiler (${partsOnlyInJs.length}): ${partsOnlyInJs.slice(0, 8).join(', ')}`
    });
  }
  if (partsOnlyInBeamng.length > 0) {
    diagnostics.push({
      severity: 'warning',
      stage: 'live-diff',
      message: `Parts only in BeamNG (${partsOnlyInBeamng.length}): ${partsOnlyInBeamng.slice(0, 8).join(', ')}`
    });
  }

  const propTransforms = (compiled.props || [])
    .filter((p) => p && p.editorTransform)
    .map((p) => ({
      pid: p.pid ?? null,
      mesh: p.mesh || '',
      partOrigin: p.partOrigin || null,
      partPath: p.partPath || null,
      editorTransform: p.editorTransform
    }));

  return {
    inSync: !hasDelta,
    countDeltas,
    partsOnlyInJs,
    partsOnlyInBeamng,
    propTransforms,
    diagnostics
  };
}

/**
 * Returns a new VehicleIR enriched with live BeamNG editorTransforms, authoritative
 * interactionCatalog actions, and diff diagnostics (marked `meta.source = 'beamng-live'`).
 */
export function applyLiveOverridesToIr(ir, snapshot) {
  if (!ir || !snapshot?.compiled || snapshot.compiled.ok === false) return ir;
  const diff = diffIrWithLiveSnapshot(ir, snapshot);

  // Build lookup of live editorTransforms by (mesh|partPath) and fallback (mesh|partOrigin)
  const byPathKey = new Map();
  const byOriginKey = new Map();
  for (const pt of diff.propTransforms) {
    if (pt.partPath) byPathKey.set(`${pt.mesh}|${pt.partPath}`, pt.editorTransform);
    if (pt.partOrigin && !byOriginKey.has(`${pt.mesh}|${pt.partOrigin}`)) {
      byOriginKey.set(`${pt.mesh}|${pt.partOrigin}`, pt.editorTransform);
    }
  }

  const enrichedProps = (ir.props || []).map((pr) => {
    const et =
      (pr.partPath && byPathKey.get(`${pr.mesh}|${pr.partPath}`)) ||
      (pr.partOrigin && byOriginKey.get(`${pr.mesh}|${pr.partOrigin}`)) ||
      null;
    return et ? { ...pr, editorTransform: et } : pr;
  });

  // Prefer live BeamNG interactionCatalog when available
  const liveInt = snapshot.interactions;
  const interactionCatalog =
    liveInt?.ok && liveInt.inputActions
      ? {
          ...(ir.interactionCatalog || {}),
          interactionGroups: liveInt.interactionGroups || {},
          actionCategories: liveInt.actionCategories || {},
          actions: liveInt.inputActions
        }
      : ir.interactionCatalog;

  return {
    ...ir,
    meta: {
      ...ir.meta,
      source: 'beamng-live',
      liveVehicleId: snapshot.compiled.vehicleId ?? null,
      liveInSync: diff.inSync
    },
    props: enrichedProps,
    interactionCatalog,
    diagnostics: [...(ir.diagnostics || []), ...diff.diagnostics]
  };
}
