import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CubeIcon,
  AssemblyIcon,
  LinkIcon,
  MechanicalIcon,
  FileIcon,
  ChevronDownIcon,
  CheckIcon,
  JointIcon,
  BeamIcon,
  WarningIcon,
  CloseIcon,
  EyeIcon,
  UndoIcon,
  RedoIcon,
  SnapIcon,
  SymmetryIcon,
  SlidersIcon,
  BlueprintIcon,
  ObjModelIcon,
  MeshIcon,
  FocusIcon,
  WireframeIcon,
  GhostIcon,
  LayersIcon,
  PopoutIcon
} from '../../../components/Icons.jsx';
import { VIEWPORT_BG_PRESETS } from '../viewportConstants.js';
import { BEAM_PRESETS } from '../../../domain/jbeam/constants.js';
import { Checkbox, RangeSlider } from '../../../components/ui/index.js';
import './viewportHeaderOverrides.css';

export function ViewportHeaderBar({
  isAssemblyWorkspace = false,
  isCompactHeader,
  isNarrowHeader,
  onChangeViewportSource,
  isMeshesTabActive,
  isMechanicalTabActive,
  viewportSource,
  viewModeMenuRef,
  toggleHeaderMenu,
  showViewModeDropdown,
  setShowViewModeDropdown,
  hasAssembly,
  onOpenMechanicalWorkspace,
  nonActiveViewType,
  onChangeNonActiveViewType,
  autoMountPreview = null,
  onHoverAutoMount = null,
  onAutoLinkMounts,
  onPrefixActiveNodes,
  nodeCollisionCount,
  clashMenuRef,
  showClashPopover,
  setShowClashPopover,
  highlightClashesIn3D,
  setHighlightClashesIn3D,
  collidingNodes,
  suggestedPrefix,
  onUndo,
  onRedo,
  snapMode,
  handleToggleSnapMode,
  snapToMeshVertex,
  handleToggleDaeSnapValue,
  internalGridSnap,
  cycleGridSnap,
  symmetryEnabled,
  onToggleSymmetry,
  currentTool,
  beamPreset,
  setBeamPreset,
  mirrorPlaneFeedback,
  isHudOpen,
  setIsHudOpen,
  isColorHudCollapsed,
  setIsColorHudCollapsed,
  partsAndFlexbodiesData,
  declaredVariables,
  varOverrides,
  setVarOverrides,
  handleDetectPlanes,
  appSettings,
  onUpdateAppSettings,
  focusConnectedTopology,
  setFocusConnectedTopology,
  isNormalClean,
  hasActiveIsolation,
  hasActiveTypeFilter,
  activeHeatmap,
  colorMode,
  activeCrashGroup,
  visibility,
  setVisibility,
  physicsMenuRef,
  showPhysicsMenu,
  setShowPhysicsMenu,
  detectedPhysics,
  showCogMarker,
  setShowCogMarker,
  massStats,
  showPressureWheels,
  setShowPressureWheels,
  showGhostWheels,
  setShowGhostWheels,
  showTorsionBars,
  setShowTorsionBars,
  showSlideNodes,
  setShowSlideNodes,
  showAeroCoP,
  setShowAeroCoP,
  showAeroVectors,
  setShowAeroVectors,
  aeroStats,
  showRefNodes,
  setShowRefNodes,
  showCamerasInternal,
  setShowCamerasInternal,
  refNodesData,
  camerasData,
  viewMenuRef,
  showViewMenu,
  setShowViewMenu,
  showFrontIndicator,
  setShowFrontIndicator,
  faceOrientation,
  setFaceOrientation,
  showNormals,
  setShowNormals,
  viewportBg,
  setViewportBg,
  showAxes = true,
  setShowAxes = null,
  xrayMode = false,
  setXrayMode = null,
  labelMode = 'hovered',
  setLabelMode = null,
  selectableFilter = null,
  setSelectableFilter = null,
  triangleOpacity = 0.32,
  setTriangleOpacity = null,
  lightIntensity = 1.0,
  setLightIntensity = null,
  onOpenBlueprintModal,
  onOpenObjModal,
  blueprintConfig,
  daeMenuRef,
  showDaeDropdown,
  setShowDaeDropdown,
  visualMeshName,
  meshStats,
  meshVisible,
  setMeshVisible,
  meshRenderMode = 'ghost',
  setMeshRenderMode = null,
  meshWireframe,
  setMeshWireframe,
  meshOpacity,
  setMeshOpacity,
  effectiveIsolateMesh,
  handleToggleIsolate,
  onToggleIsolateMesh,
  discoveredDaeFiles,
  selectedDaePath,
  onSelectProjectDae,
  onUnloadVisualMesh,
  onOpenDaeDialog,
  handleDaeFileChosen,
  visualMeshDaeText,
  visualMeshManagerRef,
  daeInputRef,
  overflowMenuRef,
  showOverflowMenu,
  setShowOverflowMenu,
  onDetachViewport
}) {
  const [portalTargets, setPortalTargets] = useState({ left: null, right: null });

  useEffect(() => {
    const syncTargets = () => {
      const left = document.getElementById('viewport-top-left-slot');
      const right = document.getElementById('viewport-top-right-slot');
      setPortalTargets((prev) => {
        if (prev.left === left && prev.right === right) return prev;
        return { left, right };
      });
    };
    syncTargets();
    const id = requestAnimationFrame(syncTargets);
    const observer = new MutationObserver(syncTargets);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(id);
      observer.disconnect();
    };
  }, []);

  const liveLeft = portalTargets.left?.isConnected
    ? portalTargets.left
    : typeof document !== 'undefined'
      ? document.getElementById('viewport-top-left-slot')
      : null;
  const liveRight = portalTargets.right?.isConnected
    ? portalTargets.right
    : typeof document !== 'undefined'
      ? document.getElementById('viewport-top-right-slot')
      : null;

  const partToggleButton =
    onChangeViewportSource &&
    (() => {
      const isViewModeLocked = Boolean(isMeshesTabActive || viewportSource === 'assembly');
      if (isViewModeLocked) {
        if (viewportSource === 'assembly' && !isMeshesTabActive) {
          return null;
        }
        return (
          <div className="vm-scope-static" title="3D Meshes Preview Mode">
            <CubeIcon size={12} />
            <span>Meshes</span>
          </div>
        );
      }

      const isMulti = viewportSource === 'openTabs';
      return (
        <div
          className={`vm-scope-switch ${isMulti ? 'is-multi' : 'is-part'}`}
          role="group"
          aria-label="Viewport Scope"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="vm-scope-thumb" aria-hidden="true" />
          <button
            type="button"
            className={`vm-scope-option ${!isMulti ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onChangeViewportSource('activeDocument');
            }}
            title="Single Part View — focus on active JBeam file"
            aria-pressed={!isMulti}
          >
            <FileIcon size={11} />
            <span>Part</span>
          </button>
          <button
            type="button"
            className={`vm-scope-option ${isMulti ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onChangeViewportSource('openTabs');
            }}
            title="Multi-Part Linkage View — show all open JBeam tabs together"
            aria-pressed={isMulti}
          >
            <LinkIcon size={11} />
            <span>Multi</span>
          </button>
        </div>
      );
    })();

  const viewModesButton = (
    <button
      type="button"
      className={`header-pill-btn unified-hud-launcher-btn vm-trigger-btn ${isHudOpen ? 'open' : ''} ${!isNormalClean ? 'has-active-modes' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        setIsColorHudCollapsed(false);
        setIsHudOpen((prev) => !prev);
      }}
      title="Toggle View Modes Panel (Parts & Flexbodies, Type Filters, Crash Zones, Heatmaps)"
    >
      <SlidersIcon size={13} />
      <span>View Modes</span>
      <ChevronDownIcon size={11} className={`vm-trigger-chevron ${isHudOpen ? 'is-open' : ''}`} />
    </button>
  );

  // If portal slots exist in EditorTabs, render directly into the single top bar
  const useTopBarPortal = Boolean(liveLeft && liveRight);

  const headerRightControls = (
    <>
        {/* Focused Physics Diagnostics Popover */}
        <div className="viewport-dropdown-container" ref={physicsMenuRef}>
          {!isNarrowHeader && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleHeaderMenu('physics');
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`header-pill-btn overlays-dropdown-trigger ${showPhysicsMenu ? 'active' : ''}`}
              title="Physics & Kinematics Diagnostics (Wheels, Swaybars, SlideNodes, CoG, Aerodynamics, RefNodes, Cameras)"
            >
              <MechanicalIcon size={12} />
              {!isCompactHeader && <span>Physics</span>}
              <ChevronDownIcon
                size={11}
                className={`dropdown-chevron ${showPhysicsMenu ? 'rotate-180' : ''}`}
              />
            </button>
          )}

          {showPhysicsMenu && (
            <div
              className="viewport-dropdown-menu"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{ minWidth: 260 }}
            >
              <div className="dropdown-section-title">Physics Diagnostics</div>

              <div
                className="dropdown-menu-item"
                title="Render soft-body tire carcass, rim spokes, and pressure surfaces"
              >
                <Checkbox
                  checked={showPressureWheels}
                  onChange={() => setShowPressureWheels((w) => !w)}
                  label={<span className="dropdown-item-label">PressureWheels Skeleton</span>}
                />
                {detectedPhysics.wheelCount > 0 && (
                  <span className="dropdown-item-badge">{detectedPhysics.wheelCount}</span>
                )}
              </div>

              {showPressureWheels && (
                <div
                  className="dropdown-menu-item"
                  style={{ paddingLeft: 28 }}
                  title="Render parametric 3D tire and rim geometry overlay"
                >
                  <Checkbox
                    checked={showGhostWheels}
                    onChange={() => setShowGhostWheels((w) => !w)}
                    label={<span className="dropdown-item-label">Ghost Wheels &amp; Tires</span>}
                  />
                </div>
              )}

              <div
                className="dropdown-menu-item"
                title="Render anti-roll / swaybar torsion axis cylinders and lever arms"
              >
                <Checkbox
                  checked={showTorsionBars}
                  onChange={() => setShowTorsionBars((t) => !t)}
                  label={<span className="dropdown-item-label">Torsion Bars / Swaybars</span>}
                />
                {detectedPhysics.torsionBarCount > 0 && (
                  <span className="dropdown-item-badge">{detectedPhysics.torsionBarCount}</span>
                )}
              </div>

              <div
                className="dropdown-menu-item"
                title="Render guide rails, end caps, and sliding collar nodes"
              >
                <Checkbox
                  checked={showSlideNodes}
                  onChange={() => setShowSlideNodes((s) => !s)}
                  label={<span className="dropdown-item-label">Rails &amp; SlideNodes</span>}
                />
                {detectedPhysics.hasRailsOrSlideNodes && (
                  <span className="dropdown-item-badge">Active</span>
                )}
              </div>

              <div
                className="dropdown-menu-item"
                title="Display total center of mass marker in 3D space"
              >
                <Checkbox
                  checked={showCogMarker}
                  onChange={() => setShowCogMarker((c) => !c)}
                  label={<span className="dropdown-item-label">Center of Gravity</span>}
                />
                <span className="dropdown-item-badge">{massStats.totalMassKg} kg</span>
              </div>

              <div
                className="dropdown-menu-item"
                title="Visualize aerodynamic surface Center of Pressure (CoP) & frontal projected area"
              >
                <Checkbox
                  checked={showAeroCoP}
                  onChange={() => setShowAeroCoP((a) => !a)}
                  label={<span className="dropdown-item-label">Aerodynamics &amp; CoP</span>}
                />
                {aeroStats?.valid && (
                  <span className="dropdown-item-badge">
                    {aeroStats.frontalAreaM2.toFixed(2)} m²
                  </span>
                )}
              </div>

              {showAeroCoP && (
                <div
                  className="dropdown-menu-item"
                  style={{ paddingLeft: 28 }}
                  title="Show 3D aerodynamic airflow normal vectors on surfaces"
                >
                  <Checkbox
                    checked={showAeroVectors}
                    onChange={() => setShowAeroVectors((v) => !v)}
                    label={<span className="dropdown-item-label">Surface Flow Vectors</span>}
                  />
                </div>
              )}

              <div
                className="dropdown-menu-item"
                title="Vehicle coordinate reference frame triad (refNodes: ref, back, left, up)"
              >
                <Checkbox
                  checked={showRefNodes}
                  onChange={() => setShowRefNodes((r) => !r)}
                  label={<span className="dropdown-item-label">Frame Triad (refNodes)</span>}
                />
                {refNodesData?.valid && (
                  <span className="dropdown-item-badge">[{refNodesData.refNode}]</span>
                )}
              </div>

              <div
                className="dropdown-menu-item"
                title="Driver / cockpit internal camera view frustums (camerasInternal)"
              >
                <Checkbox
                  checked={showCamerasInternal}
                  onChange={() => setShowCamerasInternal((c) => !c)}
                  label={<span className="dropdown-item-label">Cockpit Cameras</span>}
                />
                {camerasData?.length > 0 && (
                  <span className="dropdown-item-badge">{camerasData.length}</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Focused View Overlays & Background Popover */}
        <div className="viewport-dropdown-container" ref={viewMenuRef}>
          {!isNarrowHeader && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleHeaderMenu('view');
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`header-pill-btn overlays-dropdown-trigger ${showViewMenu ? 'active' : ''}`}
              title="Display Overlays, Shading & Viewport Background"
            >
              <EyeIcon size={12} />
              {!isCompactHeader && <span>View</span>}
              <ChevronDownIcon
                size={11}
                className={`dropdown-chevron ${showViewMenu ? 'rotate-180' : ''}`}
              />
            </button>
          )}

          {showViewMenu && (
            <div
              className="viewport-dropdown-menu view-overlays-menu"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{ minWidth: 292 }}
            >
              <div className="dropdown-section-title">Display &amp; Helpers</div>
              <div className="view-popover-grid">
                <div
                  className="dropdown-menu-item compact-check"
                  title="Show vehicle forward (-Y) direction arrow"
                >
                  <Checkbox
                    checked={Boolean(showFrontIndicator)}
                    onChange={() => setShowFrontIndicator((v) => !v)}
                    label={<span className="dropdown-item-label">Forward (-Y)</span>}
                  />
                </div>

                <div
                  className="dropdown-menu-item compact-check"
                  title="Render JBeam nodes & beams through solid meshes and surfaces"
                >
                  <Checkbox
                    checked={Boolean(xrayMode)}
                    onChange={() => setXrayMode && setXrayMode((x) => !x)}
                    label={<span className="dropdown-item-label">X-Ray</span>}
                  />
                </div>

                <div
                  className="dropdown-menu-item compact-check"
                  title="Display surface normal direction arrows"
                >
                  <Checkbox
                    checked={Boolean(showNormals)}
                    onChange={() => setShowNormals((v) => !v)}
                    label={<span className="dropdown-item-label">Tri Normals</span>}
                  />
                </div>

                <div
                  className="dropdown-menu-item compact-check"
                  title="Color front faces blue and back-facing winding red"
                >
                  <Checkbox
                    checked={Boolean(faceOrientation)}
                    onChange={() => setFaceOrientation((v) => !v)}
                    label={<span className="dropdown-item-label">Face Orient.</span>}
                  />
                </div>

                {onUpdateAppSettings && (
                  <div
                    className="dropdown-menu-item compact-check"
                    title="Show metric ground grid on Z=0"
                  >
                    <Checkbox
                      checked={appSettings?.showGrid !== false}
                      onChange={(checked) =>
                        onUpdateAppSettings({ ...appSettings, showGrid: checked })
                      }
                      label={<span className="dropdown-item-label">Grid</span>}
                    />
                  </div>
                )}

                {setShowAxes && (
                  <div
                    className="dropdown-menu-item compact-check"
                    title="Show world origin XYZ axes triad"
                  >
                    <Checkbox
                      checked={Boolean(showAxes)}
                      onChange={() => setShowAxes((a) => !a)}
                      label={<span className="dropdown-item-label">Origin Axes</span>}
                    />
                  </div>
                )}

                <div
                  className="dropdown-menu-item compact-check view-grid-span2"
                  title="Highlight directly connected beams & neighbor nodes, dimming unconnected geometry (Alt+F)"
                >
                  <Checkbox
                    checked={Boolean(focusConnectedTopology)}
                    onChange={() => setFocusConnectedTopology((v) => !v)}
                    label={
                      <span className="dropdown-item-label">
                        Focus Connected Topology (Alt+F)
                      </span>
                    }
                  />
                </div>
              </div>

              {selectableFilter && setSelectableFilter && (
                <>
                  <div className="dropdown-menu-divider" />
                  <div className="dropdown-section-title">Selectable In 3D</div>
                  <div className="view-selectable-pills">
                    {[
                      { key: 'nodes', label: 'Nodes' },
                      { key: 'beams', label: 'Beams' },
                      { key: 'triangles', label: 'Tris' },
                      { key: 'wheels', label: 'Wheels/Mech' }
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        className={`view-mini-pill ${selectableFilter[opt.key] !== false ? 'active' : ''}`}
                        onClick={() =>
                          setSelectableFilter((prev) => ({
                            ...prev,
                            [opt.key]: prev[opt.key] === false
                          }))
                        }
                        title={`Toggle 3D click selection for ${opt.label}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div className="dropdown-menu-divider" />
              <div className="dropdown-section-title">Size, Opacity &amp; Light</div>
              <div className="view-slider-stack">
                {onUpdateAppSettings && (
                  <>
                    <div className="view-slider-row">
                      <div className="view-slider-meta">
                        <span>Node Size</span>
                        <span>{Number(appSettings?.nodeScale ?? 1.0).toFixed(2)}x</span>
                      </div>
                      <RangeSlider
                        min={0.4}
                        max={2.5}
                        step={0.05}
                        value={appSettings?.nodeScale ?? 1.0}
                        showValue={false}
                        ariaLabel="Node Size"
                        onChange={(val) =>
                          onUpdateAppSettings({
                            ...appSettings,
                            nodeScale: val
                          })
                        }
                      />
                    </div>

                    <div className="view-slider-row">
                      <div className="view-slider-meta">
                        <span>Beam Width</span>
                        <span>{Number(appSettings?.beamThickness ?? 1.0).toFixed(2)}x</span>
                      </div>
                      <RangeSlider
                        min={0.5}
                        max={3.0}
                        step={0.1}
                        value={appSettings?.beamThickness ?? 1.0}
                        showValue={false}
                        ariaLabel="Beam Width"
                        onChange={(val) =>
                          onUpdateAppSettings({
                            ...appSettings,
                            beamThickness: val
                          })
                        }
                      />
                    </div>
                  </>
                )}

                {setTriangleOpacity && (
                  <div className="view-slider-row">
                    <div className="view-slider-meta">
                      <span>Triangle Opacity</span>
                      <span>{Math.round((Number(triangleOpacity) || 0.32) * 100)}%</span>
                    </div>
                    <RangeSlider
                      min={0.04}
                      max={0.9}
                      step={0.02}
                      value={triangleOpacity}
                      showValue={false}
                      ariaLabel="Triangle Opacity"
                      onChange={(val) => setTriangleOpacity(val)}
                    />
                  </div>
                )}

                {setMeshOpacity && (
                  <div className="view-slider-row">
                    <div className="view-slider-meta">
                      <span>Mesh Opacity</span>
                      <span>{Math.round((Number(meshOpacity) ?? 0.45) * 100)}%</span>
                    </div>
                    <RangeSlider
                      min={0.05}
                      max={1.0}
                      step={0.05}
                      value={meshOpacity}
                      showValue={false}
                      ariaLabel="Mesh Opacity"
                      onChange={(val) => {
                        setMeshOpacity(val);
                        if (!meshVisible && setMeshVisible) setMeshVisible(true);
                      }}
                    />
                  </div>
                )}

                {setLightIntensity && (
                  <div className="view-slider-row">
                    <div className="view-slider-meta">
                      <span>Scene Light</span>
                      <span>{Math.round((Number(lightIntensity) || 1.0) * 100)}%</span>
                    </div>
                    <RangeSlider
                      min={0.4}
                      max={2.0}
                      step={0.05}
                      value={lightIntensity}
                      showValue={false}
                      ariaLabel="Scene Light"
                      onChange={(val) => setLightIntensity(val)}
                    />
                  </div>
                )}
              </div>

              {setLabelMode && (
                <>
                  <div className="dropdown-menu-divider" />
                  <div className="dropdown-section-title">Node Labels</div>
                  <div
                    className="settings-segmented"
                    style={{ margin: '2px 8px 6px', display: 'flex' }}
                  >
                    {[
                      { id: 'off', label: 'Off' },
                      { id: 'hovered', label: 'Hover' },
                      { id: 'selected', label: 'Selected' },
                      { id: 'all', label: 'All' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`settings-seg-btn ${labelMode === opt.id ? 'active' : ''}`}
                        style={{ flex: 1 }}
                        onClick={() => {
                          setLabelMode(opt.id);
                          setVisibility((v) => ({ ...v, labels: opt.id !== 'off' }));
                        }}
                        title={`Show node labels: ${opt.label}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {(onOpenBlueprintModal || onOpenObjModal) && (
                <>
                  <div className="dropdown-menu-divider" />
                  <div className="dropdown-section-title">Tools</div>
                  {onOpenBlueprintModal && (
                    <div
                      className="dropdown-menu-action-item"
                      onClick={() => {
                        onOpenBlueprintModal();
                        setShowViewMenu(false);
                      }}
                      title="Open Blueprint & Reference Tracing Studio (2-Point Scale Calibration)"
                    >
                      <BlueprintIcon size={12} />
                      <span>Blueprint & Reference Tracing</span>
                    </div>
                  )}
                  {onOpenObjModal && (
                    <div
                      className="dropdown-menu-action-item"
                      onClick={() => {
                        onOpenObjModal();
                        setShowViewMenu(false);
                      }}
                      title="Open Wavefront OBJ Converter"
                    >
                      <ObjModelIcon size={12} />
                      <span>Wavefront OBJ Converter</span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {!isNarrowHeader && <div className="header-divider" />}

        {/* Option 3: Collada Visual Mesh (.dae) Ghost Overlay */}
        <div className="header-pill-group dae-pill-group">
          <input
            type="file"
            ref={daeInputRef}
            accept=".dae"
            style={{ display: 'none' }}
            onChange={handleDaeFileChosen}
          />

          {(discoveredDaeFiles && discoveredDaeFiles.length > 0) || visualMeshDaeText ? (
            <div className="viewport-dropdown-container dae-dropdown-container" ref={daeMenuRef}>
              {!isNarrowHeader && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleHeaderMenu('dae');
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`header-pill-btn dae-dropdown-trigger ${showDaeDropdown ? 'active' : ''} ${visualMeshDaeText && meshVisible ? 'has-mesh' : ''}`}
                  title={
                    visualMeshDaeText
                      ? `Visual Mesh: ${visualMeshName || 'Loaded'} (${meshVisible ? `${Math.round(meshOpacity * 100)}% Ghost` : 'Hidden'})`
                      : 'Visual Mesh Overlay: Select a 3D model (.dae) to overlay or adjust shading'
                  }
                >
                  <MeshIcon size={12} />
                  {!isCompactHeader && (
                    <span
                      className="dae-trigger-label"
                      style={{ opacity: visualMeshDaeText && !meshVisible ? 0.6 : 1 }}
                    >
                      {selectedDaePath === '__none__' || !visualMeshName
                        ? 'No Visual Mesh'
                        : visualMeshName &&
                            (visualMeshName === '__all__' ||
                              visualMeshName.startsWith('All Project Models'))
                          ? `All Models (${discoveredDaeFiles?.length || 0})`
                          : visualMeshName}
                    </span>
                  )}
                  <ChevronDownIcon
                    size={10}
                    className={`dropdown-chevron ${showDaeDropdown ? 'rotate-180' : ''}`}
                  />
                </button>
              )}

              {showDaeDropdown && (
                <div
                  className="viewport-dropdown-menu dae-mesh-menu"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Active Mesh Shading & Display Controls */}
                  {visualMeshDaeText && (
                    <div className="dae-menu-shading-section">
                      <div className="dropdown-section-title">Mesh Shading & Display</div>
                      <div className="dae-shading-pills">
                        <button
                          type="button"
                          onClick={handleToggleIsolate}
                          className={`header-pill-btn dae-pill-action ${effectiveIsolateMesh ? 'active' : ''}`}
                          title={
                            effectiveIsolateMesh
                              ? 'Currently showing ONLY 3D submeshes matching active .jbeam file. Click to show full vehicle.'
                              : 'Currently showing entire 3D model. Click to isolate ONLY 3D submeshes matching active .jbeam file.'
                          }
                        >
                          <FocusIcon size={12} />
                          <span>{effectiveIsolateMesh ? 'Active Only' : 'All Meshes'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setMeshWireframe((w) => !w)}
                          className={`header-pill-btn dae-pill-action ${meshWireframe ? 'active' : ''}`}
                          title="Toggle Wireframe Overlay"
                        >
                          <WireframeIcon size={12} />
                          <span>{meshWireframe ? 'Wire ON' : 'Wire OFF'}</span>
                        </button>
                      </div>

                      {setMeshRenderMode && (
                        <div className="dae-shading-pills" style={{ marginTop: 4 }}>
                          {[
                            { id: 'ghost', label: 'Ghost' },
                            { id: 'shaded', label: 'Shaded' }
                          ].map((modeOpt) => (
                            <button
                              key={modeOpt.id}
                              type="button"
                              onClick={() => setMeshRenderMode(modeOpt.id)}
                              className={`header-pill-btn dae-pill-action ${meshRenderMode === modeOpt.id ? 'active' : ''}`}
                              title={
                                modeOpt.id === 'shaded'
                                  ? 'BeamNG *.materials.json PBR + DDS textures + .pc paint'
                                  : 'Adjustable opacity overlay (slide to 100% for solid)'
                              }
                            >
                              <span>{modeOpt.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="dae-slider-row">
                        <div
                          className="dae-slider-header"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setMeshVisible((v) => !v)}
                            className={`dae-ghost-inline-toggle ${meshVisible ? 'active' : ''}`}
                            title={
                              meshVisible
                                ? 'Click to hide Ghost Mesh (preserves opacity)'
                                : 'Click to show Ghost Mesh'
                            }
                          >
                            <GhostIcon size={12} />
                            <span>Ghost Opacity</span>
                          </button>
                          <span
                            className="dae-slider-value"
                            onClick={() => setMeshVisible((v) => !v)}
                            style={{ opacity: meshVisible ? 1 : 0.55, cursor: 'pointer' }}
                            title={
                              meshVisible
                                ? 'Click to hide Ghost Mesh'
                                : 'Click to unhide Ghost Mesh'
                            }
                          >
                            {meshVisible ? `${Math.round(meshOpacity * 100)}%` : 'Hidden'}
                          </span>
                        </div>
                        <div
                          title={
                            meshVisible
                              ? `Adjust Ghost Opacity (${Math.round(meshOpacity * 100)}% — 100% = solid)`
                              : 'Click Ghost Mesh to enable and adjust opacity'
                          }
                        >
                          <RangeSlider
                            min={0.05}
                            max={1}
                            step={0.05}
                            disabled={!meshVisible}
                            value={meshOpacity}
                            showValue={false}
                            ariaLabel="Ghost Opacity"
                            onChange={(val) => {
                              setMeshOpacity(val);
                              if (!meshVisible) setMeshVisible(true);
                              if (setMeshRenderMode && meshRenderMode !== 'ghost')
                                setMeshRenderMode('ghost');
                            }}
                            className="dae-menu-opacity-slider"
                          />
                        </div>
                      </div>

                      <div className="dropdown-menu-divider" />
                    </div>
                  )}

                  <div className="dropdown-section-title">Select 3D Mesh (.dae)</div>

                  {/* No Visual Mesh */}
                  <div
                    className={`dropdown-menu-action-item dae-menu-option compact ${selectedDaePath === '__none__' || !visualMeshName ? 'active' : ''}`}
                    onClick={() => {
                      if (visualMeshManagerRef.current) {
                        visualMeshManagerRef.current.clear();
                      }
                      if (onUnloadVisualMesh) {
                        onUnloadVisualMesh();
                      }
                      if (onSelectProjectDae) {
                        onSelectProjectDae('__none__');
                      }
                      setShowDaeDropdown(false);
                    }}
                    title="Hide all visual Collada meshes"
                  >
                    <div className="dae-option-icon">
                      <CloseIcon size={12} />
                    </div>
                    <div className="dae-option-text">
                      <div className="dae-option-title">No Visual Mesh</div>
                    </div>
                    {(selectedDaePath === '__none__' || !visualMeshName) && (
                      <span className="view-mode-option-check">
                        <CheckIcon size={12} />
                      </span>
                    )}
                  </div>

                  {/* All Project Models */}
                  {discoveredDaeFiles && discoveredDaeFiles.length > 1 && (
                    <div
                      className={`dropdown-menu-action-item dae-menu-option compact ${
                        visualMeshName &&
                        (visualMeshName === '__all__' ||
                          visualMeshName.startsWith('All Project Models'))
                          ? 'active'
                          : ''
                      }`}
                      onClick={() => {
                        if (onSelectProjectDae) onSelectProjectDae('__all__');
                        setShowDaeDropdown(false);
                      }}
                      title="Composite all discovered project .dae meshes"
                    >
                      <div className="dae-option-icon">
                        <LayersIcon size={12} />
                      </div>
                      <div className="dae-option-text">
                        <div className="dae-option-title">
                          All Project Models ({discoveredDaeFiles.length})
                        </div>
                      </div>
                      {visualMeshName &&
                        (visualMeshName === '__all__' ||
                          visualMeshName.startsWith('All Project Models')) && (
                          <span className="view-mode-option-check">
                            <CheckIcon size={12} />
                          </span>
                        )}
                    </div>
                  )}

                  {discoveredDaeFiles && discoveredDaeFiles.length > 0 && (
                    <div className="dropdown-menu-divider" />
                  )}
                  {discoveredDaeFiles && discoveredDaeFiles.length > 0 && (
                    <div className="dropdown-section-title">Project DAE Files</div>
                  )}

                  {discoveredDaeFiles &&
                    discoveredDaeFiles.map((d) => {
                      const isSelected =
                        selectedDaePath !== '__none__' &&
                        (selectedDaePath === d.path ||
                          (!selectedDaePath && visualMeshName === d.name));
                      return (
                        <div
                          key={d.path}
                          className={`dropdown-menu-action-item dae-menu-option compact ${isSelected ? 'active' : ''}`}
                          onClick={() => {
                            if (onSelectProjectDae) onSelectProjectDae(d.path);
                            setShowDaeDropdown(false);
                          }}
                          title={d.path}
                        >
                          <div className="dae-option-icon">
                            <MeshIcon size={12} />
                          </div>
                          <div className="dae-option-text">
                            <div className="dae-option-title">{d.name}</div>
                          </div>
                          {isSelected && (
                            <span className="view-mode-option-check">
                              <CheckIcon size={12} />
                            </span>
                          )}
                        </div>
                      );
                    })}

                  <div className="dropdown-menu-divider" />

                  {/* Browse Other .dae */}
                  <div
                    className="dropdown-menu-action-item dae-menu-option compact browse-option"
                    onClick={() => {
                      setShowDaeDropdown(false);
                      if (onOpenDaeDialog) onOpenDaeDialog();
                      else daeInputRef.current?.click();
                    }}
                    title="Select a .dae file from local disk"
                  >
                    <div className="dae-option-icon">
                      <FileIcon size={12} />
                    </div>
                    <div className="dae-option-text">
                      <div className="dae-option-title">Browse other .dae...</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : !isNarrowHeader ? (
            <button
              type="button"
              onClick={() => {
                if (onOpenDaeDialog) onOpenDaeDialog();
                else daeInputRef.current?.click();
              }}
              className={`header-pill-btn ${visualMeshDaeText ? 'active' : ''}`}
              title="Load Collada (.dae) 3D Model Visual Overlay"
            >
              <MeshIcon size={12} />
              <span>+ .dae</span>
            </button>
          ) : null}
        </div>

        {/* Responsive Overflow Menu for Narrow Viewports (< 660px) */}
        {isNarrowHeader && (
          <div className="viewport-dropdown-container" ref={overflowMenuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleHeaderMenu('overflow');
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`header-pill-btn ${showOverflowMenu ? 'active' : ''}`}
              title="More Viewport Controls (Geometry Visibility, Physics, View, DAE Mesh)"
              aria-label="More Viewport Controls"
            >
              <SlidersIcon size={12} />
              <span>More</span>
            </button>

            {showOverflowMenu && (
              <div
                className="viewport-dropdown-menu viewport-overflow-menu"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{ minWidth: 220 }}
              >
                <div className="dropdown-section-title">Geometry Visibility</div>
                <div style={{ display: 'flex', gap: 4, padding: '2px 6px 6px' }}>
                  <button
                    type="button"
                    onClick={() => setVisibility((v) => ({ ...v, nodes: !v.nodes }))}
                    className={`header-pill-btn ${visibility.nodes ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    Nodes
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility((v) => ({ ...v, beams: !v.beams }))}
                    className={`header-pill-btn ${visibility.beams ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    Beams
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility((v) => ({ ...v, triangles: !v.triangles }))}
                    className={`header-pill-btn ${visibility.triangles ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    Tris
                  </button>
                </div>

                <div className="dropdown-menu-divider" />
                <div className="dropdown-section-title">Viewport Menus</div>

                <div
                  className="dropdown-menu-action-item"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    setShowPhysicsMenu(true);
                  }}
                >
                  <MechanicalIcon size={12} />
                  <span>Physics Diagnostics...</span>
                </div>

                <div
                  className="dropdown-menu-action-item"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    setShowViewMenu(true);
                  }}
                >
                  <EyeIcon size={12} />
                  <span>View &amp; Display Overlays...</span>
                </div>

                {(discoveredDaeFiles && discoveredDaeFiles.length > 0) || visualMeshDaeText ? (
                  <div
                    className="dropdown-menu-action-item"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      setShowDaeDropdown(true);
                    }}
                  >
                    <MeshIcon size={12} />
                    <span>Visual Mesh (.dae)...</span>
                  </div>
                ) : (
                  <div
                    className="dropdown-menu-action-item"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      if (onOpenDaeDialog) onOpenDaeDialog();
                      else daeInputRef.current?.click();
                    }}
                  >
                    <MeshIcon size={12} />
                    <span>Load .dae Visual Mesh...</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Detach 3D Viewport Action */}
        {onDetachViewport && (
          <div className="header-pill-group">
            <button
              type="button"
              onClick={onDetachViewport}
              className="header-pill-btn detach-viewport-pill-btn"
              title="Detach 3D Viewport to Separate Window"
            >
              <PopoutIcon size={12} />
              <span>Detach</span>
            </button>
          </div>
        )}
    </>
  );

  if (useTopBarPortal) {
    return (
      <>
        {createPortal(viewModesButton, liveLeft)}
        {createPortal(
          <div className="tb-viewport-controls">
            {headerRightControls}
            {partToggleButton}
          </div>,
          liveRight
        )}
      </>
    );
  }

  return (
    <div
      className={`blender-viewport-header ${isCompactHeader ? 'is-compact' : ''} ${isNarrowHeader ? 'is-narrow' : ''}`}
    >
      <div className="header-left">{partToggleButton}</div>
      <div className="header-center">{viewModesButton}</div>
      <div className="header-right">{headerRightControls}</div>
    </div>
  );
}
