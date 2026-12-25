const path = require('path');
const fs = require('fs');
const { shell } = require('electron');

function resolveWorkspacePath(p) {
  if (!p) return null;
  if (path.isAbsolute(p)) return p;
  // Check relative to cwd
  const cwdCandidate = path.resolve(process.cwd(), p);
  if (fs.existsSync(cwdCandidate)) return cwdCandidate;
  // Check relative to parent directory (useful when cwd is jbeam-studio)
  const parentCandidate = path.resolve(process.cwd(), '..', p);
  if (fs.existsSync(parentCandidate)) return parentCandidate;
  return cwdCandidate;
}

function scanDirectoryTree(dirPath, maxDepth = 10, currentDepth = 0) {
  const resolvedDir = resolveWorkspacePath(dirPath);
  if (currentDepth > maxDepth || !resolvedDir || !fs.existsSync(resolvedDir)) return [];
  try {
    const entries = fs.readdirSync(resolvedDir, { withFileTypes: true });
    const items = [];

    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist')
        continue;

      const fullPath = path.join(resolvedDir, entry.name);
      if (entry.isDirectory()) {
        items.push({
          name: entry.name,
          path: fullPath,
          isDirectory: true,
          children: scanDirectoryTree(fullPath, maxDepth, currentDepth + 1)
        });
      } else {
        const lower = entry.name.toLowerCase();
        const isJBeam = lower.endsWith('.jbeam');
        const isJson = lower.endsWith('.json') || lower.endsWith('.materials.json');
        const isPc = lower.endsWith('.pc');
        const isDae = lower.endsWith('.dae');
        const isImage = /\.(png|jpg|jpeg|svg|dds)$/i.test(entry.name);

        items.push({
          name: entry.name,
          path: fullPath,
          isDirectory: false,
          isJBeam,
          isJson,
          isPc,
          isDae,
          isImage
        });
      }
    }

    // Sort folders first, then JBeam files, then other files
    items.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      if (a.isJBeam && !b.isJBeam) return -1;
      if (!a.isJBeam && b.isJBeam) return 1;
      return a.name.localeCompare(b.name);
    });

    return items;
  } catch (err) {
    console.error(`Error scanning directory ${dirPath}:`, err);
    return [];
  }
}

function registerFileHandlers({ ipcMain, dialog, BrowserWindow, resolveIcon, getMainWindow }) {
  ipcMain.handle('dialog-open-file', async () => {
    if (!getMainWindow()) return { canceled: true };
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Open JBeam File',
      filters: [
        { name: 'BeamNG JBeam Files', extensions: ['jbeam'] },
        { name: 'JSON Files', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] }
      ],
      properties: ['openFile']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const filePath = result.filePaths[0];
    try {
      const content = await fs.promises.readFile(filePath, 'utf-8');
      return {
        canceled: false,
        filePath,
        fileName: path.basename(filePath),
        content
      };
    } catch (err) {
      return { canceled: true, error: err.message };
    }
  });

  ipcMain.handle('dialog-open-dae', async () => {
    if (!getMainWindow()) return { canceled: true };
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Load Visual Mesh Overlay (.dae)',
      filters: [
        { name: 'Collada 3D Digital Asset Exchange', extensions: ['dae'] },
        { name: 'All Files', extensions: ['*'] }
      ],
      properties: ['openFile']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const filePath = result.filePaths[0];
    try {
      const content = await fs.promises.readFile(filePath, 'utf-8');
      return {
        canceled: false,
        filePath,
        fileName: path.basename(filePath),
        content
      };
    } catch (err) {
      return { canceled: true, error: err.message };
    }
  });

  ipcMain.handle('dialog-open-folder', async () => {
    if (!getMainWindow()) return { canceled: true };
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Open Vehicle / Mod Project Folder',
      properties: ['openDirectory']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const folderPath = result.filePaths[0];
    const tree = scanDirectoryTree(folderPath);
    return {
      canceled: false,
      folderPath,
      folderName: path.basename(folderPath),
      files: tree
    };
  });

  ipcMain.handle('workspace-read-tree', async (_event, folderPath) => {
    const resolved = resolveWorkspacePath(folderPath);
    if (!resolved || !fs.existsSync(resolved)) return [];
    return scanDirectoryTree(resolved);
  });

  ipcMain.handle('file-read', async (_event, filePath) => {
    try {
      const resolved = resolveWorkspacePath(filePath);
      if (!resolved || !fs.existsSync(resolved)) {
        return { success: false, error: `File not found: ${filePath}` };
      }
      const content = await fs.promises.readFile(resolved, 'utf-8');
      return { success: true, content, fileName: path.basename(resolved), filePath: resolved };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('file-save-direct', async (_event, { filePath, content }) => {
    try {
      const resolved = resolveWorkspacePath(filePath) || filePath;
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      await fs.promises.writeFile(resolved, content, 'utf-8');
      return { success: true, filePath: resolved, fileName: path.basename(resolved) };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('folder-create-direct', async (_event, { folderPath }) => {
    try {
      const resolved = resolveWorkspacePath(folderPath) || folderPath;
      if (!fs.existsSync(resolved)) {
        fs.mkdirSync(resolved, { recursive: true });
      }
      return { success: true, folderPath: resolved };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('file-rename', async (_event, { oldPath, newName }) => {
    try {
      const oldResolved = resolveWorkspacePath(oldPath) || oldPath;
      if (!oldResolved || !fs.existsSync(oldResolved)) {
        return { success: false, error: 'Source path does not exist' };
      }
      const cleanName = String(newName || '').trim();
      if (!cleanName || /[<>:"/\\|?*]/.test(cleanName)) {
        return { success: false, error: 'Invalid file or folder name' };
      }
      const newResolved = path.join(path.dirname(oldResolved), cleanName);
      if (oldResolved === newResolved) {
        return { success: true, oldPath: oldResolved, newPath: newResolved };
      }
      if (fs.existsSync(newResolved)) {
        return { success: false, error: 'A file or folder with that name already exists' };
      }
      await fs.promises.rename(oldResolved, newResolved);
      return { success: true, oldPath: oldResolved, newPath: newResolved };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('file-delete', async (_event, { targetPath }) => {
    try {
      const resolved = resolveWorkspacePath(targetPath) || targetPath;
      if (!resolved || !fs.existsSync(resolved)) {
        return { success: false, error: 'Target path does not exist' };
      }
      await shell.trashItem(resolved);
      return { success: true, deletedPath: resolved };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('file-copy', async (_event, { srcPath, targetDir }) => {
    try {
      const srcResolved = resolveWorkspacePath(srcPath) || srcPath;
      const dirResolved = resolveWorkspacePath(targetDir) || targetDir;
      if (!srcResolved || !fs.existsSync(srcResolved)) {
        return { success: false, error: 'Source path does not exist' };
      }
      if (!dirResolved || !fs.existsSync(dirResolved)) {
        return { success: false, error: 'Destination folder does not exist' };
      }
      const base = path.basename(srcResolved);
      const ext = path.extname(base);
      const stem = ext ? base.slice(0, -ext.length) : base;
      let destPath = path.join(dirResolved, base);
      let counter = 1;
      while (fs.existsSync(destPath)) {
        const suffix = counter === 1 ? ' copy' : ` copy ${counter}`;
        destPath = path.join(dirResolved, `${stem}${suffix}${ext}`);
        counter++;
      }
      if (destPath === srcResolved || destPath.startsWith(srcResolved + path.sep)) {
        return { success: false, error: 'Cannot copy a folder into itself' };
      }
      await fs.promises.cp(srcResolved, destPath, {
        recursive: true,
        force: false,
        errorOnExist: true
      });
      return { success: true, destPath };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('file-move', async (_event, { srcPath, targetDir }) => {
    try {
      const srcResolved = resolveWorkspacePath(srcPath) || srcPath;
      const dirResolved = resolveWorkspacePath(targetDir) || targetDir;
      if (!srcResolved || !fs.existsSync(srcResolved)) {
        return { success: false, error: 'Source path does not exist' };
      }
      if (!dirResolved || !fs.existsSync(dirResolved)) {
        return { success: false, error: 'Destination folder does not exist' };
      }
      const destPath = path.join(dirResolved, path.basename(srcResolved));
      if (destPath === srcResolved) {
        return { success: true, srcPath: srcResolved, destPath };
      }
      if (destPath.startsWith(srcResolved + path.sep)) {
        return { success: false, error: 'Cannot move a folder into itself' };
      }
      if (fs.existsSync(destPath)) {
        return {
          success: false,
          error: 'A file or folder with that name already exists in the destination'
        };
      }
      await fs.promises.rename(srcResolved, destPath);
      return { success: true, srcPath: srcResolved, destPath };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('dialog-save-file', async (_event, { content, defaultPath }) => {
    if (!getMainWindow()) return { canceled: true };
    const result = await dialog.showSaveDialog(getMainWindow(), {
      title: 'Save JBeam File',
      defaultPath: defaultPath || 'part.jbeam',
      filters: [
        { name: 'BeamNG JBeam Files', extensions: ['jbeam'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    try {
      await fs.promises.writeFile(result.filePath, content, 'utf-8');
      return {
        canceled: false,
        filePath: result.filePath,
        fileName: path.basename(result.filePath)
      };
    } catch (err) {
      return { canceled: true, error: err.message };
    }
  });

  let docsWindow = null;

  ipcMain.handle('app-open-docs', () => {
    if (docsWindow && !docsWindow.isDestroyed()) {
      if (docsWindow.isMinimized()) docsWindow.restore();
      docsWindow.show();
      docsWindow.focus();
      return true;
    }

    const candidates = [
      path.join(path.join(__dirname, '..'), '../public/docs/index.html'),
      path.join(path.join(__dirname, '..'), '../dist/docs/index.html'),
      path.resolve(path.join(__dirname, '..'), '../../docs/index.html')
    ];
    const target = candidates.find((c) => fs.existsSync(c));
    if (target) {
      docsWindow = new BrowserWindow({
        width: 1280,
        height: 850,
        minWidth: 700,
        minHeight: 500,
        frame: false,
        titleBarStyle: 'hidden',
        autoHideMenuBar: true,
        title: 'JBeam.editor Documentation & Reference Manual',
        icon: resolveIcon('logo.ico') || resolveIcon('logo.png'),
        backgroundColor: '#141619',
        webPreferences: {
          preload: path.join(__dirname, '../preload.cjs'),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: false,
          webSecurity: true
        }
      });
      docsWindow.on('maximize', () => {
        if (docsWindow && !docsWindow.isDestroyed()) {
          docsWindow.webContents.send('window-maximized-change', true);
        }
      });
      docsWindow.on('unmaximize', () => {
        if (docsWindow && !docsWindow.isDestroyed()) {
          docsWindow.webContents.send('window-maximized-change', false);
        }
      });
      docsWindow.on('closed', () => {
        docsWindow = null;
      });
      docsWindow.loadFile(target);
      return true;
    }
    return false;
  });

  let partsLibraryWindow = null;
  let lastPartsLibraryQuery = '';

  ipcMain.handle('app-open-parts-library', (_event, opts = {}) => {
    const params = new URLSearchParams({ view: 'parts_library' });
    if (opts?.workspacePath) params.set('workspacePath', String(opts.workspacePath));
    if (opts?.beamngFolder) params.set('beamngFolder', String(opts.beamngFolder));
    if (opts?.viewportBg) params.set('viewportBg', String(opts.viewportBg));
    const queryStr = params.toString();

    if (partsLibraryWindow && !partsLibraryWindow.isDestroyed()) {
      if (partsLibraryWindow.isMinimized()) partsLibraryWindow.restore();
      if (queryStr !== lastPartsLibraryQuery) {
        lastPartsLibraryQuery = queryStr;
        const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
        const indexPath = path.join(__dirname, '../../dist/index.html');
        const isPackaged = require('electron').app.isPackaged;
        if (isPackaged && fs.existsSync(indexPath)) {
          partsLibraryWindow.loadFile(indexPath, { search: queryStr });
        } else {
          partsLibraryWindow.loadURL(`${devServerUrl}/?${queryStr}`).catch(() => {});
        }
      }
      partsLibraryWindow.show();
      partsLibraryWindow.focus();
      return true;
    }

    lastPartsLibraryQuery = queryStr;

    partsLibraryWindow = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 880,
      minHeight: 560,
      frame: false,
      titleBarStyle: 'hidden',
      autoHideMenuBar: true,
      title: 'JBeam.editor — Parts Library',
      icon: resolveIcon('logo.ico') || resolveIcon('logo.png'),
      backgroundColor: '#141619',
      webPreferences: {
        preload: path.join(__dirname, '../preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: true
      }
    });

    partsLibraryWindow.on('maximize', () => {
      if (partsLibraryWindow && !partsLibraryWindow.isDestroyed()) {
        partsLibraryWindow.webContents.send('window-maximized-change', true);
      }
    });
    partsLibraryWindow.on('unmaximize', () => {
      if (partsLibraryWindow && !partsLibraryWindow.isDestroyed()) {
        partsLibraryWindow.webContents.send('window-maximized-change', false);
      }
    });
    partsLibraryWindow.on('closed', () => {
      partsLibraryWindow = null;
    });

    const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    const indexPath = path.join(__dirname, '../../dist/index.html');
    const isPackaged = require('electron').app.isPackaged;
    if (isPackaged && fs.existsSync(indexPath)) {
      partsLibraryWindow.loadFile(indexPath, { search: queryStr });
    } else {
      partsLibraryWindow.loadURL(`${devServerUrl}/?${queryStr}`).catch(() => {
        if (fs.existsSync(indexPath)) {
          partsLibraryWindow.loadFile(indexPath, { search: queryStr });
        }
      });
    }
    return true;
  });
}

module.exports = {
  resolveWorkspacePath,
  scanDirectoryTree,
  registerFileHandlers
};
