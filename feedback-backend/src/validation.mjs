/**
 * Server-side schema validation, sanitization, and allowlisted label mapping.
 */

export const MAX_PAYLOAD_BYTES = 131072; // 128 KB

export const ALLOWED_CATEGORIES = new Set([
  'bug',
  'crash',
  'hang',
  'runtime-error',
  'ux',
  'feature-request',
  'general'
]);

export const CATEGORY_LABELS = {
  bug: ['bug', 'user-feedback', 'automated-report'],
  crash: ['crash', 'bug', 'automated-report'],
  hang: ['hang', 'bug', 'automated-report'],
  'runtime-error': ['runtime-error', 'bug', 'automated-report'],
  ux: ['ux', 'user-feedback', 'automated-report'],
  'feature-request': ['enhancement', 'user-feedback', 'automated-report'],
  general: ['feedback', 'user-feedback', 'automated-report']
};

export const ALLOWED_CHANNELS = new Set([
  'microsoft-store',
  'github-release',
  'development',
  'browser',
  'unknown'
]);

export function sanitizeText(input, maxLen = 4000) {
  if (typeof input !== 'string') return '';
  let out = input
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
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<REDACTED_EMAIL>')
    // Strip control characters except newline/tab
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  if (out.length > maxLen) {
    out = out.slice(0, maxLen) + '...[truncated]';
  }
  return out.trim();
}

export const ALLOWED_HARDWARE_KEYS = new Set(['cpu', 'gpu', 'ram', 'vram']);

export function validateAndSanitizeHardwareSpecs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'hardwareSpecs must be a plain object.' };
  }
  const keys = Object.keys(raw);
  for (const key of keys) {
    if (!ALLOWED_HARDWARE_KEYS.has(key)) {
      return { valid: false, error: `Unexpected hardware specification field: ${key}` };
    }
  }
  const limits = { cpu: 120, gpu: 120, ram: 32, vram: 32 };
  const sanitized = {};
  for (const key of ALLOWED_HARDWARE_KEYS) {
    const val = raw[key];
    if (typeof val !== 'string') {
      return { valid: false, error: `hardwareSpecs.${key} must be a string.` };
    }
    const maxLen = limits[key];
    if (val.length > maxLen * 2) {
      return { valid: false, error: `hardwareSpecs.${key} exceeds maximum length.` };
    }
    const cleaned = sanitizeText(val, maxLen);
    sanitized[key] = cleaned || 'Unknown';
  }
  return { valid: true, hardwareSpecs: sanitized };
}

export function sanitizeDiagnosticsSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  let context = null;
  if (raw.context && typeof raw.context === 'object' && !Array.isArray(raw.context)) {
    context = {
      appVersion: sanitizeText(String(raw.context.appVersion || 'unknown'), 32),
      distributionChannel: ALLOWED_CHANNELS.has(raw.context.distributionChannel)
        ? raw.context.distributionChannel
        : 'unknown',
      electronVersion: sanitizeText(String(raw.context.electronVersion || 'unknown'), 32),
      chromiumVersion: sanitizeText(String(raw.context.chromiumVersion || 'unknown'), 32),
      nodeVersion: sanitizeText(String(raw.context.nodeVersion || 'unknown'), 32),
      platform: sanitizeText(String(raw.context.platform || 'unknown'), 32),
      osRelease: sanitizeText(String(raw.context.osRelease || 'unknown'), 64),
      arch: sanitizeText(String(raw.context.arch || 'unknown'), 32)
    };
  }

  const entries = [];
  if (Array.isArray(raw.entries)) {
    for (const item of raw.entries.slice(0, 50)) {
      if (!item || typeof item !== 'object') continue;
      const msg = sanitizeText(String(item.message || ''), 1000);
      if (!msg) continue;
      entries.push({
        ts: sanitizeText(String(item.ts || ''), 40),
        level: ['debug', 'info', 'warn', 'error', 'fatal'].includes(item.level)
          ? item.level
          : 'info',
        subsystem: sanitizeText(String(item.subsystem || 'app'), 32),
        category: sanitizeText(String(item.category || 'general'), 32),
        message: msg,
        ...(item.stack ? { stack: sanitizeText(String(item.stack), 1500) } : {})
      });
    }
  }

  return { context, entries };
}

export function validatePreflightPayload(body) {
  return validateReportCore(body, { requireIdempotencyKey: false });
}

export function validateSubmitPayload(body) {
  return validateReportCore(body, { requireIdempotencyKey: true });
}

function validateReportCore(body, { requireIdempotencyKey }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }

  let idempotencyKey = '';
  if (requireIdempotencyKey) {
    idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey)) {
      return {
        valid: false,
        error: 'idempotencyKey must be 8-128 alphanumeric, dash, or underscore characters.'
      };
    }
  }

  const submissionMode = body.submissionMode === 'attach_comment' ? 'attach_comment' : 'create_new';
  let targetIssueNumber = null;
  if (submissionMode === 'attach_comment') {
    const parsedNum = Number(body.targetIssueNumber);
    if (!Number.isInteger(parsedNum) || parsedNum <= 0) {
      return { valid: false, error: 'targetIssueNumber must be a positive integer.' };
    }
    targetIssueNumber = parsedNum;
  }

  const category = typeof body.category === 'string' ? body.category.trim() : '';
  if (!ALLOWED_CATEGORIES.has(category)) {
    return { valid: false, error: 'Invalid report category.' };
  }

  const title = sanitizeText(body.title, 200);
  if (title.length < 4) {
    return { valid: false, error: 'Title must be at least 4 characters.' };
  }

  const description = sanitizeText(body.description, 8000);
  if (description.length < 10) {
    return { valid: false, error: 'Description must be at least 10 characters.' };
  }

  const includeDiagnostics = body.includeDiagnostics === true;
  const diagnostics = includeDiagnostics ? sanitizeDiagnosticsSnapshot(body.diagnostics) : null;

  const includeHardwareSpecs = body.includeHardwareSpecs === true;
  let hardwareSpecs = null;
  if (includeHardwareSpecs) {
    const hwCheck = validateAndSanitizeHardwareSpecs(body.hardwareSpecs);
    if (!hwCheck.valid) {
      return { valid: false, error: hwCheck.error };
    }
    hardwareSpecs = hwCheck.hardwareSpecs;
  }

  const appVersion = sanitizeText(String(body.appVersion || 'unknown'), 32) || 'unknown';
  const distributionChannel = ALLOWED_CHANNELS.has(body.distributionChannel)
    ? body.distributionChannel
    : 'unknown';

  return {
    valid: true,
    report: {
      idempotencyKey,
      submissionMode,
      targetIssueNumber,
      confirmNewIssue: body.confirmNewIssue === true,
      isRegression: body.isRegression === true,
      category,
      labels: CATEGORY_LABELS[category],
      title,
      description,
      stepsToReproduce: sanitizeText(body.stepsToReproduce || '', 4000),
      expectedBehavior: sanitizeText(body.expectedBehavior || '', 2000),
      actualBehavior: sanitizeText(body.actualBehavior || '', 2000),
      includeDiagnostics,
      diagnostics,
      includeHardwareSpecs,
      hardwareSpecs,
      appVersion,
      distributionChannel
    }
  };
}
