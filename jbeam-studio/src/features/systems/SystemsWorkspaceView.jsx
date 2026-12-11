/**
 * JBeam Studio - Systems Workspace UI (Header, Left Systems Tree, Right Live Animator & Inspector)
 */
import React, { useState, useMemo, useEffect } from 'react';
import {
  SearchIcon,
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
import { CustomSelect } from '../../components/CustomSelect.jsx';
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
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(86px, 0.95fr) minmax(70px, 1.2fr) 52px',
        alignItems: 'center',
        gap: 6,
        padding: '3px 6px',
        borderRadius: 5,
        background: 'rgba(15, 23, 42, 0.32)',
        border: '1px solid rgba(148, 163, 184, 0.08)'
      }}
    >
      <span
        style={{
          fontSize: 11,
          color: '#cbd5e1',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}
        title={label}
      >
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={safeVal}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="hydro-range-input"
        style={{ margin: 0, height: 14 }}
      />
      <span
        className="limit-tag"
        style={{ textAlign: 'right', fontSize: 10, fontFamily: 'var(--font-mono, monospace)' }}
      >
        {valueText}
      </span>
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
      <div className="mechanical-ws-mode-tabs">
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
            className={`mechanical-ws-mode-btn ${activeFilter === f.id ? 'active' : ''}`}
            onClick={() => onChangeFilter?.(f.id)}
          >
            <span>{f.label}</span>
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {onSelectConfigFile && (
          <div
            style={{ minWidth: 190, maxWidth: 260 }}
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
            title="Assembled loads the selected .pc vehicle; System Parts filters to parts with triggers/lights/props/cams; All Parts merges every part in workspace"
          >
            <button
              type="button"
              className={`mechanical-ws-split-btn ${partScope === 'default' ? 'active' : ''}`}
              onClick={() => onChangePartScope('default')}
            >
              <span>Assembled</span>
            </button>
            <button
              type="button"
              className={`mechanical-ws-split-btn ${partScope === 'systems' ? 'active' : ''}`}
              onClick={() => onChangePartScope('systems')}
            >
              <span>System Parts</span>
            </button>
            <button
              type="button"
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
  onShowOnlySystemParts = null
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [showPartsDrawer, setShowPartsDrawer] = useState(false);
  const [partsQuery, setPartsQuery] = useState('');
  const [expanded, setExpanded] = useState({
    triggers: true,
    lights: true,
    props: true,
    cameras: true,
    glowMaps: false
  });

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
        <div className="mechanical-header-card">
          <div className="drivetrain-title-row">
            <span className="layout-badge">
              Systems:{' '}
              <strong>
                {(overview?.triggers?.length || 0) +
                  (overview?.lights?.length || 0) +
                  (overview?.props?.length || 0)}
              </strong>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {overview?.partSummaries?.length > 0 && (
                <button
                  type="button"
                  className={`structure-chip-btn ${showPartsDrawer || visiblePartsSet ? 'active' : ''}`}
                  onClick={() => setShowPartsDrawer((prev) => !prev)}
                  title="Show/Hide or Solo specific JBeam parts (both 3D mesh & systems)"
                >
                  Parts{visiblePartsSet ? ` (${visiblePartsSet.size})` : ''}
                </button>
              )}
              <button
                type="button"
                className="structure-mini-btn"
                onClick={toggleAll}
                title={isAnyExpanded ? 'Collapse all sections' : 'Expand all sections'}
              >
                {isAnyExpanded ? '−' : '+'}
              </button>
            </div>
          </div>

          {showPartsDrawer && overview?.partSummaries?.length > 0 && (
            <div className="mech-create-part-drawer" style={{ gap: 6 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                <button type="button" className="ws-filter-chip" onClick={() => onShowAllParts?.()}>
                  All ({overview.partSummaries.length})
                </button>
                <button
                  type="button"
                  className="ws-filter-chip"
                  onClick={() => onShowOnlySystemParts?.()}
                >
                  Systems Only
                </button>
                {soloPart && (
                  <button
                    type="button"
                    className="ws-filter-chip active"
                    onClick={() => onSoloPart?.(null)}
                  >
                    Exit Solo
                  </button>
                )}
              </div>
              <input
                type="text"
                className="mech-prop-input"
                value={partsQuery}
                onChange={(e) => setPartsQuery(e.target.value)}
                placeholder="Filter parts..."
                style={{ fontSize: 11, padding: '3px 6px' }}
              />
              <div
                style={{
                  maxHeight: 165,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2
                }}
              >
                {overview.partSummaries
                  .filter(
                    (ps) =>
                      !partsQuery.trim() ||
                      `${ps.partName} ${ps.label}`
                        .toLowerCase()
                        .includes(partsQuery.trim().toLowerCase())
                  )
                  .map((ps) => {
                    const checked = !visiblePartsSet || visiblePartsSet.has(ps.partName);
                    const isSolo = soloPart === ps.partName;
                    return (
                      <div
                        key={ps.partName}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          padding: '2px 4px',
                          borderRadius: 4,
                          fontSize: 11,
                          background: isSolo ? 'rgba(56, 189, 248, 0.14)' : 'transparent'
                        }}
                      >
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            cursor: 'pointer',
                            flex: 1,
                            minWidth: 0
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onTogglePartVisible?.(ps.partName)}
                          />
                          <span
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              color: checked ? '#e2e8f0' : '#64748b'
                            }}
                            title={`${ps.partName} (${ps.systemCount} systems, ${ps.flexCount} meshes)`}
                          >
                            {ps.partName}
                          </span>
                        </label>
                        <span style={{ fontSize: 10, color: '#64748b', flexShrink: 0 }}>
                          {ps.systemCount > 0 ? `${ps.systemCount}S` : `${ps.flexCount}M`}
                        </span>
                        <button
                          type="button"
                          className={`ws-filter-chip ${isSolo ? 'active' : ''}`}
                          style={{ padding: '1px 5px', fontSize: 10 }}
                          onClick={() => onSoloPart?.(isSolo ? null : ps.partName)}
                          title={isSolo ? 'Show all parts' : `Solo ${ps.partName}`}
                        >
                          {isSolo ? 'Soloed' : 'Solo'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>

        <div className="mechanical-search-box" style={{ position: 'relative' }}>
          <SearchIcon size={13} className="search-icon-muted" />
          <input
            type="text"
            placeholder="Filter triggers, lights, props, cams..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="mechanical-search-input"
          />
          {searchQuery && (
            <button type="button" className="search-clear-btn" onClick={() => setSearchQuery('')}>
              <CloseIcon size={10} />
            </button>
          )}
          <button
            type="button"
            className={`search-clear-btn ${activeFilter !== 'all' ? 'active' : ''}`}
            onClick={() => setShowFilterMenu((prev) => !prev)}
            title={`Filter category: ${activeFilter}`}
            style={{
              marginLeft: 2,
              color: activeFilter !== 'all' ? '#38bdf8' : undefined,
              background: activeFilter !== 'all' ? 'rgba(56, 189, 248, 0.14)' : undefined,
              borderRadius: 4,
              padding: '3px 5px'
            }}
          >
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
          </button>
          {showFilterMenu && (
            <div
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                marginTop: 4,
                zIndex: 60,
                minWidth: 168,
                background: '#1a1f27',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                borderRadius: 8,
                padding: 4,
                boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
                display: 'flex',
                flexDirection: 'column',
                gap: 2
              }}
            >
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
                  onClick={() => {
                    onChangeFilter?.(opt.id);
                    setShowFilterMenu(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '5px 8px',
                    borderRadius: 5,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 11,
                    textAlign: 'left',
                    background:
                      activeFilter === opt.id ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                    color: activeFilter === opt.id ? '#38bdf8' : '#cbd5e1'
                  }}
                >
                  <span>{opt.label}</span>
                  <span style={{ fontSize: 10, color: '#64748b' }}>{opt.count}</span>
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
              </div>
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
              </div>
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
  onJumpToCode = null
}) {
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
      <div className="assembly-ws-studio-tabs">
        <button
          type="button"
          className={`assembly-ws-studio-tab ${effectiveTab === 'animate' ? 'active' : ''}`}
          onClick={() => setSubTab('animate')}
        >
          <SlidersIcon size={12} />
          <span>Animate & Lights</span>
        </button>
        <button
          type="button"
          className={`assembly-ws-studio-tab ${effectiveTab === 'inspector' ? 'active' : ''}`}
          onClick={() => setSubTab('inspector')}
        >
          <InspectorIcon size={12} />
          <span>Inspector</span>
        </button>
      </div>

      <div className="assembly-ws-studio-body">
        {effectiveTab === 'animate' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* 1. Light Switchboard Accordion */}
            <div className="assembly-info-card" style={{ padding: '8px 10px' }}>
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {sectionsOpen.lights ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                  <div className="assembly-tuning-group-title" style={{ marginBottom: 0 }}>
                    LIGHTS & GLOWMAP SWITCHES
                  </div>
                </div>
                <button
                  type="button"
                  className="ws-filter-chip"
                  onClick={(e) => {
                    e.stopPropagation();
                    onResetLights?.();
                  }}
                >
                  All Off
                </button>
              </div>
              {sectionsOpen.lights && (
                <div className="systems-switch-grid">
                  {[
                    { id: 'ignition', label: 'Ignition' },
                    { id: 'drl', label: 'DRL' },
                    { id: 'lowbeam', label: 'Low Beam' },
                    { id: 'highbeam', label: 'High Beam' },
                    { id: 'fog', label: 'Fog' },
                    { id: 'brakelights', label: 'Brake' },
                    { id: 'reverse', label: 'Reverse' },
                    { id: 'signal_L', label: 'Left Signal' },
                    { id: 'signal_R', label: 'Right Signal' },
                    { id: 'hazard', label: 'Hazard' },
                    { id: 'lightbar', label: 'Lightbar' },
                    { id: 'interior', label: 'Interior' }
                  ].map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      className={`ws-filter-chip ${lightSwitches[sw.id] ? 'active' : ''}`}
                      onClick={() => onToggleLightSwitch?.(sw.id)}
                    >
                      {sw.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Openables Hinge Animation Accordion (Compact 1-line rows + weight-based animation) */}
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
                    OPENABLES ({overview?.openables?.length || 0})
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
              {sectionsOpen.openables &&
                (!overview?.openables || overview.openables.length === 0 ? (
                  <div className="tree-empty-hint" style={{ padding: '4px 0' }}>
                    No door, hood, or trunk parts detected in active JBeam set.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {overview.openables.map((op) => {
                      const pct = Math.round((openablesProgress[op.id] || 0) * 100);
                      return (
                        <div
                          key={op.id}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'minmax(0, 1.1fr) minmax(70px, 1fr) 34px 48px',
                            alignItems: 'center',
                            gap: 6,
                            padding: '3px 6px',
                            borderRadius: 6,
                            background: 'rgba(15, 23, 42, 0.35)',
                            border: '1px solid rgba(148, 163, 184, 0.1)'
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 11,
                                color: '#e2e8f0',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis'
                              }}
                              title={`${op.label} (~${op.massKg || 20} kg, ${op.animDurationMs || 800} ms)`}
                            >
                              {op.label}
                            </div>
                            <div style={{ fontSize: 9.5, color: '#64748b' }}>
                              {op.massKg || 20} kg
                            </div>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.02"
                            value={openablesProgress[op.id] || 0}
                            onChange={(e) =>
                              onSetOpenableProgress?.(op.id, parseFloat(e.target.value), false)
                            }
                            className="hydro-range-input"
                            style={{ margin: 0 }}
                          />
                          <span className="limit-tag" style={{ textAlign: 'right', fontSize: 10 }}>
                            {pct}%
                          </span>
                          <button
                            type="button"
                            className={`hydro-center-btn ${pct > 10 ? 'active' : ''}`}
                            style={{ padding: '2px 6px', fontSize: 10 }}
                            onClick={() => onSetOpenableProgress?.(op.id, pct > 10 ? 0 : 1, true)}
                          >
                            {pct > 10 ? 'Close' : 'Open'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
            </div>

            {/* 3. Props & Gauges Simulator Accordion */}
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
                    PROPS & GAUGES
                  </div>
                </div>
                <button
                  type="button"
                  className="ws-filter-chip"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangePropSim?.({
                      steering: 0,
                      rpm: 0,
                      wheelspeed: 0,
                      throttle: 0,
                      brake: 0,
                      clutch: 0,
                      parkingbrake: 0,
                      turnsignal: 0,
                      sunvisor: 0,
                      wiper: 0,
                      spin: 0
                    });
                  }}
                >
                  Reset
                </button>
              </div>
              {sectionsOpen.props && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <CompactSliderRow
                    label="Steering"
                    valueText={`${Math.round(propSim.steering || 0)}°`}
                    min={-450}
                    max={450}
                    step={5}
                    value={propSim.steering || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, steering: v })}
                  />
                  <CompactSliderRow
                    label="Tachometer"
                    valueText={`${Math.round(propSim.rpm || 0)} rpm`}
                    min={0}
                    max={8000}
                    step={100}
                    value={propSim.rpm || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, rpm: v })}
                  />
                  <CompactSliderRow
                    label="Speedometer"
                    valueText={`${Math.round((propSim.wheelspeed || 0) * 3.6)} km/h`}
                    min={0}
                    max={70}
                    step={1}
                    value={propSim.wheelspeed || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, wheelspeed: v })}
                  />
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '3px 6px',
                      borderRadius: 5,
                      background: 'rgba(15, 23, 42, 0.32)',
                      border: '1px solid rgba(148, 163, 184, 0.08)'
                    }}
                  >
                    <span style={{ fontSize: 11, color: '#cbd5e1' }}>Turn Signal Stalk</span>
                    <div style={{ display: 'flex', gap: 3 }}>
                      {[
                        { val: -1, label: 'Left' },
                        { val: 0, label: 'Off' },
                        { val: 1, label: 'Right' }
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          className={`ws-filter-chip ${(propSim.turnsignal || 0) === opt.val ? 'active' : ''}`}
                          style={{ padding: '1px 7px', fontSize: 10 }}
                          onClick={() => onChangePropSim?.({ ...propSim, turnsignal: opt.val })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <CompactSliderRow
                    label="Throttle"
                    valueText={`${Math.round((propSim.throttle || 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    value={propSim.throttle || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, throttle: v })}
                  />
                  <CompactSliderRow
                    label="Brake"
                    valueText={`${Math.round((propSim.brake || 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    value={propSim.brake || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, brake: v })}
                  />
                  <CompactSliderRow
                    label="Sunvisors"
                    valueText={`${Math.round((propSim.sunvisor || 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    value={propSim.sunvisor || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, sunvisor: v })}
                  />
                  <CompactSliderRow
                    label="Handbrake / Clutch"
                    valueText={`${Math.round((propSim.parkingbrake || 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    value={propSim.parkingbrake || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, parkingbrake: v, clutch: v })}
                  />
                  <CompactSliderRow
                    label="Wipers"
                    valueText={`${Math.round((propSim.wiper || 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    value={propSim.wiper || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, wiper: v })}
                  />
                  <CompactSliderRow
                    label="Beacons / Fans"
                    valueText={`${Math.round(propSim.spin || 0)}°`}
                    min={0}
                    max={360}
                    step={5}
                    value={propSim.spin || 0}
                    onChange={(v) => onChangePropSim?.({ ...propSim, spin: v })}
                  />
                </div>
              )}
            </div>

            {/* 4. Suspension Simulation Accordion (moved from Mechanical) */}
            <div className="assembly-info-card" style={{ padding: '8px 10px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  marginBottom: sectionsOpen.suspension ? 8 : 0
                }}
                onClick={() => toggleSection('suspension')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {sectionsOpen.suspension ? (
                    <ChevronDownIcon size={12} />
                  ) : (
                    <ChevronRightIcon size={12} />
                  )}
                  <div className="assembly-tuning-group-title" style={{ marginBottom: 0 }}>
                    SUSPENSION SIMULATION
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className={`ws-filter-chip ${suspensionSim.playing ? 'active' : ''}`}
                    onClick={() =>
                      onChangeSuspensionSim?.((prev) => ({ ...prev, playing: !prev.playing }))
                    }
                  >
                    {suspensionSim.playing ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    className="ws-filter-chip"
                    onClick={() =>
                      onChangeSuspensionSim?.((prev) => ({
                        ...prev,
                        playing: false,
                        steering: 0,
                        compression: 0
                      }))
                    }
                  >
                    Reset
                  </button>
                </div>
              </div>
              {sectionsOpen.suspension && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {[
                      { id: 'bounce', label: 'Bounce' },
                      { id: 'steer', label: 'Steer' },
                      { id: 'roll', label: 'Roll' },
                      { id: 'bump', label: 'Bump' }
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`ws-filter-chip ${suspensionSim.mode === m.id ? 'active' : ''}`}
                        onClick={() =>
                          onChangeSuspensionSim?.((prev) => ({
                            ...prev,
                            mode: m.id,
                            playing: true
                          }))
                        }
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <CompactSliderRow
                    label="Steering"
                    valueText={`${Math.round((suspensionSim.steering || 0) * 100)}%`}
                    min={-1}
                    max={1}
                    step={0.02}
                    value={suspensionSim.steering || 0}
                    onChange={(v) =>
                      onChangeSuspensionSim?.((prev) => ({ ...prev, playing: false, steering: v }))
                    }
                  />
                  <CompactSliderRow
                    label="Heave / Comp"
                    valueText={`${Math.round((suspensionSim.compression || 0) * 100)}%`}
                    min={-1}
                    max={1}
                    step={0.02}
                    value={suspensionSim.compression || 0}
                    onChange={(v) =>
                      onChangeSuspensionSim?.((prev) => ({
                        ...prev,
                        playing: false,
                        compression: v
                      }))
                    }
                  />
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
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
                Part:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{selectedItem.partName}</strong>
                {selectedItem.sectionName ? ` · [${selectedItem.sectionName}]` : ''}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {selectedItem.kind !== 'glowMap' && (
                  <button
                    type="button"
                    className="ws-filter-chip active"
                    onClick={() => onFocus3D?.(selectedItem)}
                  >
                    Focus 3D
                  </button>
                )}
                <button
                  type="button"
                  className="ws-filter-chip"
                  onClick={() => onJumpToCode?.(selectedItem)}
                >
                  Reveal Code
                </button>
                {selectedItem.__meta?.range && onDeleteSelectedItem && (
                  <button
                    type="button"
                    className="ws-filter-chip"
                    style={{
                      color: 'var(--status-danger)',
                      borderColor: 'rgba(224, 108, 117, 0.35)'
                    }}
                    onClick={() => onDeleteSelectedItem(selectedItem)}
                    title="Delete item from JBeam file"
                  >
                    <TrashIcon size={11} /> Delete
                  </button>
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
                  selectedItem.kind === 'prop') && (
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
                          !TRIGGER_ACTIONS.some((g) =>
                            g.actions.some((a) => a.id === selectedItem.actions[0].action)
                          ) && (
                            <option value={selectedItem.actions[0].action}>
                              {selectedItem.actions[0].action}
                            </option>
                          )}
                        <option value="">None (unlinked)</option>
                        {TRIGGER_ACTIONS.map((grp) => (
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
          </div>
        )}
      </div>
    </div>
  );
}
