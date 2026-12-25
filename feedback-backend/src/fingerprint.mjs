/**
 * Deterministic, versioned error fingerprinting and text normalization (Phase 5).
 * Never includes personal usernames or raw filesystem paths in fingerprints.
 */

export const FINGERPRINT_ALGO_VERSION = 'v1';

export const TECHNICAL_CATEGORIES = new Set(['bug', 'crash', 'hang', 'runtime-error']);

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'where',
  'what', 'have', 'been', 'were', 'are', 'was', 'not', 'but', 'can', 'will',
  'error', 'issue', 'bug', 'problem', 'failed', 'failure', 'unable', 'cannot'
]);

/**
 * Normalizes volatile identifiers, paths, timestamps, and addresses.
 */
export function normalizeForFingerprint(text) {
  if (typeof text !== 'string') return '';
  return text
    // ISO timestamps and time strings
    .replace(/\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/gi, '<TS>')
    .replace(/\b\d{2}:\d{2}:\d{2}(?:\.\d+)?\b/g, '<TIME>')
    // Windows and Unix user paths (strip full directory prefix down to basename)
    .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"':)]+(?:[\\/]+[^\\/\s:)]+)*[\\/]+([^\\/\s:)]+)/gi, '<USER_DIR>/$1')
    .replace(/\/(?:Users|home)\/[^/\s"':)]+(?:\/[^/\s:)]+)*\/([^/\s:)]+)/g, '<USER_DIR>/$1')
    .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"':)]+/gi, '<USER_DIR>')
    .replace(/\/(?:Users|home)\/[^/\s"':)]+/g, '<USER_DIR>')
    // Generic file paths with line/col numbers -> keep basename only
    .replace(/(?:[A-Za-z]:[\\/]|\/)(?:[^\\/\s:)]+[\\/])+([^\\/\s:)]+)/g, '$1')
    .replace(/:\d+:\d+\b/g, '')
    // Hex memory addresses and UUIDs
    .replace(/\b0x[0-9a-f]+\b/gi, '<HEX>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    // Collapse standalone numbers > 1 digit (ports, PIDs, timestamps)
    .replace(/\b\d{2,}\b/g, '<NUM>')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPrimaryErrorSignature(report) {
  const entries = report.diagnostics?.entries;
  if (Array.isArray(entries) && entries.length > 0) {
    const errEntry =
      entries.find((e) => e.level === 'fatal' || e.level === 'error') || entries[0];
    const msg = normalizeForFingerprint(errEntry.message || '');
    const stackLines = String(errEntry.stack || '')
      .split(/\r?\n/)
      .map((l) => normalizeForFingerprint(l))
      .filter(Boolean)
      .slice(0, 5);
    return {
      subsystem: normalizeForFingerprint(errEntry.subsystem || ''),
      message: msg,
      stackFrames: stackLines
    };
  }
  return {
    subsystem: '',
    message: normalizeForFingerprint(report.actualBehavior || report.description || ''),
    stackFrames: []
  };
}

export function tokenizeNormalized(text) {
  const norm = normalizeForFingerprint(text)
    .replace(/[^a-z0-9_ ]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return Array.from(new Set(norm));
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes a deterministic fingerprint for technical reports.
 * Non-technical categories (ux, feature-request, general) use keyword-similarity instead.
 */
export async function computeReportFingerprint(report, algoVersion = FINGERPRINT_ALGO_VERSION) {
  if (!report || !TECHNICAL_CATEGORIES.has(report.category)) {
    return {
      strategy: 'keyword-similarity',
      fingerprint: null,
      algoVersion
    };
  }

  const sig = extractPrimaryErrorSignature(report);
  const normTitle = normalizeForFingerprint(report.title || '');
  const normDesc = normalizeForFingerprint(report.description || '').slice(0, 300);

  const canonical = JSON.stringify({
    v: algoVersion,
    category: report.category,
    title: normTitle,
    subsystem: sig.subsystem,
    message: sig.message || normDesc,
    stackFrames: sig.stackFrames
  });

  const hash = await sha256Hex(canonical);
  return {
    strategy: 'technical-fingerprint',
    fingerprint: `${algoVersion}:${hash.slice(0, 32)}`,
    algoVersion
  };
}
