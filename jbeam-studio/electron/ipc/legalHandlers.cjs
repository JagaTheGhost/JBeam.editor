/**
 * JBeam.editor - Legal Acceptance & Application Exit IPC Handlers
 * Validates renderer acceptance payloads and delegates persistence to LegalConsentStore.
 */
function registerLegalHandlers({ ipcMain, app, legalConsentStore }) {
  ipcMain.handle('legal-get-status', async () => {
    try {
      if (!legalConsentStore) {
        return {
          ok: false,
          requiresAcceptance: true,
          requiresTerms: true,
          requiresPrivacy: true,
          error: 'Legal consent store unavailable.'
        };
      }
      return legalConsentStore.getStatus();
    } catch (err) {
      return {
        ok: false,
        requiresAcceptance: true,
        requiresTerms: true,
        requiresPrivacy: true,
        error: err?.message || 'Failed to read legal acceptance status.'
      };
    }
  });

  ipcMain.handle('legal-accept', async (_event, payload) => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: 'Invalid acceptance payload.' };
    }
    if (!legalConsentStore) {
      return { ok: false, error: 'Legal consent store unavailable.' };
    }
    return legalConsentStore.accept({
      termsAccepted: payload.termsAccepted === true,
      privacyAccepted: payload.privacyAccepted === true
    });
  });

  ipcMain.handle('legal-quit', async () => {
    if (app && typeof app.quit === 'function') {
      app.quit();
      return { ok: true };
    }
    return { ok: false };
  });
}

module.exports = {
  registerLegalHandlers
};
