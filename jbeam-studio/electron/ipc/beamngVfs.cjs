const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const zlib = require('zlib');
const { promisify } = require('util');

const inflateRawAsync = promisify(zlib.inflateRaw);

const MAX_ZIP_INDEX_CACHE = 48;
const MAX_DAE_INDEX_CACHE = 12;

// Bounded LRU caches
const zipIndexCache = new Map();
const daeMeshIndexCache = new Map();

function decodeUtf8Clean(buf) {
  if (!buf || buf.length === 0) return '';
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.toString('utf8', 3);
  }
  return buf.toString('utf8');
}

async function pathExists(p) {
  if (!p) return false;
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

async function isDir(p) {
  if (!p) return false;
  try {
    const st = await fsp.stat(p);
    return st.isDirectory();
  } catch {
    return false;
  }
}

async function isFile(p) {
  if (!p) return false;
  try {
    const st = await fsp.stat(p);
    return st.isFile();
  } catch {
    return false;
  }
}

/**
 * Sanitizes a relative VFS path, rejecting traversal segments (`..`).
 */
function sanitizeRelSegments(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return [];
  const clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = [];
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') return []; // Reject path traversal
    parts.push(seg);
  }
  return parts;
}

/**
 * Shared async ZIP / ZIP64 Central Directory indexer (supports >4GB archives).
 */
async function getZipIndexAsync(zipPath) {
  if (!zipPath) return null;
  let stat;
  try {
    stat = await fsp.stat(zipPath);
    if (!stat.isFile()) return null;
  } catch {
    return null;
  }

  const cacheKey = zipPath.toLowerCase();
  const cached = zipIndexCache.get(cacheKey);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    // Refresh LRU order
    zipIndexCache.delete(cacheKey);
    zipIndexCache.set(cacheKey, cached);
    return cached;
  }

  const fileSize = stat.size;
  if (fileSize < 22) return null;

  const fh = await fsp.open(zipPath, 'r');
  try {
    const tailSize = Math.min(fileSize, 65557);
    const tailOffset = fileSize - tailSize;
    const tailBuf = Buffer.allocUnsafe(tailSize);
    await fh.read(tailBuf, 0, tailSize, tailOffset);

    let eocdPos = -1;
    for (let i = tailBuf.length - 22; i >= 0; i--) {
      if (tailBuf.readUInt32LE(i) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos === -1) return null;

    let totalEntries = tailBuf.readUInt16LE(eocdPos + 10);
    let cdSize = tailBuf.readUInt32LE(eocdPos + 12);
    let cdOffset = tailBuf.readUInt32LE(eocdPos + 16);

    if (eocdPos >= 20 && tailBuf.readUInt32LE(eocdPos - 20) === 0x07064b50) {
      const z64Off = Number(tailBuf.readBigUInt64LE(eocdPos - 20 + 8));
      if (z64Off >= 0 && z64Off + 56 <= fileSize) {
        const z64Buf = Buffer.allocUnsafe(56);
        await fh.read(z64Buf, 0, 56, z64Off);
        if (z64Buf.readUInt32LE(0) === 0x06064b50) {
          totalEntries = Number(z64Buf.readBigUInt64LE(32));
          cdSize = Number(z64Buf.readBigUInt64LE(40));
          cdOffset = Number(z64Buf.readBigUInt64LE(48));
        }
      }
    }

    if (cdSize <= 0 || cdOffset < 0 || cdOffset + cdSize > fileSize) return null;
    const cdBuf = Buffer.allocUnsafe(cdSize);
    await fh.read(cdBuf, 0, cdSize, cdOffset);

    const entries = new Map();
    const models = new Set();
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

      if (
        compressedSize === 0xffffffff ||
        uncompressedSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff
      ) {
        let ex = p + 46 + fileNameLen;
        const exEnd = Math.min(cdBuf.length, ex + extraLen);
        while (ex + 4 <= exEnd) {
          const headerId = cdBuf.readUInt16LE(ex);
          const dataSize = cdBuf.readUInt16LE(ex + 2);
          if (headerId === 0x0001) {
            let zOff = ex + 4;
            if (uncompressedSize === 0xffffffff && zOff + 8 <= exEnd) {
              uncompressedSize = Number(cdBuf.readBigUInt64LE(zOff));
              zOff += 8;
            }
            if (compressedSize === 0xffffffff && zOff + 8 <= exEnd) {
              compressedSize = Number(cdBuf.readBigUInt64LE(zOff));
              zOff += 8;
            }
            if (localHeaderOffset === 0xffffffff && zOff + 8 <= exEnd) {
              localHeaderOffset = Number(cdBuf.readBigUInt64LE(zOff));
            }
            break;
          }
          ex += 4 + dataSize;
        }
      }

      p += 46 + fileNameLen + extraLen + commentLen;
      const norm = entryName.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
      if (!norm.endsWith('/')) {
        entries.set(norm, {
          entryName,
          norm,
          compressionMethod,
          compressedSize,
          localHeaderOffset
        });
        const mm = /^vehicles\/([^/]+)\//i.exec(norm);
        if (mm) models.add(mm[1]);
      }
    }

    const result = { zipPath, mtimeMs: stat.mtimeMs, size: stat.size, fileSize, entries, models };
    if (zipIndexCache.size >= MAX_ZIP_INDEX_CACHE) {
      const oldest = zipIndexCache.keys().next().value;
      zipIndexCache.delete(oldest);
    }
    zipIndexCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  } finally {
    await fh.close();
  }
}

async function inflateZipMetaEntry(fh, fileSize, meta) {
  if (!meta || meta.compressedSize < 0 || meta.localHeaderOffset + 30 > fileSize) return null;
  const lhBuf = Buffer.allocUnsafe(30);
  await fh.read(lhBuf, 0, 30, meta.localHeaderOffset);
  if (lhBuf.readUInt32LE(0) !== 0x04034b50) return null;

  const lhNameLen = lhBuf.readUInt16LE(26);
  const lhExtraLen = lhBuf.readUInt16LE(28);
  const dataStart = meta.localHeaderOffset + 30 + lhNameLen + lhExtraLen;
  if (dataStart + meta.compressedSize > fileSize) return null;

  const compBuf = Buffer.allocUnsafe(meta.compressedSize);
  await fh.read(compBuf, 0, meta.compressedSize, dataStart);

  if (meta.compressionMethod === 0) return compBuf;
  if (meta.compressionMethod === 8) return inflateRawAsync(compBuf);
  return null;
}

async function readZipEntriesByPredicateAsync(zipPath, shouldReadEntry, asBuffer = false) {
  const idx = await getZipIndexAsync(zipPath);
  if (!idx) return [];

  const matched = [];
  for (const meta of idx.entries.values()) {
    if (shouldReadEntry(meta.entryName, meta.norm)) {
      matched.push(meta);
    }
  }
  if (matched.length === 0) return [];

  const fh = await fsp.open(zipPath, 'r');
  try {
    const results = [];
    for (const meta of matched) {
      try {
        const buf = await inflateZipMetaEntry(fh, idx.fileSize, meta);
        if (!buf) continue;
        results.push({
          path: `beamng-common://${meta.entryName}`,
          entryName: meta.entryName,
          fileName: meta.entryName.split('/').pop(),
          content: asBuffer ? buf : decodeUtf8Clean(buf)
        });
      } catch {
        /* ignore corrupt zip entry */
      }
    }
    return results;
  } finally {
    await fh.close();
  }
}

async function readSingleZipEntryBufferAsync(zipPath, candidatesLowerList) {
  const idx = await getZipIndexAsync(zipPath);
  if (!idx) return null;

  let matched = null;
  for (const c of candidatesLowerList) {
    if (idx.entries.has(c)) {
      matched = idx.entries.get(c);
      break;
    }
  }
  if (!matched) return null;

  const fh = await fsp.open(zipPath, 'r');
  try {
    const buf = await inflateZipMetaEntry(fh, idx.fileSize, matched);
    return buf ? { entryName: matched.entryName, buf } : null;
  } catch {
    return null;
  } finally {
    await fh.close();
  }
}

/**
 * Locates BeamNG install folder and user folder (current or legacy versioned folder).
 */
async function detectBeamngInstallAsync() {
  const out = { gamePath: null, userDir: null };
  const local = process.env.LOCALAPPDATA;
  if (local) {
    const ini = path.join(local, 'BeamNG', 'BeamNG.drive.ini');
    try {
      if (await pathExists(ini)) {
        const text = decodeUtf8Clean(await fsp.readFile(ini));
        const m = /^\s*installPath\s*=\s*(.+?)\s*$/m.exec(text);
        if (m && m[1]) {
          const p = m[1].replace(/^["']|["']$/g, '').replace(/[\\/]+$/, '');
          if (p && (await isDir(path.join(p, 'content', 'vehicles')))) {
            out.gamePath = p;
          }
        }
        const um = /^\s*userPath\s*=\s*(.+?)\s*$/m.exec(text);
        if (um && um[1]) {
          const up = um[1].replace(/^["']|["']$/g, '').replace(/[\\/]+$/, '');
          if (up && (await isDir(up))) {
            out.userDir = up;
          }
        }
      }
    } catch {
      /* ignore */
    }

    if (!out.userDir) {
      const cur = path.join(local, 'BeamNG', 'BeamNG.drive', 'current');
      if (await isDir(cur)) {
        out.userDir = cur;
      } else {
        const old = path.join(local, 'BeamNG.drive');
        try {
          const dirs = (await fsp.readdir(old, { withFileTypes: true }))
            .filter((d) => d.isDirectory() && /^\d+\.\d+/.test(d.name))
            .map((d) => d.name)
            .sort((a, b) => parseFloat(b) - parseFloat(a));
          if (dirs.length > 0) {
            out.userDir = path.join(old, dirs[0]);
          }
        } catch {
          /* ignore */
        }
      }
    }
  }

  if (!out.gamePath) {
    const candidates = [
      'C:\\Program Files (x86)\\Steam\\steamapps\\common\\BeamNG.drive',
      'C:\\Program Files\\Steam\\steamapps\\common\\BeamNG.drive',
      'D:\\SteamLibrary\\steamapps\\common\\BeamNG.drive',
      'E:\\SteamLibrary\\steamapps\\common\\BeamNG.drive',
      'F:\\SteamLibrary\\steamapps\\common\\BeamNG.drive',
      'G:\\SteamLibrary\\steamapps\\common\\BeamNG.drive'
    ];
    for (const c of candidates) {
      if (await isDir(path.join(c, 'content', 'vehicles'))) {
        out.gamePath = c;
        break;
      }
    }
  }
  return out;
}

async function resolveCommonSourceAsync(inputPath) {
  if (!inputPath || typeof inputPath !== 'string') return null;
  const p = path.resolve(inputPath);
  if (!(await pathExists(p))) return null;

  const stat = await fsp.stat(p);
  if (stat.isFile() && p.toLowerCase().endsWith('.zip')) {
    return { sourcePath: p, kind: 'zip' };
  }

  if (path.basename(p).toLowerCase() === 'common' && stat.isDirectory()) {
    return { sourcePath: p, kind: 'folder' };
  }

  const candidates = [
    { target: path.join(p, 'content', 'vehicles', 'common.zip'), kind: 'zip' },
    { target: path.join(p, 'content', 'vehicles', 'common'), kind: 'folder' },
    { target: path.join(p, 'vehicles', 'common.zip'), kind: 'zip' },
    { target: path.join(p, 'vehicles', 'common'), kind: 'folder' },
    { target: path.join(p, 'common.zip'), kind: 'zip' },
    { target: path.join(p, 'common'), kind: 'folder' }
  ];

  for (const c of candidates) {
    if (await pathExists(c.target)) {
      return { sourcePath: c.target, kind: c.kind };
    }
  }
  return null;
}

async function resolveVehiclesDirsAsync(beamngFolder, commonSource) {
  const dirs = [];
  const seen = new Set();
  const pushDir = async (d) => {
    if (!d) return;
    const res = path.resolve(d);
    const low = res.toLowerCase();
    if (!seen.has(low) && (await isDir(res))) {
      seen.add(low);
      dirs.push(res);
    }
  };
  if (beamngFolder && typeof beamngFolder === 'string') {
    const b = path.resolve(beamngFolder);
    await pushDir(path.join(b, 'content', 'vehicles'));
    await pushDir(path.join(b, 'vehicles'));
    await pushDir(b);
  }
  if (commonSource?.sourcePath) {
    await pushDir(path.dirname(commonSource.sourcePath));
  }
  return dirs;
}

/**
 * Resolves the 4-tier BeamNG VFS mounts in highest-to-lowest priority:
 *   1. workspacePath (and vehicles/ ancestor if workspace is inside vehicles/<model>)
 *   2. userDir/vehicles
 *   3. userDir/mods/unpacked/*
 *   4. userDir/mods/*.zip & userDir/mods/repo/*.zip
 *   5. game/content/vehicles/*.zip (and folders)
 */
async function collectVfsMountsAsync(workspacePath, beamngFolder) {
  const mounts = [];
  const seen = new Set();
  const addMount = (kind, root, isZip) => {
    if (!root) return;
    const resolved = path.resolve(root);
    const key = `${isZip ? 'z' : 'd'}:${resolved.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    mounts.push({ kind, root: resolved, isZip });
  };

  if (workspacePath && (await isDir(workspacePath))) {
    addMount('workspace', workspacePath, false);
    // Walk up up to 3 levels to catch vehicles/<model>/jbeams -> vehicles/ root
    let cur = workspacePath;
    for (let up = 0; up < 3; up++) {
      const parent = path.dirname(cur);
      if (!parent || parent === cur) break;
      if (path.basename(parent).toLowerCase() === 'vehicles') {
        addMount('workspace-vehicles', parent, false);
        addMount('workspace-root', path.dirname(parent), false);
        break;
      }
      cur = parent;
    }
  }

  const detected = await detectBeamngInstallAsync();
  const effectiveGame = beamngFolder || detected.gamePath;
  const userDir = detected.userDir;

  if (userDir && (await isDir(userDir))) {
    if (await isDir(path.join(userDir, 'vehicles'))) {
      addMount('user', userDir, false);
    }
    const unpackedDir = path.join(userDir, 'mods', 'unpacked');
    try {
      for (const ent of await fsp.readdir(unpackedDir, { withFileTypes: true })) {
        const full = path.join(unpackedDir, ent.name);
        if (ent.isDirectory()) addMount('unpacked', full, false);
        else if (ent.isFile() && ent.name.toLowerCase().endsWith('.zip'))
          addMount('modzip', full, true);
      }
    } catch {
      /* no unpacked mods */
    }
    for (const sub of ['mods', path.join('mods', 'repo')]) {
      const mDir = path.join(userDir, sub);
      try {
        for (const ent of await fsp.readdir(mDir, { withFileTypes: true })) {
          if (ent.isFile() && ent.name.toLowerCase().endsWith('.zip')) {
            addMount('modzip', path.join(mDir, ent.name), true);
          }
        }
      } catch {
        /* ignore */
      }
    }
  }

  const commonSource = await resolveCommonSourceAsync(effectiveGame);
  const vehiclesDirs = await resolveVehiclesDirsAsync(effectiveGame, commonSource);
  for (const vDir of vehiclesDirs) {
    addMount('game-dir', vDir, false);
    const vParent = path.dirname(vDir);
    if (vParent !== vDir) addMount('game-root', vParent, false);
    try {
      for (const ent of await fsp.readdir(vDir, { withFileTypes: true })) {
        if (ent.isFile() && ent.name.toLowerCase().endsWith('.zip')) {
          addMount('game-zip', path.join(vDir, ent.name), true);
        }
      }
    } catch {
      /* ignore */
    }
  }

  if (commonSource?.kind === 'zip') {
    addMount('game-zip', commonSource.sourcePath, true);
  } else if (commonSource?.kind === 'folder') {
    addMount('game-dir', commonSource.sourcePath, false);
  }

  return { mounts, commonSource, vehiclesDirs, userDir, gamePath: effectiveGame };
}

function extractDaeMeshNamesQuick(xmlText) {
  const names = [];
  const seen = new Set();
  const push = (n) => {
    const clean = (n || '').trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      names.push(low);
    }
  };
  const nodeRe = /<(?:node|geometry)\b([^>]*)>/gi;
  let m;
  while ((m = nodeRe.exec(xmlText))) {
    const attrs = m[1];
    const name = /\bname=(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const id = /\bid=(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    if (name) push(name[1] || name[2]);
    if (id) push(id[1] || id[2]);
  }
  return names;
}

async function getDaeMeshIndexAsync(resolved) {
  const key = resolved.sourcePath.toLowerCase();
  let stat;
  try {
    stat = await fsp.stat(resolved.sourcePath);
  } catch {
    return new Map();
  }
  const cached = daeMeshIndexCache.get(key);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    daeMeshIndexCache.delete(key);
    daeMeshIndexCache.set(key, cached);
    return cached.map;
  }

  const meshToFiles = new Map();
  const addEntry = (fileId, xmlText) => {
    for (const lowName of extractDaeMeshNamesQuick(xmlText)) {
      let set = meshToFiles.get(lowName);
      if (!set) meshToFiles.set(lowName, (set = new Set()));
      set.add(fileId);
    }
  };

  if (resolved.kind === 'zip') {
    const daes = await readZipEntriesByPredicateAsync(resolved.sourcePath, (_e, low) =>
      low.endsWith('.dae')
    );
    for (const f of daes) {
      addEntry(f.path, f.content);
    }
  } else {
    const walkDaes = async (dir, depth = 0) => {
      if (depth > 5) return;
      let ents;
      try {
        ents = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      await Promise.all(
        ents.map(async (entry) => {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await walkDaes(full, depth + 1);
          } else if (entry.name.toLowerCase().endsWith('.dae')) {
            try {
              addEntry(full, decodeUtf8Clean(await fsp.readFile(full)));
            } catch {
              /* ignore */
            }
          }
        })
      );
    };
    await walkDaes(resolved.sourcePath, 0);
  }

  if (daeMeshIndexCache.size >= MAX_DAE_INDEX_CACHE) {
    const oldest = daeMeshIndexCache.keys().next().value;
    daeMeshIndexCache.delete(oldest);
  }
  daeMeshIndexCache.set(key, { mtimeMs: stat.mtimeMs, size: stat.size, map: meshToFiles });
  return meshToFiles;
}

async function walkFilesAsync(dir, filterFn, depth = 0, maxDepth = 12, out = []) {
  if (depth > maxDepth) return out;
  let ents;
  try {
    ents = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of ents) {
    if (
      entry.name.startsWith('.') ||
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === 'docs' ||
      entry.name === 'jbeam-studio'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkFilesAsync(full, filterFn, depth + 1, maxDepth, out);
    } else if (filterFn(entry.name, full)) {
      out.push(full);
    }
  }
  return out;
}

module.exports = {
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
  resolveVehiclesDirsAsync,
  collectVfsMountsAsync,
  extractDaeMeshNamesQuick,
  getDaeMeshIndexAsync,
  walkFilesAsync
};
