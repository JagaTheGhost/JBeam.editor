/**
 * JBeam Studio - Main Process
 * Electron lifecycle, native window management, and secure filesystem IPC handlers
 */
const electron = require('electron');
const app = electron.app;
const BrowserWindow = electron.BrowserWindow;
const ipcMain = electron.ipcMain;
const dialog = electron.dialog;
const shell = electron.shell;

const path = require('path');
const fs = require('fs');
const { registerSimIpc } = require('./simConnectionMain.cjs');
const { registerUpdaterIpc } = require('./updater.cjs');
const { buildApplicationMenu } = require('./menu.cjs');
const { registerFileHandlers } = require('./ipc/fileHandlers.cjs');
const { registerBeamngHandlers } = require('./ipc/beamngHandlers.cjs');

if (!app) {
  console.error('[JBeam Studio] Main process must be executed within Electron.');
  process.exit(1);
}

try {
  app.setName('JBeam.editor');
} catch (e) {}

// Hardware GPU Acceleration & Discrete GPU Priority for CAD / 3D Performance
try {
  app.commandLine.appendSwitch('gpu-preference', '2');
  app.commandLine.appendSwitch('force_high_performance_gpu');
  app.commandLine.appendSwitch('force-high-performance-gpu');
  app.commandLine.appendSwitch('force-discrete-gpu');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
} catch (e) {
  console.warn('[JBeam Studio] Failed to set GPU command-line switches:', e);
}

let mainWindow = null;
const isDev = !app.isPackaged || process.env.NODE_ENV === 'development';
if (isDev) {
  process.env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true';
}

function resolveIcon(filename) {
  const candidates = [
    path.join(__dirname, '..', 'public', 'icons', filename),
    path.join(__dirname, '..', 'icons', filename),
    path.join(__dirname, '..', 'dist', 'icons', filename),
    path.join(__dirname, '..', filename)
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

let ipcRegistered = false;
function registerAllIpc() {
  if (ipcRegistered) return;
  ipcRegistered = true;

  // Window Controls (supporting both main and detached/child windows)
  ipcMain.on('window-minimize', (event) => {
    const targetWin =
      (event?.sender ? BrowserWindow.fromWebContents(event.sender) : null) || mainWindow;
    if (targetWin && !targetWin.isDestroyed()) targetWin.minimize();
  });
  ipcMain.on('window-maximize', (event) => {
    const targetWin =
      (event?.sender ? BrowserWindow.fromWebContents(event.sender) : null) || mainWindow;
    if (targetWin && !targetWin.isDestroyed()) {
      if (targetWin.isMaximized()) targetWin.unmaximize();
      else targetWin.maximize();
    }
  });
  ipcMain.on('window-close', (event) => {
    const targetWin =
      (event?.sender ? BrowserWindow.fromWebContents(event.sender) : null) || mainWindow;
    if (targetWin && !targetWin.isDestroyed()) targetWin.close();
  });
  ipcMain.handle('window-is-maximized', (event) => {
    const targetWin =
      (event?.sender ? BrowserWindow.fromWebContents(event.sender) : null) || mainWindow;
    return targetWin && !targetWin.isDestroyed() ? targetWin.isMaximized() : false;
  });

  registerFileHandlers({
    ipcMain,
    dialog,
    BrowserWindow,
    resolveIcon,
    getMainWindow: () => mainWindow
  });

  registerBeamngHandlers({
    ipcMain,
    dialog,
    getMainWindow: () => mainWindow
  });

  // Register BeamNG.drive Live Simulation Socket Connection IPC
  registerSimIpc(ipcMain, () => mainWindow);

  // Register In-App Auto-Update Checker IPC
  registerUpdaterIpc(ipcMain, () => mainWindow);
}

function createWindow() {
  const mainIcon = resolveIcon('logo.ico') || resolveIcon('logo.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 640,
    title: 'JBeam.editor',
    icon: mainIcon,
    backgroundColor: '#1e2127',
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      devTools: !app.isPackaged
    }
  });

  try {
    mainWindow.setIcon(mainIcon);
  } catch (e) {}

  buildApplicationMenu(mainWindow, resolveIcon);
  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAutoHideMenuBar(true);

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-maximized-change', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-maximized-change', false);
    }
  });

  // Support Detached / Pop-out Windows and External Documentation Windows
  const detachedIcon =
    resolveIcon('detached-logo.ico') ||
    resolveIcon('detached-logo.png') ||
    resolveIcon('detached logo.ico');
  const docIcon = resolveIcon('logo.ico') || resolveIcon('logo.png') || detachedIcon;
  let detachedViewportWindow = null;
  let externalDocsWindow = null;

  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // 1. Detached 3D Viewport Popout (Internal React window with custom dark titlebar)
    const isDetachedViewport =
      url.includes('viewport-detached') || (frameName && frameName.includes('Viewport'));
    if (isDetachedViewport) {
      if (detachedViewportWindow && !detachedViewportWindow.isDestroyed()) {
        if (detachedViewportWindow.isMinimized()) detachedViewportWindow.restore();
        detachedViewportWindow.show();
        detachedViewportWindow.focus();
        return { action: 'deny' };
      }
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1280,
          height: 850,
          minWidth: 500,
          minHeight: 400,
          backgroundColor: '#1e2127',
          frame: false,
          titleBarStyle: 'hidden',
          autoHideMenuBar: true,
          title: 'JBeam.editor — 3D Viewport',
          icon: detachedIcon,
          webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            webSecurity: true,
            devTools: !app.isPackaged
          }
        }
      };
    }

    // 2. External Documentation & Web Windows: Native header controls (Minimize, Maximize, Close)
    if (externalDocsWindow && !externalDocsWindow.isDestroyed()) {
      if (externalDocsWindow.isMinimized()) externalDocsWindow.restore();
      externalDocsWindow.show();
      externalDocsWindow.focus();
      if (url && externalDocsWindow.webContents.getURL() !== url) {
        externalDocsWindow.loadURL(url);
      }
      return { action: 'deny' };
    }

    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 1200,
        height: 850,
        minWidth: 600,
        minHeight: 450,
        frame: true, // Native Windows header with minimize, maximize, and close controls
        titleBarStyle: 'default',
        autoHideMenuBar: true,
        backgroundColor: '#FFFFFF',
        title: 'BeamNG Modding Documentation — JBeam.editor',
        icon: docIcon,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          devTools: !app.isPackaged
        }
      }
    };
  });

  // Guarantee child window icon, lifecycle, and title configuration
  mainWindow.webContents.on('did-create-window', (childWindow, details) => {
    try {
      const frameName = details?.frameName || '';
      const childUrl = details?.url || '';
      const isDetachedViewport =
        childUrl.includes('viewport-detached') || frameName.includes('Viewport');

      if (isDetachedViewport) {
        detachedViewportWindow = childWindow;
        childWindow.on('closed', () => {
          if (detachedViewportWindow === childWindow) detachedViewportWindow = null;
        });
        childWindow.setIcon(detachedIcon);
        childWindow.setTitle('JBeam.editor — 3D Viewport');

        // When detached window closes, immediately reattach in main window
        childWindow.on('close', () => {
          try {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('detached-viewport-closed');
            }
          } catch (e) {}
        });

        // Enable F12 and F5 inside detached window
        childWindow.webContents.on('before-input-event', (event, input) => {
          if (input.type === 'keyDown') {
            if (
              !app.isPackaged &&
              (input.key === 'F12' ||
                (input.control && input.shift && input.key.toLowerCase() === 'i'))
            ) {
              childWindow.webContents.toggleDevTools();
              event.preventDefault();
            }
            if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
              childWindow.reload();
              event.preventDefault();
            }
          }
        });
      } else {
        // Documentation / External Windows
        externalDocsWindow = childWindow;
        childWindow.on('closed', () => {
          if (externalDocsWindow === childWindow) externalDocsWindow = null;
        });
        childWindow.setIcon(docIcon);
        // Let the page title appear naturally alongside JBeam.editor
        childWindow.on('page-title-updated', (event, title) => {
          if (title && !title.includes('JBeam.editor')) {
            childWindow.setTitle(`${title} — JBeam.editor`);
            event.preventDefault();
          }
        });
      }
    } catch (err) {
      console.warn('[JBeam.editor] Failed to configure child window:', err);
    }
  });

  // Enable F12/Ctrl+Shift+I to toggle DevTools (in dev only), and F5 to reload
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (
        !app.isPackaged &&
        (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i'))
      ) {
        mainWindow.webContents.toggleDevTools();
        event.preventDefault();
      }
      if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
        mainWindow.reload();
        event.preventDefault();
      }
    }
  });

  registerAllIpc();

  // Forward renderer console messages to terminal for instant debugging
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    const levelStr = level === 3 ? 'ERROR' : level === 2 ? 'WARN' : 'INFO';
    if (level >= 1) {
      console.log(`[Renderer ${levelStr}] ${message}`);
    }
  });

  const indexPath = path.join(__dirname, '../dist/index.html');
  const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

  // Fallback to local built dist if navigation to dev server fails
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.warn(
      `[JBeam Studio] Failed to load ${validatedURL} (${errorDescription}). Loading local production dist...`
    );
    if (
      fs.existsSync(indexPath) &&
      (!validatedURL || validatedURL.includes('5173') || validatedURL.startsWith('chrome-error'))
    ) {
      mainWindow.loadFile(indexPath);
    }
  });

  // Fast probe to detect if Vite dev server is currently running
  const http = require('http');
  const probeDevServer = () => {
    return new Promise((resolve) => {
      const req = http.get(devServerUrl, (res) => {
        resolve(true);
      });
      req.on('error', () => {
        resolve(false);
      });
      req.setTimeout(250, () => {
        req.destroy();
        resolve(false);
      });
    });
  };

  (async () => {
    if (process.env.ELECTRON_LOAD_DIST) {
      mainWindow.loadFile(indexPath);
      return;
    }

    const isDevServerAlive = await probeDevServer();
    if (isDevServerAlive) {
      console.log('[JBeam Studio] Connected to live Vite dev server at ' + devServerUrl);
      mainWindow.loadURL(devServerUrl);
    } else {
      console.log(
        '[JBeam Studio] Vite dev server not detected. Loading local production bundle (dist/index.html)...'
      );
      if (fs.existsSync(indexPath)) {
        mainWindow.loadFile(indexPath);
      } else {
        mainWindow.loadURL(devServerUrl).catch(() => {});
      }
    }
  })();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(createWindow);

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}
