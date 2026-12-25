import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getLegalConsentStatus,
  acceptLegalTerms,
  exitApplication
} from '../src/features/legal/legalConsentService.js';
import {
  LEGAL_DOCUMENTS,
  BETA_STATUS_LABEL,
  BETA_DISCLOSURE_TEXT,
  getLegalDocument
} from '../src/features/legal/legalDocuments.js';
import { LegalTermsModal } from '../src/features/legal/LegalTermsModal.jsx';
import { LegalDocumentModal } from '../src/features/legal/LegalDocumentModal.jsx';
import { AboutModal } from '../src/features/legal/AboutModal.jsx';
import { SettingsCategoryPanels } from '../src/components/settings/SettingsCategoryPanels.jsx';
import { DEFAULT_APP_SETTINGS } from '../src/utils/appSettings.js';
import legalVersions from '../shared/legalVersions.json';

const require = createRequire(import.meta.url);
const {
  LegalConsentStore,
  LEGAL_SCHEMA_VERSION,
  CURRENT_TERMS_VERSION,
  CURRENT_PRIVACY_VERSION
} = require('../electron/legal/legalConsentStore.cjs');
const { registerLegalHandlers } = require('../electron/ipc/legalHandlers.cjs');

describe('Phase L3: Versioned Legal Acceptance & In-App Legal Integration', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jbeam-legal-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors on Windows
    }
  });

  it('1-2. fresh installation and missing acceptance record require acceptance', () => {
    const store = new LegalConsentStore({ storeDir: tempDir, appVersion: '0.6.0' });
    const status = store.getStatus();
    expect(status.ok).toBe(true);
    expect(status.requiresAcceptance).toBe(true);
    expect(status.requiresTerms).toBe(true);
    expect(status.requiresPrivacy).toBe(true);
    expect(status.record).toBeNull();
  });

  it('3-4. requires both acceptance controls and saves correct versions', async () => {
    const store = new LegalConsentStore({ storeDir: tempDir, appVersion: '0.6.0' });
    const handlers = new Map();
    registerLegalHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      app: { quit: () => {} },
      legalConsentStore: store
    });

    const api = {
      legal: {
        getStatus: () => handlers.get('legal-get-status')(),
        accept: (p) => handlers.get('legal-accept')({}, p),
        exitApp: () => handlers.get('legal-quit')()
      }
    };

    const onlyTerms = await acceptLegalTerms({ termsAccepted: true, privacyAccepted: false }, api);
    expect(onlyTerms.ok).toBe(false);

    const onlyPrivacy = await acceptLegalTerms(
      { termsAccepted: false, privacyAccepted: true },
      api
    );
    expect(onlyPrivacy.ok).toBe(false);

    const both = await acceptLegalTerms({ termsAccepted: true, privacyAccepted: true }, api);
    expect(both.ok).toBe(true);
    expect(both.record.schemaVersion).toBe(LEGAL_SCHEMA_VERSION);
    expect(both.record.termsVersion).toBe(CURRENT_TERMS_VERSION);
    expect(both.record.privacyVersion).toBe(CURRENT_PRIVACY_VERSION);
    expect(both.record.appVersion).toBe('0.6.0');
    expect(Number.isNaN(Date.parse(both.record.acceptedAt))).toBe(false);
  });

  it('5-6. valid acceptance survives restart and app update alone does not trigger reacceptance', () => {
    const store1 = new LegalConsentStore({ storeDir: tempDir, appVersion: '0.6.0' });
    const res = store1.accept({ termsAccepted: true, privacyAccepted: true });
    expect(res.ok).toBe(true);

    const store2 = new LegalConsentStore({ storeDir: tempDir, appVersion: '0.7.0' });
    const status = store2.getStatus();
    expect(status.requiresAcceptance).toBe(false);
    expect(status.requiresTerms).toBe(false);
    expect(status.requiresPrivacy).toBe(false);
    expect(status.record.appVersion).toBe('0.6.0');
  });

  it('7-8. Terms or Privacy version changes trigger targeted reacceptance without overwriting old record', () => {
    const store1 = new LegalConsentStore({ storeDir: tempDir, appVersion: '0.6.0' });
    store1.accept({ termsAccepted: true, privacyAccepted: true });

    const termsBumped = new LegalConsentStore({
      storeDir: tempDir,
      appVersion: '0.6.1',
      currentTermsVersion: '2.0',
      currentPrivacyVersion: CURRENT_PRIVACY_VERSION
    });
    const stTerms = termsBumped.getStatus();
    expect(stTerms.requiresAcceptance).toBe(true);
    expect(stTerms.requiresTerms).toBe(true);
    expect(stTerms.requiresPrivacy).toBe(false);
    expect(stTerms.record.termsVersion).toBe(CURRENT_TERMS_VERSION);

    // Only Terms checkbox should be rendered/required when Privacy is unchanged
    const termsOnlyHtml = renderToStaticMarkup(
      React.createElement(LegalTermsModal, {
        isOpen: true,
        termsVersion: '2.0',
        privacyVersion: CURRENT_PRIVACY_VERSION,
        requiresTerms: true,
        requiresPrivacy: false,
        onAccept: async () => ({ ok: true }),
        onExit: () => {},
        onOpenDocument: () => {}
      })
    );
    expect(termsOnlyHtml).toContain('I have read and agree to the Terms of Use.');
    expect(termsOnlyHtml).not.toContain('I acknowledge the Privacy Policy.');
    expect(termsOnlyHtml).toContain('already acknowledged');

    const privacyBumped = new LegalConsentStore({
      storeDir: tempDir,
      appVersion: '0.6.1',
      currentTermsVersion: CURRENT_TERMS_VERSION,
      currentPrivacyVersion: '2.0'
    });
    const stPrivacy = privacyBumped.getStatus();
    expect(stPrivacy.requiresAcceptance).toBe(true);
    expect(stPrivacy.requiresTerms).toBe(false);
    expect(stPrivacy.requiresPrivacy).toBe(true);

    // Accepting only Terms succeeds when Privacy was already acknowledged
    const reacceptTerms = termsBumped.accept({ termsAccepted: true, privacyAccepted: false });
    expect(reacceptTerms.ok).toBe(true);
    expect(reacceptTerms.record.termsVersion).toBe('2.0');
    expect(reacceptTerms.record.privacyVersion).toBe(CURRENT_PRIVACY_VERSION);
  });

  it('9. missing or malformed acceptance records fail safely', () => {
    const filePath = path.join(tempDir, 'legal-consent.json');
    fs.writeFileSync(filePath, '{corrupt-json', 'utf8');
    const store = new LegalConsentStore({ storeDir: tempDir, appVersion: '0.6.0' });
    expect(store.getStatus().requiresAcceptance).toBe(true);

    fs.writeFileSync(
      filePath,
      JSON.stringify({ schemaVersion: 99, termsVersion: '1.0', privacyVersion: '1.0' }),
      'utf8'
    );
    expect(store.getStatus().requiresAcceptance).toBe(true);
  });

  it('10. storage failure does not silently grant acceptance', async () => {
    const unconfiguredStore = new LegalConsentStore({ storeDir: null, appVersion: '0.6.0' });
    const acceptRes = unconfiguredStore.accept({ termsAccepted: true, privacyAccepted: true });
    expect(acceptRes.ok).toBe(false);

    const failingApi = {
      legal: {
        getStatus: async () => {
          throw new Error('IPC error');
        },
        accept: async () => ({ ok: false, error: 'Disk full' })
      }
    };
    const status = await getLegalConsentStatus(failingApi);
    expect(status.requiresAcceptance).toBe(true);
    const saveRes = await acceptLegalTerms(
      { termsAccepted: true, privacyAccepted: true },
      failingApi
    );
    expect(saveRes.ok).toBe(false);
  });

  it('11-12. optional diagnostics consent remains false by default and existing settings stay intact', () => {
    expect(DEFAULT_APP_SETTINGS.defaultAttachDiagnostics).toBe(false);
    expect(DEFAULT_APP_SETTINGS.restoreWorkspaceOnStartup).toBe(true);

    const store = new LegalConsentStore({ storeDir: tempDir, appVersion: '0.6.0' });
    store.accept({ termsAccepted: true, privacyAccepted: true });
    expect(DEFAULT_APP_SETTINGS.defaultAttachDiagnostics).toBe(false);
  });

  it('13. all integrated legal documents load offline with preserved formatting', () => {
    for (const id of ['terms', 'privacy', 'notices', 'license']) {
      const doc = getLegalDocument(id);
      expect(doc).toBeTruthy();
      expect(doc.content.length).toBeGreaterThan(100);
      const html = renderToStaticMarkup(
        React.createElement(LegalDocumentModal, {
          docId: id,
          isOpen: true,
          onClose: () => {}
        })
      );
      expect(html).toContain(doc.title);
      expect(html).toContain('Back to Application');
    }
    expect(LEGAL_DOCUMENTS.terms.content).toContain('MIT License');
    expect(LEGAL_DOCUMENTS.privacy.content).toContain('jbeameditor.contact@gmail.com');
    expect(LEGAL_DOCUMENTS.notices.content).toContain('BeamNG GmbH');
    expect(LEGAL_DOCUMENTS.license.content).toContain('Jagadeeswaran A');
  });

  it('14. application can exit without acceptance via legal-quit IPC', async () => {
    let quitCalled = false;
    const handlers = new Map();
    registerLegalHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      app: {
        quit: () => {
          quitCalled = true;
        }
      },
      legalConsentStore: new LegalConsentStore({ storeDir: tempDir })
    });

    await exitApplication({
      legal: {
        exitApp: () => handlers.get('legal-quit')()
      }
    });
    expect(quitCalled).toBe(true);
  });

  it('15. beta status and disclosure are visible in LegalTermsModal and AboutModal', () => {
    const termsHtml = renderToStaticMarkup(
      React.createElement(LegalTermsModal, {
        isOpen: true,
        onAccept: async () => ({ ok: true }),
        onExit: () => {},
        onOpenDocument: () => {}
      })
    );
    expect(termsHtml).toContain('JBeam.editor — Beta');
    expect(termsHtml).toContain(BETA_STATUS_LABEL);
    expect(termsHtml).toContain(BETA_DISCLOSURE_TEXT);
    expect(termsHtml).toContain('I have read and agree to the Terms of Use.');
    expect(termsHtml).toContain('I acknowledge the Privacy Policy.');
    expect(termsHtml).toContain('Exit Application');

    const aboutHtml = renderToStaticMarkup(
      React.createElement(AboutModal, {
        isOpen: true,
        onClose: () => {},
        appVersion: '0.6.0',
        onOpenDocument: () => {}
      })
    );
    expect(aboutHtml).toContain(BETA_STATUS_LABEL);
    expect(aboutHtml).toContain('Copyright (c) 2026 Jagadeeswaran A (JagaTheGhost)');
    expect(aboutHtml).toContain('jbeameditor.contact@gmail.com');
  });

  it('16. Phase L4: single-source version metadata, document navigation, TOC, and Settings transparency', () => {
    expect(CURRENT_TERMS_VERSION).toBe(legalVersions.termsVersion);
    expect(CURRENT_PRIVACY_VERSION).toBe(legalVersions.privacyVersion);
    expect(LEGAL_DOCUMENTS.terms.version).toBe(legalVersions.termsVersion);
    expect(LEGAL_DOCUMENTS.privacy.version).toBe(legalVersions.privacyVersion);
    expect(LEGAL_DOCUMENTS.terms.docType).toBe('Legal Agreement');
    expect(LEGAL_DOCUMENTS.privacy.docType).toBe('Privacy Notice');

    const docHtml = renderToStaticMarkup(
      React.createElement(LegalDocumentModal, {
        docId: 'privacy',
        isOpen: true,
        onClose: () => {},
        onSelectDoc: () => {}
      })
    );
    expect(docHtml).toContain('aria-label="Legal documents"');
    expect(docHtml).toContain('aria-current="page"');
    expect(docHtml).toContain('aria-label="Section navigation"');
    expect(docHtml).toContain(`v${legalVersions.privacyVersion}`);
    expect(docHtml).toContain('role="region"');

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsCategoryPanels, {
        s: DEFAULT_APP_SETTINGS,
        q: '',
        showCat: (c) => c === 'privacy',
        matches: () => true,
        update: () => {},
        resetCategory: () => {},
        onUpdateSettings: () => {},
        onResetBetaNotice: () => {},
        onOpenPrivacyPolicy: () => {},
        onOpenLegalDoc: () => {},
        onOpenAbout: () => {},
        legalStatus: {
          currentTermsVersion: legalVersions.termsVersion,
          currentPrivacyVersion: legalVersions.privacyVersion,
          requiresTerms: false,
          requiresPrivacy: false,
          record: {
            termsVersion: legalVersions.termsVersion,
            privacyVersion: legalVersions.privacyVersion,
            acceptedAt: '2026-12-22T00:00:00.000Z'
          }
        }
      })
    );
    expect(settingsHtml).toContain('Legal Acceptance Status');
    expect(settingsHtml).toContain('Terms of Use:');
    expect(settingsHtml).toContain('Privacy Policy:');
    expect(settingsHtml).toContain('(Up to date)');
    expect(settingsHtml).not.toContain('legal-consent.json');

    // Mandatory acceptance modal has alertdialog role, no Close dialog X button, and disabled Continue initially
    const termsModalHtml = renderToStaticMarkup(
      React.createElement(LegalTermsModal, {
        isOpen: true,
        onAccept: async () => ({ ok: true }),
        onExit: () => {},
        onOpenDocument: () => {}
      })
    );
    expect(termsModalHtml).toContain('role="alertdialog"');
    expect(termsModalHtml).not.toContain('aria-label="Close dialog"');
    expect(termsModalHtml).toContain('disabled=""');
  });
});
