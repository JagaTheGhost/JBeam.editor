/**
 * JBeam Studio - Phase 2 Unified VFS .dae Auto-Resolver
 * Given a compiled VehicleIR (flexbodies + props) and a set of available .dae files
 * (including nested vehicle subfolders like limo/starlander_limo.dae and vehicles/common/),
 * deterministically resolves the exact minimal list of .dae files required to render
 * every active (non-disabled) mesh.
 */

const LIGHT_PROP_MESHES = new Set(['SPOTLIGHT', 'POINTLIGHT']);

export function normalizeMeshKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\.\d+$/, '')
    .replace(/_lod\d+$/i, '');
}

/**
 * Extracts all unique, active mesh names required by a compiled VehicleIR.
 * Excludes disabled flexbodies (`disable === true`) and virtual light props (`SPOTLIGHT`/`POINTLIGHT`).
 *
 * @param {Object} ir - Compiled VehicleIR from compileVehicle()
 * @returns {string[]} Unique normalized mesh names required for rendering
 */
export function collectRequiredMeshNames(ir) {
  const seen = new Set();
  const out = [];
  if (!ir || typeof ir !== 'object') return out;

  const pushName = (raw) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const norm = normalizeMeshKey(trimmed);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    out.push(norm);
  };

  for (const fb of ir.flexbodies || []) {
    if (!fb || fb.disable === true) continue;
    pushName(fb.mesh);
  }

  for (const pr of ir.props || []) {
    if (!pr || pr.disable === true || typeof pr.mesh !== 'string') continue;
    if (LIGHT_PROP_MESHES.has(pr.mesh.trim().toUpperCase())) continue;
    pushName(pr.mesh);
  }

  return out;
}

/**
 * Fast regex scanner for COLLADA (.dae) mesh/node names without building a full DOM tree.
 * Matches <geometry ... name="...">, <node ... id="...">, and <node ... name="...">.
 *
 * @param {string} daeText - Raw COLLADA XML text
 * @returns {Set<string>} Normalized mesh/node names defined in this .dae
 */
export function indexDaeMeshNames(daeText) {
  const names = new Set();
  if (!daeText || typeof daeText !== 'string') return names;

  const geomRe = /<geometry\b[^>]*\bname\s*=\s*["']([^"']+)["']/gi;
  const nodeNameRe = /<node\b[^>]*\bname\s*=\s*["']([^"']+)["']/gi;
  const nodeIdRe = /<node\b[^>]*\bid\s*=\s*["']([^"']+)["']/gi;

  for (const re of [geomRe, nodeNameRe, nodeIdRe]) {
    let m;
    while ((m = re.exec(daeText)) !== null) {
      const norm = normalizeMeshKey(m[1]);
      if (norm) names.add(norm);
    }
  }
  return names;
}

/**
 * Resolves the minimal ordered set of .dae file paths required to render all active meshes
 * in a compiled VehicleIR.
 *
 * @param {Object} ir - Compiled VehicleIR
 * @param {Array<{path: string, content?: string, meshNames?: Set<string>|string[]}>} daeEntries
 * @returns {{
 *   requiredMeshes: string[],
 *   resolvedDaePaths: string[],
 *   missingMeshes: string[],
 *   meshToDae: Record<string, string>
 * }}
 */
export function resolveDaeSourcesForIr(ir, daeEntries = []) {
  const requiredMeshes = collectRequiredMeshNames(ir);
  const requiredSet = new Set(requiredMeshes);
  const meshToDae = {};
  const usedDaeSet = new Set();
  const resolvedDaePaths = [];

  // Build normalized lookup index per .dae entry
  const indexedEntries = daeEntries
    .filter((e) => e && typeof e.path === 'string')
    .map((e) => {
      let meshSet;
      if (e.meshNames instanceof Set) {
        meshSet = e.meshNames;
      } else if (Array.isArray(e.meshNames)) {
        meshSet = new Set(e.meshNames.map(normalizeMeshKey).filter(Boolean));
      } else if (typeof e.content === 'string') {
        meshSet = indexDaeMeshNames(e.content);
      } else {
        meshSet = new Set();
      }
      return { path: e.path, meshSet };
    });

  // Match each required mesh to the first .dae containing it (preferring vehicle-local over common/)
  const ordered = [...indexedEntries].sort((a, b) => {
    const aCommon = /\/common\/|\\common\\/i.test(a.path) ? 1 : 0;
    const bCommon = /\/common\/|\\common\\/i.test(b.path) ? 1 : 0;
    return aCommon - bCommon;
  });

  for (const mesh of requiredMeshes) {
    for (const entry of ordered) {
      if (entry.meshSet.has(mesh)) {
        meshToDae[mesh] = entry.path;
        if (!usedDaeSet.has(entry.path)) {
          usedDaeSet.add(entry.path);
          resolvedDaePaths.push(entry.path);
        }
        break;
      }
    }
  }

  const missingMeshes = [];
  for (const mesh of requiredSet) {
    if (!meshToDae[mesh]) missingMeshes.push(mesh);
  }

  return {
    requiredMeshes,
    resolvedDaePaths,
    missingMeshes,
    meshToDae
  };
}
