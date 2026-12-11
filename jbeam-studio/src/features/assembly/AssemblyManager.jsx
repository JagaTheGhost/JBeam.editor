import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import CustomSelect from '../../components/CustomSelect.jsx';
import {
  ChevronDownIcon,
  CheckIcon,
  CloseIcon,
  SaveIcon,
  CodeIcon,
  SlidersIcon,
  ReloadIcon,
  InfoIcon
} from '../../components/Icons.jsx';
import {
  safeFormatStr,
  cleanLocalizationString,
  collectSlotSubtreeSelections
} from './assemblyTreeUtils.js';
import { AssemblyErrorBoundary } from './components/AssemblyErrorBoundary.jsx';
import { SlotTreeNode } from './components/SlotTreeNode.jsx';
import { AssemblyTuningPanel } from './components/AssemblyTuningPanel.jsx';
import { AssemblyInfoPanel } from './components/AssemblyInfoPanel.jsx';

export function AssemblyManager({
  configurations = [],
  partsMap = {},
  assemblyTabs = [],
  activeAssemblyTab = null,
  compareAssemblyTabId = null,
  onSelectAssemblyTab,
  onCloseAssemblyTab,
  onCloseOtherAssemblyTabs,
  onCloseAllAssemblyTabs,
  onCreateNewAssemblyTab,
  onDuplicateAssemblyTab,
  onRevertAssemblyTab,
  onSaveAssemblyTab,
  onSaveAllAssemblyTabs,
  onPruneDefaultSlots,
  onJumpToSlotDeclaration,
  onHoverAssemblyPart,
  onSelectAssemblyPartIn3D,
  selectedPartIn3D = null,
  commonPartsBySlotType = {},
  onSetCompareAssemblyTab,
  onUpdateAssemblyTabMeta,
  onUpdateAssemblyVar,
  onResetAssemblyVars,
  onCopySlotsToTab,
  onCopyVarsToTab,
  onOpenAllConfigurations,
  onSoloPart,
  beamngCommonAccess = 'ask',
  beamngCommonCount = 0,
  usedCommonParts = [],
  beamngCommonStatus = { state: 'idle', message: '' },
  beamngCommonDeclinedNotice = false,
  onDismissCommonDeclinedNotice,
  onGrantBeamngCommonAccess,
  onDenyBeamngCommonAccess,
  onOpenSettings,
  activeConfigName = '',
  onSelectConfiguration,
  rootParts = [],
  activeRootPart,
  onSelectRootPart,
  assemblyTree,
  compositeVehicleParts = null,
  partVisibility,
  onTogglePartVisibility,
  onToggleAllVisibility,
  onSelectPartForSlot,
  onOpenPartInEditor,
  isAssembling = false,
  viewportSource = 'assembly',
  onChangeViewportSource = null,
  totalAssembledStats = { parts: 0, nodes: 0, beams: 0 }
}) {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [isAllExpanded, setIsAllExpanded] = useState(true);
  const [stickySlots, setStickySlots] = useState([]);
  const [collapseTargetSignal, setCollapseTargetSignal] = useState(null);
  const slotScrollRef = useRef(null);
  const pendingStickyCollapseRef = useRef(null);
  const [tabContextMenu, setTabContextMenu] = useState(null);
  const [slotContextMenu, setSlotContextMenu] = useState(null);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [onlyPopulated, setOnlyPopulated] = useState(false);
  const [includeCommonInDropdowns, setIncludeCommonInDropdowns] = useState(false);
  const [expandSignal, setExpandSignal] = useState(null);
  const dirtyTabCount = useMemo(() => assemblyTabs.filter((t) => t.isDirty).length, [assemblyTabs]);
  const addMenuRef = useRef(null);
  const tabsScrollRef = useRef(null);
  const activeTabRef = useRef(null);

  // Horizontal mouse wheel scroll on config tab strip
  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const handleWheel = (e) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY * 0.8;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Auto-scroll active config tab into view
  useEffect(() => {
    if (activeTabRef.current) {
      activeTabRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest'
      });
    }
  }, [activeAssemblyTab?.id]);

  const filterQuery = activeAssemblyTab?.filterQuery || '';
  const activeSubTab = activeAssemblyTab?.subTab || 'slots';

  const slotMetaMap = useMemo(() => {
    const map = new Map();
    if (!assemblyTree) return map;
    map.set('root', {
      slotName: 'root',
      description: 'Root Chassis Frame',
      chosenPart: safeFormatStr(assemblyTree.partName),
      color: assemblyTree.color || null
    });
    const walkSlots = (slots) => {
      if (!slots) return;
      for (const s of slots) {
        const key = safeFormatStr(s.slotName, 'slot');
        const desc = cleanLocalizationString(safeFormatStr(s.description, key)) || key;
        map.set(key, {
          slotName: key,
          description: desc,
          chosenPart: s.isNone ? '' : safeFormatStr(s.chosenPart, ''),
          color: s.child?.color || null
        });
        if (s.child?.slots) walkSlots(s.child.slots);
      }
    };
    walkSlots(assemblyTree.slots);
    return map;
  }, [assemblyTree]);

  const updateStickySlots = useCallback(() => {
    const scrollEl = slotScrollRef.current;
    if (activeSubTab !== 'slots' || !scrollEl || scrollEl.scrollTop <= 0) {
      setStickySlots((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const scrollRect = scrollEl.getBoundingClientRect();
    const slotEls = scrollEl.querySelectorAll('.assembly-slot-node.is-expanded');
    const next = [];
    for (const el of slotEls) {
      const depth = Number(el.getAttribute('data-depth') || 0);
      if (depth >= 4) continue;
      const rect = el.getBoundingClientRect();
      const relTop = rect.top - scrollRect.top;
      const relBottom = rect.bottom - scrollRect.top;
      if (relTop < depth * 24 && relBottom > (depth + 1) * 24) {
        const slotKey = el.getAttribute('data-slot-key');
        if (slotKey) next.push({ slotKey, depth });
      }
    }
    setStickySlots((prev) => {
      if (
        prev.length === next.length &&
        prev.every((item, i) => item.slotKey === next[i].slotKey && item.depth === next[i].depth)
      ) {
        return prev;
      }
      return next;
    });
  }, [activeSubTab]);

  useLayoutEffect(() => {
    const pending = pendingStickyCollapseRef.current;
    const scrollEl = slotScrollRef.current;
    if (pending && scrollEl) {
      pendingStickyCollapseRef.current = null;
      const slotEls = scrollEl.querySelectorAll('.assembly-slot-node');
      for (const el of slotEls) {
        if (el.getAttribute('data-slot-key') === pending.slotKey) {
          const scrollRect = scrollEl.getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          const slotTopInScroll = elRect.top - scrollRect.top + scrollEl.scrollTop;
          scrollEl.scrollTop = Math.max(0, slotTopInScroll - pending.depth * 24);
          break;
        }
      }
    }
    updateStickySlots();
  }, [
    assemblyTree,
    activeSubTab,
    filterQuery,
    onlyChanged,
    onlyPopulated,
    expandSignal,
    updateStickySlots
  ]);

  const handleStickySlotClick = (slotKey, depth) => {
    pendingStickyCollapseRef.current = { slotKey, depth };
    setCollapseTargetSignal((prev) => ({ slotName: slotKey, seq: (prev?.seq || 0) + 1 }));
  };

  const otherTabs = useMemo(
    () => assemblyTabs.filter((t) => t.id !== activeAssemblyTab?.id),
    [assemblyTabs, activeAssemblyTab?.id]
  );

  const compareTab = useMemo(
    () =>
      assemblyTabs.find((t) => t.id === compareAssemblyTabId && t.id !== activeAssemblyTab?.id) ||
      null,
    [assemblyTabs, compareAssemblyTabId, activeAssemblyTab?.id]
  );

  useEffect(() => {
    if (!showAddMenu && !tabContextMenu && !slotContextMenu) return;
    const handlePointerDown = (e) => {
      if (tabContextMenu) setTabContextMenu(null);
      if (slotContextMenu) setSlotContextMenu(null);
      if (showAddMenu && addMenuRef.current && !addMenuRef.current.contains(e.target)) {
        setShowAddMenu(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowAddMenu(false);
        setTabContextMenu(null);
        setSlotContextMenu(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showAddMenu, tabContextMenu, slotContextMenu]);

  const totalTuningVars = useMemo(() => {
    if (!compositeVehicleParts) return 0;
    const seen = new Set();
    for (const partData of Object.values(compositeVehicleParts)) {
      for (const k of Object.keys(partData?.variablesMap || {})) {
        seen.add(k);
      }
    }
    return seen.size;
  }, [compositeVehicleParts]);

  const missingExternalCount = useMemo(() => {
    let count = 0;
    function walk(node) {
      if (!node) return;
      for (const s of node.slots || []) {
        if (!s.isNone && s.chosenPart && !partsMap[s.chosenPart]) {
          count++;
        }
        if (s.child) walk(s.child);
      }
    }
    walk(assemblyTree);
    return count;
  }, [assemblyTree, partsMap]);

  const uniqueConfigurations = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const c of configurations || []) {
      const fn = c?.fileName || String(c);
      if (fn && !seen.has(fn)) {
        seen.add(fn);
        list.push(c);
      }
    }
    return list;
  }, [configurations]);

  const uniqueRootParts = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const p of rootParts || []) {
      const name = p?.partName || safeFormatStr(p);
      if (name && !seen.has(name)) {
        seen.add(name);
        list.push(p);
      }
    }
    return list;
  }, [rootParts]);

  return (
    <div className="assembly-manager">
      {/* Top Title Bar */}
      <div className="assembly-header">
        <div className="assembly-title-row">
          <span className="assembly-title">VEHICLE ASSEMBLY</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {beamngCommonAccess === 'granted' && beamngCommonCount > 0 && (
              <button
                type="button"
                className="assembly-common-pill"
                onClick={() => onUpdateAssemblyTabMeta?.({ subTab: 'info' })}
                title={`${beamngCommonCount} official BeamNG common part(s) used in this config (click to view)`}
                style={{ cursor: 'pointer' }}
              >
                +{beamngCommonCount} Common
              </button>
            )}
            <span className="assembly-badge">Multi-Config</span>
          </div>
        </div>

        {/* Permission Prompt for BeamNG.drive Common Parts (when external parts are missing) */}
        {missingExternalCount > 0 && beamngCommonAccess === 'ask' && (
          <div className="assembly-common-prompt">
            <div className="assembly-common-prompt-text">
              <strong>
                {missingExternalCount} external/common part{missingExternalCount > 1 ? 's' : ''}
              </strong>{' '}
              (like wheels or tires) aren't in this mod folder. Allow read-only access to your
              BeamNG.drive folder to load official <code>vehicles/common</code> parts?
            </div>
            <div className="assembly-common-prompt-actions">
              <button
                type="button"
                className="assembly-ctrl-btn primary"
                onClick={() => onGrantBeamngCommonAccess?.()}
              >
                Allow &amp; Locate
              </button>
              <button
                type="button"
                className="assembly-ctrl-btn"
                onClick={() => onDenyBeamngCommonAccess?.()}
              >
                No Thanks
              </button>
            </div>
          </div>
        )}

        {/* Status feedback for Common Parts loading / errors */}
        {(beamngCommonStatus?.state === 'loading' || beamngCommonStatus?.state === 'error') && (
          <div
            className={`assembly-common-notice ${beamngCommonStatus.state === 'error' ? 'error' : ''}`}
          >
            <span>{beamngCommonStatus.message}</span>
            {beamngCommonStatus.state === 'error' && onOpenSettings && (
              <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                <button type="button" className="action-pill-btn" onClick={onOpenSettings}>
                  Check Path in Settings
                </button>
              </div>
            )}
          </div>
        )}

        {/* Sweet Notice when user declines Common Parts access */}
        {beamngCommonDeclinedNotice && (
          <div className="assembly-common-notice">
            <span>
              No problem! We won't access your BeamNG game folder. You can turn Common Parts access
              on or off anytime in <strong>Settings → General</strong>.
            </span>
            <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
              {onOpenSettings && (
                <button type="button" className="action-pill-btn" onClick={onOpenSettings}>
                  Settings
                </button>
              )}
              <button
                type="button"
                className="action-pill-btn"
                onClick={() => onDismissCommonDeclinedNotice?.()}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Existing .pc Quick-Open Selector (shows all discovered configs) */}
        {uniqueConfigurations.length > 0 && (
          <div className="assembly-field">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '4px'
              }}
            >
              <label>Workspace Configurations ({uniqueConfigurations.length} .pc):</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {uniqueConfigurations.length >
                  assemblyTabs.filter((t) => t.configFileName).length && (
                  <button
                    type="button"
                    className="action-pill-btn"
                    onClick={() => onOpenAllConfigurations?.()}
                    title="Open all workspace .pc files as assembly tabs"
                  >
                    Open All
                  </button>
                )}
                {assemblyTabs.length > 1 && (
                  <button
                    type="button"
                    className="action-pill-btn"
                    onClick={() => onCloseAllAssemblyTabs?.()}
                    title="Close all open config tabs"
                  >
                    Close All
                  </button>
                )}
              </div>
            </div>
            <CustomSelect
              value={activeConfigName || ''}
              options={uniqueConfigurations.map((c) => ({
                value: c.fileName,
                label: `${c.configurationName} (${c.fileName})`,
                sublabel: c.fileName
              }))}
              onChange={(val) => onSelectConfiguration?.(val)}
              className="assembly-custom-select"
              placeholder="-- Select .pc to Open Tab --"
            />
          </div>
        )}

        {/* Multi-Config Tab Strip */}
        <div className="assembly-tabs-bar">
          <div className="assembly-tabs-scroll" ref={tabsScrollRef}>
            {assemblyTabs.map((tab) => {
              const isActive = activeAssemblyTab?.id === tab.id;
              const isCompared = compareAssemblyTabId === tab.id;
              return (
                <div
                  key={tab.id}
                  ref={isActive ? activeTabRef : null}
                  className={`assembly-config-tab ${isActive ? 'active' : ''} ${isCompared ? 'compared' : ''}`}
                  onClick={() => onSelectAssemblyTab?.(tab.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTabContextMenu({
                      x: Math.min(e.clientX, window.innerWidth - 190),
                      y: Math.min(e.clientY, window.innerHeight - 220),
                      tab
                    });
                  }}
                  title={tab.configFileName ? `${tab.title} (${tab.configFileName})` : tab.title}
                >
                  <span className="assembly-tab-label">{tab.title}</span>
                  {tab.isDirty && (
                    <span className="assembly-tab-dirty" title="Unsaved changes">
                      ●
                    </span>
                  )}
                  {isCompared && (
                    <span className="assembly-tab-cmp-badge" title="Comparison reference">
                      CMP
                    </span>
                  )}
                  <button
                    type="button"
                    className="assembly-tab-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseAssemblyTab?.(tab.id);
                    }}
                    title="Close config tab"
                  >
                    <CloseIcon size={10} />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Add / Open .pc Config Dropdown */}
          <div className="assembly-tab-add-wrap" ref={addMenuRef}>
            <button
              type="button"
              className="assembly-tab-add-btn"
              onClick={() => setShowAddMenu((prev) => !prev)}
              title="Open .pc configuration or create new config tab"
            >
              +
            </button>
            {showAddMenu && (
              <div className="assembly-add-dropdown">
                <button
                  type="button"
                  className="assembly-add-item new-item"
                  onClick={() => {
                    setShowAddMenu(false);
                    onCreateNewAssemblyTab?.();
                  }}
                >
                  + New Blank Config
                </button>
                {uniqueConfigurations.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="assembly-add-item"
                      onClick={() => {
                        setShowAddMenu(false);
                        onOpenAllConfigurations?.();
                      }}
                    >
                      Open All .pc Configs ({uniqueConfigurations.length})
                    </button>
                    <div className="assembly-add-divider" />
                    <div className="assembly-add-section-label">Workspace .pc Files</div>
                    {uniqueConfigurations.map((cfg) => {
                      const isOpen = assemblyTabs.some((t) => t.configFileName === cfg.fileName);
                      return (
                        <button
                          key={cfg.fileName}
                          type="button"
                          className={`assembly-add-item ${isOpen ? 'already-open' : ''}`}
                          onClick={() => {
                            setShowAddMenu(false);
                            onSelectConfiguration?.(cfg.fileName);
                          }}
                          title={cfg.fileName}
                        >
                          <span className="add-item-name">{cfg.configurationName}</span>
                          <span className="add-item-file">{cfg.fileName}</span>
                          {isOpen && <CheckIcon size={11} />}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Per-Tab Action & Metadata Bar */}
        {activeAssemblyTab && (
          <div className="assembly-tab-controls">
            <div className="assembly-tab-name-row">
              <input
                type="text"
                className="assembly-tab-name-input"
                value={activeAssemblyTab.title}
                onChange={(e) => onUpdateAssemblyTabMeta?.({ title: e.target.value })}
                placeholder="Configuration Name"
                title="Configuration display name (stored in .pc Configuration)"
              />
              <span
                className="assembly-pc-file-pill"
                title={activeAssemblyTab.filePath || 'Not saved to .pc yet'}
              >
                {activeAssemblyTab.configFileName || 'Unsaved .pc'}
              </span>
            </div>

            <div className="assembly-tab-actions-row">
              <button
                type="button"
                className={`assembly-ctrl-btn ${activeAssemblyTab.isDirty ? 'primary' : ''}`}
                onClick={() => onSaveAssemblyTab?.(activeAssemblyTab.id, false)}
                title="Save .pc configuration"
              >
                <SaveIcon size={11} /> Save
              </button>
              <button
                type="button"
                className="assembly-ctrl-btn"
                onClick={() => onSaveAssemblyTab?.(activeAssemblyTab.id, true)}
                title="Save As new .pc file"
              >
                Save As
              </button>
              {dirtyTabCount >= 2 && onSaveAllAssemblyTabs && (
                <button
                  type="button"
                  className="assembly-ctrl-btn primary"
                  onClick={() => onSaveAllAssemblyTabs()}
                  title={`Save all ${dirtyTabCount} modified .pc configurations`}
                >
                  Save All ({dirtyTabCount})
                </button>
              )}
              <button
                type="button"
                className="assembly-ctrl-btn"
                onClick={() => onDuplicateAssemblyTab?.(activeAssemblyTab.id)}
                title="Clone this configuration into a new tab"
              >
                Clone
              </button>
              {onPruneDefaultSlots && (
                <button
                  type="button"
                  className="assembly-ctrl-btn"
                  onClick={() => onPruneDefaultSlots()}
                  title="Remove slot entries that match their default part for a cleaner .pc"
                >
                  Prune
                </button>
              )}
              {activeAssemblyTab.isDirty && activeAssemblyTab.configFileName && (
                <button
                  type="button"
                  className="assembly-ctrl-btn warn"
                  onClick={() => onRevertAssemblyTab?.(activeAssemblyTab.id)}
                  title="Discard unsaved edits and revert to .pc on disk"
                >
                  <ReloadIcon size={10} /> Revert
                </button>
              )}
              {activeAssemblyTab.filePath && (
                <button
                  type="button"
                  className="assembly-ctrl-btn"
                  onClick={() => onOpenPartInEditor?.(activeAssemblyTab.filePath)}
                  title="Open raw .pc file in Code Editor"
                >
                  <CodeIcon size={11} /> Raw
                </button>
              )}
            </div>

            {/* Per-Tab Sub-Views: Slots | Tuning | Info */}
            <div className="assembly-subtabs">
              <button
                type="button"
                className={`assembly-subtab-btn ${activeSubTab === 'slots' ? 'active' : ''}`}
                onClick={() => onUpdateAssemblyTabMeta?.({ subTab: 'slots' })}
              >
                Slots
              </button>
              <button
                type="button"
                className={`assembly-subtab-btn ${activeSubTab === 'tuning' ? 'active' : ''}`}
                onClick={() => onUpdateAssemblyTabMeta?.({ subTab: 'tuning' })}
              >
                <SlidersIcon size={11} /> Tuning {totalTuningVars > 0 ? `(${totalTuningVars})` : ''}
              </button>
              <button
                type="button"
                className={`assembly-subtab-btn ${activeSubTab === 'info' ? 'active' : ''}`}
                onClick={() => onUpdateAssemblyTabMeta?.({ subTab: 'info' })}
              >
                <InfoIcon size={11} /> Info
              </button>
            </div>
          </div>
        )}

        {/* Slots-specific Header Controls */}
        {activeAssemblyTab && activeSubTab === 'slots' && (
          <>
            {uniqueRootParts.length > 0 && (
              <div className="assembly-field">
                <label>Root Chassis Model:</label>
                <CustomSelect
                  value={activeRootPart || ''}
                  options={uniqueRootParts.map((p) => {
                    const cleanName = cleanLocalizationString(p.information?.name);
                    const displaySuffix =
                      cleanName && cleanName !== p.partName ? ` (${cleanName})` : '';
                    return {
                      value: p.partName,
                      label: `${p.partName}${displaySuffix}`,
                      sublabel: cleanName !== p.partName ? cleanName : ''
                    };
                  })}
                  onChange={(val) => onSelectRootPart(val)}
                  className="assembly-custom-select"
                  placeholder="-- Select Root Chassis --"
                />
              </div>
            )}

            <div className="assembly-stats-bar">
              <div className="stats-text">
                <span>
                  <strong>
                    {Number.isFinite(totalAssembledStats?.parts) ? totalAssembledStats.parts : 0}
                  </strong>{' '}
                  Parts
                </span>{' '}
                •{' '}
                <span>
                  <strong>
                    {Number.isFinite(totalAssembledStats?.nodes) ? totalAssembledStats.nodes : 0}
                  </strong>{' '}
                  Nodes
                </span>{' '}
                •{' '}
                <span>
                  <strong>
                    {Number.isFinite(totalAssembledStats?.beams) ? totalAssembledStats.beams : 0}
                  </strong>{' '}
                  Beams
                </span>
              </div>
              <div className="stats-actions">
                {beamngCommonAccess === 'granted' &&
                  Object.keys(commonPartsBySlotType || {}).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIncludeCommonInDropdowns((prev) => !prev)}
                      className={`action-pill-btn ${includeCommonInDropdowns ? 'active' : ''}`}
                      title="Include official BeamNG common parts in slot dropdowns"
                    >
                      Common+
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setOnlyPopulated((prev) => !prev)}
                  className={`action-pill-btn ${onlyPopulated ? 'active' : ''}`}
                  title="Hide empty optional slots"
                >
                  Filled
                </button>
                {(() => {
                  const partKeys = Object.keys(compositeVehicleParts || {}).filter(
                    (k) => k !== '__meta'
                  );
                  const anyVisible = partKeys.some((k) => partVisibility?.[k] !== false);
                  return (
                    <button
                      type="button"
                      onClick={() => onToggleAllVisibility(!anyVisible)}
                      className={`action-pill-btn ${!anyVisible ? 'active' : ''}`}
                      title={anyVisible ? 'Hide all parts in 3D' : 'Show all parts in 3D'}
                    >
                      {anyVisible ? 'Hide All' : 'Show All'}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    const next = !isAllExpanded;
                    setIsAllExpanded(next);
                    setExpandSignal((prev) => ({
                      mode: next ? 'expand' : 'collapse',
                      seq: (prev?.seq || 0) + 1
                    }));
                  }}
                  className="action-pill-btn"
                  title={isAllExpanded ? 'Collapse all slot branches' : 'Expand all slot branches'}
                >
                  {isAllExpanded ? 'Collapse' : 'Expand'}
                </button>
              </div>
            </div>

            {compareTab && (
              <div className="assembly-compare-banner">
                <span>
                  Comparing vs <strong>{compareTab.title}</strong>
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className={`action-pill-btn ${onlyChanged ? 'active' : ''}`}
                    onClick={() => setOnlyChanged((prev) => !prev)}
                  >
                    {onlyChanged ? 'All Slots' : 'Only Diffs'}
                  </button>
                  <button
                    type="button"
                    className="action-pill-btn"
                    onClick={() => {
                      setOnlyChanged(false);
                      onSetCompareAssemblyTab?.(null);
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            <input
              type="text"
              placeholder="Filter slots or parts..."
              value={filterQuery}
              onChange={(e) => onUpdateAssemblyTabMeta?.({ filterQuery: e.target.value })}
              className="assembly-search-input"
            />
          </>
        )}
      </div>

      {/* Main Scrollable Body */}
      <div className="assembly-scroll-shell">
        {activeAssemblyTab && activeSubTab === 'slots' && stickySlots.length > 0 && (
          <div className="assembly-sticky-stack">
            {stickySlots.map(({ slotKey, depth }) => {
              const meta = slotMetaMap.get(slotKey);
              if (!meta) return null;
              return (
                <div
                  key={`sticky-slot-${slotKey}`}
                  className="assembly-sticky-row"
                  style={{ paddingLeft: `${6 + Math.min(depth * 10, 50)}px` }}
                  onClick={() => handleStickySlotClick(slotKey, depth)}
                  title={`${meta.description} [${meta.slotName}] — Click to collapse`}
                >
                  <span className="slot-expand-arrow">
                    <ChevronDownIcon size={12} />
                  </span>
                  {meta.color && (
                    <span
                      className="part-color-badge"
                      style={{ backgroundColor: meta.color, marginTop: 0 }}
                    />
                  )}
                  <span className="assembly-sticky-name">{meta.description}</span>
                  {meta.chosenPart && (
                    <span className="assembly-sticky-part-pill">{meta.chosenPart}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="assembly-tree-scroll" ref={slotScrollRef} onScroll={updateStickySlots}>
          {!activeAssemblyTab ? (
            <div className="assembly-empty">
              <p>No configuration tabs open.</p>
              <p className="subtext">
                Click <strong>+</strong> above to open a .pc file or create a new configuration.
              </p>
            </div>
          ) : activeSubTab === 'tuning' ? (
            <AssemblyTuningPanel
              compositeVehicleParts={compositeVehicleParts}
              configVars={activeAssemblyTab.configVars}
              otherTabs={otherTabs}
              onUpdateVar={onUpdateAssemblyVar}
              onResetVars={onResetAssemblyVars}
              onCopyVarsToTab={onCopyVarsToTab}
            />
          ) : activeSubTab === 'info' ? (
            <AssemblyInfoPanel
              activeAssemblyTab={activeAssemblyTab}
              assemblyTree={assemblyTree}
              compositeVehicleParts={compositeVehicleParts}
              partsMap={partsMap}
              usedCommonParts={usedCommonParts}
              onUpdateMeta={onUpdateAssemblyTabMeta}
            />
          ) : (
            <AssemblyErrorBoundary>
              {isAssembling ? (
                <div className="assembly-loading">
                  <span>Resolving vehicle slot hierarchy...</span>
                </div>
              ) : assemblyTree ? (
                <SlotTreeNode
                  slotItem={{
                    slotName: 'root',
                    description: 'Root Chassis Frame',
                    chosenPart: safeFormatStr(assemblyTree.partName),
                    availableParts: uniqueRootParts.map((p) => safeFormatStr(p.partName || p)),
                    child: assemblyTree
                  }}
                  depth={0}
                  parentFilePath={assemblyTree.filePath || null}
                  partVisibility={partVisibility}
                  partsMap={partsMap}
                  onToggleVisibility={onTogglePartVisibility}
                  onSelectPartForSlot={(slotName, val) => {
                    if (slotName === 'root' && onSelectRootPart) {
                      onSelectRootPart(val);
                    } else if (onSelectPartForSlot) {
                      onSelectPartForSlot(slotName, val);
                    }
                  }}
                  onOpenPartInEditor={onOpenPartInEditor}
                  onJumpToSlotDeclaration={onJumpToSlotDeclaration}
                  onHoverAssemblyPart={onHoverAssemblyPart}
                  onSelectAssemblyPartIn3D={onSelectAssemblyPartIn3D}
                  selectedPartIn3D={selectedPartIn3D}
                  includeCommonInDropdowns={includeCommonInDropdowns}
                  commonPartsBySlotType={commonPartsBySlotType}
                  onSlotContextMenu={(e, slotItem) => {
                    setSlotContextMenu({
                      x: Math.min(e.clientX, window.innerWidth - 220),
                      y: Math.min(e.clientY, window.innerHeight - 240),
                      slotItem
                    });
                  }}
                  searchFilter={filterQuery}
                  onlyChanged={onlyChanged}
                  onlyPopulated={onlyPopulated}
                  compareSelections={compareTab?.slotSelections || null}
                  expandSignal={expandSignal}
                  collapseTargetSignal={collapseTargetSignal}
                />
              ) : (
                <div className="assembly-empty">
                  <p>No active vehicle root chassis found.</p>
                  <p className="subtext">
                    Select a root chassis or load a vehicle configuration to explore slots.
                  </p>
                </div>
              )}
            </AssemblyErrorBoundary>
          )}
        </div>
      </div>

      {/* Tab Right-Click Context Menu */}
      {tabContextMenu && (
        <div
          className="assembly-tab-context-menu"
          style={{ left: tabContextMenu.x, top: tabContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              onDuplicateAssemblyTab?.(tabContextMenu.tab.id);
              setTabContextMenu(null);
            }}
          >
            Duplicate Config
          </button>
          {tabContextMenu.tab.id !== activeAssemblyTab?.id && (
            <button
              type="button"
              onClick={() => {
                onSetCompareAssemblyTab?.(
                  compareAssemblyTabId === tabContextMenu.tab.id ? null : tabContextMenu.tab.id
                );
                setTabContextMenu(null);
              }}
            >
              {compareAssemblyTabId === tabContextMenu.tab.id
                ? 'Stop Comparing'
                : 'Compare with Active'}
            </button>
          )}
          {tabContextMenu.tab.filePath && (
            <button
              type="button"
              onClick={() => {
                onOpenPartInEditor?.(tabContextMenu.tab.filePath);
                setTabContextMenu(null);
              }}
            >
              Open Raw .pc in Code
            </button>
          )}
          {tabContextMenu.tab.isDirty && tabContextMenu.tab.configFileName && (
            <button
              type="button"
              onClick={() => {
                onRevertAssemblyTab?.(tabContextMenu.tab.id);
                setTabContextMenu(null);
              }}
            >
              Revert to Disk
            </button>
          )}
          <div className="assembly-add-divider" />
          <button
            type="button"
            onClick={() => {
              onCloseAssemblyTab?.(tabContextMenu.tab.id);
              setTabContextMenu(null);
            }}
          >
            Close Tab
          </button>
          {assemblyTabs.length > 1 && (
            <button
              type="button"
              onClick={() => {
                onCloseOtherAssemblyTabs?.(tabContextMenu.tab.id);
                setTabContextMenu(null);
              }}
            >
              Close Other Tabs
            </button>
          )}
          {assemblyTabs.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onCloseAllAssemblyTabs?.();
                setTabContextMenu(null);
              }}
            >
              Close All Tabs
            </button>
          )}
        </div>
      )}

      {/* Slot Right-Click Context Menu (Cross-Tab Copy) */}
      {slotContextMenu && (
        <div
          className="assembly-tab-context-menu"
          style={{ left: slotContextMenu.x, top: slotContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="assembly-add-section-label">[{slotContextMenu.slotItem.slotName}]</div>
          {slotContextMenu.slotItem.child?.filePath && (
            <button
              type="button"
              onClick={() => {
                onOpenPartInEditor?.(
                  slotContextMenu.slotItem.child.filePath,
                  slotContextMenu.slotItem.child.partName
                );
                setSlotContextMenu(null);
              }}
            >
              Open Part in Code Editor
            </button>
          )}
          {slotContextMenu.slotItem.child?.partName && (
            <button
              type="button"
              onClick={() => {
                onSoloPart?.(slotContextMenu.slotItem.child.partName);
                setSlotContextMenu(null);
              }}
            >
              Solo Part in 3D
            </button>
          )}
          {otherTabs.length > 0 ? (
            <>
              <div className="assembly-add-divider" />
              <div className="assembly-add-section-label">Copy Slot to Tab</div>
              {otherTabs.map((t) => (
                <button
                  key={`single-${t.id}`}
                  type="button"
                  onClick={() => {
                    const sName = slotContextMenu.slotItem.slotName;
                    const val = slotContextMenu.slotItem.isNone
                      ? ''
                      : safeFormatStr(slotContextMenu.slotItem.chosenPart, '');
                    onCopySlotsToTab?.(t.id, { [sName]: val });
                    setSlotContextMenu(null);
                  }}
                >
                  → {t.title}
                </button>
              ))}
              {slotContextMenu.slotItem.child?.slots?.length > 0 && (
                <>
                  <div className="assembly-add-divider" />
                  <div className="assembly-add-section-label">Copy Slot + Sub-Slots to Tab</div>
                  {otherTabs.map((t) => (
                    <button
                      key={`branch-${t.id}`}
                      type="button"
                      onClick={() => {
                        const patch = collectSlotSubtreeSelections(slotContextMenu.slotItem);
                        onCopySlotsToTab?.(t.id, patch);
                        setSlotContextMenu(null);
                      }}
                    >
                      ⇒ {t.title}
                    </button>
                  ))}
                </>
              )}
            </>
          ) : (
            <div className="assembly-add-section-label" style={{ opacity: 0.6 }}>
              Open another config tab to copy slots
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default AssemblyManager;
