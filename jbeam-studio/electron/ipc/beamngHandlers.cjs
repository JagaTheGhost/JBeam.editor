const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { app } = require('electron');
const { resolveWorkspacePath, scanDirectoryTree } = require('./fileHandlers.cjs');
const {
  scanDonorCatalogAsync,
  indexSingleVehiclePartsAsync,
  indexAllDonorPartsAsync,
  readDonorImageAsync,
  loadDonorPartPayloadAsync
} = require('./partsLibraryIndexer.cjs');
const {
  decodeUtf8Clean,
  pathExists,
  isDir,
  isFile,
  sanitizeRelSegments,
  getZipIndexAsync,
  readZipEntriesByPredicateAsync,
  readSingleZipEntryBufferAsync,
  detectBeamngInstallAsync,
  resolveCommonSourceAsync,
  collectVfsMountsAsync,
  getDaeMeshIndexAsync,
  walkFilesAsync
} = require('./beamngVfs.cjs');

function registerBeamngHandlers({ ipcMain, dialog, getMainWindow }) {
  ipcMain.handle('workspace-scan-vehicle', async (_event, folderPath) => {
    const resolved = resolveWorkspacePath(folderPath);
    if (!resolved || !(await pathExists(resolved))) return [];

    try {
      const entries = await fsp.readdir(resolved, { withFileTypes: true });
      const hasTopLevelJBeam = entries.some(
        (e) => !e.isDirectory() && e.name.toLowerCase().endsWith('.jbeam')
      );
      const hasVehiclesFolder = entries.some(
        (e) => e.isDirectory() && e.name.toLowerCase() === 'vehicles'
      );
      const hasJbeamsSubfolder = entries.some(
        (e) => e.isDirectory() && /^(jbeam|jbeams|parts|configs)$/i.test(e.name)
      );
      const parentIsVehicles = path.basename(path.dirname(resolved)).toLowerCase() === 'vehicles';

      const searchRoots = [];
      if (hasTopLevelJBeam || hasJbeamsSubfolder || parentIsVehicles) {
        searchRoots.push(resolved);
        const siblingCommon = path.join(path.dirname(resolved), 'common');
        if (await isDir(siblingCommon)) {
          searchRoots.push(siblingCommon);
        }
      } else if (hasVehiclesFolder) {
        const vehiclesDir = path.join(resolved, 'vehicles');
        const vEntries = await fsp.readdir(vehiclesDir, { withFileTypes: true });
        for (const ve of vEntries) {
          if (ve.isDirectory()) {
            searchRoots.push(path.join(vehiclesDir, ve.name));
          }
        }
        if (searchRoots.length === 0) searchRoots.push(vehiclesDir);
      } else {
        searchRoots.push(resolved);
      }

      const allowDeepModScan =
        hasTopLevelJBeam || hasVehiclesFolder || hasJbeamsSubfolder || parentIsVehicles;
      const maxDepth = allowDeepModScan ? 12 : 2;
      const isVehicleMetaFile = (name) => {
        const lower = name.toLowerCase();
        return (
          lower.endsWith('.jbeam') ||
          lower.endsWith('.pc') ||
          lower.endsWith('.interaction.json') ||
          lower === 'info.json'
        );
      };

      const seen = new Set();
      const uniqueFiles = [];
      for (const root of searchRoots) {
        const found = await walkFilesAsync(root, (name) => isVehicleMetaFile(name), 0, maxDepth);
        for (const f of found) {
          if (!seen.has(f)) {
            seen.add(f);
            uniqueFiles.push(f);
          }
        }
      }

      const filePayloads = [];
      await Promise.all(
        uniqueFiles.map(async (f) => {
          try {
            const buf = await fsp.readFile(f);
            filePayloads.push({ path: f, content: decodeUtf8Clean(buf) });
          } catch {
            /* ignore unreadable */
          }
        })
      );

      return filePayloads;
    } catch (err) {
      console.error('Error scanning vehicle files:', err);
      return [];
    }
  });

  ipcMain.handle('beamng-detect-install', async () => {
    try {
      const detected = await detectBeamngInstallAsync();
      return detected.gamePath
        ? { found: true, gamePath: detected.gamePath, userDir: detected.userDir || null }
        : { found: false, gamePath: null, userDir: detected.userDir || null };
    } catch (err) {
      return { found: false, gamePath: null, error: err.message };
    }
  });

  ipcMain.handle('beamng-pick-folder', async () => {
    if (!getMainWindow()) return { canceled: true };
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Select BeamNG.drive Install Folder (or vehicles/common)',
      properties: ['openDirectory']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }
    return { canceled: false, folderPath: result.filePaths[0] };
  });

  ipcMain.handle('beamng-scan-common', async (_event, gameOrCommonPath) => {
    try {
      const resolved = await resolveCommonSourceAsync(gameOrCommonPath);
      if (!resolved) {
        return {
          success: false,
          error: 'Could not locate vehicles/common or common.zip in the selected folder.',
          files: []
        };
      }

      if (resolved.kind === 'zip') {
        const files = await readZipEntriesByPredicateAsync(
          resolved.sourcePath,
          (_name, low) => low.endsWith('.jbeam') || low.endsWith('.interaction.json')
        );
        return { success: true, sourcePath: resolved.sourcePath, kind: 'zip', files };
      }

      const filePaths = await walkFilesAsync(
        resolved.sourcePath,
        (name) => {
          const low = name.toLowerCase();
          return low.endsWith('.jbeam') || low.endsWith('.interaction.json');
        },
        0,
        10
      );
      const files = [];
      await Promise.all(
        filePaths.map(async (full) => {
          try {
            files.push({ path: full, content: decodeUtf8Clean(await fsp.readFile(full)) });
          } catch {
            /* ignore unreadable */
          }
        })
      );
      return { success: true, sourcePath: resolved.sourcePath, kind: 'folder', files };
    } catch (err) {
      console.error('Error scanning BeamNG common parts:', err);
      return { success: false, error: err.message, files: [] };
    }
  });

  ipcMain.handle('beamng-read-common-files', async (_event, gameOrCommonPath, targetPaths = []) => {
    try {
      const resolved = await resolveCommonSourceAsync(gameOrCommonPath);
      if (!resolved || !Array.isArray(targetPaths) || targetPaths.length === 0) {
        return { success: true, files: [] };
      }

      if (resolved.kind === 'zip') {
        const wanted = new Set(
          targetPaths.map((p) =>
            String(p || '')
              .replace(/^beamng-common:\/\//, '')
              .toLowerCase()
          )
        );
        const files = await readZipEntriesByPredicateAsync(resolved.sourcePath, (_entryName, low) =>
          wanted.has(low)
        );
        return { success: true, files };
      }

      const files = [];
      await Promise.all(
        targetPaths.map(async (fp) => {
          if (fp && !fp.startsWith('beamng-common://') && (await isFile(fp))) {
            try {
              files.push({ path: fp, content: decodeUtf8Clean(await fsp.readFile(fp)) });
            } catch {
              /* ignore */
            }
          }
        })
      );
      return { success: true, files };
    } catch (err) {
      console.warn('Error reading BeamNG common files:', err);
      return { success: false, files: [] };
    }
  });

  ipcMain.handle(
    'beamng-read-common-daes-exact',
    async (_event, gameOrCommonPath, targetDirs = [], neededMeshNames = []) => {
      try {
        const resolved = await resolveCommonSourceAsync(gameOrCommonPath);
        if (!resolved) return { success: true, files: [] };

        const wantedEntries = new Set();
        const meshList = Array.isArray(neededMeshNames) ? neededMeshNames.filter(Boolean) : [];
        if (meshList.length > 0) {
          const idx = await getDaeMeshIndexAsync(resolved);
          for (const rawName of meshList) {
            const low = String(rawName)
              .trim()
              .toLowerCase()
              .replace(/^['"]|['"]$/g, '')
              .replace(/\.\d+$/, '');
            const hits = idx.get(low);
            if (hits) {
              for (const f of hits) wantedEntries.add(f);
            }
          }
        }

        const normDirs = new Set(
          (Array.isArray(targetDirs) ? targetDirs : [])
            .map((d) =>
              String(d || '')
                .replace(/^beamng-common:\/\//, '')
                .replace(/\\/g, '/')
                .replace(/\/+$/, '')
                .toLowerCase()
            )
            .filter(
              (d) =>
                d &&
                d !== 'vehicles' &&
                d !== 'vehicles/common' &&
                d !== 'vehicles/common/wheels' &&
                d !== 'vehicles/common/tires'
            )
        );

        if (wantedEntries.size === 0 && normDirs.size === 0) {
          return { success: true, files: [] };
        }

        if (resolved.kind === 'zip') {
          const wantedZipRel = new Set(
            [...wantedEntries].map((p) => p.replace(/^beamng-common:\/\//, '').toLowerCase())
          );
          const files = await readZipEntriesByPredicateAsync(
            resolved.sourcePath,
            (_entryName, lower) => {
              if (!lower.endsWith('.dae')) return false;
              if (wantedZipRel.has(lower)) return true;
              const entryDir = lower.includes('/') ? lower.slice(0, lower.lastIndexOf('/')) : '';
              return normDirs.has(entryDir);
            }
          );
          return { success: true, files };
        }

        const files = [];
        const seen = new Set();
        for (const fp of wantedEntries) {
          if (!fp || fp.startsWith('beamng-common://') || seen.has(fp)) continue;
          if (!(await isFile(fp))) continue;
          seen.add(fp);
          try {
            files.push({
              path: fp,
              fileName: path.basename(fp),
              content: decodeUtf8Clean(await fsp.readFile(fp))
            });
          } catch {
            /* ignore */
          }
        }
        for (const td of Array.isArray(targetDirs) ? targetDirs : []) {
          if (!td || td.startsWith('beamng-common://') || !(await isDir(td))) continue;
          const normTd = String(td).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
          if (normTd.endsWith('/wheels') || normTd.endsWith('/tires')) continue;
          try {
            for (const entry of await fsp.readdir(td, { withFileTypes: true })) {
              if (!entry.isDirectory() && entry.name.toLowerCase().endsWith('.dae')) {
                const full = path.join(td, entry.name);
                if (!seen.has(full)) {
                  seen.add(full);
                  files.push({
                    path: full,
                    fileName: entry.name,
                    content: decodeUtf8Clean(await fsp.readFile(full))
                  });
                }
              }
            }
          } catch {
            /* ignore */
          }
        }
        return { success: true, files };
      } catch (err) {
        console.warn('Error reading exact common DAEs:', err);
        return { success: false, files: [] };
      }
    }
  );

  ipcMain.handle('workspace-create-vehicle', async (_event, payload) => {
    try {
      const targetDir = payload?.targetDir || payload?.targetDirectory;
      const files = payload?.files;
      if (!targetDir || !files || typeof files !== 'object') {
        return { success: false, error: 'Invalid vehicle creation payload' };
      }
      const resolvedDir = resolveWorkspacePath(targetDir) || targetDir;
      await fsp.mkdir(resolvedDir, { recursive: true });

      for (const [relPath, content] of Object.entries(files)) {
        const segs = sanitizeRelSegments(relPath);
        if (segs.length === 0) continue;
        const fullPath = path.join(resolvedDir, ...segs);
        await fsp.mkdir(path.dirname(fullPath), { recursive: true });
        await fsp.writeFile(fullPath, content, 'utf-8');
      }

      const tree = scanDirectoryTree(resolvedDir);
      return {
        success: true,
        folderPath: resolvedDir,
        folderName: path.basename(resolvedDir),
        files: tree
      };
    } catch (err) {
      console.error('Error creating vehicle project files:', err);
      return { success: false, error: err.message };
    }
  });

  // Read all *.materials.json files across 4-tier BeamNG VFS (lowest priority first so mod/workspace overrides win)
  ipcMain.handle('workspace-read-materials', async (_event, workspacePath, beamngFolder) => {
    const out = [];
    const seen = new Set();

    const walkMaterialsAsync = async (dir, depth = 0) => {
      if (depth > 5 || !dir || !(await isDir(dir))) return;
      const matFiles = await walkFilesAsync(dir, (name) => /materials\.json$/i.test(name), 0, 5);
      await Promise.all(
        matFiles.map(async (full) => {
          const norm = full.toLowerCase();
          if (seen.has(norm)) return;
          seen.add(norm);
          try {
            out.push({ path: full, content: decodeUtf8Clean(await fsp.readFile(full)) });
          } catch {
            /* ignore unreadable */
          }
        })
      );
    };

    const resolvedWs = resolveWorkspacePath(workspacePath);
    const { mounts, commonSource, vehiclesDirs } = await collectVfsMountsAsync(
      resolvedWs,
      beamngFolder
    );

    // Infer vehicle model names from workspace path segments & .dae stems
    const modelNames = new Set();
    if (resolvedWs && (await isDir(resolvedWs))) {
      let cur = resolvedWs;
      for (let up = 0; up < 3; up++) {
        const bn = path.basename(cur).toLowerCase();
        if (bn && bn !== 'vehicles') modelNames.add(bn);
        const parent = path.dirname(cur);
        if (!parent || parent === cur || path.basename(parent).toLowerCase() === 'vehicles') break;
        cur = parent;
      }
      const daes = await walkFilesAsync(
        resolvedWs,
        (name) => name.toLowerCase().endsWith('.dae'),
        0,
        3
      );
      for (const d of daes) {
        const stem = path.basename(d, '.dae').toLowerCase();
        modelNames.add(stem);
        if (stem.includes('_')) modelNames.add(stem.split('_')[0]);
      }
    }

    // 1. Common materials (lowest priority)
    if (commonSource) {
      if (commonSource.kind === 'zip') {
        const zipMats = await readZipEntriesByPredicateAsync(commonSource.sourcePath, (_n, low) =>
          /materials\.json$/i.test(low)
        );
        for (const m of zipMats) out.push({ path: m.path, content: m.content });
      } else {
        await walkMaterialsAsync(commonSource.sourcePath, 0);
      }
    }

    // 2. Game base vehicle materials (<game>/content/vehicles/<model>.zip or folder)
    for (const vDir of vehiclesDirs) {
      for (const model of modelNames) {
        if (!model || model === 'common' || model === 'vehicles') continue;
        const zipPath = path.join(vDir, `${model}.zip`);
        if (await isFile(zipPath)) {
          const zipMats = await readZipEntriesByPredicateAsync(zipPath, (_n, low) =>
            /materials\.json$/i.test(low)
          );
          for (const m of zipMats) out.push({ path: m.path, content: m.content });
        }
        const folderPath = path.join(vDir, model);
        if (await isDir(folderPath)) {
          await walkMaterialsAsync(folderPath, 0);
        }
      }
    }

    // 3. Mod zips & unpacked mods & userDir/vehicles (lower to higher priority, matching BeamNG overlay)
    const modZips = mounts.filter((m) => m.kind === 'modzip');
    for (const mz of modZips) {
      const idx = await getZipIndexAsync(mz.root);
      if (!idx) continue;
      const matchesModel =
        idx.models.has('common') || [...modelNames].some((mn) => idx.models.has(mn));
      if (!matchesModel) continue;
      const zipMats = await readZipEntriesByPredicateAsync(mz.root, (_n, low) =>
        /materials\.json$/i.test(low)
      );
      for (const m of zipMats) out.push({ path: m.path, content: m.content });
    }
    const unpackedAndUser = mounts
      .filter((m) => m.kind === 'unpacked' || m.kind === 'user')
      .reverse();
    for (const um of unpackedAndUser) {
      for (const model of ['common', ...modelNames]) {
        if (!model) continue;
        await walkMaterialsAsync(path.join(um.root, 'vehicles', model), 0);
      }
    }

    // 4. Sibling common & active workspace materials last (highest priority overrides win)
    if (resolvedWs && (await isDir(resolvedWs))) {
      const siblingCommon = path.join(path.dirname(resolvedWs), 'common');
      if (await isDir(siblingCommon)) await walkMaterialsAsync(siblingCommon, 0);
      await walkMaterialsAsync(resolvedWs, 0);
    }

    return out;
  });

  // Resolve texture/asset binary by relative BeamNG path across 4-tier VFS mounts (workspace > user > mods > game)
  ipcMain.handle(
    'beamng-resolve-asset',
    async (_event, candidates = [], workspacePath = null, beamngFolder = null) => {
      try {
        const list = Array.isArray(candidates) ? candidates : [candidates];
        const resolvedWs = resolveWorkspacePath(workspacePath);
        const { mounts, commonSource, vehiclesDirs } = await collectVfsMountsAsync(
          resolvedWs,
          beamngFolder
        );

        const dirRoots = mounts.filter((m) => !m.isZip).map((m) => m.root);

        for (const rawCand of list) {
          const parts = sanitizeRelSegments(rawCand);
          if (parts.length === 0) continue;
          for (const root of dirRoots) {
            const direct = path.join(root, ...parts);
            if (await isFile(direct)) {
              return {
                found: true,
                resolvedPath: direct,
                data: new Uint8Array(await fsp.readFile(direct))
              };
            }
            // Strip leading vehicles/<model>/ when root IS vehicles/<model>
            if (parts[0].toLowerCase() === 'vehicles' && parts.length > 2) {
              const sub = path.join(root, ...parts.slice(2));
              if (await isFile(sub)) {
                return {
                  found: true,
                  resolvedPath: sub,
                  data: new Uint8Array(await fsp.readFile(sub))
                };
              }
            }
            // Only allow basename fallback inside workspace roots to avoid cross-vehicle filename collisions in game roots
            if (resolvedWs && root.toLowerCase().startsWith(resolvedWs.toLowerCase())) {
              const baseOnly = path.join(root, parts[parts.length - 1]);
              if (await isFile(baseOnly)) {
                return {
                  found: true,
                  resolvedPath: baseOnly,
                  data: new Uint8Array(await fsp.readFile(baseOnly))
                };
              }
            }
          }
        }

        const candLowerList = list
          .map((c) => sanitizeRelSegments(c).join('/').toLowerCase())
          .filter(Boolean);
        if (candLowerList.length === 0) return { found: false };

        const candModels = new Set();
        for (const c of candLowerList) {
          const segs = c.split('/');
          if (segs[0] === 'vehicles' && segs[1]) candModels.add(segs[1]);
        }

        // Check mod zips first, then matching game zips (<model>.zip) & common.zip
        const zipPathsToCheck = [];
        const seenZips = new Set();
        const pushZip = (zp) => {
          const k = zp.toLowerCase();
          if (!seenZips.has(k)) {
            seenZips.add(k);
            zipPathsToCheck.push(zp);
          }
        };

        for (const m of mounts) {
          if (m.kind === 'modzip') pushZip(m.root);
        }
        for (const vDir of vehiclesDirs) {
          for (const model of candModels) {
            const zp = path.join(vDir, `${model}.zip`);
            if (await isFile(zp)) pushZip(zp);
          }
        }
        if (commonSource?.kind === 'zip') {
          pushZip(commonSource.sourcePath);
        }

        for (const zp of zipPathsToCheck) {
          const hit = await readSingleZipEntryBufferAsync(zp, candLowerList);
          if (hit) {
            return { found: true, resolvedPath: hit.entryName, data: new Uint8Array(hit.buf) };
          }
        }

        return { found: false };
      } catch (err) {
        return { found: false, error: err.message };
      }
    }
  );

  // Parts Library: Scan BeamNG donor vehicles, configs, and parts (disk-cached)
  ipcMain.handle('parts-library-scan-catalog', async (_event, beamngFolder, options = {}) => {
    try {
      const targetFolder = beamngFolder || (await detectBeamngInstallAsync());
      if (!targetFolder) {
        return {
          vehicles: [],
          parts: [],
          facets: { types: [], bodyStyles: [], categories: [] },
          error: 'BeamNG installation folder not found'
        };
      }
      const cacheDir = path.join(app.getPath('userData'), 'parts-library-cache');
      const result = await scanDonorCatalogAsync(targetFolder, {
        cacheDir,
        forceRefresh: Boolean(options?.forceRefresh)
      });
      return { ...result, beamngFolder: targetFolder };
    } catch (err) {
      return {
        vehicles: [],
        parts: [],
        facets: { types: [], bodyStyles: [], categories: [] },
        error: err.message
      };
    }
  });

  // Parts Library: Lazily index .jbeam parts for a single vehicle
  ipcMain.handle('parts-library-index-vehicle-parts', async (_event, { sourcePath, vehicleId }) => {
    try {
      const cacheDir = path.join(app.getPath('userData'), 'parts-library-cache');
      return await indexSingleVehiclePartsAsync(sourcePath, vehicleId, cacheDir);
    } catch (err) {
      console.error('[PartsLibrary] index-vehicle-parts failed:', err);
      return [];
    }
  });

  // Parts Library: Index all donor vehicle parts (uses per-vehicle disk cache)
  ipcMain.handle('parts-library-index-all-parts', async (_event, vehicles) => {
    try {
      const cacheDir = path.join(app.getPath('userData'), 'parts-library-cache');
      return await indexAllDonorPartsAsync(vehicles, cacheDir);
    } catch {
      return [];
    }
  });

  // Parts Library: Read vehicle/config preview image from donor archive
  ipcMain.handle('parts-library-read-image', async (_event, { sourcePath, isZip, entryPath }) => {
    try {
      return await readDonorImageAsync(sourcePath, isZip, entryPath);
    } catch {
      return null;
    }
  });

  // Parts Library: Load full part payload (.jbeam, .dae, materials.json)
  ipcMain.handle('parts-library-load-part', async (_event, payload) => {
    try {
      return await loadDonorPartPayloadAsync(payload || {});
    } catch (err) {
      return { error: err.message };
    }
  });

  // Parts Library: Disk cache for rendered 2D part snapshot thumbnails
  ipcMain.handle('parts-library-get-thumbnail', async (_event, partId) => {
    try {
      if (!partId) return null;
      const safeKey = String(partId).replace(/[^a-zA-Z0-9_.-]/g, '_');
      const thumbPath = path.join(
        app.getPath('userData'),
        'parts-library-cache',
        'thumbs',
        `${safeKey}.png`
      );
      if (!(await isFile(thumbPath))) return null;
      const buf = await fsp.readFile(thumbPath);
      return `data:image/png;base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  });

  ipcMain.handle('parts-library-save-thumbnail', async (_event, partId, dataUrl) => {
    try {
      if (!partId || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
        return false;
      }
      const safeKey = String(partId).replace(/[^a-zA-Z0-9_.-]/g, '_');
      const thumbDir = path.join(app.getPath('userData'), 'parts-library-cache', 'thumbs');
      await fsp.mkdir(thumbDir, { recursive: true });
      const base64 = dataUrl.slice('data:image/png;base64,'.length);
      await fsp.writeFile(path.join(thumbDir, `${safeKey}.png`), Buffer.from(base64, 'base64'));
      return true;
    } catch {
      return false;
    }
  });

  // Parts Library: Save binary .dds/.png texture into user's mod folder
  ipcMain.handle('parts-library-save-texture', async (_event, { targetPath, base64 }) => {
    try {
      if (!targetPath || !base64) return false;
      await fsp.mkdir(path.dirname(targetPath), { recursive: true });
      await fsp.writeFile(targetPath, Buffer.from(base64, 'base64'));
      return true;
    } catch {
      return false;
    }
  });

  // Read BeamNG.drive's latest beamng.log directly from the user's game folder
  ipcMain.handle('beamng-read-game-log', async () => {
    try {
      const candidates = [];
      const addIfLog = async (filePath) => {
        try {
          if (!filePath || !(await isFile(filePath))) return;
          const stat = await fsp.stat(filePath);
          candidates.push({ path: filePath, mtimeMs: stat.mtimeMs, size: stat.size });
        } catch {
          /* ignore inaccessible path */
        }
      };

      const scanUserRoot = async (rootDir) => {
        if (!rootDir || !(await isDir(rootDir))) return;
        await addIfLog(path.join(rootDir, 'beamng.log'));
        await addIfLog(path.join(rootDir, 'latest', 'beamng.log'));
        try {
          const entries = await fsp.readdir(rootDir, { withFileTypes: true });
          for (const e of entries) {
            if (e.isDirectory() && e.name !== 'latest') {
              await addIfLog(path.join(rootDir, e.name, 'beamng.log'));
            }
          }
        } catch {
          /* ignore unreadable directory */
        }
      };

      try {
        const detected = await detectBeamngInstallAsync();
        if (detected?.userDir) {
          await scanUserRoot(detected.userDir);
        }
      } catch {
        /* ignore detection error */
      }

      const localAppData = process.env.LOCALAPPDATA;
      if (localAppData) {
        await scanUserRoot(path.join(localAppData, 'BeamNG.drive'));
        await scanUserRoot(path.join(localAppData, 'BeamNG', 'BeamNG.drive'));
      }

      const unique = new Map();
      for (const c of candidates) {
        const key = path.normalize(c.path).toLowerCase();
        if (!unique.has(key) || unique.get(key).mtimeMs < c.mtimeMs) {
          unique.set(key, c);
        }
      }
      const sorted = Array.from(unique.values()).sort((a, b) => b.mtimeMs - a.mtimeMs);
      if (sorted.length === 0) {
        return {
          success: false,
          error: 'Could not locate beamng.log in your BeamNG.drive user folder.'
        };
      }

      const latest = sorted[0];
      const MAX_BYTES = 2 * 1024 * 1024; // Read up to the latest 2 MB for fast parsing
      let content = '';
      if (latest.size <= MAX_BYTES) {
        const buf = await fsp.readFile(latest.path);
        content = decodeUtf8Clean(buf);
      } else {
        const fh = await fsp.open(latest.path, 'r');
        try {
          const offset = latest.size - MAX_BYTES;
          const buf = Buffer.alloc(MAX_BYTES);
          await fh.read(buf, 0, MAX_BYTES, offset);
          content = decodeUtf8Clean(buf);
          const firstNewline = content.indexOf('\n');
          if (firstNewline >= 0) content = content.slice(firstNewline + 1);
        } finally {
          await fh.close();
        }
      }

      return {
        success: true,
        path: latest.path,
        mtimeMs: latest.mtimeMs,
        size: latest.size,
        content
      };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('beamng-read-ui-icons', async (_event, payload = {}) => {
    try {
      let gamePath = payload?.gamePath || null;
      if (!gamePath) {
        const detected = await detectBeamngInstallAsync();
        gamePath = detected?.gamePath || null;
      }
      if (!gamePath || !(await pathExists(gamePath))) {
        return { found: false, icons: {} };
      }

      const tokens =
        Array.isArray(payload?.names) && payload.names.length > 0
          ? payload.names.map((n) => String(n).toLowerCase())
          : [
              'engine',
              'turbo',
              'transmission',
              'transfercase',
              'differential',
              'wheel',
              'shaft',
              'clutch'
            ];

      const icons = {};
      const candidateZips = [
        path.join(gamePath, 'gameengine.zip'),
        path.join(gamePath, 'content', 'ui.zip'),
        path.join(gamePath, 'ui.zip'),
        path.join(gamePath, 'art.zip')
      ];

      for (const zp of candidateZips) {
        if (!(await isFile(zp))) continue;
        const idx = await getZipIndexAsync(zp);
        if (!idx?.entries) continue;

        for (const tok of tokens) {
          if (icons[tok]) continue;
          const matches = [];
          for (const normEntry of idx.entries.keys()) {
            if (!/\.(svg|png)$/i.test(normEntry)) continue;
            if (
              normEntry.includes('/ui/') ||
              normEntry.includes('/icons/') ||
              normEntry.includes('/torque') ||
              normEntry.includes('/editor/')
            ) {
              const base = path.posix
                .basename(normEntry, path.posix.extname(normEntry))
                .toLowerCase();
              if (base === tok || base.includes(tok)) {
                matches.push(normEntry);
              }
            }
          }
          if (matches.length > 0) {
            // Prefer SVG over PNG and shorter exact names
            matches.sort((a, b) => {
              const aSvg = a.endsWith('.svg') ? 0 : 1;
              const bSvg = b.endsWith('.svg') ? 0 : 1;
              if (aSvg !== bSvg) return aSvg - bSvg;
              return a.length - b.length;
            });
            const hit = await readSingleZipEntryBufferAsync(zp, [matches[0]]);
            if (hit?.buf) {
              const isSvg = hit.entryName.toLowerCase().endsWith('.svg');
              const mime = isSvg ? 'image/svg+xml' : 'image/png';
              icons[tok] = `data:${mime};base64,${hit.buf.toString('base64')}`;
            }
          }
        }
      }

      return { found: Object.keys(icons).length > 0, gamePath, icons };
    } catch (err) {
      return { found: false, icons: {}, error: err.message };
    }
  });
}

module.exports = { registerBeamngHandlers };
