/**
 * JBeam Studio - Phase 5 Off-Main-Thread VehicleIR Compiler Web Worker
 * Runs compileVehicle() (and optional DAE mesh resolution) off the UI thread
 * so Assembly, Mechanical, Systems, and the 3D Viewport stay smooth at 60 FPS.
 */
import { compileVehicle } from './compileVehicle.js';
import { collectRequiredMeshNames, resolveDaeSourcesForIr } from './daeResolver.js';

self.onmessage = (event) => {
  const { id, type, payload } = event.data || {};
  if (!id) return;

  try {
    if (type === 'compile') {
      const ir = compileVehicle(payload || {});
      const requiredMeshes = collectRequiredMeshNames(ir);
      const daeResolution =
        Array.isArray(payload?.daeEntries) && payload.daeEntries.length > 0
          ? resolveDaeSourcesForIr(ir, payload.daeEntries)
          : null;
      self.postMessage({
        id,
        ok: true,
        ir,
        requiredMeshes,
        daeResolution
      });
      return;
    }

    self.postMessage({ id, ok: false, error: `Unknown compiler worker message type: ${type}` });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err?.message || String(err)
    });
  }
};
