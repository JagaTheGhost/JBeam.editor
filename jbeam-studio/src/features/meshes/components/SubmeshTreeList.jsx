import React, { useEffect, useRef } from 'react';
import { FolderIcon, EyeIcon, EyeOffIcon, ChevronDownIcon } from '../../../components/Icons.jsx';
import { Checkbox } from '../../../components/ui/index.js';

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
  highlightedSubmesh: _highlightedSubmesh,
  onHighlightSubmesh: _onHighlightSubmesh,
  onHoverSubmesh = null,
  onToggleSpawnMesh,
  onToggleGroupSpawn: _onToggleGroupSpawn,
  handleToggleMeshSelection,
  handleToggleGroupSelection
}) {
  const hoveredRowRef = useRef(null);
  const prevViewModeRef = useRef(explorerViewMode);
  const onHoverSubmeshRef = useRef(onHoverSubmesh);
  onHoverSubmeshRef.current = onHoverSubmesh;

  useEffect(() => {
    const viewModeChanged = prevViewModeRef.current !== explorerViewMode;
    prevViewModeRef.current = explorerViewMode;
    const currentHovered = hoveredRowRef.current;
    if (
      currentHovered !== null &&
      (viewModeChanged || !filteredSubnames.includes(currentHovered))
    ) {
      hoveredRowRef.current = null;
      onHoverSubmeshRef.current?.(null);
    }
  }, [filteredSubnames, explorerViewMode]);

  useEffect(() => {
    return () => {
      if (hoveredRowRef.current !== null) {
        hoveredRowRef.current = null;
        onHoverSubmeshRef.current?.(null);
      }
    };
  }, []);

  const renderLeafRow = (name, displayLabel = name, depth = 0) => {
    const isSpawned = spawnedMeshNames.has(name);
    const isSelectedForJBeam = selectedMeshes.has(name);
    const details = visualMeshSubmeshDetails[name];

    return (
      <div
        key={name}
        role="treeitem"
        aria-selected={isSelectedForJBeam}
        className={`dae-tree-row ${isSelectedForJBeam ? 'is-selected' : isSpawned ? 'is-spawned' : ''}`}
        style={{ paddingLeft: `${(explorerViewMode === 'tree' ? 6 : 8) + depth * 14}px` }}
        onMouseEnter={() => {
          if (!onHoverSubmesh) return;
          hoveredRowRef.current = name;
          onHoverSubmesh(name);
        }}
        onMouseLeave={() => {
          if (!onHoverSubmesh) return;
          if (hoveredRowRef.current === name) {
            hoveredRowRef.current = null;
            onHoverSubmesh(null);
          }
        }}
      >
        <div className="dae-tree-row-left">
          {explorerViewMode === 'tree' && <span className="dae-tree-leaf-spacer" />}
          <Checkbox
            checked={isSelectedForJBeam}
            ariaLabel={
              isSelectedForJBeam
                ? `Remove ${name} from JBeam part`
                : `Include ${name} in JBeam part`
            }
            onChange={() => handleToggleMeshSelection(name)}
          />

          <button
            type="button"
            className={`dae-spawn-btn ${isSpawned ? 'is-spawned' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              if (onToggleSpawnMesh) onToggleSpawnMesh(name);
            }}
            title={isSpawned ? 'Despawn from 3D Viewport' : 'Spawn into 3D Viewport'}
            aria-label={isSpawned ? `Despawn ${name}` : `Spawn ${name}`}
            aria-pressed={isSpawned}
          >
            {isSpawned ? <EyeIcon size={12} /> : <EyeOffIcon size={12} />}
          </button>

          <span
            onClick={() => handleToggleMeshSelection(name)}
            title={name}
            className={`dae-tree-label ${isSelectedForJBeam ? 'is-selected' : isSpawned ? 'is-spawned' : ''}`}
          >
            {displayLabel}
          </span>
        </div>

        <div className="dae-tree-row-right">
          {isSelectedForJBeam && <span className="dae-jbeam-tag">JBeam</span>}

          {details && (
            <span className="dae-tris-badge">
              {details.triangles
                ? `${details.triangles.toLocaleString()} tris`
                : `${details.vertices || 0} pts`}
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
    const allSelected = node.meshNames.every((m) => selectedMeshes.has(m));
    const someSelected = !allSelected && node.meshNames.some((m) => selectedMeshes.has(m));
    const spawnedInGroup = node.meshNames.filter((m) => spawnedMeshNames.has(m)).length;
    const allSpawned = spawnedInGroup === node.meshCount;
    const someSpawned = !allSpawned && spawnedInGroup > 0;

    return (
      <div key={node.id} role="treeitem" aria-expanded={isExpanded}>
        <div
          onClick={() => toggleFolderExpand(node.id)}
          title={`${node.label} (${node.meshCount} meshes${node.totalTriangles > 0 ? `, ${node.totalTriangles.toLocaleString()} tris` : ''})`}
          className={`dae-tree-row dae-tree-row--folder ${allSelected ? 'is-selected' : someSelected ? 'is-partial' : ''}`}
          style={{ paddingLeft: `${6 + depth * 14}px` }}
        >
          <div className="dae-tree-row-left">
            <span className={`dae-tree-chevron ${!isExpanded ? 'is-collapsed' : ''}`}>
              <ChevronDownIcon size={11} />
            </span>

            <span onClick={(e) => e.stopPropagation()}>
              <Checkbox
                checked={allSelected}
                indeterminate={someSelected}
                ariaLabel={
                  allSelected
                    ? `Uncheck all ${node.meshCount} meshes in ${node.label}`
                    : `Include all ${node.meshCount} meshes in ${node.label}`
                }
                onChange={() => handleToggleGroupSelection(node.meshNames)}
              />
            </span>

            <button
              type="button"
              className={`dae-spawn-btn ${allSpawned ? 'is-spawned' : someSpawned ? 'is-partial' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                if (onToggleSpawnMesh) onToggleSpawnMesh(node.meshNames);
              }}
              title={
                allSpawned
                  ? `Despawn all ${node.meshCount} in ${node.label}`
                  : `Spawn all ${node.meshCount} in ${node.label}`
              }
              aria-label={
                allSpawned
                  ? `Despawn all meshes in ${node.label}`
                  : `Spawn all meshes in ${node.label}`
              }
            >
              {allSpawned || someSpawned ? <EyeIcon size={12} /> : <EyeOffIcon size={12} />}
            </button>

            <span
              style={{
                display: 'inline-flex',
                color: 'var(--color-accent-primary)',
                flexShrink: 0
              }}
            >
              <FolderIcon size={12} />
            </span>

            <span className="dae-tree-folder-label">{node.label}</span>

            <span className="dae-count-badge is-active">{node.meshCount}</span>
          </div>

          <div className="dae-tree-row-right">
            {node.totalTriangles > 0 && (
              <span className="dae-tris-badge">
                {node.totalTriangles > 999
                  ? `${(node.totalTriangles / 1000).toFixed(1)}k tris`
                  : `${node.totalTriangles} tris`}
              </span>
            )}
          </div>
        </div>

        {isExpanded && node.children.map((child) => renderTreeNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div
      role="tree"
      aria-label="Submesh Hierarchy"
      onMouseLeave={() => {
        if (!onHoverSubmesh) return;
        if (hoveredRowRef.current !== null) {
          hoveredRowRef.current = null;
          onHoverSubmesh(null);
        }
      }}
    >
      {explorerViewMode === 'flat'
        ? filteredSubnames.map((name) => renderLeafRow(name, name, 0))
        : submeshTree.nodes.map((node) => renderTreeNode(node, 0))}
    </div>
  );
}
