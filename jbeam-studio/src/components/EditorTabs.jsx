import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  FileIcon,
  CodeIcon,
  LayersIcon,
  CloseIcon,
  ChevronDownIcon,
  CubeIcon,
  SplitIcon,
  SettingsIcon,
  AssemblyIcon
} from './Icons.jsx';
import { ContextMenu } from './ui/index.js';

function getTabMeta(tab) {
  if (tab?.tabType === 'settings') {
    return { type: 'settings', label: 'Settings', color: 'var(--color-accent-primary)' };
  }
  if (tab?.tabType === 'assembly') {
    return { type: 'assembly', label: 'Assembly', color: 'var(--color-accent-primary)' };
  }
  if (tab?.tabType === 'meshes') {
    return { type: 'meshes', label: 'Meshes', color: 'var(--color-accent-primary)' };
  }
  const filename = tab?.filePath || tab?.title || '';
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jbeam')) {
    return { type: 'jbeam', label: 'JBeam', color: 'var(--color-accent-primary)' };
  }
  if (lower.endsWith('.pc')) {
    return { type: 'pc', label: 'PC Config', color: 'var(--color-state-success)' };
  }
  if (lower.endsWith('.json')) {
    return { type: 'json', label: 'JSON', color: 'var(--color-state-warning)' };
  }
  if (lower.endsWith('.lua')) {
    return { type: 'lua', label: 'Lua', color: '#a855f7' };
  }
  return { type: 'file', label: 'File', color: 'var(--color-text-secondary)' };
}

function renderTabIcon(type) {
  if (type === 'settings') return <SettingsIcon size={13} />;
  if (type === 'assembly') return <AssemblyIcon size={13} />;
  if (type === 'meshes') return <CubeIcon size={13} />;
  if (type === 'jbeam') return <CodeIcon size={13} />;
  if (type === 'pc') return <LayersIcon size={13} />;
  return <FileIcon size={13} />;
}

export function EditorTabs({
  tabs = [],
  activeTabId,
  onSelectTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseAllTabs,
  layoutMode = 'hybrid',
  onChangeLayoutMode = null,
  isNonGeometryTab = false,
  is3DOnlyTab = false,
  onTogglePinTab = null,
  onDoubleClickTab = null
}) {
  const containerRef = useRef(null);
  const tabBarRef = useRef(null);
  const activeTabRef = useRef(null);
  const tabRefs = useRef({});
  const [contextMenu, setContextMenu] = useState(null); // { x, y, tab }
  const [showDropdown, setShowDropdown] = useState(false);
  const [indicator, setIndicator] = useState({ left: 0, width: 0, visible: false });
  const [barDensity, setBarDensity] = useState('full'); // 'full' | 'compact' | 'tight'
  const dropdownRef = useRef(null);

  // Observe center top bar width and smoothly collapse control labels to icons
  // so open file tabs always stay readable when both sidebars are expanded
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const applyWidth = (w) => {
      const next = w < 720 ? 'tight' : w < 980 ? 'compact' : 'full';
      setBarDensity((prev) => (prev === next ? prev : next));
    };
    applyWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) applyWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Measure active tab for smooth sliding indicator pill
  useEffect(() => {
    const updateIndicator = () => {
      const el = activeTabRef.current;
      if (el) {
        setIndicator({ left: el.offsetLeft, width: el.offsetWidth, visible: true });
      } else {
        setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      }
    };
    updateIndicator();
    const raf = requestAnimationFrame(updateIndicator);
    window.addEventListener('resize', updateIndicator);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateIndicator);
    };
  }, [activeTabId, tabs.length]);

  // Auto-scroll active tab into view
  useEffect(() => {
    if (activeTabRef.current) {
      activeTabRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest'
      });
    }
  }, [activeTabId]);

  // Horizontal wheel scroll listener (native passive: false for smooth scroll)
  useEffect(() => {
    const el = tabBarRef.current;
    if (!el) return;

    const handleWheel = (e) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY * 0.8;
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, []);

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!showDropdown) return;

    const handlePointerDown = (e) => {
      if (showDropdown && dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowDropdown(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showDropdown]);

  const handleContextMenu = (e, tab) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 180),
      y: Math.min(e.clientY, window.innerHeight - 200),
      tab
    });
  };

  const handleAuxClick = (e, tabId) => {
    // Middle-click to close tab (standard browser/IDE behavior)
    if (e.button === 1) {
      e.preventDefault();
      e.stopPropagation();
      onCloseTab(tabId);
    }
  };

  const copyToClipboard = (text) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
    }
  };

  if (!tabs || tabs.length === 0) {
    if (!onChangeLayoutMode) return null;
  }

  const orderedTabs = [
    ...(tabs || []).filter((t) => t.pinned),
    ...(tabs || []).filter((t) => !t.pinned)
  ];

  const effectiveMode = is3DOnlyTab ? 'viewport' : isNonGeometryTab ? 'code' : layoutMode;

  const closeTabWithFocus = (tabId, idx) => {
    const neighbor = orderedTabs[idx + 1] || orderedTabs[idx - 1];
    onCloseTab?.(tabId);
    if (neighbor && neighbor.id !== tabId) {
      setTimeout(() => tabRefs.current[neighbor.id]?.focus(), 0);
    }
  };

  const handleTabKeyDown = (e, idx, tab) => {
    if (orderedTabs.length === 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = orderedTabs[(idx + 1) % orderedTabs.length];
      if (next) {
        onSelectTab?.(next.id);
        tabRefs.current[next.id]?.focus();
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = orderedTabs[(idx - 1 + orderedTabs.length) % orderedTabs.length];
      if (prev) {
        onSelectTab?.(prev.id);
        tabRefs.current[prev.id]?.focus();
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      const first = orderedTabs[0];
      if (first) {
        onSelectTab?.(first.id);
        tabRefs.current[first.id]?.focus();
      }
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = orderedTabs[orderedTabs.length - 1];
      if (last) {
        onSelectTab?.(last.id);
        tabRefs.current[last.id]?.focus();
      }
    } else if (e.key === 'Delete' && !tab.pinned) {
      e.preventDefault();
      closeTabWithFocus(tab.id, idx);
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      setContextMenu({
        x: Math.min(rect.left + 16, window.innerWidth - 180),
        y: Math.min(rect.bottom, window.innerHeight - 180),
        tab
      });
    }
  };

  return (
    <div
      ref={containerRef}
      className={`tab-bar-container ${barDensity === 'compact' ? 'is-compact' : ''} ${barDensity === 'tight' ? 'is-compact is-tight' : ''}`}
    >
      {/* Portaled View Modes button at the far left */}
      <div id="viewport-top-left-slot" className="tb-portal-slot tb-portal-left" />

      <div className="tab-bar" ref={tabBarRef} role="tablist" aria-label="Open Documents">
        {indicator.visible && (
          <span
            className="tab-sliding-indicator"
            aria-hidden="true"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: `${indicator.width}px`
            }}
          />
        )}
        {orderedTabs.map((tab, idx) => {
          const isActive = tab.id === activeTabId;
          const fileInfo = getTabMeta(tab);

          return (
            <div
              key={tab.id}
              ref={(el) => {
                if (el) tabRefs.current[tab.id] = el;
                else delete tabRefs.current[tab.id];
                if (isActive) activeTabRef.current = el;
              }}
              role="tab"
              aria-selected={isActive}
              aria-label={`${tab.title}${tab.pinned ? ', pinned' : ''}${tab.isDirty ? ', unsaved changes' : ''}`}
              tabIndex={isActive ? 0 : -1}
              className={`tab-item ${isActive ? 'active' : ''} ${tab.isDirty ? 'dirty' : ''} ${tab.pinned ? 'is-pinned' : ''} ${fileInfo.type}`}
              onClick={() => onSelectTab(tab.id)}
              onDoubleClick={() => onDoubleClickTab && onDoubleClickTab(tab)}
              onAuxClick={(e) => {
                if (e.button === 1 && tab.pinned) return;
                handleAuxClick(e, tab.id);
              }}
              onKeyDown={(e) => handleTabKeyDown(e, idx, tab)}
              onContextMenu={(e) => handleContextMenu(e, tab)}
              title={`${tab.title}${tab.pinned ? ' (Pinned)' : ''}${tab.filePath ? ` — ${tab.filePath}` : ''}${tab.isDirty ? ' (Unsaved Changes)' : ''}`}
            >
              {tab.pinned && (
                <span
                  className="tab-pin-indicator"
                  aria-hidden="true"
                  title="Pinned tab (Right-click to unpin)"
                >
                  •
                </span>
              )}
              {/* File Type Specific Icon */}
              <span
                className={`tab-icon-wrapper ${fileInfo.type}`}
                style={{ color: fileInfo.color }}
              >
                {renderTabIcon(fileInfo.type)}
              </span>

              {/* Tab Title */}
              <span className="tab-title">{tab.title}</span>

              {/* Dirty indicator or close button */}
              <div className="tab-action-container">
                {tab.isDirty && (
                  <span className="tab-dirty-dot" aria-hidden="true" title="Unsaved changes">
                    ●
                  </span>
                )}
                {!tab.pinned && (
                  <button
                    type="button"
                    tabIndex={-1}
                    className="tab-close-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTabWithFocus(tab.id, idx);
                    }}
                    title="Close tab (Ctrl+W or Middle-click)"
                    aria-label={`Close ${tab.title}`}
                  >
                    <CloseIcon size={11} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Tab Bar Right Controls: Open Tabs + View Switcher + Portaled Viewport Controls */}
      {(tabs.length > 0 || onChangeLayoutMode) && (
        <div className="tab-bar-actions" ref={dropdownRef}>
          {tabs.length > 0 && (
            <div className="tab-overflow-anchor">
              <button
                type="button"
                className={`tab-bar-action-btn ${showDropdown ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowDropdown((prev) => !prev);
                }}
                title={`Open Tabs List (${tabs.length} file${tabs.length > 1 ? 's' : ''} open)`}
                aria-label="Open Tabs List"
                aria-expanded={showDropdown}
              >
                <ChevronDownIcon size={12} className={showDropdown ? 'rotate-180' : ''} />
              </button>

              {showDropdown && (
                <div
                  className="tab-bar-dropdown-menu"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="tab-bar-dropdown-header">
                    <span>OPEN EDITORS ({tabs.length})</span>
                    {onCloseAllTabs && (
                      <button
                        type="button"
                        className="tab-dropdown-close-all"
                        onClick={() => {
                          setShowDropdown(false);
                          onCloseAllTabs();
                        }}
                        title="Close all open tabs"
                      >
                        Close All
                      </button>
                    )}
                  </div>
                  <div className="tab-bar-dropdown-list">
                    {tabs.map((tab) => {
                      const isActive = tab.id === activeTabId;
                      const fileInfo = getTabMeta(tab);
                      return (
                        <div
                          key={tab.id}
                          className={`tab-dropdown-item ${isActive ? 'active' : ''}`}
                          onClick={() => {
                            onSelectTab(tab.id);
                            setShowDropdown(false);
                          }}
                        >
                          <span className="tab-dropdown-icon" style={{ color: fileInfo.color }}>
                            {renderTabIcon(fileInfo.type)}
                          </span>
                          <span className="tab-dropdown-title">{tab.title}</span>
                          {tab.isDirty && <span className="tab-dropdown-dirty">●</span>}
                          <button
                            type="button"
                            className="tab-dropdown-close"
                            aria-label={`Close ${tab.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onCloseTab(tab.id);
                            }}
                            title="Close tab"
                          >
                            <CloseIcon size={10} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {onChangeLayoutMode && (
            <div className="tab-view-mode-switcher" role="group" aria-label="Document View Mode">
              <button
                type="button"
                disabled={isNonGeometryTab}
                aria-pressed={effectiveMode === 'viewport'}
                className={`tab-view-mode-btn ${effectiveMode === 'viewport' ? 'active' : ''}`}
                onClick={() => onChangeLayoutMode('viewport')}
                title={
                  isNonGeometryTab
                    ? '3D View is only available for .jbeam files'
                    : '3D View (Ctrl+\\)'
                }
              >
                <CubeIcon size={12} />
                <span>3D</span>
              </button>
              <button
                type="button"
                disabled={isNonGeometryTab || is3DOnlyTab}
                aria-pressed={effectiveMode === 'hybrid'}
                className={`tab-view-mode-btn ${effectiveMode === 'hybrid' ? 'active' : ''}`}
                onClick={() => onChangeLayoutMode('hybrid')}
                title={
                  is3DOnlyTab
                    ? 'Controls are shown in the left sidebar'
                    : isNonGeometryTab
                      ? 'Split View is only available for .jbeam files'
                      : 'Split View: Code + 3D (Ctrl+\\)'
                }
              >
                <SplitIcon size={12} />
                <span>Split</span>
              </button>
              <button
                type="button"
                disabled={is3DOnlyTab}
                aria-pressed={effectiveMode === 'code'}
                className={`tab-view-mode-btn ${effectiveMode === 'code' ? 'active' : ''}`}
                onClick={() => onChangeLayoutMode('code')}
                title={
                  is3DOnlyTab ? 'Controls are shown in the left sidebar' : 'Code View (Ctrl+\\)'
                }
              >
                <CodeIcon size={12} />
                <span>Code</span>
              </button>
            </div>
          )}

          {/* Portaled Physics | View | DAE | Part controls */}
          <div id="viewport-top-right-slot" className="tb-portal-slot" />
        </div>
      )}

      {/* Right Click Context Menu */}
      <ContextMenu
        isOpen={Boolean(contextMenu)}
        position={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null}
        ariaLabel="Tab Actions"
        onClose={() => setContextMenu(null)}
        items={
          contextMenu
            ? [
                ...(onTogglePinTab
                  ? [
                      {
                        id: 'pin-tab',
                        label: contextMenu.tab.pinned ? 'Unpin Tab' : 'Pin Tab',
                        onClick: () => onTogglePinTab(contextMenu.tab.id)
                      }
                    ]
                  : []),
                ...(!contextMenu.tab.pinned
                  ? [
                      {
                        id: 'close-tab',
                        label: 'Close',
                        shortcut: 'Ctrl+W',
                        onClick: () => onCloseTab(contextMenu.tab.id)
                      }
                    ]
                  : []),
                ...(tabs.length > 1 && onCloseOtherTabs
                  ? [
                      {
                        id: 'close-other-tabs',
                        label: 'Close Others',
                        onClick: () => onCloseOtherTabs(contextMenu.tab.id)
                      }
                    ]
                  : []),
                ...(tabs.length > 1 && onCloseAllTabs
                  ? [
                      {
                        id: 'close-all-tabs',
                        label: 'Close All',
                        onClick: () => onCloseAllTabs()
                      }
                    ]
                  : []),
                ...(contextMenu.tab.filePath
                  ? [
                      { divider: true },
                      {
                        id: 'copy-full-path',
                        label: 'Copy Full Path',
                        onClick: () => copyToClipboard(contextMenu.tab.filePath)
                      },
                      {
                        id: 'copy-file-name',
                        label: 'Copy File Name',
                        onClick: () => copyToClipboard(contextMenu.tab.title)
                      }
                    ]
                  : [])
              ]
            : []
        }
      />
    </div>
  );
}

export default EditorTabs;
