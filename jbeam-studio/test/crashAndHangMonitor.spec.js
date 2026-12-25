import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  CrashAndHangMonitor,
  MAX_RETAINED_DUMPS
} = require('../electron/diagnostics/crashAndHangMonitor.cjs');
const { DiagnosticLogger } = require('../electron/diagnostics/logger.cjs');
const { registerDiagnosticsHandlers } = require('../electron/ipc/diagnosticsHandlers.cjs');

function createMockWindow(id = 1) {
  const win = new EventEmitter();
  win.webContents = new EventEmitter();
  win.webContents.id = id;
  return win;
}

describe('Native Crash, Hang & Unexpected Shutdown Monitor (Phase 6)', () => {
  let tempDir;
  let logger;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jbeam-crash-test-'));
    logger = new DiagnosticLogger({ logDir: path.join(tempDir, 'logs'), appVersion: '0.5.0' });
    logger.init();
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows cleanup errors
    }
  });

  it('configures Crashpad with uploadToServer=false and degrades gracefully if unavailable', () => {
    let capturedStartOpts = null;
    let capturedCrashDumpsPath = null;
    const mockApp = {
      setPath: (name, p) => {
        if (name === 'crashDumps') capturedCrashDumpsPath = p;
      }
    };
    const mockCrashReporter = {
      start: (opts) => {
        capturedStartOpts = opts;
      }
    };

    const monitor = new CrashAndHangMonitor();
    monitor.init({
      app: mockApp,
      crashReporter: mockCrashReporter,
      userDataDir: tempDir,
      appVersion: '0.5.0',
      distributionChannel: 'microsoft-store',
      logger
    });

    expect(monitor.crashReporterAvailable).toBe(true);
    expect(capturedStartOpts.uploadToServer).toBe(false);
    expect(capturedCrashDumpsPath).toBe(path.join(tempDir, 'crashDumps'));

    // Graceful degradation when crashReporter throws
    const brokenMonitor = new CrashAndHangMonitor();
    brokenMonitor.init({
      app: mockApp,
      crashReporter: {
        start: () => {
          throw new Error('Crashpad unsupported');
        }
      },
      userDataDir: tempDir,
      appVersion: '0.5.0',
      logger
    });
    expect(brokenMonitor.crashReporterAvailable).toBe(false);
  });

  it('handles first launch, clean shutdown, unexpected shutdown, version updates, and corrupt markers', () => {
    // 1. First launch -> no recovery incident
    const m1 = new CrashAndHangMonitor();
    m1.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });
    expect(m1.getPendingRecoveryIncident()).toBeNull();

    // 2. Clean shutdown -> next launch has no recovery incident
    m1.markCleanShutdown();
    const m2 = new CrashAndHangMonitor();
    m2.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });
    expect(m2.getPendingRecoveryIncident()).toBeNull();

    // 3. Simulate unexpected shutdown (no markCleanShutdown) -> next launch detects it
    const m3 = new CrashAndHangMonitor();
    m3.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });
    const recovery = m3.getPendingRecoveryIncident();
    expect(recovery).toBeTruthy();
    expect(recovery.type).toBe('unexpected-shutdown');

    // Dismissing clears pending recovery and marks acknowledged
    expect(m3.dismissRecoveryIncident(recovery.id)).toBe(true);
    expect(m3.getPendingRecoveryIncident()).toBeNull();
    expect(m3.getIncidents()[0].acknowledged).toBe(true);

    // 4. Version update with unclean previous marker should not falsely report a crash
    const m4 = new CrashAndHangMonitor();
    m4.init({ userDataDir: tempDir, appVersion: '0.6.0', logger });
    expect(m4.getPendingRecoveryIncident()).toBeNull();

    // 5. Corrupt session marker is handled gracefully
    fs.writeFileSync(path.join(tempDir, 'diagnostics', 'session-state.json'), '{bad-json', 'utf8');
    const m5 = new CrashAndHangMonitor();
    m5.init({ userDataDir: tempDir, appVersion: '0.6.0', logger });
    expect(m5.getPendingRecoveryIncident()).toBeNull();
  });

  it('monitors renderer crashes, termination reasons, and repeated crashes', () => {
    const monitor = new CrashAndHangMonitor();
    monitor.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });
    const win = createMockWindow(1);
    monitor.attachWindowMonitors(win, 'main');

    // clean-exit should not be recorded as a crash
    win.webContents.emit('render-process-gone', {}, { reason: 'clean-exit', exitCode: 0 });
    expect(monitor.getIncidents().length).toBe(0);

    // First crash (oom)
    win.webContents.emit('render-process-gone', {}, { reason: 'oom', exitCode: -1073741819 });
    expect(monitor.getIncidents().length).toBe(1);
    expect(monitor.getIncidents()[0].reason).toBe('oom');
    expect(monitor.getIncidents()[0].repeated).toBe(false);

    // Second crash within 5 min -> flagged as repeated
    win.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 });
    expect(monitor.getIncidents().length).toBe(2);
    expect(monitor.getIncidents()[0].repeated).toBe(true);
  });

  it('tracks unresponsive/responsive hangs, deduplicates, and handles crash during active hang', () => {
    const monitor = new CrashAndHangMonitor();
    monitor.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });
    const win = createMockWindow(2);
    monitor.attachWindowMonitors(win, 'main');

    // Duplicate unresponsive events for one continuous hang only track one active hang
    win.emit('unresponsive');
    win.emit('unresponsive');
    expect(monitor.activeHangs.size).toBe(1);

    win.emit('responsive');
    expect(monitor.activeHangs.size).toBe(0);
    expect(monitor.getIncidents().length).toBe(1);
    expect(monitor.getIncidents()[0].type).toBe('renderer-hang');
    expect(typeof monitor.getIncidents()[0].durationMs).toBe('number');

    // Renderer crash during an active hang clears activeHang and records renderer-crash
    win.emit('unresponsive');
    expect(monitor.activeHangs.size).toBe(1);
    win.webContents.emit('render-process-gone', {}, { reason: 'killed', exitCode: 1 });
    expect(monitor.activeHangs.size).toBe(0);
    expect(monitor.getIncidents()[0].type).toBe('renderer-crash');
  });

  it('prevents heartbeat false positives during busy workloads or background windows', () => {
    const monitor = new CrashAndHangMonitor({ heartbeatTimeoutMs: 1000 });
    monitor.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });

    const now = Date.now();
    // 1. Busy workload (e.g. DAE/JBeam parsing) -> no hang reported
    monitor.recordHeartbeat({ isBusy: true });
    expect(monitor.checkHeartbeat(now + 5000)).toBeNull();

    // 2. Hidden/background window -> no hang reported
    monitor.recordHeartbeat({ isBusy: false });
    monitor.setWindowVisibility(false);
    expect(monitor.checkHeartbeat(now + 5000)).toBeNull();

    // 3. Visible & idle past timeout -> hang reported once
    monitor.setWindowVisibility(true);
    monitor.heartbeatState.lastBeatAt = now - 2000;
    const hang = monitor.checkHeartbeat(now);
    expect(hang).toBeTruthy();
    expect(hang.type).toBe('renderer-hang');
    // Duplicate check does not emit a second incident
    expect(monitor.checkHeartbeat(now + 2000)).toBeNull();
  });

  it('prunes retained crash dumps and never exposes crashDumps paths via IPC', async () => {
    const dumpsDir = path.join(tempDir, 'crashDumps');
    fs.mkdirSync(dumpsDir, { recursive: true });
    for (let i = 0; i < MAX_RETAINED_DUMPS + 3; i++) {
      const p = path.join(dumpsDir, `dump-${i}.dmp`);
      fs.writeFileSync(p, 'mock-dump-data', 'utf8');
      const t = new Date(Date.now() - i * 10000);
      fs.utimesSync(p, t, t);
    }

    const monitor = new CrashAndHangMonitor();
    monitor.init({ userDataDir: tempDir, appVersion: '0.5.0', logger });

    const remainingDumps = fs.readdirSync(dumpsDir).filter((f) => f.endsWith('.dmp'));
    expect(remainingDumps.length).toBe(MAX_RETAINED_DUMPS);

    // Register IPC and verify no raw paths or dump contents are exposed
    const handlers = new Map();
    registerDiagnosticsHandlers({
      ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.5.0' },
      logger,
      crashMonitor: monitor,
      getMainWindow: () => null
    });

    const incRes = await handlers.get('diagnostics-get-incidents')({});
    const serialized = JSON.stringify(incRes);
    expect(serialized).not.toContain('crashDumps');
    expect(serialized).not.toContain('.dmp');
    expect(serialized).not.toContain('mock-dump-data');
  });
});
