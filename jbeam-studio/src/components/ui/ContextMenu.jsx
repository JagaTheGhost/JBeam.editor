import React, { useEffect, useLayoutEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Divider } from './Tabs.jsx';

/**
 * Accessible portaled ContextMenu primitive with keyboard navigation & viewport clamping.
 */
export function ContextMenu({ isOpen, position, items = [], onClose, ariaLabel = 'Context menu' }) {
  const menuRef = useRef(null);
  const itemRefs = useRef([]);
  const previousFocusRef = useRef(null);
  const wasOpenRef = useRef(false);
  const [focusedIdx, setFocusedIdx] = useState(-1);
  const [clampedPos, setClampedPos] = useState(null);

  const actionableIndices = items
    .map((it, idx) => (!it.divider && !it.disabled ? idx : -1))
    .filter((idx) => idx !== -1);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current = document.activeElement;
      const firstIdx = actionableIndices.length > 0 ? actionableIndices[0] : -1;
      setFocusedIdx(firstIdx);
      const timer = setTimeout(() => {
        if (firstIdx >= 0 && itemRefs.current[firstIdx]) {
          itemRefs.current[firstIdx].focus();
        } else {
          menuRef.current?.focus();
        }
      }, 0);
      wasOpenRef.current = true;
      return () => clearTimeout(timer);
    }
    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      setFocusedIdx(-1);
      const prevEl = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prevEl && prevEl.isConnected && typeof prevEl.focus === 'function') {
        prevEl.focus();
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const focusItemAt = (idx) => {
      setFocusedIdx(idx);
      itemRefs.current[idx]?.focus();
    };
    const handlePointerDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose?.();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
      } else if (e.key === 'Tab') {
        onClose?.();
      } else if (e.key === 'ArrowDown' && actionableIndices.length > 0) {
        e.preventDefault();
        const cur = actionableIndices.indexOf(focusedIdx);
        const next = actionableIndices[(cur + 1) % actionableIndices.length];
        focusItemAt(next);
      } else if (e.key === 'ArrowUp' && actionableIndices.length > 0) {
        e.preventDefault();
        const cur = actionableIndices.indexOf(focusedIdx);
        const prev =
          actionableIndices[(cur - 1 + actionableIndices.length) % actionableIndices.length];
        focusItemAt(prev);
      } else if (e.key === 'Home' && actionableIndices.length > 0) {
        e.preventDefault();
        focusItemAt(actionableIndices[0]);
      } else if (e.key === 'End' && actionableIndices.length > 0) {
        e.preventDefault();
        focusItemAt(actionableIndices[actionableIndices.length - 1]);
      } else if ((e.key === 'Enter' || e.key === ' ') && focusedIdx >= 0) {
        const item = items[focusedIdx];
        if (item && !item.disabled && !item.divider) {
          e.preventDefault();
          item.onClick?.();
          onClose?.();
        }
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, focusedIdx, actionableIndices, items, onClose]);

  useLayoutEffect(() => {
    if (!isOpen || !position || !menuRef.current) {
      setClampedPos(null);
      return;
    }
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const rect = menuRef.current.getBoundingClientRect();
    const menuW = rect.width || 210;
    const menuH = rect.height || 240;
    const left = Math.max(8, Math.min(position.x, winW - menuW - 8));
    const top = Math.max(8, Math.min(position.y, winH - menuH - 8));
    setClampedPos({ left, top });
  }, [isOpen, position?.x, position?.y, items.length]);

  if (!isOpen || !position || typeof document === 'undefined') return null;

  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = clampedPos ? clampedPos.left : Math.max(8, Math.min(position.x, winW - 210));
  const top = clampedPos ? clampedPos.top : Math.max(8, Math.min(position.y, winH - 240));

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={ariaLabel}
      className="ui-context-menu"
      style={{ left: `${left}px`, top: `${top}px` }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {items.map((item, idx) => {
        if (item.divider) {
          return <Divider key={`div-${idx}`} orientation="horizontal" />;
        }
        return (
          <button
            key={item.id || `item-${idx}`}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            role="menuitem"
            tabIndex={focusedIdx === idx ? 0 : -1}
            disabled={item.disabled}
            className={`ui-context-item ${item.danger ? 'is-danger' : ''} ${focusedIdx === idx ? 'is-focused' : ''}`}
            onFocus={() => setFocusedIdx(idx)}
            onClick={() => {
              if (item.disabled) return;
              item.onClick?.();
              onClose?.();
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {item.icon}
              <span>{item.label}</span>
            </span>
            {item.shortcut && <span className="ui-context-shortcut">{item.shortcut}</span>}
          </button>
        );
      })}
    </div>,
    document.body
  );
}

export default ContextMenu;
