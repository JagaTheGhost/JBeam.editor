/**
 * JBeam Studio - On-Demand meshName -> VFile Index (EditorNG MeshManager Pattern)
 * Eliminates "load entire .dae & hide with regexes":
 *   - Indexes every .dae in priority order (vehicle subfolders first, then common/).
 *   - Requests ONLY exact mesh names from VehicleIR flexbodies & props.
 *   - Distinguishes `local = false` (flexbodies in vehicle space) vs
 *     `local = true` (props with global placement relative to their mesh pivot).
 */
import { normalizeMeshKey, indexDaeMeshNames } from './daeResolver.js';

export class OnDemandMeshIndex {
  constructor() {
    /** normalized mesh name -> file descriptor */
    this.meshToFile = new Map();
    /** file key -> Set<normalized mesh name> */
    this.fileMeshes = new Map();
  }

  /**
   * Registers an ordered list of .dae entries (vehicle files first, common/ last).
   */
  indexFiles(entries = []) {
    this.meshToFile.clear();
    this.fileMeshes.clear();

    const ordered = [...entries].sort((a, b) => {
      const aCommon = /\/common\/|\\common\\/i.test(String(a?.path || '')) ? 1 : 0;
      const bCommon = /\/common\/|\\common\\/i.test(String(b?.path || '')) ? 1 : 0;
      return aCommon - bCommon;
    });

    for (const entry of ordered) {
      if (!entry?.path) continue;
      let names;
      if (entry.meshNames instanceof Set) {
        names = entry.meshNames;
      } else if (Array.isArray(entry.meshNames)) {
        names = new Set(entry.meshNames.map(normalizeMeshKey).filter(Boolean));
      } else if (typeof entry.content === 'string') {
        names = indexDaeMeshNames(entry.content);
      } else {
        names = new Set();
      }
      this.fileMeshes.set(entry.path, names);
      for (const n of names) {
        if (!this.meshToFile.has(n)) {
          this.meshToFile.set(n, entry);
        }
      }
    }
  }

  fileOf(meshName) {
    return this.meshToFile.get(normalizeMeshKey(meshName)) || null;
  }

  /**
   * Builds exact load requests grouped by (file, local).
   * Flexbodies load with `local = false`; props with baseTranslationGlobal* load with `local = true`.
   */
  planLoadRequests(ir) {
    const requests = [];
    const seen = new Set();
    const missing = [];

    if (!ir) return { requests, missing };

    const add = (rawName, local) => {
      if (typeof rawName !== 'string') return;
      const trimmed = rawName.trim();
      if (!trimmed || trimmed === 'SPOTLIGHT' || trimmed === 'POINTLIGHT') return;
      const norm = normalizeMeshKey(trimmed);
      const reqKey = `${norm}|${local ? 'local' : 'world'}`;
      if (seen.has(reqKey)) return;
      seen.add(reqKey);

      const file = this.meshToFile.get(norm);
      if (!file) {
        missing.push(trimmed);
        return;
      }
      requests.push({ meshName: trimmed, norm, local, filePath: file.path });
    };

    for (const fb of ir.flexbodies || []) {
      add(fb?.mesh, false);
    }
    for (const pr of ir.props || []) {
      const hasGlobalPos = Boolean(
        pr?.baseTranslationGlobal ||
        pr?.baseTranslationGlobalElastic ||
        pr?.baseTranslationGlobalRigid
      );
      add(pr?.mesh, hasGlobalPos);
    }

    return { requests, missing };
  }
}
