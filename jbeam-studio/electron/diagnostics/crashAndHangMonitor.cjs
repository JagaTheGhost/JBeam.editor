/**
 * JBeam.editor - Native Crash, Renderer Crash, Hang & Unexpected Shutdown Monitor (Phase 6)
 *
 * - Configures Electron's Crashpad (crashReporter.start with uploadToServer: false)
 *   storing dumps under app.getPath('userData')/crashDumps (MSIX-compatible).
 * - Monitors render-process-gone, unresponsive, responsive, and bounded renderer heartbeats.
 * - Tracks session start/clean shutdown markers to detect unexpected previous shutdowns.
 * - Never exposes raw filesystem paths or crash dump contents to the renderer.
 * - Note: Renderer heartbeat detects renderer stalls only; main-process event-loop stalls
 *   would require an out-of-process utility/watchdog and are not claimed by renderer heartbeats.
 */
const fs = require('fs');
const path = require('path');

const MAX_RETAINED_DUMPS = 5;
const MAX_INCIDENTS = 20;
const HEARTBEAT_TIMEOUT_MS = 90000; // 90s while focused & not in a heavy JBeam/DAE workload
const REPEATED_CRASH_WINDOW_MS = 5 * 60 * 1000;

class CrashAndHangMonitor {
  constructor(options = {}) {
    this.userDataDir = options.userDataDir || null;
    this.crashDumpsDir = options.crashDumpsDir || null;
    this.appVersion = options.appVersion || 'unknown';
    this.distributionChannel = options.distributionChannel || 'unknown';
    this.logger = options.logger || null;
    this.crashReporter = options.crashReporter || null;
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs || HEARTBEAT_TIMEOUT_MS;
    this.maxRetainedDumps =
      typeof options.maxRetainedDumps === 'number' ? options.maxRetainedDumps : MAX_RETAINED_DUMPS;

    this.sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.crashReporterAvailable = false;
    this.activeHangs = new Map(); // webContentsId -> { id, startedAt, windowType }
    this.recentCrashTimestamps = [];
    this.heartbeatState = {
      lastBeatAt: Date.now(),
      isBusy: false,
      isVisible: true,
      hangReported: false
    };
    this._heartbeatTimer = null;
    this._pendingRecoveryIncident = null;
  }

  _getDiagDir() {
    return this.userDataDir ? path.join(this.userDataDir, 'diagnostics') : null;
  }

  _getSessionFile() {
    const dir = this._getDiagDir();
    return dir ? path.join(dir, 'session-state.json') : null;
  }

  _getIncidentsFile() {
    const dir = this._getDiagDir();
    return dir ? path.join(dir, 'incidents.json') : null;
  }

  _ensureDirs() {
    const dir = this._getDiagDir();
    if (dir) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (this.crashDumpsDir) {
      fs.mkdirSync(this.crashDumpsDir, { recursive: true });
    }
  }

  /**
   * Initializes Crashpad with uploadToServer: false and evaluates previous session state.
   */
  init({ app, crashReporter, userDataDir, appVersion, distributionChannel, logger } = {}) {
    if (userDataDir) this.userDataDir = userDataDir;
    if (appVersion) this.appVersion = appVersion;
    if (distributionChannel) this.distributionChannel = distributionChannel;
    if (logger) this.logger = logger;
    if (crashReporter) this.crashReporter = crashReporter;

    if (this.userDataDir && !this.crashDumpsDir) {
      this.crashDumpsDir = path.join(this.userDataDir, 'crashDumps');
    }

    try {
      this._ensureDirs();
    } catch {
      // Degrade gracefully if storage is unavailable
    }

    // 1. Configure Crashpad before windows are created (never upload dumps automatically)
    if (app && typeof app.setPath === 'function' && this.crashDumpsDir) {
      try {
        app.setPath('crashDumps', this.crashDumpsDir);
      } catch {
        // Ignore if setPath fails
      }
    }

    if (this.crashReporter && typeof this.crashReporter.start === 'function') {
      try {
        this.crashReporter.start({
          productName: 'JBeam.editor',
          companyName: 'JBeam.editor',
          uploadToServer: false,
          ignoreSystemCrashHandler: false,
          compress: true,
          extra: {
            appVersion: String(this.appVersion),
            distributionChannel: String(this.distributionChannel)
          }
        });
        this.crashReporterAvailable = true;
      } catch (err) {
        this.crashReporterAvailable = false;
        this.logger?.warn('main', 'Native crashReporter unavailable; degrading gracefully', {
          category: 'crash-reporter-init',
          context: { reason: err?.message || 'init-failed' }
        });
      }
    }

    // 2. Evaluate previous session & check for new local crash dumps
    this._evaluatePreviousSession();
    this._scanAndPruneCrashDumps();

    // 3. Write active session marker
    this._writeSessionMarker({ cleanShutdown: false });
  }

  _readJsonSafe(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  _writeSessionMarker({ cleanShutdown }) {
    const file = this._getSessionFile();
    if (!file) return;
    try {
      this._ensureDirs();
      fs.writeFileSync(
        file,
        JSON.stringify(
          {
            sessionId: this.sessionId,
            cleanShutdown: Boolean(cleanShutdown),
            appVersion: this.appVersion,
            distributionChannel: this.distributionChannel,
            updatedAt: new Date().toISOString()
          },
          null,
          2
        ),
        'utf8'
      );
    } catch {
      // Ignore write failures
    }
  }

  _evaluatePreviousSession() {
    const file = this._getSessionFile();
    const prev = this._readJsonSafe(file);
    if (!prev) {
      // First launch or missing/corrupt marker -> do not falsely report a crash
      return null;
    }

    if (prev.cleanShutdown === false && prev.appVersion === this.appVersion) {
      const incident = this.recordIncident({
        type: 'unexpected-shutdown',
        severity: 'warn',
        summary: 'The previous JBeam.editor session did not shut down cleanly.',
        previousSessionId: prev.sessionId || null,
        appVersion: prev.appVersion || this.appVersion,
        distributionChannel: prev.distributionChannel || this.distributionChannel
      });
      this._pendingRecoveryIncident = incident;
      return incident;
    }

    return null;
  }

  _scanAndPruneCrashDumps() {
    if (!this.crashDumpsDir || !fs.existsSync(this.crashDumpsDir)) return;

    const dumpFiles = [];
    const walk = (dir, depth = 0) => {
      if (depth > 2) return;
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full, depth + 1);
          } else if (entry.name.toLowerCase().endsWith('.dmp')) {
            const stat = fs.statSync(full);
            dumpFiles.push({ full, mtimeMs: stat.mtimeMs });
          }
        }
      } catch {
        // Ignore unreadable subdir
      }
    };

    walk(this.crashDumpsDir);
    dumpFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);

    // Prune older dumps beyond retention limit
    for (let i = this.maxRetainedDumps; i < dumpFiles.length; i++) {
      try {
        fs.unlinkSync(dumpFiles[i].full);
      } catch {
        // Ignore unlink errors
      }
    }

    const sessionFile = this._getSessionFile();
    const prevSession = this._readJsonSafe(sessionFile);
    const prevTs = prevSession?.updatedAt ? Date.parse(prevSession.updatedAt) : 0;

    if (
      dumpFiles.length > 0 &&
      dumpFiles[0].mtimeMs > prevTs - 60000 &&
      prevSession?.cleanShutdown === false
    ) {
      const incident = this.recordIncident({
        type: 'native-crash',
        severity: 'fatal',
        summary: 'A native crash dump was recorded during the previous session.',
        appVersion: prevSession?.appVersion || this.appVersion,
        distributionChannel: prevSession?.distributionChannel || this.distributionChannel
      });
      this._pendingRecoveryIncident = incident;
    }
  }

  markCleanShutdown() {
    this.stopHeartbeatMonitor();
    this._writeSessionMarker({ cleanShutdown: true });
  }

  getIncidents() {
    const file = this._getIncidentsFile();
    const data = this._readJsonSafe(file);
    return Array.isArray(data) ? data : [];
  }

  recordIncident(incidentInput) {
    const id = `inc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const incident = {
      id,
      timestamp: new Date().toISOString(),
      type: incidentInput.type || 'runtime-error',
      severity: incidentInput.severity || 'error',
      summary: String(incidentInput.summary || 'Application incident detected').slice(0, 300),
      reason: incidentInput.reason ? String(incidentInput.reason).slice(0, 64) : undefined,
      exitCode: typeof incidentInput.exitCode === 'number' ? incidentInput.exitCode : undefined,
      durationMs:
        typeof incidentInput.durationMs === 'number' ? incidentInput.durationMs : undefined,
      repeated: Boolean(incidentInput.repeated),
      appVersion: incidentInput.appVersion || this.appVersion,
      distributionChannel: incidentInput.distributionChannel || this.distributionChannel,
      acknowledged: false
    };

    const file = this._getIncidentsFile();
    if (file) {
      try {
        this._ensureDirs();
        const existing = this.getIncidents();
        const updated = [incident, ...existing].slice(0, MAX_INCIDENTS);
        fs.writeFileSync(file, JSON.stringify(updated, null, 2), 'utf8');
      } catch {
        // Ignore persistence errors
      }
    }

    this.logger?.log({
      level: incident.severity,
      subsystem: 'crash-monitor',
      category: incident.type,
      message: incident.summary,
      context: {
        incidentId: incident.id,
        reason: incident.reason,
        exitCode: incident.exitCode,
        durationMs: incident.durationMs,
        repeated: incident.repeated
      }
    });

    return incident;
  }

  getPendingRecoveryIncident() {
    return this._pendingRecoveryIncident;
  }

  dismissRecoveryIncident(incidentId) {
    if (
      this._pendingRecoveryIncident &&
      (!incidentId || this._pendingRecoveryIncident.id === incidentId)
    ) {
      this._pendingRecoveryIncident = null;
    }
    const file = this._getIncidentsFile();
    if (!file) return true;
    try {
      const existing = this.getIncidents();
      const updated = existing.map((inc) =>
        !incidentId || inc.id === incidentId ? { ...inc, acknowledged: true } : inc
      );
      fs.writeFileSync(file, JSON.stringify(updated, null, 2), 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Attaches crash & unresponsive listeners to a BrowserWindow.
   */
  attachWindowMonitors(win, windowType = 'main') {
    if (!win || !win.webContents) return;
    const wcId = win.webContents.id || 1;

    win.webContents.on('render-process-gone', (_event, details) => {
      const reason = details?.reason || 'unknown';
      const exitCode = details?.exitCode;

      // Clean up any active hang on this renderer before recording crash
      const activeHang = this.activeHangs.get(wcId);
      if (activeHang) {
        this.activeHangs.delete(wcId);
      }

      if (reason === 'clean-exit') return;

      const now = Date.now();
      this.recentCrashTimestamps = this.recentCrashTimestamps.filter(
        (ts) => now - ts <= REPEATED_CRASH_WINDOW_MS
      );
      this.recentCrashTimestamps.push(now);
      const repeated = this.recentCrashTimestamps.length >= 2;

      const incident = this.recordIncident({
        type: 'renderer-crash',
        severity: 'fatal',
        summary: `Renderer (${windowType}) terminated unexpectedly (${reason}).`,
        reason,
        exitCode,
        durationMs: activeHang ? now - activeHang.startedAt : undefined,
        repeated
      });

      this._pendingRecoveryIncident = incident;
    });

    win.on('unresponsive', () => {
      // Deduplicate continuous hang events for the same window
      if (this.activeHangs.has(wcId)) return;
      const startedAt = Date.now();
      const hangId = `hang_${startedAt}`;
      this.activeHangs.set(wcId, { id: hangId, startedAt, windowType });
    });

    win.on('responsive', () => {
      const activeHang = this.activeHangs.get(wcId);
      if (!activeHang) return;
      this.activeHangs.delete(wcId);

      const durationMs = Math.max(0, Date.now() - activeHang.startedAt);
      const incident = this.recordIncident({
        type: 'renderer-hang',
        severity: 'warn',
        summary: `Window (${windowType}) recovered after being unresponsive for ${(durationMs / 1000).toFixed(1)}s.`,
        durationMs
      });
      this._pendingRecoveryIncident = incident;
    });

    win.on('show', () => this.setWindowVisibility(true));
    win.on('focus', () => this.setWindowVisibility(true));
    win.on('blur', () => this.setWindowVisibility(false));
    win.on('hide', () => this.setWindowVisibility(false));
    win.on('minimize', () => this.setWindowVisibility(false));
    win.on('restore', () => this.setWindowVisibility(true));
    win.on('closed', () => {
      this.activeHangs.delete(wcId);
    });
  }

  recordHeartbeat({ isBusy = false } = {}) {
    this.heartbeatState.lastBeatAt = Date.now();
    this.heartbeatState.isBusy = Boolean(isBusy);
    this.heartbeatState.hangReported = false;
  }

  setWindowVisibility(isVisible) {
    this.heartbeatState.isVisible = Boolean(isVisible);
    if (isVisible) {
      this.heartbeatState.lastBeatAt = Date.now();
    }
  }

  checkHeartbeat(now = Date.now()) {
    if (!this.heartbeatState.isVisible || this.heartbeatState.isBusy) {
      return null;
    }
    // If native unresponsive already captured the hang, don't duplicate
    if (this.activeHangs.size > 0 || this.heartbeatState.hangReported) {
      return null;
    }

    const elapsed = now - this.heartbeatState.lastBeatAt;
    if (elapsed >= this.heartbeatTimeoutMs) {
      this.heartbeatState.hangReported = true;
      const incident = this.recordIncident({
        type: 'renderer-hang',
        severity: 'warn',
        summary: `Renderer heartbeat stalled for ${(elapsed / 1000).toFixed(1)}s.`,
        durationMs: elapsed
      });
      this._pendingRecoveryIncident = incident;
      return incident;
    }
    return null;
  }

  startHeartbeatMonitor() {
    if (this._heartbeatTimer) return;
    this._heartbeatTimer = setInterval(() => {
      this.checkHeartbeat();
    }, 10000);
    if (typeof this._heartbeatTimer.unref === 'function') {
      this._heartbeatTimer.unref();
    }
  }

  stopHeartbeatMonitor() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
  }

  setDumpRetention(maxDumps) {
    const val = Number(maxDumps);
    if (!Number.isFinite(val) || val < 0) {
      this.maxRetainedDumps = MAX_RETAINED_DUMPS;
    } else {
      this.maxRetainedDumps = Math.max(0, Math.min(10, Math.floor(val)));
    }
    this._pruneExcessDumps();
    return this.maxRetainedDumps;
  }

  _pruneExcessDumps() {
    const dumps = this._collectDumpPaths();
    if (dumps.length <= this.maxRetainedDumps) return;
    const withMtime = dumps
      .map((full) => {
        try {
          return { full, mtimeMs: fs.statSync(full).mtimeMs };
        } catch {
          return { full, mtimeMs: 0 };
        }
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (let i = this.maxRetainedDumps; i < withMtime.length; i++) {
      try {
        fs.unlinkSync(withMtime[i].full);
      } catch {
        // Ignore unlink errors
      }
    }
  }

  _collectDumpPaths() {
    if (!this.crashDumpsDir || !fs.existsSync(this.crashDumpsDir)) return [];
    const results = [];
    const walk = (dir, depth = 0) => {
      if (depth > 2) return;
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full, depth + 1);
          } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.dmp')) {
            results.push(full);
          }
        }
      } catch {
        // Ignore unreadable subdir
      }
    };
    walk(this.crashDumpsDir);
    return results;
  }

  getDumpStats() {
    const dumps = this._collectDumpPaths();
    return { dumpCount: dumps.length };
  }

  clearCrashDumps() {
    const dumps = this._collectDumpPaths();
    let deletedCount = 0;
    let failedCount = 0;
    for (const full of dumps) {
      try {
        fs.unlinkSync(full);
        deletedCount += 1;
      } catch {
        failedCount += 1;
      }
    }
    return { ok: failedCount === 0, deletedCount, failedCount };
  }

  getIncidentStats() {
    const incidents = this.getIncidents();
    return { incidentCount: incidents.length };
  }

  /**
   * Clears retained incident history while preserving session-state.json
   * and any unacknowledged active-session recovery incident by default.
   */
  clearIncidents({ includePending = false } = {}) {
    const file = this._getIncidentsFile();
    if (!file || !fs.existsSync(file)) {
      return { ok: true, deletedCount: 0, preservedPendingCount: 0 };
    }
    try {
      const existing = this.getIncidents();
      const pendingId = this._pendingRecoveryIncident?.id || null;
      const retained = includePending
        ? []
        : existing.filter((inc) => !inc.acknowledged || (pendingId && inc.id === pendingId));
      const deletedCount = existing.length - retained.length;
      if (retained.length === 0) {
        fs.unlinkSync(file);
        if (includePending) {
          this._pendingRecoveryIncident = null;
        }
      } else {
        fs.writeFileSync(file, JSON.stringify(retained, null, 2), 'utf8');
      }
      return {
        ok: true,
        deletedCount,
        preservedPendingCount: retained.length
      };
    } catch (err) {
      return { ok: false, deletedCount: 0, error: err?.message || 'Failed to clear incidents' };
    }
  }
}

const sharedCrashMonitor = new CrashAndHangMonitor();

module.exports = {
  CrashAndHangMonitor,
  sharedCrashMonitor,
  MAX_RETAINED_DUMPS,
  MAX_INCIDENTS,
  HEARTBEAT_TIMEOUT_MS
};
