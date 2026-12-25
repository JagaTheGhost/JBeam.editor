/**
 * JBeam.editor - Centralized Diagnostic Logger (Main Process)
 * Structured JSONL logging under app.getPath('userData'), log rotation,
 * retention limits, sensitive-data redaction, and recursive failure protection.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const SEVERITY_LEVELS = ['debug', 'info', 'warn', 'error', 'fatal'];
const SEVERITY_RANK = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  fatal: 4
};

const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per log file
const DEFAULT_MAX_ROTATED_FILES = 5;
const DEFAULT_MAX_STRING_LEN = 4000;
const LOG_BASENAME = 'jbeam-editor';
const LOG_EXT = '.jsonl';

function getCurrentUsername() {
  try {
    return os.userInfo().username || process.env.USERNAME || process.env.USER || '';
  } catch {
    return process.env.USERNAME || process.env.USER || '';
  }
}

/**
 * Redacts personal usernames, user home paths, emails, and auth tokens from strings.
 */
function redactSensitiveString(input, extraUsername = '') {
  if (typeof input !== 'string') return input;
  let out = input;

  // Windows user profile paths: C:\Users\Alice\... or C:/Users/Alice/...
  out = out.replace(/([A-Za-z]:[\\/]+Users[\\/]+)([^\\/\s"']+)/gi, '$1<USER>');
  // macOS / Linux home paths
  out = out.replace(/(\/Users\/)([^/\s"']+)/g, '$1<USER>');
  out = out.replace(/(\/home\/)([^/\s"']+)/g, '$1<USER>');

  // UNC & network share paths (\\server\share\dir\file or //server/share/dir/file)
  out = out.replace(
    /(^|[\s"'(=,])(?:\\\\|\/\/)([^\\/\s"':]+)[\\/]+([^\\/\s"']+)(?:[\\/]+[^\\/\r\n"':;,\)\]]+)*[\\/]+([^\\/\r\n"':;,\)\]\s]+)/g,
    '$1\\\\<UNC_HOST>\\<SHARE>\\<PATH>\\$4'
  );
  out = out.replace(
    /\b(smb|cifs|nfs|afp):\/\/([^/\s"']+)(?:\/[^/\s"']+)*\/([^\s"']+)/gi,
    '$1://<HOST>/<PATH>/$3'
  );

  // Non-profile Windows drive paths (e.g. D:\Projects\Secret\car.jbeam -> D:\<PATH>\car.jbeam)
  out = out.replace(
    /(^|[\s"'(=,/])([A-Za-z]:)([\\/]+)(?!Users[\\/]+<USER>(?:[\\/]|$))(?:[^\\/\r\n"':;,\)\]]+[\\/]+)+([^\\/\r\n"':;,\)\]\s]+)/gi,
    '$1$2$3<PATH>$3$4'
  );

  // Non-home Unix paths (e.g. /mnt/data/secret/car.jbeam -> /<PATH>/car.jbeam)
  out = out.replace(
    /(^|[\s"'(=,])\/(?:mnt|media|tmp|var|opt|srv|private|Volumes)(?:\/[^/\s"':;,\)\]]+)+\/([^/\s"':;,\)\]]+)/g,
    '$1/<PATH>/$2'
  );

  // GitHub / Bearer / generic secret tokens
  out = out.replace(
    /\b(gh[pousr]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,})\b/g,
    '<REDACTED_TOKEN>'
  );
  out = out.replace(/\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1<REDACTED_TOKEN>');

  // Email addresses
  out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<REDACTED_EMAIL>');

  // Explicit OS username if non-trivial (>= 3 chars)
  const uname = extraUsername || getCurrentUsername();
  if (uname && uname.length >= 3) {
    const escaped = uname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '<USER>');
  }

  if (out.length > DEFAULT_MAX_STRING_LEN) {
    out = out.slice(0, DEFAULT_MAX_STRING_LEN) + '...[truncated]';
  }
  return out;
}

/**
 * Safely clones and redacts arbitrary context objects, handling circular references.
 */
function sanitizeValue(val, depth = 0, seen = new WeakSet(), extraUsername = '') {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') return redactSensitiveString(val, extraUsername);
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (typeof val === 'bigint') return String(val);
  if (typeof val === 'function') return '[Function]';

  if (val instanceof Error) {
    return {
      name: redactSensitiveString(val.name || 'Error', extraUsername),
      message: redactSensitiveString(val.message || '', extraUsername),
      stack: redactSensitiveString(val.stack || '', extraUsername)
    };
  }

  if (depth >= 4) return '[MaxDepth]';

  if (typeof val === 'object') {
    if (seen.has(val)) return '[Circular]';
    seen.add(val);

    if (Array.isArray(val)) {
      return val.slice(0, 25).map((item) => sanitizeValue(item, depth + 1, seen, extraUsername));
    }

    const clean = {};
    const keys = Object.keys(val).slice(0, 30);
    for (const k of keys) {
      const lowerKey = k.toLowerCase();
      if (
        lowerKey.includes('password') ||
        lowerKey.includes('token') ||
        lowerKey.includes('secret') ||
        lowerKey.includes('apikey') ||
        lowerKey.includes('authorization')
      ) {
        clean[k] = '<REDACTED>';
      } else {
        clean[k] = sanitizeValue(val[k], depth + 1, seen, extraUsername);
      }
    }
    return clean;
  }

  return String(val);
}

class DiagnosticLogger {
  constructor(options = {}) {
    this.logDir = options.logDir || null;
    this.maxFileBytes = options.maxFileBytes || DEFAULT_MAX_FILE_BYTES;
    this.maxRotatedFiles =
      typeof options.maxRotatedFiles === 'number'
        ? options.maxRotatedFiles
        : DEFAULT_MAX_ROTATED_FILES;
    this.minLevel = options.minLevel || 'info';
    this.appVersion = options.appVersion || 'unknown';
    this.distributionChannel = options.distributionChannel || 'unknown';
    this.username = options.username || getCurrentUsername();
    this._isLogging = false;
    this._initialized = false;
  }

  init({ logDir, appVersion, distributionChannel } = {}) {
    if (logDir) this.logDir = logDir;
    if (appVersion) this.appVersion = appVersion;
    if (distributionChannel) this.distributionChannel = distributionChannel;

    if (this.logDir) {
      try {
        fs.mkdirSync(this.logDir, { recursive: true });
        this._initialized = true;
      } catch {
        this._initialized = false;
      }
    }
  }

  getActiveLogPath() {
    if (!this.logDir) return null;
    return path.join(this.logDir, `${LOG_BASENAME}${LOG_EXT}`);
  }

  getRotatedLogPath(index) {
    if (!this.logDir) return null;
    return path.join(this.logDir, `${LOG_BASENAME}.${index}${LOG_EXT}`);
  }

  _rotateIfNeeded(incomingBytes) {
    const activePath = this.getActiveLogPath();
    if (!activePath || !fs.existsSync(activePath)) return;

    const stat = fs.statSync(activePath);
    if (stat.size + incomingBytes <= this.maxFileBytes) return;

    // Delete oldest file beyond retention limit
    if (this.maxRotatedFiles <= 0) {
      fs.unlinkSync(activePath);
      return;
    }

    const oldest = this.getRotatedLogPath(this.maxRotatedFiles);
    if (oldest && fs.existsSync(oldest)) {
      fs.unlinkSync(oldest);
    }

    // Shift N-1 -> N ... 1 -> 2
    for (let i = this.maxRotatedFiles - 1; i >= 1; i--) {
      const src = this.getRotatedLogPath(i);
      const dst = this.getRotatedLogPath(i + 1);
      if (src && dst && fs.existsSync(src)) {
        fs.renameSync(src, dst);
      }
    }

    // Move active -> .1
    const firstRotated = this.getRotatedLogPath(1);
    if (firstRotated) {
      fs.renameSync(activePath, firstRotated);
    }
  }

  log(entry = {}) {
    // Re-entrancy / recursive logging protection
    if (this._isLogging) return null;
    this._isLogging = true;

    try {
      const rawLevel = typeof entry.level === 'string' ? entry.level.toLowerCase() : 'info';
      const level = SEVERITY_LEVELS.includes(rawLevel) ? rawLevel : 'info';

      if ((SEVERITY_RANK[level] ?? 1) < (SEVERITY_RANK[this.minLevel] ?? 1)) {
        return null;
      }

      const record = {
        ts: entry.ts || new Date().toISOString(),
        level,
        subsystem: redactSensitiveString(
          String(entry.subsystem || 'app').slice(0, 64),
          this.username
        ),
        category: redactSensitiveString(
          String(entry.category || 'general').slice(0, 64),
          this.username
        ),
        message: redactSensitiveString(String(entry.message || ''), this.username),
        appVersion: this.appVersion,
        channel: this.distributionChannel
      };

      if (entry.stack) {
        record.stack = redactSensitiveString(String(entry.stack), this.username);
      }
      if (entry.context !== undefined) {
        record.context = sanitizeValue(entry.context, 0, new WeakSet(), this.username);
      }

      const line = JSON.stringify(record) + '\n';

      if (this.logDir) {
        if (!this._initialized) {
          fs.mkdirSync(this.logDir, { recursive: true });
          this._initialized = true;
        }
        this._rotateIfNeeded(Buffer.byteLength(line, 'utf8'));
        fs.appendFileSync(this.getActiveLogPath(), line, 'utf8');
      }

      return record;
    } catch {
      // Never throw from logger; prevents recursive crash loops
      return null;
    } finally {
      this._isLogging = false;
    }
  }

  debug(subsystem, message, extra = {}) {
    return this.log({ ...extra, level: 'debug', subsystem, message });
  }

  info(subsystem, message, extra = {}) {
    return this.log({ ...extra, level: 'info', subsystem, message });
  }

  warn(subsystem, message, extra = {}) {
    return this.log({ ...extra, level: 'warn', subsystem, message });
  }

  error(subsystem, message, extra = {}) {
    return this.log({ ...extra, level: 'error', subsystem, message });
  }

  fatal(subsystem, message, extra = {}) {
    return this.log({ ...extra, level: 'fatal', subsystem, message });
  }

  /**
   * Reads recent log entries across active + rotated files, skipping malformed lines safely.
   */
  readRecent(limit = 200) {
    if (!this.logDir) return [];
    const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 200));
    const files = [];
    const active = this.getActiveLogPath();
    if (active && fs.existsSync(active)) files.push(active);
    for (let i = 1; i <= this.maxRotatedFiles; i++) {
      const p = this.getRotatedLogPath(i);
      if (p && fs.existsSync(p)) files.push(p);
    }

    const entries = [];
    for (const filePath of files) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const lines = raw.split(/\r?\n/);
        for (let i = lines.length - 1; i >= 0; i--) {
          const line = lines[i].trim();
          if (!line) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed && typeof parsed === 'object') {
              entries.push(parsed);
              if (entries.length >= safeLimit) {
                return entries.reverse();
              }
            }
          } catch {
            // Gracefully skip malformed JSONL lines
          }
        }
      } catch {
        // Ignore unreadable file
      }
    }

    return entries.reverse();
  }

  setRetention(maxRotatedFiles) {
    const val = Number(maxRotatedFiles);
    if (!Number.isFinite(val) || val < 1) {
      this.maxRotatedFiles = DEFAULT_MAX_ROTATED_FILES;
    } else {
      this.maxRotatedFiles = Math.max(1, Math.min(10, Math.floor(val)));
    }
    this._pruneExcessRotatedLogs();
    return this.maxRotatedFiles;
  }

  _pruneExcessRotatedLogs() {
    if (!this.logDir || !fs.existsSync(this.logDir)) return;
    try {
      const entries = fs.readdirSync(this.logDir, { withFileTypes: true });
      const prefix = `${LOG_BASENAME}.`;
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.startsWith(prefix) || !entry.name.endsWith(LOG_EXT)) {
          continue;
        }
        const idxStr = entry.name.slice(prefix.length, -LOG_EXT.length);
        if (!/^\d+$/.test(idxStr)) continue;
        const idx = Number(idxStr);
        if (idx > this.maxRotatedFiles) {
          try {
            fs.unlinkSync(path.join(this.logDir, entry.name));
          } catch {
            // Ignore locked/missing file
          }
        }
      }
    } catch {
      // Ignore dir read error
    }
  }

  getStats() {
    if (!this.logDir || !fs.existsSync(this.logDir)) {
      return { fileCount: 0, totalBytes: 0 };
    }
    let fileCount = 0;
    let totalBytes = 0;
    try {
      const entries = fs.readdirSync(this.logDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && entry.name.startsWith(LOG_BASENAME) && entry.name.endsWith(LOG_EXT)) {
          try {
            const st = fs.statSync(path.join(this.logDir, entry.name));
            fileCount += 1;
            totalBytes += st.size;
          } catch {
            // Skip locked/unreadable file
          }
        }
      }
    } catch {
      // Ignore dir read error
    }
    return { fileCount, totalBytes };
  }

  clearLogs() {
    if (!this.logDir || !fs.existsSync(this.logDir)) {
      return { ok: true, deletedCount: 0 };
    }
    let deletedCount = 0;
    let failedCount = 0;
    try {
      const entries = fs.readdirSync(this.logDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && entry.name.startsWith(LOG_BASENAME) && entry.name.endsWith(LOG_EXT)) {
          try {
            fs.unlinkSync(path.join(this.logDir, entry.name));
            deletedCount += 1;
          } catch {
            failedCount += 1;
          }
        }
      }
      return { ok: failedCount === 0, deletedCount, failedCount };
    } catch (err) {
      return { ok: false, deletedCount, failedCount, error: err?.message || 'Cleanup failed' };
    }
  }
}

const sharedLogger = new DiagnosticLogger();

module.exports = {
  DiagnosticLogger,
  sharedLogger,
  SEVERITY_LEVELS,
  redactSensitiveString,
  sanitizeValue
};
