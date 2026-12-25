/**
 * JBeam.editor - Feedback & Diagnostics Center Service (Phase 3)
 * Handles form validation, conditional category fields, sanitized diagnostic snapshots,
 * draft persistence, and local report history (no network/GitHub uploads in Phase 3).
 */
import { getLocalDiagnosticBuffer } from '../../infrastructure/diagnosticsLogger.js';

export const DRAFT_STORAGE_KEY = 'jbeam_feedback_draft_v1';
export const REPORTS_STORAGE_KEY = 'jbeam_feedback_reports_v1';

export const REPORT_CATEGORIES = [
  { value: 'bug', label: 'Bug', description: 'Incorrect editor, parser, or 3D viewport behavior' },
  { value: 'crash', label: 'Crash', description: 'Unexpected application or renderer termination' },
  {
    value: 'hang',
    label: 'Hang / Freeze',
    description: 'Prolonged UI unresponsiveness or deadlock'
  },
  {
    value: 'runtime-error',
    label: 'Runtime Error',
    description: 'Uncaught exception or subsystem failure'
  },
  {
    value: 'ux',
    label: 'Usability Difficulty',
    description: 'Confusing workflow, layout, or control behavior'
  },
  {
    value: 'feature-request',
    label: 'Feature Request',
    description: 'Suggestion for a new capability or enhancement'
  },
  {
    value: 'general',
    label: 'General Feedback',
    description: 'Other comments or impressions about JBeam.editor'
  }
];

export const TECHNICAL_DETAIL_CATEGORIES = new Set(['bug', 'crash', 'hang', 'runtime-error', 'ux']);

export function categorySupportsTechnicalDetails(category) {
  return TECHNICAL_DETAIL_CATEGORIES.has(category);
}

export const REPORT_STATUS_LABELS = {
  'saved-locally': 'Saved locally',
  submitting: 'Submitting...',
  submitted: 'Submitted to GitHub',
  'submission-failed': 'Submission failed (saved locally)'
};

export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `jbeam_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `jbeam_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function createEmptyDraft(category = 'bug') {
  return {
    category,
    title: '',
    description: '',
    stepsToReproduce: '',
    expectedBehavior: '',
    actualBehavior: '',
    includeDiagnostics: false,
    includeHardwareSpecs: false,
    idempotencyKey: createIdempotencyKey()
  };
}

export function sanitizeHardwareSpecs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const cleanField = (val, maxLen = 120) => {
    if (typeof val !== 'string') return 'Unknown';
    const cleaned = val
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1F\x7F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned ? cleaned.slice(0, maxLen) : 'Unknown';
  };
  return {
    cpu: cleanField(raw.cpu, 120),
    gpu: cleanField(raw.gpu, 120),
    ram: cleanField(raw.ram, 32),
    vram: cleanField(raw.vram, 32)
  };
}

export async function fetchHardwareSpecs(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  try {
    if (api?.diagnostics?.getHardwareSpecs) {
      const res = await api.diagnostics.getHardwareSpecs();
      if (res?.ok && res.hardwareSpecs) {
        return sanitizeHardwareSpecs(res.hardwareSpecs);
      }
    }
  } catch {
    // Ignore hardware detection errors and fall back safely
  }
  return {
    cpu: 'Unknown',
    gpu: 'Unknown',
    ram: 'Unknown',
    vram: 'Unknown'
  };
}

export function validateFeedbackDraft(draft) {
  const errors = {};
  const title = typeof draft?.title === 'string' ? draft.title.trim() : '';
  const description = typeof draft?.description === 'string' ? draft.description.trim() : '';
  const validCategory = REPORT_CATEGORIES.some((c) => c.value === draft?.category);

  if (!validCategory) {
    errors.category = 'Please select a valid report category.';
  }
  if (title.length < 4) {
    errors.title = 'Please enter a short descriptive title (at least 4 characters).';
  } else if (title.length > 200) {
    errors.title = 'Title must be 200 characters or fewer.';
  }

  if (description.length < 10) {
    errors.description = 'Please provide a detailed description (at least 10 characters).';
  } else if (description.length > 8000) {
    errors.description = 'Description must be 8,000 characters or fewer.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}

/**
 * Defense-in-depth client-side redaction for any displayed or buffered entries.
 */
export function sanitizeDiagnosticText(input) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/([A-Za-z]:[\\/]+Users[\\/]+)([^\\/\s"']+)/gi, '$1<USER>')
    .replace(/(\/Users\/)([^/\s"']+)/g, '$1<USER>')
    .replace(/(\/home\/)([^/\s"']+)/g, '$1<USER>')
    .replace(
      /(^|[\s"'(=,])(?:\\\\|\/\/)([^\\/\s"':]+)[\\/]+([^\\/\s"']+)(?:[\\/]+[^\\/\r\n"':;,\)\]]+)*[\\/]+([^\\/\r\n"':;,\)\]\s]+)/g,
      '$1\\\\<UNC_HOST>\\<SHARE>\\<PATH>\\$4'
    )
    .replace(
      /\b(smb|cifs|nfs|afp):\/\/([^/\s"']+)(?:\/[^/\s"']+)*\/([^\s"']+)/gi,
      '$1://<HOST>/<PATH>/$3'
    )
    .replace(
      /(^|[\s"'(=,/])([A-Za-z]:)([\\/]+)(?!Users[\\/]+<USER>(?:[\\/]|$))(?:[^\\/\r\n"':;,\)\]]+[\\/]+)+([^\\/\r\n"':;,\)\]\s]+)/gi,
      '$1$2$3<PATH>$3$4'
    )
    .replace(
      /(^|[\s"'(=,])\/(?:mnt|media|tmp|var|opt|srv|private|Volumes)(?:\/[^/\s"':;,\)\]]+)+\/([^/\s"':;,\)\]]+)/g,
      '$1/<PATH>/$2'
    )
    .replace(/\b(gh[pousr]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,})\b/g, '<REDACTED_TOKEN>')
    .replace(/\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1<REDACTED_TOKEN>')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<REDACTED_EMAIL>');
}

export function sanitizeLogEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  return {
    ts: entry.ts || '',
    level: entry.level || 'info',
    subsystem: sanitizeDiagnosticText(String(entry.subsystem || 'app')),
    category: sanitizeDiagnosticText(String(entry.category || 'general')),
    message: sanitizeDiagnosticText(String(entry.message || '')),
    ...(entry.stack ? { stack: sanitizeDiagnosticText(String(entry.stack)) } : {})
  };
}

export async function loadFeedbackDraft(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  try {
    if (api?.feedback?.loadDraft) {
      const res = await api.feedback.loadDraft();
      if (res?.ok && res.draft) {
        return { ...createEmptyDraft(), ...res.draft };
      }
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...createEmptyDraft(), ...parsed };
        }
      }
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export async function saveFeedbackDraft(
  draft,
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  try {
    if (api?.feedback?.saveDraft) {
      const res = await api.feedback.saveDraft(draft);
      if (res?.ok) return true;
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      return true;
    }
  } catch {
    // Ignore quota errors
  }
  return false;
}

export async function clearFeedbackDraft(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  try {
    if (api?.feedback?.clearDraft) {
      await api.feedback.clearDraft();
    }
  } catch {
    // Ignore
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function getLocalReports(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  try {
    if (api?.feedback?.getReports) {
      const res = await api.feedback.getReports();
      if (res?.ok && Array.isArray(res.reports)) {
        return res.reports;
      }
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(REPORTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // Ignore
  }
  return [];
}

export async function saveLocalReport(
  report,
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  const validation = validateFeedbackDraft(report);
  if (!validation.valid) {
    return { ok: false, error: Object.values(validation.errors)[0] };
  }

  const sanitizedReport = {
    category: report.category,
    title: sanitizeDiagnosticText(report.title.trim()),
    description: sanitizeDiagnosticText(report.description.trim()),
    stepsToReproduce: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.stepsToReproduce || '').trim())
      : '',
    expectedBehavior: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.expectedBehavior || '').trim())
      : '',
    actualBehavior: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.actualBehavior || '').trim())
      : '',
    includeDiagnostics: Boolean(report.includeDiagnostics),
    diagnostics: report.includeDiagnostics && report.diagnostics ? report.diagnostics : null,
    includeHardwareSpecs: Boolean(report.includeHardwareSpecs),
    hardwareSpecs:
      report.includeHardwareSpecs && report.hardwareSpecs
        ? sanitizeHardwareSpecs(report.hardwareSpecs)
        : null
  };

  try {
    if (api?.feedback?.saveReport) {
      const res = await api.feedback.saveReport(sanitizedReport);
      if (res?.ok) return res;
      if (res?.error) return res;
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const existing = await getLocalReports(null);
      const entry = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        status: 'saved-locally',
        ...sanitizedReport
      };
      const updated = [entry, ...existing].slice(0, 100);
      localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(updated));
      await clearFeedbackDraft(null);
      return { ok: true, report: entry };
    }
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to save report locally' };
  }
  return { ok: false, error: 'Local storage unavailable' };
}

export async function deleteLocalReport(
  reportId,
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  const targetId = typeof reportId === 'string' ? reportId.trim() : '';
  if (!targetId) {
    return { ok: false, deleted: false, error: 'Report ID is required' };
  }

  const hasElectronFeedbackBridge = Boolean(api?.feedback?.getReports);
  if (hasElectronFeedbackBridge) {
    if (typeof api?.feedback?.deleteReport !== 'function') {
      return {
        ok: false,
        deleted: false,
        error: 'Delete report IPC is unavailable. Please restart the application to reload preload.'
      };
    }
    try {
      const res = await api.feedback.deleteReport(targetId);
      return res && typeof res === 'object'
        ? res
        : { ok: false, deleted: false, error: 'Failed to delete local report' };
    } catch (err) {
      return { ok: false, deleted: false, error: err?.message || 'Failed to delete local report' };
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const existing = await getLocalReports(null);
      const retained = existing.filter((r) => r?.id !== targetId);
      const deleted = retained.length !== existing.length;
      if (retained.length === 0) {
        localStorage.removeItem(REPORTS_STORAGE_KEY);
      } else {
        localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(retained));
      }
      return { ok: true, deleted };
    }
  } catch (err) {
    return { ok: false, deleted: false, error: err?.message || 'Failed to delete local report' };
  }
  return { ok: false, deleted: false, error: 'Local storage unavailable' };
}

export async function clearLocalReports(
  { includePending = false } = {},
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  const hasElectronFeedbackBridge = Boolean(api?.feedback?.getReports);
  if (hasElectronFeedbackBridge) {
    if (typeof api?.feedback?.clearReports !== 'function') {
      return {
        ok: false,
        deletedCount: 0,
        error: 'Clear reports IPC is unavailable. Please restart the application to reload preload.'
      };
    }
    try {
      const res = await api.feedback.clearReports({ includePending: Boolean(includePending) });
      return res && typeof res === 'object'
        ? res
        : { ok: false, deletedCount: 0, error: 'Failed to clear local reports' };
    } catch (err) {
      return { ok: false, deletedCount: 0, error: err?.message || 'Failed to clear local reports' };
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const existing = await getLocalReports(null);
      const retained = includePending ? [] : existing.filter((r) => r?.status !== 'submitted');
      const deletedCount = existing.length - retained.length;
      if (retained.length === 0) {
        localStorage.removeItem(REPORTS_STORAGE_KEY);
      } else {
        localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(retained));
      }
      return {
        ok: true,
        deletedCount,
        preservedPendingCount: retained.length
      };
    }
  } catch (err) {
    return { ok: false, deletedCount: 0, error: err?.message || 'Failed to clear local reports' };
  }
  return { ok: false, deletedCount: 0, error: 'Local storage unavailable' };
}

export async function fetchDiagnosticSnapshot(
  limit = 150,
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  let context = null;
  let entries = [];

  try {
    if (api?.diagnostics?.getContext) {
      const ctxRes = await api.diagnostics.getContext();
      if (ctxRes?.ok) context = ctxRes.context;
    }
  } catch {
    // Ignore
  }

  try {
    if (api?.diagnostics?.getRecentLogs) {
      const logRes = await api.diagnostics.getRecentLogs(limit);
      if (logRes?.ok && Array.isArray(logRes.entries)) {
        entries = logRes.entries.map(sanitizeLogEntry).filter(Boolean);
      }
    }
  } catch {
    // Ignore
  }

  if (entries.length === 0) {
    entries = getLocalDiagnosticBuffer().map(sanitizeLogEntry).filter(Boolean);
  }

  if (!context && typeof navigator !== 'undefined') {
    context = {
      appVersion: 'web',
      distributionChannel: 'browser',
      platform: navigator.platform || 'unknown',
      userAgent: sanitizeDiagnosticText(navigator.userAgent || '')
    };
  }

  return { context, entries };
}

export async function exportDiagnosticLogs(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  if (api?.diagnostics?.exportLogs) {
    return await api.diagnostics.exportLogs();
  }
  return { canceled: true, error: 'Log export requires the desktop Electron app.' };
}

export async function fetchCrashIncidents(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  try {
    if (api?.diagnostics?.getIncidents) {
      const res = await api.diagnostics.getIncidents();
      if (res?.ok && Array.isArray(res.incidents)) {
        return res.incidents;
      }
    }
  } catch {
    // Ignore
  }
  return [];
}

/**
 * Runs server-side duplicate detection preflight before creating a GitHub issue.
 */
export async function checkDuplicateIssues(
  report,
  { backendUrl = '' } = {},
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  const validation = validateFeedbackDraft(report);
  if (!validation.valid) {
    return { ok: false, error: Object.values(validation.errors)[0], candidates: [] };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      offline: true,
      candidates: [],
      error: 'You appear to be offline. Duplicate check cannot run.'
    };
  }

  const sanitizedReport = {
    category: report.category,
    title: sanitizeDiagnosticText(report.title.trim()),
    description: sanitizeDiagnosticText(report.description.trim()),
    stepsToReproduce: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.stepsToReproduce || '').trim())
      : '',
    expectedBehavior: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.expectedBehavior || '').trim())
      : '',
    actualBehavior: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.actualBehavior || '').trim())
      : '',
    includeDiagnostics: Boolean(report.includeDiagnostics),
    diagnostics: report.includeDiagnostics && report.diagnostics ? report.diagnostics : null
  };

  if (api?.feedback?.preflight) {
    try {
      const res = await api.feedback.preflight({
        report: sanitizedReport,
        backendUrl: backendUrl || undefined
      });
      if (res?.ok) {
        return {
          ok: true,
          strategy: res.strategy || 'technical-fingerprint',
          candidates: Array.isArray(res.candidates) ? res.candidates : []
        };
      }
      return {
        ok: false,
        candidates: [],
        error: res?.error || 'Duplicate check could not be completed.'
      };
    } catch (err) {
      return {
        ok: false,
        candidates: [],
        error: err?.message || 'Duplicate check failed.'
      };
    }
  }

  return {
    ok: false,
    candidates: [],
    error: 'Duplicate check requires the desktop Electron app.'
  };
}

/**
 * Submits a validated feedback report to the configured backend (preserving local persistence).
 * Never claims success without backend confirmation containing issueNumber and issueUrl.
 */
export async function submitFeedbackReport(
  report,
  { backendUrl = '' } = {},
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  const validation = validateFeedbackDraft(report);
  if (!validation.valid) {
    return { ok: false, error: Object.values(validation.errors)[0] };
  }

  const sanitizedReport = {
    ...(report.id ? { id: report.id } : {}),
    idempotencyKey: report.idempotencyKey || createIdempotencyKey(),
    submissionMode: report.submissionMode === 'attach_comment' ? 'attach_comment' : 'create_new',
    ...(report.targetIssueNumber ? { targetIssueNumber: Number(report.targetIssueNumber) } : {}),
    confirmNewIssue: Boolean(report.confirmNewIssue),
    isRegression: Boolean(report.isRegression),
    category: report.category,
    title: sanitizeDiagnosticText(report.title.trim()),
    description: sanitizeDiagnosticText(report.description.trim()),
    stepsToReproduce: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.stepsToReproduce || '').trim())
      : '',
    expectedBehavior: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.expectedBehavior || '').trim())
      : '',
    actualBehavior: categorySupportsTechnicalDetails(report.category)
      ? sanitizeDiagnosticText((report.actualBehavior || '').trim())
      : '',
    includeDiagnostics: Boolean(report.includeDiagnostics),
    diagnostics: report.includeDiagnostics && report.diagnostics ? report.diagnostics : null,
    includeHardwareSpecs: Boolean(report.includeHardwareSpecs),
    hardwareSpecs:
      report.includeHardwareSpecs && report.hardwareSpecs
        ? sanitizeHardwareSpecs(report.hardwareSpecs)
        : null
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const localRes = await saveLocalReport(sanitizedReport, api);
    return {
      ok: false,
      offline: true,
      report: localRes.report || null,
      error: 'You appear to be offline. Your report has been saved locally and can be retried.'
    };
  }

  if (api?.feedback?.submitReport) {
    try {
      const res = await api.feedback.submitReport({
        report: sanitizedReport,
        backendUrl: backendUrl || undefined
      });
      if (res?.ok && res?.issueNumber && res?.issueUrl) {
        return {
          ok: true,
          report: res.report,
          issueNumber: res.issueNumber,
          issueUrl: res.issueUrl,
          newlyCreated: Boolean(res.newlyCreated)
        };
      }
      return {
        ok: false,
        report: res?.report || null,
        error: res?.error || 'Backend submission failed. Report retained locally.'
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Unable to submit report. Report retained locally.'
      };
    }
  }

  // Browser fallback without Electron IPC: save locally and report unavailability
  const localRes = await saveLocalReport(sanitizedReport, null);
  return {
    ok: false,
    report: localRes.report || null,
    error: 'Remote submission requires the desktop Electron app. Report saved locally.'
  };
}
