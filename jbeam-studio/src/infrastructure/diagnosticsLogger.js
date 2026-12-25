/**
 * JBeam.editor - Centralized Renderer Diagnostic Logger
 * Captures runtime errors, unhandled promise rejections, React ErrorBoundary errors,
 * and subsystem errors, forwarding them safely to the main process via IPC
 * with recursion protection and benign-warning filtering.
 */

const VALID_LEVELS = new Set(['debug', 'info', 'warn', 'error', 'fatal']);
const MAX_LOCAL_BUFFER = 100;

let isForwarding = false;
let listenersInstalled = false;
const localBuffer = [];

function isBenignMessage(msg) {
  if (typeof msg !== 'string') return false;
  return (
    msg.includes('ResizeObserver loop completed with undelivered notifications') ||
    msg.includes('ResizeObserver loop limit exceeded') ||
    msg.includes("THREE.ColladaLoader: Couldn't find image") ||
    msg.includes("THREE.ColladaLoader: Couldn't create texture") ||
    msg.includes('THREE.ColladaLoader: Z-UP')
  );
}

export function getLocalDiagnosticBuffer() {
  return [...localBuffer];
}

export function clearLocalDiagnosticBuffer() {
  localBuffer.length = 0;
}

export function logDiagnostic(
  {
    level = 'info',
    subsystem = 'renderer',
    category = 'runtime',
    message = '',
    stack,
    context
  } = {},
  bridge = typeof window !== 'undefined' ? window.jbeamAPI?.diagnostics : null
) {
  const safeMessage = typeof message === 'string' ? message.trim() : String(message || '').trim();
  if (!safeMessage || isBenignMessage(safeMessage)) {
    return false;
  }

  const normalizedLevel = VALID_LEVELS.has(level) ? level : 'info';
  const entry = {
    ts: new Date().toISOString(),
    level: normalizedLevel,
    subsystem: String(subsystem || 'renderer').slice(0, 64),
    category: String(category || 'runtime').slice(0, 64),
    message: safeMessage.slice(0, 4000),
    ...(stack ? { stack: String(stack).slice(0, 8000) } : {}),
    ...(context && typeof context === 'object' ? { context } : {})
  };

  localBuffer.push(entry);
  if (localBuffer.length > MAX_LOCAL_BUFFER) {
    localBuffer.shift();
  }

  // Forward warn/error/fatal (or explicit info diagnostics) to main process with recursion guard
  if (!bridge || typeof bridge.log !== 'function' || isForwarding) {
    return true;
  }

  isForwarding = true;
  try {
    const res = bridge.log({
      level: entry.level,
      subsystem: entry.subsystem,
      category: entry.category,
      message: entry.message,
      stack: entry.stack,
      context: entry.context
    });
    if (res && typeof res.catch === 'function') {
      res.catch(() => {});
    }
  } catch {
    // Never throw from diagnostic forwarding
  } finally {
    isForwarding = false;
  }

  return true;
}

export function logError(subsystem, errOrMessage, extra = {}) {
  const isErr = errOrMessage instanceof Error;
  return logDiagnostic({
    level: 'error',
    subsystem,
    category: extra.category || 'runtime-error',
    message: isErr
      ? errOrMessage.message || errOrMessage.name
      : String(errOrMessage || 'Unknown error'),
    stack: isErr ? errOrMessage.stack : extra.stack,
    context: extra.context
  });
}

export function logWarn(subsystem, message, extra = {}) {
  return logDiagnostic({
    level: 'warn',
    subsystem,
    category: extra.category || 'warning',
    message,
    context: extra.context
  });
}

export function logInfo(subsystem, message, extra = {}) {
  return logDiagnostic({
    level: 'info',
    subsystem,
    category: extra.category || 'lifecycle',
    message,
    context: extra.context
  });
}

export function installRendererErrorHandlers() {
  if (typeof window === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event?.message || event?.error?.message || '';
    if (isBenignMessage(msg)) return;

    logDiagnostic({
      level: 'error',
      subsystem: 'renderer',
      category: 'window-error',
      message: msg || 'Unhandled window error',
      stack: event?.error?.stack,
      context: {
        filename: event?.filename ? event.filename.split(/[\\/]/).pop() : undefined,
        lineno: event?.lineno,
        colno: event?.colno
      }
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    const isErr = reason instanceof Error;
    const msg = isErr ? reason.message : String(reason || 'Unhandled promise rejection');
    if (isBenignMessage(msg)) return;

    logDiagnostic({
      level: 'error',
      subsystem: 'renderer',
      category: 'unhandled-rejection',
      message: msg,
      stack: isErr ? reason.stack : undefined
    });
  });

  // Lightweight bounded heartbeat (every 15s while tab is visible)
  if (window.jbeamAPI?.diagnostics?.sendHeartbeat) {
    setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        window.jbeamAPI.diagnostics.sendHeartbeat({ isBusy: false }).catch(() => {});
      }
    }, 15000);
  }
}
