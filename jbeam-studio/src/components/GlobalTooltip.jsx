import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * GlobalTooltip
 *
 * App-wide custom dark tooltip matching the viewport's `.tool-tooltip` style.
 * - Intercepts both `data-tooltip` and native `title` attributes across the entire app.
 * - Converts `title` -> `data-tooltip` on hover so the OS/browser never renders a
 *   duplicate native tooltip alongside a custom one.
 * - Portals into `document.body` with viewport edge clamping so tooltips are never
 *   clipped by sidebar splitters or `overflow: hidden` containers.
 */
/**
 * Parse trailing shortcut hint like "Close Tab (Ctrl+W)" -> { label: "Close Tab", shortcut: "Ctrl+W" }.
 * Keeps long parenthetical descriptions (e.g. "(20 items)") as normal text.
 */
function parseTooltipParts(rawText) {
  const text = String(rawText || '').trim();
  const match = text.match(/^(.*?)\s*\(([^()]{1,22})\)$/);
  if (match) {
    const candidate = match[2].trim();
    const looksLikeShortcut =
      /^(Ctrl|Alt|Shift|Cmd|Meta|Esc|Del|Delete|Enter|Tab|Home|End|Space|\.|[A-Z0-9]|F[1-9]|F1[0-2])([+/]|$|\s+or\s+)/i.test(
        candidate
      ) && !/\b(items|active|off|on|unsaved|pinned)\b/i.test(candidate);
    if (looksLikeShortcut && match[1].trim()) {
      return { label: match[1].trim(), shortcut: candidate };
    }
  }
  return { label: text, shortcut: null };
}

function hasVisibleTextName(el) {
  if (!el || !el.childNodes) return false;
  for (const child of el.childNodes) {
    if (child.nodeType === 3) {
      if (child.textContent && child.textContent.trim()) return true;
    } else if (child.nodeType === 1) {
      if (child.getAttribute?.('aria-hidden') === 'true') continue;
      if (child.hasAttribute?.('hidden')) continue;
      if (child.classList?.contains('tool-tooltip')) continue;
      if (child.style?.display === 'none' || child.style?.visibility === 'hidden') continue;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try {
          const cs = window.getComputedStyle(child);
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
        } catch {
          // Ignore non-Element nodes in test stubs
        }
      }
      if (hasVisibleTextName(child)) return true;
    }
  }
  return false;
}

function isExcludedTooltipElement(node) {
  if (!node || node.nodeType !== 1) return false;
  if (node.classList?.contains('tool-tooltip')) return true;
  if (node.classList?.contains('blender-tool-btn') && node.querySelector?.('.tool-tooltip')) {
    return true;
  }
  return false;
}

export function findTooltipTarget(startNode) {
  let node = startNode;
  const docBody = typeof document !== 'undefined' ? document.body : null;
  const docEl = typeof document !== 'undefined' ? document.documentElement : null;
  while (node && node !== docBody && node !== docEl) {
    if (node.nodeType === 1) {
      if (isExcludedTooltipElement(node)) {
        return null;
      }

      // Promote any native `title` attribute to `data-tooltip` immediately
      // so the browser never shows a second native OS tooltip, while preserving
      // the accessible name on title-only controls.
      if (node.hasAttribute('title')) {
        const titleVal = node.getAttribute('title');
        const trimmedTitle = titleVal ? titleVal.trim() : '';
        if (trimmedTitle) {
          const hasAriaLabel = Boolean(node.getAttribute('aria-label')?.trim());
          const hasAriaLabelledBy = Boolean(node.getAttribute('aria-labelledby')?.trim());
          if (!hasAriaLabel && !hasAriaLabelledBy && !hasVisibleTextName(node)) {
            node.setAttribute('aria-label', trimmedTitle);
          }
          if (!node.hasAttribute('data-tooltip')) {
            node.setAttribute('data-tooltip', titleVal);
          }
        }
        node.removeAttribute('title');
      }

      const text = node.getAttribute('data-tooltip');
      if (text && text.trim()) {
        return { el: node, text: text.trim() };
      }
    }
    node = node.parentElement;
  }
  return null;
}

export function GlobalTooltip() {
  const [tooltip, setTooltip] = useState(null); // { text, rect, anchorX, preferredSide }
  const [coords, setCoords] = useState({
    left: -9999,
    top: -9999,
    placement: 'bottom',
    arrowOffset: 14,
    ready: false
  });
  const tipRef = useRef(null);
  const activeElRef = useRef(null);
  const pointerPosRef = useRef({ x: 0, y: 0 });
  const showTimerRef = useRef(null);
  const lastClosedAtRef = useRef(0);
  const lastPointerDownAtRef = useRef(0);

  useEffect(() => {
    const clearShowTimer = () => {
      if (showTimerRef.current) {
        clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const hideNow = () => {
      clearShowTimer();
      if (activeElRef.current) {
        lastClosedAtRef.current = Date.now();
        activeElRef.current = null;
      }
      setTooltip(null);
      setCoords({ left: -9999, top: -9999, placement: 'bottom', arrowOffset: 14, ready: false });
    };

    const handleMouseDown = () => {
      lastPointerDownAtRef.current = Date.now();
      hideNow();
    };

    const handleMouseMove = (e) => {
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
    };

    const showForMatch = (match, delay, usePointerX = true) => {
      if (!match) return;
      if (activeElRef.current === match.el) return;

      clearShowTimer();
      activeElRef.current = match.el;

      showTimerRef.current = setTimeout(() => {
        if (activeElRef.current !== match.el || !match.el.isConnected) return;
        const currentText = match.el.getAttribute('data-tooltip')?.trim() || match.text;
        if (!currentText) return;
        const rect = match.el.getBoundingClientRect();
        const explicitSide = match.el.getAttribute('data-tooltip-pos');
        let preferredSide = explicitSide || 'auto';
        if (preferredSide === 'auto') {
          if (match.el.closest('.left-collapsed-strip')) preferredSide = 'right';
          else if (match.el.closest('.right-collapsed-strip')) preferredSide = 'left';
        }
        const anchorX =
          usePointerX && rect.width > 180
            ? Math.max(
                rect.left + 16,
                Math.min(pointerPosRef.current.x || rect.left + rect.width / 2, rect.right - 16)
              )
            : rect.left + rect.width / 2;

        setCoords({ left: -9999, top: -9999, placement: 'bottom', arrowOffset: 14, ready: false });
        setTooltip({
          text: currentText,
          rect,
          anchorX,
          preferredSide
        });
      }, delay);
    };

    const handleMouseOver = (e) => {
      const match = findTooltipTarget(e.target);
      if (!match) {
        if (activeElRef.current && (!e.target || !activeElRef.current.contains(e.target))) {
          hideNow();
        }
        return;
      }

      const recentlyOpen = Date.now() - lastClosedAtRef.current < 200;
      showForMatch(match, recentlyOpen ? 45 : 260, true);
    };

    const handleMouseOut = (e) => {
      if (!activeElRef.current) return;
      const related = e.relatedTarget;
      if (related && activeElRef.current.contains(related)) return;
      // Moving into a descendant or parent that doesn't contain activeEl
      if (!related || !activeElRef.current.contains(related)) {
        hideNow();
      }
    };

    const handleFocusIn = (e) => {
      if (Date.now() - lastPointerDownAtRef.current < 150) return;
      const match = findTooltipTarget(e.target);
      if (!match) return;
      showForMatch(match, 180, false);
    };

    const handleFocusOut = (e) => {
      if (!activeElRef.current) return;
      const related = e.relatedTarget;
      if (related && activeElRef.current.contains(related)) return;
      hideNow();
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') hideNow();
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mousemove', handleMouseMove, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('scroll', hideNow, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', hideNow);

    return () => {
      clearShowTimer();
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('mousemove', handleMouseMove, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('scroll', hideNow, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', hideNow);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tipRef.current) return;
    const tipRect = tipRef.current.getBoundingClientRect();
    const { rect, anchorX, preferredSide } = tooltip;
    const pad = 8;
    const gap = 8;

    let placement = 'bottom';
    let left = 0;
    let top = 0;
    let arrowOffset = 14;

    if (preferredSide === 'right' && rect.right + gap + tipRect.width <= window.innerWidth - pad) {
      placement = 'right';
      left = rect.right + gap;
      top = Math.max(
        pad,
        Math.min(
          rect.top + rect.height / 2 - tipRect.height / 2,
          window.innerHeight - tipRect.height - pad
        )
      );
      arrowOffset = Math.max(8, Math.min(rect.top + rect.height / 2 - top, tipRect.height - 8));
    } else if (preferredSide === 'left' && rect.left - gap - tipRect.width >= pad) {
      placement = 'left';
      left = rect.left - gap - tipRect.width;
      top = Math.max(
        pad,
        Math.min(
          rect.top + rect.height / 2 - tipRect.height / 2,
          window.innerHeight - tipRect.height - pad
        )
      );
      arrowOffset = Math.max(8, Math.min(rect.top + rect.height / 2 - top, tipRect.height - 8));
    } else {
      const fitsBottom = rect.bottom + gap + tipRect.height <= window.innerHeight - pad;
      const fitsTop = rect.top - gap - tipRect.height >= pad;

      if (preferredSide === 'top' && fitsTop) {
        placement = 'top';
        top = rect.top - gap - tipRect.height;
      } else if (fitsBottom && preferredSide !== 'top') {
        placement = 'bottom';
        top = rect.bottom + gap;
      } else if (fitsTop) {
        placement = 'top';
        top = rect.top - gap - tipRect.height;
      } else {
        placement = 'bottom';
        top = Math.max(pad, window.innerHeight - tipRect.height - pad);
      }

      left = anchorX - tipRect.width / 2;
      left = Math.max(pad, Math.min(left, window.innerWidth - tipRect.width - pad));
      arrowOffset = Math.max(10, Math.min(anchorX - left, tipRect.width - 10));
    }

    setCoords({
      left: Math.round(left),
      top: Math.round(top),
      placement,
      arrowOffset: Math.round(arrowOffset),
      ready: true
    });
  }, [tooltip]);

  if (!tooltip || typeof document === 'undefined') return null;

  const { label, shortcut } = parseTooltipParts(tooltip.text);

  return createPortal(
    <div
      ref={tipRef}
      role="tooltip"
      className={`app-global-tooltip placement-${coords.placement} ${coords.ready ? 'visible' : ''}`}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        '--tooltip-arrow-offset': `${coords.arrowOffset}px`
      }}
    >
      <span className="app-tooltip-text">{label}</span>
      {shortcut && <kbd className="app-tooltip-kbd">{shortcut}</kbd>}
    </div>,
    document.body
  );
}

export default GlobalTooltip;
