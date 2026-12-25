/**
 * JBeam Studio - Canonical Compiler Public API (Phases 1–5)
 */
export { compileVehicle } from './compileVehicle.js';
export { buildCompiledVehicleComposite } from './compileVehicleComposite.js';
export {
  normalizeMeshKey,
  collectRequiredMeshNames,
  indexDaeMeshNames,
  resolveDaeSourcesForIr
} from './daeResolver.js';
export { diffIrWithLiveSnapshot, applyLiveOverridesToIr } from './liveBridgeAdapter.js';
export {
  irToStatsSummary,
  irToActiveFlexbodies,
  irToPowertrainSummary,
  irToInteractionGroups,
  irToDiagnostics,
  irToCompositeParts
} from './irAdapters.js';
export { OnDemandMeshIndex } from './meshIndex.js';
export {
  compileVehicleAsync,
  clearCompilerCache,
  disposeCompilerWorker
} from './compileVehicleClient.js';
