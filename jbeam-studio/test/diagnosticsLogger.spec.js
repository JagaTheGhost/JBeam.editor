import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import {
  logDiagnostic,
  getLocalDiagnosticBuffer,
  clearLocalDiagnosticBuffer
} from '../src/infrastructure/diagnosticsLogger.js';

const require = createRequire(import.meta.url);
const {
  DiagnosticLogger,
  redactSensitiveString,
  sanitizeValue
} = require('../electron/diagnostics/logger.cjs');
const { detectDistributionChannel } = require('../electron/diagnostics/distributionInfo.cjs');
const {
  validateLogPayload,
  registerDiagnosticsHandlers
} = require('../electron/ipc/diagnosticsHandlers.cjs');

describe('Centralized Diagnostic Logger (Phase 2)', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jbeam-diag-test-'));
    clearLocalDiagnosticBuffer();
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors on Windows
    }
  });

  it('generates structured JSONL logs under configured userData logDir', () => {
    const logger = new DiagnosticLogger({
      logDir: tempDir,
      appVersion: '0.5.0',
      distributionChannel: 'github-release'
    });
    logger.init();

    const record = logger.error('viewport', 'WebGL context lost', {
      category: 'webgl-error',
      stack: 'Error: WebGL context lost\n    at render (viewport.js:12:5)',
      context: { drawCalls: 42 }
    });

    expect(record).toBeTruthy();
    expect(record.level).toBe('error');
    expect(record.subsystem).toBe('viewport');
    expect(record.category).toBe('webgl-error');
    expect(record.appVersion).toBe('0.5.0');
    expect(record.channel).toBe('github-release');

    const activePath = logger.getActiveLogPath();
    expect(fs.existsSync(activePath)).toBe(true);
    const lines = fs.readFileSync(activePath, 'utf8').trim().split('\n');
    expect(lines.length).toBe(1);
    const parsed = JSON.parse(lines[0]);
    expect(parsed.message).toBe('WebGL context lost');
    expect(parsed.context.drawCalls).toBe(42);
  });

  it('enforces severity levels and ignores entries below minLevel', () => {
    const logger = new DiagnosticLogger({
      logDir: tempDir,
      minLevel: 'warn'
    });
    logger.init();

    expect(logger.debug('main', 'debug msg')).toBeNull();
    expect(logger.info('main', 'info msg')).toBeNull();
    expect(logger.warn('main', 'warn msg')).toBeTruthy();
    expect(logger.error('main', 'error msg')).toBeTruthy();
    expect(logger.fatal('main', 'fatal msg')).toBeTruthy();

    const recent = logger.readRecent(10);
    expect(recent.map((e) => e.level)).toEqual(['warn', 'error', 'fatal']);
  });

  it('rotates logs when exceeding maxFileBytes and enforces retention limit', () => {
    const logger = new DiagnosticLogger({
      logDir: tempDir,
      maxFileBytes: 250,
      maxRotatedFiles: 2,
      minLevel: 'info'
    });
    logger.init();

    for (let i = 0; i < 15; i++) {
      logger.info('main', `Log entry number ${i} with enough padding to trigger rotation`);
    }

    expect(fs.existsSync(logger.getActiveLogPath())).toBe(true);
    expect(fs.existsSync(logger.getRotatedLogPath(1))).toBe(true);
    expect(fs.existsSync(logger.getRotatedLogPath(2))).toBe(true);
    // Retention limit of 2 rotated files must not leave .3
    expect(fs.existsSync(logger.getRotatedLogPath(3))).toBe(false);
  });

  it('redacts user paths, usernames, emails, and tokens from messages and context', () => {
    const raw =
      'Failed reading C:\\Users\\AliceSmith\\Documents\\car.jbeam for alice@example.com with ghp_1234567890abcdef1234567890';
    const redacted = redactSensitiveString(raw, 'AliceSmith');
    expect(redacted).not.toContain('AliceSmith');
    expect(redacted).not.toContain('alice@example.com');
    expect(redacted).not.toContain('ghp_1234567890abcdef1234567890');
    expect(redacted).toContain('C:\\Users\\<USER>\\Documents\\car.jbeam');
    expect(redacted).toContain('<REDACTED_EMAIL>');
    expect(redacted).toContain('<REDACTED_TOKEN>');

    const circular = { apiKey: 'secret-value', nested: { path: '/home/bob/project' } };
    circular.self = circular;
    const clean = sanitizeValue(circular, 0, new WeakSet(), 'bob');
    expect(clean.apiKey).toBe('<REDACTED>');
    expect(clean.nested.path).toBe('/home/<USER>/project');
    expect(clean.self).toBe('[Circular]');
  });

  it('skips malformed JSONL lines gracefully when reading recent logs', () => {
    const logger = new DiagnosticLogger({ logDir: tempDir });
    logger.init();
    logger.info('main', 'First valid entry');
    fs.appendFileSync(logger.getActiveLogPath(), '{corrupt-json-line\n', 'utf8');
    logger.error('main', 'Second valid entry');

    const entries = logger.readRecent(10);
    expect(entries.length).toBe(2);
    expect(entries[0].message).toBe('First valid entry');
    expect(entries[1].message).toBe('Second valid entry');
  });

  it('protects against recursive logging failures', () => {
    const logger = new DiagnosticLogger({ logDir: tempDir });
    logger.init();

    // Simulate re-entrant call while _isLogging is true
    logger._isLogging = true;
    const reentrantResult = logger.error('main', 'Should be dropped safely');
    logger._isLogging = false;
    expect(reentrantResult).toBeNull();

    // Simulate filesystem write error (invalid directory path)
    const brokenLogger = new DiagnosticLogger({ logDir: path.join(tempDir, '\0invalid') });
    expect(() => brokenLogger.error('main', 'Must not throw')).not.toThrow();
  });

  it('validates IPC log payloads and forwards renderer errors to main logger', async () => {
    expect(validateLogPayload(null).valid).toBe(false);
    expect(validateLogPayload({ message: '' }).valid).toBe(false);
    expect(validateLogPayload(['bad']).valid).toBe(false);

    const validCheck = validateLogPayload({
      level: 'error',
      subsystem: 'viewport',
      category: 'threejs-error',
      message: 'Shader compile failed'
    });
    expect(validCheck.valid).toBe(true);
    expect(validCheck.entry.subsystem).toBe('viewport');

    const unknownSub = validateLogPayload({
      level: 'warn',
      subsystem: 'untrusted-custom',
      message: 'Something happened'
    });
    expect(unknownSub.valid).toBe(true);
    expect(unknownSub.entry.subsystem).toBe('renderer');

    // Register IPC handlers with a mock ipcMain
    const handlers = new Map();
    const mockIpcMain = {
      handle: (channel, fn) => handlers.set(channel, fn)
    };
    const logger = new DiagnosticLogger({ logDir: tempDir, appVersion: '0.5.0' });
    logger.init();

    registerDiagnosticsHandlers({
      ipcMain: mockIpcMain,
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      app: { isPackaged: false, getVersion: () => '0.5.0' },
      logger,
      getMainWindow: () => null
    });

    const logHandler = handlers.get('diagnostics-log');
    const badRes = await logHandler({}, { message: '' });
    expect(badRes.ok).toBe(false);

    // Forward from renderer diagnosticLogger
    const forwarded = logDiagnostic(
      {
        level: 'error',
        subsystem: 'react',
        category: 'react-error-boundary',
        message: 'Component crashed in C:\\Users\\Tester\\proj'
      },
      {
        log: (payload) => logHandler({}, payload)
      }
    );
    expect(forwarded).toBe(true);
    expect(getLocalDiagnosticBuffer().length).toBe(1);

    // Allow microtask to complete
    await new Promise((r) => setTimeout(r, 10));
    const recent = logger.readRecent(10);
    expect(recent.length).toBe(1);
    expect(recent[0].subsystem).toBe('react');
    expect(recent[0].message).toContain('C:\\Users\\<USER>\\proj');
  });

  it('filters benign warnings and guards against throwing IPC bridges in renderer', () => {
    const benign = logDiagnostic({
      level: 'error',
      subsystem: 'renderer',
      message: 'ResizeObserver loop completed with undelivered notifications'
    });
    expect(benign).toBe(false);

    const throwingBridge = {
      log: () => {
        throw new Error('IPC channel closed');
      }
    };
    expect(() =>
      logDiagnostic(
        { level: 'error', subsystem: 'renderer', message: 'Real error' },
        throwingBridge
      )
    ).not.toThrow();
  });

  it('detects distribution channels accurately', () => {
    expect(detectDistributionChannel({ windowsStore: true, app: { isPackaged: true } })).toBe(
      'microsoft-store'
    );
    expect(
      detectDistributionChannel({
        windowsStore: false,
        execPath: 'C:\\Program Files\\WindowsApps\\JagaTheGhost.JBeam.editor\\JBeam.editor.exe',
        app: { isPackaged: true }
      })
    ).toBe('microsoft-store');
    expect(
      detectDistributionChannel({
        windowsStore: false,
        execPath: 'C:\\Tools\\JBeam.editor\\JBeam.editor.exe',
        app: { isPackaged: true }
      })
    ).toBe('github-release');
    expect(detectDistributionChannel({ app: { isPackaged: false } })).toBe('development');
  });

  it('redacts non-profile Windows drive, UNC, network share, Unix, and nested paths while preserving filenames and HTTPS URLs', () => {
    const drive = redactSensitiveString(
      'Failed reading D:\\Projects\\SecretMod\\vehicles\\car.jbeam'
    );
    expect(drive).toContain('D:\\<PATH>\\car.jbeam');
    expect(drive).not.toContain('SecretMod');

    const unc = redactSensitiveString('Opened \\\\nas-box\\team-share\\private\\chassis.jbeam');
    expect(unc).toContain('\\\\<UNC_HOST>\\<SHARE>\\<PATH>\\chassis.jbeam');
    expect(unc).not.toContain('nas-box');
    expect(unc).not.toContain('team-share');

    const netShare = redactSensitiveString('Mounted smb://fileserver/modding/wip/body.dae');
    expect(netShare).toContain('smb://<HOST>/<PATH>/body.dae');
    expect(netShare).not.toContain('fileserver');

    const unix = redactSensitiveString(
      'Loaded /mnt/fast-nvme/alice-mods/frame.jbeam and /home/bob/dev/app.js'
    );
    expect(unix).toContain('/<PATH>/frame.jbeam');
    expect(unix).toContain('/home/<USER>/dev/app.js');
    expect(unix).not.toContain('alice-mods');
    expect(unix).not.toContain('bob');

    const nested = redactSensitiveString(
      'Error at "E:\\My Mods\\Confidential\\part.jbeam" (url: https://github.com/JagaTheGhost/JBeam.editor)'
    );
    expect(nested).toContain('E:\\<PATH>\\part.jbeam');
    expect(nested).not.toContain('Confidential');
    expect(nested).toContain('https://github.com/JagaTheGhost/JBeam.editor');
  });
});
