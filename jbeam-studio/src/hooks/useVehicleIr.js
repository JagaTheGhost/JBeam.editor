/**
 * JBeam Studio - useVehicleIr Hook (Phases 4 & 5)
 * Compiles the active vehicle config off the main thread via compileVehicleAsync()
 * and exposes the single authoritative VehicleIR + loading state to all workspaces.
 */
import { useEffect, useState } from 'react';
import { compileVehicleAsync } from '../domain/compiler/index.js';

export function useVehicleIr({
  files = null,
  config = null,
  model = '',
  daePaths = [],
  cacheKey = null,
  enabled = true
} = {}) {
  const [state, setState] = useState({
    ir: null,
    requiredMeshes: [],
    daeResolution: null,
    isCompiling: false,
    error: null
  });

  useEffect(() => {
    if (!enabled || !Array.isArray(files) || files.length === 0) {
      setState((prev) =>
        prev.ir === null && !prev.isCompiling
          ? prev
          : {
              ir: null,
              requiredMeshes: [],
              daeResolution: null,
              isCompiling: false,
              error: null
            }
      );
      return;
    }

    let cancelled = false;
    setState((prev) => ({ ...prev, isCompiling: true, error: null }));

    compileVehicleAsync({ files, config, model, daePaths, cacheKey })
      .then((res) => {
        if (cancelled) return;
        setState({
          ir: res.ir,
          requiredMeshes: res.requiredMeshes || [],
          daeResolution: res.daeResolution || null,
          isCompiling: false,
          error: null
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          isCompiling: false,
          error: err?.message || String(err)
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, files, config, model, daePaths, cacheKey]);

  return state;
}
