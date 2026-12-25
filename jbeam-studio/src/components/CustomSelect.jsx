import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDownIcon, CheckIcon } from './Icons.jsx';

function extractOptionsFromChildren(children) {
  const flat = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === 'optgroup') {
      const grpLabel = child.props.label || '';
      React.Children.forEach(child.props.children, (sub) => {
        if (React.isValidElement(sub) && sub.type === 'option') {
          flat.push({
            value:
              sub.props.value !== undefined
                ? String(sub.props.value)
                : String(sub.props.children ?? ''),
            label: sub.props.children ?? sub.props.value ?? '',
            sublabel: '',
            group: grpLabel,
            disabled: Boolean(sub.props.disabled)
          });
        }
      });
    } else if (child.type === 'option') {
      flat.push({
        value:
          child.props.value !== undefined
            ? String(child.props.value)
            : String(child.props.children ?? ''),
        label: child.props.children ?? child.props.value ?? '',
        sublabel: '',
        group: '',
        disabled: Boolean(child.props.disabled)
      });
    }
  });
  return flat;
}

/**
 * Shared theme-matched CustomSelect dropdown component (replaces native OS <select> menus).
 * Accepts either `options` array OR standard `<option>` / `<optgroup>` children, and emits `val` (string).
 */
export function CustomSelect({
  value,
  defaultValue = '',
  name = undefined,
  id = undefined,
  onChange = null,
  options = null,
  children = null,
  placeholder = 'Select...',
  prefixLabel = null,
  className = '',
  style = null,
  title = undefined,
  disabled = false,
  compact = false,
  searchable = true
}) {
  const isControlled = value !== undefined;
  const [internalVal, setInternalVal] = useState(String(defaultValue ?? ''));
  const [open, setOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [searchQuery, setSearchQuery] = useState('');
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0, width: 180, flipUp: false });
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);

  const items = useMemo(() => {
    if (Array.isArray(options)) {
      return options.map((o) =>
        typeof o === 'string'
          ? { value: o, label: o, sublabel: '', group: '', disabled: false }
          : {
              value: o.value !== undefined ? String(o.value) : '',
              label: o.label ?? o.value ?? '',
              sublabel: o.sublabel || '',
              group: o.group || '',
              disabled: Boolean(o.disabled)
            }
      );
    }
    return extractOptionsFromChildren(children);
  }, [options, children]);

  const rawCur = isControlled ? value : internalVal;
  const strValue = rawCur !== undefined && rawCur !== null ? String(rawCur) : '';
  const selectedOption = items.find((it) => it.value === strValue) || null;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        String(it.label).toLowerCase().includes(q) ||
        String(it.value).toLowerCase().includes(q) ||
        String(it.sublabel || '')
          .toLowerCase()
          .includes(q)
    );
  }, [items, searchQuery]);

  const showSearch = searchable !== false && items.length > 7;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minW = Math.max(rect.width, compact ? 150 : 190);
    const maxW = Math.min(Math.max(minW, 280), window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < 220 && rect.top > 230;
    setMenuPos({
      left: Math.min(rect.left, Math.max(8, window.innerWidth - minW - 8)),
      top: flipUp ? rect.top - 4 : rect.bottom + 4,
      width: minW,
      maxWidth: maxW,
      flipUp
    });
  }, [compact]);

  const handleSelect = useCallback(
    (opt) => {
      if (!opt || opt.disabled) return;
      if (!isControlled) setInternalVal(opt.value);
      setOpen(false);
      onChange?.(opt.value);
    },
    [isControlled, onChange]
  );

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      setHighlightedIdx(-1);
      return;
    }
    updatePosition();
    if (showSearch) {
      setTimeout(() => searchInputRef.current?.focus(), 10);
    }
    const onDocDown = (e) => {
      if (containerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      const enabledIndices = filteredItems
        .map((it, idx) => (!it.disabled ? idx : -1))
        .filter((idx) => idx !== -1);
      if (enabledIndices.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const cur = enabledIndices.indexOf(highlightedIdx);
        const next = enabledIndices[(cur + 1) % enabledIndices.length];
        setHighlightedIdx(next);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const cur = enabledIndices.indexOf(highlightedIdx);
        const prev = enabledIndices[(cur - 1 + enabledIndices.length) % enabledIndices.length];
        setHighlightedIdx(prev);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setHighlightedIdx(enabledIndices[0]);
      } else if (e.key === 'End') {
        e.preventDefault();
        setHighlightedIdx(enabledIndices[enabledIndices.length - 1]);
      } else if (e.key === 'Enter' && highlightedIdx >= 0) {
        const opt = filteredItems[highlightedIdx];
        if (opt && !opt.disabled) {
          e.preventDefault();
          handleSelect(opt);
          triggerRef.current?.focus();
        }
      }
    };
    const onReposition = () => updatePosition();
    document.addEventListener('pointerdown', onDocDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('pointerdown', onDocDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePosition, showSearch, filteredItems, highlightedIdx, handleSelect]);

  let lastGroup = null;

  return (
    <div
      ref={containerRef}
      style={style || undefined}
      className={`bng-custom-select-container ${compact ? 'is-compact' : ''} ${open ? 'is-open' : ''} ${className}`}
    >
      {name && <input type="hidden" id={id} name={name} value={strValue} />}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        className="bng-custom-select-trigger"
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {prefixLabel && <span className="bng-custom-select-prefix">{prefixLabel}</span>}
        <span className={`bng-custom-select-label ${!selectedOption ? 'placeholder' : ''}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDownIcon
          size={11}
          className={`bng-custom-select-chevron ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open &&
        !disabled &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            className={`bng-custom-select-dropdown bng-custom-select-portal ${menuPos.flipUp ? 'drop-up' : ''}`}
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              top: `${menuPos.top}px`,
              width: 'max-content',
              minWidth: `${menuPos.width}px`,
              maxWidth: `${menuPos.maxWidth}px`,
              bottom: 'auto',
              transform: menuPos.flipUp ? 'translateY(-100%)' : 'none'
            }}
          >
            {showSearch && (
              <div className="bng-custom-select-search-box">
                <input
                  ref={searchInputRef}
                  type="text"
                  className="bng-custom-select-search-input"
                  placeholder="Search options..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            )}

            <div className="bng-custom-select-items-list">
              {filteredItems.length === 0 ? (
                <div className="bng-custom-select-empty">No options found</div>
              ) : (
                filteredItems.map((opt, idx) => {
                  const showGroupHeader = opt.group && opt.group !== lastGroup;
                  lastGroup = opt.group;
                  const isSelected = opt.value === strValue;
                  return (
                    <React.Fragment key={`${opt.value}:${idx}`}>
                      {showGroupHeader && (
                        <div className="bng-custom-select-group">{opt.group}</div>
                      )}
                      <div
                        role="option"
                        aria-selected={isSelected}
                        className={`bng-custom-select-item ${isSelected ? 'active' : ''} ${highlightedIdx === idx ? 'is-highlighted' : ''} ${opt.disabled ? 'is-disabled' : ''}`}
                        onMouseEnter={() => setHighlightedIdx(idx)}
                        onClick={() => handleSelect(opt)}
                      >
                        <div className="bng-custom-select-item-text">
                          <span className="bng-custom-select-item-title">{opt.label}</span>
                          {opt.sublabel && opt.sublabel !== opt.label && (
                            <span className="bng-custom-select-item-sub">{opt.sublabel}</span>
                          )}
                        </div>
                        {isSelected && (
                          <CheckIcon size={11} className="bng-custom-select-item-check" />
                        )}
                      </div>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export default CustomSelect;
