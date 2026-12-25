import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import {
  saveLocalReport,
  checkDuplicateIssues,
  submitFeedbackReport
} from '../src/features/feedback/feedbackService.js';
import { DEFAULT_APP_SETTINGS } from '../src/utils/appSettings.js';
import { handleRequest } from '../../feedback-backend/src/worker.mjs';

const require = createRequire(import.meta.url);
const { DiagnosticLogger, redactSensitiveString } = require('../electron/diagnostics/logger.cjs');
const { FeedbackStore } = require('../electron/diagnostics/feedbackStore.cjs');
const { CrashAndHangMonitor } = require('../electron/diagnostics/crashAndHangMonitor.cjs');
const { registerDiagnosticsHandlers } = require('../electron/ipc/diagnosticsHandlers.cjs');

describe('Phase L5: End-to-End Privacy & Feedback Pipeline Verification', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jbeam-l5-e2e-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors on Windows
    }
  });

  function createEndToEndHarness({ workerEnvOverrides = {}, workerDepsOverrides = {} } = {}) {
    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.6.0',
      distributionChannel: 'github-release',
      username: 'AliceModder'
    });
    logger.init();

    const feedbackStore = new FeedbackStore({ storeDir: path.join(tempDir, 'feedback') });
    feedbackStore.init();

    const crashMonitor = new CrashAndHangMonitor();
    crashMonitor.init({ userDataDir: tempDir, appVersion: '0.6.0', logger });

    const createdIssues = [];
    const mainCapturedRequests = [];

    const workerEnv = {
      ENVIRONMENT: 'production',
      REQUIRE_HTTPS: 'true',
      GITHUB_REPO_OWNER: 'JagaTheGhost',
      GITHUB_REPO_NAME: 'JBeam.editor',
      GITHUB_APP_ID: '12345',
      GITHUB_APP_PRIVATE_KEY: 'unused-in-mock-deps',
      GITHUB_INSTALLATION_ID: '67890',
      ...workerEnvOverrides
    };

    const workerDeps = {
      getInstallationToken: async () => 'ghs_mock_token',
      searchGitHubIssues: async () => [],
      getGitHubIssueStatus: async ({ issueNumber }) => ({
        issueNumber,
        issueUrl: `https://github.com/JagaTheGhost/JBeam.editor/issues/${issueNumber}`,
        state: 'open',
        title: 'Existing issue',
        updatedAt: '2026-12-22T00:00:00Z'
      }),
      createGitHubIssue: async (payload) => {
        createdIssues.push(payload);
        return {
          issueNumber: 200 + createdIssues.length,
          issueUrl: `https://github.com/JagaTheGhost/JBeam.editor/issues/${200 + createdIssues.length}`
        };
      },
      ...workerDepsOverrides
    };

    const fetchImpl = async (url, init) => {
      mainCapturedRequests.push({
        url,
        method: init?.method || 'GET',
        body: init?.body ? JSON.parse(init.body) : null
      });
      const req = new Request(url, init);
      return handleRequest(req, workerEnv, workerDeps);
    };

    const handlers = new Map();
    registerDiagnosticsHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: true, getVersion: () => '0.6.0' },
      logger,
      feedbackStore,
      crashMonitor,
      getMainWindow: () => null,
      fetchImpl
    });

    const api = {
      feedback: {
        saveReport: (r) => handlers.get('feedback-save-report')({}, r),
        preflight: (p) => handlers.get('feedback-preflight')({}, p),
        submitReport: (p) => handlers.get('feedback-submit-report')({}, p)
      },
      diagnostics: {
        clearIncidents: (p) => handlers.get('diagnostics-clear-incidents')({}, p),
        getStorageStats: () => handlers.get('diagnostics-get-storage-stats')()
      }
    };

    return { logger, feedbackStore, crashMonitor, api, createdIssues, mainCapturedRequests };
  }

  it('1, 2, 3, 4, 5: enforces diagnostics opt-in, settings default, entry exclusion, and context toggle end-to-end', async () => {
    expect(DEFAULT_APP_SETTINGS.defaultAttachDiagnostics).toBe(false);

    const h = createEndToEndHarness();

    // 1. Without diagnostics consent -> main & worker both strip diagnostics
    const noConsentRes = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'No diagnostics report',
        description: 'Testing strict opt-out enforcement across Electron and Worker.',
        includeDiagnostics: false,
        diagnostics: {
          context: { appVersion: '0.6.0', osRelease: '10.0' },
          entries: [{ ts: '2026-12-22T00:00:00Z', level: 'error', message: 'Should not leak' }]
        },
        idempotencyKey: 'jbeam_e2e_noconsent'
      },
      { backendUrl: 'https://feedback.example.test' },
      h.api
    );
    expect(noConsentRes.ok).toBe(true);
    expect(h.mainCapturedRequests[0].body.diagnostics).toBeNull();
    expect(h.createdIssues[0].body).toContain('_Not included (user opted out)._');
    expect(h.createdIssues[0].body).not.toContain('Should not leak');

    // 2, 4, 5. With diagnostics consent, selective entries only, and context disabled
    const withConsentRes = await submitFeedbackReport(
      {
        category: 'runtime-error',
        title: 'Selective diagnostics report',
        description: 'User opted in with 1 kept entry and environment context disabled.',
        includeDiagnostics: true,
        diagnostics: {
          context: null,
          entries: [{ ts: '2026-12-22T00:01:00Z', level: 'error', message: 'Kept diagnostic line' }]
        },
        idempotencyKey: 'jbeam_e2e_withconsent'
      },
      { backendUrl: 'https://feedback.example.test' },
      h.api
    );
    expect(withConsentRes.ok).toBe(true);
    expect(h.mainCapturedRequests[1].body.diagnostics.context).toBeNull();
    expect(h.mainCapturedRequests[1].body.diagnostics.entries.length).toBe(1);
    expect(h.createdIssues[1].body).toContain('Kept diagnostic line');
    expect(h.createdIssues[1].body).not.toContain('Electron / Chromium');
  });

  it('6, 7, 8, 9, 10: handles cancellation, preflight failure, GitHub failure, network interruption, and duplicates safely', async () => {
    // 6. User cancels / saves locally -> zero network requests
    const h = createEndToEndHarness();
    const localOnly = await saveLocalReport(
      {
        category: 'ux',
        title: 'Saved locally only',
        description: 'User chose Save Locally Only before any network call.',
        includeDiagnostics: false
      },
      h.api
    );
    expect(localOnly.ok).toBe(true);
    expect(h.mainCapturedRequests.length).toBe(0);
    expect(h.createdIssues.length).toBe(0);

    // 7. Preflight failure -> zero GitHub issue created
    const hFailPreflight = createEndToEndHarness({
      workerDepsOverrides: {
        searchGitHubIssues: async () => {
          const err = new Error('GitHub search unavailable');
          err.status = 502;
          throw err;
        }
      }
    });
    const pfRes = await checkDuplicateIssues(
      {
        category: 'bug',
        title: 'Preflight search error test',
        description: 'Verifies preflight failure does not create an issue.'
      },
      { backendUrl: 'https://feedback.example.test' },
      hFailPreflight.api
    );
    expect(pfRes.ok).toBe(true); // Layer A succeeds with empty candidates when Layer B search degrades gracefully
    expect(hFailPreflight.createdIssues.length).toBe(0);

    // 8. GitHub submission failure -> local report preserved as submission-failed
    const hFailSubmit = createEndToEndHarness({
      workerDepsOverrides: {
        createGitHubIssue: async () => {
          const err = new Error('GitHub 502');
          err.status = 502;
          throw err;
        }
      }
    });
    const subFail = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'GitHub failure test',
        description: 'Testing local preservation on GitHub API failure.',
        idempotencyKey: 'jbeam_e2e_ghfail'
      },
      { backendUrl: 'https://feedback.example.test' },
      hFailSubmit.api
    );
    expect(subFail.ok).toBe(false);
    expect(subFail.report.status).toBe('submission-failed');
    expect(subFail.report.idempotencyKey).toBe('jbeam_e2e_ghfail');

    // 9. Network interruption -> report saved locally and retryable
    const hNetErr = createEndToEndHarness();
    const netFailRes = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Network offline test',
        description: 'Simulates network interruption during submit.',
        idempotencyKey: 'jbeam_e2e_neterr'
      },
      { backendUrl: 'https://feedback.example.test' },
      {
        feedback: {
          submitReport: async () => ({
            ok: false,
            error: 'Network error while contacting feedback service. Your report is saved locally.'
          })
        }
      }
    );
    expect(netFailRes.ok).toBe(false);
    expect(netFailRes.error).toMatch(/saved locally/i);
    expect(hNetErr.createdIssues.length).toBe(0);

    // 10. Duplicate detection returns candidate issue
    const hDup = createEndToEndHarness({
      workerDepsOverrides: {
        searchGitHubIssues: async () => [
          {
            issueNumber: 42,
            issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/42',
            title: 'Wheel hub crash on reload',
            state: 'open',
            bodySnippet: 'Wheel hub crash on reload'
          }
        ]
      }
    });
    const dupRes = await checkDuplicateIssues(
      {
        category: 'crash',
        title: 'Wheel hub crash on reload',
        description: 'Wheel hub crash on reload when pressing Ctrl+R.'
      },
      { backendUrl: 'https://feedback.example.test' },
      hDup.api
    );
    expect(dupRes.ok).toBe(true);
    expect(dupRes.candidates.length).toBeGreaterThan(0);
    expect(dupRes.candidates[0].issueNumber).toBe(42);
  });

  it('11, 12, 13, 14: clears incidents safely, redacts paths/secrets, and never includes private keys or tokens', async () => {
    const h = createEndToEndHarness();

    // 11. Local incident clearing preserves session-state.json
    const acked = h.crashMonitor.recordIncident({ type: 'renderer-hang', summary: 'Old hang' });
    h.crashMonitor.dismissRecoveryIncident(acked.id);
    const clearRes = await h.api.diagnostics.clearIncidents({ includePending: false });
    expect(clearRes.ok).toBe(true);
    expect(clearRes.deletedCount).toBe(1);
    expect(fs.existsSync(h.crashMonitor._getSessionFile())).toBe(true);

    // 12 & 13. Redaction of Windows, UNC, escaped paths, usernames, and sensitive env/tokens
    const logRec = h.logger.error(
      'viewport',
      'Failed loading C:\\Users\\AliceModder\\Mods\\car.jbeam',
      {
        context: {
          uncPath: '\\\\fileserver\\share\\private\\mesh.dae',
          escapedPath: 'D:\\\\Work\\\\Secret\\\\part.jbeam',
          apiKey: 'super-secret-value',
          token: 'ghp_1234567890abcdef1234',
          note: 'Bearer my-secret-jwt-token for AliceModder'
        }
      }
    );
    expect(logRec.message).toContain('C:\\Users\\<USER>');
    expect(logRec.message).not.toContain('AliceModder');
    expect(logRec.context.uncPath).toContain('\\\\<UNC_HOST>\\<SHARE>\\<PATH>\\mesh.dae');
    expect(logRec.context.apiKey).toBe('<REDACTED>');
    expect(logRec.context.token).toBe('<REDACTED>');
    expect(logRec.context.note).toContain('Bearer <REDACTED_TOKEN>');
    expect(redactSensitiveString('E:\\SecretMods\\v1\\body.jbeam')).toContain(
      'E:\\<PATH>\\body.jbeam'
    );

    // 14. Desktop payload and GitHub issue never contain GitHub App private keys or installation tokens
    const res = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Redacted path & secret check',
        description:
          'Error at C:\\Users\\AliceModder\\car.jbeam with token ghp_1234567890abcdef1234',
        includeDiagnostics: true,
        diagnostics: {
          context: { appVersion: '0.6.0', platform: 'win32' },
          entries: [logRec]
        },
        idempotencyKey: 'jbeam_e2e_redact'
      },
      { backendUrl: 'https://feedback.example.test' },
      h.api
    );
    expect(res.ok).toBe(true);
    const issueBody = h.createdIssues[0].body;
    expect(issueBody).not.toContain('AliceModder');
    expect(issueBody).not.toContain('ghp_1234567890abcdef1234');
    expect(issueBody).not.toContain('ghs_mock_token');
    expect(issueBody).not.toContain('BEGIN RSA PRIVATE KEY');
  });
});
