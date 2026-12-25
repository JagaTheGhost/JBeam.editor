import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { DEFAULT_APP_SETTINGS } from '../src/utils/appSettings.js';
import { CATEGORIES } from '../src/components/settings/SettingsControls.jsx';
import { submitFeedbackReport } from '../src/features/feedback/feedbackService.js';

const require = createRequire(import.meta.url);
const { DiagnosticLogger } = require('../electron/diagnostics/logger.cjs');
const { FeedbackStore } = require('../electron/diagnostics/feedbackStore.cjs');
const { CrashAndHangMonitor } = require('../electron/diagnostics/crashAndHangMonitor.cjs');
const { registerDiagnosticsHandlers } = require('../electron/ipc/diagnosticsHandlers.cjs');

describe('Privacy, Offline Handling & Local Cleanup (Phase 7)', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jbeam-phase7-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows cleanup errors
    }
  });

  it('defaults diagnostic attachment to false and exposes Privacy Policy from all access points', () => {
    expect(DEFAULT_APP_SETTINGS.defaultAttachDiagnostics).toBe(false);
    expect(CATEGORIES.some((c) => c.id === 'privacy')).toBe(true);

    const policySrc = fs.readFileSync(
      path.resolve('src/features/feedback/PrivacyPolicyModal.jsx'),
      'utf8'
    );
    const toolbarSrc = fs.readFileSync(path.resolve('src/components/Toolbar.jsx'), 'utf8');
    const settingsSrc = fs.readFileSync(
      path.resolve('src/components/settings/SettingsCategoryPanels.jsx'),
      'utf8'
    );
    const modalSrc = fs.readFileSync(
      path.resolve('src/features/feedback/FeedbackCenterModal.jsx'),
      'utf8'
    );

    expect(policySrc).toContain('Information Never Collected or Uploaded');
    expect(policySrc).toContain('.jbeam');
    expect(policySrc).toContain('.dae');
    expect(toolbarSrc).toContain('Privacy Policy...');
    expect(settingsSrc).toContain('View Privacy Policy...');
    expect(settingsSrc).toContain('ConfirmDialog');
    expect(modalSrc).toContain('Privacy Policy');
  });

  it('strips diagnostics when consent is revoked and handles timeout, 429, 5xx, and reconciliation', async () => {
    const handlers = new Map();
    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.5.0'
    });
    logger.init();
    const feedbackStore = new FeedbackStore();
    feedbackStore.init({ storeDir: path.join(tempDir, 'feedback') });

    let mode = 'timeout';
    const capturedBodies = [];

    const mockFetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      capturedBodies.push(body);

      if (mode === 'timeout') {
        const err = new Error('Timed out');
        err.name = 'AbortError';
        throw err;
      }
      if (mode === '429') {
        return {
          ok: false,
          status: 429,
          headers: new Map([['retry-after', '60']]),
          json: async () => ({ ok: false, error: 'Too many submissions.' })
        };
      }
      if (mode === '500') {
        return {
          ok: false,
          status: 502,
          headers: new Map(),
          json: async () => ({ ok: false, error: 'Upstream GitHub error' })
        };
      }
      // Reconciled success via idempotency key
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          issueNumber: 105,
          issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/105',
          newlyCreated: false
        })
      };
    };

    registerDiagnosticsHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: true, getVersion: () => '0.5.0' },
      logger,
      feedbackStore,
      getMainWindow: () => null,
      fetchImpl: mockFetch
    });

    const mockApi = {
      feedback: {
        submitReport: (p) => handlers.get('feedback-submit-report')({}, p)
      }
    };

    // 1. Timeout preserves report locally and strips diagnostics when includeDiagnostics is false
    const rTimeout = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Timeout recovery test',
        description: 'Testing ambiguous timeout handling and consent.',
        includeDiagnostics: false,
        diagnostics: { entries: [{ level: 'error', message: 'Should be stripped' }] },
        idempotencyKey: 'jbeam_ambig_105'
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(rTimeout.ok).toBe(false);
    expect(rTimeout.report.status).toBe('submission-failed');
    expect(capturedBodies[0].diagnostics).toBeNull();

    // 2. HTTP 429 preserves idempotencyKey and reports retry guidance
    mode = '429';
    const r429 = await submitFeedbackReport(
      rTimeout.report,
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(r429.ok).toBe(false);
    expect(r429.error).toMatch(/Too many submissions/i);

    // 3. HTTP 5xx preserves local report
    mode = '500';
    const r500 = await submitFeedbackReport(
      rTimeout.report,
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(r500.ok).toBe(false);
    expect(r500.report.idempotencyKey).toBe('jbeam_ambig_105');

    // 4. Reconciled retry succeeds with same idempotency key
    mode = 'reconciled';
    const rSuccess = await submitFeedbackReport(
      r500.report,
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(rSuccess.ok).toBe(true);
    expect(rSuccess.issueNumber).toBe(105);
    expect(capturedBodies.every((b) => b.idempotencyKey === 'jbeam_ambig_105')).toBe(true);
  });

  it('cleans logs, crash dumps, and submitted reports while protecting pending reports and unrelated data', async () => {
    const unrelatedFile = path.join(tempDir, 'unrelated-settings.json');
    fs.writeFileSync(unrelatedFile, JSON.stringify({ theme: 'dark' }), 'utf8');

    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.5.0'
    });
    logger.init();
    logger.info('main', 'Log entry 1');

    const crashMonitor = new CrashAndHangMonitor();
    crashMonitor.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });
    const dumpPath = path.join(tempDir, 'crashDumps', 'test.dmp');
    fs.writeFileSync(dumpPath, 'dump', 'utf8');

    const feedbackStore = new FeedbackStore();
    feedbackStore.init({ storeDir: path.join(tempDir, 'feedback') });
    const pendingRes = feedbackStore.saveReport({
      category: 'bug',
      title: 'Pending unsent bug',
      description: 'Must be preserved on default cleanup.',
      status: 'submission-failed'
    });
    feedbackStore.saveReport({
      category: 'general',
      title: 'Already submitted feedback',
      description: 'Can be cleared safely.',
      status: 'submitted',
      issueNumber: 55
    });

    const handlers = new Map();
    registerDiagnosticsHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.5.0' },
      logger,
      feedbackStore,
      crashMonitor,
      getMainWindow: () => null
    });

    const statsBefore = await handlers.get('diagnostics-get-storage-stats')({});
    expect(statsBefore.stats.logFiles).toBe(1);
    expect(statsBefore.stats.crashDumps).toBe(1);
    expect(statsBefore.stats.totalReports).toBe(2);
    expect(statsBefore.stats.pendingReports).toBe(1);

    // Clear logs & dumps
    const clearLogsRes = await handlers.get('diagnostics-clear-logs')({});
    expect(clearLogsRes.ok).toBe(true);
    expect(clearLogsRes.deletedCount).toBe(1);

    const clearDumpsRes = await handlers.get('diagnostics-clear-crash-dumps')({});
    expect(clearDumpsRes.ok).toBe(true);
    expect(clearDumpsRes.deletedCount).toBe(1);

    // Clear reports with includePending=false -> preserves pending report
    const clearReportsRes = await handlers.get('feedback-clear-reports')(
      {},
      { includePending: false }
    );
    expect(clearReportsRes.ok).toBe(true);
    expect(clearReportsRes.deletedCount).toBe(1);
    expect(clearReportsRes.preservedPendingCount).toBe(1);
    expect(feedbackStore.getReports()[0].id).toBe(pendingRes.report.id);

    // Missing files cleanup does not throw
    const secondClear = await handlers.get('diagnostics-clear-logs')({});
    expect(secondClear.ok).toBe(true);
    expect(secondClear.deletedCount).toBe(0);

    // Unrelated userData files remain intact
    expect(fs.existsSync(unrelatedFile)).toBe(true);

    // Explicit includePending=true deletes remaining pending reports
    const forceClearRes = await handlers.get('feedback-clear-reports')(
      {},
      { includePending: true }
    );
    expect(forceClearRes.ok).toBe(true);
    expect(forceClearRes.deletedCount).toBe(1);
    expect(feedbackStore.getReports().length).toBe(0);
  });

  it('enforces retention limits immediately on update, falls back safely on invalid values, and preserves unrelated files', async () => {
    const logDir = path.join(tempDir, 'logs');
    const dumpsDir = path.join(tempDir, 'crashDumps');
    const logger = new DiagnosticLogger({ logDir, maxFileBytes: 120, maxRotatedFiles: 5 });
    logger.init();
    for (let i = 0; i < 18; i++) {
      logger.info('main', `Rotation test entry ${i} with padding`);
    }
    const unrelatedLogNote = path.join(logDir, 'notes.txt');
    fs.writeFileSync(unrelatedLogNote, 'keep-me', 'utf8');

    const crashMonitor = new CrashAndHangMonitor();
    crashMonitor.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });
    for (let i = 0; i < 5; i++) {
      const p = path.join(dumpsDir, `dump-${i}.dmp`);
      fs.writeFileSync(p, 'dmp', 'utf8');
      const t = new Date(Date.now() - i * 5000);
      fs.utimesSync(p, t, t);
    }
    const unrelatedDumpNote = path.join(dumpsDir, 'readme.txt');
    fs.writeFileSync(unrelatedDumpNote, 'keep-me-too', 'utf8');

    const handlers = new Map();
    registerDiagnosticsHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.5.0' },
      logger,
      crashMonitor,
      getMainWindow: () => null
    });

    // Lower retention via IPC -> immediately prunes rotated logs > 2 and dumps > 2
    await handlers.get('diagnostics-update-retention')({}, { maxLogFiles: 2, maxCrashDumps: 2 });
    expect(fs.existsSync(logger.getRotatedLogPath(3))).toBe(false);
    expect(fs.existsSync(logger.getRotatedLogPath(4))).toBe(false);
    expect(crashMonitor.getDumpStats().dumpCount).toBe(2);

    // Unrelated files are untouched
    expect(fs.existsSync(unrelatedLogNote)).toBe(true);
    expect(fs.existsSync(unrelatedDumpNote)).toBe(true);

    // Invalid/negative retention values fall back safely to defaults (5)
    expect(logger.setRetention('not-a-number')).toBe(5);
    expect(logger.setRetention(-3)).toBe(5);
    expect(crashMonitor.setDumpRetention(NaN)).toBe(5);
    expect(crashMonitor.setDumpRetention(-1)).toBe(5);
  });

  it('clears acknowledged incidents via IPC while preserving active-session recovery state and validates external URLs', async () => {
    const crashMonitor = new CrashAndHangMonitor();
    crashMonitor.init({ userDataDir: tempDir, appVersion: '0.5.0' });

    const acked = crashMonitor.recordIncident({ type: 'renderer-hang', summary: 'Old hang' });
    crashMonitor.dismissRecoveryIncident(acked.id);
    const pending = crashMonitor.recordIncident({
      type: 'unexpected-shutdown',
      summary: 'Active recovery incident'
    });
    crashMonitor._pendingRecoveryIncident = pending;

    const handlers = new Map();
    registerDiagnosticsHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.5.0' },
      logger: { getStats: () => ({ fileCount: 0, totalBytes: 0 }) },
      crashMonitor,
      getMainWindow: () => null
    });

    const statsBefore = await handlers.get('diagnostics-get-storage-stats')();
    expect(statsBefore.stats.incidents).toBe(2);

    const clearRes = await handlers.get('diagnostics-clear-incidents')(
      {},
      { includePending: false }
    );
    expect(clearRes.ok).toBe(true);
    expect(clearRes.deletedCount).toBe(1);
    expect(clearRes.preservedPendingCount).toBe(1);
    expect(fs.existsSync(crashMonitor._getSessionFile())).toBe(true);
    expect(crashMonitor.getPendingRecoveryIncident()?.id).toBe(pending.id);

    const { isApprovedExternalUrl } = require('../electron/updater.cjs');
    expect(isApprovedExternalUrl('https://github.com/JagaTheGhost/JBeam.editor/issues/1')).toBe(
      true
    );
    expect(isApprovedExternalUrl('https://apps.microsoft.com/detail/9pcd44k9gsbq')).toBe(true);
    expect(isApprovedExternalUrl('https://documentation.beamng.com/modding/')).toBe(true);
    expect(isApprovedExternalUrl('http://github.com/JagaTheGhost/JBeam.editor')).toBe(false);
    expect(isApprovedExternalUrl('https://evil.example.com/phish')).toBe(false);
    expect(isApprovedExternalUrl('file:///C:/Windows/System32/calc.exe')).toBe(false);
    expect(isApprovedExternalUrl('javascript:alert(1)')).toBe(false);
  });
});
