import React from 'react';
import {
  CubeIcon,
  FolderIcon,
  EyeIcon,
  EyeOffIcon,
  CheckIcon,
  ChevronDownIcon
} from '../../../components/Icons.jsx';

export function SubmeshTreeList({
  filteredSubnames,
  submeshTree,
  explorerViewMode,
  searchQuery,
  expandedFolderIds,
  toggleFolderExpand,
  spawnedMeshNames,
  selectedMeshes,
  visualMeshSubmeshDetails,
  highlightedSubmesh,
  onHighlightSubmesh,
  onToggleSpawnMesh,
  onToggleGroupSpawn,
  handleToggleMeshSelection,
  handleToggleGroupSelection
}) {
                  const renderLeafRow = (name, displayLabel = name, depth = 0) => {
                    const isSpawned = spawnedMeshNames.has(name);
                    const isSelectedForJBeam = selectedMeshes.has(name);
                    const details = visualMeshSubmeshDetails[name];

                    return (
                      <div
                        key={name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '4px 8px',
                          paddingLeft: `${(explorerViewMode === 'tree' ? 6 : 8) + depth * 14}px`,
                          borderRadius: '4px',
                          marginBottom: '2px',
                          background: isSelectedForJBeam
                            ? 'rgba(56, 189, 248, 0.12)'
                            : (isSpawned ? 'rgba(255, 255, 255, 0.03)' : 'transparent'),
                          border: isSelectedForJBeam
                            ? '1px solid rgba(56, 189, 248, 0.35)'
                            : '1px solid transparent',
                          transition: 'background 0.15s, border-color 0.15s'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
                          {explorerViewMode === 'tree' && (
                            <span style={{ width: '11px', flexShrink: 0 }} />
                          )}
                          <input
                            type="checkbox"
                            checked={isSelectedForJBeam}
                            onChange={() => handleToggleMeshSelection(name)}
                            onClick={(e) => e.stopPropagation()}
                            title={isSelectedForJBeam ? 'Remove from JBeam part' : 'Include in JBeam part'}
                            style={{
                              accentColor: '#38bdf8',
                              cursor: 'pointer',
                              margin: 0
                            }}
                          />

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onToggleSpawnMesh) onToggleSpawnMesh(name);
                            }}
                            title={isSpawned ? 'Despawn from 3D Viewport' : 'Spawn into 3D Viewport'}
                            style={{
                              background: isSpawned ? 'rgba(34, 197, 94, 0.2)' : 'rgba(255, 255, 255, 0.06)',
                              border: isSpawned ? '1px solid rgba(34, 197, 94, 0.5)' : '1px solid rgba(255, 255, 255, 0.15)',
                              color: isSpawned ? '#4ade80' : '#64748b',
                              borderRadius: '3px',
                              padding: '2px 4px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            {isSpawned ? <EyeIcon size={12} /> : <EyeOffIcon size={12} />}
                          </button>

                          <span
                            onClick={() => handleToggleMeshSelection(name)}
                            title={name}
                            style={{
                              fontSize: '11px',
                              fontWeight: isSelectedForJBeam ? 600 : 500,
                              color: isSelectedForJBeam ? '#38bdf8' : (isSpawned ? '#f1f5f9' : '#94a3b8'),
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              cursor: 'pointer',
                              userSelect: 'none'
                            }}
                          >
                            {displayLabel}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                          {isSelectedForJBeam && (
                            <span style={{
                              fontSize: '9px',
                              color: '#38bdf8',
                              background: 'rgba(56, 189, 248, 0.2)',
                              padding: '1px 4px',
                              borderRadius: '3px',
                              fontWeight: 600
                            }}>
                              JBeam
                            </span>
                          )}

                          {details && (
                            <span style={{
                              fontSize: '10px',
                              color: '#64748b',
                              background: 'rgba(255, 255, 255, 0.04)',
                              padding: '1px 5px',
                              borderRadius: '3px',
                              whiteSpace: 'nowrap'
                            }}>
                              {details.triangles ? `${details.triangles.toLocaleString()} tris` : `${details.vertices || 0} pts`}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  };

                  const renderTreeNode = (node, depth = 0) => {
                    if (node.type === 'leaf') {
                      return renderLeafRow(node.name, node.label, depth);
                    }

                    const isExpanded = Boolean(searchQuery.trim()) || expandedFolderIds.has(node.id);
                    const allSelected = node.meshNames.every(m => selectedMeshes.has(m));
                    const someSelected = !allSelected && node.meshNames.some(m => selectedMeshes.has(m));
                    const spawnedInGroup = node.meshNames.filter(m => spawnedMeshNames.has(m)).length;
                    const allSpawned = spawnedInGroup === node.meshCount;
                    const someSpawned = !allSpawned && spawnedInGroup > 0;

                    return (
                      <div key={node.id}>
                        <div
                          onClick={() => toggleFolderExpand(node.id)}
                          title={`${node.label} (${node.meshCount} meshes${node.totalTriangles > 0 ? `, ${node.totalTriangles.toLocaleString()} tris` : ''})`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '4px 8px',
                            paddingLeft: `${6 + depth * 14}px`,
                            borderRadius: '4px',
                            marginBottom: '2px',
                            background: allSelected
                              ? 'rgba(56, 189, 248, 0.14)'
                              : 'rgba(255, 255, 255, 0.04)',
                            border: someSelected || allSelected
                              ? '1px solid rgba(56, 189, 248, 0.28)'
                              : '1px solid rgba(255, 255, 255, 0.05)',
                            cursor: 'pointer',
                            userSelect: 'none'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#94a3b8',
                              transform: isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)',
                              transition: 'transform 0.12s ease',
                              flexShrink: 0
                            }}>
                              <ChevronDownIcon size={11} />
                            </span>

                            <input
                              type="checkbox"
                              checked={allSelected}
                              ref={(el) => {
                                if (el) el.indeterminate = someSelected;
                              }}
                              onChange={() => handleToggleGroupSelection(node.meshNames)}
                              onClick={(e) => e.stopPropagation()}
                              title={allSelected ? `Uncheck all ${node.meshCount} meshes in ${node.label}` : `Include all ${node.meshCount} meshes in ${node.label}`}
                              style={{
                                accentColor: '#38bdf8',
                                cursor: 'pointer',
                                margin: 0,
                                flexShrink: 0
                              }}
                            />

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onToggleSpawnMesh) onToggleSpawnMesh(node.meshNames);
                              }}
                              title={allSpawned ? `Despawn all ${node.meshCount} in ${node.label}` : `Spawn all ${node.meshCount} in ${node.label}`}
                              style={{
                                background: allSpawned
                                  ? 'rgba(34, 197, 94, 0.2)'
                                  : someSpawned
                                    ? 'rgba(56, 189, 248, 0.18)'
                                    : 'rgba(255, 255, 255, 0.06)',
                                border: allSpawned
                                  ? '1px solid rgba(34, 197, 94, 0.5)'
                                  : someSpawned
                                    ? '1px solid rgba(56, 189, 248, 0.45)'
                                    : '1px solid rgba(255, 255, 255, 0.15)',
                                color: allSpawned ? '#4ade80' : (someSpawned ? '#38bdf8' : '#64748b'),
                                borderRadius: '3px',
                                padding: '2px 4px',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}
                            >
                              {allSpawned || someSpawned ? <EyeIcon size={12} /> : <EyeOffIcon size={12} />}
                            </button>

                            <span style={{ display: 'inline-flex', color: '#38bdf8', flexShrink: 0 }}>
                              <FolderIcon size={12} />
                            </span>

                            <span style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              color: '#e2e8f0',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}>
                              {node.label}
                            </span>

                            <span style={{
                              fontSize: '9.5px',
                              color: '#7dd3fc',
                              background: 'rgba(56, 189, 248, 0.14)',
                              padding: '0px 5px',
                              borderRadius: '8px',
                              fontWeight: 600,
                              flexShrink: 0
                            }}>
                              {node.meshCount}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                            {node.totalTriangles > 0 && (
                              <span style={{
                                fontSize: '10px',
                                color: '#64748b',
                                background: 'rgba(255, 255, 255, 0.04)',
                                padding: '1px 5px',
                                borderRadius: '3px',
                                whiteSpace: 'nowrap'
                              }}>
                                {node.totalTriangles > 999
                                  ? `${(node.totalTriangles / 1000).toFixed(1)}k tris`
                                  : `${node.totalTriangles} tris`}
                              </span>
                            )}
                          </div>
                        </div>

                        {isExpanded && node.children.map(child => renderTreeNode(child, depth + 1))}
                      </div>
                    );
                  };

                  if (explorerViewMode === 'flat') {
                    return filteredSubnames.map(name => renderLeafRow(name, name, 0));
                  }
                  return submeshTree.nodes.map(node => renderTreeNode(node, 0));
}
