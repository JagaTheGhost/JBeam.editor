import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import {
  REPORT_CATEGORIES,
  categorySupportsTechnicalDetails,
  createEmptyDraft,
  validateFeedbackDraft,
  sanitizeDiagnosticText,
  sanitizeLogEntry,
  loadFeedbackDraft,
  saveFeedbackDraft,
  clearFeedbackDraft,
  getLocalReports,
  saveLocalReport,
  deleteLocalReport,
  clearLocalReports,
  fetchHardwareSpecs,
  checkDuplicateIssues,
  submitFeedbackReport,
  fetchDiagnosticSnapshot
} from '../src/features/feedback/feedbackService.js';

const require = createRequire(import.meta.url);
const { FeedbackStore } = require('../electron/diagnostics/feedbackStore.cjs');
const { DiagnosticLogger } = require('../electron/diagnostics/logger.cjs');
const {
  registerDiagnosticsHandlers,
  resolveBackendUrl
} = require('../electron/ipc/diagnosticsHandlers.cjs');
const { collectHardwareSpecs } = require('../electron/diagnostics/hardwareSpecs.cjs');

describe('Feedback & Diagnostics Center (Phase 3)', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jbeam-feedback-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows cleanup errors
    }
  });

  it('validates required title, description, and category', () => {
    const empty = createEmptyDraft('bug');
    expect(empty.includeDiagnostics).toBe(false);

    const invalid = validateFeedbackDraft(empty);
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.title).toBeTruthy();
    expect(invalid.errors.description).toBeTruthy();

    const badCat = validateFeedbackDraft({
      category: 'nonexistent',
      title: 'Valid title',
      description: 'Valid detailed description here.'
    });
    expect(badCat.valid).toBe(false);
    expect(badCat.errors.category).toBeTruthy();

    const valid = validateFeedbackDraft({
      category: 'bug',
      title: 'Viewport gizmo freezes',
      description: 'Dragging the node gizmo stops updating coordinates.'
    });
    expect(valid.valid).toBe(true);
  });

  it('exposes all 7 categories and conditional technical fields', () => {
    expect(REPORT_CATEGORIES.map((c) => c.value)).toEqual([
      'bug',
      'crash',
      'hang',
      'runtime-error',
      'ux',
      'feature-request',
      'general'
    ]);

    expect(categorySupportsTechnicalDetails('bug')).toBe(true);
    expect(categorySupportsTechnicalDetails('crash')).toBe(true);
    expect(categorySupportsTechnicalDetails('hang')).toBe(true);
    expect(categorySupportsTechnicalDetails('runtime-error')).toBe(true);
    expect(categorySupportsTechnicalDetails('ux')).toBe(true);
    expect(categorySupportsTechnicalDetails('feature-request')).toBe(false);
    expect(categorySupportsTechnicalDetails('general')).toBe(false);
  });

  it('sanitizes diagnostic preview entries and text', () => {
    const dirty =
      'Error at C:\\Users\\JaneDoe\\mod.jbeam for jane@test.com token ghp_abcdefghij123456';
    const clean = sanitizeDiagnosticText(dirty);
    expect(clean).not.toContain('JaneDoe');
    expect(clean).not.toContain('jane@test.com');
    expect(clean).not.toContain('ghp_abcdefghij123456');
    expect(clean).toContain('C:\\Users\\<USER>\\mod.jbeam');

    const entry = sanitizeLogEntry({
      ts: '2026-12-22T00:00:00.000Z',
      level: 'error',
      subsystem: 'viewport',
      category: 'webgl',
      message: dirty
    });
    expect(entry.message).toContain('<USER>');
    expect(entry.message).toContain('<REDACTED_EMAIL>');
    expect(entry.message).toContain('<REDACTED_TOKEN>');
  });

  it('persists drafts, recovers them, and saves local reports without fake GitHub IDs', async () => {
    const handlers = new Map();
    const mockIpcMain = {
      handle: (channel, fn) => handlers.set(channel, fn)
    };
    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.5.0'
    });
    logger.init();
    logger.error('viewport', 'Shader warning in C:\\Users\\Tester\\file.jbeam');

    const feedbackStore = new FeedbackStore();
    feedbackStore.init({ storeDir: path.join(tempDir, 'feedback') });

    registerDiagnosticsHandlers({
      ipcMain: mockIpcMain,
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.5.0' },
      logger,
      feedbackStore,
      getMainWindow: () => null
    });

    const mockApi = {
      diagnostics: {
        getRecentLogs: (limit) => handlers.get('diagnostics-get-recent')({}, limit),
        getContext: () => handlers.get('diagnostics-get-context')({})
      },
      feedback: {
        loadDraft: () => handlers.get('feedback-load-draft')({}),
        saveDraft: (d) => handlers.get('feedback-save-draft')({}, d),
        clearDraft: () => handlers.get('feedback-clear-draft')({}),
        getReports: () => handlers.get('feedback-get-reports')({}),
        saveReport: (r) => handlers.get('feedback-save-report')({}, r)
      }
    };

    // 1. Save & recover draft
    await saveFeedbackDraft(
      {
        category: 'bug',
        title: 'Draft issue title',
        description: 'Draft description saved before closing modal.',
        includeDiagnostics: false
      },
      mockApi
    );
    const recovered = await loadFeedbackDraft(mockApi);
    expect(recovered.title).toBe('Draft issue title');
    expect(recovered.includeDiagnostics).toBe(false);

    // 2. Fetch sanitized diagnostic snapshot
    const snapshot = await fetchDiagnosticSnapshot(50, mockApi);
    expect(snapshot.context.appVersion).toBe('0.5.0');
    expect(snapshot.entries.length).toBe(1);
    expect(snapshot.entries[0].message).toContain('C:\\Users\\<USER>\\file.jbeam');

    // 3. Save report locally (excluding diagnostics)
    const saved = await saveLocalReport(
      {
        category: 'feature-request',
        title: 'Add grid preset',
        description: 'Would like a 0.05m grid snap preset in toolbar.',
        stepsToReproduce: 'Should be stripped for feature-request',
        includeDiagnostics: false
      },
      mockApi
    );
    expect(saved.ok).toBe(true);
    expect(saved.report.status).toBe('saved-locally');
    expect(saved.report.issueNumber).toBeNull();
    expect(saved.report.issueUrl).toBeNull();
    expect(saved.report.stepsToReproduce).toBe('');
    expect(saved.report.diagnostics).toBeNull();

    // Draft should be cleared after saving report
    const afterClear = await loadFeedbackDraft(mockApi);
    expect(afterClear).toBeNull();

    // History should contain saved report
    const history = await getLocalReports(mockApi);
    expect(history.length).toBe(1);
    expect(history[0].id).toBe(saved.report.id);

    // Explicit clearDraft works
    await saveFeedbackDraft(
      { category: 'general', title: 'Temp', description: 'Temp desc 123' },
      mockApi
    );
    await clearFeedbackDraft(mockApi);
    expect(await loadFeedbackDraft(mockApi)).toBeNull();
  });

  it('verifies modal accessibility, Help menu entry, and no GitHub/network calls in UI', () => {
    const modalSrc = fs.readFileSync(
      path.resolve('src/features/feedback/FeedbackCenterModal.jsx'),
      'utf8'
    );
    const previewSrc = fs.readFileSync(
      path.resolve('src/features/feedback/DiagnosticPreview.jsx'),
      'utf8'
    );
    const toolbarSrc = fs.readFileSync(path.resolve('src/components/Toolbar.jsx'), 'utf8');

    expect(modalSrc).toContain('Feedback & Diagnostics Center');
    expect(modalSrc).toContain('aria-expanded={isExpanded}');
    expect(modalSrc).toContain('ariaLabel="Feedback and Diagnostics sections"');
    expect(modalSrc).not.toContain('api.github.com');
    expect(modalSrc).not.toContain('fetch(');

    expect(previewSrc).toContain('ariaLabel="Filter diagnostic logs by severity"');
    expect(previewSrc).toContain('aria-label="Sanitized diagnostic log entries"');

    expect(toolbarSrc).toContain('Feedback & Diagnostics Center...');
  });

  it('submits reports via IPC with idempotency, handles failures, and supports retry', async () => {
    const handlers = new Map();
    const mockIpcMain = {
      handle: (channel, fn) => handlers.set(channel, fn)
    };
    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.5.0'
    });
    logger.init();
    const feedbackStore = new FeedbackStore();
    feedbackStore.init({ storeDir: path.join(tempDir, 'feedback') });

    let shouldFail = true;
    const seenKeys = [];
    const mockFetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      seenKeys.push(body.idempotencyKey);
      if (shouldFail) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ ok: false, error: 'Backend temporarily unavailable' })
        };
      }
      return {
        ok: true,
        status: 201,
        json: async () => ({
          ok: true,
          issueNumber: 77,
          issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/77',
          newlyCreated: true
        })
      };
    };

    registerDiagnosticsHandlers({
      ipcMain: mockIpcMain,
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: true, windowsStore: true, getVersion: () => '0.5.0' },
      logger,
      feedbackStore,
      getMainWindow: () => null,
      fetchImpl: mockFetch
    });

    const mockApi = {
      feedback: {
        saveReport: (r) => handlers.get('feedback-save-report')({}, r),
        submitReport: (p) => handlers.get('feedback-submit-report')({}, p),
        getReports: () => handlers.get('feedback-get-reports')({})
      }
    };

    // 1. Failed submission retains report locally with submission-failed status
    const failRes = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Store build shader glitch',
        description: 'Mesh transparency flickers on Windows 11.',
        includeDiagnostics: false,
        idempotencyKey: 'jbeam_retry_key_001'
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(failRes.ok).toBe(false);
    expect(failRes.report.status).toBe('submission-failed');
    expect(failRes.report.idempotencyKey).toBe('jbeam_retry_key_001');

    // 2. Retry succeeds with same idempotencyKey and updates local history
    shouldFail = false;
    const retryRes = await submitFeedbackReport(
      failRes.report,
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(retryRes.ok).toBe(true);
    expect(retryRes.issueNumber).toBe(77);
    expect(retryRes.report.status).toBe('submitted');
    expect(seenKeys).toEqual(['jbeam_retry_key_001', 'jbeam_retry_key_001']);

    const history = await getLocalReports(mockApi);
    expect(history.length).toBe(1);
    expect(history[0].issueNumber).toBe(77);
  });

  it('validates HTTPS-only backend URLs while allowing localhost for dev', () => {
    expect(resolveBackendUrl('https://feedback.jbeameditor.app/')).toBe(
      'https://feedback.jbeameditor.app'
    );
    expect(resolveBackendUrl('http://localhost:8787')).toBe('http://localhost:8787');
    expect(resolveBackendUrl('http://insecure.example.com')).toBeNull();
  });

  it('retains report locally when offline without calling backend', async () => {
    const origNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true
    });

    let backendCalled = false;
    const res = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Offline test report',
        description: 'Testing offline preservation of feedback report.',
        includeDiagnostics: false
      },
      { backendUrl: 'https://feedback.example.test' },
      {
        feedback: {
          saveReport: async (r) => ({
            ok: true,
            report: { ...r, id: 'local-offline-1', status: 'saved-locally' }
          }),
          submitReport: async () => {
            backendCalled = true;
            return { ok: true };
          }
        }
      }
    );

    Object.defineProperty(globalThis, 'navigator', {
      value: origNavigator,
      configurable: true
    });

    expect(backendCalled).toBe(false);
    expect(res.ok).toBe(false);
    expect(res.offline).toBe(true);
    expect(res.report.status).toBe('saved-locally');
  });

  it('runs preflight duplicate check, attaches to existing issue, and handles preflight failure', async () => {
    const handlers = new Map();
    const mockIpcMain = {
      handle: (channel, fn) => handlers.set(channel, fn)
    };
    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.5.0'
    });
    logger.init();
    const feedbackStore = new FeedbackStore();
    feedbackStore.init({ storeDir: path.join(tempDir, 'feedback') });

    let preflightFail = false;
    const mockFetch = async (url, init) => {
      if (url.endsWith('/preflight')) {
        if (preflightFail) {
          return {
            ok: false,
            status: 502,
            json: async () => ({ ok: false, error: 'Search down' })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            strategy: 'technical-fingerprint',
            candidates: [
              {
                issueNumber: 31,
                issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/31',
                title: 'Known viewport bug',
                state: 'closed',
                isClosed: true,
                confidence: 'high',
                reason: 'Exact v1 error fingerprint match'
              }
            ]
          })
        };
      }
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          action: body.submissionMode === 'attach_comment' ? 'attached' : 'created',
          issueNumber: body.targetIssueNumber || 32,
          issueUrl: `https://github.com/JagaTheGhost/JBeam.editor/issues/${body.targetIssueNumber || 32}`,
          newlyCreated: body.submissionMode !== 'attach_comment'
        })
      };
    };

    registerDiagnosticsHandlers({
      ipcMain: mockIpcMain,
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: true, getVersion: () => '0.5.0' },
      logger,
      feedbackStore,
      getMainWindow: () => null,
      fetchImpl: mockFetch
    });

    const mockApi = {
      feedback: {
        preflight: (p) => handlers.get('feedback-preflight')({}, p),
        submitReport: (p) => handlers.get('feedback-submit-report')({}, p)
      }
    };

    const preRes = await checkDuplicateIssues(
      {
        category: 'bug',
        title: 'Known viewport bug',
        description: 'Viewport flickers when resizing.',
        includeDiagnostics: false
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(preRes.ok).toBe(true);
    expect(preRes.candidates.length).toBe(1);
    expect(preRes.candidates[0].isClosed).toBe(true);

    // Attach to existing closed issue as regression
    const attachRes = await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Known viewport bug',
        description: 'Viewport flickers when resizing.',
        submissionMode: 'attach_comment',
        targetIssueNumber: 31,
        isRegression: true,
        includeDiagnostics: false
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(attachRes.ok).toBe(true);
    expect(attachRes.issueNumber).toBe(31);

    // Preflight failure returns safe error
    preflightFail = true;
    const failPre = await checkDuplicateIssues(
      {
        category: 'bug',
        title: 'Known viewport bug',
        description: 'Viewport flickers when resizing.',
        includeDiagnostics: false
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(failPre.ok).toBe(false);
    expect(failPre.candidates).toEqual([]);
  });

  it('supports deleting a single local report and clearing all local reports via IPC and FeedbackStore', async () => {
    const handlers = new Map();
    const mockIpcMain = {
      handle: (channel, fn) => handlers.set(channel, fn)
    };
    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.6.0'
    });
    logger.init();
    const feedbackStore = new FeedbackStore();
    feedbackStore.init({ storeDir: path.join(tempDir, 'feedback') });

    registerDiagnosticsHandlers({
      ipcMain: mockIpcMain,
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.6.0' },
      logger,
      feedbackStore,
      getMainWindow: () => null
    });

    const mockApi = {
      feedback: {
        getReports: () => handlers.get('feedback-get-reports')({}),
        saveReport: (r) => handlers.get('feedback-save-report')({}, r),
        deleteReport: (id) => handlers.get('feedback-delete-report')({}, id),
        clearReports: (p) => handlers.get('feedback-clear-reports')({}, p)
      }
    };

    const r1 = await saveLocalReport(
      {
        category: 'bug',
        title: 'First local bug report',
        description: 'First detailed bug report description.',
        includeDiagnostics: false
      },
      mockApi
    );
    const r2 = await saveLocalReport(
      {
        category: 'feature-request',
        title: 'Second local feature report',
        description: 'Second detailed feature request description.',
        includeDiagnostics: false
      },
      mockApi
    );

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect((await getLocalReports(mockApi)).length).toBe(2);

    // Invalid ID returns error safely
    const invalidDel = await deleteLocalReport('   ', mockApi);
    expect(invalidDel.ok).toBe(false);

    // Delete only the first report
    const delRes = await deleteLocalReport(r1.report.id, mockApi);
    expect(delRes).toEqual({ ok: true, deleted: true });

    const remaining = await getLocalReports(mockApi);
    expect(remaining.length).toBe(1);
    expect(remaining[0].id).toBe(r2.report.id);

    // Deleting non-existent ID is a safe no-op
    const missingDel = await deleteLocalReport('non-existent-id', mockApi);
    expect(missingDel).toEqual({ ok: true, deleted: false });

    // Default clearReports preserves pending/saved-locally reports
    const preserveClear = await clearLocalReports({ includePending: false }, mockApi);
    expect(preserveClear.ok).toBe(true);
    expect(preserveClear.deletedCount).toBe(0);
    expect((await getLocalReports(mockApi)).length).toBe(1);

    // Explicit clearAll with includePending: true removes all local reports
    const fullClear = await clearLocalReports({ includePending: true }, mockApi);
    expect(fullClear.ok).toBe(true);
    expect(fullClear.deletedCount).toBe(1);
    expect(fullClear.preservedPendingCount).toBe(0);
    expect((await getLocalReports(mockApi)).length).toBe(0);
  });

  it('requires confirmation dialogs in FeedbackCenterModal for single delete, clear all, and clear draft', () => {
    const modalSrc = fs.readFileSync(
      path.resolve('src/features/feedback/FeedbackCenterModal.jsx'),
      'utf8'
    );
    expect(modalSrc).toContain('ConfirmDialog');
    expect(modalSrc).toContain('Clear Local Draft?');
    expect(modalSrc).toContain('Delete Local Report?');
    expect(modalSrc).toContain('Clear All Local Reports?');
    expect(modalSrc).toContain('confirmVariant="destructive"');
    expect(modalSrc).toContain('Include Hardware Specifications');
  });

  it('collects only the 4 approved hardware fields with Unknown fallback and no false VRAM on integrated GPUs', async () => {
    // 1. Missing CPU/GPU/VRAM falls back to Unknown
    const missing = await collectHardwareSpecs({
      app: { getGPUInfo: async () => null },
      osModule: { cpus: () => [], totalmem: () => 0 },
      execFileFn: (_cmd, _args, _opts, cb) => cb(new Error('no reg'), ''),
      platform: 'linux'
    });
    expect(missing).toEqual({ cpu: 'Unknown', gpu: 'Unknown', ram: 'Unknown', vram: 'Unknown' });
    expect(Object.keys(missing).sort()).toEqual(['cpu', 'gpu', 'ram', 'vram']);

    // 2. Integrated graphics never misreports shared memory as dedicated VRAM
    const integratedReg = [
      'HKEY_LOCAL_MACHINE\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0000',
      '    DriverDesc    REG_SZ    Intel(R) UHD Graphics 770',
      '    HardwareInformation.qwMemorySize    REG_QWORD    0x80000000'
    ].join('\r\n');
    const integrated = await collectHardwareSpecs({
      app: { getGPUInfo: async () => ({ gpuDevice: [{ vendorId: 0x8086, active: true }] }) },
      osModule: {
        cpus: () => [{ model: '12th Gen Intel(R) Core(TM) i5-12400' }],
        totalmem: () => 16 * 1024 * 1024 * 1024
      },
      execFileFn: (_cmd, _args, _opts, cb) => cb(null, integratedReg),
      platform: 'win32'
    });
    expect(integrated).toEqual({
      cpu: '12th Gen Intel(R) Core(TM) i5-12400',
      gpu: 'Intel(R) UHD Graphics 770',
      ram: '16 GB',
      vram: 'Unknown'
    });

    // 3. Multi-GPU prefers discrete GPU and parses >4GB REG_QWORD VRAM accurately
    const multiReg = [
      'HKEY_LOCAL_MACHINE\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0000',
      '    DriverDesc    REG_SZ    Intel(R) UHD Graphics 770',
      '    HardwareInformation.qwMemorySize    REG_QWORD    0x40000000',
      '',
      'HKEY_LOCAL_MACHINE\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0001',
      '    DriverDesc    REG_SZ    NVIDIA GeForce RTX 3060',
      '    HardwareInformation.qwMemorySize    REG_QWORD    0x300000000'
    ].join('\r\n');
    const discrete = await collectHardwareSpecs({
      app: { getGPUInfo: async () => ({ gpuDevice: [{ vendorId: 0x10de, active: true }] }) },
      osModule: {
        cpus: () => [{ model: 'Intel Core i5-12400' }],
        totalmem: () => 16 * 1024 * 1024 * 1024
      },
      execFileFn: (_cmd, _args, _opts, cb) => cb(null, multiReg),
      platform: 'win32'
    });
    expect(discrete).toEqual({
      cpu: 'Intel Core i5-12400',
      gpu: 'NVIDIA GeForce RTX 3060',
      ram: '16 GB',
      vram: '12 GB'
    });
  });

  it('keeps hardware specs disabled by default, independent of diagnostics, omitted from preflight, and sent only when enabled', async () => {
    const draft = createEmptyDraft('bug');
    expect(draft.includeDiagnostics).toBe(false);
    expect(draft.includeHardwareSpecs).toBe(false);

    const handlers = new Map();
    const mockIpcMain = { handle: (channel, fn) => handlers.set(channel, fn) };
    const logger = new DiagnosticLogger({
      logDir: path.join(tempDir, 'logs'),
      appVersion: '0.6.0'
    });
    logger.init();
    const feedbackStore = new FeedbackStore();
    feedbackStore.init({ storeDir: path.join(tempDir, 'feedback') });

    const sentBodies = [];
    const mockFetch = async (url, init) => {
      sentBodies.push({ url, body: JSON.parse(init.body) });
      if (url.endsWith('/preflight')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, candidates: [] }) };
      }
      return {
        ok: true,
        status: 201,
        json: async () => ({
          ok: true,
          issueNumber: 88,
          issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/88',
          newlyCreated: true
        })
      };
    };

    registerDiagnosticsHandlers({
      ipcMain: mockIpcMain,
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.6.0' },
      logger,
      feedbackStore,
      getMainWindow: () => null,
      fetchImpl: mockFetch
    });

    const mockApi = {
      diagnostics: {
        getHardwareSpecs: () => handlers.get('diagnostics-get-hardware-specs')({})
      },
      feedback: {
        preflight: (p) => handlers.get('feedback-preflight')({}, p),
        submitReport: (p) => handlers.get('feedback-submit-report')({}, p),
        getReports: () => handlers.get('feedback-get-reports')({})
      }
    };

    // 1. Disabled hardware specs never transmits hardware info
    await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Report without hardware specs',
        description: 'Testing disabled hardware specs.',
        includeDiagnostics: false,
        includeHardwareSpecs: false,
        hardwareSpecs: { cpu: 'Should Not Send', gpu: 'X', ram: '16 GB', vram: '8 GB' }
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(sentBodies[0].body.includeHardwareSpecs).toBe(false);
    expect(sentBodies[0].body.hardwareSpecs).toBeNull();

    // 2. Enabled hardware specs fetches only 4 fields, omits from preflight, includes in submit
    const specs = await fetchHardwareSpecs(mockApi);
    expect(Object.keys(specs).sort()).toEqual(['cpu', 'gpu', 'ram', 'vram']);

    await checkDuplicateIssues(
      {
        category: 'bug',
        title: 'Report with hardware specs',
        description: 'Testing enabled hardware specs.',
        includeDiagnostics: false,
        includeHardwareSpecs: true,
        hardwareSpecs: specs
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(sentBodies[1].url).toMatch(/\/preflight$/);
    expect(sentBodies[1].body.hardwareSpecs).toBeUndefined();

    await submitFeedbackReport(
      {
        category: 'bug',
        title: 'Report with hardware specs',
        description: 'Testing enabled hardware specs.',
        includeDiagnostics: false,
        includeHardwareSpecs: true,
        hardwareSpecs: { ...specs, extraSecret: 'must-be-stripped' }
      },
      { backendUrl: 'https://feedback.example.test' },
      mockApi
    );
    expect(sentBodies[2].url).toMatch(/\/submit$/);
    expect(sentBodies[2].body.includeHardwareSpecs).toBe(true);
    expect(Object.keys(sentBodies[2].body.hardwareSpecs).sort()).toEqual([
      'cpu',
      'gpu',
      'ram',
      'vram'
    ]);
  });

  it('guards Electron deleteReport and clearReports against silent localStorage fallback when IPC is incomplete', async () => {
    const incompleteElectronApi = {
      feedback: {
        getReports: async () => ({ ok: true, reports: [] })
      }
    };
    const delRes = await deleteLocalReport('local-123', incompleteElectronApi);
    expect(delRes.ok).toBe(false);
    expect(delRes.error).toMatch(/IPC is unavailable/i);

    const clearRes = await clearLocalReports({ includePending: true }, incompleteElectronApi);
    expect(clearRes.ok).toBe(false);
    expect(clearRes.error).toMatch(/IPC is unavailable/i);
  });
});
