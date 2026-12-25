/**
 * JBeam.editor - Diagnostics IPC Handlers
 * Validates renderer diagnostic payloads, exposes recent redacted logs,
 * environment context, and user-initiated log export.
 */
const fs = require('fs');
const path = require('path');
const { SEVERITY_LEVELS } = require('../diagnostics/logger.cjs');
const { getDiagnosticContext } = require('../diagnostics/distributionInfo.cjs');
const { collectHardwareSpecs, sanitizeHardwareSpecs } = require('../diagnostics/hardwareSpecs.cjs');

const ALLOWED_SUBSYSTEMS = new Set([
  'renderer',
  'react',
  'viewport',
  'editor',
  'jbeam',
  'assembly',
  'sim',
  'meshes',
  'parts-library',
  'ui',
  'app'
]);

function validateLogPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, error: 'Payload must be an object' };
  }
  const rawMessage = payload.message;
  if (typeof rawMessage !== 'string' || rawMessage.trim().length === 0) {
    return { valid: false, error: 'Message must be a non-empty string' };
  }

  const rawLevel = typeof payload.level === 'string' ? payload.level.toLowerCase() : 'info';
  const level = SEVERITY_LEVELS.includes(rawLevel) ? rawLevel : 'info';

  const rawSubsystem =
    typeof payload.subsystem === 'string' ? payload.subsystem.toLowerCase().trim() : 'renderer';
  const subsystem = ALLOWED_SUBSYSTEMS.has(rawSubsystem) ? rawSubsystem : 'renderer';

  const category =
    typeof payload.category === 'string' && payload.category.trim()
      ? payload.category.trim().slice(0, 64)
      : 'runtime';

  const stack = typeof payload.stack === 'string' ? payload.stack.slice(0, 8000) : undefined;
  const context =
    payload.context && typeof payload.context === 'object' && !Array.isArray(payload.context)
      ? payload.context
      : undefined;

  return {
    valid: true,
    entry: {
      level,
      subsystem,
      category,
      message: rawMessage.slice(0, 4000),
      stack,
      context
    }
  };
}

const DEFAULT_FEEDBACK_BACKEND_URL =
  'https://jbeam-editor-feedback-backend.jagadeeswarancoc.workers.dev';

function resolveBackendUrl(overrideUrl) {
  const candidate = (
    overrideUrl ||
    process.env.JBEAM_FEEDBACK_API_URL ||
    DEFAULT_FEEDBACK_BACKEND_URL
  ).trim();
  try {
    const parsed = new URL(candidate);
    const isLocalDev =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalDev) {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function registerDiagnosticsHandlers({
  ipcMain,
  dialog,
  app,
  logger,
  feedbackStore,
  crashMonitor = null,
  getMainWindow,
  fetchImpl = typeof fetch === 'function' ? fetch : null
}) {
  ipcMain.handle('diagnostics-log', async (_event, payload) => {
    const check = validateLogPayload(payload);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }
    const record = logger.log(check.entry);
    return { ok: Boolean(record) };
  });

  ipcMain.handle('diagnostics-get-recent', async (_event, limit = 150) => {
    try {
      const safeLimit = Math.max(1, Math.min(500, Number(limit) || 150));
      return { ok: true, entries: logger.readRecent(safeLimit) };
    } catch (err) {
      logger.error('ipc', 'Failed to read recent diagnostic logs', {
        category: 'diagnostics-read-error',
        stack: err?.stack
      });
      return { ok: false, entries: [], error: err?.message || 'Failed to read logs' };
    }
  });

  ipcMain.handle('diagnostics-get-context', async () => {
    try {
      return { ok: true, context: getDiagnosticContext({ app }) };
    } catch (err) {
      return { ok: false, context: null, error: err?.message || 'Failed to collect context' };
    }
  });

  ipcMain.handle('diagnostics-get-hardware-specs', async () => {
    try {
      const hardwareSpecs = await collectHardwareSpecs({ app });
      return { ok: true, hardwareSpecs };
    } catch {
      return {
        ok: true,
        hardwareSpecs: { cpu: 'Unknown', gpu: 'Unknown', ram: 'Unknown', vram: 'Unknown' }
      };
    }
  });

  ipcMain.handle('diagnostics-get-incidents', async () => {
    try {
      return { ok: true, incidents: crashMonitor ? crashMonitor.getIncidents() : [] };
    } catch (err) {
      return { ok: false, incidents: [], error: err?.message || 'Failed to read incidents' };
    }
  });

  ipcMain.handle('diagnostics-get-recovery', async () => {
    try {
      return {
        ok: true,
        incident: crashMonitor ? crashMonitor.getPendingRecoveryIncident() : null
      };
    } catch {
      return { ok: false, incident: null };
    }
  });

  ipcMain.handle('diagnostics-dismiss-recovery', async (_event, incidentId) => {
    try {
      const ok = crashMonitor ? crashMonitor.dismissRecoveryIncident(incidentId) : true;
      return { ok };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('diagnostics-heartbeat', async (_event, payload = {}) => {
    if (crashMonitor) {
      crashMonitor.recordHeartbeat({ isBusy: Boolean(payload?.isBusy) });
    }
    return { ok: true };
  });

  ipcMain.handle('diagnostics-export-logs', async () => {
    const win = getMainWindow ? getMainWindow() : null;
    try {
      const result = await dialog.showSaveDialog(win || undefined, {
        title: 'Export Redacted Diagnostic Logs',
        defaultPath: `jbeam-editor-diagnostics-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [
          { name: 'JSON Diagnostic Bundle', extensions: ['json'] },
          { name: 'JSON Lines', extensions: ['jsonl'] }
        ]
      });

      if (result.canceled || !result.filePath) {
        return { canceled: true };
      }

      const entries = logger.readRecent(500);
      const context = getDiagnosticContext({ app });
      const ext = path.extname(result.filePath).toLowerCase();

      if (ext === '.jsonl') {
        const content = entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
        await fs.promises.writeFile(result.filePath, content, 'utf8');
      } else {
        const bundle = {
          exportedAt: new Date().toISOString(),
          environment: context,
          entries
        };
        await fs.promises.writeFile(result.filePath, JSON.stringify(bundle, null, 2), 'utf8');
      }

      logger.info('diagnostics', 'User exported redacted diagnostic logs', {
        category: 'log-export',
        context: { entryCount: entries.length }
      });

      return { canceled: false, filePath: result.filePath, count: entries.length };
    } catch (err) {
      logger.error('diagnostics', 'Failed to export diagnostic logs', {
        category: 'log-export-error',
        stack: err?.stack
      });
      return { canceled: false, error: err?.message || 'Export failed' };
    }
  });

  // Local Feedback Draft & Report History IPC (Phase 3 - local only, no network)
  ipcMain.handle('feedback-load-draft', async () => {
    try {
      return { ok: true, draft: feedbackStore ? feedbackStore.loadDraft() : null };
    } catch (err) {
      return { ok: false, draft: null, error: err?.message || 'Failed to load draft' };
    }
  });

  ipcMain.handle('feedback-save-draft', async (_event, draft) => {
    if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
      return { ok: false, error: 'Invalid draft payload' };
    }
    const ok = feedbackStore ? feedbackStore.saveDraft(draft) : false;
    return { ok };
  });

  ipcMain.handle('feedback-clear-draft', async () => {
    const ok = feedbackStore ? feedbackStore.clearDraft() : false;
    return { ok };
  });

  ipcMain.handle('feedback-get-reports', async () => {
    try {
      return { ok: true, reports: feedbackStore ? feedbackStore.getReports() : [] };
    } catch (err) {
      return { ok: false, reports: [], error: err?.message || 'Failed to load reports' };
    }
  });

  ipcMain.handle('feedback-save-report', async (_event, report) => {
    if (
      !report ||
      typeof report !== 'object' ||
      Array.isArray(report) ||
      typeof report.title !== 'string' ||
      !report.title.trim() ||
      typeof report.description !== 'string' ||
      !report.description.trim()
    ) {
      return { ok: false, error: 'Report requires a non-empty title and description' };
    }
    if (!feedbackStore) {
      return { ok: false, error: 'Feedback store not initialized' };
    }
    const result = feedbackStore.saveReport(report);
    if (result.ok) {
      logger.info('diagnostics', 'User saved local feedback report', {
        category: 'feedback-saved-locally',
        context: {
          reportId: result.report.id,
          reportCategory: result.report.category,
          includeDiagnostics: result.report.includeDiagnostics
        }
      });
    }
    return result;
  });

  ipcMain.handle('feedback-submit-report', async (_event, payload = {}) => {
    const report = payload?.report || payload;
    if (
      !report ||
      typeof report !== 'object' ||
      Array.isArray(report) ||
      typeof report.title !== 'string' ||
      !report.title.trim() ||
      typeof report.description !== 'string' ||
      !report.description.trim()
    ) {
      return { ok: false, error: 'Report requires a non-empty title and description.' };
    }

    if (!feedbackStore) {
      return { ok: false, error: 'Feedback store not initialized.' };
    }

    // 1. Ensure report is persisted locally first so user input is never lost
    let localReport;
    if (report.id) {
      const updated = feedbackStore.updateReportStatus(report.id, {
        status: 'submitting',
        lastError: null
      });
      localReport = updated.ok ? updated.report : null;
    }
    if (!localReport) {
      const saved = feedbackStore.saveReport({ ...report, status: 'submitting' });
      if (!saved.ok) {
        return { ok: false, error: saved.error || 'Failed to persist report locally.' };
      }
      localReport = saved.report;
    }

    const baseUrl = resolveBackendUrl(payload?.backendUrl);
    if (!baseUrl) {
      const failUpdate = feedbackStore.updateReportStatus(localReport.id, {
        status: 'submission-failed',
        lastError: 'Invalid or insecure backend URL configuration.'
      });
      return {
        ok: false,
        report: failUpdate.report || localReport,
        error: 'Invalid or insecure backend URL configuration.'
      };
    }

    if (!fetchImpl) {
      const failUpdate = feedbackStore.updateReportStatus(localReport.id, {
        status: 'submission-failed',
        lastError: 'Network client unavailable.'
      });
      return {
        ok: false,
        report: failUpdate.report || localReport,
        error: 'Network client unavailable.'
      };
    }

    const ctx = getDiagnosticContext({ app });
    const includeHardwareSpecs = Boolean(localReport.includeHardwareSpecs);
    const hardwareSpecs = includeHardwareSpecs
      ? sanitizeHardwareSpecs(localReport.hardwareSpecs)
      : null;
    const requestBody = {
      idempotencyKey: localReport.idempotencyKey,
      submissionMode: report.submissionMode === 'attach_comment' ? 'attach_comment' : 'create_new',
      ...(report.targetIssueNumber ? { targetIssueNumber: Number(report.targetIssueNumber) } : {}),
      confirmNewIssue: Boolean(report.confirmNewIssue),
      isRegression: Boolean(report.isRegression),
      category: localReport.category,
      title: localReport.title,
      description: localReport.description,
      stepsToReproduce: localReport.stepsToReproduce || '',
      expectedBehavior: localReport.expectedBehavior || '',
      actualBehavior: localReport.actualBehavior || '',
      includeDiagnostics: Boolean(localReport.includeDiagnostics),
      diagnostics: localReport.includeDiagnostics ? localReport.diagnostics : null,
      includeHardwareSpecs,
      hardwareSpecs,
      appVersion: ctx.appVersion,
      distributionChannel: ctx.distributionChannel
    };

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      let res;
      try {
        res = await fetchImpl(`${baseUrl}/api/v1/reports/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.issueNumber || !data?.issueUrl) {
        const retryAfterHeader =
          typeof res.headers?.get === 'function' ? res.headers.get('retry-after') : null;
        const retryAfterSec = retryAfterHeader ? parseInt(retryAfterHeader, 10) : null;
        const errMsg =
          res.status === 429
            ? data?.error ||
              `Rate limit reached. Please wait${Number.isFinite(retryAfterSec) ? ` ${retryAfterSec}s` : ''} and retry.`
            : data?.error || `Backend returned status ${res.status}.`;
        const failUpdate = feedbackStore.updateReportStatus(localReport.id, {
          status: 'submission-failed',
          lastError: errMsg
        });
        logger.warn('diagnostics', 'Feedback backend submission failed', {
          category: 'feedback-submit-failed',
          context: { status: res.status, reportId: localReport.id }
        });
        return {
          ok: false,
          statusCode: res.status,
          retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : undefined,
          report: failUpdate.report || localReport,
          error: errMsg
        };
      }

      const successUpdate = feedbackStore.updateReportStatus(localReport.id, {
        status: 'submitted',
        issueNumber: data.issueNumber,
        issueUrl: data.issueUrl,
        lastError: null,
        submittedAt: new Date().toISOString()
      });

      logger.info('diagnostics', 'Feedback report submitted to GitHub', {
        category: 'feedback-submitted',
        context: {
          reportId: localReport.id,
          issueNumber: data.issueNumber,
          newlyCreated: Boolean(data.newlyCreated)
        }
      });

      return {
        ok: true,
        report: successUpdate.report || localReport,
        issueNumber: data.issueNumber,
        issueUrl: data.issueUrl,
        newlyCreated: Boolean(data.newlyCreated)
      };
    } catch (err) {
      const errMsg =
        err?.name === 'AbortError'
          ? 'Request timed out. Your report is saved locally and can be retried.'
          : 'Network error while contacting feedback service. Your report is saved locally.';
      const failUpdate = feedbackStore.updateReportStatus(localReport.id, {
        status: 'submission-failed',
        lastError: errMsg
      });
      logger.warn('diagnostics', 'Feedback submission network failure', {
        category: 'feedback-network-error',
        context: { reportId: localReport.id }
      });
      return {
        ok: false,
        report: failUpdate.report || localReport,
        error: errMsg
      };
    }
  });

  ipcMain.handle('feedback-preflight', async (_event, payload = {}) => {
    const report = payload?.report || payload;
    if (
      !report ||
      typeof report !== 'object' ||
      Array.isArray(report) ||
      typeof report.title !== 'string' ||
      !report.title.trim() ||
      typeof report.description !== 'string' ||
      !report.description.trim()
    ) {
      return { ok: false, error: 'Report requires a non-empty title and description.' };
    }

    const baseUrl = resolveBackendUrl(payload?.backendUrl);
    if (!baseUrl || !fetchImpl) {
      return { ok: false, error: 'Duplicate check service unavailable.' };
    }

    const ctx = getDiagnosticContext({ app });
    const requestBody = {
      category: report.category,
      title: report.title,
      description: report.description,
      stepsToReproduce: report.stepsToReproduce || '',
      expectedBehavior: report.expectedBehavior || '',
      actualBehavior: report.actualBehavior || '',
      includeDiagnostics: Boolean(report.includeDiagnostics),
      diagnostics: report.includeDiagnostics ? report.diagnostics : null,
      appVersion: ctx.appVersion,
      distributionChannel: ctx.distributionChannel
    };

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      let res;
      try {
        res = await fetchImpl(`${baseUrl}/api/v1/reports/preflight`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || `Preflight returned status ${res.status}.` };
      }
      return {
        ok: true,
        strategy: data.strategy,
        candidates: Array.isArray(data.candidates) ? data.candidates : []
      };
    } catch (err) {
      return {
        ok: false,
        error:
          err?.name === 'AbortError'
            ? 'Duplicate check timed out.'
            : 'Network error while checking for existing issues.'
      };
    }
  });

  ipcMain.handle('feedback-get-issue-status', async (_event, payload = {}) => {
    const issueNumber = Number(payload?.issueNumber);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      return { ok: false, error: 'Invalid issue number.' };
    }
    const baseUrl = resolveBackendUrl(payload?.backendUrl);
    if (!baseUrl || !fetchImpl) {
      return { ok: false, error: 'Feedback service unavailable.' };
    }
    try {
      const res = await fetchImpl(`${baseUrl}/api/v1/reports/status/${issueNumber}`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || `Status ${res.status}` };
      }
      return data;
    } catch {
      return { ok: false, error: 'Network error while checking issue status.' };
    }
  });

  // Safe local data management & retention controls (Phase 7)
  ipcMain.handle('diagnostics-get-storage-stats', async () => {
    try {
      const logStats = logger?.getStats ? logger.getStats() : { fileCount: 0, totalBytes: 0 };
      const dumpStats = crashMonitor?.getDumpStats ? crashMonitor.getDumpStats() : { dumpCount: 0 };
      const incidentStats = crashMonitor?.getIncidentStats
        ? crashMonitor.getIncidentStats()
        : { incidentCount: 0 };
      const reportStats = feedbackStore?.getStats
        ? feedbackStore.getStats()
        : { totalReports: 0, pendingReports: 0, submittedReports: 0 };
      return {
        ok: true,
        stats: {
          logFiles: logStats.fileCount,
          logBytes: logStats.totalBytes,
          crashDumps: dumpStats.dumpCount,
          incidents: incidentStats.incidentCount,
          ...reportStats
        }
      };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to collect storage stats' };
    }
  });

  ipcMain.handle('diagnostics-clear-logs', async () => {
    return logger?.clearLogs ? logger.clearLogs() : { ok: false, error: 'Logger unavailable' };
  });

  ipcMain.handle('diagnostics-clear-crash-dumps', async () => {
    return crashMonitor?.clearCrashDumps
      ? crashMonitor.clearCrashDumps()
      : { ok: false, error: 'Crash monitor unavailable' };
  });

  ipcMain.handle('diagnostics-clear-incidents', async (_event, payload = {}) => {
    return crashMonitor?.clearIncidents
      ? crashMonitor.clearIncidents({ includePending: Boolean(payload?.includePending) })
      : { ok: false, error: 'Crash monitor unavailable' };
  });

  ipcMain.handle('feedback-delete-report', async (_event, reportId) => {
    if (!feedbackStore?.deleteReport) {
      return { ok: false, error: 'Feedback store unavailable' };
    }
    if (typeof reportId !== 'string' || !reportId.trim()) {
      return { ok: false, error: 'Invalid report ID' };
    }
    return feedbackStore.deleteReport(reportId.trim());
  });

  ipcMain.handle('feedback-clear-reports', async (_event, payload = {}) => {
    if (!feedbackStore?.clearReports) {
      return { ok: false, error: 'Feedback store unavailable' };
    }
    return feedbackStore.clearReports({ includePending: Boolean(payload?.includePending) });
  });

  ipcMain.handle('diagnostics-update-retention', async (_event, payload = {}) => {
    if (logger?.setRetention && payload?.maxLogFiles !== undefined) {
      logger.setRetention(payload.maxLogFiles);
    }
    if (crashMonitor?.setDumpRetention && payload?.maxCrashDumps !== undefined) {
      crashMonitor.setDumpRetention(payload.maxCrashDumps);
    }
    return { ok: true };
  });
}

module.exports = {
  registerDiagnosticsHandlers,
  validateLogPayload,
  resolveBackendUrl,
  DEFAULT_FEEDBACK_BACKEND_URL,
  ALLOWED_SUBSYSTEMS
};
