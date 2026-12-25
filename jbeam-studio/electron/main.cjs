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
const screen = electron.screen;
const { execFile } = require('child_process');
const { registerSimIpc } = require('./simConnectionMain.cjs');
const { registerUpdaterIpc } = require('./updater.cjs');
const { buildApplicationMenu } = require('./menu.cjs');
const { registerFileHandlers } = require('./ipc/fileHandlers.cjs');
const { registerBeamngHandlers } = require('./ipc/beamngHandlers.cjs');
const { registerDiagnosticsHandlers } = require('./ipc/diagnosticsHandlers.cjs');
const { registerLegalHandlers } = require('./ipc/legalHandlers.cjs');
const { sharedLogger } = require('./diagnostics/logger.cjs');
const { sharedFeedbackStore } = require('./diagnostics/feedbackStore.cjs');
const { sharedCrashMonitor } = require('./diagnostics/crashAndHangMonitor.cjs');
const { sharedLegalConsentStore } = require('./legal/legalConsentStore.cjs');
const { detectDistributionChannel } = require('./diagnostics/distributionInfo.cjs');

if (!app) {
  console.error('[JBeam Studio] Main process must be executed within Electron.');
  process.exit(1);
}

try {
  app.setName('JBeam.editor');
} catch (e) {}

// Initialize centralized diagnostic logger under MSIX-safe userData/logs
try {
  sharedLogger.init({
    logDir: path.join(app.getPath('userData'), 'logs'),
    appVersion: typeof app.getVersion === 'function' ? app.getVersion() : 'unknown',
    distributionChannel: detectDistributionChannel({ app })
  });
  sharedFeedbackStore.init({
    storeDir: path.join(app.getPath('userData'), 'feedback')
  });
  sharedLegalConsentStore.init({
    storeDir: app.getPath('userData'),
    appVersion: typeof app.getVersion === 'function' ? app.getVersion() : '0.6.0'
  });
  sharedCrashMonitor.init({
    app,
    crashReporter: electron.crashReporter,
    userDataDir: app.getPath('userData'),
    appVersion: typeof app.getVersion === 'function' ? app.getVersion() : 'unknown',
    distributionChannel: detectDistributionChannel({ app }),
    logger: sharedLogger
  });
  sharedLogger.info('main', 'Application main process starting', {
    category: 'lifecycle'
  });
} catch (e) {}

// Capture uncaught exceptions & unhandled rejections in main process
process.on('uncaughtException', (err) => {
  sharedLogger.fatal('main', err?.message || 'Uncaught exception in main process', {
    category: 'uncaught-exception',
    stack: err?.stack
  });
});

process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : null;
  sharedLogger.error('main', err?.message || String(reason || 'Unhandled promise rejection'), {
    category: 'unhandled-rejection',
    stack: err?.stack
  });
});

// Hardware GPU Acceleration & Discrete GPU Priority for CAD / 3D Performance
try {
  if (process.platform === 'win32') {
    app.commandLine.appendSwitch('use-angle', 'd3d11');
    // Ensure Windows DXGI routes electron.exe / JBeam.editor.exe to the Discrete (High Performance) GPU
    execFile(
      'reg.exe',
      [
        'add',
        'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences',
        '/v',
        process.execPath,
        '/t',
        'REG_SZ',
        '/d',
        'GpuPreference=2;',
        '/f'
      ],
      { windowsHide: true },
      () => {}
    );
  }
  app.commandLine.appendSwitch('force_high_performance_gpu');
  app.commandLine.appendSwitch('force-high-performance-gpu');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
} catch (e) {
  console.warn('[JBeam Studio] Failed to set GPU command-line switches:', e);
}

let mainWindow = null;
let allowMainWindowClose = false;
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

  ipcMain.handle('app-get-gpu-info', async () => {
    try {
      const info = await app.getGPUInfo('basic');
      return { ok: true, gpuDevice: info?.gpuDevice || [] };
    } catch (err) {
      return { ok: false, gpuDevice: [], error: err.message };
    }
  });

  ipcMain.handle('app-relaunch', async () => {
    allowMainWindowClose = true;
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });

  ipcMain.on('app-confirm-close', () => {
    allowMainWindowClose = true;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
  });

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

  // Register Centralized Diagnostics IPC
  registerDiagnosticsHandlers({
    ipcMain,
    dialog,
    app,
    logger: sharedLogger,
    feedbackStore: sharedFeedbackStore,
    crashMonitor: sharedCrashMonitor,
    getMainWindow: () => mainWindow
  });

  // Register Versioned Legal Acceptance IPC
  registerLegalHandlers({
    ipcMain,
    app,
    legalConsentStore: sharedLegalConsentStore
  });
}

function createWindow() {
  allowMainWindowClose = false;
  const mainIcon = resolveIcon('logo.ico') || resolveIcon('logo.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 640,
    title: 'JBeam.editor',
    icon: mainIcon,
    backgroundColor: '#171b22',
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

  sharedCrashMonitor.attachWindowMonitors(mainWindow, 'main');
  sharedCrashMonitor.startHeartbeatMonitor();

  // Support Detached / Pop-out Windows and External Documentation Windows
  const detachedIcon =
    resolveIcon('detached-logo.ico') ||
    resolveIcon('detached-logo.png') ||
    resolveIcon('detached logo.ico');
  const docIcon = resolveIcon('logo.ico') || resolveIcon('logo.png') || detachedIcon;
  let detachedViewportWindow = null;
  let externalDocsWindow = null;

  const detachedBoundsFile = path.join(app.getPath('userData'), 'detached-viewport-bounds.json');

  const loadDetachedBounds = () => {
    const defaults = { width: 1280, height: 850, isMaximized: false };
    try {
      if (!fs.existsSync(detachedBoundsFile)) return defaults;
      const raw = JSON.parse(fs.readFileSync(detachedBoundsFile, 'utf8'));
      const width = Number.isFinite(raw?.width) ? Math.max(500, raw.width) : defaults.width;
      const height = Number.isFinite(raw?.height) ? Math.max(400, raw.height) : defaults.height;
      const isMaximized = Boolean(raw?.isMaximized);
      if (Number.isFinite(raw?.x) && Number.isFinite(raw?.y)) {
        const displays = screen.getAllDisplays();
        const isVisibleOnDisplay = displays.some((d) => {
          const b = d.workArea;
          return (
            raw.x < b.x + b.width - 60 &&
            raw.x + width > b.x + 60 &&
            raw.y < b.y + b.height - 60 &&
            raw.y + height > b.y + 60
          );
        });
        if (isVisibleOnDisplay) {
          return { x: raw.x, y: raw.y, width, height, isMaximized };
        }
      }
      return { width, height, isMaximized };
    } catch (e) {
      return defaults;
    }
  };

  const saveDetachedBounds = (win) => {
    try {
      if (!win || win.isDestroyed()) return;
      const isMaximized = win.isMaximized();
      const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
      fs.writeFileSync(
        detachedBoundsFile,
        JSON.stringify({
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          isMaximized
        }),
        'utf8'
      );
    } catch (e) {}
  };

  mainWindow.on('close', () => {
    try {
      if (detachedViewportWindow && !detachedViewportWindow.isDestroyed()) {
        saveDetachedBounds(detachedViewportWindow);
        detachedViewportWindow.close();
      }
    } catch (e) {}
  });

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
      const savedBounds = loadDetachedBounds();
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          ...(Number.isFinite(savedBounds.x) && Number.isFinite(savedBounds.y)
            ? { x: savedBounds.x, y: savedBounds.y }
            : {}),
          width: savedBounds.width,
          height: savedBounds.height,
          minWidth: 500,
          minHeight: 400,
          backgroundColor: '#171b22',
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
        const initialBounds = loadDetachedBounds();
        if (initialBounds.isMaximized) {
          childWindow.maximize();
        }
        childWindow.on('maximize', () => {
          if (!childWindow.isDestroyed()) {
            childWindow.webContents.send('window-maximized-change', true);
          }
        });
        childWindow.on('unmaximize', () => {
          if (!childWindow.isDestroyed()) {
            childWindow.webContents.send('window-maximized-change', false);
          }
        });
        childWindow.on('moved', () => saveDetachedBounds(childWindow));
        childWindow.on('resized', () => saveDetachedBounds(childWindow));
        childWindow.on('closed', () => {
          if (detachedViewportWindow === childWindow) detachedViewportWindow = null;
        });
        childWindow.setIcon(detachedIcon);
        childWindow.setTitle('JBeam.editor — 3D Viewport');

        // When detached window closes, save bounds & immediately reattach in main window
        childWindow.on('close', () => {
          saveDetachedBounds(childWindow);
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
            if (input.key === 'F5') {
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
      if (input.key === 'F5') {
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
    if (level === 3 && typeof message === 'string' && !message.includes('ResizeObserver loop')) {
      sharedLogger.error('renderer', message, {
        category: 'console-error',
        context: { line, sourceId: sourceId ? path.basename(sourceId) : undefined }
      });
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    sharedLogger.fatal('renderer', `Renderer process gone: ${details?.reason || 'unknown'}`, {
      category: 'render-process-gone',
      context: { reason: details?.reason, exitCode: details?.exitCode }
    });
  });

  const indexPath = path.join(__dirname, '../dist/index.html');
  const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

  // Fallback to local built dist if navigation to dev server fails
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    sharedLogger.warn('main', `Failed to load URL: ${errorDescription}`, {
      category: 'did-fail-load',
      context: { errorCode, validatedURL }
    });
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

  mainWindow.on('close', (event) => {
    if (
      !allowMainWindowClose &&
      mainWindow &&
      !mainWindow.isDestroyed() &&
      !mainWindow.webContents.isDestroyed() &&
      !mainWindow.webContents.isLoading()
    ) {
      event.preventDefault();
      mainWindow.webContents.send('app-close-requested');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    for (const win of BrowserWindow.getAllWindows()) {
      if (win && !win.isDestroyed()) {
        try {
          win.close();
        } catch {
          /* ignore */
        }
      }
    }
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

  app.on('before-quit', () => {
    sharedCrashMonitor.markCleanShutdown();
  });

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
