import { useEffect } from 'react';

/**
 * Subscribes to native Electron application menu IPC actions and cleans up on unmount.
 */
export function useElectronMenu({
  handleNewFile,
  handleOpenFileDialog,
  handleOpenFolderDialog,
  handleCloseWorkspaceFolder,
  setIsNewVehicleModalOpen,
  handleOpenDaeDialog,
  handleUnloadDae,
  handleSave,
  handleSaveAs,
  setLeftSidebarOpen,
  setRightSidebarOpen,
  setBottomPanelOpen,
  setLayoutMode,
  setViewportSource,
  setIsViewportDetached,
  setDetachedWindow
}) {
  useEffect(() => {
    if (!window.jbeamAPI?.onMenuAction) return;

    const unsubs = [
      window.jbeamAPI.onMenuAction('menu-new-file', () => handleNewFile()),
      window.jbeamAPI.onMenuAction('menu-open-file', () => handleOpenFileDialog()),
      window.jbeamAPI.onMenuAction('menu-open-folder', () => handleOpenFolderDialog()),
      window.jbeamAPI.onMenuAction('menu-close-folder', () => handleCloseWorkspaceFolder()),
      window.jbeamAPI.onMenuAction('menu-new-vehicle', () => setIsNewVehicleModalOpen(true)),
      window.jbeamAPI.onMenuAction('menu-load-dae', () => handleOpenDaeDialog()),
      window.jbeamAPI.onMenuAction('menu-unload-dae', () => handleUnloadDae()),
      window.jbeamAPI.onMenuAction('menu-save', () => handleSave()),
      window.jbeamAPI.onMenuAction('menu-save-as', () => handleSaveAs()),
      window.jbeamAPI.onMenuAction('menu-toggle-left-sidebar', () =>
        setLeftSidebarOpen((prev) => !prev)
      ),
      window.jbeamAPI.onMenuAction('menu-toggle-right-sidebar', () =>
        setRightSidebarOpen((prev) => !prev)
      ),
      window.jbeamAPI.onMenuAction('menu-toggle-bottom-panel', () =>
        setBottomPanelOpen((prev) => !prev)
      ),
      window.jbeamAPI.onMenuAction('menu-set-layout', (layout) => setLayoutMode(layout)),
      window.jbeamAPI.onMenuAction('menu-set-viewport-source', (source) => {
        if (source) setViewportSource(source);
      }),
      window.jbeamAPI.onMenuAction('detached-viewport-closed', () => {
        setIsViewportDetached(false);
        setDetachedWindow(null);
        setLeftSidebarOpen(true);
      })
    ];

    return () => {
      unsubs.forEach((unsub) => {
        if (typeof unsub === 'function') unsub();
      });
    };
  }, [
    handleNewFile,
    handleSave,
    handleSaveAs,
    handleOpenFileDialog,
    handleOpenFolderDialog,
    handleCloseWorkspaceFolder,
    handleOpenDaeDialog,
    handleUnloadDae,
    setIsNewVehicleModalOpen,
    setLeftSidebarOpen,
    setRightSidebarOpen,
    setBottomPanelOpen,
    setLayoutMode,
    setViewportSource,
    setIsViewportDetached,
    setDetachedWindow
  ]);
}
