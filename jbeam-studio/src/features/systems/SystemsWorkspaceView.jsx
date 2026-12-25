/**
 * JBeam Studio - Systems Workspace UI (Header, Left Systems Tree, Right Live Animator & Inspector)
 */
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  SearchIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  CloseIcon,
  CodeIcon,
  FocusIcon,
  SlidersIcon,
  CubeIcon,
  InspectorIcon,
  TrashIcon
} from '../../components/Icons.jsx';
import {
  Button,
  Checkbox,
  CustomSelect,
  IconButton,
  Input,
  RangeSlider
} from '../../components/ui';
import './systemsOverrides.css';
import {
  TRIGGER_ACTIONS,
  BULB_TYPES,
  BULB_ROT_PRESETS,
  COMMON_ELECTRICS
} from '../jbeam/systemPlacers.js';

function rgbToHex(rgb) {
  const arr = Array.isArray(rgb) ? rgb : [255, 240, 180];
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(Number(n) || 0)));
  return (
    '#' +
    [clamp(arr[0]), clamp(arr[1]), clamp(arr[2])]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgb(hex) {
  const m = String(hex || '')
    .replace('#', '')
    .match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return [255, 240, 180];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function CompactSliderRow({ label, valueText, min, max, step, value, onChange }) {
  const safeVal = Number.isFinite(Number(value)) ? Number(value) : 0;
  return (
    <div className="sys-slider-row">
      <span className="sys-slider-label" title={label}>
        {label}
      </span>
      <RangeSlider
        min={min}
        max={max}
        step={step}
        value={safeVal}
        showValue={false}
        onChange={onChange}
        ariaLabel={label}
      />
      <span className="limit-tag sys-slider-value">{valueText}</span>
    </div>
  );
}

export function SystemsWorkspaceHeader({
  overview,
  activeFilter = 'all',
  onChangeFilter = null,
  partScope = 'default', // 'default' | 'systems' | 'all'
  onChangePartScope = null,
  configurations = [],
  activeConfigFile = '',
  onSelectConfigFile = null
}) {
  const configOptions = useMemo(() => {
    const opts = [{ value: '__default_slots__', label: 'Default Root Slots' }];
    for (const c of configurations || []) {
      if (!c?.fileName) continue;
      opts.push({
        value: c.fileName,
        label: c.configurationName ? `${c.configurationName} (${c.fileName})` : c.fileName
      });
    }
    return opts;
  }, [configurations]);

  return (
    <div className="ws-subbar mechanical-ws-subbar">
      <div className="mechanical-ws-mode-tabs" role="group" aria-label="Systems category filter">
        {[
          { id: 'all', label: 'All Systems' },
          { id: 'triggers', label: `Triggers (${overview?.triggers?.length || 0})` },
          { id: 'lights', label: `Lights (${overview?.lights?.length || 0})` },
          { id: 'props', label: `Props (${overview?.props?.length || 0})` },
          {
            id: 'cameras',
            label: `Cams (${(overview?.cameras?.length || 0) + (overview?.mirrors?.length || 0)})`
          }
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={activeFilter === f.id}
            className={`mechanical-ws-mode-btn ${activeFilter === f.id ? 'active' : ''}`}
            onClick={() => onChangeFilter?.(f.id)}
          >
            <span>{f.label}</span>
          </button>
        ))}
      </div>

      <div className="sys-header-right">
        {onSelectConfigFile && (
          <div
            className="sys-header-select-wrap"
            title="Select .pc vehicle configuration for Systems 3D & Code"
          >
            <CustomSelect
              value={activeConfigFile || '__default_slots__'}
              onChange={(val) => onSelectConfigFile(val)}
              options={configOptions}
            />
          </div>
        )}

        {onChangePartScope && (
          <div
            className="mechanical-ws-split-toggles"
            role="group"
            aria-label="Part loading scope"
            title="Assembled loads the selected .pc vehicle; System Parts filters to parts with triggers/lights/props/cams; All Parts merges every part in workspace"
          >
            <button
              type="button"
              aria-pressed={partScope === 'default'}
              className={`mechanical-ws-split-btn ${partScope === 'default' ? 'active' : ''}`}
              onClick={() => onChangePartScope('default')}
            >
              <span>Assembled</span>
            </button>
            <button
              type="button"
              aria-pressed={partScope === 'systems'}
              className={`mechanical-ws-split-btn ${partScope === 'systems' ? 'active' : ''}`}
              onClick={() => onChangePartScope('systems')}
            >
              <span>System Parts</span>
            </button>
            <button
              type="button"
              aria-pressed={partScope === 'all'}
              className={`mechanical-ws-split-btn ${partScope === 'all' ? 'active' : ''}`}
              onClick={() => onChangePartScope('all')}
            >
              <span>All Parts</span>
            </button>
          </div>
        )}

        <span
          className="ws-metric-chip highlight"
          title="Synchronized 3D Viewport and live JBeam Code view"
        >
          <span>3D &amp; Code</span>
        </span>
      </div>
    </div>
  );
}

export function SystemsLeftPane({
  overview,
  selectedItem = null,
  activeFilter = 'all',
  onChangeFilter = null,
  onSelectItem = null,
  onFocus3D = null,
  onJumpToCode = null,
  onCreateSystemItem = null,
  onInsertGlowMap = null,
  onInsertMirror = null,
  readOnly = false,
  toolMode = 'select',
  onChangeToolMode = null,
  pendingPlacement = null,
  onClearPendingPlacement = null,
  openablesProgress = {},
  onToggleOpenable = null,
  visiblePartsSet = null,
  soloPart = null,
  onTogglePartVisible = null,
  onSoloPart = null,
  onShowAllParts = null,
  onShowOnlySystemParts = null,
  defaultExpanded = null,
  onCollapseSidebar = null
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [showPartsDrawer, setShowPartsDrawer] = useState(false);
  const [partsQuery, setPartsQuery] = useState('');
  const [showNewMirror, setShowNewMirror] = useState(false);
  const [newMirrorMesh, setNewMirrorMesh] = useState('');
  const [newMirrorIdRef, setNewMirrorIdRef] = useState('main');
  const [newMirrorError, setNewMirrorError] = useState('');
  const [showNewGlowMap, setShowNewGlowMap] = useState(false);
  const [newGlowKey, setNewGlowKey] = useState('');
  const [newGlowFn, setNewGlowFn] = useState('lowhighbeam');
  const [newGlowOff, setNewGlowOff] = useState('');
  const [newGlowOn, setNewGlowOn] = useState('');
  const [newGlowError, setNewGlowError] = useState('');
  const defaultPartName = overview?.partSummaries?.[0]?.partName || '';
  const partsBtnWrapRef = useRef(null);
  const partsDrawerRef = useRef(null);

  useEffect(() => {
    if (!showPartsDrawer) return;
    const handlePointerDown = (e) => {
      if (
        partsDrawerRef.current &&
        !partsDrawerRef.current.contains(e.target) &&
        !(partsBtnWrapRef.current && partsBtnWrapRef.current.contains(e.target))
      ) {
        setShowPartsDrawer(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowPartsDrawer(false);
        partsBtnWrapRef.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [showPartsDrawer]);
  const [expanded, setExpanded] = useState(
    defaultExpanded || {
      triggers: true,
      lights: true,
      props: true,
      cameras: true,
      glowMaps: false
    }
  );

  const isAnyExpanded = Object.values(expanded).some(Boolean);
  const q = searchQuery.trim().toLowerCase();

  const toggleAll = () => {
    const next = !isAnyExpanded;
    setExpanded({ triggers: next, lights: next, props: next, cameras: next, glowMaps: next });
  };

  const toggleSec = (k) => setExpanded((prev) => ({ ...prev, [k]: !prev[k] }));

  const filtered = useMemo(() => {
    const matchQ = (str) =>
      !q ||
      String(str || '')
        .toLowerCase()
        .includes(q);
    return {
      triggers: (overview?.triggers || []).filter((t) =>
        matchQ(`${t.id} ${t.label} ${t.partName} ${t.actions?.map((a) => a.action).join(' ')}`)
      ),
      lights: (overview?.lights || []).filter((l) =>
        matchQ(`${l.name} ${l.electric} ${l.partName} ${l.bulbPart || ''}`)
      ),
      props: (overview?.props || []).filter((p) => matchQ(`${p.name} ${p.func} ${p.partName}`)),
      cameras: [...(overview?.cameras || []), ...(overview?.mirrors || [])].filter((c) =>
        matchQ(`${c.name} ${c.partName}`)
      ),
      glowMaps: (overview?.glowMaps || []).filter((g) => matchQ(`${g.materialKey} ${g.partName}`))
    };
  }, [overview, q]);

  const showSection = (cat) => activeFilter === 'all' || activeFilter === cat || Boolean(q);

  return (
    <div className="mechanical-ws-left-pane">
      <div className="mechanical-tree-container">
        <div
          className="mechanical-search-box"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && showFilterMenu) setShowFilterMenu(false);
          }}
        >
          <Input
            type="search"
            size="sm"
            leftIcon={<SearchIcon size={13} />}
            placeholder="Filter triggers, lights, props, cams..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery('')}
            aria-label="Filter systems"
          />
          <IconButton
            size="sm"
            active={activeFilter !== 'all'}
            ariaLabel={`Filter category: ${activeFilter}`}
            aria-expanded={showFilterMenu}
            tooltip={`Filter category: ${activeFilter}`}
            className={`search-clear-btn ${activeFilter !== 'all' ? 'active' : ''}`}
            onClick={() => setShowFilterMenu((prev) => !prev)}
            icon={
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
            }
          />
          <IconButton
            size="sm"
            className="structure-mini-btn"
            onClick={toggleAll}
            tooltip={isAnyExpanded ? 'Collapse all sections' : 'Expand all sections'}
            ariaLabel={isAnyExpanded ? 'Collapse all sections' : 'Expand all sections'}
            icon={<span>{isAnyExpanded ? '−' : '+'}</span>}
          />
          {onCollapseSidebar && (
            <button
              type="button"
              onClick={onCollapseSidebar}
              className="sidebar-toggle-close-btn"
              title="Collapse Systems Sidebar"
              aria-label="Collapse Systems Sidebar"
            >
              <ChevronLeftIcon size={15} />
            </button>
          )}
          {showFilterMenu && (
            <div className="sys-filter-menu" role="menu" aria-label="System category filter">
              {[
                {
                  id: 'all',
                  label: 'All Systems',
                  count:
                    (overview?.triggers?.length || 0) +
                    (overview?.lights?.length || 0) +
                    (overview?.props?.length || 0) +
                    (overview?.cameras?.length || 0) +
                    (overview?.mirrors?.length || 0)
                },
                {
                  id: 'triggers',
                  label: 'Triggers & Openables',
                  count: overview?.triggers?.length || 0
                },
                { id: 'lights', label: 'Lights & Glows', count: overview?.lights?.length || 0 },
                { id: 'props', label: 'Props & Gauges', count: overview?.props?.length || 0 },
                {
                  id: 'cameras',
                  label: 'Cameras & Mirrors',
                  count: (overview?.cameras?.length || 0) + (overview?.mirrors?.length || 0)
                }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={activeFilter === opt.id}
                  onClick={() => {
                    onChangeFilter?.(opt.id);
                    setShowFilterMenu(false);
                  }}
                  className={`sys-filter-option ${activeFilter === opt.id ? 'active' : ''}`}
                >
                  <span>{opt.label}</span>
                  <span className="sys-filter-count">{opt.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mechanical-tree-scroll">
          {/* Section 1: Triggers & Openables */}
          {showSection('triggers') && (
            <div className="tree-section">
              <div className="tree-section-header" onClick={() => toggleSec('triggers')}>
                <span className="section-chevron">
                  {q || expanded.triggers ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                </span>
                <span className="section-title">Triggers & Openables</span>
                <span className="section-counter">{filtered.triggers.length}</span>
              </div>
              {(q || expanded.triggers) && (
                <div className="tree-items-list">
                  {filtered.triggers.length === 0 ? (
                    <div className="tree-empty-hint">No triggers found in workspace parts.</div>
                  ) : (
                    filtered.triggers.map((t) => {
                      const isSel = selectedItem?.uid === t.uid;
                      const isOpen = t.openableId && (openablesProgress[t.openableId] || 0) > 0.1;
                      return (
                        <div
                          key={t.uid}
                          className={`tree-item-row ${isSel ? 'selected' : ''}`}
                          onClick={() => onSelectItem?.(t)}
                        >
                          <span className="item-icon-wrapper" style={{ color: '#f59e0b' }}>
                            <CubeIcon size={13} />
                          </span>
                          <div className="item-text-stack">
                            <span className="item-primary-name">{t.id}</span>
                            <span className="item-sub-desc">
                              {t.actions?.[0]?.action || t.type} · {t.partName}
                            </span>
                          </div>
                          {t.openableId && onToggleOpenable && (
                            <button
                              type="button"
                              className={`structure-chip-btn ${isOpen ? 'active' : ''}`}
                              style={{ padding: '1px 5px', fontSize: 10 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleOpenable(t.openableId);
                              }}
                              title="Toggle open/close animation in 3D"
                            >
                              {isOpen ? 'Close' : 'Open'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D?.(t);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Reveal in Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode?.(t);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 2: Lights & Cones */}
          {showSection('lights') && (
            <div className="tree-section">
              <div className="tree-section-header" onClick={() => toggleSec('lights')}>
                <span className="section-chevron">
                  {q || expanded.lights ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                </span>
                <span className="section-title">Lights & Bulbs</span>
                <span className="section-counter">{filtered.lights.length}</span>
              </div>
              {(q || expanded.lights) && (
                <div className="tree-items-list">
                  {filtered.lights.length === 0 ? (
                    <div className="tree-empty-hint">No spotlights or modular bulbs found.</div>
                  ) : (
                    filtered.lights.map((l) => {
                      const isSel = selectedItem?.uid === l.uid;
                      return (
                        <div
                          key={l.uid}
                          className={`tree-item-row ${isSel ? 'selected' : ''}`}
                          onClick={() => onSelectItem?.(l)}
                        >
                          <span
                            className="item-icon-wrapper"
                            style={{ color: `rgb(${l.rgb[0]}, ${l.rgb[1]}, ${l.rgb[2]})` }}
                          >
                            ●
                          </span>
                          <div className="item-text-stack">
                            <span className="item-primary-name">{l.name}</span>
                            <span className="item-sub-desc">
                              {l.lightKind} · {l.electric} · {l.partName}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus Light in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D?.(l);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Reveal in Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode?.(l);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 3: Props & Gauges */}
          {showSection('props') && (
            <div className="tree-section">
              <div className="tree-section-header" onClick={() => toggleSec('props')}>
                <span className="section-chevron">
                  {q || expanded.props ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                </span>
                <span className="section-title">Props & Gauges</span>
                <span className="section-counter">{filtered.props.length}</span>
              </div>
              {(q || expanded.props) && (
                <div className="tree-items-list">
                  {filtered.props.length === 0 ? (
                    <div className="tree-empty-hint">No props found.</div>
                  ) : (
                    filtered.props.map((p) => (
                      <div
                        key={p.uid}
                        className={`tree-item-row ${selectedItem?.uid === p.uid ? 'selected' : ''}`}
                        onClick={() => onSelectItem?.(p)}
                      >
                        <span className="item-icon-wrapper" style={{ color: '#a78bfa' }}>
                          <SlidersIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">{p.name}</span>
                          <span className="item-sub-desc">
                            {p.func || 'static'} · {p.partName}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="item-hover-focus-btn"
                          aria-label={`Focus prop ${p.name || 'item'} in 3D`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onFocus3D?.(p);
                          }}
                        >
                          <FocusIcon size={12} />
                        </button>
                        <button
                          type="button"
                          className="item-hover-focus-btn"
                          aria-label={`Edit prop ${p.name || 'item'} code`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToCode?.(p);
                          }}
                        >
                          <CodeIcon size={12} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 4: Cameras & Mirrors */}
          {showSection('cameras') && (
            <div className="tree-section">
              <div className="tree-section-header" onClick={() => toggleSec('cameras')}>
                <span className="section-chevron">
                  {q || expanded.cameras ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                </span>
                <span className="section-title">Cameras & Mirrors</span>
                <span className="section-counter">{filtered.cameras.length}</span>
                {!readOnly && onInsertMirror && (
                  <button
                    type="button"
                    className="structure-mini-btn"
                    aria-label="Add Mirror"
                    title="Add Mirror"
                    onClick={(e) => {
                      e.stopPropagation();
                      setNewMirrorError('');
                      setShowNewMirror((prev) => !prev);
                      setExpanded((prev) => ({ ...prev, cameras: true }));
                    }}
                  >
                    +
                  </button>
                )}
              </div>
              {showNewMirror && !readOnly && onInsertMirror && (
                <div
                  className="mech-create-part-drawer"
                  style={{ position: 'static', width: '100%', margin: '4px 0' }}
                >
                  <div className="mech-create-row">
                    <input
                      type="text"
                      aria-label="New mirror mesh name"
                      placeholder="Mirror mesh name..."
                      className="mech-prop-input"
                      style={{ flex: 1 }}
                      value={newMirrorMesh}
                      onChange={(e) => {
                        setNewMirrorError('');
                        setNewMirrorMesh(e.target.value);
                      }}
                    />
                    <input
                      type="text"
                      aria-label="New mirror idRef"
                      placeholder="idRef (main)"
                      className="mech-prop-input"
                      style={{ width: 76 }}
                      value={newMirrorIdRef}
                      onChange={(e) => setNewMirrorIdRef(e.target.value)}
                    />
                  </div>
                  {newMirrorError && (
                    <div
                      className="prop-val"
                      style={{ color: 'var(--color-state-error, #ef4444)', marginTop: 4 }}
                    >
                      {newMirrorError}
                    </div>
                  )}
                  <div className="mech-create-row mech-create-actions" style={{ marginTop: 6 }}>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setShowNewMirror(false);
                        setNewMirrorError('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        const mesh = newMirrorMesh.trim();
                        if (!mesh) {
                          setNewMirrorError('Mirror mesh name is required.');
                          return;
                        }
                        if (!defaultPartName) {
                          setNewMirrorError('No active JBeam part available.');
                          return;
                        }
                        const res = await onInsertMirror(defaultPartName, {
                          mesh,
                          idRef: newMirrorIdRef.trim() || 'main',
                          refBaseTranslation: [0, 0, 0],
                          baseRotationGlobal: [0, 0, 0]
                        });
                        if (res?.ok) {
                          setNewMirrorMesh('');
                          setNewMirrorError('');
                          setShowNewMirror(false);
                        } else {
                          setNewMirrorError(res?.error || 'Could not create Mirror.');
                        }
                      }}
                    >
                      Create Mirror
                    </Button>
                  </div>
                </div>
              )}
              {(q || expanded.cameras) && (
                <div className="tree-items-list">
                  {filtered.cameras.length === 0 ? (
                    <div className="tree-empty-hint">No cameras or mirrors found.</div>
                  ) : (
                    filtered.cameras.map((c) => (
                      <div
                        key={c.uid}
                        className={`tree-item-row ${selectedItem?.uid === c.uid ? 'selected' : ''}`}
                        onClick={() => onSelectItem?.(c)}
                      >
                        <span className="item-icon-wrapper" style={{ color: '#34d399' }}>
                          <FocusIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">{c.name}</span>
                          <span className="item-sub-desc">
                            {c.kind === 'camera' ? `FOV ${c.fov}°` : 'mirror'} · {c.partName}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="item-hover-focus-btn"
                          aria-label={`Focus camera ${c.name || 'item'} in 3D`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onFocus3D?.(c);
                          }}
                        >
                          <FocusIcon size={12} />
                        </button>
                        <button
                          type="button"
                          className="item-hover-focus-btn"
                          aria-label={`Edit camera ${c.name || 'item'} code`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToCode?.(c);
                          }}
                        >
                          <CodeIcon size={12} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 5: GlowMaps */}
          {activeFilter === 'all' && (
            <div className="tree-section">
              <div className="tree-section-header" onClick={() => toggleSec('glowMaps')}>
                <span className="section-chevron">
                  {q || expanded.glowMaps ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                </span>
                <span className="section-title">GlowMaps (Emissives)</span>
                <span className="section-counter">{filtered.glowMaps.length}</span>
                {!readOnly && onInsertGlowMap && (
                  <button
                    type="button"
                    className="structure-mini-btn"
                    aria-label="Add GlowMap"
                    title="Add GlowMap"
                    onClick={(e) => {
                      e.stopPropagation();
                      setNewGlowError('');
                      setShowNewGlowMap((prev) => !prev);
                      setExpanded((prev) => ({ ...prev, glowMaps: true }));
                    }}
                  >
                    +
                  </button>
                )}
              </div>
              {showNewGlowMap && !readOnly && onInsertGlowMap && (
                <div
                  className="mech-create-part-drawer"
                  style={{ position: 'static', width: '100%', margin: '4px 0' }}
                >
                  <div className="mech-create-row" style={{ flexDirection: 'column', gap: 4 }}>
                    <input
                      type="text"
                      aria-label="New GlowMap material key"
                      placeholder="Material key (e.g. etk800_lights)..."
                      className="mech-prop-input"
                      value={newGlowKey}
                      onChange={(e) => {
                        setNewGlowError('');
                        setNewGlowKey(e.target.value);
                      }}
                    />
                    <input
                      type="text"
                      aria-label="New GlowMap simpleFunction"
                      placeholder="simpleFunction (lowhighbeam)"
                      className="mech-prop-input"
                      value={newGlowFn}
                      onChange={(e) => setNewGlowFn(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 4 }}>
                      <input
                        type="text"
                        aria-label="New GlowMap off material"
                        placeholder="off material"
                        className="mech-prop-input"
                        style={{ flex: 1 }}
                        value={newGlowOff}
                        onChange={(e) => setNewGlowOff(e.target.value)}
                      />
                      <input
                        type="text"
                        aria-label="New GlowMap on material"
                        placeholder="on material"
                        className="mech-prop-input"
                        style={{ flex: 1 }}
                        value={newGlowOn}
                        onChange={(e) => setNewGlowOn(e.target.value)}
                      />
                    </div>
                  </div>
                  {newGlowError && (
                    <div
                      className="prop-val"
                      style={{ color: 'var(--color-state-error, #ef4444)', marginTop: 4 }}
                    >
                      {newGlowError}
                    </div>
                  )}
                  <div className="mech-create-row mech-create-actions" style={{ marginTop: 6 }}>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setShowNewGlowMap(false);
                        setNewGlowError('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        const key = newGlowKey.trim();
                        if (!key) {
                          setNewGlowError('Material key is required.');
                          return;
                        }
                        if (!defaultPartName) {
                          setNewGlowError('No active JBeam part available.');
                          return;
                        }
                        const dup = (overview?.glowMaps || []).some(
                          (g) => g.materialKey === key && g.partName === defaultPartName
                        );
                        if (dup) {
                          setNewGlowError(`GlowMap "${key}" already exists in ${defaultPartName}.`);
                          return;
                        }
                        const res = await onInsertGlowMap(defaultPartName, {
                          materialKey: key,
                          simpleFunction: newGlowFn.trim() || 'lowhighbeam',
                          off: newGlowOff.trim(),
                          on: newGlowOn.trim(),
                          on_intense: newGlowOn.trim()
                        });
                        if (res?.ok) {
                          setNewGlowKey('');
                          setNewGlowOff('');
                          setNewGlowOn('');
                          setNewGlowError('');
                          setShowNewGlowMap(false);
                        } else {
                          setNewGlowError(res?.error || 'Could not create GlowMap.');
                        }
                      }}
                    >
                      Create GlowMap
                    </Button>
                  </div>
                </div>
              )}
              {(q || expanded.glowMaps) && (
                <div className="tree-items-list">
                  {filtered.glowMaps.map((g) => (
                    <div
                      key={g.uid}
                      className={`tree-item-row ${selectedItem?.uid === g.uid ? 'selected' : ''}`}
                      onClick={() => onSelectItem?.(g)}
                    >
                      <span className="item-icon-wrapper" style={{ color: '#fbbf24' }}>
                        ☀
                      </span>
                      <div className="item-text-stack">
                        <span className="item-primary-name">{g.materialKey}</span>
                        <span className="item-sub-desc">
                          {Object.keys(g.simpleFunction || {}).join(', ') || g.on || g.partName}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="item-hover-focus-btn"
                        aria-label={`Edit GlowMap ${g.materialKey || 'item'} code`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToCode?.(g);
                        }}
                      >
                        <CodeIcon size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section 6: Hydros, Couplers & Occupants */}
          {activeFilter === 'all' &&
            ((overview?.hydros?.length || 0) > 0 ||
              (overview?.couplers?.length || 0) > 0 ||
              (overview?.occupants?.length || 0) > 0) && (
              <div className="tree-section">
                <div className="tree-section-header" onClick={() => toggleSec('actuators')}>
                  <span className="section-chevron">
                    {q || expanded.actuators ? (
                      <ChevronDownIcon size={12} />
                    ) : (
                      <ChevronRightIcon size={12} />
                    )}
                  </span>
                  <span className="section-title">Hydros, Couplers & Seats</span>
                  <span className="section-counter">
                    {(overview?.hydros?.length || 0) +
                      (overview?.couplers?.length || 0) +
                      (overview?.occupants?.length || 0)}
                  </span>
                </div>
                {(q || expanded.actuators) && (
                  <div className="tree-items-list">
                    {[
                      ...(overview?.hydros || []),
                      ...(overview?.couplers || []),
                      ...(overview?.occupants || [])
                    ]
                      .filter(
                        (it) =>
                          !q ||
                          `${it.name} ${it.partName} ${it.inputSource || it.couplerTag || it.seatID || ''}`
                            .toLowerCase()
                            .includes(q)
                      )
                      .map((it) => (
                        <div
                          key={it.uid}
                          className={`tree-item-row ${selectedItem?.uid === it.uid ? 'selected' : ''}`}
                          onClick={() => onSelectItem?.(it)}
                        >
                          <span
                            className="item-icon-wrapper"
                            style={{
                              color:
                                it.kind === 'hydro'
                                  ? '#38bdf8'
                                  : it.kind === 'coupler'
                                    ? '#f472b6'
                                    : '#10b981'
                            }}
                          >
                            ◆
                          </span>
                          <div className="item-text-stack">
                            <span className="item-primary-name">{it.name}</span>
                            <span className="item-sub-desc">
                              {it.kind} · {it.partName}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D?.(it);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Reveal in Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode?.(it);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}

export function SystemsRightInspector({
  overview,
  selectedItem = null,
  lightSwitches = {},
  onToggleLightSwitch = null,
  onResetLights = null,
  openablesProgress = {},
  onSetOpenableProgress = null,
  onSetAllOpenables = null,
  propSim = {
    steering: 0,
    rpm: 0,
    wheelspeed: 0,
    throttle: 0,
    brake: 0,
    turnsignal: 0,
    sunvisor: 0
  },
  onChangePropSim = null,
  suspensionSim = { mode: 'bounce', playing: false, steering: 0, compression: 0 },
  onChangeSuspensionSim = null,
  onUpdateSelectedItem = null,
  onDeleteSelectedItem = null,
  onFocus3D = null,
  onJumpToCode = null,
  interactionCatalog = null,
  onCollapseSidebar = null
}) {
  const effectiveTriggerActions = useMemo(() => {
    const cat = interactionCatalog || overview?.interactionCatalog || null;
    const dynGroups = cat?.groupedActions || [];
    if (!dynGroups.length) return TRIGGER_ACTIONS;
    const seen = new Set();
    const out = [];
    for (const grp of [...dynGroups, ...TRIGGER_ACTIONS]) {
      const actions = (grp.actions || []).filter((a) => {
        if (!a?.id || seen.has(a.id)) return false;
        seen.add(a.id);
        return true;
      });
      if (actions.length) out.push({ ...grp, actions });
    }
    return out;
  }, [interactionCatalog, overview]);
  const [subTab, setSubTab] = useState('animate'); // 'animate' | 'inspector'
  const [sectionsOpen, setSectionsOpen] = useState({
    lights: true,
    openables: true,
    props: true,
    suspension: true
  });
  const toggleSection = (key) => setSectionsOpen((prev) => ({ ...prev, [key]: !prev[key] }));

  const effectiveTab = selectedItem && subTab === 'inspector' ? 'inspector' : subTab;

  const coordVec = selectedItem?.origin || selectedItem?.pos || [0, 0, 0];
  const rotVec = selectedItem?.rot ||
    selectedItem?.baseRotationGlobal ||
    selectedItem?.baseRotation || [0, 0, 0];

  const [glowDraft, setGlowDraft] = useState({
    simpleFunction: '',
    off: '',
    on: '',
    on_intense: ''
  });
  const [mirrorMeshDraft, setMirrorMeshDraft] = useState('');
  const [sysEditError, setSysEditError] = useState('');
  const [sysEditFeedback, setSysEditFeedback] = useState('');

  useEffect(() => {
    setSysEditError('');
    setSysEditFeedback('');
    if (!selectedItem) return;
    if (selectedItem.kind === 'glowMap') {
      const fnStr =
        typeof selectedItem.simpleFunction === 'string'
          ? selectedItem.simpleFunction
          : Object.keys(selectedItem.simpleFunction || {}).join(', ');
      setGlowDraft({
        simpleFunction: fnStr,
        off: String(selectedItem.off || ''),
        on: String(selectedItem.on || ''),
        on_intense: String(selectedItem.on_intense || '')
      });
    } else if (selectedItem.kind === 'mirror') {
      setMirrorMeshDraft(String(selectedItem.mesh || selectedItem.name || ''));
    }
  }, [selectedItem]);

  const handleNumCoord = (axisIdx, val) => {
    const n = parseFloat(val);
    if (!Number.isFinite(n) || !selectedItem) return;
    const next = [...coordVec];
    next[axisIdx] = n;
    onUpdateSelectedItem?.(selectedItem, { absBng: next });
  };

  const handleRotChange = (axisIdx, val) => {
    const n = parseFloat(val);
    if (!Number.isFinite(n) || !selectedItem) return;
    const next = [...rotVec];
    next[axisIdx] = n;
    if (selectedItem.kind === 'bulb') {
      onUpdateSelectedItem?.(selectedItem, { rot: next });
    } else if (selectedItem.baseRotationGlobal) {
      onUpdateSelectedItem?.(selectedItem, { baseRotationGlobal: next });
    } else {
      onUpdateSelectedItem?.(selectedItem, { baseRotation: next });
    }
  };

  return (
    <div className="assembly-ws-right-pane">
      <div
        className="assembly-ws-studio-tabs"
        role="tablist"
        aria-label="Systems inspector tabs"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            setSubTab(effectiveTab === 'animate' ? 'inspector' : 'animate');
          }
        }}
      >
        {onCollapseSidebar && (
          <button
            type="button"
            onClick={onCollapseSidebar}
            className="sidebar-toggle-close-btn"
            style={{ marginRight: '4px' }}
            title="Collapse Systems Inspector"
            aria-label="Collapse Systems Inspector"
          >
            <ChevronRightIcon size={15} />
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={effectiveTab === 'animate'}
          className={`assembly-ws-studio-tab ${effectiveTab === 'animate' ? 'active' : ''}`}
          onClick={() => setSubTab('animate')}
        >
          <SlidersIcon size={12} />
          <span>Electrics &amp; Couplers</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={effectiveTab === 'inspector'}
          className={`assembly-ws-studio-tab ${effectiveTab === 'inspector' ? 'active' : ''}`}
          onClick={() => setSubTab('inspector')}
        >
          <InspectorIcon size={12} />
          <span>Inspector</span>
        </button>
      </div>

      <div className="assembly-ws-studio-body">
        {effectiveTab === 'animate' ? (
          <div className="sys-inspector-stack">
            {/* 1. Data-Driven Light & GlowMap Electrics */}
            <div className="assembly-info-card sys-inspector-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  marginBottom: sectionsOpen.lights ? 8 : 0
                }}
                onClick={() => toggleSection('lights')}
              >
                <div className="sys-card-header-title-wrap">
                  {sectionsOpen.lights ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                  <div className="assembly-tuning-group-title sys-card-header-title">
                    LIGHT &amp; GLOWMAP ELECTRICS (
                    {overview?.electricsCatalog?.lightChannels?.length || 0})
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onResetLights?.();
                  }}
                >
                  All Off
                </Button>
              </div>
              {sectionsOpen.lights &&
                (!(overview?.electricsCatalog?.lightChannels?.length > 0) ? (
                  <div className="tree-empty-hint" style={{ padding: '4px 0' }}>
                    No light or glowMap electrics channels found in active JBeam parts.
                  </div>
                ) : (
                  <div className="systems-switch-grid">
                    {overview.electricsCatalog.lightChannels.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        className={`ws-filter-chip ${lightSwitches[ch.id] ? 'active' : ''}`}
                        onClick={() => onToggleLightSwitch?.(ch.id)}
                        title={`${ch.id} (${ch.lights} lights, ${ch.glowMaps} glowMaps)`}
                      >
                        {ch.id}
                      </button>
                    ))}
                  </div>
                ))}
            </div>

            {/* 2. Data-Driven Prop & Actuator Electrics */}
            <div className="assembly-info-card" style={{ padding: '8px 10px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  marginBottom: sectionsOpen.props ? 8 : 0
                }}
                onClick={() => toggleSection('props')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {sectionsOpen.props ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                  <div className="assembly-tuning-group-title" style={{ marginBottom: 0 }}>
                    PROP &amp; HYDRO ELECTRICS (
                    {overview?.electricsCatalog?.propChannels?.length || 0})
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangePropSim?.({});
                  }}
                >
                  Reset
                </Button>
              </div>
              {sectionsOpen.props &&
                (!(overview?.electricsCatalog?.propChannels?.length > 0) ? (
                  <div className="tree-empty-hint" style={{ padding: '4px 0' }}>
                    No prop or hydro electrics functions found in active JBeam parts.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {overview.electricsCatalog.propChannels.map((ch) => {
                      const min = Number.isFinite(ch.min) ? ch.min : 0;
                      const max = Number.isFinite(ch.max) && ch.max > min ? ch.max : min + 1;
                      const span = max - min;
                      const step = span > 100 ? Math.round(span / 80) : span > 10 ? 1 : 0.02;
                      const curVal = Number.isFinite(Number(propSim[ch.id]))
                        ? Number(propSim[ch.id])
                        : Math.max(min, Math.min(max, 0));
                      return (
                        <CompactSliderRow
                          key={ch.id}
                          label={ch.id}
                          valueText={Number.isInteger(curVal) ? String(curVal) : curVal.toFixed(2)}
                          min={min}
                          max={max}
                          step={step}
                          value={curVal}
                          onChange={(v) => onChangePropSim?.({ ...propSim, [ch.id]: v })}
                        />
                      );
                    })}
                  </div>
                ))}
            </div>

            {/* 3. Vehicle Controllers & Openables */}
            <div className="assembly-info-card" style={{ padding: '8px 10px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  marginBottom: sectionsOpen.openables ? 8 : 0
                }}
                onClick={() => toggleSection('openables')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {sectionsOpen.openables ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                  <div className="assembly-tuning-group-title" style={{ marginBottom: 0 }}>
                    CONTROLLERS &amp; OPENABLES (
                    {(overview?.controllers?.length || 0) + (overview?.openables?.length || 0)})
                  </div>
                </div>
                {(overview?.openables?.length || 0) > 0 && (
                  <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="ws-filter-chip"
                      onClick={() => onSetAllOpenables?.(1)}
                    >
                      Open All
                    </button>
                    <button
                      type="button"
                      className="ws-filter-chip"
                      onClick={() => onSetAllOpenables?.(0)}
                    >
                      Close All
                    </button>
                  </div>
                )}
              </div>
              {sectionsOpen.openables && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(overview?.controllers || []).map((ctrl) => (
                    <div
                      key={ctrl.uid}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 11,
                        padding: '3px 6px',
                        borderRadius: 4,
                        background: 'var(--color-bg-elevated, rgba(255,255,255,0.03))'
                      }}
                    >
                      <div>
                        <strong>{ctrl.name}</strong>
                        <span style={{ opacity: 0.7, marginLeft: 6 }}>
                          {ctrl.fileName}
                          {ctrl.groupType ? ` · ${ctrl.groupType}` : ''}
                        </span>
                      </div>
                      <span className="limit-tag">
                        {ctrl.couplerNodesCount > 0
                          ? `${ctrl.couplerNodesCount} nodes`
                          : ctrl.partName}
                      </span>
                    </div>
                  ))}
                  {(overview?.openables || []).length > 0 && (
                    <div className="sys-openable-list">
                      {overview.openables.map((op) => {
                        const pct = Math.round((openablesProgress[op.id] || 0) * 100);
                        return (
                          <div key={op.id} className="sys-openable-row">
                            <div className="sys-openable-meta">
                              <div
                                className="sys-openable-title"
                                title={`${op.label} (~${op.massKg || 20} kg, ${op.animDurationMs || 800} ms)`}
                              >
                                {op.label}
                              </div>
                              <div className="sys-openable-mass">{op.massKg || 20} kg</div>
                            </div>
                            <RangeSlider
                              min={0}
                              max={1}
                              step={0.02}
                              value={openablesProgress[op.id] || 0}
                              showValue={false}
                              onChange={(val) => onSetOpenableProgress?.(op.id, val, false)}
                              ariaLabel={`${op.label} open amount`}
                            />
                            <span className="limit-tag sys-openable-pct">{pct}%</span>
                            <Button
                              variant={pct > 10 ? 'primary' : 'secondary'}
                              size="sm"
                              onClick={() => onSetOpenableProgress?.(op.id, pct > 10 ? 0 : 1, true)}
                            >
                              {pct > 10 ? 'Close' : 'Open'}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {(overview?.controllers?.length || 0) === 0 &&
                    (overview?.openables?.length || 0) === 0 && (
                      <div className="tree-empty-hint" style={{ padding: '4px 0' }}>
                        No controllers or openables found in active JBeam parts.
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>
        ) : !selectedItem ? (
          <div className="assembly-empty">
            <p>No System Element Selected</p>
            <p className="subtext">
              Click any Trigger, Light Cone, Prop, or Camera in the tree or 3D viewport to inspect
              and drag with the 3D gizmo.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="assembly-info-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6
                }}
              >
                <div className="assembly-tuning-group-title" style={{ marginBottom: 0 }}>
                  {selectedItem.kind?.toUpperCase()} ·{' '}
                  {selectedItem.id || selectedItem.name || selectedItem.materialKey}
                </div>
              </div>
              <div className="sys-inspector-part-meta">
                Part: <strong>{selectedItem.partName}</strong>
                {selectedItem.sectionName ? ` · [${selectedItem.sectionName}]` : ''}
              </div>
              <div className="sys-inspector-actions-row">
                {selectedItem.kind !== 'glowMap' && (
                  <Button variant="primary" size="sm" onClick={() => onFocus3D?.(selectedItem)}>
                    Focus 3D
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => onJumpToCode?.(selectedItem)}>
                  Reveal Code
                </Button>
                {selectedItem.__meta?.range && onDeleteSelectedItem && (
                  <Button
                    variant="destructive"
                    size="sm"
                    icon={<TrashIcon size={11} />}
                    onClick={() => onDeleteSelectedItem(selectedItem)}
                    title="Delete item from JBeam file"
                  >
                    Delete
                  </Button>
                )}
              </div>
            </div>

            {selectedItem.kind !== 'glowMap' && (
              <div className="assembly-info-card">
                <div className="assembly-tuning-group-title">POSITION (BEAMNG WORLD METERS)</div>
                <div className="systems-xyz-grid">
                  {['X', 'Y', 'Z'].map((axis, i) => (
                    <label key={axis} className="systems-num-field">
                      <span>{axis}</span>
                      <input
                        type="number"
                        step="0.01"
                        className="mech-prop-input"
                        value={Number((coordVec[i] || 0).toFixed(4))}
                        onChange={(e) => handleNumCoord(i, e.target.value)}
                      />
                    </label>
                  ))}
                </div>

                {(selectedItem.kind === 'light' ||
                  selectedItem.kind === 'bulb' ||
                  selectedItem.kind === 'trigger' ||
                  selectedItem.kind === 'prop' ||
                  selectedItem.kind === 'mirror') && (
                  <>
                    <div className="assembly-tuning-group-title" style={{ marginTop: 10 }}>
                      BASE ROTATION (DEG)
                    </div>
                    <div className="systems-xyz-grid">
                      {['RX', 'RY', 'RZ'].map((axis, i) => (
                        <label key={axis} className="systems-num-field">
                          <span>{axis}</span>
                          <input
                            type="number"
                            step="1"
                            className="mech-prop-input"
                            value={Number((rotVec[i] || 0).toFixed(2))}
                            onChange={(e) => handleRotChange(i, e.target.value)}
                          />
                        </label>
                      ))}
                    </div>
                  </>
                )}

                {selectedItem.kind === 'trigger' && (
                  <>
                    <div className="assembly-tuning-group-title" style={{ marginTop: 10 }}>
                      {selectedItem.type === 'sphere'
                        ? 'TRIGGER SPHERE RADIUS (M)'
                        : 'TRIGGER BOX SIZE (M)'}
                    </div>
                    {selectedItem.type === 'sphere' ? (
                      <label className="systems-num-field">
                        <span>Radius (m)</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          className="mech-prop-input"
                          value={Number(
                            (selectedItem.radius || selectedItem.size?.[0] || 0.06).toFixed(4)
                          )}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v) && v > 0)
                              onUpdateSelectedItem?.(selectedItem, { size: v });
                          }}
                        />
                      </label>
                    ) : (
                      <div className="systems-xyz-grid">
                        {['SX', 'SY', 'SZ'].map((axis, i) => (
                          <label key={axis} className="systems-num-field">
                            <span>{axis}</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0.005"
                              className="mech-prop-input"
                              value={Number((selectedItem.size?.[i] ?? 0.12).toFixed(4))}
                              onChange={(e) => {
                                const v = parseFloat(e.target.value);
                                if (!Number.isFinite(v) || v <= 0) return;
                                const nextSize = [...(selectedItem.size || [0.12, 0.05, 0.08])];
                                nextSize[i] = v;
                                onUpdateSelectedItem?.(selectedItem, { size: nextSize });
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    )}

                    <div style={{ marginTop: 10 }}>
                      <div className="assembly-tuning-group-title">LINKED TRIGGER ACTION</div>
                      <CustomSelect
                        value={selectedItem.actions?.[0]?.action || ''}
                        onChange={(val) => onUpdateSelectedItem?.(selectedItem, { action: val })}
                        placeholder="Select trigger action..."
                      >
                        {selectedItem.actions?.[0]?.action &&
                          !effectiveTriggerActions.some((g) =>
                            g.actions.some((a) => a.id === selectedItem.actions[0].action)
                          ) && (
                            <option value={selectedItem.actions[0].action}>
                              {selectedItem.actions[0].action}
                            </option>
                          )}
                        <option value="">None (unlinked)</option>
                        {effectiveTriggerActions.map((grp) => (
                          <optgroup key={grp.group} label={grp.group}>
                            {grp.actions.map((act) => (
                              <option key={act.id} value={act.id}>
                                {act.label} ({act.id})
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </CustomSelect>
                    </div>
                  </>
                )}

                {selectedItem.kind === 'bulb' && (
                  <>
                    <div style={{ marginTop: 10 }}>
                      <div className="assembly-tuning-group-title">
                        ELECTRIC CHANNEL ($electric)
                      </div>
                      <CustomSelect
                        value={selectedItem.func || selectedItem.electric || 'lowbeam'}
                        onChange={(val) => onUpdateSelectedItem?.(selectedItem, { electric: val })}
                        options={[
                          ...(!COMMON_ELECTRICS.includes(
                            selectedItem.func || selectedItem.electric
                          ) &&
                          (selectedItem.func || selectedItem.electric)
                            ? [
                                {
                                  value: selectedItem.func || selectedItem.electric,
                                  label: selectedItem.func || selectedItem.electric
                                }
                              ]
                            : []),
                          ...COMMON_ELECTRICS.map((el) => ({ value: el, label: el }))
                        ]}
                      />
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <div className="assembly-tuning-group-title">AIM PRESETS</div>
                      <CustomSelect
                        value=""
                        placeholder="Apply Aim Preset..."
                        onChange={(val) => {
                          const preset = BULB_ROT_PRESETS.find((p) => p.label === val);
                          if (preset) {
                            onUpdateSelectedItem?.(selectedItem, {
                              rot: [preset.rot.x, preset.rot.y, preset.rot.z]
                            });
                          }
                        }}
                        options={BULB_ROT_PRESETS.map((p) => ({ value: p.label, label: p.label }))}
                      />
                    </div>
                    <div className="systems-xyz-grid" style={{ marginTop: 10 }}>
                      <label className="systems-num-field">
                        <span>Cone°</span>
                        <input
                          type="number"
                          step="2"
                          className="mech-prop-input"
                          value={selectedItem.outerAngle || 50}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              outerAngle: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                      <label className="systems-num-field">
                        <span>Range (m)</span>
                        <input
                          type="number"
                          step="5"
                          className="mech-prop-input"
                          value={selectedItem.range || 45}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              range: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                    </div>
                  </>
                )}

                {selectedItem.kind === 'light' && (
                  <>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
                      <label className="systems-num-field" style={{ flex: '0 0 auto' }}>
                        <span>Light Color</span>
                        <input
                          type="color"
                          className="systems-color-input"
                          value={rgbToHex(selectedItem.rgb)}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              lightColor: hexToRgb(e.target.value)
                            })
                          }
                        />
                      </label>
                      <div style={{ flex: '1 1 0%', minWidth: 0 }}>
                        <div className="assembly-tuning-group-title" style={{ marginBottom: 2 }}>
                          FUNCTION / ELECTRIC
                        </div>
                        <CustomSelect
                          compact
                          value={selectedItem.func || selectedItem.electric || 'lowhighbeam'}
                          onChange={(val) => onUpdateSelectedItem?.(selectedItem, { func: val })}
                          options={[
                            ...(!COMMON_ELECTRICS.includes(
                              selectedItem.func || selectedItem.electric
                            ) &&
                            (selectedItem.func || selectedItem.electric)
                              ? [
                                  {
                                    value: selectedItem.func || selectedItem.electric,
                                    label: selectedItem.func || selectedItem.electric
                                  }
                                ]
                              : []),
                            ...COMMON_ELECTRICS.map((el) => ({ value: el, label: el }))
                          ]}
                        />
                      </div>
                    </div>
                    <div className="systems-xyz-grid" style={{ marginTop: 8 }}>
                      <label className="systems-num-field">
                        <span>Cone°</span>
                        <input
                          type="number"
                          step="2"
                          className="mech-prop-input"
                          value={selectedItem.outerAngle || 55}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              outerAngle: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                      <label className="systems-num-field">
                        <span>Range</span>
                        <input
                          type="number"
                          step="5"
                          className="mech-prop-input"
                          value={selectedItem.range || 60}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              range: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                      <label className="systems-num-field">
                        <span>Bright</span>
                        <input
                          type="number"
                          step="0.05"
                          className="mech-prop-input"
                          value={selectedItem.brightness || 0.75}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              brightness: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                    </div>
                    <div className="systems-xyz-grid" style={{ marginTop: 8 }}>
                      <label className="systems-num-field" style={{ gridColumn: 'span 2' }}>
                        <span>Deform Group</span>
                        <input
                          type="text"
                          className="mech-prop-input"
                          style={{ textAlign: 'left' }}
                          value={selectedItem.deformGroup || ''}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              deformGroup: e.target.value
                            })
                          }
                          placeholder="e.g. headlightglass_L_break"
                        />
                      </label>
                      <label className="systems-num-field">
                        <span>Flare</span>
                        <input
                          type="text"
                          className="mech-prop-input"
                          style={{ textAlign: 'left' }}
                          value={selectedItem.flareName || ''}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              flareName: e.target.value
                            })
                          }
                          placeholder="flare"
                        />
                      </label>
                    </div>
                  </>
                )}

                {selectedItem.kind === 'prop' && (
                  <>
                    <div style={{ marginTop: 10 }}>
                      <div className="assembly-tuning-group-title">ELECTRICS FUNCTION (func)</div>
                      <input
                        type="text"
                        className="mech-prop-input"
                        style={{ width: '100%', textAlign: 'left' }}
                        value={selectedItem.func || ''}
                        onChange={(e) =>
                          onUpdateSelectedItem?.(selectedItem, { func: e.target.value })
                        }
                        placeholder="e.g. steering, wheelspeed, throttle..."
                      />
                    </div>
                    <div className="assembly-tuning-group-title" style={{ marginTop: 10 }}>
                      ANIMATED ROTATION RANGE (DEG)
                    </div>
                    <div className="systems-xyz-grid">
                      {['RX', 'RY', 'RZ'].map((axis, i) => (
                        <label key={axis} className="systems-num-field">
                          <span>{axis}</span>
                          <input
                            type="number"
                            step="1"
                            className="mech-prop-input"
                            value={Number((selectedItem.rotation?.[i] ?? 0).toFixed(2))}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              if (!Number.isFinite(v)) return;
                              const nextRot = [...(selectedItem.rotation || [0, 0, 0])];
                              nextRot[i] = v;
                              onUpdateSelectedItem?.(selectedItem, { rotation: nextRot });
                            }}
                          />
                        </label>
                      ))}
                    </div>
                    <div className="systems-xyz-grid" style={{ marginTop: 8 }}>
                      <label className="systems-num-field">
                        <span>Min</span>
                        <input
                          type="number"
                          step="0.1"
                          className="mech-prop-input"
                          value={selectedItem.min ?? 0}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              min: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                      <label className="systems-num-field">
                        <span>Max</span>
                        <input
                          type="number"
                          step="0.1"
                          className="mech-prop-input"
                          value={selectedItem.max ?? 1}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              max: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                      <label className="systems-num-field">
                        <span>Mult</span>
                        <input
                          type="number"
                          step="0.1"
                          className="mech-prop-input"
                          value={selectedItem.multiplier ?? 1}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              multiplier: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                      <label className="systems-num-field">
                        <span>Offset</span>
                        <input
                          type="number"
                          step="0.1"
                          className="mech-prop-input"
                          value={selectedItem.offset ?? 0}
                          onChange={(e) =>
                            onUpdateSelectedItem?.(selectedItem, {
                              offset: parseFloat(e.target.value)
                            })
                          }
                        />
                      </label>
                    </div>
                  </>
                )}

                {selectedItem.kind === 'camera' && (
                  <div style={{ marginTop: 10 }}>
                    <label className="systems-num-field">
                      <span>Camera FOV (deg)</span>
                      <input
                        type="number"
                        step="1"
                        className="mech-prop-input"
                        value={selectedItem.fov || 65}
                        onChange={(e) =>
                          onUpdateSelectedItem?.(selectedItem, { fov: parseFloat(e.target.value) })
                        }
                      />
                    </label>
                  </div>
                )}

                {(selectedItem.kind === 'trigger' ||
                  selectedItem.kind === 'light' ||
                  selectedItem.kind === 'prop' ||
                  selectedItem.kind === 'bulb') && (
                  <>
                    <div className="assembly-tuning-group-title" style={{ marginTop: 10 }}>
                      {selectedItem.kind === 'bulb'
                        ? 'REFERENCE NODES ($nodeRef / X / Y)'
                        : 'REFERENCE NODES (idRef / idX / idY)'}
                    </div>
                    <div className="systems-xyz-grid">
                      {[
                        { key: 'idRef', label: 'Ref', val: selectedItem.idRef || '' },
                        { key: 'idX', label: 'X', val: selectedItem.idX || '' },
                        { key: 'idY', label: 'Y', val: selectedItem.idY || '' }
                      ].map((nf) => (
                        <label key={nf.key} className="systems-num-field">
                          <span>{nf.label}</span>
                          <input
                            type="text"
                            className="mech-prop-input"
                            style={{ textAlign: 'left' }}
                            value={nf.val}
                            onChange={(e) =>
                              onUpdateSelectedItem?.(selectedItem, { [nf.key]: e.target.value })
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {selectedItem.kind === 'hydro' && (
              <div className="assembly-info-card">
                <div className="assembly-tuning-group-title">HYDRO ACTUATOR</div>
                <div className="systems-xyz-grid" style={{ marginBottom: 8 }}>
                  <label className="systems-num-field" style={{ gridColumn: 'span 3' }}>
                    <span>Input Source</span>
                    <input
                      type="text"
                      className="mech-prop-input"
                      style={{ textAlign: 'left' }}
                      value={selectedItem.inputSource || ''}
                      onChange={(e) =>
                        onUpdateSelectedItem?.(selectedItem, { inputSource: e.target.value })
                      }
                    />
                  </label>
                  <label className="systems-num-field">
                    <span>In Limit</span>
                    <input
                      type="number"
                      step="0.05"
                      className="mech-prop-input"
                      value={selectedItem.inLimit ?? 1}
                      onChange={(e) =>
                        onUpdateSelectedItem?.(selectedItem, {
                          inLimit: parseFloat(e.target.value)
                        })
                      }
                    />
                  </label>
                  <label className="systems-num-field">
                    <span>Out Limit</span>
                    <input
                      type="number"
                      step="0.05"
                      className="mech-prop-input"
                      value={selectedItem.outLimit ?? 1}
                      onChange={(e) =>
                        onUpdateSelectedItem?.(selectedItem, {
                          outLimit: parseFloat(e.target.value)
                        })
                      }
                    />
                  </label>
                  <label className="systems-num-field">
                    <span>In Rate</span>
                    <input
                      type="number"
                      step="0.1"
                      className="mech-prop-input"
                      value={selectedItem.inRate ?? 1}
                      onChange={(e) =>
                        onUpdateSelectedItem?.(selectedItem, {
                          inRate: parseFloat(e.target.value)
                        })
                      }
                    />
                  </label>
                </div>
                <div className="sys-inspector-part-meta">
                  Nodes: <strong>{selectedItem.id1}</strong> ↔ <strong>{selectedItem.id2}</strong>
                </div>
              </div>
            )}

            {selectedItem.kind === 'coupler' && (
              <div className="assembly-info-card">
                <div className="assembly-tuning-group-title">COUPLER / LATCH</div>
                <div className="sys-inspector-part-meta">
                  Tag: <strong>{selectedItem.couplerTag || '—'}</strong> · Radius:{' '}
                  <strong>{selectedItem.couplerRadius} m</strong> · Strength:{' '}
                  <strong>{String(selectedItem.couplerStrength)}</strong>
                </div>
              </div>
            )}

            {selectedItem.kind === 'occupant' && (
              <div className="assembly-info-card">
                <div className="assembly-tuning-group-title">OCCUPANT SEAT</div>
                <div className="sys-inspector-part-meta">
                  Seat ID: <strong>{selectedItem.seatID}</strong> · Recline:{' '}
                  <strong>{selectedItem.recline}°</strong> · Drag Coef:{' '}
                  <strong>{selectedItem.dragCoef}</strong>
                </div>
              </div>
            )}

            {selectedItem.kind === 'mirror' && (
              <div className="assembly-info-card">
                <div className="assembly-tuning-group-title">MIRROR PROPERTIES</div>
                <label className="systems-num-field" style={{ marginBottom: 8 }}>
                  <span>Mesh Name</span>
                  <input
                    type="text"
                    aria-label="Mirror mesh name"
                    className="mech-prop-input"
                    value={mirrorMeshDraft}
                    onChange={(e) => {
                      setSysEditError('');
                      setSysEditFeedback('');
                      setMirrorMeshDraft(e.target.value);
                    }}
                  />
                </label>
                {sysEditError && (
                  <div
                    className="prop-val"
                    style={{ color: 'var(--color-state-error, #ef4444)', marginBottom: 6 }}
                  >
                    {sysEditError}
                  </div>
                )}
                {onUpdateSelectedItem && (
                  <div className="sys-inspector-actions-row">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        const trimmed = mirrorMeshDraft.trim();
                        if (!trimmed) {
                          setSysEditError('Mirror mesh name is required.');
                          return;
                        }
                        const ok = await onUpdateSelectedItem(selectedItem, { mesh: trimmed });
                        if (ok === false) {
                          setSysEditError('Could not update Mirror in source.');
                        } else {
                          setSysEditError('');
                          setSysEditFeedback('Saved');
                        }
                      }}
                    >
                      Apply Mirror
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSysEditError('');
                        setSysEditFeedback('');
                        setMirrorMeshDraft(String(selectedItem.mesh || selectedItem.name || ''));
                      }}
                    >
                      Cancel
                    </Button>
                    {sysEditFeedback && (
                      <span className="prop-val highlight">{sysEditFeedback}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {selectedItem.kind === 'glowMap' && (
              <div className="assembly-info-card">
                <div className="assembly-tuning-group-title">GLOWMAP PROPERTIES</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                  <label className="systems-num-field">
                    <span>simpleFunction</span>
                    <input
                      type="text"
                      aria-label="GlowMap simpleFunction"
                      className="mech-prop-input"
                      value={glowDraft.simpleFunction}
                      onChange={(e) => {
                        setSysEditError('');
                        setSysEditFeedback('');
                        setGlowDraft((prev) => ({ ...prev, simpleFunction: e.target.value }));
                      }}
                    />
                  </label>
                  <label className="systems-num-field">
                    <span>off</span>
                    <input
                      type="text"
                      aria-label="GlowMap off material"
                      className="mech-prop-input"
                      value={glowDraft.off}
                      onChange={(e) => {
                        setSysEditError('');
                        setSysEditFeedback('');
                        setGlowDraft((prev) => ({ ...prev, off: e.target.value }));
                      }}
                    />
                  </label>
                  <label className="systems-num-field">
                    <span>on</span>
                    <input
                      type="text"
                      aria-label="GlowMap on material"
                      className="mech-prop-input"
                      value={glowDraft.on}
                      onChange={(e) => {
                        setSysEditError('');
                        setSysEditFeedback('');
                        setGlowDraft((prev) => ({ ...prev, on: e.target.value }));
                      }}
                    />
                  </label>
                  <label className="systems-num-field">
                    <span>on_intense</span>
                    <input
                      type="text"
                      aria-label="GlowMap on_intense material"
                      className="mech-prop-input"
                      value={glowDraft.on_intense}
                      onChange={(e) => {
                        setSysEditError('');
                        setSysEditFeedback('');
                        setGlowDraft((prev) => ({ ...prev, on_intense: e.target.value }));
                      }}
                    />
                  </label>
                </div>
                {sysEditError && (
                  <div
                    className="prop-val"
                    style={{ color: 'var(--color-state-error, #ef4444)', marginBottom: 6 }}
                  >
                    {sysEditError}
                  </div>
                )}
                {onUpdateSelectedItem && (
                  <div className="sys-inspector-actions-row">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        const fnTrim = glowDraft.simpleFunction.trim();
                        if (!fnTrim) {
                          setSysEditError('simpleFunction is required.');
                          return;
                        }
                        const ok = await onUpdateSelectedItem(selectedItem, {
                          simpleFunction: fnTrim,
                          off: glowDraft.off,
                          on: glowDraft.on,
                          on_intense: glowDraft.on_intense
                        });
                        if (ok === false) {
                          setSysEditError('Could not update GlowMap in source.');
                        } else {
                          setSysEditError('');
                          setSysEditFeedback('Saved');
                        }
                      }}
                    >
                      Apply GlowMap
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSysEditError('');
                        setSysEditFeedback('');
                        const fnStr =
                          typeof selectedItem.simpleFunction === 'string'
                            ? selectedItem.simpleFunction
                            : Object.keys(selectedItem.simpleFunction || {}).join(', ');
                        setGlowDraft({
                          simpleFunction: fnStr,
                          off: String(selectedItem.off || ''),
                          on: String(selectedItem.on || ''),
                          on_intense: String(selectedItem.on_intense || '')
                        });
                      }}
                    >
                      Cancel
                    </Button>
                    {sysEditFeedback && (
                      <span className="prop-val highlight">{sysEditFeedback}</span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
