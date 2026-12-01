const path = require('path');
const fs = require('fs');
const { resolveWorkspacePath, scanDirectoryTree } = require('./fileHandlers.cjs');

function registerBeamngHandlers({ ipcMain, dialog, getMainWindow }) {
  ipcMain.handle('workspace-scan-vehicle', async (_event, folderPath) => {
    const resolved = resolveWorkspacePath(folderPath);
    if (!resolved || !fs.existsSync(resolved)) return [];

    try {
      const entries = fs.readdirSync(resolved, { withFileTypes: true });
      const hasTopLevelJBeam = entries.some(e => !e.isDirectory() && e.name.endsWith('.jbeam'));
      const hasVehiclesFolder = entries.some(e => e.isDirectory() && e.name.toLowerCase() === 'vehicles');

      let searchRoots = [];
      if (hasTopLevelJBeam) {
        // The opened folder itself is the vehicle mod directory
        searchRoots.push(resolved);
        // Also scan sibling BeamNG 'common' vehicle resources folder (shared wheels, tires, brakes) if present
        const siblingCommon = path.join(path.dirname(resolved), 'common');
        if (fs.existsSync(siblingCommon)) {
          searchRoots.push(siblingCommon);
        }
      } else if (hasVehiclesFolder) {
        // Standard BeamNG mod structure with vehicles/<vehicle_name>/
        const vehiclesDir = path.join(resolved, 'vehicles');
        const vEntries = fs.readdirSync(vehiclesDir, { withFileTypes: true });
        for (const ve of vEntries) {
          if (ve.isDirectory()) {
            searchRoots.push(path.join(vehiclesDir, ve.name));
          }
        }
        if (searchRoots.length === 0) searchRoots.push(vehiclesDir);
      } else {
        // Generic directory: only scan direct files or immediate subfolders (depth <= 2)
        searchRoots.push(resolved);
      }

      function findVehicleFiles(dir, depth = 0, maxDepth = 4) {
        if (depth > maxDepth || !fs.existsSync(dir)) return [];
        let results = [];
        const dirEntries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of dirEntries) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'docs' || entry.name === 'jbeam-studio') continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            // If we are at the root of a generic non-vehicle directory (e.g. root repo workspace),
            // don't scan deep into sibling sub-repositories
            if (!hasTopLevelJBeam && !hasVehiclesFolder && depth >= 1) {
              continue;
            }
            results = results.concat(findVehicleFiles(full, depth + 1, maxDepth));
          } else if (entry.name.endsWith('.jbeam') || entry.name.endsWith('.pc')) {
            results.push(full);
          }
        }
        return results;
      }

      let files = [];
      for (const root of searchRoots) {
        files = files.concat(findVehicleFiles(root, 0, hasVehiclesFolder ? 4 : 3));
      }

      // Deduplicate file paths
      const seen = new Set();
      const uniqueFiles = [];
      for (const f of files) {
        if (!seen.has(f)) {
          seen.add(f);
          uniqueFiles.push(f);
        }
      }

      const filePayloads = [];
      for (const f of uniqueFiles) {
        try {
          const content = fs.readFileSync(f, 'utf-8');
          filePayloads.push({ path: f, content });
        } catch (e) {
          // ignore unreadable
        }
      }

      return filePayloads;
    } catch (err) {
      console.error('Error scanning vehicle files:', err);
      return [];
    }
  });

  // Helper: Streaming ZIP & ZIP64 reader (handles >4GB archives) with entry filter predicate
  function readZipEntriesByPredicate(zipPath, shouldReadEntry) {
    const zlib = require('zlib');
    const stat = fs.statSync(zipPath);
    const fileSize = stat.size;
    const fd = fs.openSync(zipPath, 'r');

    try {
      const tailSize = Math.min(fileSize, 65557);
      const tailOffset = fileSize - tailSize;
      const tailBuf = Buffer.allocUnsafe(tailSize);
      fs.readSync(fd, tailBuf, 0, tailSize, tailOffset);

      // Find End of Central Directory (EOCD) signature 0x06054b50
      let eocdPos = -1;
      for (let i = tailBuf.length - 22; i >= 0; i--) {
        if (tailBuf.readUInt32LE(i) === 0x06054b50) {
          eocdPos = i;
          break;
        }
      }
      if (eocdPos === -1) return [];

      let totalEntries = tailBuf.readUInt16LE(eocdPos + 10);
      let cdSize = tailBuf.readUInt32LE(eocdPos + 12);
      let cdOffset = tailBuf.readUInt32LE(eocdPos + 16);

      // Check for ZIP64 EOCD Locator (0x07064b50) 20 bytes before EOCD
      if (eocdPos >= 20 && tailBuf.readUInt32LE(eocdPos - 20) === 0x07064b50) {
        const zip64EocdOffset = Number(tailBuf.readBigUInt64LE(eocdPos - 20 + 8));
        const z64Buf = Buffer.allocUnsafe(56);
        fs.readSync(fd, z64Buf, 0, 56, zip64EocdOffset);
        if (z64Buf.readUInt32LE(0) === 0x06064b50) {
          totalEntries = Number(z64Buf.readBigUInt64LE(32));
          cdSize = Number(z64Buf.readBigUInt64LE(40));
          cdOffset = Number(z64Buf.readBigUInt64LE(48));
        }
      }

      if (cdSize <= 0 || cdOffset < 0 || cdOffset + cdSize > fileSize) return [];

      const cdBuf = Buffer.allocUnsafe(cdSize);
      fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

      const results = [];
      const lhBuf = Buffer.allocUnsafe(30);
      let p = 0;

      for (let i = 0; i < totalEntries && p + 46 <= cdBuf.length; i++) {
        if (cdBuf.readUInt32LE(p) !== 0x02014b50) break;

        const compressionMethod = cdBuf.readUInt16LE(p + 10);
        let compressedSize = cdBuf.readUInt32LE(p + 20);
        let uncompressedSize = cdBuf.readUInt32LE(p + 24);
        const fileNameLen = cdBuf.readUInt16LE(p + 28);
        const extraLen = cdBuf.readUInt16LE(p + 30);
        const commentLen = cdBuf.readUInt16LE(p + 32);
        let localHeaderOffset = cdBuf.readUInt32LE(p + 42);

        const entryName = cdBuf.toString('utf8', p + 46, p + 46 + fileNameLen);

        // Parse ZIP64 extra field (0x0001) if any 32-bit field is 0xFFFFFFFF
        if (compressedSize === 0xFFFFFFFF || uncompressedSize === 0xFFFFFFFF || localHeaderOffset === 0xFFFFFFFF) {
          let ex = p + 46 + fileNameLen;
          const exEnd = Math.min(cdBuf.length, ex + extraLen);
          while (ex + 4 <= exEnd) {
            const headerId = cdBuf.readUInt16LE(ex);
            const dataSize = cdBuf.readUInt16LE(ex + 2);
            if (headerId === 0x0001) {
              let zOff = ex + 4;
              if (uncompressedSize === 0xFFFFFFFF && zOff + 8 <= exEnd) {
                uncompressedSize = Number(cdBuf.readBigUInt64LE(zOff));
                zOff += 8;
              }
              if (compressedSize === 0xFFFFFFFF && zOff + 8 <= exEnd) {
                compressedSize = Number(cdBuf.readBigUInt64LE(zOff));
                zOff += 8;
              }
              if (localHeaderOffset === 0xFFFFFFFF && zOff + 8 <= exEnd) {
                localHeaderOffset = Number(cdBuf.readBigUInt64LE(zOff));
              }
              break;
            }
            ex += 4 + dataSize;
          }
        }

        p += 46 + fileNameLen + extraLen + commentLen;

        if (!shouldReadEntry(entryName)) continue;
        if (compressedSize < 0 || localHeaderOffset + 30 > fileSize) continue;

        fs.readSync(fd, lhBuf, 0, 30, localHeaderOffset);
        if (lhBuf.readUInt32LE(0) !== 0x04034b50) continue;

        const lhNameLen = lhBuf.readUInt16LE(26);
        const lhExtraLen = lhBuf.readUInt16LE(28);
        const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        if (dataStart + compressedSize > fileSize) continue;

        try {
          const compBuf = Buffer.allocUnsafe(compressedSize);
          fs.readSync(fd, compBuf, 0, compressedSize, dataStart);
          let contentBuf = null;
          if (compressionMethod === 0) {
            contentBuf = compBuf;
          } else if (compressionMethod === 8) {
            contentBuf = zlib.inflateRawSync(compBuf);
          }
          if (contentBuf) {
            results.push({
              path: `beamng-common://${entryName}`,
              fileName: entryName.split('/').pop(),
              content: contentBuf.toString('utf8')
            });
          }
        } catch {
          // Skip corrupt/unsupported entry
        }
      }
      return results;
    } finally {
      fs.closeSync(fd);
    }
  }

  function readJBeamFilesFromZip(zipPath) {
    return readZipEntriesByPredicate(zipPath, (name) => name.toLowerCase().endsWith('.jbeam'));
  }

  function resolveCommonSource(inputPath) {
    if (!inputPath || typeof inputPath !== 'string') return null;
    const p = path.resolve(inputPath);
    if (!fs.existsSync(p)) return null;

    const stat = fs.statSync(p);
    if (stat.isFile() && p.toLowerCase().endsWith('.zip')) {
      return { sourcePath: p, kind: 'zip' };
    }

    const candidates = [
      { target: path.join(p, 'content', 'vehicles', 'common.zip'), kind: 'zip' },
      { target: path.join(p, 'content', 'vehicles', 'common'), kind: 'folder' },
      { target: path.join(p, 'vehicles', 'common.zip'), kind: 'zip' },
      { target: path.join(p, 'vehicles', 'common'), kind: 'folder' },
      { target: path.join(p, 'common.zip'), kind: 'zip' },
      { target: path.join(p, 'common'), kind: 'folder' }
    ];

    if (path.basename(p).toLowerCase() === 'common' && stat.isDirectory()) {
      return { sourcePath: p, kind: 'folder' };
    }

    for (const c of candidates) {
      if (fs.existsSync(c.target)) {
        return { sourcePath: c.target, kind: c.kind };
      }
    }
    return null;
  }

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
      const resolved = resolveCommonSource(gameOrCommonPath);
      if (!resolved) {
        return { success: false, error: 'Could not locate vehicles/common or common.zip in the selected folder.', files: [] };
      }

      if (resolved.kind === 'zip') {
        const files = readJBeamFilesFromZip(resolved.sourcePath);
        return { success: true, sourcePath: resolved.sourcePath, kind: 'zip', files };
      }

      // Folder scan
      const files = [];
      function walkCommon(dir, depth = 0) {
        if (depth > 4 || !fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walkCommon(full, depth + 1);
          } else if (entry.name.toLowerCase().endsWith('.jbeam')) {
            try {
              files.push({ path: full, content: fs.readFileSync(full, 'utf8') });
            } catch {
              // ignore unreadable
            }
          }
        }
      }
      walkCommon(resolved.sourcePath);
      return { success: true, sourcePath: resolved.sourcePath, kind: 'folder', files };
    } catch (err) {
      console.error('Error scanning BeamNG common parts:', err);
      return { success: false, error: err.message, files: [] };
    }
  });

  ipcMain.handle('beamng-read-common-files', async (_event, gameOrCommonPath, targetPaths = []) => {
    try {
      const resolved = resolveCommonSource(gameOrCommonPath);
      if (!resolved || !Array.isArray(targetPaths) || targetPaths.length === 0) {
        return { success: true, files: [] };
      }

      if (resolved.kind === 'zip') {
        const wanted = new Set(targetPaths.map(p => String(p || '').replace(/^beamng-common:\/\//, '').toLowerCase()));
        const files = readZipEntriesByPredicate(resolved.sourcePath, (entryName) => wanted.has(entryName.toLowerCase()));
        return { success: true, files };
      }

      const files = [];
      for (const fp of targetPaths) {
        if (fp && !fp.startsWith('beamng-common://') && fs.existsSync(fp)) {
          try {
            files.push({ path: fp, content: fs.readFileSync(fp, 'utf8') });
          } catch {
            // ignore
          }
        }
      }
      return { success: true, files };
    } catch (err) {
      console.warn('Error reading BeamNG common files:', err);
      return { success: false, files: [] };
    }
  });

  ipcMain.handle('beamng-read-common-daes-exact', async (_event, gameOrCommonPath, targetDirs = []) => {
    try {
      const resolved = resolveCommonSource(gameOrCommonPath);
      if (!resolved || !Array.isArray(targetDirs) || targetDirs.length === 0) {
        return { success: true, files: [] };
      }

      // Strict exact-directory match only (never recursive) to avoid loading hundreds of unrelated DAEs
      const normDirs = new Set(
        targetDirs
          .map(d => String(d || '').replace(/^beamng-common:\/\//, '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase())
          .filter(d => d && d !== 'vehicles' && d !== 'vehicles/common' && d !== 'vehicles/common/wheels' && d !== 'vehicles/common/tires')
      );
      if (normDirs.size === 0) return { success: true, files: [] };

      if (resolved.kind === 'zip') {
        const files = readZipEntriesByPredicate(resolved.sourcePath, (entryName) => {
          const lower = entryName.toLowerCase();
          if (!lower.endsWith('.dae')) return false;
          const entryDir = lower.includes('/') ? lower.slice(0, lower.lastIndexOf('/')) : '';
          return normDirs.has(entryDir);
        });
        return { success: true, files };
      }

      const files = [];
      const seen = new Set();
      for (const td of targetDirs) {
        if (!td || td.startsWith('beamng-common://') || !fs.existsSync(td)) continue;
        try {
          for (const entry of fs.readdirSync(td, { withFileTypes: true })) {
            if (!entry.isDirectory() && entry.name.toLowerCase().endsWith('.dae')) {
              const full = path.join(td, entry.name);
              if (!seen.has(full)) {
                seen.add(full);
                files.push({ path: full, fileName: entry.name, content: fs.readFileSync(full, 'utf8') });
              }
            }
          }
        } catch {
          // ignore
        }
      }
      return { success: true, files };
    } catch (err) {
      console.warn('Error reading exact common DAEs:', err);
      return { success: false, files: [] };
    }
  });

  ipcMain.handle('workspace-create-vehicle', async (_event, payload) => {
    try {
      const targetDir = payload?.targetDir || payload?.targetDirectory;
      const files = payload?.files;
      if (!targetDir || !files || typeof files !== 'object') {
        return { success: false, error: 'Invalid vehicle creation payload' };
      }
      const resolvedDir = resolveWorkspacePath(targetDir) || targetDir;
      if (!fs.existsSync(resolvedDir)) {
        fs.mkdirSync(resolvedDir, { recursive: true });
      }

      for (const [relPath, content] of Object.entries(files)) {
        const fullPath = path.join(resolvedDir, relPath);
        const parentDir = path.dirname(fullPath);
        if (!fs.existsSync(parentDir)) {
          fs.mkdirSync(parentDir, { recursive: true });
        }
        await fs.promises.writeFile(fullPath, content, 'utf-8');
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

}

module.exports = { registerBeamngHandlers };
