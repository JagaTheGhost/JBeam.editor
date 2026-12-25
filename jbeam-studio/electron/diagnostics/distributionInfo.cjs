/**
 * JBeam.editor - Distribution & Runtime Environment Info
 * Safely identifies distribution channel (Microsoft Store MSIX, GitHub Release, or Dev)
 * and collects non-sensitive runtime metadata for diagnostics.
 */
const os = require('os');

function detectDistributionChannel({
  app,
  execPath = process.execPath,
  windowsStore = process.windowsStore
} = {}) {
  try {
    if (windowsStore) {
      return 'microsoft-store';
    }
    if (typeof execPath === 'string' && execPath.toLowerCase().includes('\\windowsapps\\')) {
      return 'microsoft-store';
    }
    if (app && app.isPackaged) {
      return 'github-release';
    }
    if (app && !app.isPackaged) {
      return 'development';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

function getDiagnosticContext({ app } = {}) {
  let appVersion = 'unknown';
  try {
    appVersion = app && typeof app.getVersion === 'function' ? app.getVersion() : 'unknown';
  } catch {
    appVersion = 'unknown';
  }

  return {
    appVersion,
    distributionChannel: detectDistributionChannel({ app }),
    electronVersion: process.versions?.electron || 'unknown',
    chromiumVersion: process.versions?.chrome || 'unknown',
    nodeVersion: process.versions?.node || 'unknown',
    platform: process.platform,
    osRelease: os.release(),
    arch: process.arch
  };
}

module.exports = {
  detectDistributionChannel,
  getDiagnosticContext
};
