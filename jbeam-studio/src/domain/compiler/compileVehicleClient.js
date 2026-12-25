/**
 * JBeam Studio - Phase 5 Async VehicleIR Compiler Client
 * Uses a dedicated Web Worker in browser/Electron renderers and automatically falls back
 * to synchronous compileVehicle() in Node/Vitest or environments without Worker support.
 * Includes bounded LRU caching keyed by caller-provided cacheKey.
 */
import { compileVehicle } from './compileVehicle.js';
import { collectRequiredMeshNames, resolveDaeSourcesForIr } from './daeResolver.js';

const MAX_IR_CACHE = 16;
const irCache = new Map();

let workerInstance = null;
let workerUnavailable = false;
let reqCounter = 0;
const pending = new Map();

function ensureWorker() {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    workerInstance = new Worker(new URL('./compileVehicle.worker.js', import.meta.url), {
      type: 'module'
    });
    workerInstance.onmessage = (event) => {
      const { id, ok, ir, requiredMeshes, daeResolution, error } = event.data || {};
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) {
        entry.resolve({ ir, requiredMeshes, daeResolution });
      } else {
        entry.reject(new Error(error || 'Vehicle compilation failed in worker'));
      }
    };
    workerInstance.onerror = (err) => {
      const msg = err?.message || 'Compiler worker crashed';
      for (const [, entry] of pending) {
        entry.reject(new Error(msg));
      }
      pending.clear();
      workerInstance = null;
    };
    return workerInstance;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

function storeCache(cacheKey, value) {
  if (!cacheKey) return;
  if (irCache.size >= MAX_IR_CACHE) {
    const oldest = irCache.keys().next().value;
    irCache.delete(oldest);
  }
  irCache.set(cacheKey, value);
}

/**
 * Compiles a vehicle asynchronously off the main thread when a Web Worker is available.
 *
 * @param {Object} options - Options passed to compileVehicle() (+ optional `daeEntries`, `cacheKey`)
 * @returns {Promise<{ ir: Object, requiredMeshes: string[], daeResolution: Object|null, fromCache: boolean }>}
 */
export async function compileVehicleAsync(options = {}) {
  const { cacheKey = null, ...payload } = options || {};

  if (cacheKey && irCache.has(cacheKey)) {
    return { ...irCache.get(cacheKey), fromCache: true };
  }

  const worker = ensureWorker();
  if (!worker) {
    const ir = compileVehicle(payload);
    const requiredMeshes = collectRequiredMeshNames(ir);
    const daeResolution =
      Array.isArray(payload?.daeEntries) && payload.daeEntries.length > 0
        ? resolveDaeSourcesForIr(ir, payload.daeEntries)
        : null;
    const result = { ir, requiredMeshes, daeResolution };
    storeCache(cacheKey, result);
    return { ...result, fromCache: false };
  }

  const id = ++reqCounter;
  const result = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type: 'compile', payload });
  });
  storeCache(cacheKey, result);
  return { ...result, fromCache: false };
}

export function clearCompilerCache() {
  irCache.clear();
}

export function disposeCompilerWorker() {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  for (const [, entry] of pending) {
    entry.reject(new Error('Compiler worker disposed'));
  }
  pending.clear();
}
