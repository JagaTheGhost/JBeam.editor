import React from 'react';
import {
  SelectIcon,
  BoxSelectIcon,
  FocusIcon,
  ExtrudeIcon,
  LinkIcon,
  SubdivideIcon,
  NodeIcon,
  BeamIcon,
  TriangleIcon,
  QuadIcon,
  TagIcon,
  TrashIcon,
  WireframeIcon,
  JointIcon,
  WarningIcon,
  CloseIcon,
  EyeIcon,
  CheckIcon,
  SymmetryIcon
} from '../../../components/Icons.jsx';
import './viewportToolShelf.css';

function ToolRailButton({
  icon,
  label,
  shortcut = '',
  active = false,
  disabled = false,
  danger = false,
  canDelete = false,
  badge = null,
  hideTooltip = false,
  title,
  ariaLabel,
  onClick,
  onContextMenu
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel || label}
      className={[
        'vts-btn',
        active ? 'active' : '',
        danger ? 'is-danger' : '',
        canDelete ? 'can-delete' : ''
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="vts-btn-icon">{icon}</span>
      {badge !== null && badge !== undefined && <span className="shelf-btn-badge">{badge}</span>}
      {!hideTooltip && (
        <span className="vts-tooltip">
          <span>{label}</span>
          {shortcut && <kbd>{shortcut}</kbd>}
        </span>
      )}
    </button>
  );
}

export function ViewportToolShelf({
  isMeshesTabActive,
  currentTool,
  handleSetTool,
  selectedNodeId,
  multiSelectedNodes,
  isReadOnlyMode,
  selectedBeamKey,
  focusConnectedTopology,
  setFocusConnectedTopology,
  focusStatsRef,
  handleExtrude,
  handleQuickConnect,
  handleSubdivideSelectedBeam,
  handleDeleteClick,
  selectedSurfaceInfo,
  isAssemblyWorkspace = false,
  symmetryEnabled,
  onToggleSymmetry = null,
  viewportSource,
  nonActiveViewType,
  onChangeNonActiveViewType,
  autoMountPreview = null,
  onToggleAutoMountPreview = null,
  onCloseAutoMountPreview = null,
  onAutoLinkMounts = null,
  nodeCollisionCount = 0,
  clashMenuRef = null,
  showClashPopover = false,
  setShowClashPopover = null,
  highlightClashesIn3D = false,
  setHighlightClashesIn3D = null,
  collidingNodes = [],
  suggestedPrefix = '',
  onPrefixActiveNodes = null
}) {
  if (isMeshesTabActive) return null;

  const hasNodeSelection = Boolean(selectedNodeId || multiSelectedNodes.length > 0);
  const canConnect = !isReadOnlyMode && multiSelectedNodes.length >= 2;
  const canExtrude = !isReadOnlyMode && hasNodeSelection;
  const canSubdivide = !isReadOnlyMode && Boolean(selectedBeamKey);
  const canDelete = Boolean(
    selectedNodeId || selectedBeamKey || selectedSurfaceInfo || multiSelectedNodes.length > 0
  );

  const focusLabel =
    focusConnectedTopology && focusStatsRef.current
      ? `Focus (${focusStatsRef.current.beams}B/${focusStatsRef.current.neighbors}N)`
      : 'Focus Connected';

  return (
    <aside
      className="vts-rail"
      aria-label="Viewport Tools"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="vts-body">
        {/* SELECT */}
        <ToolRailButton
          icon={<SelectIcon size={16} />}
          label="Select"
          shortcut="W"
          active={currentTool === 'select'}
          title="Select & Move (W or V)"
          onClick={() => handleSetTool('select')}
        />
        <ToolRailButton
          icon={<BoxSelectIcon size={16} />}
          label="Box Select"
          shortcut="B"
          active={currentTool === 'boxSelect'}
          title="Box / Marquee Multi-Select (B or Shift+Drag)"
          onClick={() => handleSetTool(currentTool === 'boxSelect' ? 'select' : 'boxSelect')}
        />

        {/* SYMMETRY (X-Mirror) */}
        {!isAssemblyWorkspace && (
          <>
            <div className="vts-divider" />
            <ToolRailButton
              icon={<SymmetryIcon size={15} active={Boolean(symmetryEnabled)} />}
              label="X-Mirror"
              active={Boolean(symmetryEnabled)}
              title={`Bilateral Left/Right Symmetry Mirroring (X-Axis): ${symmetryEnabled ? 'ON' : 'OFF'}`}
              onClick={() => onToggleSymmetry && onToggleSymmetry()}
            />
          </>
        )}

        {/* CREATE */}
        {!isReadOnlyMode && (
          <>
            <div className="vts-divider" />
            <ToolRailButton
              icon={<NodeIcon size={16} />}
              label="Add Node"
              shortcut="N"
              active={currentTool === 'addNode'}
              title="Add Node (N)"
              onClick={() => handleSetTool('addNode')}
            />
            <ToolRailButton
              icon={<BeamIcon size={16} />}
              label="Add Beam"
              shortcut="C"
              active={currentTool === 'addBeam'}
              title="Connect Beam Between Nodes (C)"
              onClick={() => handleSetTool('addBeam')}
            />
            <ToolRailButton
              icon={<TriangleIcon size={16} />}
              label="Add Tri"
              shortcut="T"
              active={currentTool === 'addTri'}
              title="Build Triangle Surface (T)"
              onClick={() => handleSetTool('addTri')}
            />
            <ToolRailButton
              icon={<QuadIcon size={16} />}
              label="Add Quad"
              shortcut="Q"
              active={currentTool === 'addQuad'}
              title="Build Quad Surface (Q)"
              onClick={() => handleSetTool('addQuad')}
            />
            <ToolRailButton
              icon={<TagIcon size={16} />}
              label="Renamer"
              shortcut="R"
              active={currentTool === 'batchRename'}
              title="Batch Node Renamer (R) - Click nodes in 3D to rename sequentially"
              onClick={() =>
                handleSetTool(currentTool === 'batchRename' ? 'select' : 'batchRename')
              }
            />
          </>
        )}

        {/* MODIFY */}
        <div className="vts-divider" />
        <ToolRailButton
          icon={<FocusIcon size={16} active={Boolean(focusConnectedTopology)} />}
          label={focusLabel}
          shortcut="Alt+F"
          active={Boolean(focusConnectedTopology) && hasNodeSelection}
          disabled={!hasNodeSelection && !focusConnectedTopology}
          title={
            hasNodeSelection || focusConnectedTopology
              ? `Connected Topology Focus: ${focusConnectedTopology ? 'ON' : 'OFF'} (Alt+F)`
              : 'Select a node to focus connected topology (Alt+F)'
          }
          onClick={() => setFocusConnectedTopology((prev) => !prev)}
        />
        {!isReadOnlyMode && (
          <>
            <ToolRailButton
              icon={<ExtrudeIcon size={16} />}
              label="Extrude"
              shortcut="E"
              disabled={!canExtrude}
              title={
                canExtrude ? 'Extrude Selected Node(s) (E)' : 'Select node(s) to extrude (E)'
              }
              onClick={() => handleExtrude([0, -0.3, 0])}
            />
            <ToolRailButton
              icon={<LinkIcon size={16} />}
              label="Connect"
              shortcut="F"
              disabled={!canConnect}
              title={
                canConnect ? 'Quick-Connect Selected Nodes (F)' : 'Select 2+ nodes to connect (F)'
              }
              onClick={handleQuickConnect}
            />
            <ToolRailButton
              icon={<SubdivideIcon size={16} />}
              label="Subdivide"
              disabled={!canSubdivide}
              title={canSubdivide ? 'Subdivide Selected Beam' : 'Select a beam to subdivide'}
              onClick={handleSubdivideSelectedBeam}
            />
          </>
        )}

        {/* DELETE */}
        {!isReadOnlyMode && (
          <>
            <div className="vts-divider" />
            <ToolRailButton
              icon={<TrashIcon size={16} />}
              label="Delete"
              shortcut="Del"
              danger={true}
              canDelete={canDelete}
              disabled={!canDelete}
              title={
                multiSelectedNodes.length > 1
                  ? `Delete ${multiSelectedNodes.length} Selected Nodes ${symmetryEnabled ? '(+Mirror)' : ''} (Delete)`
                  : selectedSurfaceInfo
                    ? `Delete Surface ${symmetryEnabled ? '(+Mirror)' : ''} (Delete)`
                    : `Delete Selected Element ${symmetryEnabled ? '(+Mirror)' : ''} (Delete)`
              }
              onClick={handleDeleteClick}
            />
          </>
        )}

        {/* MULTI-PART LINKAGE TOOLS */}
        {viewportSource === 'openTabs' && (
          <>
            <div className="vts-divider" />
            <ToolRailButton
              icon={<WireframeIcon size={16} />}
              label="CAD Wire"
              active={nonActiveViewType === 'cadWire' || nonActiveViewType === 'wireframe'}
              ariaLabel="CAD wireframe"
              onClick={() => onChangeNonActiveViewType && onChangeNonActiveViewType('cadWire')}
            />
            <ToolRailButton
              icon={<JointIcon size={16} />}
              label="Joints"
              active={nonActiveViewType === 'mountPoints'}
              ariaLabel="Toggle joints view"
              title="Joints View (≤0.15m)"
              onClick={() => onChangeNonActiveViewType && onChangeNonActiveViewType('mountPoints')}
            />
            <ToolRailButton
              icon={<BeamIcon size={16} />}
              label="Cross-Beams"
              active={nonActiveViewType === 'crossBeams'}
              ariaLabel="Toggle cross-beams"
              onClick={() => onChangeNonActiveViewType && onChangeNonActiveViewType('crossBeams')}
            />

            {onAutoLinkMounts && (
              <div className="shelf-popover-anchor">
                <ToolRailButton
                  icon={<LinkIcon size={16} />}
                  label="Auto-Mount"
                  active={Boolean(autoMountPreview)}
                  hideTooltip={Boolean(autoMountPreview)}
                  ariaLabel="Auto-mount preview"
                  onClick={() => onToggleAutoMountPreview && onToggleAutoMountPreview()}
                />

                {autoMountPreview && (
                  <div
                    className="shelf-flyout-popover multipart-automount-popover"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <div className="automount-popover-header">
                      <div className="automount-popover-title">
                        <LinkIcon size={13} />
                        <span>Auto-Mount Preview</span>
                      </div>
                      <span className="automount-popover-badge">
                        {autoMountPreview.requiresMultipleTabs
                          ? '2+ tabs'
                          : `${autoMountPreview.candidates.length} pair${autoMountPreview.candidates.length === 1 ? '' : 's'}`}
                      </span>
                    </div>

                    {autoMountPreview.requiresMultipleTabs ? (
                      <div className="automount-popover-empty">
                        Open another component tab (e.g. body or chassis) to preview nearby mount
                        beams.
                      </div>
                    ) : autoMountPreview.candidates.length === 0 ? (
                      <div className="automount-popover-empty">
                        No unlinked counterpart nodes found within <strong>15 cm</strong>.
                      </div>
                    ) : (
                      <div className="automount-popover-list">
                        {autoMountPreview.candidates.slice(0, 18).map((c, idx) => (
                          <div
                            key={`${c.actId}_${c.targetId}_${idx}`}
                            className="automount-popover-row"
                          >
                            <code className="automount-pair-code">
                              {c.actId} ↔ {c.targetId}
                            </code>
                            <span className="automount-pair-meta">
                              {c.distCm}cm · {c.tabTitle}
                            </span>
                          </div>
                        ))}
                        {autoMountPreview.candidates.length > 18 && (
                          <div className="automount-popover-more">
                            +{autoMountPreview.candidates.length - 18} more mount pairs
                          </div>
                        )}
                      </div>
                    )}

                    <div className="automount-popover-actions">
                      <button
                        type="button"
                        className="automount-action-cancel"
                        onClick={() => onCloseAutoMountPreview && onCloseAutoMountPreview()}
                      >
                        Close
                      </button>
                      {!autoMountPreview.requiresMultipleTabs &&
                        autoMountPreview.candidates.length > 0 && (
                          <button
                            type="button"
                            className="automount-action-confirm"
                            onClick={() => {
                              if (onCloseAutoMountPreview) onCloseAutoMountPreview();
                              onAutoLinkMounts();
                            }}
                          >
                            Mount ({autoMountPreview.candidates.length})
                          </button>
                        )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {nodeCollisionCount > 0 && onPrefixActiveNodes && (
              <div className="shelf-popover-anchor" ref={clashMenuRef}>
                <ToolRailButton
                  icon={<WarningIcon size={16} />}
                  label={`Clashes (${nodeCollisionCount})`}
                  active={Boolean(showClashPopover)}
                  badge={nodeCollisionCount}
                  hideTooltip={Boolean(showClashPopover)}
                  ariaLabel={`Show clashes (${nodeCollisionCount})`}
                  onClick={() => setShowClashPopover && setShowClashPopover((prev) => !prev)}
                />

                {showClashPopover && (
                  <div
                    className="shelf-flyout-popover multipart-clash-popover"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="clash-popover-header">
                      <div className="clash-popover-title">
                        <WarningIcon size={13} />
                        <span>
                          {nodeCollisionCount} Node ID Clash{nodeCollisionCount === 1 ? '' : 'es'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="clash-popover-close"
                        aria-label="Close clash details"
                        onClick={() => setShowClashPopover && setShowClashPopover(false)}
                      >
                        <CloseIcon size={11} />
                      </button>
                    </div>
                    <div className="clash-popover-desc">
                      Duplicate node IDs across open tabs overwrite or merge in BeamNG.
                    </div>
                    {Array.isArray(collidingNodes) && collidingNodes.length > 0 && (
                      <div className="clash-popover-list">
                        {collidingNodes.slice(0, 24).map((c) => (
                          <div key={c.id} className="clash-popover-row">
                            <code className="clash-node-id">{c.id}</code>
                            <span
                              className="clash-tab-list"
                              title={(
                                c.tabs ||
                                c.counterparts?.map((m) => m.tabTitle) ||
                                []
                              ).join(', ')}
                            >
                              {(c.tabs || c.counterparts?.map((m) => m.tabTitle) || []).join(', ')}
                            </span>
                          </div>
                        ))}
                        {collidingNodes.length > 24 && (
                          <div className="clash-popover-more">
                            +{collidingNodes.length - 24} more colliding nodes
                          </div>
                        )}
                      </div>
                    )}
                    <div className="clash-popover-actions">
                      <button
                        type="button"
                        className={`clash-highlight-btn ${highlightClashesIn3D ? 'active' : ''}`}
                        onClick={() =>
                          setHighlightClashesIn3D && setHighlightClashesIn3D((prev) => !prev)
                        }
                      >
                        <EyeIcon size={11} />
                        <span>{highlightClashesIn3D ? 'Hide 3D Clashes' : 'Highlight in 3D'}</span>
                      </button>
                      <button
                        type="button"
                        className="clash-fix-btn"
                        onClick={() => {
                          if (setShowClashPopover) setShowClashPopover(false);
                          onPrefixActiveNodes();
                        }}
                      >
                        <CheckIcon size={11} />
                        <span>Prefix Active ({suggestedPrefix}*)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
