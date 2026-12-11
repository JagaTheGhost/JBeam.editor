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
  CheckIcon
} from '../../../components/Icons.jsx';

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
  onDeleteSelected,
  handleDeleteClick,
  selectedSurfaceInfo,
  symmetryEnabled,
  onBatchRenameNode,
  nodePreset,
  setNodePreset,
  surfacePreset,
  setSurfacePreset,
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
  return (
    <>
      {!isMeshesTabActive && (
        <div className="blender-tool-shelf">
          <button
            onClick={() => handleSetTool('select')}
            className={`blender-tool-btn ${currentTool === 'select' ? 'active' : ''}`}
            title="Select & Move (W or V)"
          >
            <SelectIcon size={17} />
            <span className="tool-tooltip">Select (W)</span>
          </button>

          <button
            onClick={() => handleSetTool(currentTool === 'boxSelect' ? 'select' : 'boxSelect')}
            className={`blender-tool-btn ${currentTool === 'boxSelect' ? 'active' : ''}`}
            title="Box / Marquee Multi-Select (B or Shift+Drag)"
          >
            <BoxSelectIcon size={17} />
            <span className="tool-tooltip">Box Select (B)</span>
          </button>

          {/* Contextual Selection Tools in Left Tool Shelf */}
          {(selectedNodeId ||
            multiSelectedNodes.length > 0 ||
            (!isReadOnlyMode && selectedBeamKey)) && (
            <>
              <div className="blender-tool-divider" />
              {(selectedNodeId || multiSelectedNodes.length > 0) && (
                <button
                  type="button"
                  onClick={() => setFocusConnectedTopology((prev) => !prev)}
                  className={`blender-tool-btn ${focusConnectedTopology ? 'active' : ''}`}
                  title={`Connected Topology Focus: ${focusConnectedTopology ? 'ON' : 'OFF'} (Alt+F)`}
                >
                  <FocusIcon size={17} active={Boolean(focusConnectedTopology)} />
                  <span className="tool-tooltip">
                    {focusConnectedTopology
                      ? focusStatsRef.current
                        ? `Focus: ${focusStatsRef.current.beams}B / ${focusStatsRef.current.neighbors}N (Alt+F)`
                        : 'Focus Connected (Alt+F)'
                      : 'Focus: OFF (Alt+F)'}
                  </span>
                </button>
              )}
              {!isReadOnlyMode && (selectedNodeId || multiSelectedNodes.length > 0) && (
                <button
                  type="button"
                  onClick={() => handleExtrude([0, -0.3, 0])}
                  className="blender-tool-btn"
                  title="Extrude Selected Node(s) (E)"
                >
                  <ExtrudeIcon size={17} />
                  <span className="tool-tooltip">Extrude (E)</span>
                </button>
              )}
              {!isReadOnlyMode && multiSelectedNodes.length >= 2 && (
                <button
                  type="button"
                  onClick={handleQuickConnect}
                  className="blender-tool-btn"
                  title="Quick-Connect Selected Nodes (F)"
                >
                  <LinkIcon size={17} />
                  <span className="tool-tooltip">Connect (F)</span>
                </button>
              )}
              {!isReadOnlyMode && selectedBeamKey && (
                <button
                  type="button"
                  onClick={handleSubdivideSelectedBeam}
                  className="blender-tool-btn"
                  title="Subdivide Selected Beam (W)"
                >
                  <SubdivideIcon size={17} />
                  <span className="tool-tooltip">Subdivide (W)</span>
                </button>
              )}
            </>
          )}

          {!isReadOnlyMode && (
            <>
              <div className="blender-tool-divider" />

              <button
                onClick={() => handleSetTool('addNode')}
                className={`blender-tool-btn ${currentTool === 'addNode' ? 'active' : ''}`}
                title="Add Node (N)"
              >
                <NodeIcon size={17} />
                <span className="tool-tooltip">Add Node (N)</span>
              </button>

              <button
                onClick={() => handleSetTool('addBeam')}
                className={`blender-tool-btn ${currentTool === 'addBeam' ? 'active' : ''}`}
                title="Connect Beam Between Nodes (C)"
              >
                <BeamIcon size={17} />
                <span className="tool-tooltip">Connect Beam (C)</span>
              </button>

              <button
                onClick={() => handleSetTool('addTri')}
                className={`blender-tool-btn ${currentTool === 'addTri' ? 'active' : ''}`}
                title="Build Triangle Surface (T)"
              >
                <TriangleIcon size={17} />
                <span className="tool-tooltip">Add Triangle (T)</span>
              </button>

              <button
                onClick={() => handleSetTool('addQuad')}
                className={`blender-tool-btn ${currentTool === 'addQuad' ? 'active' : ''}`}
                title="Build Quad Surface (Q)"
              >
                <QuadIcon size={17} />
                <span className="tool-tooltip">Add Quad (Q)</span>
              </button>

              <button
                onClick={() =>
                  handleSetTool(currentTool === 'batchRename' ? 'select' : 'batchRename')
                }
                className={`blender-tool-btn ${currentTool === 'batchRename' ? 'active' : ''}`}
                title="Batch Node Renamer (R) - Click nodes in 3D to rename sequentially"
              >
                <TagIcon size={17} />
                <span className="tool-tooltip">Batch Renamer (R)</span>
              </button>

              <div className="blender-tool-divider" />

              <button
                onClick={handleDeleteClick}
                disabled={
                  !selectedNodeId &&
                  !selectedBeamKey &&
                  !selectedSurfaceInfo &&
                  multiSelectedNodes.length === 0
                }
                className={`blender-tool-btn delete-tool-btn ${selectedNodeId || selectedBeamKey || selectedSurfaceInfo || multiSelectedNodes.length > 0 ? 'can-delete' : ''}`}
                title={
                  multiSelectedNodes.length > 1
                    ? `Delete ${multiSelectedNodes.length} Selected Nodes ${symmetryEnabled ? '(+Mirror)' : ''} (Delete)`
                    : selectedSurfaceInfo
                      ? `Delete Surface ${symmetryEnabled ? '(+Mirror)' : ''} (Delete)`
                      : `Delete Selected Element ${symmetryEnabled ? '(+Mirror)' : ''} (Delete)`
                }
              >
                <TrashIcon size={17} />
                <span className="tool-tooltip">Delete (Del)</span>
              </button>
            </>
          )}

          {/* Multi-Part Linkage Tools Section (only visible in Multi-Part view) */}
          {viewportSource === 'openTabs' && (
            <>
              <div className="blender-tool-divider" />

              <button
                type="button"
                onClick={() => onChangeNonActiveViewType && onChangeNonActiveViewType('cadWire')}
                className={`blender-tool-btn ${nonActiveViewType === 'cadWire' || nonActiveViewType === 'wireframe' ? 'active' : ''}`}
              >
                <WireframeIcon size={17} />
                <span className="tool-tooltip">CAD Wire View</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeNonActiveViewType && onChangeNonActiveViewType('mountPoints')
                }
                className={`blender-tool-btn ${nonActiveViewType === 'mountPoints' ? 'active' : ''}`}
              >
                <JointIcon size={17} />
                <span className="tool-tooltip">Joints View (≤0.15m)</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeNonActiveViewType && onChangeNonActiveViewType('crossBeams')}
                className={`blender-tool-btn ${nonActiveViewType === 'crossBeams' ? 'active' : ''}`}
              >
                <BeamIcon size={17} />
                <span className="tool-tooltip">Cross-Beams View</span>
              </button>

              {onAutoLinkMounts && (
                <div className="shelf-popover-anchor">
                  <button
                    type="button"
                    onClick={() => onToggleAutoMountPreview && onToggleAutoMountPreview()}
                    className={`blender-tool-btn ${autoMountPreview ? 'active' : ''}`}
                  >
                    <LinkIcon size={17} />
                    {!autoMountPreview && <span className="tool-tooltip">Auto-Mount Preview</span>}
                  </button>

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
                  <button
                    type="button"
                    onClick={() => setShowClashPopover && setShowClashPopover((prev) => !prev)}
                    className={`blender-tool-btn shelf-clash-btn ${showClashPopover ? 'active' : ''}`}
                  >
                    <WarningIcon size={17} />
                    <span className="shelf-btn-badge">{nodeCollisionCount}</span>
                    {!showClashPopover && (
                      <span className="tool-tooltip">Clashes ({nodeCollisionCount})</span>
                    )}
                  </button>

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
                                {(c.tabs || c.counterparts?.map((m) => m.tabTitle) || []).join(
                                  ', '
                                )}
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
                          <span>
                            {highlightClashesIn3D ? 'Hide 3D Clashes' : 'Highlight in 3D'}
                          </span>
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
      )}
    </>
  );
}
