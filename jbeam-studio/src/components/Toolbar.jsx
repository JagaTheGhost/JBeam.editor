import React, { useState, useEffect, useRef, useCallback } from 'react';
import AppBrandName from './AppBrandName.jsx';
import {
  SidebarLeftIcon,
  SidebarRightIcon,
  PanelBottomIcon,
  MinimizeIcon,
  MaximizeIcon,
  RestoreIcon,
  CloseIcon,
  SettingsIcon,
  CubeIcon,
  SplitIcon,
  CodeIcon,
  ChevronDownIcon,
  CheckIcon
} from './Icons.jsx';
import {
  WORKSPACES,
  FUTURE_WORKSPACE_TEMPLATES
} from '../features/workspaces/workspaceRegistry.js';

export function Toolbar({
  leftSidebarOpen = true,
  onToggleLeftSidebar,
  bottomPanelOpen = false,
  onToggleBottomPanel,
  problemCount = 0,
  rightSidebarOpen = true,
  onToggleRightSidebar,
  activeTabTitle = '',
  workspacePath = null,
  onNewFile = null,
  onOpenFile = null,
  onOpenFolder = null,
  onCloseFolder = null,
  onSaveFile = null,
  onSaveFileAs = null,
  onNewVehicle = null,
  onOpenBlueprintModal = null,
  onOpenObjModal = null,
  onOpenSystemPlacerModal = null,
  onOpenPartsLibrary = null,
  onUndo = null,
  onRedo = null,
  onReloadVehicleInSim = null,
  onToggleSimConnection = null,
  simStatus = 'disconnected',
  viewportSource = 'activeDocument',
  onChangeViewportSource = null,
  onSelectLeftTab = null,
  onDetachViewport = null,
  isViewportDetached = false,
  onOpenSearch = null,
  onCheckForUpdates = null,
  onOpenFeedback = null,
  onOpenPrivacyPolicy = null,
  onOpenLegalDoc = null,
  onOpenAbout = null,
  onOpenSettings = null,
  layoutMode = 'hybrid',
  onChangeLayoutMode = null,
  onSelectAll = null,
  onClearSelection = null,
  isDirty = false,
  activeWorkspace = 'jbeam',
  onSelectWorkspace = null,
  activeConfigName = '',
  configurations = [],
  onSelectConfiguration = null
}) {
  const [openMenu, setOpenMenu] = useState(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const menuBarRef = useRef(null);
  const triggerRefs = useRef({});
  const wsRefs = useRef({});
  const MENU_ORDER = ['file', 'edit', 'selection', 'view', 'tools', 'help'];

  // Sync window maximized state from Electron preload
  useEffect(() => {
    if (typeof window !== 'undefined' && window.jbeamAPI?.isWindowMaximized) {
      window.jbeamAPI
        .isWindowMaximized()
        .then(setIsMaximized)
        .catch(() => {});
    }
    if (typeof window !== 'undefined' && window.jbeamAPI?.onWindowMaximizedChange) {
      return window.jbeamAPI.onWindowMaximizedChange(setIsMaximized);
    }
  }, []);

  const focusFirstMenuItem = useCallback((menuKey) => {
    setTimeout(() => {
      const dropdown = menuBarRef.current?.querySelector(
        `[data-menu-key="${menuKey}"] .titlebar-menu-dropdown`
      );
      const firstItem = dropdown?.querySelector('.menu-dropdown-item:not(:disabled)');
      firstItem?.focus();
    }, 0);
  }, []);

  // Close menus when clicking outside or pressing Escape / handle menu item arrow keys
  useEffect(() => {
    if (!openMenu) return;
    const handleClickOutside = (e) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const closingMenu = openMenu;
        setOpenMenu(null);
        triggerRefs.current[closingMenu]?.focus();
        return;
      }
      const dropdown = menuBarRef.current?.querySelector(
        `[data-menu-key="${openMenu}"] .titlebar-menu-dropdown`
      );
      if (!dropdown) return;
      const items = Array.from(dropdown.querySelectorAll('.menu-dropdown-item:not(:disabled)'));
      if (items.length === 0) return;
      const curIdx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[curIdx === -1 ? 0 : (curIdx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[curIdx <= 0 ? items.length - 1 : curIdx - 1]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      } else if (
        (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
        MENU_ORDER.includes(openMenu)
      ) {
        e.preventDefault();
        const idx = MENU_ORDER.indexOf(openMenu);
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextMenu = MENU_ORDER[(idx + delta + MENU_ORDER.length) % MENU_ORDER.length];
        setOpenMenu(nextMenu);
        focusFirstMenuItem(nextMenu);
      }
    };
    window.addEventListener('pointerdown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [openMenu, focusFirstMenuItem]);

  const handleMenuBarKeyDown = (e, menuName) => {
    const idx = MENU_ORDER.indexOf(menuName);
    if (idx === -1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = MENU_ORDER[(idx + 1) % MENU_ORDER.length];
      triggerRefs.current[next]?.focus();
      if (openMenu) {
        setOpenMenu(next);
        focusFirstMenuItem(next);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = MENU_ORDER[(idx - 1 + MENU_ORDER.length) % MENU_ORDER.length];
      triggerRefs.current[prev]?.focus();
      if (openMenu) {
        setOpenMenu(prev);
        focusFirstMenuItem(prev);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpenMenu(menuName);
      focusFirstMenuItem(menuName);
    }
  };

  const handleMenuClick = (menuName) => {
    setOpenMenu((prev) => (prev === menuName ? null : menuName));
  };

  const handleMenuHover = (menuName) => {
    if (openMenu && openMenu !== menuName) {
      setOpenMenu(menuName);
    }
  };

  const executeMenuAction = (action) => {
    setOpenMenu(null);
    if (typeof action === 'function') {
      action();
    }
  };

  const handleMinimize = () => {
    if (window.jbeamAPI?.minimizeWindow) {
      window.jbeamAPI.minimizeWindow();
    }
  };

  const handleMaximize = () => {
    if (window.jbeamAPI?.maximizeWindow) {
      window.jbeamAPI.maximizeWindow();
    }
  };

  const handleClose = () => {
    if (window.jbeamAPI?.closeWindow) {
      window.jbeamAPI.closeWindow();
    } else {
      window.close();
    }
  };

  return (
    <header className="app-top-header window-titlebar" data-workspace={activeWorkspace}>
      {/* Left Section: Logo & Top Menu Bar (Image 2 Alignment) */}
      <div className="titlebar-left" ref={menuBarRef}>
        <div className="titlebar-brand" title="JBeam.editor">
          <img src="./icons/logo.png" alt="JBeam.editor" className="titlebar-logo-img" />
        </div>

        <nav className="titlebar-menu-bar" role="menubar" aria-label="Application Menu">
          {/* FILE MENU */}
          <div className="menu-item-wrapper" data-menu-key="file">
            <button
              ref={(el) => (triggerRefs.current.file = el)}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'file'}
              className={`titlebar-menu-btn ${openMenu === 'file' ? 'active' : ''}`}
              onClick={() => handleMenuClick('file')}
              onMouseEnter={() => handleMenuHover('file')}
              onKeyDown={(e) => handleMenuBarKeyDown(e, 'file')}
            >
              File
            </button>
            {openMenu === 'file' && (
              <div className="titlebar-menu-dropdown" role="menu" aria-label="File Menu">
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onNewFile)}
                >
                  <span>New JBeam File</span>
                  <span className="item-shortcut">Ctrl+N</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onNewVehicle)}
                >
                  <span>New Vehicle Project...</span>
                </button>
                <div className="menu-dropdown-separator" />
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onOpenFile)}
                >
                  <span>Open File...</span>
                  <span className="item-shortcut">Ctrl+O</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onOpenFolder)}
                >
                  <span>Open Vehicle Folder...</span>
                </button>
                {workspacePath && (
                  <button
                    type="button"
                    className="menu-dropdown-item"
                    onClick={() => executeMenuAction(onCloseFolder)}
                  >
                    <span>Close Workspace Folder</span>
                  </button>
                )}
                <div className="menu-dropdown-separator" />
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onSaveFile)}
                >
                  <span>Save</span>
                  <span className="item-shortcut">Ctrl+S</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onSaveFileAs)}
                >
                  <span>Save As...</span>
                  <span className="item-shortcut">Ctrl+Shift+S</span>
                </button>
              </div>
            )}
          </div>

          {/* EDIT MENU */}
          <div className="menu-item-wrapper" data-menu-key="edit">
            <button
              ref={(el) => (triggerRefs.current.edit = el)}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'edit'}
              className={`titlebar-menu-btn ${openMenu === 'edit' ? 'active' : ''}`}
              onClick={() => handleMenuClick('edit')}
              onMouseEnter={() => handleMenuHover('edit')}
              onKeyDown={(e) => handleMenuBarKeyDown(e, 'edit')}
            >
              Edit
            </button>
            {openMenu === 'edit' && (
              <div className="titlebar-menu-dropdown" role="menu" aria-label="Edit Menu">
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onUndo)}
                >
                  <span>Undo</span>
                  <span className="item-shortcut">Ctrl+Z</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onRedo)}
                >
                  <span>Redo</span>
                  <span className="item-shortcut">Ctrl+Y</span>
                </button>
              </div>
            )}
          </div>

          {/* SELECTION MENU */}
          <div className="menu-item-wrapper" data-menu-key="selection">
            <button
              ref={(el) => (triggerRefs.current.selection = el)}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'selection'}
              className={`titlebar-menu-btn ${openMenu === 'selection' ? 'active' : ''}`}
              onClick={() => handleMenuClick('selection')}
              onMouseEnter={() => handleMenuHover('selection')}
              onKeyDown={(e) => handleMenuBarKeyDown(e, 'selection')}
            >
              Selection
            </button>
            {openMenu === 'selection' && (
              <div className="titlebar-menu-dropdown" role="menu" aria-label="Selection Menu">
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onSelectAll)}
                >
                  <span>Select All</span>
                  <span className="item-shortcut">Ctrl+A</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onClearSelection)}
                >
                  <span>Clear Selection</span>
                  <span className="item-shortcut">Esc</span>
                </button>
              </div>
            )}
          </div>

          {/* VIEW MENU */}
          <div className="menu-item-wrapper" data-menu-key="view">
            <button
              ref={(el) => (triggerRefs.current.view = el)}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'view'}
              className={`titlebar-menu-btn ${openMenu === 'view' ? 'active' : ''}`}
              onClick={() => handleMenuClick('view')}
              onMouseEnter={() => handleMenuHover('view')}
              onKeyDown={(e) => handleMenuBarKeyDown(e, 'view')}
            >
              View
            </button>
            {openMenu === 'view' && (
              <div className="titlebar-menu-dropdown" role="menu" aria-label="View Menu">
                {onSelectWorkspace && (
                  <>
                    {WORKSPACES.map((ws) => (
                      <button
                        key={ws.id}
                        type="button"
                        className="menu-dropdown-item"
                        onClick={() => executeMenuAction(() => onSelectWorkspace(ws.id))}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {activeWorkspace === ws.id && <CheckIcon size={12} />}
                          <span>{ws.label} Workspace</span>
                        </span>
                        <span className="item-shortcut">{ws.shortcut}</span>
                      </button>
                    ))}
                    <div className="menu-dropdown-separator" />
                  </>
                )}
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onDetachViewport)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <img
                      src="./icons/detached-logo.png"
                      alt=""
                      style={{ width: '13px', height: '13px', objectFit: 'contain' }}
                    />
                    <span>
                      {isViewportDetached
                        ? 'Reattach 3D Viewport to Main Window'
                        : 'Detach 3D Viewport to Window'}
                    </span>
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* TOOLS MENU */}
          <div className="menu-item-wrapper" data-menu-key="tools">
            <button
              ref={(el) => (triggerRefs.current.tools = el)}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'tools'}
              className={`titlebar-menu-btn ${openMenu === 'tools' ? 'active' : ''}`}
              onClick={() => handleMenuClick('tools')}
              onMouseEnter={() => handleMenuHover('tools')}
              onKeyDown={(e) => handleMenuBarKeyDown(e, 'tools')}
            >
              Tools
            </button>
            {openMenu === 'tools' && (
              <div className="titlebar-menu-dropdown" role="menu" aria-label="Tools Menu">
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onReloadVehicleInSim)}
                >
                  <span>Reload Vehicle in BeamNG</span>
                  <span className="item-shortcut">Ctrl+R</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onToggleSimConnection)}
                >
                  <span>
                    {simStatus === 'connected'
                      ? 'Disconnect from BeamNG'
                      : 'Connect to BeamNG Live Bridge'}
                  </span>
                </button>
                <div className="menu-dropdown-separator" />
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onOpenBlueprintModal)}
                >
                  <span>Blueprint & Reference Tracing...</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onOpenObjModal)}
                >
                  <span>Wavefront OBJ Converter...</span>
                </button>
                <div className="menu-dropdown-separator" />
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => executeMenuAction(onOpenPartsLibrary)}
                >
                  <span>Parts Library...</span>
                </button>
              </div>
            )}
          </div>

          {/* HELP MENU */}
          <div className="menu-item-wrapper" data-menu-key="help">
            <button
              ref={(el) => (triggerRefs.current.help = el)}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'help'}
              className={`titlebar-menu-btn ${openMenu === 'help' ? 'active' : ''}`}
              onClick={() => handleMenuClick('help')}
              onMouseEnter={() => handleMenuHover('help')}
              onKeyDown={(e) => handleMenuBarKeyDown(e, 'help')}
            >
              Help
            </button>
            {openMenu === 'help' && (
              <div className="titlebar-menu-dropdown" role="menu" aria-label="Help Menu">
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => {
                    setOpenMenu(null);
                    if (window.jbeamAPI?.openDocs) {
                      window.jbeamAPI.openDocs();
                    } else {
                      window.open('./docs/index.html', '_blank');
                    }
                  }}
                >
                  <span>JBeam.editor Documentation</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => {
                    setOpenMenu(null);
                    window.open(
                      'https://documentation.beamng.com/modding/vehicle/sections/',
                      '_blank'
                    );
                  }}
                >
                  <span>BeamNG Modding Wiki</span>
                </button>
                {onOpenFeedback && (
                  <button
                    type="button"
                    className="menu-dropdown-item"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenFeedback();
                    }}
                  >
                    <span>Feedback & Diagnostics Center...</span>
                  </button>
                )}
                {onOpenLegalDoc && (
                  <>
                    <div className="menu-dropdown-separator" />
                    <button
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenLegalDoc('terms');
                      }}
                    >
                      <span>Terms of Use...</span>
                    </button>
                    <button
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenLegalDoc('privacy');
                      }}
                    >
                      <span>Privacy Policy...</span>
                    </button>
                    <button
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenLegalDoc('notices');
                      }}
                    >
                      <span>Third-Party Notices...</span>
                    </button>
                    <button
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenLegalDoc('license');
                      }}
                    >
                      <span>MIT License...</span>
                    </button>
                  </>
                )}
                {onOpenAbout && (
                  <button
                    type="button"
                    className="menu-dropdown-item"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenAbout();
                    }}
                  >
                    <span>About JBeam.editor...</span>
                  </button>
                )}
                {onCheckForUpdates && (
                  <button
                    type="button"
                    className="menu-dropdown-item"
                    onClick={() => {
                      setOpenMenu(null);
                      onCheckForUpdates();
                    }}
                  >
                    <span>Check for Updates...</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Workspace Switcher Strip */}
        {onSelectWorkspace && (
          <div className="titlebar-workspaces" role="tablist" aria-label="Editor Workspaces">
            {WORKSPACES.map((ws, wsIdx) => {
              const isActive = activeWorkspace === ws.id;
              return (
                <button
                  key={ws.id}
                  ref={(el) => (wsRefs.current[ws.id] = el)}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  className={`titlebar-workspace-tab ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectWorkspace(ws.id)}
                  onKeyDown={(e) => {
                    let target = null;
                    if (e.key === 'ArrowRight') {
                      target = WORKSPACES[(wsIdx + 1) % WORKSPACES.length];
                    } else if (e.key === 'ArrowLeft') {
                      target = WORKSPACES[(wsIdx - 1 + WORKSPACES.length) % WORKSPACES.length];
                    } else if (e.key === 'Home') {
                      target = WORKSPACES[0];
                    } else if (e.key === 'End') {
                      target = WORKSPACES[WORKSPACES.length - 1];
                    }
                    if (target) {
                      e.preventDefault();
                      onSelectWorkspace(target.id);
                      wsRefs.current[target.id]?.focus();
                    }
                  }}
                  title={`${ws.label} Workspace (${ws.shortcut}) — ${ws.description}`}
                >
                  <span>{ws.label}</span>
                </button>
              );
            })}

            {/* Extensible Future Workspaces Indicator (+) */}
            <div className="menu-item-wrapper" data-menu-key="workspaces-more">
              <button
                ref={(el) => (triggerRefs.current['workspaces-more'] = el)}
                type="button"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'workspaces-more'}
                className={`titlebar-workspace-add-btn ${openMenu === 'workspaces-more' ? 'active' : ''}`}
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'workspaces-more' ? null : 'workspaces-more'))
                }
                title="Planned & extensible workspaces"
                aria-label="More workspaces"
              >
                +
              </button>
              {openMenu === 'workspaces-more' && (
                <div
                  className="titlebar-menu-dropdown workspace-more-dropdown"
                  role="menu"
                  aria-label="More Workspaces"
                >
                  <div className="workspace-dropdown-heading">Active Workspaces</div>
                  {WORKSPACES.map((ws) => (
                    <button
                      key={ws.id}
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => executeMenuAction(() => onSelectWorkspace(ws.id))}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {activeWorkspace === ws.id && <CheckIcon size={12} />}
                        <span>{ws.label}</span>
                      </span>
                      <span className="item-shortcut">{ws.shortcut}</span>
                    </button>
                  ))}
                  <div className="menu-dropdown-separator" />
                  <div className="workspace-dropdown-heading">Upcoming Registry Slots</div>
                  {FUTURE_WORKSPACE_TEMPLATES.map((fw) => (
                    <div key={fw.id} className="workspace-planned-item" title={fw.description}>
                      <span>{fw.label}</span>
                      <span className="workspace-planned-badge">Soon</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Center Section: Window Title & Document Name */}
      <div className="titlebar-center">
        <span className="titlebar-doc-name">
          <AppBrandName />
          {activeTabTitle && (
            <>
              <span className="titlebar-sep"> — </span>
              <span className="titlebar-active-tab">{activeTabTitle}</span>
            </>
          )}
          {!activeTabTitle && workspacePath && (
            <>
              <span className="titlebar-sep"> — </span>
              <span className="titlebar-workspace-name">
                {workspacePath.split(/[\\/]/).filter(Boolean).pop()}
              </span>
            </>
          )}
        </span>
      </div>

      {/* Right Section: Layout Toggles & Window Controls */}
      <div className="titlebar-right">
        {/* Layout Icons Group */}
        <div className="titlebar-layout-toggles">
          <button
            type="button"
            onClick={onToggleLeftSidebar}
            className={`layout-icon-btn ${leftSidebarOpen ? 'active' : ''}`}
            title="Toggle Primary Sidebar (Ctrl+B)"
            aria-label="Toggle Primary Sidebar"
            aria-pressed={leftSidebarOpen}
          >
            <SidebarLeftIcon size={16} open={leftSidebarOpen} />
          </button>
          <button
            type="button"
            onClick={onToggleBottomPanel}
            className={`layout-icon-btn ${bottomPanelOpen ? 'active' : ''}`}
            title={`Toggle Bottom Panel: Diagnostics & Problems (Ctrl+\`) ${problemCount > 0 ? `(${problemCount} issues)` : ''}`}
            aria-label="Toggle Bottom Panel"
            aria-pressed={bottomPanelOpen}
          >
            <PanelBottomIcon size={16} open={bottomPanelOpen} />
          </button>
          <button
            type="button"
            onClick={onToggleRightSidebar}
            className={`layout-icon-btn ${rightSidebarOpen ? 'active' : ''}`}
            title="Toggle Secondary Sidebar (Ctrl+J)"
            aria-label="Toggle Secondary Sidebar"
            aria-pressed={rightSidebarOpen}
          >
            <SidebarRightIcon size={16} open={rightSidebarOpen} />
          </button>
        </div>

        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="layout-icon-btn"
            title="Application Settings (Ctrl+,)"
            aria-label="Open Settings"
            style={{ marginRight: 6 }}
          >
            <SettingsIcon size={15} />
          </button>
        )}

        {/* Window Control Buttons: Minimize, Maximize, Close */}
        <div className="window-controls-group">
          <button
            type="button"
            onClick={handleMinimize}
            className="window-control-btn minimize"
            title="Minimize"
            aria-label="Minimize"
          >
            <MinimizeIcon size={12} />
          </button>
          <button
            type="button"
            onClick={handleMaximize}
            className="window-control-btn maximize"
            title={isMaximized ? 'Restore' : 'Maximize'}
            aria-label={isMaximized ? 'Restore' : 'Maximize'}
          >
            {isMaximized ? <RestoreIcon size={11} /> : <MaximizeIcon size={11} />}
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="window-control-btn close"
            title="Close"
            aria-label="Close"
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </div>
    </header>
  );
}

export default Toolbar;
