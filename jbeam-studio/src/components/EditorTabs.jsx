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

function getTabMeta(tab) {
  if (tab?.tabType === 'settings') {
    return { type: 'settings', label: 'Settings', color: '#38bdf8' };
  }
  if (tab?.tabType === 'assembly') {
    return { type: 'assembly', label: 'Assembly', color: '#38bdf8' };
  }
  if (tab?.tabType === 'meshes') {
    return { type: 'meshes', label: 'Meshes', color: '#38bdf8' };
  }
  const filename = tab?.filePath || tab?.title || '';
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jbeam')) {
    return { type: 'jbeam', label: 'JBeam', color: '#0099FF' };
  }
  if (lower.endsWith('.pc')) {
    return { type: 'pc', label: 'PC Config', color: '#38bdf8' };
  }
  if (lower.endsWith('.json')) {
    return { type: 'json', label: 'JSON', color: '#facc15' };
  }
  if (lower.endsWith('.lua')) {
    return { type: 'lua', label: 'Lua', color: '#a855f7' };
  }
  return { type: 'file', label: 'File', color: '#94a3b8' };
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
  const tabBarRef = useRef(null);
  const activeTabRef = useRef(null);
  const [contextMenu, setContextMenu] = useState(null); // { x, y, tab }
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef(null);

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

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!contextMenu && !showDropdown) return;

    const handlePointerDown = (e) => {
      if (contextMenu) setContextMenu(null);
      if (showDropdown && dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setShowDropdown(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu, showDropdown]);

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

  return (
    <div className="tab-bar-container">
      <div className="tab-bar" ref={tabBarRef}>
        {orderedTabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const fileInfo = getTabMeta(tab);

          return (
            <div
              key={tab.id}
              ref={isActive ? activeTabRef : null}
              className={`tab-item ${isActive ? 'active' : ''} ${tab.isDirty ? 'dirty' : ''} ${tab.pinned ? 'is-pinned' : ''} ${fileInfo.type}`}
              onClick={() => onSelectTab(tab.id)}
              onDoubleClick={() => onDoubleClickTab && onDoubleClickTab(tab)}
              onAuxClick={(e) => {
                if (e.button === 1 && tab.pinned) return;
                handleAuxClick(e, tab.id);
              }}
              onContextMenu={(e) => handleContextMenu(e, tab)}
              title={`${tab.title}${tab.pinned ? ' (Pinned)' : ''}${tab.filePath ? ` — ${tab.filePath}` : ''}${tab.isDirty ? ' (Unsaved Changes)' : ''}`}
            >
              {tab.pinned && (
                <span className="tab-pin-indicator" title="Pinned tab (Right-click to unpin)">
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
                  <span className="tab-dirty-dot" title="Unsaved changes">
                    ●
                  </span>
                )}
                {!tab.pinned && (
                  <button
                    type="button"
                    className="tab-close-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    title="Close tab (Ctrl+W or Middle-click)"
                  >
                    <CloseIcon size={11} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Tab Bar Right Controls: Open Tabs Dropdown + Document View Mode (3D | Split | Code) */}
      {(tabs.length > 0 || onChangeLayoutMode) && (
        <div className="tab-bar-actions" ref={dropdownRef}>
          {tabs.length > 0 && (
            <button
              type="button"
              className={`tab-bar-action-btn ${showDropdown ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setShowDropdown((prev) => !prev);
              }}
              title={`Open Tabs List (${tabs.length} file${tabs.length > 1 ? 's' : ''} open)`}
            >
              <ChevronDownIcon size={12} className={showDropdown ? 'rotate-180' : ''} />
            </button>
          )}

          {onChangeLayoutMode && (
            <div className="tab-view-mode-switcher" role="group" aria-label="Document View Mode">
              <button
                type="button"
                disabled={isNonGeometryTab}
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

      {/* Right Click Context Menu */}
      {contextMenu && (
        <div
          className="tab-context-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {onTogglePinTab && (
            <div
              className="tab-context-item"
              onClick={() => {
                onTogglePinTab(contextMenu.tab.id);
                setContextMenu(null);
              }}
            >
              <span>{contextMenu.tab.pinned ? 'Unpin Tab' : 'Pin Tab'}</span>
            </div>
          )}

          {!contextMenu.tab.pinned && (
            <div
              className="tab-context-item"
              onClick={() => {
                onCloseTab(contextMenu.tab.id);
                setContextMenu(null);
              }}
            >
              <span>Close</span>
              <span className="tab-context-shortcut">Ctrl+W</span>
            </div>
          )}

          {tabs.length > 1 && onCloseOtherTabs && (
            <div
              className="tab-context-item"
              onClick={() => {
                onCloseOtherTabs(contextMenu.tab.id);
                setContextMenu(null);
              }}
            >
              <span>Close Others</span>
            </div>
          )}

          {tabs.length > 1 && onCloseAllTabs && (
            <div
              className="tab-context-item"
              onClick={() => {
                onCloseAllTabs();
                setContextMenu(null);
              }}
            >
              <span>Close All</span>
            </div>
          )}

          <div className="tab-context-divider" />

          {contextMenu.tab.filePath && (
            <>
              <div
                className="tab-context-item"
                onClick={() => {
                  copyToClipboard(contextMenu.tab.filePath);
                  setContextMenu(null);
                }}
              >
                <span>Copy Full Path</span>
              </div>
              <div
                className="tab-context-item"
                onClick={() => {
                  copyToClipboard(contextMenu.tab.title);
                  setContextMenu(null);
                }}
              >
                <span>Copy File Name</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default EditorTabs;
