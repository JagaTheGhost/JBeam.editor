import React, { useCallback, useMemo } from 'react';
import AppBrandName from '../../components/AppBrandName.jsx';
import JBeamViewport from './JBeamViewport.jsx';
import { MechanicalViewport3D } from '../mechanical/MechanicalViewport3D.jsx';
import { SystemsViewport3D } from '../systems/SystemsViewport3D.jsx';
import { PartsLibraryInspector3D } from '../partsLibrary/PartsLibraryInspector3D.jsx';
import ErrorBoundary from '../../components/ErrorBoundary.jsx';
import GlobalTooltip from '../../components/GlobalTooltip.jsx';
import './detachedViewportOverrides.css';
import {
  RestoreIcon,
  DockIcon,
  MinimizeIcon,
  MaximizeIcon
} from '../../components/Icons.jsx';
import { useDetachedViewportSync } from './hooks/useDetachedViewportSync.js';

const WORKSPACE_LABELS = {
  jbeam: 'JBeam',
  assembly: 'Assembly',
  mechanical: 'Mechanical',
  systems: 'Systems',
  parts_library: 'Parts Library'
};

export function DetachedViewportApp() {
  const {
    activeWorkspace,
    jbeamParts,
    compositeVehicleParts,
    activeTabTitle,
    selectedNodeId,
    selectedBeamInfo,
    selectedSurfaceInfo,
    selectedWheelInfo,
    selectedTorsionBarInfo,
    selectedSlideNodeInfo,
    appSettings,
    symmetryEnabled,
    setSymmetryEnabled,
    activeTool,
    setActiveTool,
    gridSnap,
    setGridSnap,
    initialCameraState,
    handleCameraStateChange,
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
    highlightedSubmesh,
    isolateMatchingMesh,
    viewportSource,
    isMaximized,
    partVisibility,
    sendMessage,
    handleSelectNode,
    handleSelectBeam,
    handleSelectSurface,
    handleSelectWheel,
    handleSelectTorsionBar,
    handleSelectSlideNode,
    handleSelectMechanism,
    handleUpdateAppSettings,
    handleCommitNodeMove,
    handleLiveNodeMove,
    handleTogglePartVisibility,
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
    handleBatchRenameNode,
    handleUndo,
    handleRedo,
    handleUnloadDae,
    handleLoadDaeContent,
    handleSelectDiscoveredDae,
    handleSetMeshOpacity,
    handleSetMeshWireframe,
    mechanicalState,
    systemsState,
    partsLibraryState,
    handleMechNodeClicked,
    handleMechClearSelection,
    handleSysSelectItem,
    handleSysChangeToolMode,
    handleSysChangeGizmoMode,
    handleSysToggleLayerVis,
    handleSysChangeMeshRenderMode,
    handleSysToggleLightSwitch,
    handleSysToggleOpenable,
    handleSysToggleSoloPart,
    handleSysUpdateItemTransform,
    handleSysPlaceNewItem,
    handleSysCreateFromForm,
    handleSysClearPendingPlacement,
    handleSysDeleteItem,
    handleSysSelectConfigFile,
    handlePartsLibraryTransform
  } = useDetachedViewportSync();

  const handleMinimize = useCallback(() => {
    window.jbeamAPI?.minimizeWindow?.();
  }, []);

  const handleMaximize = useCallback(() => {
    window.jbeamAPI?.maximizeWindow?.();
  }, []);

  const hiddenPartNames = useMemo(() => {
    const hidden = new Set();
    Object.entries(partVisibility).forEach(([partName, visible]) => {
      if (visible === false) hidden.add(partName);
    });
    return hidden;
  }, [partVisibility]);

  const workspaceLabel = WORKSPACE_LABELS[activeWorkspace] || '3D';
  const isReadOnlyViewport =
    activeWorkspace !== 'jbeam' || viewportSource === 'assembly';

  const a11yClasses = [
    'detached-window-root',
    appSettings?.highContrastUi ? 'a11y-high-contrast' : '',
    appSettings?.reducedMotion ? 'a11y-reduced-motion' : '',
    appSettings?.alwaysShowFocusRings ? 'a11y-focus-rings' : '',
    appSettings?.largeHitTargets ? 'a11y-large-targets' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={a11yClasses}>
      {/* Slim Custom Titlebar matching main app */}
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
          <span className="detached-window-doc-badge">{workspaceLabel}</span>
          {activeTabTitle && (
            <>
              <span className="titlebar-sep">—</span>
              <span className="detached-window-doc-badge">{activeTabTitle}</span>
            </>
          )}
        </div>

        <div className="detached-window-drag-region" />

        <div className="detached-window-actions titlebar-right">
          <div className="window-controls-group" role="group" aria-label="Window controls">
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
              title="Dock back to Main Window (Ctrl+W)"
              aria-label="Dock back to Main Window"
            >
              <DockIcon size={13} />
            </button>
          </div>
        </div>
      </header>

      {/* Full-bleed 3D Viewport + built-in 3D Environment Tools */}
      <div className="detached-workspace-body">
        <main className="center-workspace detached-center-main">
          <ErrorBoundary title="3D Viewport Scene Error">
            {activeWorkspace === 'mechanical' ? (
              <MechanicalViewport3D
                viewportBg={appSettings?.viewportBg || 'editorGray'}
                targetParts={jbeamParts}
                overview={mechanicalState?.overview || null}
                selectedCategory={mechanicalState?.selectedCategory || null}
                selectedItem={mechanicalState?.selectedItem || null}
                kinematicsPreview={mechanicalState?.kinematicsPreview || null}
                focusTrigger={mechanicalState?.focusTrigger || null}
                visualMeshDaeText={visualMeshDaeText}
                visualMeshName={visualMeshName}
                workspacePath={workspacePath}
                beamngFolder={beamngFolder}
                activeConfigPaints={activeConfigPaints}
                suggestedLayer={mechanicalState?.suggestedLayer || null}
                pickMode={
                  mechanicalState?.pickMode || {
                    active: false,
                    label: 'Click 2 nodes in 3D to anchor hydro / shock / mount'
                  }
                }
                pickedNodeIds={mechanicalState?.pickedNodeIds || []}
                onNodeClicked={handleMechNodeClicked}
                onClearSelection={handleMechClearSelection}
              />
            ) : activeWorkspace === 'systems' ? (
              <SystemsViewport3D
                viewportBg={appSettings?.viewportBg || 'editorGray'}
                targetParts={jbeamParts}
                overview={systemsState?.overview || null}
                selectedItem={systemsState?.selectedItem || null}
                onSelectItem={handleSysSelectItem}
                toolMode={systemsState?.toolMode || 'select'}
                onChangeToolMode={handleSysChangeToolMode}
                gizmoMode={systemsState?.gizmoMode || 'translate'}
                onChangeGizmoMode={handleSysChangeGizmoMode}
                layerVis={systemsState?.layerVis || {}}
                onToggleLayerVis={handleSysToggleLayerVis}
                meshRenderMode={systemsState?.meshRenderMode || 'xray'}
                onChangeMeshRenderMode={handleSysChangeMeshRenderMode}
                lightSwitches={systemsState?.lightSwitches || {}}
                onToggleLightSwitch={handleSysToggleLightSwitch}
                openablesProgress={systemsState?.openablesProgress || {}}
                onToggleOpenable={handleSysToggleOpenable}
                propSim={systemsState?.propSim || {}}
                suspensionSim={systemsState?.suspensionSim || {}}
                pendingPlacement={systemsState?.pendingPlacement || null}
                visiblePartsSet={
                  systemsState?.visiblePartsArray ? new Set(systemsState.visiblePartsArray) : null
                }
                soloSelectedPart={Boolean(systemsState?.soloSelectedPart)}
                onToggleSoloSelectedPart={handleSysToggleSoloPart}
                focusTrigger={systemsState?.focusTrigger || null}
                visualMeshDaeText={visualMeshDaeText}
                visualMeshName={visualMeshName}
                workspacePath={workspacePath}
                beamngFolder={beamngFolder}
                activeConfigPaints={systemsState?.activeConfigPaints || activeConfigPaints}
                onUpdateItemTransform={handleSysUpdateItemTransform}
                onPlaceNewItem={handleSysPlaceNewItem}
                onCreateSystemItem={handleSysCreateFromForm}
                onClearPendingPlacement={handleSysClearPendingPlacement}
                onDeleteItem={handleSysDeleteItem}
                configurations={systemsState?.configurations || []}
                activeConfigFile={systemsState?.activeConfigFile || ''}
                onSelectConfigFile={handleSysSelectConfigFile}
              />
            ) : activeWorkspace === 'parts_library' ? (
              <PartsLibraryInspector3D
                isActive={true}
                part={partsLibraryState?.part || null}
                payload={partsLibraryState?.payload || null}
                loading={Boolean(partsLibraryState?.loading)}
                offset={partsLibraryState?.offset || { x: 0, y: 0, z: 0 }}
                rotation={partsLibraryState?.rotation || { x: 0, y: 0, z: 0 }}
                scale={partsLibraryState?.scale || { x: 1, y: 1, z: 1 }}
                onChangeTransform={handlePartsLibraryTransform}
                activeVehicleRef={partsLibraryState?.activeVehicleRef || null}
                viewportBg={appSettings?.viewportBg || 'editorGray'}
              />
            ) : (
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
                gridSnap={gridSnap}
                onGridSnapChange={(snap) => {
                  setGridSnap(snap);
                  sendMessage({ type: 'SET_GRID_SNAP', gridSnap: snap });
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
                highlightedSubmesh={highlightedSubmesh}
                onHighlightSubmesh={handleHighlightSubmesh}
                spawnedMeshNames={spawnedMeshNames}
                isMeshesTabActive={false}
                isMechanicalTabActive={false}
                activeWorkspace={activeWorkspace}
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
                isReadOnly={isReadOnlyViewport}
                initialCameraState={initialCameraState}
                onCameraStateChange={handleCameraStateChange}
              />
            )}
          </ErrorBoundary>
        </main>
      </div>
      <GlobalTooltip />
    </div>
  );
}

export default DetachedViewportApp;
