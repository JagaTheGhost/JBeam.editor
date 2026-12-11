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
    return { success: false, canceled: true, error: 'Electron filesystem API unavailable' };
  }
  return api.readFile(filePath);
}

export async function saveFileDirect(filePath, content) {
  const api = getElectronAPI();
  if (!api) {
    return { success: false, canceled: true, error: 'Electron filesystem API unavailable' };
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
