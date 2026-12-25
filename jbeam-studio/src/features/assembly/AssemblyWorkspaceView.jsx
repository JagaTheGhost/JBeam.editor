/**
 * JBeam Studio - Dedicated Assembly Workspace (Garage / Vehicle Configurator)
 *
 * Moves vehicle configuration out of the narrow left sidebar into a dedicated
 * Assembly Workspace:
 *   - Top bar: .pc Config Tabs (matching JBeam EditorTabs) + Config Actions
 *   - Left Pane: Wide Slot Tree & Part Browser with Sticky Ancestor Breadcrumbs
 *   - Center Stage: Persistent kept-alive 3D Viewport (defaulting to Shaded Showcase)
 *   - Right Pane: Configurator Studio (Tuning $vars | Paints & Info | Side-by-Side .pc Compare)
 */

import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import CustomSelect from '../../components/CustomSelect.jsx';
import { UnifiedWorkspaceHeader } from '../../components/UnifiedWorkspaceHeader.jsx';
import { Input, EmptyState, Spinner } from '../../components/ui/index.js';
import './assemblyOverrides.css';
import {
  SaveIcon,
  CodeIcon,
  SlidersIcon,
  ReloadIcon,
  InfoIcon,
  CloseIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  CubeIcon,
  LayersIcon
} from '../../components/Icons.jsx';
import { safeFormatStr, cleanLocalizationString } from './assemblyTreeUtils.js';
import { AssemblyErrorBoundary } from './components/AssemblyErrorBoundary.jsx';
import { SlotTreeNode } from './components/SlotTreeNode.jsx';
import { AssemblyTuningPanel } from './components/AssemblyTuningPanel.jsx';
import { AssemblyInfoPanel } from './components/AssemblyInfoPanel.jsx';
import { computeConfigDiff } from '../workspaces/workspaceRegistry.js';
import { buildCompiledVehicleComposite } from '../../domain/compiler/compileVehicleComposite.js';
import { resolveAssemblyTree, getActiveAssembledParts } from './assemblyResolver.js';
import { calculateMassProperties } from '../viewport/cogCalculator.js';
import {
  resolveMechanicalEngineBundle,
  computeEngineCurves,
  peakOfCurve,
  HP,
  kW
} from '../powertrain/powertrainCurves.js';

function summarizeAssemblyVehiclePerf(compositeParts) {
  if (!compositeParts || Object.keys(compositeParts).length === 0) return null;
  const bundle = resolveMechanicalEngineBundle(compositeParts);
  const curves = computeEngineCurves(bundle.eng, bundle.turbo, bundle.sc, bundle.n2o);
  const [peakTq, peakTqRpm] = curves ? peakOfCurve(curves.final) : [0, 0];
  const [peakHp, peakHpRpm] = curves
    ? peakOfCurve(curves.final, (tq, rpm) => HP(kW(tq, rpm)))
    : [0, 0];
  const [peakBoost] = curves?.boostPSI ? peakOfCurve(curves.boostPSI) : [0];

  const mergedNodes = {};
  let finalDrive = null;
  for (const [partName, partData] of Object.entries(compositeParts)) {
    if (partName === '__meta' || !partData || typeof partData !== 'object') continue;
    for (const [secKey, secVal] of Object.entries(partData)) {
      if (
        secKey.startsWith('differential') &&
        secVal &&
        typeof secVal === 'object' &&
        Number.isFinite(Number(secVal.gearRatio))
      ) {
        finalDrive = Number(secVal.gearRatio);
      }
    }
    if (partData.nodes) {
      for (const [nid, nodeObj] of Object.entries(partData.nodes)) {
        if (nid !== '__meta') mergedNodes[`${partName}::${nid}`] = nodeObj;
      }
    }
  }
  const mass = calculateMassProperties(mergedNodes);
  const massKg = Math.round(mass.totalMassKg || 0);
  const hpPerTon = massKg > 0 && peakHp > 0 ? Math.round((peakHp / (massKg / 1000)) * 10) / 10 : 0;

  return {
    hasEngine: !bundle.isFallback,
    peakHp: Math.round(peakHp),
    peakHpRpm,
    peakTq: Math.round(peakTq),
    peakTqRpm,
    peakBoost: Math.round(peakBoost * 10) / 10,
    massKg,
    frontPct: Math.round(mass.frontWeightPercent || 50),
    rearPct: Math.round(mass.rearWeightPercent || 50),
    hpPerTon,
    finalDrive
  };
}

export function AssemblyWorkspaceHeader({
  configurations = [],
  assemblyTabs = [],
  activeAssemblyTab = null,
  onSelectAssemblyTab,
  onCloseAssemblyTab,
  onCreateNewAssemblyTab,
  onDuplicateAssemblyTab,
  onRevertAssemblyTab,
  onSaveAssemblyTab,
  onSaveAllAssemblyTabs,
  onPruneDefaultSlots,
  onSelectConfiguration,
  onOpenAllConfigurations,
  onOpenPartInEditor,
  onSwitchToJBeamWorkspace = null
}) {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const addMenuRef = useRef(null);
  const dirtyTabCount = useMemo(() => assemblyTabs.filter((t) => t.isDirty).length, [assemblyTabs]);

  useEffect(() => {
    if (!showAddMenu) return;
    const close = (e) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target)) {
        setShowAddMenu(false);
      }
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [showAddMenu]);

  return (
    <UnifiedWorkspaceHeader
      className="assembly-ws-subbar"
      tabListAriaLabel="Open Configurations"
      tabsContent={
        <>
          {assemblyTabs.map((tab) => {
            const isActive = activeAssemblyTab && tab.id === activeAssemblyTab.id;
            const label = tab.configFileName || tab.title || 'config.pc';
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                className={`tab-item assembly-pc-tab ${isActive ? 'active' : ''}`}
                onClick={() => onSelectAssemblyTab?.(tab.id)}
                title={tab.configFileName || tab.title}
              >
                <span className="tab-icon-wrapper tab-type-icon">
                  <LayersIcon size={13} />
                </span>
                <span className="tab-title">{label}</span>
                {tab.isDirty && <span className="tab-dirty-dot" title="Unsaved changes" />}
                {assemblyTabs.length > 1 && (
                  <button
                    type="button"
                    className="tab-close-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseAssemblyTab?.(tab.id);
                    }}
                    title="Close config tab"
                    aria-label={`Close ${label}`}
                  >
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </>
      }
      afterTabsContent={
        /* Add / Open Config Dropdown (rendered outside .tab-bar overflow:hidden so menu never clips) */
        <div className="assembly-ws-add-wrapper" ref={addMenuRef}>
          <button
            type="button"
            className={`header-pill-btn assembly-open-pc-btn ${showAddMenu ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowAddMenu((prev) => !prev);
            }}
            title="Open .pc configuration or create new blank config"
          >
            + Open .pc
          </button>
          {showAddMenu && (
            <div className="assembly-add-dropdown assembly-ws-open-dropdown">
              <button
                type="button"
                className="assembly-add-item"
                onClick={() => {
                  onCreateNewAssemblyTab?.();
                  setShowAddMenu(false);
                }}
              >
                <span className="add-item-name">+ New Blank Configuration</span>
              </button>
              {configurations.length > 0 && onOpenAllConfigurations && (
                <button
                  type="button"
                  className="assembly-add-item"
                  onClick={() => {
                    onOpenAllConfigurations();
                    setShowAddMenu(false);
                  }}
                >
                  <span className="add-item-name">
                    Open All {configurations.length} Workspace .pc Files
                  </span>
                </button>
              )}
              {configurations.length > 0 && <div className="assembly-add-divider" />}
              <div className="assembly-ws-dropdown-list">
                {configurations.map((cfg) => {
                  const fileName = cfg.fileName || cfg;
                  const alreadyOpen = assemblyTabs.some((t) => t.configFileName === fileName);
                  return (
                    <button
                      key={fileName}
                      type="button"
                      className="assembly-add-item"
                      onClick={() => {
                        onSelectConfiguration?.(fileName);
                        setShowAddMenu(false);
                      }}
                    >
                      <span className="add-item-name">
                        {alreadyOpen ? '✓ ' : ''}
                        {fileName}
                      </span>
                      <span className="add-item-meta">{cfg.configType || '.pc'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      }
      rightControls={null}
    />
  );
}

export function AssemblySlotsPane({
  partsMap = {},
  activeAssemblyTab = null,
  compareAssemblyTab = null,
  rootParts = [],
  activeRootPart = '',
  onSelectRootPart,
  assemblyTree = null,
  compositeVehicleParts = null,
  partVisibility = {},
  onTogglePartVisibility,
  onToggleAllVisibility,
  onSelectPartForSlot,
  onOpenPartInEditor,
  onSwitchToJBeamWorkspace,
  onJumpToSlotDeclaration,
  onHoverAssemblyPart,
  onSelectAssemblyPartIn3D,
  selectedPartIn3D = null,
  commonPartsBySlotType = {},
  beamngCommonAccess = 'ask',
  includeCommonInDropdowns = false,
  beamngCommonCount = 0,
  beamngCommonStatus = { state: 'idle', message: '' },
  beamngCommonDeclinedNotice = false,
  onDismissCommonDeclinedNotice,
  onGrantBeamngCommonAccess,
  onDenyBeamngCommonAccess,
  onOpenSettings,
  onUpdateAssemblyTabMeta,
  isAssembling = false,
  rawPcText = '',
  onSaveAssemblyTab = null,
  onDuplicateAssemblyTab = null,
  onPruneDefaultSlots = null,
  onRevertAssemblyTab = null,
  onCollapseSidebar = null
}) {
  const [leftSection, setLeftSection] = useState('slots'); // 'slots' | 'raw'
  const [copiedPc, setCopiedPc] = useState(false);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [onlyPopulated, setOnlyPopulated] = useState(false);
  const [isAllExpanded, setIsAllExpanded] = useState(true);
  const [expandSignal, setExpandSignal] = useState(null);
  const [stickySlots, setStickySlots] = useState([]);
  const [collapseTargetSignal, setCollapseTargetSignal] = useState(null);
  const slotScrollRef = useRef(null);
  const pendingStickyCollapseRef = useRef(null);

  const uniqueRootParts = useMemo(() => {
    const seen = new Set();
    return (rootParts || []).filter((p) => {
      if (!p?.partName || seen.has(p.partName)) return false;
      seen.add(p.partName);
      return true;
    });
  }, [rootParts]);

  const filterQuery = activeAssemblyTab?.filterQuery || '';
  const partKeys = Object.keys(compositeVehicleParts || {}).filter((k) => k !== '__meta');
  const anyVisible = partKeys.some((k) => partVisibility?.[k] !== false);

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
    if (!scrollEl || scrollEl.scrollTop <= 0) {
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
  }, []);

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
  }, [assemblyTree, filterQuery, onlyChanged, onlyPopulated, expandSignal, updateStickySlots]);

  const handleStickySlotClick = (slotKey, depth) => {
    pendingStickyCollapseRef.current = { slotKey, depth };
    setCollapseTargetSignal((prev) => ({ slotName: slotKey, seq: (prev?.seq || 0) + 1 }));
  };

  return (
    <div className="assembly-ws-left-pane">
      {/* Left Panel Section Switcher: Slot Tree | Raw .pc */}
      <div className="assembly-ws-studio-tabs" role="tablist" aria-label="Assembly Left Views">
        <button
          type="button"
          role="tab"
          aria-selected={leftSection === 'slots'}
          className={`assembly-ws-studio-tab ${leftSection === 'slots' ? 'active' : ''}`}
          onClick={() => setLeftSection('slots')}
        >
          <CubeIcon size={12} />
          <span>Slot Tree</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftSection === 'raw'}
          className={`assembly-ws-studio-tab ${leftSection === 'raw' ? 'active' : ''}`}
          onClick={() => setLeftSection('raw')}
        >
          <CodeIcon size={12} />
          <span>Raw .pc</span>
        </button>
        {onCollapseSidebar && (
          <button
            type="button"
            onClick={onCollapseSidebar}
            className="sidebar-toggle-close-btn"
            style={{ marginLeft: 'auto' }}
            title="Collapse Slot Tree Sidebar"
            aria-label="Collapse Slot Tree Sidebar"
          >
            <ChevronLeftIcon size={15} />
          </button>
        )}
      </div>

      {leftSection === 'raw' ? (
        <div className="assembly-raw-pc-pane assembly-raw-pc-container">
          {!activeAssemblyTab ? (
            <EmptyState title="No active configuration selected" />
          ) : (
            <>
              <div className="assembly-raw-pc-toolbar">
                <div className="assembly-raw-pc-meta">
                  <span className="assembly-raw-pc-filename">
                    {activeAssemblyTab.configFileName ||
                      `${activeAssemblyTab.title || 'config'}.pc`}
                  </span>
                  <span className="assembly-raw-pc-lines-badge">
                    {(rawPcText || '{}').split('\n').length} lines
                  </span>
                </div>
                <button
                  type="button"
                  className={`action-pill-btn ${copiedPc ? 'active' : ''}`}
                  onClick={() => {
                    if (navigator?.clipboard?.writeText) {
                      navigator.clipboard.writeText(rawPcText || '{}');
                      setCopiedPc(true);
                      setTimeout(() => setCopiedPc(false), 1600);
                    }
                  }}
                >
                  {copiedPc ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              <div className="assembly-raw-pc-code" role="region" aria-label="Raw .pc JSON">
                {(rawPcText || '{}').split('\n').map((line, idx) => {
                  const kvMatch = line.match(/^(\s*)("[^"]+")(\s*:\s*)(.*)$/);
                  let rendered = line;
                  if (kvMatch) {
                    const [, indent, key, colon, rest] = kvMatch;
                    const trimmed = rest.replace(/,\s*$/, '');
                    const comma = rest.endsWith(',') ? ',' : '';
                    let valCls = 'pc-tok-punct';
                    if (trimmed.startsWith('"')) valCls = 'pc-tok-str';
                    else if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) valCls = 'pc-tok-num';
                    else if (/^(true|false|null)$/.test(trimmed)) valCls = 'pc-tok-kw';
                    rendered = (
                      <>
                        {indent}
                        <span className="pc-tok-key">{key}</span>
                        <span className="pc-tok-punct">{colon}</span>
                        <span className={valCls}>{trimmed}</span>
                        {comma && <span className="pc-tok-punct">{comma}</span>}
                      </>
                    );
                  } else if (/^\s*[{}[\],]+\s*$/.test(line)) {
                    rendered = <span className="pc-tok-punct">{line}</span>;
                  }
                  return (
                    <div key={idx} className="assembly-raw-pc-line">
                      <span className="assembly-raw-pc-ln">{idx + 1}</span>
                      <span className="assembly-raw-pc-text">{rendered}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {/* BeamNG Common Access Banner if unresolved */}
          {beamngCommonAccess === 'ask' && (
            <div className="assembly-common-prompt">
              <div className="common-prompt-text">
                Link BeamNG <strong>vehicles/common</strong> for universal wheels, engines & seats?
              </div>
              <div className="common-prompt-actions">
                <button
                  type="button"
                  className="assembly-ctrl-btn primary"
                  onClick={onGrantBeamngCommonAccess}
                >
                  Enable Common
                </button>
                <button
                  type="button"
                  className="assembly-ctrl-btn"
                  onClick={onDenyBeamngCommonAccess}
                >
                  Skip
                </button>
              </div>
            </div>
          )}

          {beamngCommonDeclinedNotice && (
            <div className="assembly-common-prompt">
              <div className="common-prompt-text">
                {beamngCommonStatus?.message || 'BeamNG common library not linked.'}
              </div>
              <div className="common-prompt-actions">
                {onOpenSettings && (
                  <button type="button" className="assembly-ctrl-btn" onClick={onOpenSettings}>
                    Settings
                  </button>
                )}
                <button
                  type="button"
                  className="assembly-ctrl-btn"
                  onClick={onDismissCommonDeclinedNotice}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <div className="assembly-ws-controls">
            {uniqueRootParts.length > 0 && (
              <div className="assembly-field assembly-chassis-select-wrap">
                <label>Root Chassis:</label>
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
                  onChange={(val) => onSelectRootPart?.(val)}
                  className="assembly-custom-select"
                  placeholder="-- Select Root Chassis --"
                />
              </div>
            )}

            <div className="assembly-ws-search-row">
              <Input
                type="search"
                size="sm"
                placeholder="Search slots, slotTypes or part names..."
                value={filterQuery}
                onChange={(e) => onUpdateAssemblyTabMeta?.({ filterQuery: e.target.value })}
                onClear={() => onUpdateAssemblyTabMeta?.({ filterQuery: '' })}
                aria-label="Search slots or parts"
                wrapperClassName="assembly-ws-search-wrap"
                style={{ flex: 1, minWidth: 0 }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => setOnlyPopulated((prev) => !prev)}
                  className={`action-pill-btn ${onlyPopulated ? 'active' : ''}`}
                  title={
                    onlyPopulated
                      ? 'Showing filled slots only (click to show all)'
                      : 'Filter to filled slots only'
                  }
                  style={{
                    padding: '4px 6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleAllVisibility?.(!anyVisible)}
                  className={`action-pill-btn ${!anyVisible ? 'active' : ''}`}
                  title={anyVisible ? 'Hide all parts in 3D' : 'Show all parts in 3D'}
                  style={{
                    padding: '4px 6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {anyVisible ? (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  ) : (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  )}
                </button>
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
                  style={{
                    padding: '4px 6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {isAllExpanded ? (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="4 14 10 14 10 20" />
                      <polyline points="20 10 14 10 14 4" />
                      <line x1="14" y1="10" x2="21" y2="3" />
                      <line x1="3" y1="21" x2="10" y2="14" />
                    </svg>
                  ) : (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="15 3 21 3 21 9" />
                      <polyline points="9 21 3 21 3 15" />
                      <line x1="21" y1="3" x2="14" y2="10" />
                      <line x1="3" y1="21" x2="10" y2="14" />
                    </svg>
                  )}
                </button>
                {compareAssemblyTab && (
                  <button
                    type="button"
                    className={`action-pill-btn ${onlyChanged ? 'active' : ''}`}
                    onClick={() => setOnlyChanged((prev) => !prev)}
                    title={`Filter tree to differences against ${compareAssemblyTab.title}`}
                  >
                    Diffs
                  </button>
                )}
              </div>
            </div>

            {activeAssemblyTab && (onDuplicateAssemblyTab || onPruneDefaultSlots) && (
              <div className="assembly-ws-left-actions">
                {onDuplicateAssemblyTab && (
                  <button
                    type="button"
                    className="action-pill-btn"
                    onClick={() => onDuplicateAssemblyTab(activeAssemblyTab.id)}
                    title="Clone into a new config tab"
                  >
                    Clone
                  </button>
                )}
                {onPruneDefaultSlots && (
                  <button
                    type="button"
                    className="action-pill-btn"
                    onClick={() => onPruneDefaultSlots()}
                    title="Remove slot entries matching part defaults"
                  >
                    Prune
                  </button>
                )}
                {activeAssemblyTab.isDirty &&
                  activeAssemblyTab.configFileName &&
                  onRevertAssemblyTab && (
                    <button
                      type="button"
                      className="action-pill-btn"
                      onClick={() => onRevertAssemblyTab(activeAssemblyTab.id)}
                      title="Revert unsaved config changes"
                    >
                      Revert
                    </button>
                  )}
              </div>
            )}
          </div>

          <div className="assembly-scroll-shell" style={{ flex: 1, minHeight: 0 }}>
            {activeAssemblyTab && stickySlots.length > 0 && (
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
            <div
              className="assembly-tree-scroll"
              ref={slotScrollRef}
              onScroll={updateStickySlots}
              role="tree"
              aria-label="Vehicle Slot Hierarchy"
            >
              <AssemblyErrorBoundary>
                {!activeAssemblyTab ? (
                  <EmptyState
                    title="No configuration loaded"
                    description="Use + Open .pc above to create or load a .pc file."
                  />
                ) : isAssembling ? (
                  <div className="assembly-loading">
                    <Spinner size="md" label="Resolving vehicle slot hierarchy..." />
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
                    onOpenPartInEditor={(filePath, partName) => {
                      onOpenPartInEditor?.(filePath, partName);
                      onSwitchToJBeamWorkspace?.();
                    }}
                    onJumpToSlotDeclaration={(...args) => {
                      onJumpToSlotDeclaration?.(...args);
                      onSwitchToJBeamWorkspace?.();
                    }}
                    onHoverAssemblyPart={onHoverAssemblyPart}
                    onSelectAssemblyPartIn3D={onSelectAssemblyPartIn3D}
                    selectedPartIn3D={selectedPartIn3D}
                    includeCommonInDropdowns={includeCommonInDropdowns}
                    commonPartsBySlotType={commonPartsBySlotType}
                    searchFilter={filterQuery}
                    onlyChanged={onlyChanged}
                    onlyPopulated={onlyPopulated}
                    compareSelections={compareAssemblyTab?.slotSelections || null}
                    expandSignal={expandSignal}
                    collapseTargetSignal={collapseTargetSignal}
                  />
                ) : (
                  <div className="assembly-empty">
                    <p>No active root chassis found.</p>
                    <p className="subtext">
                      Open a vehicle folder with root .jbeam files or select a root chassis above.
                    </p>
                  </div>
                )}
              </AssemblyErrorBoundary>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function AssemblyStudioPane({
  activeAssemblyTab = null,
  assemblyTabs = [],
  compareAssemblyTabId = null,
  onSetCompareAssemblyTab,
  assemblyTree = null,
  compositeVehicleParts = null,
  partsMap = {},
  commonPartsMap = null,
  readPartFileContent = null,
  usedCommonParts = [],
  onUpdateAssemblyTabMeta,
  onUpdateAssemblyVar,
  onResetAssemblyVars,
  onCopyVarsToTab,
  onSelectPartForSlot,
  activeSubTab = 'tuning',
  onChangeSubTab,
  onCollapseSidebar = null
}) {
  const otherTabs = useMemo(
    () => assemblyTabs.filter((t) => t.id !== activeAssemblyTab?.id),
    [assemblyTabs, activeAssemblyTab?.id]
  );

  const compareTab = useMemo(
    () => assemblyTabs.find((t) => t.id === compareAssemblyTabId) || null,
    [assemblyTabs, compareAssemblyTabId]
  );

  const activePerfSummary = useMemo(
    () => (activeSubTab === 'compare' ? summarizeAssemblyVehiclePerf(compositeVehicleParts) : null),
    [activeSubTab, compositeVehicleParts]
  );

  const [comparePerfSummary, setComparePerfSummary] = useState(null);
  useEffect(() => {
    if (activeSubTab !== 'compare' || !compareTab || !readPartFileContent || !partsMap) {
      setComparePerfSummary(null);
      return;
    }
    let alive = true;
    const mergedCatalog = commonPartsMap ? { ...commonPartsMap, ...partsMap } : partsMap;
    (async () => {
      try {
        const mergedSlotTypeMap = {};
        for (const p of Object.values(mergedCatalog)) {
          if (!p || typeof p !== 'object') continue;
          const types =
            p.slotTypes && p.slotTypes.length > 0 ? p.slotTypes : [p.slotType || 'main'];
          for (const st of types) {
            if (!mergedSlotTypeMap[st]) mergedSlotTypeMap[st] = [];
            mergedSlotTypeMap[st].push(p);
          }
        }
        const tree = resolveAssemblyTree(
          compareTab.rootPart || Object.keys(partsMap)[0],
          mergedCatalog,
          mergedSlotTypeMap,
          compareTab.slotSelections || {},
          new Set(),
          0,
          null,
          compareTab.configVars || {}
        );
        const activeParts = getActiveAssembledParts(tree, {});
        const rootPart = compareTab.rootPart || Object.keys(partsMap)[0] || '';
        const composite = await buildCompiledVehicleComposite({
          activeParts,
          readFileFn: readPartFileContent,
          rootPartName: rootPart,
          slotSelections: compareTab.slotSelections || {},
          configVars: compareTab.configVars || {}
        });
        if (alive) setComparePerfSummary(summarizeAssemblyVehiclePerf(composite));
      } catch {
        if (alive) setComparePerfSummary(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [activeSubTab, compareTab, partsMap, commonPartsMap, readPartFileContent]);

  const totalTuningVars = useMemo(() => {
    if (!compositeVehicleParts) return 0;
    const names = new Set();
    for (const part of Object.values(compositeVehicleParts)) {
      if (part?.variablesMap) {
        for (const k of Object.keys(part.variablesMap)) names.add(k);
      }
    }
    return names.size;
  }, [compositeVehicleParts]);

  const diffResult = useMemo(
    () => computeConfigDiff(activeAssemblyTab, compareTab),
    [activeAssemblyTab, compareTab]
  );

  return (
    <div className="assembly-ws-right-pane">
      <div className="assembly-ws-studio-tabs" role="tablist" aria-label="Assembly Studio Views">
        {onCollapseSidebar && (
          <button
            type="button"
            onClick={onCollapseSidebar}
            className="sidebar-toggle-close-btn"
            style={{ marginRight: '4px' }}
            title="Collapse Assembly Studio Sidebar"
            aria-label="Collapse Assembly Studio Sidebar"
          >
            <ChevronRightIcon size={15} />
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'tuning'}
          className={`assembly-ws-studio-tab ${activeSubTab === 'tuning' ? 'active' : ''}`}
          onClick={() => onChangeSubTab?.('tuning')}
        >
          <SlidersIcon size={12} />
          <span>Tuning {totalTuningVars > 0 ? `(${totalTuningVars})` : ''}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'paint'}
          className={`assembly-ws-studio-tab ${activeSubTab === 'paint' ? 'active' : ''}`}
          onClick={() => onChangeSubTab?.('paint')}
        >
          <InfoIcon size={12} />
          <span>Paints & Info</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'compare'}
          className={`assembly-ws-studio-tab ${activeSubTab === 'compare' ? 'active' : ''}`}
          onClick={() => onChangeSubTab?.('compare')}
        >
          <ChevronRightIcon size={12} />
          <span>Compare</span>
        </button>
      </div>

      <div className="assembly-ws-studio-body">
        {!activeAssemblyTab ? (
          <div className="assembly-empty">
            <p>No active configuration selected.</p>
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
        ) : activeSubTab === 'paint' ? (
          <AssemblyInfoPanel
            activeAssemblyTab={activeAssemblyTab}
            assemblyTree={assemblyTree}
            compositeVehicleParts={compositeVehicleParts}
            partsMap={partsMap}
            usedCommonParts={usedCommonParts}
            onUpdateMeta={onUpdateAssemblyTabMeta}
          />
        ) : (
          <div className="assembly-compare-studio">
            <div className="assembly-info-card">
              <div className="assembly-tuning-group-title">SIDE-BY-SIDE .PC CONFIG COMPARISON</div>
              {otherTabs.length === 0 ? (
                <div className="assembly-empty" style={{ padding: '14px 6px' }}>
                  <p>
                    Open another .pc configuration from <strong>+ Open .pc</strong> above to compare
                    parts & tuning values.
                  </p>
                </div>
              ) : (
                <CustomSelect
                  value={compareAssemblyTabId || ''}
                  options={[
                    { value: '', label: '-- Choose Config to Compare --' },
                    ...otherTabs.map((t) => ({
                      value: t.id,
                      label: t.configFileName || t.title,
                      sublabel: t.title !== t.configFileName ? t.title : ''
                    }))
                  ]}
                  onChange={(val) => onSetCompareAssemblyTab?.(val || null)}
                  className="assembly-custom-select"
                />
              )}
            </div>

            {compareTab && (
              <>
                {activePerfSummary && comparePerfSummary && (
                  <div className="assembly-info-card">
                    <div className="assembly-tuning-group-title">
                      POWERTRAIN & BALANCE BENCHMARK
                    </div>
                    <div className="assembly-diff-list">
                      {activePerfSummary.hasEngine && comparePerfSummary.hasEngine && (
                        <>
                          <div className="assembly-diff-row">
                            <div className="assembly-diff-slot">Peak Power</div>
                            <div className="assembly-diff-values">
                              <span className="diff-val-active">{activePerfSummary.peakHp} HP</span>
                              <span className="diff-arrow">vs</span>
                              <span className="diff-val-compare">
                                {comparePerfSummary.peakHp} HP
                              </span>
                            </div>
                          </div>
                          <div className="assembly-diff-row">
                            <div className="assembly-diff-slot">Peak Torque</div>
                            <div className="assembly-diff-values">
                              <span className="diff-val-active">{activePerfSummary.peakTq} Nm</span>
                              <span className="diff-arrow">vs</span>
                              <span className="diff-val-compare">
                                {comparePerfSummary.peakTq} Nm
                              </span>
                            </div>
                          </div>
                          {(activePerfSummary.peakBoost > 0.1 ||
                            comparePerfSummary.peakBoost > 0.1) && (
                            <div className="assembly-diff-row">
                              <div className="assembly-diff-slot">Peak Boost</div>
                              <div className="assembly-diff-values">
                                <span className="diff-val-active">
                                  +{activePerfSummary.peakBoost} PSI
                                </span>
                                <span className="diff-arrow">vs</span>
                                <span className="diff-val-compare">
                                  +{comparePerfSummary.peakBoost} PSI
                                </span>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                      <div className="assembly-diff-row">
                        <div className="assembly-diff-slot">Curb Mass · Weight Split</div>
                        <div className="assembly-diff-values">
                          <span className="diff-val-active">
                            {activePerfSummary.massKg} kg ({activePerfSummary.frontPct}/
                            {activePerfSummary.rearPct}%)
                          </span>
                          <span className="diff-arrow">vs</span>
                          <span className="diff-val-compare">
                            {comparePerfSummary.massKg} kg ({comparePerfSummary.frontPct}/
                            {comparePerfSummary.rearPct}%)
                          </span>
                        </div>
                      </div>
                      {activePerfSummary.hpPerTon > 0 && comparePerfSummary.hpPerTon > 0 && (
                        <div className="assembly-diff-row">
                          <div className="assembly-diff-slot">Power / Weight</div>
                          <div className="assembly-diff-values">
                            <span className="diff-val-active">
                              {activePerfSummary.hpPerTon} HP/t
                            </span>
                            <span className="diff-arrow">vs</span>
                            <span className="diff-val-compare">
                              {comparePerfSummary.hpPerTon} HP/t
                            </span>
                          </div>
                        </div>
                      )}
                      {(activePerfSummary.finalDrive !== null ||
                        comparePerfSummary.finalDrive !== null) && (
                        <div className="assembly-diff-row">
                          <div className="assembly-diff-slot">Final Drive</div>
                          <div className="assembly-diff-values">
                            <span className="diff-val-active">
                              {activePerfSummary.finalDrive ?? '—'}:1
                            </span>
                            <span className="diff-arrow">vs</span>
                            <span className="diff-val-compare">
                              {comparePerfSummary.finalDrive ?? '—'}:1
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="assembly-info-card">
                  <div className="assembly-tuning-group-title">
                    SLOT DIFFERENCES ({diffResult.slotDiffs.length})
                  </div>
                  {diffResult.slotDiffs.length === 0 ? (
                    <div className="assembly-diag-ok">
                      <CheckIcon size={12} /> Identical slot overrides between{' '}
                      {activeAssemblyTab.title} and {compareTab.title}.
                    </div>
                  ) : (
                    <div className="assembly-diff-list">
                      {diffResult.slotDiffs.map((d) => (
                        <div key={d.slot} className="assembly-diff-row">
                          <div className="assembly-diff-slot">{d.slot}</div>
                          <div className="assembly-diff-values">
                            <span className="diff-val-active" title="Active Config">
                              {d.activeVal || '(default/empty)'}
                            </span>
                            <span className="diff-arrow">vs</span>
                            <span className="diff-val-compare" title={`From ${compareTab.title}`}>
                              {d.compareVal || '(default/empty)'}
                            </span>
                            {onSelectPartForSlot && d.compareVal && (
                              <button
                                type="button"
                                className="action-pill-btn"
                                onClick={() => onSelectPartForSlot(d.slot, d.compareVal)}
                                title={`Copy "${d.compareVal}" into active config`}
                              >
                                Use
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="assembly-info-card">
                  <div className="assembly-tuning-group-title">
                    $VARIABLE DIFFERENCES ({diffResult.varDiffs.length})
                  </div>
                  {diffResult.varDiffs.length === 0 ? (
                    <div className="assembly-diag-ok">
                      <CheckIcon size={12} /> Identical tuning variable overrides.
                    </div>
                  ) : (
                    <div className="assembly-diff-list">
                      {diffResult.varDiffs.map((v) => (
                        <div key={v.varName} className="assembly-diff-row">
                          <div className="assembly-diff-slot">{v.varName}</div>
                          <div className="assembly-diff-values">
                            <span className="diff-val-active">
                              {v.activeVal !== null ? v.activeVal : 'default'}
                            </span>
                            <span className="diff-arrow">vs</span>
                            <span className="diff-val-compare">
                              {v.compareVal !== null ? v.compareVal : 'default'}
                            </span>
                            {onUpdateAssemblyVar && v.compareVal !== null && (
                              <button
                                type="button"
                                className="action-pill-btn"
                                onClick={() => onUpdateAssemblyVar(v.varName, v.compareVal)}
                              >
                                Copy
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
