/**
 * Infrastructure boundary for Main <-> Detached Viewport cross-window synchronization.
 * Wraps BroadcastChannel and window.opener.postMessage with safe error handling.
 */

export const VIEWPORT_SYNC_CHANNEL = 'jbeam-studio-viewport-sync';

/**
 * Creates a bidirectional viewport sync transport.
 * @param {object} [options]
 * @param {string} [options.channelName]
 * @param {Function} [options.onMessage] - Handler called with incoming message payload
 * @param {Function} [options.getFallbackTarget] - Optional function returning a Window target (e.g. window.opener or detachedWindowRef.current)
 * @returns {{ send: (msg: object) => void, close: () => void }}
 */
export function createViewportSyncBridge({
  channelName = VIEWPORT_SYNC_CHANNEL,
  onMessage = null,
  getFallbackTarget = null
} = {}) {
  let bc = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(channelName);
    }
  } catch {
    bc = null;
  }

  const handleChannelMsg = (event) => {
    if (typeof onMessage === 'function' && event?.data && typeof event.data === 'object') {
      onMessage(event.data);
    }
  };

  const handleWindowMsg = (event) => {
    const data = event?.data;
    if (
      typeof onMessage === 'function' &&
      data &&
      typeof data === 'object' &&
      data.channel === channelName
    ) {
      onMessage(data);
    }
  };

  if (bc) {
    bc.onmessage = handleChannelMsg;
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('message', handleWindowMsg);
  }

  const send = (msg) => {
    if (!msg || typeof msg !== 'object') return;
    try {
      bc?.postMessage(msg);
    } catch {
      // Ignore closed channel errors
    }
    try {
      const target = typeof getFallbackTarget === 'function' ? getFallbackTarget() : null;
      if (target && !target.closed && typeof target.postMessage === 'function') {
        target.postMessage({ channel: channelName, ...msg }, '*');
      }
    } catch {
      // Ignore cross-origin / closed window errors
    }
  };

  const close = () => {
    try {
      if (bc) {
        bc.onmessage = null;
        bc.close();
      }
    } catch {
      // Ignore
    }
    try {
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('message', handleWindowMsg);
      }
    } catch {
      // Ignore
    }
  };

  return { send, close };
}
