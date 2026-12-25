import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const hookState = {
  slots: [],
  cursor: 0,
  effects: []
};

function resetHooks() {
  hookState.slots = [];
  hookState.cursor = 0;
  hookState.effects = [];
}

function depsChanged(prevDeps, nextDeps) {
  if (!prevDeps || !nextDeps) return true;
  if (prevDeps.length !== nextDeps.length) return true;
  for (let i = 0; i < prevDeps.length; i += 1) {
    if (!Object.is(prevDeps[i], nextDeps[i])) return true;
  }
  return false;
}

vi.mock('react', async () => {
  const actual = await vi.importActual('react');
  return {
    ...actual,
    default: actual,
    useId: () => 'modal-title-id',
    useRef: (initial) => {
      const idx = hookState.cursor++;
      if (!(idx in hookState.slots)) {
        hookState.slots[idx] = { current: initial };
      }
      return hookState.slots[idx];
    },
    useEffect: (fn, deps) => {
      const idx = hookState.cursor++;
      const prev = hookState.slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        hookState.effects.push({ idx, fn, deps, prevCleanup: prev?.cleanup });
      }
    }
  };
});

import { Modal } from '../src/components/ui/Modal.jsx';

function collectElements(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (node.$$typeof) {
    out.push(node);
    if (node.props?.children) {
      collectElements(node.props.children, out);
    }
  }
  return out;
}

function flushEffects() {
  const pending = hookState.effects.splice(0);
  for (const eff of pending) {
    if (typeof eff.prevCleanup === 'function') eff.prevCleanup();
    const cleanup = eff.fn();
    hookState.slots[eff.idx] = { deps: eff.deps, cleanup };
  }
}

function unmountAll() {
  for (const slot of hookState.slots) {
    if (slot && typeof slot.cleanup === 'function') {
      slot.cleanup();
      slot.cleanup = undefined;
    }
  }
  resetHooks();
}

describe('Modal Focus Management (UX-01)', () => {
  let origWindow;
  let origDocument;
  let listeners;
  let openerBtn;
  let closeBtn;
  let inputEl;

  beforeEach(() => {
    resetHooks();
    origWindow = globalThis.window;
    origDocument = globalThis.document;
    listeners = [];

    openerBtn = {
      id: 'opener',
      focus: vi.fn(() => {
        globalThis.document.activeElement = openerBtn;
      })
    };
    closeBtn = {
      id: 'close-btn',
      focus: vi.fn(() => {
        globalThis.document.activeElement = closeBtn;
      })
    };
    inputEl = {
      id: 'modal-input',
      focus: vi.fn(() => {
        globalThis.document.activeElement = inputEl;
      })
    };

    globalThis.document = {
      activeElement: openerBtn
    };
    globalThis.window = {
      addEventListener: vi.fn((type, fn, capture) => {
        listeners.push({ type, fn, capture });
      }),
      removeEventListener: vi.fn((type, fn, capture) => {
        listeners = listeners.filter(
          (l) => !(l.type === type && l.fn === fn && l.capture === capture)
        );
      })
    };
  });

  afterEach(() => {
    unmountAll();
    globalThis.window = origWindow;
    globalThis.document = origDocument;
  });

  function renderModal(props) {
    hookState.cursor = 0;
    const tree = Modal(props);
    // Attach simulated dialogRef DOM node on first open render
    if (tree) {
      const els = collectElements(tree);
      const dialogNode = els.find((el) => el.props?.role === (props.role || 'dialog'));
      if (dialogNode && dialogNode.ref && !dialogNode.ref.current) {
        dialogNode.ref.current = {
          querySelectorAll: () => [closeBtn, inputEl],
          focus: vi.fn()
        };
      }
    }
    flushEffects();
    return tree;
  }

  it('saves opener focus, does not steal focus on parent rerenders with new onClose, and restores focus on close', () => {
    const onClose1 = vi.fn();
    renderModal({ isOpen: true, onClose: onClose1, title: 'Settings', children: null });

    expect(closeBtn.focus).toHaveBeenCalledTimes(1);
    expect(globalThis.document.activeElement).toBe(closeBtn);

    // User focuses an input inside the modal
    inputEl.focus();
    expect(globalThis.document.activeElement).toBe(inputEl);

    // Parent rerenders with a brand-new inline onClose callback
    const onClose2 = vi.fn();
    renderModal({ isOpen: true, onClose: onClose2, title: 'Settings', children: null });

    // Focus must NOT be stolen back to closeBtn
    expect(closeBtn.focus).toHaveBeenCalledTimes(1);
    expect(globalThis.document.activeElement).toBe(inputEl);
    expect(openerBtn.focus).not.toHaveBeenCalled();

    // Pressing Escape invokes the LATEST onClose2 (not stale onClose1)
    expect(listeners).toHaveLength(1);
    listeners[0].fn({ key: 'Escape', stopPropagation: vi.fn() });
    expect(onClose1).not.toHaveBeenCalled();
    expect(onClose2).toHaveBeenCalledTimes(1);

    // Closing restores focus to the original openerBtn, not inputEl
    renderModal({ isOpen: false, onClose: onClose2, title: 'Settings', children: null });
    expect(openerBtn.focus).toHaveBeenCalledTimes(1);
    expect(globalThis.document.activeElement).toBe(openerBtn);
    expect(listeners).toHaveLength(0);
  });

  it('respects closeOnEscape={false} without rerunning focus initialization', () => {
    const onClose = vi.fn();
    renderModal({
      isOpen: true,
      onClose,
      closeOnEscape: true,
      title: 'Test',
      children: null
    });
    inputEl.focus();

    renderModal({
      isOpen: true,
      onClose: vi.fn(),
      closeOnEscape: false,
      title: 'Test',
      children: null
    });

    expect(closeBtn.focus).toHaveBeenCalledTimes(1);
    expect(globalThis.document.activeElement).toBe(inputEl);

    const stopPropagation = vi.fn();
    listeners[0].fn({ key: 'Escape', stopPropagation });
    expect(onClose).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
  });

  it('handles unmount safely both when open and when closed', () => {
    renderModal({ isOpen: false, onClose: vi.fn(), title: 'Closed', children: null });
    expect(listeners).toHaveLength(0);
    unmountAll();
    expect(openerBtn.focus).not.toHaveBeenCalled();

    renderModal({ isOpen: true, onClose: vi.fn(), title: 'Open', children: null });
    inputEl.focus();
    expect(listeners).toHaveLength(1);

    unmountAll();
    expect(listeners).toHaveLength(0);
    expect(openerBtn.focus).toHaveBeenCalledTimes(1);
    expect(globalThis.document.activeElement).toBe(openerBtn);
  });
});
