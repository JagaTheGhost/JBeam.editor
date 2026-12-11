/**
 * JBeam Studio - Mechanical System Tree
 * Displays the hierarchical topology of powertrain devices, steering hydros,
 * suspension kinematics, brakes/wheels, engine mounts, energy storage, and variables
 * with search, scope switching, and live 3D hover highlighting.
 */

import React, { useState, useMemo } from 'react';
import {
  EngineIcon,
  GearboxIcon,
  DifferentialIcon,
  ShaftIcon,
  CouplingIcon,
  TurboIcon,
  SearchIcon,
  LayersIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  FocusIcon,
  WheelIcon,
  SlidersIcon,
  CloseIcon,
  CodeIcon,
  WarningIcon
} from '../../components/Icons.jsx';
import CustomSelect from '../../components/CustomSelect.jsx';

function getCategoryIcon(category, size = 14) {
  switch (category) {
    case 'engine':
      return <EngineIcon size={size} />;
    case 'gearbox':
      return <GearboxIcon size={size} />;
    case 'differential':
      return <DifferentialIcon size={size} />;
    case 'coupling':
      return <CouplingIcon size={size} />;
    case 'accessory':
      return <TurboIcon size={size} />;
    default:
      return <ShaftIcon size={size} />;
  }
}

export function MechanicalTree({
  overview,
  selectedItemId,
  selectedCategory, // 'device' | 'part' | 'suspPart' | 'hydro' | 'suspension' | 'brakes' | 'mount' | 'energy'
  onSelectItem,
  centerView = 'powertrain', // 'powertrain' | 'suspension'
  variantSlots = [],
  onSelectSlotVariant = null,
  onCreateMechPart = null,
  onFocus3D = null,
  onJumpToCode = null,
  onHoverItem = null
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [domainFilter, setDomainFilter] = useState('auto'); // 'auto' | 'all' | 'powertrain' | 'suspension'
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [axleFilter, setAxleFilter] = useState('all'); // 'all' | 'front' | 'rear'
  const [showVariants, setShowVariants] = useState(false);
  const [expandedSections, setExpandedSections] = useState({
    powertrain: true,
    ptParts: true,
    suspParts: true,
    hydros: true,
    suspension: true,
    brakes: true,
    mounts: true,
    energy: false,
    aniso: false
  });

  const isAnyExpanded = Object.values(expandedSections).some(Boolean);

  const effectiveDomain =
    domainFilter === 'auto'
      ? centerView === 'suspension'
        ? 'suspension'
        : centerView === 'powertrain'
          ? 'powertrain'
          : 'all'
      : domainFilter;
  const showPtSections = effectiveDomain === 'all' || effectiveDomain === 'powertrain';
  const showSuspSections = effectiveDomain === 'all' || effectiveDomain === 'suspension';

  const toggleSection = (sectionKey) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey]
    }));
  };

  const setAllExpanded = (expanded) => {
    setExpandedSections({
      powertrain: expanded,
      ptParts: expanded,
      suspParts: expanded,
      hydros: expanded,
      suspension: expanded,
      brakes: expanded,
      mounts: expanded,
      energy: expanded,
      aniso: expanded
    });
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredDevices = useMemo(() => {
    const list = overview?.devicesList || [];
    if (!q) return list;
    return list.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.type.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.partName && d.partName.toLowerCase().includes(q))
    );
  }, [overview, q]);

  const issueDeviceSet = useMemo(() => {
    const set = new Set();
    for (const iss of overview?.powertrainIssues || []) {
      if (iss.severity === 'error' && iss.device) set.add(iss.device);
    }
    return set;
  }, [overview]);

  const filteredPtParts = useMemo(() => {
    const list = overview?.powertrainPartsList || [];
    if (!q) return list;
    return list.filter(
      (p) =>
        p.partName.toLowerCase().includes(q) ||
        (p.slotType && p.slotType.toLowerCase().includes(q)) ||
        (p.modifiedSections || []).some((s) => s.toLowerCase().includes(q))
    );
  }, [overview, q]);

  const filteredSuspParts = useMemo(() => {
    let list = overview?.suspensionPartsList || [];
    if (axleFilter !== 'all') {
      list = list.filter((p) => p.axle === axleFilter);
    }
    if (!q) return list;
    return list.filter(
      (p) =>
        p.partName.toLowerCase().includes(q) || (p.slotType && p.slotType.toLowerCase().includes(q))
    );
  }, [overview, q, axleFilter]);

  const filteredHydros = useMemo(() => {
    const list = overview?.hydrosList || [];
    if (!q) return list;
    return list.filter(
      (h) =>
        h.beamName.toLowerCase().includes(q) ||
        h.id1.toLowerCase().includes(q) ||
        h.id2.toLowerCase().includes(q)
    );
  }, [overview, q]);

  const filteredSuspension = useMemo(() => {
    let list = overview?.suspensionList || [];
    if (axleFilter !== 'all') {
      list = list.filter((s) => s.axle === axleFilter);
    }
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.subType.toLowerCase().includes(q) ||
        (s.id1 && s.id1.toLowerCase().includes(q)) ||
        (s.id2 && s.id2.toLowerCase().includes(q))
    );
  }, [overview, q, axleFilter]);

  const filteredAniso = useMemo(() => {
    const list = overview?.anisoBeamsList || [];
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.id1 && s.id1.toLowerCase().includes(q)) ||
        (s.id2 && s.id2.toLowerCase().includes(q))
    );
  }, [overview, q]);

  const filteredBrakes = useMemo(() => {
    const list = overview?.brakesList || [];
    if (!q) return list;
    return list.filter(
      (b) =>
        b.name.toLowerCase().includes(q) || (b.partName && b.partName.toLowerCase().includes(q))
    );
  }, [overview, q]);

  const filteredMounts = useMemo(() => {
    const list = overview?.mountsList || [];
    if (!q) return list;
    return list.filter(
      (m) =>
        (m.breakGroup && m.breakGroup.toLowerCase().includes(q)) ||
        (m.engineGroup && m.engineGroup.toLowerCase().includes(q)) ||
        m.id1.toLowerCase().includes(q) ||
        m.id2.toLowerCase().includes(q)
    );
  }, [overview, q]);

  const filteredEnergy = useMemo(() => {
    const list = overview?.energyList || [];
    if (!q) return list;
    return list.filter((e) => e.name.toLowerCase().includes(q) || e.type.toLowerCase().includes(q));
  }, [overview, q]);

  const emitHover = (cat, item) => {
    if (onHoverItem) onHoverItem(cat, item);
  };

  return (
    <div className="mechanical-tree-container" onMouseLeave={() => emitHover(null, null)}>
      {/* Mechanical Header & Actions */}
      <div className="mechanical-header-card">
        <div className="drivetrain-title-row">
          <span className="count-badge" style={{ marginLeft: 0 }}>
            <strong>{overview?.totalDevices || 0}</strong> Devices
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            {variantSlots.length > 0 && onSelectSlotVariant && (
              <button
                type="button"
                className={`structure-chip-btn ${showVariants ? 'active' : ''}`}
                onClick={() => setShowVariants((prev) => !prev)}
                title="Switch active .jbeam mechanical part variants (independent of .pc)"
              >
                Parts ({variantSlots.length})
              </button>
            )}
            <button
              type="button"
              className="structure-mini-btn"
              onClick={() => setAllExpanded(!isAnyExpanded)}
              title={
                isAnyExpanded
                  ? 'Collapse all mechanical sections'
                  : 'Expand all mechanical sections'
              }
              aria-label={isAnyExpanded ? 'Collapse all sections' : 'Expand all sections'}
            >
              {isAnyExpanded ? '−' : '+'}
            </button>
          </div>
        </div>

        {/* Independent Workspace Mechanical Slot Variant Switcher */}
        {showVariants && variantSlots.length > 0 && onSelectSlotVariant && (
          <div className="mech-variant-switcher">
            {variantSlots.map((vs) => (
              <div key={vs.slotName} className="mech-variant-row">
                <span className="mech-variant-label" title={vs.slotName}>
                  {vs.description || vs.slotName}
                </span>
                <CustomSelect
                  style={{ flex: 1, minWidth: 0 }}
                  value={vs.currentPart}
                  onChange={(val) => onSelectSlotVariant(vs.slotName, val)}
                >
                  {vs.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </CustomSelect>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Search Bar with Domain Filter */}
      <div className="mechanical-search-box" style={{ position: 'relative' }}>
        <SearchIcon size={13} className="search-icon-muted" />
        <input
          type="text"
          placeholder="Filter engine, hydros, shocks, brakes..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="mechanical-search-input"
        />
        {searchQuery && (
          <button
            type="button"
            className="search-clear-btn"
            onClick={() => setSearchQuery('')}
            title="Clear filter"
          >
            <CloseIcon size={10} />
          </button>
        )}
        <button
          type="button"
          className={`search-clear-btn ${domainFilter !== 'auto' ? 'active' : ''}`}
          onClick={() => setShowFilterMenu((prev) => !prev)}
          title={`Filter domain: ${domainFilter}`}
          style={{
            marginLeft: 2,
            color: domainFilter !== 'auto' ? '#38bdf8' : undefined,
            background: domainFilter !== 'auto' ? 'rgba(56, 189, 248, 0.14)' : undefined,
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
              { id: 'auto', label: `Auto (${centerView === 'suspension' ? 'Susp' : 'PT'})` },
              { id: 'all', label: 'All' },
              { id: 'powertrain', label: 'Powertrain' },
              { id: 'suspension', label: 'Suspension' }
            ].map((df) => {
              const isSelected = domainFilter === df.id;
              return (
                <button
                  key={df.id}
                  type="button"
                  onClick={() => {
                    setDomainFilter(df.id);
                    setShowFilterMenu(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '6px 8px',
                    border: 'none',
                    borderRadius: 5,
                    background: isSelected ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                    color: isSelected ? '#e0f2fe' : '#cbd5e1',
                    fontSize: 11,
                    fontWeight: isSelected ? 600 : 500,
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <span>{df.label}</span>
                  {isSelected && <span style={{ fontSize: 10, color: '#38bdf8' }}>✓</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Tree Content Area */}
      <div className="mechanical-tree-scroll">
        {/* Section 1: Powertrain Devices */}
        {(showPtSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('powertrain')}>
              <span className="section-chevron">
                {q || expandedSections.powertrain ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Powertrain Devices</span>
              <span className="section-counter">{filteredDevices.length}</span>
            </div>

            {(q || expandedSections.powertrain) && (
              <div className="tree-items-list">
                {filteredDevices.length === 0 ? (
                  <div className="tree-empty-hint">No powertrain devices found in this scope.</div>
                ) : (
                  filteredDevices.map((dev) => {
                    const isSelected = selectedCategory === 'device' && selectedItemId === dev.name;
                    const hasIssue = issueDeviceSet.has(dev.name);
                    return (
                      <div
                        key={dev.name}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('device', dev)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('device', dev.name, dev)}
                      >
                        <span className="item-icon-wrapper" data-category={dev.category}>
                          {getCategoryIcon(dev.category, 13)}
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">
                            {dev.name}
                            {hasIssue && (
                              <WarningIcon size={10} style={{ color: '#f87171', marginLeft: 4 }} />
                            )}
                          </span>
                          <span className="item-sub-desc">
                            {dev.type} {dev.inputName ? `← ${dev.inputName}` : '(Root)'}
                            {dev.partName ? ` · ${dev.partName}` : ''}
                          </span>
                        </div>
                        {dev.boundMeshes && dev.boundMeshes.length > 0 && (
                          <span
                            className="item-node-badge mesh"
                            title={`${dev.boundMeshes.length} correlated 3D mesh(es)`}
                          >
                            {dev.boundMeshes.length}M
                          </span>
                        )}
                        {dev.boundNodes && dev.boundNodes.length > 0 && (
                          <span
                            className="item-node-badge"
                            title={`${dev.boundNodes.length} bound 3D nodes`}
                          >
                            {dev.boundNodes.length}N
                          </span>
                        )}
                        {onJumpToCode && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Open & Jump to JBeam Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode('device', dev);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        )}
                        {onFocus3D && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D('device', dev);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 1B: Installed Powertrain & Modifier Parts (ECU, Intake, Exhaust, Internals, Cooling) */}
        {(showPtSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('ptParts')}>
              <span className="section-chevron">
                {q || expandedSections.ptParts ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Installed &amp; Modifier Parts</span>
              <span className="section-counter">{filteredPtParts.length}</span>
            </div>

            {(q || expandedSections.ptParts) && (
              <div className="tree-items-list">
                {filteredPtParts.length === 0 ? (
                  <div className="tree-empty-hint">No powertrain or modifier parts detected.</div>
                ) : (
                  filteredPtParts.map((pt) => {
                    const ptKey = `ptpart_${pt.partName}`;
                    const isSelected = selectedCategory === 'part' && selectedItemId === ptKey;
                    const itemPayload = {
                      partName: pt.partName,
                      filePath: pt.filePath,
                      name: pt.partName,
                      boundMeshes: pt.flexbodyMeshes || []
                    };
                    return (
                      <div
                        key={ptKey}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('part', itemPayload)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('part', ptKey, itemPayload)}
                      >
                        <span className="item-icon-wrapper" data-category="engine">
                          <LayersIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">{pt.partName}</span>
                          <span className="item-sub-desc">
                            {pt.modifiedSections?.length > 0
                              ? `Modifies: ${pt.modifiedSections.join(', ')}`
                              : pt.slotType}
                          </span>
                        </div>
                        {pt.flexbodyMeshes && pt.flexbodyMeshes.length > 0 && (
                          <span
                            className="item-node-badge mesh"
                            title={pt.flexbodyMeshes.join(', ')}
                          >
                            {pt.flexbodyMeshes.length}M
                          </span>
                        )}
                        {onJumpToCode && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title={`Open ${pt.partName} in Code`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode('part', itemPayload);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        )}
                        {onFocus3D && pt.flexbodyMeshes?.length > 0 && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus 3D Mesh"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D('part', itemPayload);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 2: Hydros & Steering */}
        {(showSuspSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('hydros')}>
              <span className="section-chevron">
                {q || expandedSections.hydros ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Hydros &amp; Steering</span>
              <span className="section-counter">{filteredHydros.length}</span>
            </div>

            {(q || expandedSections.hydros) && (
              <div className="tree-items-list">
                {filteredHydros.length === 0 ? (
                  <div className="tree-empty-hint">
                    No hydro actuators or steering racks declared.
                  </div>
                ) : (
                  filteredHydros.map((hydro, idx) => {
                    const hydroKey = `${hydro.id1}_${hydro.id2}_${idx}`;
                    const isSelected = selectedCategory === 'hydro' && selectedItemId === hydroKey;
                    return (
                      <div
                        key={hydroKey}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('hydro', hydro)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('hydro', hydroKey, hydro)}
                      >
                        <span className="item-icon-wrapper" data-category="hydro">
                          <ShaftIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">
                            {hydro.beamName || `Hydro ${hydro.id1} ↔ ${hydro.id2}`}
                          </span>
                          <span className="item-sub-desc">
                            {hydro.id1} ↔ {hydro.id2} · Factor: {hydro.factor}
                          </span>
                        </div>
                        {onJumpToCode && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Jump to JBeam Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode('hydro', hydro);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        )}
                        {onFocus3D && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus hydro in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D('hydro', hydro);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 2B: Installed Suspension & Wheel Parts */}
        {(showSuspSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('suspParts')}>
              <span className="section-chevron">
                {q || expandedSections.suspParts ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Suspension &amp; Wheel Parts</span>
              <span className="section-counter">{filteredSuspParts.length}</span>
            </div>

            {(q || expandedSections.suspParts) && (
              <div className="tree-items-list">
                {filteredSuspParts.length === 0 ? (
                  <div className="tree-empty-hint">No suspension or wheel parts detected.</div>
                ) : (
                  filteredSuspParts.map((sp) => {
                    const spKey = `susppart_${sp.partName}`;
                    const isSelected = selectedCategory === 'part' && selectedItemId === spKey;
                    const itemPayload = {
                      partName: sp.partName,
                      filePath: sp.filePath,
                      name: sp.partName,
                      boundMeshes: sp.flexbodyMeshes || []
                    };
                    return (
                      <div
                        key={spKey}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('part', itemPayload)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('part', spKey, itemPayload)}
                      >
                        <span className="item-icon-wrapper" data-category="suspension">
                          <ShaftIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">{sp.partName}</span>
                          <span className="item-sub-desc">
                            {sp.axle !== 'other' ? `${sp.axle.toUpperCase()} · ` : ''}
                            {sp.slotType}
                          </span>
                        </div>
                        {sp.flexbodyMeshes && sp.flexbodyMeshes.length > 0 && (
                          <span
                            className="item-node-badge mesh"
                            title={sp.flexbodyMeshes.join(', ')}
                          >
                            {sp.flexbodyMeshes.length}M
                          </span>
                        )}
                        {onJumpToCode && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title={`Open ${sp.partName} in Code`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode('part', itemPayload);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        )}
                        {onFocus3D && sp.flexbodyMeshes?.length > 0 && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus 3D Mesh"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D('part', itemPayload);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 3: Suspension & Kinematics */}
        {(showSuspSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('suspension')}>
              <span className="section-chevron">
                {q || expandedSections.suspension ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Suspension & Kinematics</span>
              <span className="section-counter">{filteredSuspension.length}</span>
            </div>

            {(q || expandedSections.suspension) && (
              <div className="tree-items-list">
                {(overview?.suspensionList?.length || 0) > 0 && (
                  <div className="mech-axle-pills">
                    {[
                      { id: 'all', label: 'All Axles' },
                      { id: 'front', label: 'Front' },
                      { id: 'rear', label: 'Rear' }
                    ].map((ax) => (
                      <button
                        key={ax.id}
                        type="button"
                        className={`structure-chip-btn ${axleFilter === ax.id ? 'active' : ''}`}
                        onClick={() => setAxleFilter(ax.id)}
                      >
                        {ax.label}
                      </button>
                    ))}
                  </div>
                )}
                {filteredSuspension.length === 0 ? (
                  <div className="tree-empty-hint">
                    No bounded shocks, bumpstops, torsionbars, or rails found.
                  </div>
                ) : (
                  filteredSuspension.slice(0, 120).map((susp, idx) => {
                    const suspKey = `${susp.kind}_${susp.id1 || idx}_${susp.id2 || idx}_${idx}`;
                    const isSelected =
                      selectedCategory === 'suspension' && selectedItemId === suspKey;
                    return (
                      <div
                        key={suspKey}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('suspension', susp)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('suspension', suspKey, susp)}
                      >
                        <span className="item-icon-wrapper" data-category="suspension">
                          <CouplingIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">{susp.name}</span>
                          <span className="item-sub-desc">
                            {susp.subType}
                            {susp.beamSpring ? ` · ${Math.round(susp.beamSpring / 1000)}k N/m` : ''}
                          </span>
                        </div>
                        {onJumpToCode && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Jump to JBeam Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode('suspension', susp);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        )}
                        {onFocus3D && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D('suspension', susp);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 4: Brakes & Wheels */}
        {(showSuspSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('brakes')}>
              <span className="section-chevron">
                {q || expandedSections.brakes ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Brakes & Wheels</span>
              <span className="section-counter">{filteredBrakes.length}</span>
            </div>

            {(q || expandedSections.brakes) && (
              <div className="tree-items-list">
                {filteredBrakes.length === 0 ? (
                  <div className="tree-empty-hint">
                    No pressureWheels / brakes found in this scope.
                  </div>
                ) : (
                  filteredBrakes.map((brk, idx) => {
                    const brkKey = `brake_${brk.name}_${idx}`;
                    const isSelected = selectedCategory === 'brakes' && selectedItemId === brkKey;
                    return (
                      <div
                        key={brkKey}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('brakes', brk)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('brakes', brkKey, brk)}
                      >
                        <span className="item-icon-wrapper" data-category="brakes">
                          <WheelIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">
                            Wheel {brk.name} ({brk.side})
                          </span>
                          <span className="item-sub-desc">
                            {brk.brakeTorque > 0 ? `${brk.brakeTorque} Nm` : 'No brakeTorque'} · R:{' '}
                            {brk.radius?.toFixed(2)}m · {brk.pressurePSI} PSI
                          </span>
                        </div>
                        {onJumpToCode && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Jump to Wheel / Brake Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode('brakes', brk);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        )}
                        {onFocus3D && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus wheel in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D('brakes', brk);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 5: Mounts & BreakGroups */}
        {(showPtSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('mounts')}>
              <span className="section-chevron">
                {q || expandedSections.mounts ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Engine & Trans Mounts</span>
              <span className="section-counter">{filteredMounts.length}</span>
            </div>

            {(q || expandedSections.mounts) && (
              <div className="tree-items-list">
                {filteredMounts.length === 0 ? (
                  <div className="tree-empty-hint">No engine/transmission mount beams found.</div>
                ) : (
                  filteredMounts.map((mount, idx) => {
                    const mountKey = `${mount.id1}_${mount.id2}_${idx}`;
                    const isSelected = selectedCategory === 'mount' && selectedItemId === mountKey;
                    return (
                      <div
                        key={mountKey}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('mount', mount)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('mount', mountKey, mount)}
                      >
                        <span className="item-icon-wrapper" data-category="mount">
                          <LayersIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">
                            {mount.breakGroup || mount.engineGroup || 'Engine Mount'}
                          </span>
                          <span className="item-sub-desc">
                            {mount.id1} ↔ {mount.id2}
                            {mount.beamStrength
                              ? ` · ${Math.round(mount.beamStrength / 1000)}kN`
                              : ''}
                          </span>
                        </div>
                        {onJumpToCode && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Jump to Mount Code"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToCode('mount', mount);
                            }}
                          >
                            <CodeIcon size={12} />
                          </button>
                        )}
                        {onFocus3D && (
                          <button
                            type="button"
                            className="item-hover-focus-btn"
                            title="Focus mount in 3D"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocus3D('mount', mount);
                            }}
                          >
                            <FocusIcon size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 5b: Anisotropic Suspension Beams */}
        {(showSuspSections || q) && filteredAniso.length > 0 && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('aniso')}>
              <span className="section-chevron">
                {q || expandedSections.aniso ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Anisotropic Beams</span>
              <span className="section-counter">{filteredAniso.length}</span>
            </div>

            {(q || expandedSections.aniso) && (
              <div className="tree-items-list">
                {filteredAniso.map((a, idx) => {
                  const aKey = `${a.id1 || 'a'}_${a.id2 || 'b'}_${idx}`;
                  const isSelected = selectedCategory === 'suspension' && selectedItemId === aKey;
                  return (
                    <div
                      key={aKey}
                      className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                      onMouseEnter={() => emitHover('suspension', a)}
                      onMouseLeave={() => emitHover(null, null)}
                      onClick={() => onSelectItem && onSelectItem('suspension', aKey, a)}
                    >
                      <span className="item-icon-wrapper" data-category="suspension">
                        <ShaftIcon size={13} />
                      </span>
                      <div className="item-text-stack">
                        <span className="item-primary-name">{a.name}</span>
                        <span className="item-sub-desc">
                          {a.id1} ↔ {a.id2}
                          {a.beamSpring ? ` · ${Math.round(a.beamSpring / 1000)}kN/m` : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Section 6: Energy Storage */}
        {(showPtSections || q) && (
          <div className="tree-section">
            <div className="tree-section-header" onClick={() => toggleSection('energy')}>
              <span className="section-chevron">
                {q || expandedSections.energy ? (
                  <ChevronDownIcon size={12} />
                ) : (
                  <ChevronRightIcon size={12} />
                )}
              </span>
              <span className="section-title">Energy Storage</span>
              <span className="section-counter">{filteredEnergy.length}</span>
            </div>

            {(q || expandedSections.energy) && (
              <div className="tree-items-list">
                {filteredEnergy.length === 0 ? (
                  <div className="tree-empty-hint">No fuel tanks or battery packs declared.</div>
                ) : (
                  filteredEnergy.map((e) => {
                    const isSelected = selectedCategory === 'energy' && selectedItemId === e.name;
                    return (
                      <div
                        key={e.name}
                        className={`tree-item-row ${isSelected ? 'selected' : ''}`}
                        onMouseEnter={() => emitHover('energy', e)}
                        onMouseLeave={() => emitHover(null, null)}
                        onClick={() => onSelectItem && onSelectItem('energy', e.name, e)}
                      >
                        <span className="item-icon-wrapper" data-category="energy">
                          <TurboIcon size={13} />
                        </span>
                        <div className="item-text-stack">
                          <span className="item-primary-name">{e.name}</span>
                          <span className="item-sub-desc">{e.type}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
