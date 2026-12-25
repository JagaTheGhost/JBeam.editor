import React, { useState, useMemo, useEffect, useRef } from 'react';
import { CubeIcon, FolderIcon } from '../../components/Icons.jsx';
import {
  Button,
  Input,
  Checkbox,
  RangeSlider,
  EmptyState,
  Spinner,
  CustomSelect
} from '../../components/ui/index.js';
import './daeMeshPanel.css';
import { sanitizeVehicleId } from '../templates/vehicleTemplateGenerator.js';
import {
  computeCompositeBoundingBox,
  deriveMultiMeshPartName,
  generateMultiMeshJBeam
} from './meshJBeamGenerator.js';
import { buildSubmeshPrefixTree } from './submeshTreeUtils.js';
import { SubmeshTreeList } from './components/SubmeshTreeList.jsx';
import { MeshJBeamGeneratorSection } from './components/MeshJBeamGeneratorSection.jsx';

/**
 * Dedicated 3D Mesh (.DAE Collada) Sidebar Panel
 * Part 1: Submesh / Object Explorer with interactive multi-mesh 3D spawning.
 * Part 2: Dedicated JBeam file creation for single or multiple 3D meshes.
 */
export function DaeMeshPanel({
  workspacePath = '',
  discoveredDaeFiles = [],
  selectedDaePath = '',
  onSelectDaePath = null,
  onLoadDaeContent = null,
  onUploadDaeFile = null,
  onOpenDaeDialog = null,
  visualMeshName = null,
  visualMeshSubnames = [],
  visualMeshSubmeshDetails = {},
  spawnedMeshNames = new Set(),
  onToggleSpawnMesh = null,
  onSpawnAll = null,
  onDespawnAll = null,
  meshOpacity = 0.45,
  onMeshOpacityChange = null,
  meshWireframe = false,
  onMeshWireframeChange = null,
  onCreateJBeamForMesh = null,
  highlightedSubmesh = null,
  onHighlightSubmesh = null,
  onHoverSubmesh = null,
  onToggleGroupSpawn = null
}) {
  // Search & Filter Tabs for Section 1
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'spawned' | 'selected'
  const [explorerViewMode, setExplorerViewMode] = useState('tree'); // 'tree' | 'flat'
  const [expandedFolderIds, setExpandedFolderIds] = useState(() => new Set());
  const emptyFileInputRef = useRef(null);

  // Multi-Mesh JBeam Selection State (starts empty; no preloaded mesh)
  const [selectedMeshes, setSelectedMeshes] = useState(() => new Set());
  const [customPartName, setCustomPartName] = useState('');
  const [customSlotType, setCustomSlotType] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [isCreatingJBeam, setIsCreatingJBeam] = useState(false);
  const [creationSuccessMsg, setCreationSuccessMsg] = useState('');
  const [creationErrorMsg, setCreationErrorMsg] = useState('');

  // Infer a vehicle prefix from workspace path or folder name
  const vehiclePrefix = useMemo(() => {
    if (!workspacePath) return 'custom';
    const folder =
      workspacePath
        .replace(/[\\/]+$/, '')
        .split(/[\\/]/)
        .pop() || 'vehicle';
    return sanitizeVehicleId(folder);
  }, [workspacePath]);

  // Derived selected DAE file name
  const selectedDaeName = useMemo(() => {
    if (selectedDaePath) {
      const match = (discoveredDaeFiles || []).find((d) => d.path === selectedDaePath);
      if (match?.name) return match.name;
      return selectedDaePath.split(/[\\/]/).pop();
    }
    return discoveredDaeFiles[0]?.name || '';
  }, [selectedDaePath, discoveredDaeFiles]);

  // Auto-request loading of workspace DAE file if model is detected in folder but submeshes not loaded yet
  useEffect(() => {
    if (selectedDaePath === '__none__') return;
    if (
      discoveredDaeFiles &&
      discoveredDaeFiles.length > 0 &&
      visualMeshSubnames.length === 0 &&
      !selectedDaePath
    ) {
      if (onSelectDaePath) {
        onSelectDaePath(discoveredDaeFiles[0].path);
      }
    }
  }, [discoveredDaeFiles, visualMeshSubnames.length, selectedDaePath, onSelectDaePath]);

  // Filtered submesh names based on search query and filter tab
  const filteredSubnames = useMemo(() => {
    let list = visualMeshSubnames;
    if (filterTab === 'spawned') {
      list = list.filter((name) => spawnedMeshNames.has(name));
    } else if (filterTab === 'selected') {
      list = list.filter((name) => selectedMeshes.has(name));
    }

    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter((name) => name.toLowerCase().includes(q));
  }, [visualMeshSubnames, filterTab, searchQuery, spawnedMeshNames, selectedMeshes]);

  // Hierarchical underscore prefix tree for filtered submeshes
  const submeshTree = useMemo(() => {
    return buildSubmeshPrefixTree(filteredSubnames, visualMeshSubmeshDetails);
  }, [filteredSubnames, visualMeshSubmeshDetails]);

  const allFolderIds = useMemo(() => {
    const ids = [];
    const walk = (nodes) => {
      for (const node of nodes) {
        if (node.type === 'folder') {
          ids.push(node.id);
          walk(node.children);
        }
      }
    };
    walk(submeshTree.nodes);
    return ids;
  }, [submeshTree]);

  const areAllFoldersExpanded =
    allFolderIds.length > 0 && allFolderIds.every((id) => expandedFolderIds.has(id));

  const toggleFolderExpand = (folderId) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleToggleExpandAll = () => {
    if (areAllFoldersExpanded) {
      setExpandedFolderIds(new Set());
    } else {
      setExpandedFolderIds(new Set(allFolderIds));
    }
  };

  // Batch-toggle JBeam selection for all meshes inside a prefix folder
  const handleToggleGroupSelection = (meshNames) => {
    if (!Array.isArray(meshNames) || meshNames.length === 0) return;
    setSelectedMeshes((prev) => {
      const next = new Set(prev);
      const allSelected = meshNames.every((m) => next.has(m));
      if (allSelected) {
        meshNames.forEach((m) => next.delete(m));
      } else {
        meshNames.forEach((m) => next.add(m));
      }
      return next;
    });
    setCreationSuccessMsg('');
    setCreationErrorMsg('');
  };

  // Auto-derive part name and description based on current selection
  const derivedPartName = useMemo(() => {
    return deriveMultiMeshPartName(vehiclePrefix, selectedMeshes);
  }, [vehiclePrefix, selectedMeshes]);

  const activePartKey = useMemo(() => {
    return (customPartName.trim() || derivedPartName).replace(/[^a-zA-Z0-9_]/g, '_');
  }, [customPartName, derivedPartName]);

  const activeSlotKey = useMemo(() => {
    return (customSlotType.trim() || activePartKey).replace(/[^a-zA-Z0-9_]/g, '_');
  }, [customSlotType, activePartKey]);

  // Compute composite bounding box across all selected meshes
  const compositeBBox = useMemo(() => {
    return computeCompositeBoundingBox(selectedMeshes, visualMeshSubmeshDetails);
  }, [selectedMeshes, visualMeshSubmeshDetails]);

  // Toggle inclusion of a mesh in the JBeam creation selection (clean uncheck without side effects)
  const handleToggleMeshSelection = (meshName) => {
    setSelectedMeshes((prev) => {
      const next = new Set(prev);
      if (next.has(meshName)) {
        next.delete(meshName);
      } else {
        next.add(meshName);
      }
      return next;
    });
    setCreationSuccessMsg('');
    setCreationErrorMsg('');
  };

  // Remove a specific mesh from selection (from chips)
  const handleRemoveMeshFromSelection = (meshName) => {
    setSelectedMeshes((prev) => {
      const next = new Set(prev);
      next.delete(meshName);
      return next;
    });
  };

  // Quick preset: Select ALL currently spawned meshes for JBeam creation
  const handleSelectAllSpawned = () => {
    if (spawnedMeshNames.size === 0) return;
    setSelectedMeshes(new Set(spawnedMeshNames));
    setCreationSuccessMsg('');
    setCreationErrorMsg('');
  };

  // Quick preset: Clear selection
  const handleClearSelection = () => {
    setSelectedMeshes(new Set());
    setCreationSuccessMsg('');
    setCreationErrorMsg('');
  };

  // Browser file upload handler for DAE
  const handleBrowserDaeInput = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        if (onUploadDaeFile) {
          onUploadDaeFile(text, file.name);
        } else if (onLoadDaeContent) {
          onLoadDaeContent(text, file.name, file.name);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Submit Multi-Mesh JBeam Generation
  const handleGenerateJBeam = async () => {
    if (selectedMeshes.size === 0) {
      setCreationErrorMsg('Please select at least one 3D submesh in the Submesh Explorer above.');
      return;
    }

    const meshesArray = Array.from(selectedMeshes);
    const partKey = activePartKey;
    const slotKey = activeSlotKey;
    const partDesc =
      customDescription.trim() ||
      (meshesArray.length === 1
        ? meshesArray[0].replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : `${partKey.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Assembly`);

    setIsCreatingJBeam(true);
    setCreationSuccessMsg('');
    setCreationErrorMsg('');

    try {
      const jbeamContent = generateMultiMeshJBeam({
        partKey,
        slotKey,
        partDesc,
        targetMeshes: meshesArray,
        meshDetailsMap: visualMeshSubmeshDetails,
        templateType: 'skeleton'
      });

      const fileName = `${partKey}.jbeam`;
      if (onCreateJBeamForMesh) {
        await onCreateJBeamForMesh({
          fileName,
          content: jbeamContent,
          partKey,
          targetMesh: meshesArray[0],
          targetMeshes: meshesArray
        });
      }

      setCreationSuccessMsg(
        `Created ${fileName} with ${meshesArray.length} ${meshesArray.length === 1 ? 'mesh' : 'meshes'}!`
      );
    } catch (err) {
      console.error('Failed to create JBeam for mesh(es):', err);
      setCreationErrorMsg(err.message || 'Failed to create JBeam file.');
    } finally {
      setIsCreatingJBeam(false);
    }
  };

  const hasLoadedDae = visualMeshSubnames.length > 0;
  const spawnedCount = spawnedMeshNames ? spawnedMeshNames.size : 0;
  const selectedCount = selectedMeshes.size;

  return (
    <div className="dae-mesh-panel">
      {/* Panel Top Header & DAE Model Selector */}
      <div className="dae-panel-header">
        <div className="dae-panel-header-top">
          <div className="dae-panel-title-wrap">
            <CubeIcon size={17} className="dae-panel-title-icon" />
            <span className="dae-panel-title">3D Models (.DAE)</span>
          </div>

          <div className="dae-panel-header-actions">
            {onOpenDaeDialog && (
              <Button
                variant="secondary"
                size="sm"
                icon={<FolderIcon size={12} />}
                onClick={onOpenDaeDialog}
                title="Browse .DAE file from disk"
              >
                Open DAE
              </Button>
            )}

            <label
              className="ui-btn ui-btn--secondary ui-btn--sm"
              title="Upload .DAE from browser"
            >
              <span>Upload</span>
              <input
                type="file"
                accept=".dae"
                onChange={handleBrowserDaeInput}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>

        {/* Project DAE Dropdown Selector if workspace has files */}
        {discoveredDaeFiles && discoveredDaeFiles.length > 0 ? (
          <div className="dae-model-picker-row">
            <label className="dae-model-picker-label">Model:</label>
            <CustomSelect
              value={selectedDaePath || ''}
              onChange={(val) => onSelectDaePath && onSelectDaePath(val)}
              style={{ flex: 1 }}
            >
              <option value="__none__">-- No Visual Mesh --</option>
              {discoveredDaeFiles.map((d) => (
                <option key={d.path || d.name} value={d.path}>
                  {d.name}
                </option>
              ))}
              {discoveredDaeFiles.length > 1 && (
                <option value="__all__">All Project Models ({discoveredDaeFiles.length})</option>
              )}
            </CustomSelect>
          </div>
        ) : (
          <div className="dae-model-fallback-text">
            {visualMeshName
              ? `Active: ${visualMeshName}`
              : 'No .dae in folder — click Open DAE or Upload'}
          </div>
        )}
      </div>

      {/* Main Body - Scrollable content with Part 1 and Part 2 */}
      <div className="dae-panel-scroll">
        {!hasLoadedDae ? (
          discoveredDaeFiles && discoveredDaeFiles.length > 0 ? (
            <div className="dae-empty-card dae-empty-card--loading">
              <EmptyState
                icon={<Spinner size="lg" />}
                title={`Loading 3D Model (${selectedDaeName || discoveredDaeFiles[0]?.name})...`}
                description="Reading submeshes and geometric data from project file."
                action={
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() =>
                      onSelectDaePath &&
                      onSelectDaePath(selectedDaePath || discoveredDaeFiles[0].path)
                    }
                  >
                    Load {selectedDaeName || discoveredDaeFiles[0]?.name}
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="dae-empty-card">
              <input
                ref={emptyFileInputRef}
                type="file"
                accept=".dae"
                onChange={handleBrowserDaeInput}
                style={{ display: 'none' }}
              />
              <EmptyState
                icon={<CubeIcon size={32} />}
                title="No 3D Model Loaded"
                description="Open a .DAE Collada vehicle mesh from your project folder or upload one to spawn submeshes and generate matching JBeam files."
                action={
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => {
                      if (onOpenDaeDialog && window.jbeamAPI?.openDaeDialog) {
                        onOpenDaeDialog();
                      } else if (emptyFileInputRef.current) {
                        emptyFileInputRef.current.click();
                      }
                    }}
                  >
                    Choose .DAE File...
                  </Button>
                }
              />
            </div>
          )
        ) : (
          <>
            {/* ======================================================== */}
            {/* PART 1: Submesh Explorer & Multi-Mesh 3D Spawner         */}
            {/* ======================================================== */}
            <div className="dae-section-part1">
              <div className="dae-section-header">
                <div className="dae-section-title-group">
                  <span className="dae-section-title">1. 3D Submesh Explorer</span>
                  <span className={`dae-count-badge ${spawnedCount > 0 ? 'is-active' : ''}`}>
                    {spawnedCount} / {visualMeshSubnames.length} in 3D
                  </span>
                </div>

                <div className="dae-quick-links">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onSpawnAll}
                    title="Spawn all submeshes in 3D Viewport"
                  >
                    Spawn All
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onDespawnAll}
                    title="Clear / hide all meshes from 3D Viewport"
                  >
                    Despawn All
                  </Button>
                </div>
              </div>

              {/* Filter Bar with Search and Quick Tabs */}
              <Input
                type="search"
                size="sm"
                placeholder="Filter parts (hood, door, box, pipes...)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                aria-label="Filter submesh parts"
              />

              <div className="dae-filter-tabs" role="tablist" aria-label="Submesh Filter">
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterTab === 'all'}
                  onClick={() => setFilterTab('all')}
                  className={`dae-filter-tab-btn ${filterTab === 'all' ? 'is-active' : ''}`}
                >
                  All ({visualMeshSubnames.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterTab === 'spawned'}
                  onClick={() => setFilterTab('spawned')}
                  className={`dae-filter-tab-btn ${filterTab === 'spawned' ? 'is-active is-active--spawned' : ''}`}
                >
                  Spawned ({spawnedCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterTab === 'selected'}
                  onClick={() => setFilterTab('selected')}
                  className={`dae-filter-tab-btn ${filterTab === 'selected' ? 'is-active is-active--selected' : ''}`}
                >
                  For JBeam ({selectedCount})
                </button>
              </div>

              {/* Hierarchy View Mode & Root Prefix Bar */}
              <div className="dae-hierarchy-bar">
                <div className="dae-hierarchy-left">
                  {explorerViewMode === 'tree' && submeshTree.rootPrefix && (
                    <span
                      className="dae-prefix-pill"
                      title={`Common prefix "${submeshTree.rootPrefix}_" unwrapped for cleaner grouping`}
                    >
                      {submeshTree.rootPrefix}_*
                    </span>
                  )}
                  {explorerViewMode === 'tree' &&
                    allFolderIds.length > 0 &&
                    !searchQuery.trim() && (
                      <Button variant="secondary" size="sm" onClick={handleToggleExpandAll}>
                        {areAllFoldersExpanded ? 'Collapse All' : 'Expand All'}
                      </Button>
                    )}
                </div>

                <div className="dae-view-toggle" role="group" aria-label="Submesh View Mode">
                  <button
                    type="button"
                    aria-pressed={explorerViewMode === 'tree'}
                    onClick={() => setExplorerViewMode('tree')}
                    className={`dae-view-toggle-btn ${explorerViewMode === 'tree' ? 'is-active' : ''}`}
                    title="Group submeshes into multi-level underscore prefix folders"
                  >
                    Tree
                  </button>
                  <button
                    type="button"
                    aria-pressed={explorerViewMode === 'flat'}
                    onClick={() => setExplorerViewMode('flat')}
                    className={`dae-view-toggle-btn ${explorerViewMode === 'flat' ? 'is-active' : ''}`}
                    title="Show flat list of all submeshes"
                  >
                    Flat
                  </button>
                </div>
              </div>

              {/* Submeshes List (Hierarchical Underscore Tree or Flat Explorer) */}
              <div className="submeshes-scroll-box">
                {filteredSubnames.length === 0 ? (
                  <EmptyState
                    description={
                      searchQuery
                        ? `No meshes match "${searchQuery}"`
                        : 'No meshes in this view filter'
                    }
                  />
                ) : (
                  <SubmeshTreeList
                    filteredSubnames={filteredSubnames}
                    submeshTree={submeshTree}
                    explorerViewMode={explorerViewMode}
                    searchQuery={searchQuery}
                    expandedFolderIds={expandedFolderIds}
                    toggleFolderExpand={toggleFolderExpand}
                    spawnedMeshNames={spawnedMeshNames}
                    selectedMeshes={selectedMeshes}
                    visualMeshSubmeshDetails={visualMeshSubmeshDetails}
                    highlightedSubmesh={highlightedSubmesh}
                    onHighlightSubmesh={onHighlightSubmesh}
                    onHoverSubmesh={onHoverSubmesh}
                    onToggleSpawnMesh={onToggleSpawnMesh}
                    onToggleGroupSpawn={onToggleGroupSpawn}
                    handleToggleMeshSelection={handleToggleMeshSelection}
                    handleToggleGroupSelection={handleToggleGroupSelection}
                  />
                )}
              </div>

              {/* Viewport Render Controls */}
              <div className="dae-render-controls">
                <div className="dae-opacity-row">
                  <label className="dae-opacity-label">Opacity:</label>
                  <RangeSlider
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={meshOpacity}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    ariaLabel="Visual Mesh Opacity"
                    onChange={(val) => onMeshOpacityChange && onMeshOpacityChange(val)}
                  />
                </div>

                <Checkbox
                  checked={meshWireframe}
                  label="Wireframe"
                  onChange={(checked) => onMeshWireframeChange && onMeshWireframeChange(checked)}
                />
              </div>
            </div>

            {/* ======================================================== */}
            {/* PART 2: Create JBeam File for Selected 3D Meshes         */}
            <MeshJBeamGeneratorSection
              selectedCount={selectedCount}
              spawnedCount={spawnedCount}
              selectedMeshes={selectedMeshes}
              handleSelectAllSpawned={handleSelectAllSpawned}
              handleClearSelection={handleClearSelection}
              handleRemoveMeshFromSelection={handleRemoveMeshFromSelection}
              compositeBBox={compositeBBox}
              customPartName={customPartName}
              setCustomPartName={setCustomPartName}
              derivedPartName={derivedPartName}
              activePartKey={activePartKey}
              customSlotType={customSlotType}
              setCustomSlotType={setCustomSlotType}
              customDescription={customDescription}
              setCustomDescription={setCustomDescription}
              creationSuccessMsg={creationSuccessMsg}
              creationErrorMsg={creationErrorMsg}
              handleGenerateJBeam={handleGenerateJBeam}
              isCreatingJBeam={isCreatingJBeam}
            />
          </>
        )}
      </div>
    </div>
  );
}

export default DaeMeshPanel;
