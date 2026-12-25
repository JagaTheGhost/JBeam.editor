import React, { useState, useRef, useEffect } from 'react';
import CustomSelect from '../../../components/CustomSelect.jsx';
import NumberStepper from '../../../components/NumberStepper.jsx';
import {
  NodeIcon,
  CloseIcon,
  LinkIcon,
  CheckIcon,
  InfoIcon,
  BeamIcon,
  UndoIcon,
  ChevronDownIcon,
  BoxSelectIcon,
  TriangleIcon,
  QuadIcon,
  ExtrudeIcon,
  TagIcon,
  SnapIcon
} from '../../../components/Icons.jsx';
import { NODE_PRESETS, SURFACE_PRESETS } from '../../../domain/jbeam/constants.js';
import { formatBatchNodeName } from '../../jbeam/batchRenamer.js';
import './unifiedToolBar.css';

/**
 * Reusable compact combo-input (free-text + searchable/selectable dropdown menu)
 * used in the unified bottom tool dock.
 */
function ToolComboInput({
  label,
  value,
  onChange,
  placeholder,
  inputClassName,
  ariaLabel,
  title,
  options = [],
  emptyLabel = 'None (empty)',
  onSelectOption = null
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (open) {
        e.stopPropagation();
        setOpen(false);
      }
      return;
    }
    e.stopPropagation();
  };

  return (
    <div className="utb-field" ref={wrapRef}>
      <span className="utb-label">{label}</span>
      <div className="utb-combo">
        <input
          type="text"
          className={`utb-input ${inputClassName || ''}`}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          onFocus={() => options.length > 0 && setOpen(true)}
          onKeyDown={handleKeyDown}
          aria-label={ariaLabel}
          title={title}
        />
        {options.length > 0 && (
          <button
            type="button"
            className="utb-combo-btn"
            onClick={() => setOpen((v) => !v)}
            aria-label={`Toggle ${label} options`}
            title={`Choose ${label}`}
          >
            <ChevronDownIcon size={12} />
          </button>
        )}
        {open && options.length > 0 && (
          <div className="utb-menu" role="listbox">
            {emptyLabel !== null && (
              <button
                type="button"
                className={`utb-menu-item ${!value ? 'is-active' : ''}`}
                onClick={() => {
                  if (onSelectOption) onSelectOption({ value: '' });
                  else onChange?.('');
                  setOpen(false);
                }}
              >
                <span>{emptyLabel}</span>
              </button>
            )}
            {options.map((opt) => {
              const optVal = typeof opt === 'string' ? opt : opt.value;
              const optLabel = typeof opt === 'string' ? opt : opt.label;
              const optHint = typeof opt === 'string' ? null : opt.hint;
              return (
                <button
                  key={optVal}
                  type="button"
                  className={`utb-menu-item ${value === optVal ? 'is-active' : ''}`}
                  onClick={() => {
                    if (onSelectOption)
                      onSelectOption(typeof opt === 'string' ? { value: opt } : opt);
                    else onChange?.(optVal);
                    setOpen(false);
                  }}
                >
                  <span>{optLabel}</span>
                  {optHint && <span className="utb-menu-hint">{optHint}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const TOOL_META = {
  boxSelect: { label: 'Box Select', icon: <BoxSelectIcon size={12} /> },
  addNode: { label: 'Add Node', icon: <NodeIcon size={12} /> },
  addBeam: { label: 'Add Beam', icon: <BeamIcon size={12} /> },
  addTri: { label: 'Add Tri', icon: <TriangleIcon size={12} /> },
  addQuad: { label: 'Add Quad', icon: <QuadIcon size={12} /> },
  extrude: { label: 'Extrude', icon: <ExtrudeIcon size={12} /> },
  batchRename: { label: 'Renamer', icon: <TagIcon size={12} /> }
};

/**
 * Unified adaptive bottom tool dock (1-row compact pill for simple tools,
 * 2-row CAD card for multi-field tools) plus multi-part feedback banner.
 */
export function ViewportStatusBanners({
  currentTool,
  jbeamParts,
  handleSetTool,
  cursorCoords,
  isAssemblyWorkspace = false,
  snapMode = 'grid',
  handleToggleSnapMode = null,
  snapToMeshVertex = false,
  handleToggleDaeSnapValue = null,
  internalGridSnap = 0.1,
  cycleGridSnap = null,
  nodePreset,
  setNodePreset,
  nodeNamePrefix = '',
  onChangeNodeNamePrefix,
  nodeGroup = '',
  onChangeNodeGroup,
  nodeComment = '',
  onChangeNodeComment,
  onSelectCommentSection = null,
  availableNodeGroups = [],
  availableSectionBaseNames = [],
  commentSections = [],
  previewNodeId = '',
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
  const isOpen = currentTool !== 'select';
  const [renderedTool, setRenderedTool] = useState(isOpen ? currentTool : null);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRenderedTool(currentTool);
      setIsClosing(false);
    } else if (renderedTool) {
      setIsClosing(true);
      const timer = setTimeout(() => {
        setRenderedTool(null);
        setIsClosing(false);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isOpen, currentTool, renderedTool]);

  const activeTool = isOpen ? currentTool : renderedTool;
  const toolMeta = TOOL_META[activeTool] || { label: activeTool, icon: <NodeIcon size={12} /> };
  const isTwoRowTool = hasParts && (activeTool === 'addNode' || activeTool === 'batchRename');

  const handleCloseTool = () => {
    if (currentTool === 'addBeam' && setPendingBeamStart) setPendingBeamStart(null);
    if (currentTool === 'addTri' && setPendingTriNodes) setPendingTriNodes([]);
    if (currentTool === 'addQuad' && setPendingQuadNodes) setPendingQuadNodes([]);
    handleSetTool('select');
  };

  const snapActive =
    (snapMode === 'grid' && internalGridSnap > 0) || (snapMode === 'dae' && snapToMeshVertex);

  return (
    <>
      {activeTool && (
        <div
          className={`utb-dock ${isTwoRowTool ? 'is-expanded' : 'is-compact'} ${isClosing ? 'is-closing' : ''}`}
          role="region"
          aria-label={`${toolMeta.label} controls`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Unified Header / Single-Row Bar */}
          <div className="utb-header">
            <div className="utb-header-left">
              <span className={`utb-tool-badge ${!hasParts ? 'is-warn' : ''}`}>
                {toolMeta.icon}
                <span>{!hasParts ? 'Notice' : toolMeta.label}</span>
              </span>

              {!hasParts ? (
                <span className="utb-instruction" style={{ color: '#fbbf24' }}>
                  No active JBeam file open. Open a file to start editing.
                </span>
              ) : (
                <>
                  {activeTool === 'boxSelect' && (
                    <span className="utb-instruction">
                      Drag a marquee box in 3D to multi-select nodes · Hold <kbd>Shift</kbd> to add
                    </span>
                  )}

                  {activeTool === 'addNode' && (
                    <>
                      {previewNodeId && (
                        <span
                          className="utb-preview-pill"
                          title="Next node ID that will be placed"
                        >
                          → {previewNodeId}
                        </span>
                      )}
                      {cursorCoords && (
                        <span className="utb-coords">
                          [{cursorCoords.map((c) => c.toFixed(2)).join(', ')}]
                        </span>
                      )}
                    </>
                  )}

                  {activeTool === 'addBeam' && (
                    <span className="utb-instruction">
                      {!pendingBeamStart ? (
                        'Click 1st node to start'
                      ) : (
                        <>
                          Connect <b>{pendingBeamStart.id || pendingBeamStart}</b>
                          {pendingBeamStart.tabTitle && (
                            <span style={{ opacity: 0.75 }}>({pendingBeamStart.tabTitle})</span>
                          )}
                          {hoveredNodeInfo && (
                            <>
                              <span style={{ opacity: 0.6 }}>→</span>
                              <b>{hoveredNodeInfo.id}</b>
                              {hoveredNodeInfo.tabTitle && (
                                <span style={{ opacity: 0.75 }}>({hoveredNodeInfo.tabTitle})</span>
                              )}
                              {(hoveredNodeInfo.partName !== pendingBeamStart.partName ||
                                hoveredNodeInfo.isNonActive !== pendingBeamStart.isNonActive) && (
                                <span className="utb-crosspart-badge">
                                  Cross-Part{' '}
                                  {hoveredNodeInfo.id === (pendingBeamStart.id || pendingBeamStart)
                                    ? '(Auto-Prefix Clash)'
                                    : '(optional: true)'}
                                </span>
                              )}
                            </>
                          )}
                          {beamLength && (
                            <span className="utb-preview-pill">{beamLength.toFixed(3)} m</span>
                          )}
                        </>
                      )}
                    </span>
                  )}

                  {activeTool === 'addTri' && (
                    <span className="utb-instruction">
                      <span>Step {pendingTriNodes.length + 1} of 3</span>
                      <span className="utb-preview-pill">
                        {pendingTriNodes.length === 0
                          ? 'Click 1st vertex'
                          : pendingTriNodes.join(' → ')}
                      </span>
                    </span>
                  )}

                  {activeTool === 'addQuad' && (
                    <span className="utb-instruction">
                      <span>Step {pendingQuadNodes.length + 1} of 4</span>
                      <span className="utb-preview-pill">
                        {pendingQuadNodes.length === 0
                          ? 'Click 1st vertex'
                          : pendingQuadNodes.join(' → ')}
                      </span>
                    </span>
                  )}

                  {activeTool === 'extrude' && (
                    <span className="utb-instruction">
                      Click destination in 3D or press <kbd>E</kbd> to extend selected node(s)
                    </span>
                  )}

                  {activeTool === 'batchRename' && (
                    <>
                      <span
                        className="utb-preview-pill"
                        title="Next node clicked will be renamed to this"
                      >
                        Next: {formatBatchNodeName(batchRenamePattern, batchRenameIndex)}
                      </span>
                      <span className="utb-instruction">
                        {hoveredNodeId ? (
                          <>
                            Rename <b>{hoveredNodeId}</b> →{' '}
                            <b>{formatBatchNodeName(batchRenamePattern, batchRenameIndex)}</b>
                          </>
                        ) : (
                          'Click node in 3D to rename'
                        )}
                      </span>
                      {lastRenamedFeedback && (
                        <span className="utb-toast-success">
                          {lastRenamedFeedback.oldId} → {lastRenamedFeedback.newId}
                        </span>
                      )}
                    </>
                  )}
                </>
              )}
            </div>

            <div className="utb-header-right">
              {/* Moved Grid / DAE Snap Split Pill (Add Node only) */}
              {hasParts && activeTool === 'addNode' && !isAssemblyWorkspace && (
                <div className="utb-snap-pill" role="group" aria-label="Snap controls">
                  <button
                    type="button"
                    className="utb-snap-mode-btn"
                    onClick={() => handleToggleSnapMode?.()}
                    title={`Snap Mode: ${snapMode === 'grid' ? 'Grid Snap' : 'DAE Mesh Snap'}. Click to switch.`}
                  >
                    <SnapIcon size={12} active={snapActive} />
                    <span>{snapMode === 'grid' ? 'Grid' : 'DAE'}</span>
                  </button>
                  <button
                    type="button"
                    className={`utb-snap-val-btn ${snapActive ? 'active' : ''}`}
                    onClick={() => {
                      if (snapMode === 'grid') cycleGridSnap?.();
                      else handleToggleDaeSnapValue?.();
                    }}
                    title={
                      snapMode === 'grid'
                        ? 'Click to cycle grid step: Free, 0.05m, 0.1m, 0.25m, 0.5m [G]'
                        : `DAE Mesh Snapping: ${snapToMeshVertex ? 'ON' : 'OFF'}. Click to toggle.`
                    }
                  >
                    {snapMode === 'grid'
                      ? internalGridSnap > 0
                        ? `${internalGridSnap}m`
                        : 'Free'
                      : snapToMeshVertex
                        ? 'ON'
                        : 'OFF'}
                  </button>
                </div>
              )}

              {hasParts && activeTool === 'addBeam' && (
                <>
                  <span className="utb-divider" />
                  <div className="utb-inline-preset">
                    <span className="utb-inline-label">Preset</span>
                    <CustomSelect
                      value={beamPreset}
                      options={[
                        { value: 'normal', label: 'Normal' },
                        { value: 'support', label: 'Support' },
                        { value: 'aniso', label: 'Aniso' },
                        { value: 'hydro', label: 'Hydro' },
                        { value: 'bounded', label: 'Bounded' }
                      ]}
                      onChange={(val) => setBeamPreset(val)}
                      compact={true}
                      searchable={false}
                      className="utb-custom-select"
                      title="Beam Type Preset"
                    />
                  </div>
                </>
              )}

              {hasParts && (activeTool === 'addTri' || activeTool === 'addQuad') && (
                <>
                  <span className="utb-divider" />
                  <div className="utb-inline-preset">
                    <span className="utb-inline-label">Preset</span>
                    <CustomSelect
                      value={surfacePreset}
                      options={Object.values(SURFACE_PRESETS).map((p) => ({
                        value: p.id,
                        label: p.label
                      }))}
                      onChange={(val) => setSurfacePreset(val)}
                      compact={true}
                      searchable={false}
                      className="utb-custom-select"
                      title={`${activeTool === 'addTri' ? 'Triangle' : 'Quad'} Surface Preset`}
                    />
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={handleCloseTool}
                className="utb-close-btn"
                title={activeTool === 'batchRename' ? 'Exit Batch Renamer (Esc)' : 'Close Tool (Esc)'}
              >
                <CloseIcon size={10} />
                <span>{activeTool === 'batchRename' ? 'Done' : 'Esc'}</span>
              </button>
            </div>
          </div>

          {/* 2-Row Body for Multi-Field Tools */}
          {hasParts && activeTool === 'addNode' && (
            <div className="utb-body">
              <ToolComboInput
                label="Comment"
                value={nodeComment}
                onChange={onChangeNodeComment}
                placeholder="Section / comment"
                ariaLabel="Node section comment"
                title="Section comment (select existing section or type a new one)"
                emptyLabel="None (no comment)"
                options={commentSections.map((sec) => ({
                  value: sec.comment,
                  label: sec.comment,
                  section: sec
                }))}
                onSelectOption={(opt) => {
                  if (onSelectCommentSection) {
                    onSelectCommentSection(opt.section || null, opt.value || '');
                  } else {
                    onChangeNodeComment?.(opt.value || '');
                  }
                }}
              />

              <ToolComboInput
                label="Name"
                value={nodeNamePrefix}
                onChange={onChangeNodeNamePrefix}
                placeholder="n (auto)"
                inputClassName="is-mono"
                ariaLabel="Node name prefix"
                title="Node base name (numbers & L/R mirror suffix are added automatically)"
                emptyLabel="n (default)"
                options={availableSectionBaseNames}
              />

              <ToolComboInput
                label="Group"
                value={nodeGroup}
                onChange={onChangeNodeGroup}
                placeholder="None (optional)"
                ariaLabel="Node group"
                title="Node group (leave empty to omit group)"
                emptyLabel="None (empty)"
                options={availableNodeGroups}
              />

              <div className="utb-field">
                <span className="utb-label">Preset</span>
                <CustomSelect
                  value={nodePreset}
                  options={Object.values(NODE_PRESETS).map((p) => ({
                    value: p.id,
                    label: p.label
                  }))}
                  onChange={(val) => setNodePreset(val)}
                  compact={true}
                  searchable={false}
                  className="utb-preset-select"
                  title="Node Properties Preset"
                />
              </div>
            </div>
          )}

          {hasParts && activeTool === 'batchRename' && (
            <div className="utb-body is-two-col">
              <div className="utb-field">
                <span className="utb-label">Pattern (# = number)</span>
                <div className="utb-combo">
                  <input
                    type="text"
                    value={batchRenamePattern}
                    onChange={(e) =>
                      onUpdateBatchRenamePattern && onUpdateBatchRenamePattern(e.target.value)
                    }
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') e.stopPropagation();
                    }}
                    className="utb-input is-mono"
                    title="Naming scheme with '#' placeholder (e.g. #fl, node_#_r, cab##)"
                    placeholder="#fl"
                  />
                </div>
              </div>

              <div className="utb-field">
                <span className="utb-label">Index</span>
                <NumberStepper
                  min={1}
                  value={batchRenameIndex}
                  onChange={(val) => onUpdateBatchRenameIndex && onUpdateBatchRenameIndex(val)}
                  title="Next sequential index number"
                  width={68}
                />
              </div>
            </div>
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
