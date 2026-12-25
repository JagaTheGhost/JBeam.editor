/**
 * JBeam Studio - Preload Bridge
 * Secure IPC context bridge exposing native filesystem and window management to React UI
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jbeamAPI', {
  isElectron: true,
  platform: process.platform,
  getGpuInfo: () => ipcRenderer.invoke('app-get-gpu-info'),
  relaunchApp: () => ipcRenderer.invoke('app-relaunch'),

  // Window Controls
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  confirmClose: () => ipcRenderer.send('app-confirm-close'),
  onCloseRequested: (callback) => {
    const sub = () => callback();
    ipcRenderer.on('app-close-requested', sub);
    return () => ipcRenderer.removeListener('app-close-requested', sub);
  },
  isWindowMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  onWindowMaximizedChange: (callback) => {
    const sub = (event, isMax) => callback(isMax);
    ipcRenderer.on('window-maximized-change', sub);
    return () => ipcRenderer.removeListener('window-maximized-change', sub);
  },

  // Native File Operations
  openFileDialog: () => ipcRenderer.invoke('dialog-open-file'),
  openDaeDialog: () => ipcRenderer.invoke('dialog-open-dae'),
  openFolderDialog: () => ipcRenderer.invoke('dialog-open-folder'),
  saveFileDialog: (content, defaultPath) =>
    ipcRenderer.invoke('dialog-save-file', { content, defaultPath }),
  saveDirectFile: (filePath, content) =>
    ipcRenderer.invoke('file-save-direct', { filePath, content }),
  createDirectFolder: (folderPath) => ipcRenderer.invoke('folder-create-direct', { folderPath }),
  renameFile: (oldPath, newName) => ipcRenderer.invoke('file-rename', { oldPath, newName }),
  deleteFile: (targetPath) => ipcRenderer.invoke('file-delete', { targetPath }),
  copyFile: (srcPath, targetDir) => ipcRenderer.invoke('file-copy', { srcPath, targetDir }),
  moveFile: (srcPath, targetDir) => ipcRenderer.invoke('file-move', { srcPath, targetDir }),
  readFile: (filePath) => ipcRenderer.invoke('file-read', filePath),
  readWorkspaceTree: (folderPath) => ipcRenderer.invoke('workspace-read-tree', folderPath),
  readDirectory: (folderPath) => ipcRenderer.invoke('workspace-read-tree', folderPath),
  scanVehicle: (folderPath) => ipcRenderer.invoke('workspace-scan-vehicle', folderPath),
  pickBeamngFolder: () => ipcRenderer.invoke('beamng-pick-folder'),
  detectBeamngInstall: () => ipcRenderer.invoke('beamng-detect-install'),
  readBeamngGameLog: () => ipcRenderer.invoke('beamng-read-game-log'),
  scanBeamngCommon: (gameOrCommonPath) =>
    ipcRenderer.invoke('beamng-scan-common', gameOrCommonPath),
  readBeamngCommonFiles: (gameOrCommonPath, targetPaths) =>
    ipcRenderer.invoke('beamng-read-common-files', gameOrCommonPath, targetPaths),
  readBeamngCommonDaesExact: (gameOrCommonPath, targetDirs, neededMeshNames) =>
    ipcRenderer.invoke(
      'beamng-read-common-daes-exact',
      gameOrCommonPath,
      targetDirs,
      neededMeshNames
    ),
  readWorkspaceMaterials: (workspacePath, beamngFolder) =>
    ipcRenderer.invoke('workspace-read-materials', workspacePath, beamngFolder),
  resolveBeamngAsset: (candidates, workspacePath, beamngFolder) =>
    ipcRenderer.invoke('beamng-resolve-asset', candidates, workspacePath, beamngFolder),
  createVehicleProject: (payload) => ipcRenderer.invoke('workspace-create-vehicle', payload),

  // Parts Library IPC Bridge
  scanPartsLibraryCatalog: (beamngFolder, options) =>
    ipcRenderer.invoke('parts-library-scan-catalog', beamngFolder, options),
  indexPartsLibraryVehicleParts: (payload) =>
    ipcRenderer.invoke('parts-library-index-vehicle-parts', payload),
  indexAllPartsLibraryParts: (vehicles) =>
    ipcRenderer.invoke('parts-library-index-all-parts', vehicles),
  readPartsLibraryImage: (payload) => ipcRenderer.invoke('parts-library-read-image', payload),
  loadPartsLibraryPart: (payload) => ipcRenderer.invoke('parts-library-load-part', payload),
  getPartsLibraryThumbnail: (partId) => ipcRenderer.invoke('parts-library-get-thumbnail', partId),
  savePartsLibraryThumbnail: (partId, dataUrl) =>
    ipcRenderer.invoke('parts-library-save-thumbnail', partId, dataUrl),
  savePartsLibraryTexture: (payload) =>
    ipcRenderer.invoke('parts-library-save-texture', payload),
  readBeamngUiIcons: (payload) => ipcRenderer.invoke('beamng-read-ui-icons', payload),

  // BeamNG Live Simulation Socket Bridge
  simConnect: () => ipcRenderer.invoke('sim-connect'),
  simDisconnect: () => ipcRenderer.invoke('sim-disconnect'),
  simReloadVehicle: () => ipcRenderer.invoke('sim-reload-vehicle'),
  simSelectNodes: (nodes) => ipcRenderer.invoke('sim-select-nodes', nodes),
  simGetStatus: () => ipcRenderer.invoke('sim-get-status'),
  simSync: () => ipcRenderer.invoke('sim-sync'),
  onSimStatusChange: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('sim-status-change', subscription);
    return () => ipcRenderer.removeListener('sim-status-change', subscription);
  },

  // In-App Auto-Update Bridge
  checkForUpdates: (repo) => ipcRenderer.invoke('app-check-for-updates', repo),
  downloadUpdate: (payload) => ipcRenderer.invoke('app-download-update', payload),
  installUpdate: (payload) => ipcRenderer.invoke('app-install-update', payload),
  openExternalUrl: (url) => ipcRenderer.invoke('app-open-external', url),
  openDocs: () => ipcRenderer.invoke('app-open-docs'),
  openPartsLibrary: (opts) => ipcRenderer.invoke('app-open-parts-library', opts),

  // Centralized Diagnostics Bridge (validated, no filesystem exposure)
  diagnostics: {
    log: (payload) => ipcRenderer.invoke('diagnostics-log', payload),
    getRecentLogs: (limit) => ipcRenderer.invoke('diagnostics-get-recent', limit),
    getContext: () => ipcRenderer.invoke('diagnostics-get-context'),
    getHardwareSpecs: () => ipcRenderer.invoke('diagnostics-get-hardware-specs'),
    exportLogs: () => ipcRenderer.invoke('diagnostics-export-logs'),
    getIncidents: () => ipcRenderer.invoke('diagnostics-get-incidents'),
    getRecoveryIncident: () => ipcRenderer.invoke('diagnostics-get-recovery'),
    dismissRecoveryIncident: (incidentId) =>
      ipcRenderer.invoke('diagnostics-dismiss-recovery', incidentId),
    sendHeartbeat: (payload) => ipcRenderer.invoke('diagnostics-heartbeat', payload),
    getStorageStats: () => ipcRenderer.invoke('diagnostics-get-storage-stats'),
    clearLogs: () => ipcRenderer.invoke('diagnostics-clear-logs'),
    clearCrashDumps: () => ipcRenderer.invoke('diagnostics-clear-crash-dumps'),
    clearIncidents: (payload) => ipcRenderer.invoke('diagnostics-clear-incidents', payload),
    updateRetention: (payload) => ipcRenderer.invoke('diagnostics-update-retention', payload)
  },

  // Versioned Legal Acceptance Bridge
  legal: {
    getStatus: () => ipcRenderer.invoke('legal-get-status'),
    accept: (payload) => ipcRenderer.invoke('legal-accept', payload),
    exitApp: () => ipcRenderer.invoke('legal-quit')
  },

  // Feedback Store & Safe Remote Submission Bridge (no secrets exposed)
  feedback: {
    loadDraft: () => ipcRenderer.invoke('feedback-load-draft'),
    saveDraft: (draft) => ipcRenderer.invoke('feedback-save-draft', draft),
    clearDraft: () => ipcRenderer.invoke('feedback-clear-draft'),
    getReports: () => ipcRenderer.invoke('feedback-get-reports'),
    saveReport: (report) => ipcRenderer.invoke('feedback-save-report', report),
    deleteReport: (id) => ipcRenderer.invoke('feedback-delete-report', id),
    clearReports: (payload) => ipcRenderer.invoke('feedback-clear-reports', payload),
    preflight: (payload) => ipcRenderer.invoke('feedback-preflight', payload),
    submitReport: (payload) => ipcRenderer.invoke('feedback-submit-report', payload),
    getIssueStatus: (payload) => ipcRenderer.invoke('feedback-get-issue-status', payload)
  },
  onUpdateAvailable: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('app-update-available', subscription);
    return () => ipcRenderer.removeListener('app-update-available', subscription);
  },
  onUpdateProgress: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('app-update-progress', subscription);
    return () => ipcRenderer.removeListener('app-update-progress', subscription);
  },

  // Native Menu Event Handlers
  onMenuAction: (channel, callback) => {
    const validChannels = [
      'menu-new-file',
      'menu-new-vehicle',
      'menu-open-file',
      'menu-open-folder',
      'menu-close-folder',
      'menu-load-dae',
      'menu-unload-dae',
      'menu-save',
      'menu-save-as',
      'menu-toggle-left-sidebar',
      'menu-toggle-right-sidebar',
      'menu-toggle-bottom-panel',
      'menu-set-layout',
      'menu-set-viewport-source',
      'detached-viewport-closed'
    ];
    if (validChannels.includes(channel)) {
      const subscription = (event, ...args) => callback(...args);
      ipcRenderer.on(channel, subscription);
      return () => ipcRenderer.removeListener(channel, subscription);
    }
  }
});
