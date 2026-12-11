import React from 'react';
import {
  MeshIcon,
  FilterIcon,
  WarningIcon,
  SlidersIcon,
  ReloadIcon,
  ChevronDownIcon,
  CloseIcon,
  EyeIcon,
  FileIcon
} from '../../../components/Icons.jsx';
import { getCrashGroupColor } from '../../jbeam/crashZonesParser.js';

export function ViewportHudDrawer({
  isMeshesTabActive,
  isHudOpen,
  setIsHudOpen,
  jbeamParts,
  isColorHudCollapsed,
  setIsColorHudCollapsed,
  hudActiveTab,
  setHudActiveTab,
  colorMode,
  setColorMode,
  activeHeatmap,
  setActiveHeatmap,
  heatmapStats,
  activeCrashGroup,
  setActiveCrashGroup,
  crashGroupType,
  setCrashGroupType,
  crashZones,
  hasActiveIsolation,
  hasActiveTypeFilter,
  isNormalClean,
  handleResetToNormal,
  clearAllIsolation,
  toggleHideUnhideAll,
  partsAndFlexbodiesData,
  typeFilters,
  setTypeFilters,
  detectedPhysics,
  showTorsionBars,
  setShowTorsionBars,
  showSlideNodes,
  setShowSlideNodes,
  toggleTypeFilter,
  soloTypeFilter,
  resetTypeFilterGroup,
  showAllTypes,
  vehicleCounts,
  explorerSearchQuery,
  setExplorerSearchQuery,
  filteredFileGroups,
  filteredFamilies,
  totalFilteredVariants,
  totalFilteredFlexbodies,
  isolatedPartKeys,
  soloFileGroupKey,
  soloFamilyKey,
  soloPartKey,
  hiddenFlexbodyNames,
  soloFlexbodyName,
  expandedFileGroupKeys,
  setExpandedFileGroupKeys,
  expandedFamilyKeys,
  setExpandedFamilyKeys,
  expandedPartKeys,
  setExpandedPartKeys,
  isPartVisible,
  toggleFileGroupVisibility,
  toggleSoloFileGroup,
  toggleExpandFileGroup,
  toggleFamilyVisibility,
  toggleSoloFamily,
  toggleExpandFamily,
  togglePartVisibility,
  toggleSoloPart,
  toggleFlexbodyVisibility,
  toggleSoloFlexbody,
  toggleExpandPart,
  highlightedSubmesh,
  onHighlightSubmesh,
  visualMeshManagerRef
}) {
  return (
    <>
      {!isMeshesTabActive &&
        isHudOpen &&
        jbeamParts &&
        Object.keys(jbeamParts).filter((k) => k !== '__meta').length > 0 &&
        (isColorHudCollapsed ? (
          <div
            className="heatmap-legend-hud collapsed"
            onClick={() => setIsColorHudCollapsed(false)}
            title="Click bar or Expand to open full HUD"
          >
            <div className="hud-collapsed-bar">
              <div className="hud-collapsed-tabs">
                {[
                  {
                    id: 'parts',
                    label: 'Parts',
                    icon: <MeshIcon size={11} />,
                    dot: hasActiveIsolation
                  },
                  {
                    id: 'type',
                    label: 'Type',
                    icon: <FilterIcon size={11} />,
                    dot: hasActiveTypeFilter || colorMode === 'type'
                  },
                  {
                    id: 'crash',
                    label: 'Crash',
                    icon: <WarningIcon size={11} />,
                    dot: Boolean(activeCrashGroup) || colorMode === 'crashZones'
                  },
                  {
                    id: 'heatmap',
                    label: activeHeatmap
                      ? activeHeatmap[0].toUpperCase() + activeHeatmap.slice(1)
                      : 'Heat',
                    icon: <SlidersIcon size={11} />,
                    dot: Boolean(activeHeatmap)
                  }
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`hud-collapsed-mini-tab ${hudActiveTab === t.id ? 'active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setHudActiveTab(t.id);
                      if (t.id === 'parts' && colorMode === 'default') setColorMode('part');
                      if (t.id === 'type' && colorMode === 'default') setColorMode('type');
                      if (t.id === 'crash') setColorMode('crashZones');
                      if (t.id === 'heatmap' && !activeHeatmap) setActiveHeatmap('mass');
                      setIsColorHudCollapsed(false);
                    }}
                    title={`Switch to ${t.label} and expand HUD`}
                  >
                    <span className="mini-tab-icon">{t.icon}</span>
                    <span>{t.label}</span>
                    {t.dot && <span className="tab-indicator-dot">•</span>}
                  </button>
                ))}
              </div>
              <div className="hud-collapsed-divider" />
              <div className="hud-collapsed-quick-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className={`hud-collapsed-action-btn ${hasActiveIsolation ? 'unhide-all' : 'hide-all'}`}
                  onClick={toggleHideUnhideAll}
                  title={
                    hasActiveIsolation
                      ? 'Unhide all parts & flexbodies'
                      : 'Hide all parts to isolate components'
                  }
                >
                  {hasActiveIsolation ? 'Unhide' : 'Hide All'}
                </button>
                {!isNormalClean && (
                  <button
                    type="button"
                    className="hud-collapsed-action-btn reset-btn"
                    onClick={handleResetToNormal}
                    title="Reset all filters, heatmaps, and isolations to Normal"
                  >
                    <ReloadIcon size={11} />
                    <span>Normal</span>
                  </button>
                )}
                <button
                  type="button"
                  className="hud-header-btn"
                  onClick={() => setIsColorHudCollapsed(false)}
                  title="Expand HUD"
                >
                  <ChevronDownIcon size={11} />
                </button>
                <button
                  type="button"
                  className="hud-header-btn close"
                  onClick={() => setIsHudOpen(false)}
                  title="Close HUD"
                >
                  <CloseIcon size={10} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`heatmap-legend-hud ${hudActiveTab === 'parts' ? 'explorer-hud' : ''}`}
            title="Viewport Controls HUD"
          >
            {/* Unique Toggle Tab Bar across all modes inside HUD */}
            <div className="unified-hud-tab-bar">
              <div className="unified-hud-tabs-group">
                <button
                  type="button"
                  className={`unified-hud-tab-btn ${hudActiveTab === 'parts' ? 'active' : ''}`}
                  onClick={() => {
                    setHudActiveTab('parts');
                    if (colorMode === 'default') setColorMode('part');
                  }}
                  title="Parts & Flexbodies Explorer"
                >
                  <MeshIcon size={11} />
                  <span>Parts</span>
                  {hasActiveIsolation && <span className="tab-indicator-dot">•</span>}
                </button>
                <button
                  type="button"
                  className={`unified-hud-tab-btn ${hudActiveTab === 'type' ? 'active' : ''}`}
                  onClick={() => {
                    setHudActiveTab('type');
                    if (colorMode === 'default') setColorMode('type');
                  }}
                  title="Physics Classification & Filters"
                >
                  <FilterIcon size={11} />
                  <span>Type</span>
                  {hasActiveTypeFilter && <span className="tab-indicator-dot">•</span>}
                </button>
                <button
                  type="button"
                  className={`unified-hud-tab-btn ${hudActiveTab === 'crash' ? 'active' : ''}`}
                  onClick={() => {
                    setHudActiveTab('crash');
                    setColorMode('crashZones');
                  }}
                  title="Crash & Detachment Zones"
                >
                  <WarningIcon size={11} />
                  <span>Crash</span>
                  {activeCrashGroup && <span className="tab-indicator-dot">•</span>}
                </button>
                <button
                  type="button"
                  className={`unified-hud-tab-btn ${hudActiveTab === 'heatmap' ? 'active' : ''}`}
                  onClick={() => {
                    setHudActiveTab('heatmap');
                    if (!activeHeatmap) setActiveHeatmap('mass');
                  }}
                  title="Physical Property Heatmaps"
                >
                  <SlidersIcon size={11} />
                  <span>Heat</span>
                  {activeHeatmap && <span className="tab-indicator-dot">•</span>}
                </button>
              </div>

              <div className="unified-hud-header-actions">
                <button
                  type="button"
                  className={`hud-reset-normal-btn ${isNormalClean ? 'is-normal' : ''}`}
                  onClick={handleResetToNormal}
                  title="Reset all filters, isolations, and heatmaps to Normal CAD creation view"
                >
                  <ReloadIcon size={11} />
                  <span>Normal</span>
                </button>
                <button
                  type="button"
                  className="hud-header-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsColorHudCollapsed(true);
                  }}
                  title="Collapse HUD to compact quick-action bar"
                >
                  —
                </button>
                <button
                  type="button"
                  className="hud-header-btn close"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsHudOpen(false);
                  }}
                  title="Close View Modes (keeps active filters/modes)"
                >
                  <CloseIcon size={10} />
                </button>
              </div>
            </div>

            {/* Active Isolation Filter Strip (shown across non-parts modes if isolation is active) */}
            {hasActiveIsolation && hudActiveTab !== 'parts' && (
              <div className="hud-isolation-active-strip">
                <span
                  className="isolation-strip-text"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <EyeIcon size={11} />
                  <span>Scoped to Isolated Component(s)</span>
                </span>
                <button
                  type="button"
                  className="isolation-strip-btn"
                  onClick={clearAllIsolation}
                  title="Clear isolation and view full vehicle"
                >
                  Unhide All
                </button>
              </div>
            )}

            {/* Type Classification & Interactive Filter Legend */}
            {hudActiveTab === 'type' && (
              <div className="type-legend-container">
                {/* Quick Reset All Action */}
                <div className="type-filter-global-bar">
                  <span className="text-muted" style={{ fontSize: 9 }}>
                    Click chip to toggle, click [S] to solo:
                  </span>
                  <button
                    type="button"
                    className="type-btn-all"
                    onClick={showAllTypes}
                    title="Restore all beam, node, and surface types"
                  >
                    Show All Types
                  </button>
                </div>

                {/* BEAMS Section */}
                <div className="type-legend-group">
                  <div className="type-legend-title-row">
                    <span className="type-legend-title">BEAMS</span>
                    <div className="type-legend-actions">
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => resetTypeFilterGroup('beams')}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('beams', '|SUPPORT')}
                        title="View only support beams"
                      >
                        Solo Support
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('beams', '|VIRTUAL')}
                        title="View only external mount connections"
                      >
                        Solo External
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('beams', '|HYDRO')}
                        title="View only hydro actuators"
                      >
                        Solo Hydro
                      </button>
                    </div>
                  </div>
                  <div className="type-legend-grid">
                    {[
                      { id: '|NORMAL', label: 'Normal', color: '#22c55e' },
                      { id: '|SUPPORT', label: 'Support', color: '#fbbf24' },
                      { id: '|HYDRO', label: 'Hydro', color: '#00e5ff' },
                      { id: '|BOUNDED', label: 'Bounded', color: '#d946ef' },
                      { id: '|ANISOTROPIC', label: 'Aniso', color: '#ff6b00' },
                      { id: '|PRESSURED', label: 'Pressure', color: '#818cf8' },
                      {
                        id: '|VIRTUAL',
                        label: 'External (-·-)',
                        color: '#c084fc',
                        hint: 'External dash-dot (-·-·-) beams colored by actual beam type'
                      }
                    ].map((b) => {
                      const isActive = typeFilters.beams?.[b.id] !== false;
                      const count = vehicleCounts.beamCounts?.[b.id] || 0;
                      return (
                        <div
                          key={b.id}
                          className={`type-interactive-chip ${isActive ? 'active' : 'inactive'}`}
                          onClick={() => toggleTypeFilter('beams', b.id)}
                          title={b.hint || `Toggle ${b.label} Beams (${count} in vehicle)`}
                        >
                          <span
                            className="color-dot"
                            style={{ backgroundColor: b.color, opacity: isActive ? 1 : 0.3 }}
                          />
                          <span className="type-chip-label">{b.label}</span>
                          <span className="type-chip-count">{count}</span>
                          <button
                            type="button"
                            className="type-chip-solo-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              soloTypeFilter('beams', b.id);
                            }}
                            title={`Solo ${b.label} beams only`}
                          >
                            S
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* NODES Section */}
                <div className="type-legend-group">
                  <div className="type-legend-title-row">
                    <span className="type-legend-title">NODES</span>
                    <div className="type-legend-actions">
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => resetTypeFilterGroup('nodes')}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('nodes', 'mount')}
                        title="View only engine/drivetrain mounts"
                      >
                        Solo Mounts
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('nodes', 'wheelHub')}
                        title="View only wheel hubs"
                      >
                        Solo Hubs
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('nodes', 'external')}
                        title="View only external anchor reference nodes"
                      >
                        Solo External
                      </button>
                    </div>
                  </div>
                  <div className="type-legend-grid">
                    {[
                      { id: 'collisionOnly', label: 'Collision', color: '#f8fafc' },
                      { id: 'selfCollision', label: 'Self-Coll', color: '#38bdf8' },
                      { id: 'nonCollidable', label: 'Non-Coll', color: '#64748b' },
                      { id: 'wheelHub', label: 'Wheel Hub', color: '#eab308' },
                      { id: 'mount', label: 'Mount', color: '#ef4444' },
                      { id: 'fixed', label: 'Fixed', color: '#ff0033' },
                      {
                        id: 'external',
                        label: 'External (◇)',
                        color: '#c084fc',
                        hint: 'External nodes (violet diamond cage ◇) colored by actual node type'
                      }
                    ].map((n) => {
                      const isActive = typeFilters.nodes?.[n.id] !== false;
                      const count = vehicleCounts.nodeCounts?.[n.id] || 0;
                      return (
                        <div
                          key={n.id}
                          className={`type-interactive-chip ${isActive ? 'active' : 'inactive'}`}
                          onClick={() => toggleTypeFilter('nodes', n.id)}
                          title={n.hint || `Toggle ${n.label} Nodes (${count} in vehicle)`}
                        >
                          <span
                            className="color-dot"
                            style={{ backgroundColor: n.color, opacity: isActive ? 1 : 0.3 }}
                          />
                          <span className="type-chip-label">{n.label}</span>
                          <span className="type-chip-count">{count}</span>
                          <button
                            type="button"
                            className="type-chip-solo-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              soloTypeFilter('nodes', n.id);
                            }}
                            title={`Solo ${n.label} nodes only`}
                          >
                            S
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* SURFACES Section */}
                <div className="type-legend-group">
                  <div className="type-legend-title-row">
                    <span className="type-legend-title">SURFACES (Tris & Quads)</span>
                    <div className="type-legend-actions">
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => resetTypeFilterGroup('surfaces')}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('surfaces', 'NONCOLLIDABLE')}
                        title="View only aerodynamic surfaces"
                      >
                        Solo Aero
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => soloTypeFilter('surfaces', 'NORMALTYPE')}
                        title="View only collision hull surfaces"
                      >
                        Solo Hull
                      </button>
                    </div>
                  </div>
                  <div className="type-legend-grid">
                    {[
                      { id: 'NORMALTYPE', label: 'Collision Hull', color: '#1e3a8a' },
                      { id: 'NONCOLLIDABLE', label: 'Aero Only', color: '#065f46' },
                      { id: 'PRESSURE', label: 'Pressure', color: '#881337' }
                    ].map((s) => {
                      const isActive = typeFilters.surfaces?.[s.id] !== false;
                      const count = vehicleCounts.surfaceCounts?.[s.id] || 0;
                      return (
                        <div
                          key={s.id}
                          className={`type-interactive-chip ${isActive ? 'active' : 'inactive'}`}
                          onClick={() => toggleTypeFilter('surfaces', s.id)}
                          title={`Toggle ${s.label} Surfaces (${count} in vehicle)`}
                        >
                          <span
                            className="color-dot"
                            style={{ backgroundColor: s.color, opacity: isActive ? 1 : 0.3 }}
                          />
                          <span className="type-chip-label">{s.label}</span>
                          <span className="type-chip-count">{count}</span>
                          <button
                            type="button"
                            className="type-chip-solo-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              soloTypeFilter('surfaces', s.id);
                            }}
                            title={`Solo ${s.label} surfaces only`}
                          >
                            S
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* KINEMATICS Section (Torsionbars, Rails, SlideNodes) */}
                <div className="type-legend-group">
                  <div className="type-legend-title-row">
                    <span className="type-legend-title">KINEMATICS (Mechanisms)</span>
                    <div className="type-legend-actions">
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => resetTypeFilterGroup('kinematics')}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => {
                          setShowTorsionBars(true);
                          soloTypeFilter('kinematics', 'torsionbars');
                        }}
                        title="Solo Torsionbars / Swaybars"
                      >
                        Solo Swaybars
                      </button>
                      <button
                        type="button"
                        className="type-action-btn"
                        onClick={() => {
                          setShowSlideNodes(true);
                          setTypeFilters((prev) => ({
                            ...prev,
                            kinematics: {
                              ...prev.kinematics,
                              torsionbars: false,
                              rails: true,
                              slideNodes: true
                            }
                          }));
                        }}
                        title="View Rails and SlideNodes together"
                      >
                        Rails & Slides
                      </button>
                    </div>
                  </div>
                  <div className="type-legend-grid">
                    {[
                      {
                        id: 'torsionbars',
                        label: 'Torsionbar',
                        color: '#2dd4bf',
                        count: detectedPhysics.torsionBarCount || 0,
                        hint: 'Teal-Mint swaybar & torque lever arms'
                      },
                      {
                        id: 'rails',
                        label: 'Rail',
                        color: '#3b82f6',
                        count: detectedPhysics.railCount || 0,
                        hint: 'Royal Cobalt square guide track & end-stops'
                      },
                      {
                        id: 'slideNodes',
                        label: 'SlideNode',
                        color: '#fb7185',
                        count: detectedPhysics.slideNodeCount || 0,
                        hint: 'Coral-Rose rail-aligned bearing carriage'
                      },
                      {
                        id: 'thrusters',
                        label: 'Thruster',
                        color: '#f43f5e',
                        count: detectedPhysics.thrusterCount || 0,
                        hint: 'Rose-Crimson nozzle cone & amber thrust plume'
                      },
                      {
                        id: 'couplers',
                        label: 'Coupler',
                        color: '#a855f7',
                        count: detectedPhysics.couplerCount || 0,
                        hint: 'Vivid Violet interlocking latch rings & radius halo'
                      },
                      {
                        id: 'props',
                        label: 'Prop Axis',
                        color: '#38bdf8',
                        count: detectedPhysics.propCount || 0,
                        hint: 'Sky-Cyan pivot anchor & rotation spindle'
                      },
                      {
                        id: 'lights',
                        label: 'Light Cone',
                        color: '#fde047',
                        count: detectedPhysics.lightCount || 0,
                        hint: 'Headlight/taillight emitter lens & aim frustum'
                      }
                    ].map((k) => {
                      const isActive = typeFilters.kinematics?.[k.id] !== false;
                      return (
                        <div
                          key={k.id}
                          className={`type-interactive-chip ${isActive ? 'active' : 'inactive'}`}
                          onClick={() => {
                            if (k.id === 'torsionbars' && !showTorsionBars)
                              setShowTorsionBars(true);
                            if ((k.id === 'rails' || k.id === 'slideNodes') && !showSlideNodes)
                              setShowSlideNodes(true);
                            toggleTypeFilter('kinematics', k.id);
                          }}
                          title={`${k.hint} (${k.count} in vehicle)`}
                        >
                          <span
                            className="color-dot"
                            style={{ backgroundColor: k.color, opacity: isActive ? 1 : 0.3 }}
                          />
                          <span className="type-chip-label">{k.label}</span>
                          <span className="type-chip-count">{k.count}</span>
                          <button
                            type="button"
                            className="type-chip-solo-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (k.id === 'torsionbars') setShowTorsionBars(true);
                              if (k.id === 'rails' || k.id === 'slideNodes')
                                setShowSlideNodes(true);
                              soloTypeFilter('kinematics', k.id);
                            }}
                            title={`Solo ${k.label} only`}
                          >
                            S
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Physical Property Heatmaps Content */}
            {hudActiveTab === 'heatmap' && (
              <div className="heatmap-hud-container">
                {/* Heatmap Type Sub-Selector Chips */}
                <div className="heatmap-selector-chips">
                  {[
                    { id: 'mass', label: 'Mass', color: '#ff9800' },
                    { id: 'stiffness', label: 'Stiffness', color: '#22c55e' },
                    { id: 'deform', label: 'Deform', color: '#eab308' },
                    { id: 'strength', label: 'Strength', color: '#ef4444' }
                  ].map((hm) => (
                    <button
                      key={hm.id}
                      type="button"
                      className={`heatmap-chip-btn ${activeHeatmap === hm.id ? 'active' : ''}`}
                      onClick={() => setActiveHeatmap(hm.id)}
                    >
                      <span className="color-dot" style={{ backgroundColor: hm.color }} />
                      <span>{hm.label}</span>
                    </button>
                  ))}
                  {activeHeatmap && (
                    <button
                      type="button"
                      className="heatmap-chip-btn off-btn"
                      onClick={() => setActiveHeatmap(null)}
                      title="Turn off heatmap"
                    >
                      Off
                    </button>
                  )}
                </div>

                {activeHeatmap ? (
                  <>
                    <div className={`heatmap-hud-bar ${activeHeatmap}`} />
                    <div className="heatmap-hud-labels">
                      {activeHeatmap === 'mass' && (
                        <>
                          <span>{heatmapStats.mass.min}</span>
                          <span>{heatmapStats.mass.mid}</span>
                          <span>{heatmapStats.mass.max}</span>
                        </>
                      )}
                      {activeHeatmap === 'stiffness' && (
                        <>
                          <span>{heatmapStats.stiffness.min}</span>
                          <span>{heatmapStats.stiffness.mid}</span>
                          <span>{heatmapStats.stiffness.max}</span>
                        </>
                      )}
                      {activeHeatmap === 'deform' && (
                        <>
                          <span style={{ color: '#ff5252' }}>
                            {heatmapStats.deform.min} (Crush)
                          </span>
                          <span style={{ color: '#ffd600' }}>{heatmapStats.deform.mid}</span>
                          <span style={{ color: '#00e5ff' }}>
                            {heatmapStats.deform.max} (Rigid)
                          </span>
                        </>
                      )}
                      {activeHeatmap === 'strength' && (
                        <>
                          <span style={{ color: '#ff1744' }}>
                            {heatmapStats.strength.min} (Weak/Clip)
                          </span>
                          <span style={{ color: '#ffd600' }}>{heatmapStats.strength.mid}</span>
                          <span style={{ color: '#00e5ff' }}>
                            {heatmapStats.strength.max} (High/Infinite)
                          </span>
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="heatmap-empty-prompt">
                    Select a physical property above to visualize weight or structural gradients on
                    3D elements.
                  </div>
                )}
              </div>
            )}

            {hudActiveTab === 'crash' && (
              <div
                className="crash-zones-hud-container"
                style={{ maxHeight: 340, overflowY: 'auto' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6
                  }}
                >
                  <span className="text-muted" style={{ fontSize: 9 }}>
                    {crashZones.allBreakGroupNames.length} Break /{' '}
                    {crashZones.allDeformGroupNames.length} Deform Groups
                  </span>
                  {activeCrashGroup && (
                    <button
                      type="button"
                      className="type-btn-all"
                      onClick={() => setActiveCrashGroup(null)}
                      title="Clear solo filter"
                      style={{
                        fontSize: 9,
                        padding: '2px 6px',
                        background: 'rgba(255,255,255,0.08)',
                        borderRadius: 3
                      }}
                    >
                      Show All
                    </button>
                  )}
                </div>

                {/* Sub-filter tabs: All, Break Only, Deform Only */}
                <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                  {[
                    { id: 'all', label: 'All Zones' },
                    { id: 'breakGroup', label: `Break (${crashZones.allBreakGroupNames.length})` },
                    {
                      id: 'deformGroup',
                      label: `Deform (${crashZones.allDeformGroupNames.length})`
                    }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`color-chip-btn ${crashGroupType === tab.id ? 'active' : ''}`}
                      style={{ fontSize: 9, padding: '2px 6px' }}
                      onClick={() => {
                        setCrashGroupType(tab.id);
                        if (activeCrashGroup) {
                          const inBreak = crashZones.allBreakGroupNames.includes(activeCrashGroup);
                          const inDeform =
                            crashZones.allDeformGroupNames.includes(activeCrashGroup);
                          if (tab.id === 'breakGroup' && !inBreak) setActiveCrashGroup(null);
                          if (tab.id === 'deformGroup' && !inDeform) setActiveCrashGroup(null);
                        }
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Group list */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {(() => {
                    const items = [];
                    if (crashGroupType === 'all' || crashGroupType === 'breakGroup') {
                      for (const bgName of crashZones.allBreakGroupNames) {
                        const bgData = crashZones.breakGroups[bgName];
                        items.push({
                          name: bgName,
                          type: 'breakGroup',
                          color: getCrashGroupColor(bgName),
                          beamCount: bgData.beams.length,
                          flexbodies: []
                        });
                      }
                    }
                    if (crashGroupType === 'all' || crashGroupType === 'deformGroup') {
                      for (const dgName of crashZones.allDeformGroupNames) {
                        const dgData = crashZones.deformGroups[dgName];
                        items.push({
                          name: dgName,
                          type: 'deformGroup',
                          color: getCrashGroupColor(dgName),
                          beamCount: dgData.beams.length,
                          flexbodies: dgData.flexbodies || []
                        });
                      }
                    }

                    if (items.length === 0) {
                      return (
                        <div
                          style={{
                            fontSize: 10,
                            color: 'var(--text-muted)',
                            fontStyle: 'italic',
                            padding: 4
                          }}
                        >
                          No {crashGroupType !== 'all' ? crashGroupType : 'crash'} groups defined in
                          current part(s).
                        </div>
                      );
                    }

                    return items.map((item) => {
                      const isSolo = activeCrashGroup === item.name;
                      return (
                        <div
                          key={`${item.type}_${item.name}`}
                          onClick={() => setActiveCrashGroup(isSolo ? null : item.name)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '4px 6px',
                            borderRadius: 4,
                            cursor: 'pointer',
                            background: isSolo
                              ? 'rgba(255,255,255,0.15)'
                              : 'rgba(255,255,255,0.03)',
                            border: isSolo ? `1px solid ${item.color}` : '1px solid transparent'
                          }}
                          title={`Click to ${isSolo ? 'unsolo' : 'solo'} ${item.name}`}
                        >
                          <div
                            style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}
                          >
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                backgroundColor: item.color,
                                flexShrink: 0
                              }}
                            />
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 600,
                                color: '#f1f5f9',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {item.name}
                            </span>
                          </div>
                          <div
                            style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                          >
                            <span
                              style={{
                                fontSize: 8.5,
                                padding: '1px 4px',
                                borderRadius: 3,
                                backgroundColor:
                                  item.type === 'breakGroup'
                                    ? 'rgba(244,63,94,0.2)'
                                    : 'rgba(14,165,233,0.2)',
                                color: item.type === 'breakGroup' ? '#fda4af' : '#7dd3fc',
                                fontWeight: 600
                              }}
                            >
                              {item.type === 'breakGroup' ? 'BREAK' : 'DEFORM'}
                            </span>
                            <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                              {item.beamCount}b
                            </span>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            )}

            {hudActiveTab === 'parts' && (
              <div className="explorer-hud-container">
                {/* Search & Global Actions Bar */}
                <div className="explorer-search-bar">
                  <input
                    type="text"
                    className="explorer-search-input"
                    placeholder="Filter parts or submeshes..."
                    value={explorerSearchQuery}
                    onChange={(e) => setExplorerSearchQuery(e.target.value)}
                  />
                  {explorerSearchQuery && (
                    <button
                      type="button"
                      className="explorer-search-clear"
                      onClick={() => setExplorerSearchQuery('')}
                      title="Clear filter"
                    >
                      <CloseIcon size={10} />
                    </button>
                  )}
                </div>

                {/* Status and Action Buttons */}
                <div className="explorer-quick-actions-bar">
                  <span className="explorer-summary-text">
                    {filteredFileGroups.length > 1 ? `${filteredFileGroups.length} Files • ` : ''}
                    {filteredFamilies.length} Families • {totalFilteredVariants} Configs •{' '}
                    {totalFilteredFlexbodies} Meshes
                    {hasActiveIsolation && <span className="explorer-isolation-tag">Isolated</span>}
                  </span>
                  <div className="explorer-action-buttons">
                    <button
                      type="button"
                      className={`explorer-action-btn ${hasActiveIsolation ? 'unhide-all' : 'hide-all'}`}
                      onClick={toggleHideUnhideAll}
                      title={
                        hasActiveIsolation
                          ? 'Unhide all parts and flexbodies'
                          : 'Hide all parts to isolate specific components'
                      }
                    >
                      {hasActiveIsolation ? 'Unhide All' : 'Hide All'}
                    </button>
                    <button
                      type="button"
                      className="explorer-action-btn"
                      onClick={() => {
                        const allExp =
                          expandedFamilyKeys.size >= (partsAndFlexbodiesData.families?.length || 0);
                        if (allExp) {
                          setExpandedFileGroupKeys(new Set());
                          setExpandedFamilyKeys(new Set());
                          setExpandedPartKeys(new Set());
                        } else {
                          setExpandedFileGroupKeys(
                            new Set((partsAndFlexbodiesData.fileGroups || []).map((fg) => fg.key))
                          );
                          setExpandedFamilyKeys(
                            new Set((partsAndFlexbodiesData.families || []).map((f) => f.key))
                          );
                          setExpandedPartKeys(
                            new Set((partsAndFlexbodiesData.parts || []).map((p) => p.key))
                          );
                        }
                      }}
                      title={
                        expandedFamilyKeys.size >= (partsAndFlexbodiesData.families?.length || 0)
                          ? 'Collapse all groups'
                          : 'Expand all groups'
                      }
                    >
                      {expandedFamilyKeys.size >= (partsAndFlexbodiesData.families?.length || 0)
                        ? 'Collapse'
                        : 'Expand'}
                    </button>
                  </div>
                </div>

                {/* 3/4-Level Explorer Tree: [File/Tab in Multi-Part] -> Family -> Variant Config -> Flexbody Submesh */}
                <div className="explorer-tree-scrollable">
                  {filteredFamilies.length === 0 ? (
                    <div className="explorer-empty-filter">
                      No parts or submeshes matching "{explorerSearchQuery}"
                    </div>
                  ) : (
                    (() => {
                      const hasMultiFileGroups =
                        (partsAndFlexbodiesData?.fileGroups?.length || 0) > 1;
                      const renderFamilyGroup = (family) => {
                        const isFamilyExpanded =
                          expandedFamilyKeys.has(family.key) || Boolean(explorerSearchQuery);
                        const isFamilySolo = soloFamilyKey === family.key;
                        const isFamilyHidden = family.variants.every((v) =>
                          isolatedPartKeys.has(v.key)
                        );
                        const displayFamName = family.name || family.key;

                        return (
                          <div
                            key={family.key}
                            className={`explorer-family-group ${isFamilyHidden ? 'is-hidden' : ''} ${isFamilySolo ? 'is-solo' : ''}`}
                          >
                            {/* Level 1: Component Family Row */}
                            <div
                              className="explorer-family-row"
                              onClick={() => toggleExpandFamily(family.key)}
                              title={`Family: ${displayFamName} (${family.variants.length} config${family.variants.length > 1 ? 's' : ''}, ${family.totalNodes} nodes, ${family.totalBeams} beams)`}
                            >
                              <span
                                className={`explorer-caret ${isFamilyExpanded ? 'expanded' : ''}`}
                              >
                                <ChevronDownIcon size={11} />
                              </span>
                              <span
                                className="explorer-family-swatch"
                                style={{ backgroundColor: family.color }}
                              />
                              <span className="explorer-family-name">{displayFamName}</span>
                              <span className="explorer-family-configs-badge">
                                {family.variants.length} config
                                {family.variants.length > 1 ? 's' : ''}
                              </span>
                              <div className="explorer-part-badges">
                                <span className="explorer-mini-badge nodes-badge">
                                  {family.totalNodes}n
                                </span>
                                <span className="explorer-mini-badge beams-badge">
                                  {family.totalBeams}b
                                </span>
                                {family.totalFlexbodies > 0 && (
                                  <span className="explorer-mini-badge meshes-badge">
                                    {family.totalFlexbodies}m
                                  </span>
                                )}
                              </div>
                              <div
                                className="explorer-row-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className={`explorer-icon-btn eye-btn ${isFamilyHidden ? 'hidden' : 'visible'}`}
                                  onClick={() => toggleFamilyVisibility(family.key)}
                                  title={
                                    isFamilyHidden
                                      ? `Show all in ${family.key}`
                                      : `Hide all in ${family.key}`
                                  }
                                >
                                  <EyeIcon size={11} />
                                </button>
                                <button
                                  type="button"
                                  className={`explorer-icon-btn solo-btn ${isFamilySolo ? 'active' : ''}`}
                                  onClick={() => toggleSoloFamily(family.key)}
                                  title={
                                    isFamilySolo
                                      ? `Unsolo ${family.key}`
                                      : `Solo family ${family.key}`
                                  }
                                >
                                  S
                                </button>
                              </div>
                            </div>

                            {/* Level 2: Part Config Variants */}
                            {isFamilyExpanded && (
                              <div className="explorer-family-children">
                                {family.variants.map((part) => {
                                  const isPartExpanded =
                                    expandedPartKeys.has(part.key) || Boolean(explorerSearchQuery);
                                  const isPartHidden =
                                    isFamilyHidden || isolatedPartKeys.has(part.key);
                                  const isPartSolo = soloPartKey === part.key;
                                  const flexbodies = part.flexbodies || [];

                                  return (
                                    <div
                                      key={part.key}
                                      className={`explorer-part-group ${isPartHidden ? 'is-hidden' : ''} ${isPartSolo ? 'is-solo' : ''}`}
                                    >
                                      {/* Level 2: Config Variant Row */}
                                      <div
                                        className="explorer-part-row"
                                        onClick={() =>
                                          flexbodies.length > 0 && toggleExpandPart(part.key)
                                        }
                                        title={`${part.key} (${part.nodeCount} nodes, ${part.beamCount} beams, ${flexbodies.length} submeshes)`}
                                      >
                                        {flexbodies.length > 0 ? (
                                          <span
                                            className={`explorer-caret ${isPartExpanded ? 'expanded' : ''}`}
                                          >
                                            <ChevronDownIcon size={10} />
                                          </span>
                                        ) : (
                                          <span className="explorer-tree-bullet">•</span>
                                        )}
                                        <span
                                          className="explorer-part-swatch"
                                          style={{ backgroundColor: part.color }}
                                        />
                                        <span className="explorer-part-name">{part.key}</span>
                                        <div className="explorer-part-badges">
                                          <span className="explorer-mini-badge nodes-badge">
                                            {part.nodeCount}n
                                          </span>
                                          <span className="explorer-mini-badge beams-badge">
                                            {part.beamCount}b
                                          </span>
                                          {flexbodies.length > 0 && (
                                            <span className="explorer-mini-badge meshes-badge">
                                              {flexbodies.length}m
                                            </span>
                                          )}
                                        </div>
                                        <div
                                          className="explorer-row-actions"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <button
                                            type="button"
                                            className={`explorer-icon-btn eye-btn ${isPartHidden ? 'hidden' : 'visible'}`}
                                            onClick={() => togglePartVisibility(part.key)}
                                            title={
                                              isPartHidden ? `Show ${part.key}` : `Hide ${part.key}`
                                            }
                                          >
                                            <EyeIcon size={10} />
                                          </button>
                                          <button
                                            type="button"
                                            className={`explorer-icon-btn solo-btn ${isPartSolo ? 'active' : ''}`}
                                            onClick={() => toggleSoloPart(part.key)}
                                            title={
                                              isPartSolo ? `Unsolo ${part.key}` : `Solo ${part.key}`
                                            }
                                          >
                                            S
                                          </button>
                                        </div>
                                      </div>

                                      {/* Level 3: Bound Flexbody Submeshes */}
                                      {isPartExpanded && flexbodies.length > 0 && (
                                        <div className="explorer-flexbody-children">
                                          {flexbodies.map((fb) => {
                                            const fbName = typeof fb === 'string' ? fb : fb.name;
                                            const fbColor =
                                              (typeof fb === 'object' && fb.color) || part.color;
                                            const isFbHidden =
                                              isPartHidden || hiddenFlexbodyNames.has(fbName);
                                            const isFbSolo = soloFlexbodyName === fbName;

                                            return (
                                              <div
                                                key={fbName}
                                                className={`explorer-flexbody-row ${isFbHidden ? 'is-hidden' : ''} ${isFbSolo ? 'is-solo' : ''}`}
                                                onMouseEnter={() => {
                                                  if (visualMeshManagerRef.current) {
                                                    visualMeshManagerRef.current.highlightSubmesh(
                                                      fbName
                                                    );
                                                  }
                                                }}
                                                onMouseLeave={() => {
                                                  if (visualMeshManagerRef.current) {
                                                    visualMeshManagerRef.current.highlightSubmesh(
                                                      null
                                                    );
                                                  }
                                                }}
                                                title={`Flexbody Mesh: ${fbName}${fb.triangles ? ` (${fb.triangles.toLocaleString()} triangles)` : ''}`}
                                              >
                                                <span className="explorer-tree-line" />
                                                <span
                                                  className="explorer-flexbody-dot"
                                                  style={{ backgroundColor: fbColor }}
                                                />
                                                <span className="explorer-flexbody-name">
                                                  {fbName}
                                                </span>
                                                {fb.triangles > 0 && (
                                                  <span className="explorer-mini-badge tris-badge">
                                                    {fb.triangles > 999
                                                      ? `${(fb.triangles / 1000).toFixed(1)}k`
                                                      : fb.triangles}{' '}
                                                    △
                                                  </span>
                                                )}
                                                <div className="explorer-row-actions">
                                                  <button
                                                    type="button"
                                                    className={`explorer-icon-btn eye-btn ${isFbHidden ? 'hidden' : 'visible'}`}
                                                    onClick={() => toggleFlexbodyVisibility(fbName)}
                                                    title={
                                                      isFbHidden
                                                        ? `Show ${fbName}`
                                                        : `Hide ${fbName}`
                                                    }
                                                  >
                                                    <EyeIcon size={9} />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    className={`explorer-icon-btn solo-btn ${isFbSolo ? 'active' : ''}`}
                                                    onClick={() => toggleSoloFlexbody(fbName)}
                                                    title={
                                                      isFbSolo
                                                        ? `Unsolo ${fbName}`
                                                        : `Solo ${fbName}`
                                                    }
                                                  >
                                                    S
                                                  </button>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      };

                      if (!hasMultiFileGroups) {
                        return filteredFamilies.map(renderFamilyGroup);
                      }

                      return filteredFileGroups.map((fg) => {
                        const isFileExpanded =
                          expandedFileGroupKeys.has(fg.key) || Boolean(explorerSearchQuery);
                        const isFileSolo = soloFileGroupKey === fg.key;
                        const isFileHidden = fg.partKeys.every((pk) => isolatedPartKeys.has(pk));

                        return (
                          <div
                            key={fg.key}
                            className={`explorer-file-group ${isFileHidden ? 'is-hidden' : ''} ${isFileSolo ? 'is-solo' : ''}`}
                          >
                            {/* Level 0: File / Tab Group Row (Multi-Part View) */}
                            <div
                              className="explorer-file-row"
                              onClick={() => toggleExpandFileGroup(fg.key)}
                              title={`File: ${fg.title} (${fg.families.length} families, ${fg.totalNodes} nodes, ${fg.totalBeams} beams)`}
                            >
                              <span
                                className={`explorer-caret ${isFileExpanded ? 'expanded' : ''}`}
                              >
                                <ChevronDownIcon size={11} />
                              </span>
                              <span className="explorer-file-icon" style={{ color: fg.color }}>
                                <FileIcon size={12} />
                              </span>
                              <span className="explorer-file-name">{fg.key}</span>
                              <span className="explorer-family-configs-badge">
                                {fg.families.length} {fg.families.length === 1 ? 'part' : 'parts'}
                              </span>
                              <div className="explorer-part-badges">
                                <span className="explorer-mini-badge nodes-badge">
                                  {fg.totalNodes}n
                                </span>
                                <span className="explorer-mini-badge beams-badge">
                                  {fg.totalBeams}b
                                </span>
                              </div>
                              <div
                                className="explorer-row-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className={`explorer-icon-btn eye-btn ${isFileHidden ? 'hidden' : 'visible'}`}
                                  onClick={() => toggleFileGroupVisibility(fg.key)}
                                  title={
                                    isFileHidden
                                      ? `Show all parts in ${fg.key}`
                                      : `Hide all parts in ${fg.key}`
                                  }
                                >
                                  <EyeIcon size={11} />
                                </button>
                                <button
                                  type="button"
                                  className={`explorer-icon-btn solo-btn ${isFileSolo ? 'active' : ''}`}
                                  onClick={() => toggleSoloFileGroup(fg.key)}
                                  title={isFileSolo ? `Unsolo ${fg.key}` : `Solo file ${fg.key}`}
                                >
                                  S
                                </button>
                              </div>
                            </div>

                            {isFileExpanded && (
                              <div className="explorer-file-children">
                                {fg.families.map(renderFamilyGroup)}
                              </div>
                            )}
                          </div>
                        );
                      });
                    })()
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
    </>
  );
}
