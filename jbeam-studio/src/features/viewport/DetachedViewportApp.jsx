import React, { useState, useCallback } from 'react';
import AppBrandName from '../../components/AppBrandName.jsx';
import JBeamViewport from './JBeamViewport.jsx';
import { StructureTree } from '../explorer/StructureTree.jsx';
import { ElementInspector } from '../inspector/ElementInspector.jsx';
import { AssemblyManager } from '../assembly/AssemblyManager.jsx';
import { DaeMeshPanel } from '../meshes/DaeMeshPanel.jsx';
import ErrorBoundary from '../../components/ErrorBoundary.jsx';
import {
  RestoreIcon,
  StructureIcon,
  InspectorIcon,
  AssemblyIcon,
  CubeIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DockIcon,
  MinimizeIcon,
  MaximizeIcon
} from '../../components/Icons.jsx';
import { useDetachedViewportSync } from './hooks/useDetachedViewportSync.js';

export function DetachedViewportApp() {
  const {
    jbeamParts,
    compositeVehicleParts,
    activeTabTitle,
    selectedNodeId,
    selectedBeamInfo,
    selectedSurfaceInfo,
    selectedWheelInfo,
    selectedTorsionBarInfo,
    selectedSlideNodeInfo,
    selectedMechanismInfo,
    appSettings,
    symmetryEnabled,
    setSymmetryEnabled,
    activeTool,
    setActiveTool,
    liveCoords,
    workspacePath,
    beamngFolder,
    activeConfigPaints,
    discoveredDaeFiles,
    selectedDaePath,
    spawnedMeshNames,
    meshOpacity,
    meshWireframe,
    visualMeshDaeText,
    visualMeshName,
    visualMeshSubnames,
    visualMeshSubmeshDetails,
    highlightedSubmesh,
    isolateMatchingMesh,
    viewportSource,
    setViewportSource,
    isMaximized,
    partVisibility,
    assemblyTree,
    configurations,
    activeConfigName,
    rootParts,
    activeRootPart,
    sendMessage,
    handleSelectNode,
    handleSelectBeam,
    handleSelectSurface,
    handleSelectWheel,
    handleSelectTorsionBar,
    handleSelectSlideNode,
    handleSelectMechanism,
    handleUpdateAppSettings,
    handleBatchUpdateNodes,
    handleCommitNodeMove,
    handleLiveNodeMove,
    handleTogglePartVisibility,
    handleToggleAllVisibility,
    handleDockToMainWindow,
    handleToggleIsolateMesh,
    handleChangeViewportSource,
    handleHighlightSubmesh,
    handleAddNode,
    handleAddBeam,
    handleAddTriangle,
    handleAddQuad,
    handleDeleteSelected,
    handleExtrudeNodes,
    handleQuickConnect,
    handleSubdivideBeam,
    handleChangeBeamType,
    handleRenameNode,
    handleBatchRenameNode,
    handleSelectSlotPart,
    handleSelectConfig,
    handleSelectRootPart,
    handleUndo,
    handleRedo,
    handleOpenDaeDialog,
    handleUnloadDae,
    handleLoadDaeContent,
    handleUpdateSubmeshNames,
    handleSelectDiscoveredDae,
    handleUploadDaeFile,
    handleToggleSpawnMesh,
    handleSpawnAllMeshes,
    handleDespawnAllMeshes,
    handleSetMeshOpacity,
    handleSetMeshWireframe,
    handleCreateJBeamForMesh,
    setVisualMeshSubmeshDetails
  } = useDetachedViewportSync();

  // Dual Sidebar Layout (Proper 3D Studio Separation)
  // Left: Scene Hierarchy & Models (Assembly & Meshes)
  // Right: Inspection & Structure Details (Inspector & Structure)
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState(360);
  const [isResizingLeft, setIsResizingLeft] = useState(false);
  const [activeLeftTab, setActiveLeftTab] = useState('assembly'); // 'assembly' | 'meshes'

  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
  const [rightSidebarWidth, setRightSidebarWidth] = useState(340);
  const [isResizingRight, setIsResizingRight] = useState(false);
  const [activeRightTab, setActiveRightTab] = useState('inspector'); // 'inspector' | 'structure'

  const handleMinimize = useCallback(() => {
    if (typeof window !== 'undefined' && window.jbeamAPI?.minimizeWindow) {
      window.jbeamAPI.minimizeWindow();
    }
  }, []);

  const handleMaximize = useCallback(() => {
    if (typeof window !== 'undefined' && window.jbeamAPI?.maximizeWindow) {
      window.jbeamAPI.maximizeWindow();
    }
  }, []);

  const handleStartResizeLeft = useCallback(
    (startEvent) => {
      startEvent.preventDefault();
      setIsResizingLeft(true);
      const startX = startEvent.clientX;
      const startW = leftSidebarWidth;

      const onPointerMove = (moveEvent) => {
        const delta = moveEvent.clientX - startX;
        setLeftSidebarWidth(Math.max(220, Math.min(650, startW + delta)));
      };

      const onPointerUp = () => {
        setIsResizingLeft(false);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [leftSidebarWidth]
  );

  // Right Sidebar Drag Resizing
  const handleStartResizeRight = useCallback(
    (startEvent) => {
      startEvent.preventDefault();
      setIsResizingRight(true);
      const startX = startEvent.clientX;
      const startW = rightSidebarWidth;

      const onPointerMove = (moveEvent) => {
        const delta = startX - moveEvent.clientX;
        setRightSidebarWidth(Math.max(240, Math.min(650, startW + delta)));
      };

      const onPointerUp = () => {
        setIsResizingRight(false);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [rightSidebarWidth]
  );

  // Left Tab Switching with automatic Assembly source switch
  const handleSwitchLeftTab = useCallback(
    (targetTab) => {
      setActiveLeftTab((prevTab) => {
        if (prevTab === targetTab) return prevTab;
        return targetTab;
      });
      if (targetTab === 'assembly') {
        setViewportSource('assembly');
        sendMessage({ type: 'SET_VIEWPORT_SOURCE', viewportSource: 'assembly' });
      } else {
        setViewportSource('activeDocument');
        sendMessage({ type: 'SET_VIEWPORT_SOURCE', viewportSource: 'activeDocument' });
      }
    },
    [sendMessage]
  );

  // Flexbody Mesh Isolation Toggle

  // Calculate stats for assembly / inspector
  const nodeCount = React.useMemo(() => {
    if (!jbeamParts) return 0;
    let count = 0;
    for (const key of Object.keys(jbeamParts)) {
      if (key === '__meta') continue;
      count += Object.keys(jbeamParts[key]?.nodes || {}).filter((k) => k !== '__meta').length;
    }
    return count;
  }, [jbeamParts]);

  const beamCount = React.useMemo(() => {
    if (!jbeamParts) return 0;
    let count = 0;
    for (const key of Object.keys(jbeamParts)) {
      if (key === '__meta') continue;
      const b = jbeamParts[key]?.beams;
      if (Array.isArray(b)) {
        count += b.length;
      } else if (b && typeof b === 'object') {
        count += Object.keys(b).filter((k) => k !== '__meta').length;
      }
    }
    return count;
  }, [jbeamParts]);

  const hiddenPartNames = React.useMemo(() => {
    const hidden = new Set();
    Object.entries(partVisibility).forEach(([partName, visible]) => {
      if (visible === false) hidden.add(partName);
    });
    return hidden;
  }, [partVisibility]);

  return (
    <div className="detached-window-root">
      {/* Detached Window Titlebar Header (Sleek frameless custom titlebar matching main app) */}
      <header
        className="detached-window-header app-top-header window-titlebar"
        onDoubleClick={handleMaximize}
      >
        <div className="detached-window-title titlebar-left">
          <div className="titlebar-brand" title="JBeam.editor — 3D Viewport">
            <img
              src="./icons/detached-logo.png"
              alt="3D Viewport Logo"
              className="detached-window-logo-img"
            />
          </div>
          <span className="detached-window-heading">
            <AppBrandName /> <span className="titlebar-sep">—</span> <span>3D Viewport</span>
          </span>
          {activeTabTitle && (
            <>
              <span className="titlebar-sep">—</span>
              <span className="detached-window-doc-badge">{activeTabTitle}</span>
            </>
          )}
        </div>

        {/* Center Draggable Region */}
        <div className="detached-window-drag-region" />

        {/* Right Section: Window Controls */}
        <div className="detached-window-actions titlebar-right">
          <div className="window-controls-group">
            <button
              type="button"
              onClick={handleMinimize}
              className="window-control-btn minimize"
              title="Minimize"
              aria-label="Minimize"
            >
              <MinimizeIcon size={12} />
            </button>
            <button
              type="button"
              onClick={handleMaximize}
              className="window-control-btn maximize"
              title={isMaximized ? 'Restore' : 'Maximize'}
              aria-label={isMaximized ? 'Restore' : 'Maximize'}
            >
              {isMaximized ? <RestoreIcon size={11} /> : <MaximizeIcon size={11} />}
            </button>
            <button
              type="button"
              onClick={handleDockToMainWindow}
              className="window-control-btn dock-window-btn"
              title="Dock back to Main Window (Esc)"
              aria-label="Dock back to Main Window"
            >
              <DockIcon size={13} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Detached Workspace Body with Dual Sidebar Layout */}
      <div
        className={`detached-workspace-body ${isResizingLeft || isResizingRight ? 'is-resizing' : ''}`}
      >
        {/* Left Sidebar: Scene Hierarchy & Visual Models (Assembly & Meshes) */}
        <aside
          className={`left-sidebar ${leftSidebarOpen ? 'is-expanded' : 'is-collapsed'}`}
          style={{ width: leftSidebarOpen ? `${leftSidebarWidth}px` : '46px' }}
        >
          {/* Expanded Pane */}
          <div
            className="sidebar-pane-expanded"
            style={{ width: `${leftSidebarWidth}px` }}
            aria-hidden={!leftSidebarOpen}
          >
            <div className="sidebar-tabs-bar">
              <div className="sidebar-tabs">
                <button
                  type="button"
                  onClick={() => handleSwitchLeftTab('assembly')}
                  className={`sidebar-tab-btn ${activeLeftTab === 'assembly' ? 'active' : ''}`}
                  title="Vehicle Assembly & Slots"
                >
                  <AssemblyIcon size={17} />
                  <span>Assembly</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchLeftTab('meshes')}
                  className={`sidebar-tab-btn ${activeLeftTab === 'meshes' ? 'active' : ''}`}
                  title="3D Models & DAE Submeshes"
                >
                  <CubeIcon size={17} />
                  <span>Meshes</span>
                </button>
              </div>
              <button
                type="button"
                className="sidebar-toggle-close-btn"
                onClick={() => setLeftSidebarOpen(false)}
                title="Collapse Left Sidebar"
              >
                <ChevronLeftIcon size={15} />
              </button>
            </div>

            <div className="sidebar-content">
              {activeLeftTab === 'assembly' && (
                <AssemblyManager
                  configurations={configurations}
                  activeConfigName={activeConfigName}
                  onSelectConfiguration={handleSelectConfig}
                  rootParts={rootParts}
                  activeRootPart={activeRootPart}
                  onSelectRootPart={handleSelectRootPart}
                  onSelectPartForSlot={handleSelectSlotPart}
                  assemblyTree={assemblyTree}
                  partVisibility={partVisibility}
                  onTogglePartVisibility={handleTogglePartVisibility}
                  onToggleAllVisibility={handleToggleAllVisibility}
                  totalAssembledStats={{
                    parts: compositeVehicleParts
                      ? Object.keys(compositeVehicleParts).length
                      : jbeamParts
                        ? Object.keys(jbeamParts).filter((k) => k !== '__meta').length
                        : 0,
                    nodes: nodeCount,
                    beams: beamCount
                  }}
                />
              )}
              {activeLeftTab === 'meshes' && (
                <DaeMeshPanel
                  workspacePath={workspacePath}
                  discoveredDaeFiles={discoveredDaeFiles}
                  selectedDaePath={selectedDaePath}
                  onSelectDaePath={handleSelectDiscoveredDae}
                  onLoadDaeContent={handleLoadDaeContent}
                  onUploadDaeFile={handleUploadDaeFile}
                  onOpenDaeDialog={handleOpenDaeDialog}
                  visualMeshName={visualMeshName}
                  visualMeshSubnames={visualMeshSubnames}
                  visualMeshSubmeshDetails={visualMeshSubmeshDetails}
                  spawnedMeshNames={spawnedMeshNames}
                  onToggleSpawnMesh={handleToggleSpawnMesh}
                  onSpawnAll={handleSpawnAllMeshes}
                  onDespawnAll={handleDespawnAllMeshes}
                  meshOpacity={meshOpacity}
                  onMeshOpacityChange={handleSetMeshOpacity}
                  meshWireframe={meshWireframe}
                  onMeshWireframeChange={handleSetMeshWireframe}
                  onCreateJBeamForMesh={handleCreateJBeamForMesh}
                />
              )}
            </div>
          </div>

          {/* Collapsed Activity Strip */}
          <div
            className="collapsed-sidebar-strip left-collapsed-strip"
            title="Left Sidebar"
            aria-hidden={leftSidebarOpen}
          >
            <div className="collapsed-strip-items">
              <button
                type="button"
                className={`collapsed-tab-btn ${activeLeftTab === 'assembly' ? 'active' : ''}`}
                onClick={() => {
                  handleSwitchLeftTab('assembly');
                  setLeftSidebarOpen(true);
                }}
                title="Vehicle Assembly & Slots"
                aria-label="Vehicle Assembly"
              >
                <AssemblyIcon size={18} />
              </button>
              <button
                type="button"
                className={`collapsed-tab-btn ${activeLeftTab === 'meshes' ? 'active' : ''}`}
                onClick={() => {
                  handleSwitchLeftTab('meshes');
                  setLeftSidebarOpen(true);
                }}
                title="3D Models & DAE Submeshes"
                aria-label="3D Meshes"
              >
                <CubeIcon size={18} />
              </button>
            </div>

            <button
              type="button"
              className="collapsed-strip-expand-btn"
              onClick={() => setLeftSidebarOpen(true)}
              title="Expand Left Sidebar"
              aria-label="Expand Left Sidebar"
            >
              <ChevronRightIcon size={14} />
            </button>
          </div>
        </aside>

        {/* Resizer Handle between Left Sidebar and Viewport */}
        {leftSidebarOpen && (
          <div
            className="resizer-col left-resizer is-open"
            onPointerDown={handleStartResizeLeft}
            title="Drag to resize left sidebar"
          />
        )}

        {/* Center 3D Viewport */}
        <main className="center-workspace" style={{ flex: 1, position: 'relative' }}>
          <ErrorBoundary title="3D Viewport Scene Error">
            <JBeamViewport
              jbeamParts={jbeamParts}
              compositeVehicleParts={compositeVehicleParts}
              selectedNodeId={selectedNodeId}
              selectedBeamKey={selectedBeamInfo?.beamKey}
              selectedBeamInfo={selectedBeamInfo}
              selectedSurfaceInfo={selectedSurfaceInfo}
              selectedWheelInfo={selectedWheelInfo}
              selectedTorsionBarInfo={selectedTorsionBarInfo}
              selectedSlideNodeInfo={selectedSlideNodeInfo}
              onSelectNode={handleSelectNode}
              onSelectBeam={handleSelectBeam}
              onSelectSurface={handleSelectSurface}
              onSelectWheel={handleSelectWheel}
              onSelectTorsionBar={handleSelectTorsionBar}
              onSelectSlideNode={handleSelectSlideNode}
              onSelectMechanism={handleSelectMechanism}
              appSettings={appSettings}
              onUpdateAppSettings={handleUpdateAppSettings}
              onNodeMoved={handleCommitNodeMove}
              onLiveNodeMove={handleLiveNodeMove}
              symmetryEnabled={symmetryEnabled}
              onToggleSymmetry={() => {
                setSymmetryEnabled((prev) => {
                  const next = !prev;
                  sendMessage({ type: 'TOGGLE_SYMMETRY', symmetryEnabled: next });
                  return next;
                });
              }}
              activeTool={activeTool}
              onToolChange={(tool) => {
                setActiveTool(tool);
                sendMessage({ type: 'SET_ACTIVE_TOOL', tool });
              }}
              onAddNode={handleAddNode}
              onAddBeam={handleAddBeam}
              onAddTriangle={handleAddTriangle}
              onAddQuad={handleAddQuad}
              onSubdivideBeam={handleSubdivideBeam}
              onQuickConnect={handleQuickConnect}
              onExtrudeNodes={handleExtrudeNodes}
              onDeleteSelected={handleDeleteSelected}
              onChangeBeamType={handleChangeBeamType}
              onBatchRenameNode={handleBatchRenameNode}
              visualMeshDaeText={visualMeshDaeText}
              visualMeshName={visualMeshName}
              onLoadVisualMesh={handleLoadDaeContent}
              onUnloadVisualMesh={handleUnloadDae}
              discoveredDaeFiles={discoveredDaeFiles}
              selectedDaePath={selectedDaePath}
              onSelectProjectDae={handleSelectDiscoveredDae}
              onOpenDaeDialog={handleOpenDaeDialog}
              highlightedSubmesh={highlightedSubmesh}
              onHighlightSubmesh={handleHighlightSubmesh}
              onUpdateSubmeshNames={handleUpdateSubmeshNames}
              onUpdateSubmeshDetails={setVisualMeshSubmeshDetails}
              spawnedMeshNames={spawnedMeshNames}
              isMeshesTabActive={activeLeftTab === 'meshes'}
              meshOpacity={meshOpacity}
              onMeshOpacityChange={handleSetMeshOpacity}
              meshWireframe={meshWireframe}
              onMeshWireframeChange={handleSetMeshWireframe}
              isolateMatchingMesh={isolateMatchingMesh}
              onToggleIsolateMesh={handleToggleIsolateMesh}
              viewportSource={viewportSource}
              onChangeViewportSource={handleChangeViewportSource}
              hasAssembly={Boolean(
                compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0
              )}
              workspacePath={workspacePath}
              beamngFolder={beamngFolder}
              activeConfigPaints={activeConfigPaints}
              hiddenPartNames={hiddenPartNames}
              onTogglePartVisibility={handleTogglePartVisibility}
              onUndo={handleUndo}
              onRedo={handleRedo}
            />
          </ErrorBoundary>
        </main>

        {/* Resizer Handle between Viewport and Right Sidebar */}
        {rightSidebarOpen && (
          <div
            className="resizer-col right-resizer is-open"
            onPointerDown={handleStartResizeRight}
            title="Drag to resize right sidebar"
          />
        )}

        {/* Right Sidebar: Details & Inspection (Inspector & Structure Tree) */}
        <aside
          className={`right-sidebar ${rightSidebarOpen ? 'is-expanded' : 'is-collapsed'}`}
          style={{ width: rightSidebarOpen ? `${rightSidebarWidth}px` : '46px' }}
        >
          {/* Expanded Pane */}
          <div
            className="sidebar-pane-expanded"
            style={{ width: `${rightSidebarWidth}px` }}
            aria-hidden={!rightSidebarOpen}
          >
            <div className="sidebar-tabs-bar">
              <button
                type="button"
                className="sidebar-toggle-close-btn"
                onClick={() => setRightSidebarOpen(false)}
                title="Collapse Right Sidebar"
              >
                <ChevronRightIcon size={15} />
              </button>
              <div className="sidebar-tabs">
                <button
                  type="button"
                  onClick={() => setActiveRightTab('inspector')}
                  className={`sidebar-tab-btn ${activeRightTab === 'inspector' ? 'active' : ''}`}
                  title="Element Inspector"
                >
                  <InspectorIcon size={17} />
                  <span>Inspector</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveRightTab('structure')}
                  className={`sidebar-tab-btn ${activeRightTab === 'structure' ? 'active' : ''}`}
                  title="Structure Tree (Nodes, Beams, Triangles)"
                >
                  <StructureIcon size={17} />
                  <span>Structure</span>
                </button>
              </div>
            </div>

            <div className="sidebar-content">
              {activeRightTab === 'inspector' && (
                <ElementInspector
                  selectedNodeId={selectedNodeId}
                  selectedBeamInfo={selectedBeamInfo}
                  selectedSurfaceInfo={selectedSurfaceInfo}
                  selectedWheelInfo={selectedWheelInfo}
                  selectedTorsionBarInfo={selectedTorsionBarInfo}
                  selectedSlideNodeInfo={selectedSlideNodeInfo}
                  selectedMechanismInfo={selectedMechanismInfo}
                  onBatchUpdateNodes={handleBatchUpdateNodes}
                  readOnly={activeLeftTab === 'meshes' || viewportSource === 'assembly'}
                  jbeamParts={jbeamParts}
                  onNodeCoordinateChange={handleCommitNodeMove}
                  onRenameNode={handleRenameNode}
                  liveCoords={liveCoords}
                  symmetryEnabled={symmetryEnabled}
                  onToggleSymmetry={() => {
                    setSymmetryEnabled((prev) => {
                      const next = !prev;
                      sendMessage({ type: 'TOGGLE_SYMMETRY', symmetryEnabled: next });
                      return next;
                    });
                  }}
                  visualMeshName={visualMeshName}
                  visualMeshSubnames={visualMeshSubnames}
                  visualMeshSubmeshDetails={visualMeshSubmeshDetails}
                  onOpenDaeDialog={handleOpenDaeDialog}
                  onUnloadVisualMesh={handleUnloadDae}
                  highlightedSubmesh={highlightedSubmesh}
                  onHighlightSubmesh={handleHighlightSubmesh}
                  onSelectNode={handleSelectNode}
                  isolateMatchingMesh={isolateMatchingMesh}
                  onToggleIsolateMesh={handleToggleIsolateMesh}
                />
              )}
              {activeRightTab === 'structure' && (
                <StructureTree
                  jbeamParts={jbeamParts}
                  selectedNodeId={selectedNodeId}
                  selectedBeamKey={selectedBeamInfo?.beamKey}
                  selectedSurfaceInfo={selectedSurfaceInfo}
                  onSelectNode={handleSelectNode}
                  onSelectBeam={handleSelectBeam}
                  onSelectSurface={handleSelectSurface}
                />
              )}
            </div>
          </div>

          {/* Collapsed Activity Strip */}
          <div
            className="collapsed-sidebar-strip right-collapsed-strip"
            title="Right Sidebar"
            aria-hidden={rightSidebarOpen}
          >
            <div className="collapsed-strip-items">
              <button
                type="button"
                className={`collapsed-tab-btn ${activeRightTab === 'inspector' ? 'active' : ''}`}
                onClick={() => {
                  setActiveRightTab('inspector');
                  setRightSidebarOpen(true);
                }}
                title="Element Inspector"
                aria-label="Element Inspector"
              >
                <InspectorIcon size={18} />
              </button>
              <button
                type="button"
                className={`collapsed-tab-btn ${activeRightTab === 'structure' ? 'active' : ''}`}
                onClick={() => {
                  setActiveRightTab('structure');
                  setRightSidebarOpen(true);
                }}
                title="Structure Tree (Nodes, Beams, Triangles)"
                aria-label="Structure Tree"
              >
                <StructureIcon size={18} />
              </button>
            </div>

            <button
              type="button"
              className="collapsed-strip-expand-btn"
              onClick={() => setRightSidebarOpen(true)}
              title="Expand Right Sidebar"
              aria-label="Expand Right Sidebar"
            >
              <ChevronLeftIcon size={14} />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default DetachedViewportApp;
