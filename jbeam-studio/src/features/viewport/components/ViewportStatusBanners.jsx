import React from 'react';
import CustomSelect from '../../../components/CustomSelect.jsx';
import NumberStepper from '../../../components/NumberStepper.jsx';
import {
  NodeIcon,
  CloseIcon,
  LinkIcon,
  CheckIcon,
  InfoIcon,
  BeamIcon,
  UndoIcon
} from '../../../components/Icons.jsx';
import { NODE_PRESETS, SURFACE_PRESETS } from '../../../domain/jbeam/constants.js';
import { formatBatchNodeName } from '../../jbeam/batchRenamer.js';

/**
 * Renders the dynamic creation prompt banner and multi-part feedback banner
 * overlaid on the 3D viewport.
 */
export function ViewportStatusBanners({
  currentTool,
  jbeamParts,
  handleSetTool,
  cursorCoords,
  symmetryEnabled,
  nodePreset,
  setNodePreset,
  pendingBeamStart,
  setPendingBeamStart,
  hoveredNodeInfo,
  beamLength,
  beamPreset,
  setBeamPreset,
  pendingTriNodes,
  setPendingTriNodes,
  pendingQuadNodes,
  setPendingQuadNodes,
  surfacePreset,
  setSurfacePreset,
  batchRenamePattern,
  onUpdateBatchRenamePattern,
  batchRenameIndex,
  onUpdateBatchRenameIndex,
  hoveredNodeId,
  lastRenamedFeedback,
  viewportSource,
  multiPartFeedback,
  nonActiveViewType,
  onChangeNonActiveViewType,
  onUndo,
  onDismissMultiPartFeedback
}) {
  const hasParts = jbeamParts && Object.keys(jbeamParts).filter((k) => k !== '__meta').length > 0;

  return (
    <>
      {currentTool !== 'select' && (
        <div className="blender-action-prompt">
          {!hasParts ? (
            <div className="prompt-content-row">
              <span
                className="prompt-tool-badge"
                style={{
                  borderColor: 'rgba(245, 158, 11, 0.4)',
                  background: 'rgba(245, 158, 11, 0.15)',
                  color: '#f59e0b'
                }}
              >
                <NodeIcon size={12} />
                <span>Notice</span>
              </span>
              <span className="prompt-instruction-text" style={{ color: '#fbbf24' }}>
                No active JBeam file open. Open a file to start editing.
              </span>
              <button
                type="button"
                onClick={() => handleSetTool('select')}
                className="prompt-cancel-btn"
                title="Cancel (Esc)"
              >
                <CloseIcon size={10} />
                <span>Esc</span>
              </button>
            </div>
          ) : (
            <>
              {currentTool === 'addNode' && (
                <div className="prompt-content-row">
                  <span className="prompt-instruction-text">
                    Click in viewport to place node
                    {cursorCoords && (
                      <span className="prompt-data-badge">
                        [{cursorCoords.map((c) => c.toFixed(2)).join(', ')}]
                      </span>
                    )}
                    {symmetryEnabled && <span className="prompt-subtle-tag">+ Mirror Pair</span>}
                  </span>
                  <span className="prompt-divider" />
                  <div className="prompt-preset-group">
                    <span className="prompt-preset-label">Preset</span>
                    <CustomSelect
                      value={nodePreset}
                      options={Object.values(NODE_PRESETS).map((p) => ({
                        value: p.id,
                        label: p.label
                      }))}
                      onChange={(val) => setNodePreset(val)}
                      compact={true}
                      searchable={false}
                      className="prompt-custom-select"
                      title="Node Physics Preset"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSetTool('select')}
                    className="prompt-cancel-btn"
                    title="Cancel (Esc or Right-Click)"
                  >
                    <CloseIcon size={10} />
                    <span>Esc</span>
                  </button>
                </div>
              )}

              {currentTool === 'addBeam' && (
                <div className="prompt-content-row">
                  <span className="prompt-instruction-text">
                    {!pendingBeamStart ? (
                      'Click 1st node to start'
                    ) : (
                      <>
                        Connect from <b>&quot;{pendingBeamStart.id || pendingBeamStart}&quot;</b>
                        {pendingBeamStart.tabTitle && (
                          <span
                            className="prompt-comp-tag"
                            style={{ marginLeft: 4, opacity: 0.8, fontSize: 11 }}
                          >
                            ({pendingBeamStart.tabTitle})
                          </span>
                        )}
                        {hoveredNodeInfo && (
                          <>
                            <span style={{ margin: '0 4px', opacity: 0.6 }}>→</span>
                            to <b>&quot;{hoveredNodeInfo.id}&quot;</b>
                            {hoveredNodeInfo.tabTitle && (
                              <span
                                className="prompt-comp-tag"
                                style={{ marginLeft: 4, opacity: 0.8, fontSize: 11 }}
                              >
                                ({hoveredNodeInfo.tabTitle})
                              </span>
                            )}
                            {(hoveredNodeInfo.partName !== pendingBeamStart.partName ||
                              hoveredNodeInfo.isNonActive !== pendingBeamStart.isNonActive) && (
                              <span
                                className="prompt-crosspart-badge"
                                style={{
                                  marginLeft: 6,
                                  color: '#f59e0b',
                                  fontWeight: 600,
                                  fontSize: 11
                                }}
                              >
                                Cross-Part{' '}
                                {hoveredNodeInfo.id === (pendingBeamStart.id || pendingBeamStart)
                                  ? '(Auto-Prefix Clash)'
                                  : '(optional: true)'}
                              </span>
                            )}
                          </>
                        )}
                        {beamLength && (
                          <span className="prompt-data-badge" style={{ marginLeft: 6 }}>
                            {beamLength.toFixed(3)} m
                          </span>
                        )}
                      </>
                    )}
                  </span>
                  <span className="prompt-divider" />
                  <div className="prompt-preset-group">
                    <span className="prompt-preset-label">Preset</span>
                    <CustomSelect
                      value={beamPreset}
                      options={[
                        { value: 'standard', label: 'Standard (2MN/m)' },
                        { value: 'rigid', label: 'Rigid (8MN/m)' },
                        { value: 'support', label: 'Support' },
                        { value: 'light', label: 'Light (800kN/m)' },
                        { value: 'inherit', label: 'Inherit' }
                      ]}
                      onChange={(val) => setBeamPreset(val)}
                      compact={true}
                      searchable={false}
                      className="prompt-custom-select"
                      title="Beam Physics Preset"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingBeamStart(null);
                      handleSetTool('select');
                    }}
                    className="prompt-cancel-btn"
                    title="Cancel (Esc or Right-Click)"
                  >
                    <CloseIcon size={10} />
                    <span>Esc</span>
                  </button>
                </div>
              )}

              {currentTool === 'addTri' && (
                <div className="prompt-content-row">
                  <span className="prompt-instruction-text">
                    Step {pendingTriNodes.length + 1} of 3:
                    <span className="prompt-data-badge">
                      {pendingTriNodes.length === 0
                        ? 'Click 1st vertex'
                        : pendingTriNodes.join(' → ')}
                    </span>
                  </span>
                  <span className="prompt-divider" />
                  <div className="prompt-preset-group">
                    <span className="prompt-preset-label">Preset</span>
                    <CustomSelect
                      value={surfacePreset}
                      options={Object.values(SURFACE_PRESETS).map((p) => ({
                        value: p.id,
                        label: p.label
                      }))}
                      onChange={(val) => setSurfacePreset(val)}
                      compact={true}
                      searchable={false}
                      className="prompt-custom-select"
                      title="Triangle Surface Preset"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingTriNodes([]);
                      handleSetTool('select');
                    }}
                    className="prompt-cancel-btn"
                    title="Cancel (Esc or Right-Click)"
                  >
                    <CloseIcon size={10} />
                    <span>Esc</span>
                  </button>
                </div>
              )}

              {currentTool === 'addQuad' && (
                <div className="prompt-content-row">
                  <span className="prompt-instruction-text">
                    Step {pendingQuadNodes.length + 1} of 4:
                    <span className="prompt-data-badge">
                      {pendingQuadNodes.length === 0
                        ? 'Click 1st vertex'
                        : pendingQuadNodes.join(' → ')}
                    </span>
                  </span>
                  <span className="prompt-divider" />
                  <div className="prompt-preset-group">
                    <span className="prompt-preset-label">Preset</span>
                    <CustomSelect
                      value={surfacePreset}
                      options={Object.values(SURFACE_PRESETS).map((p) => ({
                        value: p.id,
                        label: p.label
                      }))}
                      onChange={(val) => setSurfacePreset(val)}
                      compact={true}
                      searchable={false}
                      className="prompt-custom-select"
                      title="Quad Surface Preset"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingQuadNodes([]);
                      handleSetTool('select');
                    }}
                    className="prompt-cancel-btn"
                    title="Cancel (Esc or Right-Click)"
                  >
                    <CloseIcon size={10} />
                    <span>Esc</span>
                  </button>
                </div>
              )}

              {currentTool === 'extrude' && (
                <div className="prompt-content-row">
                  <span className="prompt-instruction-text">
                    Click destination in 3D viewport or press <kbd>E</kbd> to extend selected
                    node(s).
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSetTool('select')}
                    className="prompt-cancel-btn"
                    title="Cancel (Esc or Right-Click)"
                  >
                    <CloseIcon size={10} />
                    <span>Esc</span>
                  </button>
                </div>
              )}

              {currentTool === 'batchRename' && (
                <div className="prompt-content-row">
                  <div className="prompt-inline-group">
                    <label>Pattern:</label>
                    <input
                      type="text"
                      value={batchRenamePattern}
                      onChange={(e) =>
                        onUpdateBatchRenamePattern && onUpdateBatchRenamePattern(e.target.value)
                      }
                      className="prompt-inline-input"
                      title="Naming scheme with '#' placeholder (e.g. #fl, node_#_r, cab##)"
                      placeholder="#fl"
                    />
                  </div>
                  <div className="prompt-inline-group">
                    <label>Index:</label>
                    <NumberStepper
                      min={1}
                      value={batchRenameIndex}
                      onChange={(val) => onUpdateBatchRenameIndex && onUpdateBatchRenameIndex(val)}
                      title="Next sequential index number"
                      width={54}
                    />
                  </div>
                  <span
                    className="prompt-data-badge"
                    title="Next node clicked will be renamed to this"
                  >
                    Next: <b>{formatBatchNodeName(batchRenamePattern, batchRenameIndex)}</b>
                  </span>
                  <span className="prompt-instruction-text">
                    {hoveredNodeId ? (
                      <span>
                        Rename <b>{hoveredNodeId}</b> →{' '}
                        <b>{formatBatchNodeName(batchRenamePattern, batchRenameIndex)}</b>
                      </span>
                    ) : (
                      <span>Click node in 3D to rename</span>
                    )}
                  </span>
                  {lastRenamedFeedback && (
                    <span className="prompt-toast-success">
                      {lastRenamedFeedback.oldId} → {lastRenamedFeedback.newId}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSetTool('select')}
                    className="prompt-cancel-btn"
                    title="Exit Batch Renamer (Esc)"
                  >
                    <CloseIcon size={10} />
                    <span>Done</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {viewportSource === 'openTabs' && multiPartFeedback && (
        <div
          className={`multipart-feedback-banner type-${multiPartFeedback.type || 'info'}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="multipart-feedback-main">
            <span className="multipart-feedback-icon">
              {multiPartFeedback.type === 'mount' ? (
                <LinkIcon size={13} />
              ) : multiPartFeedback.type === 'clash' ? (
                <CheckIcon size={13} />
              ) : (
                <InfoIcon size={13} />
              )}
            </span>
            <div className="multipart-feedback-text">
              <span className="multipart-feedback-title">{multiPartFeedback.title}</span>
              {multiPartFeedback.summary && (
                <span className="multipart-feedback-summary">{multiPartFeedback.summary}</span>
              )}
            </div>
          </div>

          {Array.isArray(multiPartFeedback.items) && multiPartFeedback.items.length > 0 && (
            <div className="multipart-feedback-chips">
              {multiPartFeedback.items.map((item, idx) => (
                <span key={idx} className="multipart-feedback-chip">
                  {item}
                </span>
              ))}
            </div>
          )}

          <div className="multipart-feedback-actions">
            {multiPartFeedback.type === 'mount' &&
              nonActiveViewType !== 'crossBeams' &&
              onChangeNonActiveViewType && (
                <button
                  type="button"
                  className="multipart-feedback-btn primary"
                  onClick={() => onChangeNonActiveViewType('crossBeams')}
                >
                  <BeamIcon size={11} />
                  <span>View Cross-Beams</span>
                </button>
              )}
            {multiPartFeedback.undoable && onUndo && (
              <button
                type="button"
                className="multipart-feedback-btn"
                onClick={() => {
                  onUndo();
                  if (onDismissMultiPartFeedback) onDismissMultiPartFeedback();
                }}
              >
                <UndoIcon size={11} />
                <span>Undo</span>
              </button>
            )}
            {onDismissMultiPartFeedback && (
              <button
                type="button"
                className="multipart-feedback-close"
                onClick={onDismissMultiPartFeedback}
                title="Dismiss"
              >
                <CloseIcon size={11} />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
