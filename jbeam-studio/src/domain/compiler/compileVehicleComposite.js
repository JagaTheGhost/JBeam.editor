/**
 * JBeam Studio - Unified Composite + Canonical VehicleIR Builder
 * Combines lossless AST-backed composite parts (for code editing) with
 * the canonical compileVehicle() VehicleIR (__ir) for exact BeamNG loader parity.
 */
import { buildCompositeVehicleData } from '../../features/assembly/assemblyResolver.js';
import { compileVehicle } from './compileVehicle.js';

export async function buildCompiledVehicleComposite({
  activeParts = [],
  readFileFn,
  rootPartName = '',
  slotSelections = {},
  configVars = {},
  workspaceIndex = null
}) {
  const composite = await buildCompositeVehicleData(activeParts, readFileFn, configVars);
  if (!composite || typeof composite !== 'object' || !readFileFn) {
    return composite;
  }

  try {
    const filePaths = new Set();
    for (const item of activeParts || []) {
      if (item?.filePath) filePaths.add(item.filePath);
    }
    const files = [];
    for (const fp of filePaths) {
      const content = await readFileFn(fp);
      if (typeof content === 'string') {
        files.push({ path: fp, content });
      }
    }
    if (files.length > 0 && rootPartName) {
      const ir = compileVehicle({
        files,
        config: {
          mainPartName: rootPartName,
          parts: slotSelections || {},
          vars: configVars || {}
        },
        workspaceIndex
      });
      Object.defineProperty(composite, '__ir', {
        value: ir,
        enumerable: false,
        writable: true,
        configurable: true
      });
    }
  } catch (err) {
    console.warn('[buildCompiledVehicleComposite] VehicleIR compile warning:', err);
  }

  return composite;
}
