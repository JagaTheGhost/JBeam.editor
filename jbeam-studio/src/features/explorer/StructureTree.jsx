import React, { useState, useMemo } from 'react';
import {
  CubeIcon,
  NodeIcon,
  BeamIcon,
  TriangleIcon,
  QuadIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  SearchIcon,
  CloseIcon
} from '../../components/Icons.jsx';
import { EmptyState } from '../../components/ui/index.js';
import { extractNodeBaseName } from '../jbeam/nodePlacementUtils.js';
import './structureTree.css';

const GROUP_DISPLAY_LIMIT = 120;

function normalizeTypeLabel(rawType, fallback) {
  if (!rawType || typeof rawType !== 'string') return fallback;
  const cleaned = rawType.trim().replace(/^\|/, '');
  return cleaned || fallback;
}

const BEAM_TYPE_COLORS = {
  NORMAL: '#22c55e',
  SUPPORT: '#fbbf24',
  HYDRO: '#00e5ff',
  BOUNDED: '#d946ef',
  ANISOTROPIC: '#ff6b00',
  PRESSURED: '#818cf8'
};

const SURFACE_TYPE_COLORS = {
  NORMALTYPE: '#3b82f6',
  NONCOLLIDABLE: '#10b981',
  PRESSURE: '#f43f5e'
};

function getNodeTypeMeta(nodeId, node) {
  if (node?.fixed === true) {
    return { label: 'Fixed', color: '#ff0033' };
  }
  const idLower = String(nodeId || '').toLowerCase();
  const grpRaw = Array.isArray(node?.group) ? node.group.join(' ') : String(node?.group || '');
  const grpLower = grpRaw.toLowerCase();
  if (
    node?.isWheelHub === true ||
    node?.nodeType === 'wheelHub' ||
    grpLower.includes('wheel_hub') ||
    grpLower.includes('wheelhub') ||
    ((idLower.startsWith('fh') || idLower.startsWith('rh')) && grpLower.includes('hub'))
  ) {
    return { label: 'Wheel Hub', color: '#eab308' };
  }
  if (
    node?.isMount === true ||
    node?.nodeType === 'mount' ||
    node?.engineGroup ||
    grpLower.includes('mount') ||
    grpLower.includes('engine')
  ) {
    return { label: 'Mount', color: '#ef4444' };
  }
  if (node?.collision === false) {
    return { label: 'Non-Coll', color: '#64748b' };
  }
  if (node?.selfCollision === true) {
    return { label: 'Self-Coll', color: '#38bdf8' };
  }
  return { label: 'Collision', color: '#f8fafc' };
}

function getBeamTypeColor(beamType) {
  return BEAM_TYPE_COLORS[String(beamType || 'NORMAL').toUpperCase()] || '#22c55e';
}

function getSurfaceTypeColor(surfaceType) {
  return SURFACE_TYPE_COLORS[String(surfaceType || 'NORMALTYPE').toUpperCase()] || '#3b82f6';
}

function getDominantNodeTypeMeta(entries) {
  const counts = new Map();
  for (const e of entries) {
    const meta = e.typeMeta;
    const prev = counts.get(meta.label);
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(meta.label, { label: meta.label, color: meta.color, count: 1 });
    }
  }
  const sorted = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  const dominant = sorted[0] || { label: 'Collision', color: '#f8fafc', count: 0 };
  const summary = sorted.map((s) => `${s.count} ${s.label}`).join(', ');
  return { color: dominant.color, title: summary };
}

function buildGroups(items, getGroupKey) {
  const map = new Map();
  for (const item of items) {
    const key = getGroupKey(item) || 'other';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  const groups = [];
  const singles = [];
  for (const [key, entries] of map.entries()) {
    if (entries.length > 1) {
      groups.push({ key, entries });
    } else {
      singles.push(entries[0]);
    }
  }
  groups.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  singles.sort((a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }));
  return { groups, singles };
}

export function StructureTree({
  jbeamParts,
  selectedNodeId,
  selectedBeamKey,
  selectedSurfaceInfo = null,
  onSelectNode,
  onSelectBeam,
  onSelectSurface = null,
  onHoverElement = null
}) {
  const [expanded, setExpanded] = useState({});
  const [groupLimits, setGroupLimits] = useState({});
  const [searchQuery, setSearchQuery] = useState('');

  const q = searchQuery.trim().toLowerCase();

  const partKeys = useMemo(() => {
    if (!jbeamParts || typeof jbeamParts !== 'object') return [];
    return Object.keys(jbeamParts).filter((k) => k !== '__meta');
  }, [jbeamParts]);

  const isOpen = (key, defaultOpen = false) => {
    if (q) return true;
    return key in expanded ? expanded[key] : defaultOpen;
  };

  const toggle = (key, currentOpen) => {
    setExpanded((prev) => ({ ...prev, [key]: !currentOpen }));
  };

  const emitHover = (payload) => {
    if (onHoverElement) onHoverElement(payload);
  };

  const handleKeyActivate = (e, fn) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  };

  const getLimit = (key) => groupLimits[key] || GROUP_DISPLAY_LIMIT;

  const renderMoreControls = (key, total) => {
    if (total <= GROUP_DISPLAY_LIMIT) return null;
    const limit = getLimit(key);
    const remaining = Math.max(0, total - limit);
    return (
      <div className="st-more-row">
        {remaining > 0 && (
          <>
            <button
              type="button"
              className="st-more-btn"
              onClick={() =>
                setGroupLimits((prev) => ({ ...prev, [key]: limit + GROUP_DISPLAY_LIMIT }))
              }
            >
              Show {Math.min(GROUP_DISPLAY_LIMIT, remaining)} more
            </button>
            <button
              type="button"
              className="st-more-btn"
              onClick={() => setGroupLimits((prev) => ({ ...prev, [key]: total }))}
            >
              All ({total})
            </button>
          </>
        )}
        {limit > GROUP_DISPLAY_LIMIT && (
          <button
            type="button"
            className="st-more-btn"
            onClick={() =>
              setGroupLimits((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
              })
            }
          >
            Less
          </button>
        )}
      </div>
    );
  };

  if (!jbeamParts || typeof jbeamParts !== 'object') {
    return <EmptyState title="No parsed vehicle structure" />;
  }

  if (partKeys.length === 0) {
    return <EmptyState title="No parts found" />;
  }

  const renderGroupRow = ({
    groupKey,
    label,
    count,
    open,
    onToggle,
    children,
    dotColor = null,
    dotTitle = ''
  }) => (
    <div key={groupKey} className="st-group">
      <div
        role="treeitem"
        aria-expanded={open}
        tabIndex={0}
        className="st-group-header"
        onClick={onToggle}
        onKeyDown={(e) => handleKeyActivate(e, onToggle)}
        title={dotTitle || label}
      >
        <span className="st-chevron">
          {open ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} />}
        </span>
        {dotColor && (
          <span
            className="st-bullet"
            style={{ backgroundColor: dotColor }}
            title={dotTitle || label}
          />
        )}
        <span className="st-group-name">{label}</span>
        <span className="st-count-pill">{count}</span>
      </div>
      {open && <div className="st-group-children">{children}</div>}
    </div>
  );

  return (
    <div className="st-panel">
      {/* Single universal search bar */}
      <div className="st-search-wrap">
        <SearchIcon size={12} className="st-search-icon" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setGroupLimits({});
          }}
          placeholder="Search nodes, beams, tris..."
          aria-label="Search structure"
          className="st-search-input"
        />
        {searchQuery && (
          <button
            type="button"
            className="st-search-clear"
            onClick={() => {
              setSearchQuery('');
              setGroupLimits({});
            }}
            aria-label="Clear search"
          >
            <CloseIcon size={10} />
          </button>
        )}
      </div>

      <div className="st-tree" role="tree" aria-label="Vehicle Structure">
        {partKeys.map((partKey) => {
          const part = jbeamParts[partKey];
          if (!part || typeof part !== 'object') return null;

          // Build node items
          const rawNodes = Object.keys(part.nodes || {})
            .filter((k) => k !== '__meta')
            .map((nodeId) => {
              const data = part.nodes[nodeId];
              return {
                id: nodeId,
                sortKey: nodeId,
                data,
                baseName: extractNodeBaseName(nodeId) || nodeId,
                typeMeta: getNodeTypeMeta(nodeId, data)
              };
            });
          const filteredNodes = q
            ? rawNodes.filter((n) => {
                const grp = String(n.data?.group || '').toLowerCase();
                return (
                  n.id.toLowerCase().includes(q) ||
                  n.baseName.toLowerCase().includes(q) ||
                  grp.includes(q)
                );
              })
            : rawNodes;
          const nodeGrouped = buildGroups(filteredNodes, (n) => n.baseName);

          // Build beam items
          const rawBeams = Object.keys(part.beams || {})
            .filter((k) => k !== '__meta')
            .map((bKey) => {
              const beam = part.beams[bKey] || {};
              const id1 = beam['id1:'] || '?';
              const id2 = beam['id2:'] || '?';
              return {
                key: bKey,
                sortKey: `${id1} ${id2}`,
                id1,
                id2,
                type: normalizeTypeLabel(beam.beamType, 'NORMAL'),
                data: beam
              };
            });
          const filteredBeams = q
            ? rawBeams.filter(
                (b) =>
                  b.id1.toLowerCase().includes(q) ||
                  b.id2.toLowerCase().includes(q) ||
                  b.type.toLowerCase().includes(q)
              )
            : rawBeams;
          const beamGrouped = buildGroups(filteredBeams, (b) => b.type);

          // Build triangle items
          const rawTris = Object.keys(part.triangles || {})
            .filter((k) => k !== '__meta')
            .map((tKey) => {
              const tri = part.triangles[tKey] || {};
              const nodes = [tri['id1:'] || '?', tri['id2:'] || '?', tri['id3:'] || '?'];
              return {
                key: tKey,
                sortKey: nodes.join(' '),
                nodes,
                type: normalizeTypeLabel(tri.triangleType, 'NORMALTYPE'),
                data: tri
              };
            });
          const filteredTris = q
            ? rawTris.filter(
                (t) =>
                  t.nodes.some((n) => n.toLowerCase().includes(q)) ||
                  t.type.toLowerCase().includes(q)
              )
            : rawTris;
          const triGrouped = buildGroups(filteredTris, (t) => t.type);

          // Build quad items
          const rawQuads = Object.keys(part.quads || {})
            .filter((k) => k !== '__meta')
            .map((qKey) => {
              const quad = part.quads[qKey] || {};
              const nodes = [
                quad['id1:'] || '?',
                quad['id2:'] || '?',
                quad['id3:'] || '?',
                quad['id4:'] || '?'
              ];
              return {
                key: qKey,
                sortKey: nodes.join(' '),
                nodes,
                type: normalizeTypeLabel(quad.quadType, 'NORMALTYPE'),
                data: quad
              };
            });
          const filteredQuads = q
            ? rawQuads.filter(
                (qd) =>
                  qd.nodes.some((n) => n.toLowerCase().includes(q)) ||
                  qd.type.toLowerCase().includes(q)
              )
            : rawQuads;
          const quadGrouped = buildGroups(filteredQuads, (qd) => qd.type);

          const hasAnyMatch =
            filteredNodes.length > 0 ||
            filteredBeams.length > 0 ||
            filteredTris.length > 0 ||
            filteredQuads.length > 0;
          if (q && !hasAnyMatch) return null;

          const partKeyState = `${partKey}_part`;
          const partOpen = isOpen(partKeyState, partKeys.length === 1);
          const nodesOpen = isOpen(`${partKey}_nodes`, partKeys.length === 1);
          const beamsOpen = isOpen(`${partKey}_beams`, false);
          const trisOpen = isOpen(`${partKey}_tris`, false);
          const quadsOpen = isOpen(`${partKey}_quads`, false);

          const renderNodeLeaf = (n) => {
            const isSelected = selectedNodeId === n.id;
            const payload = {
              type: 'node',
              id: n.id,
              partName: partKey,
              range: n.data?.__meta?.range
            };
            const activate = () => onSelectNode && onSelectNode(n.id, partKey, n.data);
            return (
              <div
                key={n.id}
                role="treeitem"
                aria-selected={isSelected}
                tabIndex={0}
                className={`st-item ${isSelected ? 'is-selected' : ''}`}
                onClick={activate}
                onKeyDown={(e) => handleKeyActivate(e, activate)}
                onMouseEnter={() => emitHover(payload)}
                onMouseLeave={() => emitHover(null)}
                title={`${n.id} (${n.typeMeta.label})`}
              >
                <span
                  className="st-bullet"
                  style={{ backgroundColor: n.typeMeta.color }}
                  title={n.typeMeta.label}
                />
                <span className="st-item-name">{n.id}</span>
                {n.data?.nodeWeight !== undefined && (
                  <span className="st-item-meta">{Number(n.data.nodeWeight).toFixed(1)}kg</span>
                )}
              </div>
            );
          };

          const renderBeamLeaf = (b) => {
            const isSelected =
              selectedBeamKey === `${partKey}_${b.key}` || selectedBeamKey === b.key;
            const label = `${b.id1} ↔ ${b.id2}`;
            const payload = {
              type: 'beam',
              id1: b.id1,
              id2: b.id2,
              beamKey: b.key,
              partName: partKey,
              range: b.data?.__meta?.range
            };
            const activate = () => onSelectBeam && onSelectBeam(partKey, b.key, b.data);
            return (
              <div
                key={b.key}
                role="treeitem"
                aria-selected={isSelected}
                tabIndex={0}
                className={`st-item ${isSelected ? 'is-selected' : ''}`}
                onClick={activate}
                onKeyDown={(e) => handleKeyActivate(e, activate)}
                onMouseEnter={() => emitHover(payload)}
                onMouseLeave={() => emitHover(null)}
                title={`${label} (${b.type})`}
              >
                <span
                  className="st-bullet"
                  style={{ backgroundColor: getBeamTypeColor(b.type) }}
                  title={b.type}
                />
                <span className="st-item-name">{label}</span>
              </div>
            );
          };

          const renderSurfaceLeaf = (surfaceType, s) => {
            const label = s.nodes.join(' - ');
            const isSelected =
              selectedSurfaceInfo?.partName === partKey &&
              selectedSurfaceInfo?.surfaceKey === s.key;
            const payload = {
              type: surfaceType,
              nodes: s.nodes,
              key: s.key,
              partName: partKey,
              range: s.data?.__meta?.range
            };
            const activate = () => {
              if (!onSelectSurface) return;
              onSelectSurface({
                type: surfaceType,
                partName: partKey,
                surfaceKey: s.key,
                nodes: s.nodes,
                dragCoef: s.data.dragCoef,
                ...(surfaceType === 'triangle'
                  ? { triangleType: s.data.triangleType }
                  : { quadType: s.data.quadType }),
                range: s.data.__meta?.range,
                rawData: s.data
              });
            };
            return (
              <div
                key={s.key}
                role="treeitem"
                aria-selected={isSelected}
                tabIndex={0}
                className={`st-item ${isSelected ? 'is-selected' : ''}`}
                onClick={activate}
                onKeyDown={(e) => handleKeyActivate(e, activate)}
                onMouseEnter={() => emitHover(payload)}
                onMouseLeave={() => emitHover(null)}
                title={`${label} (${s.type})`}
              >
                <span
                  className="st-bullet"
                  style={{ backgroundColor: getSurfaceTypeColor(s.type) }}
                  title={s.type}
                />
                <span className="st-item-name">{label}</span>
              </div>
            );
          };

          return (
            <div key={partKey} className="st-part-card">
              <div
                role="treeitem"
                aria-expanded={partOpen}
                tabIndex={0}
                className="st-part-header"
                onClick={() => toggle(partKeyState, partOpen)}
                onKeyDown={(e) => handleKeyActivate(e, () => toggle(partKeyState, partOpen))}
              >
                <span className="st-chevron">
                  {partOpen ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
                </span>
                <CubeIcon size={13} className="st-part-icon" />
                <span className="st-part-name">{partKey}</span>
                <span className="st-part-stats">
                  {rawNodes.length}n · {rawBeams.length}b · {rawTris.length}t
                </span>
              </div>

              {partOpen && (
                <div className="st-part-body">
                  {/* Nodes Section */}
                  {(!q || filteredNodes.length > 0) && (
                    <div className="st-section">
                      <div
                        role="treeitem"
                        aria-expanded={nodesOpen}
                        tabIndex={0}
                        className="st-section-header"
                        onClick={() => toggle(`${partKey}_nodes`, nodesOpen)}
                        onKeyDown={(e) =>
                          handleKeyActivate(e, () => toggle(`${partKey}_nodes`, nodesOpen))
                        }
                      >
                        <span className="st-chevron">
                          {nodesOpen ? (
                            <ChevronDownIcon size={11} />
                          ) : (
                            <ChevronRightIcon size={11} />
                          )}
                        </span>
                        <NodeIcon size={12} className="st-sec-icon" />
                        <span className="st-section-name">Nodes</span>
                        <span className="st-count-pill">
                          {q ? `${filteredNodes.length}/${rawNodes.length}` : rawNodes.length}
                        </span>
                      </div>
                      {nodesOpen && (
                        <div className="st-section-body">
                          {nodeGrouped.groups.map((grp) => {
                            const gKey = `${partKey}_ng_${grp.key}`;
                            const gOpen = isOpen(gKey, false);
                            const limit = getLimit(gKey);
                            const domMeta = getDominantNodeTypeMeta(grp.entries);
                            return renderGroupRow({
                              groupKey: gKey,
                              label: grp.key,
                              count: grp.entries.length,
                              open: gOpen,
                              onToggle: () => toggle(gKey, gOpen),
                              dotColor: domMeta.color,
                              dotTitle: `${grp.key}: ${domMeta.title}`,
                              children: (
                                <>
                                  {grp.entries.slice(0, limit).map(renderNodeLeaf)}
                                  {renderMoreControls(gKey, grp.entries.length)}
                                </>
                              )
                            });
                          })}
                          {nodeGrouped.singles.map(renderNodeLeaf)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Beams Section */}
                  {(!q || filteredBeams.length > 0) && (
                    <div className="st-section">
                      <div
                        role="treeitem"
                        aria-expanded={beamsOpen}
                        tabIndex={0}
                        className="st-section-header"
                        onClick={() => toggle(`${partKey}_beams`, beamsOpen)}
                        onKeyDown={(e) =>
                          handleKeyActivate(e, () => toggle(`${partKey}_beams`, beamsOpen))
                        }
                      >
                        <span className="st-chevron">
                          {beamsOpen ? (
                            <ChevronDownIcon size={11} />
                          ) : (
                            <ChevronRightIcon size={11} />
                          )}
                        </span>
                        <BeamIcon size={12} className="st-sec-icon" />
                        <span className="st-section-name">Beams</span>
                        <span className="st-count-pill">
                          {q ? `${filteredBeams.length}/${rawBeams.length}` : rawBeams.length}
                        </span>
                      </div>
                      {beamsOpen && (
                        <div className="st-section-body">
                          {beamGrouped.groups.map((grp) => {
                            const gKey = `${partKey}_bg_${grp.key}`;
                            const gOpen = isOpen(gKey, false);
                            const limit = getLimit(gKey);
                            return renderGroupRow({
                              groupKey: gKey,
                              label: grp.key,
                              count: grp.entries.length,
                              open: gOpen,
                              onToggle: () => toggle(gKey, gOpen),
                              dotColor: getBeamTypeColor(grp.key),
                              dotTitle: `${grp.key} (${grp.entries.length} beams)`,
                              children: (
                                <>
                                  {grp.entries.slice(0, limit).map(renderBeamLeaf)}
                                  {renderMoreControls(gKey, grp.entries.length)}
                                </>
                              )
                            });
                          })}
                          {beamGrouped.singles.map(renderBeamLeaf)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Triangles Section */}
                  {rawTris.length > 0 && (!q || filteredTris.length > 0) && (
                    <div className="st-section">
                      <div
                        role="treeitem"
                        aria-expanded={trisOpen}
                        tabIndex={0}
                        className="st-section-header"
                        onClick={() => toggle(`${partKey}_tris`, trisOpen)}
                        onKeyDown={(e) =>
                          handleKeyActivate(e, () => toggle(`${partKey}_tris`, trisOpen))
                        }
                      >
                        <span className="st-chevron">
                          {trisOpen ? (
                            <ChevronDownIcon size={11} />
                          ) : (
                            <ChevronRightIcon size={11} />
                          )}
                        </span>
                        <TriangleIcon size={12} className="st-sec-icon" />
                        <span className="st-section-name">Triangles</span>
                        <span className="st-count-pill">
                          {q ? `${filteredTris.length}/${rawTris.length}` : rawTris.length}
                        </span>
                      </div>
                      {trisOpen && (
                        <div className="st-section-body">
                          {triGrouped.groups.map((grp) => {
                            const gKey = `${partKey}_tg_${grp.key}`;
                            const gOpen = isOpen(gKey, false);
                            const limit = getLimit(gKey);
                            return renderGroupRow({
                              groupKey: gKey,
                              label: grp.key,
                              count: grp.entries.length,
                              open: gOpen,
                              onToggle: () => toggle(gKey, gOpen),
                              dotColor: getSurfaceTypeColor(grp.key),
                              dotTitle: `${grp.key} (${grp.entries.length} triangles)`,
                              children: (
                                <>
                                  {grp.entries
                                    .slice(0, limit)
                                    .map((s) => renderSurfaceLeaf('triangle', s))}
                                  {renderMoreControls(gKey, grp.entries.length)}
                                </>
                              )
                            });
                          })}
                          {triGrouped.singles.map((s) => renderSurfaceLeaf('triangle', s))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Quads Section */}
                  {rawQuads.length > 0 && (!q || filteredQuads.length > 0) && (
                    <div className="st-section">
                      <div
                        role="treeitem"
                        aria-expanded={quadsOpen}
                        tabIndex={0}
                        className="st-section-header"
                        onClick={() => toggle(`${partKey}_quads`, quadsOpen)}
                        onKeyDown={(e) =>
                          handleKeyActivate(e, () => toggle(`${partKey}_quads`, quadsOpen))
                        }
                      >
                        <span className="st-chevron">
                          {quadsOpen ? (
                            <ChevronDownIcon size={11} />
                          ) : (
                            <ChevronRightIcon size={11} />
                          )}
                        </span>
                        <QuadIcon size={12} className="st-sec-icon" />
                        <span className="st-section-name">Quads</span>
                        <span className="st-count-pill">
                          {q ? `${filteredQuads.length}/${rawQuads.length}` : rawQuads.length}
                        </span>
                      </div>
                      {quadsOpen && (
                        <div className="st-section-body">
                          {quadGrouped.groups.map((grp) => {
                            const gKey = `${partKey}_qg_${grp.key}`;
                            const gOpen = isOpen(gKey, false);
                            const limit = getLimit(gKey);
                            return renderGroupRow({
                              groupKey: gKey,
                              label: grp.key,
                              count: grp.entries.length,
                              open: gOpen,
                              onToggle: () => toggle(gKey, gOpen),
                              dotColor: getSurfaceTypeColor(grp.key),
                              dotTitle: `${grp.key} (${grp.entries.length} triangles)`,
                              children: (
                                <>
                                  {grp.entries
                                    .slice(0, limit)
                                    .map((s) => renderSurfaceLeaf('quad', s))}
                                  {renderMoreControls(gKey, grp.entries.length)}
                                </>
                              )
                            });
                          })}
                          {quadGrouped.singles.map((s) => renderSurfaceLeaf('quad', s))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default StructureTree;
