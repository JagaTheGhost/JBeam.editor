/**
 * Infrastructure boundary for Electron IPC filesystem & browser File System Access fallbacks.
 * Preserves window.jbeamAPI contracts and provides a clean platform abstraction.
 */

export function getElectronAPI() {
  if (typeof window !== 'undefined' && window.jbeamAPI?.isElectron) {
    return window.jbeamAPI;
  }
  return null;
}

export function isElectronEnvironment() {
  return Boolean(getElectronAPI());
}

export async function readFileContent(filePath) {
  const api = getElectronAPI();
  if (!api) {
    return { canceled: true, error: 'Electron filesystem API unavailable' };
  }
  return api.readFile(filePath);
}

export async function saveFileDirect(filePath, content) {
  const api = getElectronAPI();
  if (!api) {
    return { canceled: true, error: 'Electron filesystem API unavailable' };
  }
  return api.saveDirectFile(filePath, content);
}

export async function saveFileWithDialog(content, defaultPath) {
  const api = getElectronAPI();
  if (api) {
    return api.saveFileDialog(content, defaultPath);
  }
  // Browser download fallback
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    return { canceled: true };
  }
  const fileName = defaultPath ? String(defaultPath).split(/[/\\]/).pop() : 'untitled.jbeam';
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { canceled: false, filePath: fileName, fileName };
}

export async function openFileWithDialog() {
  const api = getElectronAPI();
  if (api) {
    return api.openFileDialog();
  }
  if (typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function') {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: 'JBeam Files', accept: { 'application/json': ['.jbeam', '.json'] } }]
      });
      const file = await handle.getFile();
      const content = await file.text();
      return { canceled: false, filePath: file.name, fileName: file.name, content };
    } catch (err) {
      if (err?.name === 'AbortError') return { canceled: true };
      throw err;
    }
  }
  return { canceled: true, fallbackRequired: true };
}

export async function openDaeWithDialog() {
  const api = getElectronAPI();
  if (api) {
    return api.openDaeDialog();
  }
  return { canceled: true, fallbackRequired: true };
}

export async function openFolderWithDialog() {
  const api = getElectronAPI();
  if (api) {
    return api.openFolderDialog();
  }
  return { canceled: true, fallbackRequired: true };
}

export async function readWorkspaceTree(folderPath) {
  const api = getElectronAPI();
  if (!api) return null;
  return api.readWorkspaceTree(folderPath);
}

export async function scanVehicleWorkspace(folderPath) {
  const api = getElectronAPI();
  if (!api) return null;
  return api.scanVehicle(folderPath);
}
