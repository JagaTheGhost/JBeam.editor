import { useState, useRef, useEffect, useCallback } from 'react';
import {
  loadSavedOpenTabs,
  saveOpenTabs,
  loadActiveTabId,
  saveActiveTabId
} from '../infrastructure/sessionStorage.js';
import { saveFileDirect, saveFileWithDialog } from '../infrastructure/fileSystem.js';

/**
 * Manages open editor tabs, active tab state, special tabs (Settings/Assembly/Meshes),
 * session persistence via infrastructure/sessionStorage.js, and unsaved-close confirmation.
 */
export function useTabManagement({
  untitledContent,
  setLeftTab,
  setLeftSidebarOpen,
  onClearSelectionOnClose,
  setCodeHoveredElement,
  setCodeSelectedElements,
  setActiveTool,
  isViewportDetached,
  layoutMode,
  setLayoutMode
}) {
  const [tabs, setTabs] = useState(() => {
    const parsed = loadSavedOpenTabs();
    if (parsed.length > 0) {
      return parsed.map((t, idx) => ({
        id: t.id || `tab-saved-${idx}`,
        title: t.title || (t.filePath ? t.filePath.split(/[\\/]/).pop() : 'untitled.jbeam'),
        filePath: t.filePath || null,
        content: t.content || untitledContent,
        isDirty: false
      }));
    }
    return [];
  });

  const [activeTabId, setActiveTabId] = useState(() => loadActiveTabId());
  const [unsavedModalTab, setUnsavedModalTab] = useState(null);
  const [pendingAppCloseDirtyTabs, setPendingAppCloseDirtyTabs] = useState(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const tabsRef = useRef(tabs);
  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  const activeTabIdRef = useRef(activeTabId);
  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  // Persist open tabs & active tab to localStorage via sessionStorage boundary
  useEffect(() => {
    const serializableTabs = tabs
      .filter((t) => t.filePath)
      .map((t) => ({
        id: t.id,
        title: t.title,
        filePath: t.filePath,
        pinned: Boolean(t.pinned)
      }));
    if (serializableTabs.length > 0) {
      saveOpenTabs(serializableTabs);
      saveActiveTabId(activeTabId);
    } else {
      saveOpenTabs([]);
      saveActiveTabId(null);
    }
  }, [tabs, activeTabId]);

  // Handle Electron window close requests: prompt if any open tab has unsaved changes
  useEffect(() => {
    if (isViewportDetached) return undefined;
    if (typeof window.jbeamAPI?.onCloseRequested === 'function') {
      return window.jbeamAPI.onCloseRequested(() => {
        const dirty = (tabsRef.current || []).filter((t) => t.isDirty);
        if (dirty.length === 0) {
          window.jbeamAPI?.confirmClose?.();
          return;
        }
        setPendingAppCloseDirtyTabs(dirty);
      });
    }
    const handleWindowBeforeUnload = (e) => {
      const hasDirty = tabs.some((t) => t.isDirty);
      if (hasDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleWindowBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleWindowBeforeUnload);
  }, [isViewportDetached, tabs]);

  const openSpecialTab = useCallback(
    (tabType) => {
      const meta = {
        settings: { id: '__tab_settings__', title: 'Settings' },
        assembly: { id: '__tab_assembly__', title: 'Assembly' },
        meshes: { id: '__tab_meshes__', title: 'Meshes' }
      }[tabType];
      if (!meta) return;

      setTabs((prev) => {
        const existing = prev.find((t) => t.tabType === tabType || t.id === meta.id);
        if (existing) return prev;
        return [
          ...prev,
          {
            id: meta.id,
            title: meta.title,
            tabType,
            filePath: null,
            content: '',
            isDirty: false
          }
        ];
      });
      setActiveTabId(meta.id);

      if (tabType === 'assembly' || tabType === 'meshes') {
        setLeftTab(tabType);
        setLeftSidebarOpen(true);
      }
    },
    [setLeftTab, setLeftSidebarOpen]
  );

  const openContentAsTab = useCallback((title, filePath, content) => {
    setTabs((prev) => {
      const filtered = prev.filter((t) => !(t.id === 'tab-untitled' && !t.isDirty && !t.filePath));
      const existingTab = filtered.find(
        (t) => (filePath && t.filePath === filePath) || t.title === title
      );
      if (existingTab) {
        setActiveTabId(existingTab.id);
        return filtered;
      }
      const newTab = {
        id: `tab-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        title,
        filePath: filePath || null,
        content,
        isDirty: false
      };
      setActiveTabId(newTab.id);
      return [...filtered, newTab];
    });
  }, []);

  const doCloseTab = useCallback(
    (tabId) => {
      setTabs((prev) => {
        const remaining = prev.filter((t) => t.id !== tabId);
        if (remaining.length === 0) {
          setActiveTabId(null);
          onClearSelectionOnClose?.();
          setActiveTool?.('select');
          return [];
        }
        if (activeTabId === tabId) {
          setActiveTabId(remaining[remaining.length - 1].id);
          onClearSelectionOnClose?.();
          setCodeHoveredElement?.(null);
          setCodeSelectedElements?.(null);
        }
        return remaining;
      });
      setUnsavedModalTab(null);
    },
    [
      activeTabId,
      onClearSelectionOnClose,
      setActiveTool,
      setCodeHoveredElement,
      setCodeSelectedElements
    ]
  );

  const handleCloseTab = useCallback(
    (tabId) => {
      const tabToClose = tabs.find((t) => t.id === tabId);
      if (tabToClose && tabToClose.isDirty) {
        setUnsavedModalTab(tabToClose);
        return;
      }
      doCloseTab(tabId);
    },
    [tabs, doCloseTab]
  );

  const handleCloseOtherTabs = useCallback(
    (tabId) => {
      tabs.forEach((t) => {
        if (t.id !== tabId && !t.pinned) handleCloseTab(t.id);
      });
    },
    [tabs, handleCloseTab]
  );

  const handleCloseAllTabs = useCallback(() => {
    tabs.forEach((t) => {
      if (!t.pinned) handleCloseTab(t.id);
    });
  }, [tabs, handleCloseTab]);

  const handleConfirmSaveAndClose = useCallback(async () => {
    if (!unsavedModalTab) return;
    const tab = unsavedModalTab;
    try {
      if (tab.filePath && window.jbeamAPI?.saveDirectFile) {
        await saveFileDirect(tab.filePath, tab.content);
      } else {
        const res = await saveFileWithDialog(tab.content, tab.filePath || tab.title);
        if (res?.canceled) return;
      }
      doCloseTab(tab.id);
    } catch (e) {
      console.error('Failed to save file before closing:', e);
    }
  }, [unsavedModalTab, doCloseTab]);

  const handleDiscardAndClose = useCallback(() => {
    if (!unsavedModalTab) return;
    doCloseTab(unsavedModalTab.id);
  }, [unsavedModalTab, doCloseTab]);

  const handleCancelClose = useCallback(() => {
    setUnsavedModalTab(null);
  }, []);

  const handleCancelAppClose = useCallback(() => {
    setPendingAppCloseDirtyTabs(null);
  }, []);

  const handleDiscardAppClose = useCallback(() => {
    setPendingAppCloseDirtyTabs(null);
    window.jbeamAPI?.confirmClose?.();
  }, []);

  const handleConfirmSaveAppClose = useCallback(async () => {
    const dirtyTabs = pendingAppCloseDirtyTabs || [];
    try {
      for (const tab of dirtyTabs) {
        if (tab.filePath && window.jbeamAPI?.saveDirectFile) {
          await saveFileDirect(tab.filePath, tab.content);
        } else {
          const res = await saveFileWithDialog(tab.content, tab.filePath || tab.title);
          if (res?.canceled) return;
        }
      }
      setTabs((prev) => prev.map((t) => (t.isDirty ? { ...t, isDirty: false } : t)));
      setPendingAppCloseDirtyTabs(null);
      window.jbeamAPI?.confirmClose?.();
    } catch (e) {
      console.error('Failed to save unsaved files before closing:', e);
    }
  }, [pendingAppCloseDirtyTabs]);

  const handleSelectDocumentTab = useCallback((tabId) => {
    setActiveTabId(tabId);
  }, []);

  const handleTogglePinTab = useCallback((tabId) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t)));
  }, []);

  const handleDoubleClickDocumentTab = useCallback(
    (tab) => {
      if (isViewportDetached) return;
      const isJbeam = (tab?.filePath || tab?.title || '').toLowerCase().endsWith('.jbeam');
      if (isJbeam && layoutMode === 'viewport') {
        setLayoutMode('hybrid');
      }
    },
    [isViewportDetached, layoutMode, setLayoutMode]
  );

  return {
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    activeTab,
    activeTabRef,
    tabsRef,
    activeTabIdRef,
    unsavedModalTab,
    setUnsavedModalTab,
    pendingAppCloseDirtyTabs,
    handleCancelAppClose,
    handleDiscardAppClose,
    handleConfirmSaveAppClose,
    openSpecialTab,
    openContentAsTab,
    doCloseTab,
    handleCloseTab,
    handleCloseOtherTabs,
    handleCloseAllTabs,
    handleConfirmSaveAndClose,
    handleDiscardAndClose,
    handleCancelClose,
    handleSelectDocumentTab,
    handleTogglePinTab,
    handleDoubleClickDocumentTab
  };
}
