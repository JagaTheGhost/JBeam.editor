import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import {
  FolderIcon,
  FileIcon,
  FilePlusIcon,
  FolderPlusIcon,
  NewVehicleIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  CloseIcon,
  CubeIcon,
  SlidersIcon,
  CodeIcon,
  SearchIcon,
  ReloadIcon,
  CollapseAllIcon,
  ExpandAllIcon
} from '../../components/Icons.jsx';
import { Button, ContextMenu } from '../../components/ui/index.js';

function getFileVisualMeta(fileName) {
  const lower = String(fileName || '').toLowerCase();
  const ext = lower.includes('.') ? lower.split('.').pop() : '';

  switch (ext) {
    case 'jbeam':
      return {
        kind: 'jbeam',
        badge: 'JB',
        extLabel: 'jbeam',
        color: '#38bdf8',
        nameClass: 'jbeam-name'
      };
    case 'dae':
      return { kind: 'dae', badge: '3D', extLabel: 'dae', color: '#f59e0b', nameClass: 'dae-name' };
    case 'pc':
      return {
        kind: 'pc',
        badge: 'PC',
        extLabel: 'config',
        color: '#34d399',
        nameClass: 'pc-name'
      };
    case 'json':
      return {
        kind: 'json',
        badge: '{}',
        extLabel: 'json',
        color: '#fbbf24',
        nameClass: 'json-name'
      };
    case 'html':
    case 'htm':
      return {
        kind: 'html',
        badge: '</>',
        extLabel: 'html',
        color: '#fb7185',
        nameClass: 'html-name'
      };
    case 'css':
    case 'scss':
      return { kind: 'css', badge: '#', extLabel: ext, color: '#60a5fa', nameClass: 'css-name' };
    case 'js':
    case 'ts':
    case 'lua':
      return {
        kind: 'script',
        badge: ext.toUpperCase(),
        extLabel: ext,
        color: '#a78bfa',
        nameClass: 'script-name'
      };
    case 'dds':
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
      return {
        kind: 'image',
        badge: 'IMG',
        extLabel: ext,
        color: '#2dd4bf',
        nameClass: 'image-name'
      };
    default:
      return { kind: 'other', badge: null, extLabel: ext || '', color: '#94a3b8', nameClass: '' };
  }
}

function getFolderColor(folderName) {
  const lower = String(folderName || '').toLowerCase();
  if (lower.includes('jbeam') || lower === 'vehicles') return '#38bdf8';
  if (lower === 'common') return '#34d399';
  if (lower.includes('input') || lower.includes('config')) return '#fbbf24';
  if (lower.includes('gauge') || lower.includes('ui') || lower.includes('html')) return '#fb7185';
  if (lower.includes('art') || lower.includes('tex') || lower.includes('mat')) return '#a78bfa';
  return '#eab308';
}

function renderFileTypeIcon(meta) {
  if (meta.kind === 'dae') {
    return <CubeIcon size={13} className="file-icon" style={{ color: meta.color }} />;
  }
  if (meta.kind === 'pc') {
    return <SlidersIcon size={13} className="file-icon" style={{ color: meta.color }} />;
  }
  if (meta.kind === 'html' || meta.kind === 'script') {
    return <CodeIcon size={13} className="file-icon" style={{ color: meta.color }} />;
  }
  if (meta.badge) {
    return (
      <span
        className="explorer-ext-badge"
        style={{
          color: meta.color,
          borderColor: `${meta.color}44`,
          backgroundColor: `${meta.color}18`
        }}
      >
        {meta.badge}
      </span>
    );
  }
  return <FileIcon size={13} className="file-icon" style={{ color: meta.color }} />;
}

function FolderGlyph({ isOpen, color }) {
  if (isOpen) {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="folder-icon"
      >
        <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
      </svg>
    );
  }
  return <FolderIcon size={14} className="folder-icon" style={{ color }} />;
}

function filterFileTree(items, query) {
  if (!query) return items;
  const q = query.toLowerCase();
  const out = [];
  for (const item of items) {
    if (item.isDirectory) {
      const folderMatch = item.name.toLowerCase().includes(q);
      const children = folderMatch
        ? item.children || []
        : filterFileTree(item.children || [], query);
      if (folderMatch || children.length > 0) {
        out.push({ ...item, children });
      }
    } else if (item.name.toLowerCase().includes(q)) {
      out.push(item);
    }
  }
  return out;
}

function collectFolderPaths(items, out = []) {
  for (const item of items || []) {
    if (item.isDirectory) {
      out.push(item.path);
      collectFolderPaths(item.children, out);
    }
  }
  return out;
}

export function ProjectExplorer({
  workspacePath,
  files = [],
  activeFilePath,
  openFilePaths = [],
  onOpenFile,
  onOpenFolderDialog,
  onOpenFileDialog,
  onCloseFolder,
  onRefreshWorkspace,
  onNewVehicle,
  onCreateFile,
  onCreateFolder,
  onRenameItem,
  onDeleteItem,
  onPasteItem
}) {
  const [expandedFolders, setExpandedFolders] = useState({});
  const [selectedFolderPath, setSelectedFolderPath] = useState(null);
  const [createTargetDir, setCreateTargetDir] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [inlineCreateType, setInlineCreateType] = useState(null); // 'file' | 'folder' | null
  const [newItemName, setNewItemName] = useState('');
  const [renamingItem, setRenamingItem] = useState(null); // { path, name, isDirectory }
  const [renameValue, setRenameValue] = useState('');
  const [clipboardItem, setClipboardItem] = useState(null); // { mode: 'copy'|'cut', path, name, isDirectory }
  const [contextMenu, setContextMenu] = useState(null); // { x, y, item }
  const [stickyFolders, setStickyFolders] = useState([]); // [{ path, depth }]
  const [focusedPath, setFocusedPath] = useState(null);
  const inputRef = useRef(null);
  const renameInputRef = useRef(null);
  const renameStartedAtRef = useRef(0);
  const treeRef = useRef(null);
  const rowRefs = useRef(new Map());
  const pendingStickyCollapseRef = useRef(null);

  const normCmp = (p) =>
    String(p || '')
      .replace(/\\/g, '/')
      .replace(/\/+$/, '')
      .toLowerCase();

  const getParentDir = (p) => {
    if (!p) return workspacePath || null;
    const norm = String(p).replace(/\\/g, '/');
    const idx = norm.lastIndexOf('/');
    if (idx <= 0) return workspacePath || null;
    return p.slice(0, idx);
  };

  const handleRowContextMenu = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 190),
      y: Math.min(e.clientY, window.innerHeight - 210),
      item
    });
  };

  const copyText = (text) => {
    if (text && navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
    }
  };

  const openPathSet = useMemo(() => {
    const set = new Set();
    for (const p of openFilePaths || []) {
      if (p) set.add(String(p).replace(/\\/g, '/').toLowerCase());
    }
    return set;
  }, [openFilePaths]);

  const filteredFiles = useMemo(() => {
    return filterFileTree(files || [], searchQuery.trim());
  }, [files, searchQuery]);

  const visibleEntries = useMemo(() => {
    const out = [];
    const walk = (items, parentPath = null, depth = 0) => {
      for (const item of items || []) {
        const isExpanded = item.isDirectory
          ? searchQuery.trim()
            ? true
            : expandedFolders[item.path] !== false
          : false;
        out.push({ item, parentPath, depth, isExpanded });
        if (item.isDirectory && isExpanded && item.children?.length) {
          walk(item.children, item.path, depth + 1);
        }
      }
    };
    walk(filteredFiles);
    return out;
  }, [filteredFiles, expandedFolders, searchQuery]);

  const visibleEntryMap = useMemo(() => {
    const map = new Map();
    visibleEntries.forEach((entry, index) => {
      map.set(entry.item.path, { ...entry, index });
    });
    return map;
  }, [visibleEntries]);

  const effectiveFocusedPath = useMemo(() => {
    if (focusedPath && visibleEntryMap.has(focusedPath)) return focusedPath;
    if (activeFilePath) {
      const normActive = normCmp(activeFilePath);
      const activeEntry = visibleEntries.find((e) => normCmp(e.item.path) === normActive);
      if (activeEntry) return activeEntry.item.path;
    }
    return visibleEntries[0]?.item.path || null;
  }, [focusedPath, visibleEntryMap, activeFilePath, visibleEntries]);

  const focusTreePath = useCallback((targetPath) => {
    if (!targetPath) return;
    setFocusedPath(targetPath);
    const el = rowRefs.current.get(targetPath);
    if (el && typeof el.focus === 'function') {
      el.focus();
    }
  }, []);

  const allFolderPaths = useMemo(() => collectFolderPaths(files || []), [files]);

  useEffect(() => {
    if (inlineCreateType && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [inlineCreateType]);

  useEffect(() => {
    if (renamingItem) {
      renameStartedAtRef.current = Date.now();
      const timer = setTimeout(() => {
        if (!renameInputRef.current) return;
        renameInputRef.current.focus();
        const dotIdx = !renamingItem.isDirectory ? renamingItem.name.lastIndexOf('.') : -1;
        if (dotIdx > 0) {
          renameInputRef.current.setSelectionRange(0, dotIdx);
        } else {
          renameInputRef.current.select();
        }
      }, 25);
      return () => clearTimeout(timer);
    }
  }, [renamingItem]);

  const handleStartRename = (item) => {
    renameStartedAtRef.current = Date.now();
    setRenamingItem({ path: item.path, name: item.name, isDirectory: item.isDirectory });
    setRenameValue(item.name);
  };

  const handleCommitRename = async (fromBlur = false) => {
    if (!renamingItem) return;
    if (fromBlur && Date.now() - renameStartedAtRef.current < 150) {
      renameInputRef.current?.focus();
      return;
    }
    const trimmed = renameValue.trim();
    const oldPath = renamingItem.path;
    const oldName = renamingItem.name;
    setRenamingItem(null);
    if (!fromBlur) {
      setTimeout(() => focusTreePath(oldPath), 0);
    }
    if (!trimmed || trimmed === oldName) return;
    if (onRenameItem) {
      await onRenameItem(oldPath, trimmed);
    }
  };

  const handleTreeItemKeyDown = async (e, item) => {
    if (renamingItem || inlineCreateType || e.target.tagName === 'INPUT') return;
    const entry = visibleEntryMap.get(item.path);
    if (!entry) return;
    const { index, parentPath, isExpanded } = entry;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = visibleEntries[Math.min(index + 1, visibleEntries.length - 1)];
      if (next) focusTreePath(next.item.path);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = visibleEntries[Math.max(index - 1, 0)];
      if (prev) focusTreePath(prev.item.path);
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (visibleEntries[0]) focusTreePath(visibleEntries[0].item.path);
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = visibleEntries[visibleEntries.length - 1];
      if (last) focusTreePath(last.item.path);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (item.isDirectory) {
        if (!isExpanded) {
          toggleFolder(item.path, false);
        } else {
          const next = visibleEntries[index + 1];
          if (next && next.parentPath === item.path) {
            focusTreePath(next.item.path);
          }
        }
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (item.isDirectory && isExpanded) {
        toggleFolder(item.path, true);
      } else if (parentPath) {
        focusTreePath(parentPath);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (item.isDirectory) {
        toggleFolder(item.path, isExpanded);
      } else {
        setSelectedFolderPath(getParentDir(item.path));
        onOpenFile?.(item.path);
      }
    } else if (e.key === 'F2' && workspacePath) {
      e.preventDefault();
      handleStartRename(item);
    } else if (e.key === 'Delete' && workspacePath && onDeleteItem) {
      e.preventDefault();
      await onDeleteItem(item.path, item.name, item.isDirectory);
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const lower = e.key.toLowerCase();
      if (lower === 'x') {
        e.preventDefault();
        setClipboardItem({
          mode: 'cut',
          path: item.path,
          name: item.name,
          isDirectory: item.isDirectory
        });
      } else if (lower === 'c') {
        e.preventDefault();
        setClipboardItem({
          mode: 'copy',
          path: item.path,
          name: item.name,
          isDirectory: item.isDirectory
        });
      } else if (lower === 'v' && workspacePath && clipboardItem) {
        e.preventDefault();
        const target = item.isDirectory ? item.path : getParentDir(item.path);
        const itemToPaste = clipboardItem;
        const ok = await onPasteItem?.(itemToPaste, target);
        if (ok && itemToPaste.mode === 'cut') {
          setClipboardItem(null);
        }
      }
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      setContextMenu({
        x: Math.min(rect.left + 24, window.innerWidth - 190),
        y: Math.min(rect.bottom, window.innerHeight - 210),
        item
      });
    }
  };

  const toggleFolder = (path, currentExpanded) => {
    setSelectedFolderPath(path);
    setExpandedFolders((prev) => ({ ...prev, [path]: !currentExpanded }));
  };

  const handleCollapseAll = () => {
    const next = {};
    for (const p of allFolderPaths) next[p] = false;
    setExpandedFolders(next);
  };

  const handleExpandAll = () => {
    const next = {};
    for (const p of allFolderPaths) next[p] = true;
    setExpandedFolders(next);
  };

  const handleStartCreateFile = (e, explicitDir = null) => {
    e?.stopPropagation();
    const targetDir = explicitDir || selectedFolderPath || workspacePath || null;
    setCreateTargetDir(targetDir);
    if (targetDir) setExpandedFolders((prev) => ({ ...prev, [targetDir]: true }));
    setInlineCreateType('file');
    setNewItemName('');
  };

  const handleStartCreateFolder = (e, explicitDir = null) => {
    e?.stopPropagation();
    const targetDir = explicitDir || selectedFolderPath || workspacePath || null;
    setCreateTargetDir(targetDir);
    if (targetDir) setExpandedFolders((prev) => ({ ...prev, [targetDir]: true }));
    setInlineCreateType('folder');
    setNewItemName('');
  };

  const handleCancelCreate = () => {
    setInlineCreateType(null);
    setCreateTargetDir(null);
    setNewItemName('');
  };

  const areAllCollapsed =
    allFolderPaths.length > 0 && allFolderPaths.every((p) => expandedFolders[p] === false);

  const folderItemMap = useMemo(() => {
    const map = new Map();
    const walk = (items) => {
      if (!items) return;
      for (const item of items) {
        if (item.isDirectory) {
          map.set(item.path, item);
          if (item.children) walk(item.children);
        }
      }
    };
    walk(filteredFiles);
    return map;
  }, [filteredFiles]);

  const updateStickyFolders = useCallback(() => {
    const STICKY_ROW_H = 24;
    const treeEl = treeRef.current;
    if (!treeEl || treeEl.scrollTop <= 0) {
      setStickyFolders((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const treeRect = treeEl.getBoundingClientRect();
    const folderEls = treeEl.querySelectorAll('.explorer-folder.is-expanded');
    const next = [];
    for (const el of folderEls) {
      const depth = Number(el.getAttribute('data-depth') || 0);
      if (depth >= 5) continue;
      // Ensure contiguous parent chain (never orphan a deeper folder)
      if (depth > next.length) continue;
      const rect = el.getBoundingClientRect();
      const relTop = rect.top - treeRect.top;
      const relBottom = rect.bottom - treeRect.top;
      if (relTop < depth * STICKY_ROW_H && relBottom > (depth + 1) * STICKY_ROW_H) {
        const path = el.getAttribute('data-folder-path');
        if (path) {
          // Replace any previously recorded sibling at this same depth or deeper
          if (depth < next.length) next.length = depth;
          next.push({ path, depth });
        }
      }
    }
    setStickyFolders((prev) => {
      if (
        prev.length === next.length &&
        prev.every((item, i) => item.path === next[i].path && item.depth === next[i].depth)
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    const STICKY_ROW_H = 24;
    const pending = pendingStickyCollapseRef.current;
    const treeEl = treeRef.current;
    if (pending && treeEl) {
      pendingStickyCollapseRef.current = null;
      const folderEls = treeEl.querySelectorAll('.explorer-folder');
      for (const el of folderEls) {
        if (el.getAttribute('data-folder-path') === pending.path) {
          const treeRect = treeEl.getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          const folderTopInTree = elRect.top - treeRect.top + treeEl.scrollTop;
          treeEl.scrollTop = Math.max(0, folderTopInTree - pending.depth * STICKY_ROW_H);
          break;
        }
      }
    }
    updateStickyFolders();
  }, [filteredFiles, expandedFolders, searchQuery, updateStickyFolders]);

  const handleStickyFolderClick = (folderPath, depth) => {
    pendingStickyCollapseRef.current = { path: folderPath, depth };
    toggleFolder(folderPath, true);
  };

  const handleToggleCollapseExpandAll = () => {
    if (areAllCollapsed) {
      handleExpandAll();
    } else {
      handleCollapseAll();
    }
  };

  const handleCommitCreate = () => {
    const val = newItemName.trim();
    if (!val) {
      handleCancelCreate();
      return;
    }
    const targetDir = createTargetDir || selectedFolderPath || workspacePath || null;
    if (inlineCreateType === 'file' && onCreateFile) {
      onCreateFile(val, null, targetDir);
    } else if (inlineCreateType === 'folder' && onCreateFolder) {
      onCreateFolder(val, targetDir);
    }
    handleCancelCreate();
  };

  const renderInlineCreateBox = () => (
    <div
      className="explorer-inline-create-box"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="explorer-inline-create-row">
        {inlineCreateType === 'folder' ? (
          <FolderIcon size={14} className="folder-icon" />
        ) : (
          <FileIcon size={13} className="file-icon jbeam-file" />
        )}
        <input
          ref={inputRef}
          type="text"
          className="explorer-inline-create-input"
          aria-label={inlineCreateType === 'folder' ? 'New folder name' : 'New file name'}
          value={newItemName}
          placeholder={inlineCreateType === 'folder' ? 'folder_name' : 'new_part.jbeam'}
          onChange={(e) => setNewItemName(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') handleCommitCreate();
            if (e.key === 'Escape') handleCancelCreate();
          }}
          onBlur={handleCommitCreate}
        />
      </div>
      <span className="explorer-inline-hint">Press Enter to create, Esc to cancel</span>
    </div>
  );

  const renderTree = (items, depth = 0) => {
    if (!items || items.length === 0) return null;

    return items.map((item) => {
      if (item.isDirectory) {
        const isExpanded = searchQuery.trim() ? true : expandedFolders[item.path] !== false;
        const folderColor = getFolderColor(item.name);
        const childCount = (item.children || []).length;
        const isRowFocused = effectiveFocusedPath === item.path;
        return (
          <div
            key={item.path}
            className={`explorer-folder ${isExpanded ? 'is-expanded' : ''}`}
            data-folder-path={item.path}
            data-depth={depth}
          >
            <div
              ref={(el) => {
                if (el) rowRefs.current.set(item.path, el);
                else rowRefs.current.delete(item.path);
              }}
              role="treeitem"
              aria-expanded={isExpanded}
              aria-selected={selectedFolderPath === item.path || isRowFocused}
              tabIndex={isRowFocused ? 0 : -1}
              className={`explorer-row explorer-folder-row ${selectedFolderPath === item.path ? 'selected-target' : ''}`}
              onClick={() => {
                setFocusedPath(item.path);
                toggleFolder(item.path, isExpanded);
              }}
              onFocus={() => setFocusedPath(item.path)}
              onKeyDown={(e) => handleTreeItemKeyDown(e, item)}
              onContextMenu={(e) => handleRowContextMenu(e, item)}
              data-tooltip={`${item.name} (${childCount} items)`}
            >
              <span className="arrow">
                {isExpanded ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
              </span>
              <FolderGlyph isOpen={isExpanded} color={folderColor} />
              {renamingItem?.path === item.path ? (
                <input
                  ref={renameInputRef}
                  type="text"
                  className="explorer-inline-rename-input"
                  aria-label={`Rename ${item.name}`}
                  value={renameValue}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') handleCommitRename(false);
                    if (e.key === 'Escape') {
                      setRenamingItem(null);
                      setTimeout(() => focusTreePath(item.path), 0);
                    }
                  }}
                  onBlur={() => handleCommitRename(true)}
                />
              ) : (
                <span
                  className={`item-name ${clipboardItem?.mode === 'cut' && clipboardItem?.path === item.path ? 'is-cut' : ''}`}
                >
                  {item.name}
                </span>
              )}
              <span className="explorer-folder-count">{childCount}</span>
            </div>
            {isExpanded && (
              <div className="explorer-subfolder" role="group">
                {inlineCreateType &&
                  normCmp(createTargetDir) === normCmp(item.path) &&
                  renderInlineCreateBox()}
                {renderTree(item.children || [], depth + 1)}
              </div>
            )}
          </div>
        );
      } else {
        const meta = getFileVisualMeta(item.name);
        const normPath = String(item.path || '')
          .replace(/\\/g, '/')
          .toLowerCase();
        const isActive =
          activeFilePath && String(activeFilePath).replace(/\\/g, '/').toLowerCase() === normPath;
        const isRowFocused = effectiveFocusedPath === item.path;

        return (
          <div
            key={item.path}
            ref={(el) => {
              if (el) rowRefs.current.set(item.path, el);
              else rowRefs.current.delete(item.path);
            }}
            role="treeitem"
            aria-selected={isActive || isRowFocused}
            tabIndex={isRowFocused ? 0 : -1}
            className={`explorer-row explorer-file-row ${isActive ? 'active' : ''}`}
            onClick={() => {
              setFocusedPath(item.path);
              setSelectedFolderPath(getParentDir(item.path));
              onOpenFile(item.path);
            }}
            onFocus={() => setFocusedPath(item.path)}
            onKeyDown={(e) => handleTreeItemKeyDown(e, item)}
            onContextMenu={(e) => handleRowContextMenu(e, item)}
            data-tooltip={item.path || item.name}
          >
            {renderFileTypeIcon(meta)}
            {renamingItem?.path === item.path ? (
              <input
                ref={renameInputRef}
                type="text"
                className="explorer-inline-rename-input"
                aria-label={`Rename ${item.name}`}
                value={renameValue}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') handleCommitRename(false);
                  if (e.key === 'Escape') {
                    setRenamingItem(null);
                    setTimeout(() => focusTreePath(item.path), 0);
                  }
                }}
                onBlur={() => handleCommitRename(true)}
              />
            ) : (
              <span
                className={`item-name ${meta.nameClass} ${clipboardItem?.mode === 'cut' && clipboardItem?.path === item.path ? 'is-cut' : ''}`}
              >
                {item.name}
              </span>
            )}
          </div>
        );
      }
    });
  };

  const folderName = workspacePath ? workspacePath.split(/[\\/]/).filter(Boolean).pop() : null;

  return (
    <div className="project-explorer">
      {/* Explorer Header */}
      <div className="explorer-header">
        <span className="explorer-title" data-tooltip={workspacePath || undefined}>
          {folderName ? folderName.toUpperCase() : 'NO FOLDER OPENED'}
        </span>
        <div className="explorer-actions">
          {workspacePath ? (
            <>
              <button
                type="button"
                onClick={(e) => handleStartCreateFile(e)}
                className="action-btn"
                data-tooltip="New File..."
                aria-label="New File"
              >
                <FilePlusIcon size={15} />
              </button>
              <button
                type="button"
                onClick={(e) => handleStartCreateFolder(e)}
                className="action-btn"
                data-tooltip="New Folder..."
                aria-label="New Folder"
              >
                <FolderPlusIcon size={15} />
              </button>
              {onRefreshWorkspace && (
                <button
                  type="button"
                  onClick={onRefreshWorkspace}
                  className="action-btn"
                  data-tooltip="Refresh Explorer"
                  aria-label="Refresh Explorer"
                >
                  <ReloadIcon size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleCollapseExpandAll}
                className="action-btn"
                data-tooltip={
                  areAllCollapsed ? 'Expand All Folders' : 'Collapse Folders in Explorer'
                }
                aria-label={areAllCollapsed ? 'Expand All Folders' : 'Collapse Folders in Explorer'}
              >
                {areAllCollapsed ? <ExpandAllIcon size={15} /> : <CollapseAllIcon size={15} />}
              </button>
              {onCloseFolder && (
                <button
                  type="button"
                  onClick={onCloseFolder}
                  className="action-btn close-folder-btn"
                  data-tooltip="Close Workspace Folder"
                  aria-label="Close Workspace Folder"
                >
                  <CloseIcon size={13} />
                </button>
              )}
            </>
          ) : (
            <>
              {onNewVehicle && (
                <button
                  type="button"
                  onClick={onNewVehicle}
                  className="action-btn"
                  data-tooltip="New Vehicle Mod Project"
                  aria-label="New Vehicle Mod Project"
                >
                  <NewVehicleIcon size={16} />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenFolderDialog}
                className="action-btn"
                data-tooltip="Open Workspace Folder"
                aria-label="Open Workspace Folder"
              >
                <FolderIcon size={15} />
              </button>
              <button
                type="button"
                onClick={onOpenFileDialog}
                className="action-btn"
                data-tooltip="Open Individual JBeam File"
                aria-label="Open Individual JBeam File"
              >
                <FileIcon size={15} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Quick Filter Bar (Full-Width) */}
      {workspacePath && files && files.length > 0 && (
        <div className="explorer-filter-bar">
          <div className="explorer-search-wrap">
            <SearchIcon size={12} className="search-icon-muted" />
            <input
              type="text"
              aria-label="Filter project files"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter files..."
              className="explorer-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="explorer-search-clear-btn"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
              >
                <CloseIcon size={10} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Explorer Tree or Empty Workspace State */}
      <div className="explorer-tree-container">
        {stickyFolders.length > 0 && filteredFiles && filteredFiles.length > 0 && (
          <div className="explorer-sticky-stack">
            {stickyFolders.map(({ path: folderPath, depth }) => {
              const item = folderItemMap.get(folderPath);
              if (!item) return null;
              const folderColor = getFolderColor(item.name);
              const childCount = (item.children || []).length;
              return (
                <div
                  key={`sticky-${folderPath}`}
                  aria-hidden="true"
                  className={`explorer-row explorer-folder-row explorer-sticky-row ${selectedFolderPath === item.path ? 'selected-target' : ''}`}
                  style={{ paddingLeft: `${8 + depth * 20}px` }}
                  onClick={() => handleStickyFolderClick(item.path, depth)}
                  onContextMenu={(e) => handleRowContextMenu(e, item)}
                  data-tooltip={`${item.name} (${childCount} items)`}
                >
                  {Array.from({ length: depth }).map((_, idx) => (
                    <span
                      key={idx}
                      className="explorer-sticky-guide"
                      style={{ left: `${13 + idx * 20}px` }}
                    />
                  ))}
                  <span className="arrow">
                    <ChevronDownIcon size={12} />
                  </span>
                  <FolderGlyph isOpen color={folderColor} />
                  <span className="item-name">{item.name}</span>
                  <span className="explorer-folder-count">{childCount}</span>
                </div>
              );
            })}
          </div>
        )}
        <div
          className="explorer-tree"
          ref={treeRef}
          onScroll={updateStickyFolders}
          role="tree"
          aria-label="Project Files"
        >
          {inlineCreateType &&
            (!createTargetDir || normCmp(createTargetDir) === normCmp(workspacePath)) &&
            renderInlineCreateBox()}
          {filteredFiles && filteredFiles.length > 0 ? (
            renderTree(filteredFiles)
          ) : files && files.length > 0 ? (
            <div className="explorer-empty">No files matching "{searchQuery}"</div>
          ) : (
            <div className="empty-workspace-card">
              <div className="empty-workspace-icon-wrap">
                <FolderIcon size={32} />
              </div>
              <h4 className="empty-workspace-heading">No Folder Opened</h4>
              <p className="empty-workspace-sub">
                Open an existing BeamNG mod directory or scaffold a new vehicle project.
              </p>
              <div className="empty-workspace-actions">
                <Button
                  variant="primary"
                  size="lg"
                  icon={<FolderIcon size={14} />}
                  onClick={onOpenFolderDialog}
                  style={{ width: '100%' }}
                >
                  Open Folder
                </Button>
                {onNewVehicle && (
                  <Button
                    variant="secondary"
                    size="lg"
                    icon={<NewVehicleIcon size={14} />}
                    onClick={onNewVehicle}
                    style={{ width: '100%' }}
                  >
                    New Vehicle Mod
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Explorer Context Menu */}
      <ContextMenu
        isOpen={Boolean(contextMenu)}
        position={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null}
        ariaLabel="File Explorer Actions"
        onClose={() => setContextMenu(null)}
        items={
          contextMenu
            ? [
                contextMenu.item.isDirectory
                  ? {
                      id: 'toggle-folder',
                      label:
                        expandedFolders[contextMenu.item.path] !== false
                          ? 'Collapse Folder'
                          : 'Expand Folder',
                      onClick: () => {
                        const isExpanded = expandedFolders[contextMenu.item.path] !== false;
                        toggleFolder(contextMenu.item.path, isExpanded);
                      }
                    }
                  : {
                      id: 'open-file',
                      label: 'Open',
                      onClick: () => onOpenFile?.(contextMenu.item.path)
                    },
                ...(workspacePath
                  ? [
                      { divider: true },
                      {
                        id: 'new-file',
                        label: 'New File...',
                        onClick: () => {
                          const target = contextMenu.item.isDirectory
                            ? contextMenu.item.path
                            : getParentDir(contextMenu.item.path);
                          handleStartCreateFile(null, target);
                        }
                      },
                      {
                        id: 'new-folder',
                        label: 'New Folder...',
                        onClick: () => {
                          const target = contextMenu.item.isDirectory
                            ? contextMenu.item.path
                            : getParentDir(contextMenu.item.path);
                          handleStartCreateFolder(null, target);
                        }
                      },
                      { divider: true },
                      {
                        id: 'cut',
                        label: 'Cut',
                        shortcut: 'Ctrl+X',
                        onClick: () =>
                          setClipboardItem({
                            mode: 'cut',
                            path: contextMenu.item.path,
                            name: contextMenu.item.name,
                            isDirectory: contextMenu.item.isDirectory
                          })
                      },
                      {
                        id: 'copy',
                        label: 'Copy',
                        shortcut: 'Ctrl+C',
                        onClick: () =>
                          setClipboardItem({
                            mode: 'copy',
                            path: contextMenu.item.path,
                            name: contextMenu.item.name,
                            isDirectory: contextMenu.item.isDirectory
                          })
                      },
                      {
                        id: 'paste',
                        label: 'Paste',
                        shortcut: 'Ctrl+V',
                        disabled: !clipboardItem,
                        onClick: async () => {
                          if (!clipboardItem) return;
                          const target = contextMenu.item.isDirectory
                            ? contextMenu.item.path
                            : getParentDir(contextMenu.item.path);
                          const itemToPaste = clipboardItem;
                          const ok = await onPasteItem?.(itemToPaste, target);
                          if (ok && itemToPaste.mode === 'cut') {
                            setClipboardItem(null);
                          }
                        }
                      }
                    ]
                  : []),
                { divider: true },
                {
                  id: 'copy-path',
                  label: 'Copy Path',
                  onClick: () => copyText(contextMenu.item.path)
                },
                ...(workspacePath && contextMenu.item.path
                  ? [
                      {
                        id: 'copy-rel-path',
                        label: 'Copy Relative Path',
                        onClick: () => {
                          const normWs = workspacePath.replace(/\\/g, '/').replace(/\/+$/, '');
                          const normItem = String(contextMenu.item.path).replace(/\\/g, '/');
                          const rel = normItem.toLowerCase().startsWith(normWs.toLowerCase() + '/')
                            ? normItem.slice(normWs.length + 1)
                            : contextMenu.item.name;
                          copyText(rel);
                        }
                      }
                    ]
                  : []),
                {
                  id: 'copy-name',
                  label: 'Copy Name',
                  onClick: () => copyText(contextMenu.item.name)
                },
                ...(workspacePath
                  ? [
                      { divider: true },
                      {
                        id: 'rename',
                        label: 'Rename...',
                        shortcut: 'F2',
                        onClick: () => handleStartRename(contextMenu.item)
                      },
                      {
                        id: 'delete',
                        label: 'Delete',
                        shortcut: 'Del',
                        danger: true,
                        onClick: async () => {
                          const target = contextMenu.item;
                          await onDeleteItem?.(target.path, target.name, target.isDirectory);
                        }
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

export default ProjectExplorer;
