import React from 'react';
import CustomSelect from '../../../components/CustomSelect.jsx';
import { getSymmetricNodeId } from '../../jbeam/symmetryUtils.js';
import {
  EditIcon,
  CheckIcon,
  CloseIcon,
  MeshIcon,
  FocusIcon,
  WarningIcon
} from '../../../components/Icons.jsx';
import { BatchRenamerSection } from './BatchRenamerSection.jsx';

function getInputTypeForProp(val) {
  if (typeof val === 'string' && (val.includes('$') || val.includes('=') || isNaN(Number(val)))) {
    return 'text';
  }
  return 'number';
}

export function NodeInspector({
  foundNode,
  foundPartName,
  jbeamParts,
  effectiveNodeId,
  localCoords,
  handleCoordInput,
  isEditingName,
  nameInput,
  setNameInput,
  setIsEditingName,
  onRenameNode,
  symmetryEnabled,
  onToggleSymmetry,
  onJumpToCode,
  nodePropsInput,
  setNodePropsInput,
  onUpdateNodeProperties,
  connectedBeams,
  onSelectBeam,
  flexbodyAssociations,
  visualMeshName,
  highlightedSubmesh,
  onHighlightSubmesh,
  isolateMatchingMesh,
  onToggleIsolateMesh,
  batchRenameActive,
  batchRenamePattern,
  batchRenameIndex,
  onUpdateBatchRenamePattern,
  onUpdateBatchRenameIndex,
  onResetBatchRenameIndex,
  onToggleBatchRename
}) {
  const mirrorId = symmetryEnabled ? getSymmetricNodeId(effectiveNodeId) : null;
  const otherProps = Object.keys(foundNode).filter(
    (k) => !['__meta', 'id', 'name', 'posX', 'posY', 'posZ', 'pos'].includes(k)
  );

  const commitNodeProp = (propKey, rawVal) => {
    if (!onUpdateNodeProperties || !foundNode) return;
    const num = Number(rawVal);
    const parsed = isNaN(num) ? rawVal : num;
    onUpdateNodeProperties(foundPartName, effectiveNodeId, { [propKey]: parsed });
  };

  const handleStartRename = () => {
    setNameInput(effectiveNodeId);
    setIsEditingName(true);
  };

  const handleConfirmRename = () => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== effectiveNodeId && onRenameNode) {
      onRenameNode(foundPartName, effectiveNodeId, trimmed, { symmetry: symmetryEnabled });
    }
    setIsEditingName(false);
  };

  const handleCancelRename = () => {
    setNameInput(effectiveNodeId);
    setIsEditingName(false);
  };

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span className="badge badge-node">NODE</span>
        {isEditingName ? (
          <div className="inspector-rename-box">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmRename();
                if (e.key === 'Escape') handleCancelRename();
              }}
              className="inspector-rename-input"
              autoFocus
              placeholder="New node ID..."
            />
            <button
              onClick={handleConfirmRename}
              className="rename-action-btn confirm"
              title="Confirm Rename across document (Enter)"
            >
              <CheckIcon size={12} />
            </button>
            <button
              onClick={handleCancelRename}
              className="rename-action-btn cancel"
              title="Cancel (Esc)"
            >
              <CloseIcon size={12} />
            </button>
          </div>
        ) : (
          <div className="inspector-title-row">
            <span className="inspector-title">{effectiveNodeId}</span>
            <button
              onClick={handleStartRename}
              className="rename-trigger-btn"
              title="Rename node across entire part & attached beams/surfaces"
            >
              <EditIcon size={13} />
            </button>
          </div>
        )}
      </div>

      <div className="inspector-section">
        <div
          className="inspector-section-title"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span>Part Assignment</span>
          <button
            onClick={onToggleSymmetry}
            className={`symmetry-toggle-btn ${symmetryEnabled ? 'active' : ''}`}
            title="Toggle automatic left/right node symmetry"
          >
            Symmetry: {symmetryEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
        <div className="prop-row">
          <span className="prop-label">Part</span>
          <span className="prop-value">{foundPartName}</span>
        </div>
        {mirrorId && (
          <div className="prop-row">
            <span className="prop-label">Mirrored Node</span>
            <span className="prop-value" style={{ color: 'var(--bng-orange-hover, #33ADFF)' }}>
              {mirrorId} {symmetryEnabled ? '(Synced)' : '(Inactive)'}
            </span>
          </div>
        )}
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Physics Coordinates (meters)</div>
        <div className="coord-grid">
          <div className="coord-field">
            <label style={{ color: '#ff5252' }}>X (Lateral)</label>
            <input
              type="number"
              step="0.005"
              value={localCoords.x}
              onChange={(e) => handleCoordInput('x', e.target.value)}
              className="inspector-input"
            />
          </div>
          <div className="coord-field">
            <label style={{ color: '#69f0ae' }}>Y (Longitudinal)</label>
            <input
              type="number"
              step="0.005"
              value={localCoords.y}
              onChange={(e) => handleCoordInput('y', e.target.value)}
              className="inspector-input"
            />
          </div>
          <div className="coord-field">
            <label style={{ color: '#448aff' }}>Z (Vertical)</label>
            <input
              type="number"
              step="0.005"
              value={localCoords.z}
              onChange={(e) => handleCoordInput('z', e.target.value)}
              className="inspector-input"
            />
          </div>
        </div>
      </div>

      {/* Flexbody Association & 3D Mesh Driver Link */}
      {(() => {
        const nodeGroups = flexbodyAssociations.nodeToGroups[effectiveNodeId] || [];
        const drivingFlexbodies = flexbodyAssociations.getFlexbodiesForNode(effectiveNodeId);
        return (
          <div className="inspector-section">
            <div className="inspector-section-title">Flexbody Association</div>
            <div className="prop-row">
              <span className="prop-label">Node Group(s)</span>
              <span className="prop-value">
                {nodeGroups.length > 0 ? (
                  <span className="node-group-badge-list">
                    {nodeGroups.map((g, idx) => (
                      <span key={`${g}_${idx}`} className="badge-group-pill">
                        {g}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="text-muted" style={{ fontStyle: 'italic', fontSize: 11 }}>
                    (Ungrouped - not bound to flexbody)
                  </span>
                )}
              </span>
            </div>
            {drivingFlexbodies.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 5 }}>
                  Deforms Visual 3D Mesh ({drivingFlexbodies.length}):
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {drivingFlexbodies.map((fb, idx) => (
                    <button
                      key={`${fb.meshName}_${idx}`}
                      onClick={() => onHighlightSubmesh && onHighlightSubmesh(fb.meshName)}
                      className={`btn-submesh-link ${highlightedSubmesh === fb.meshName ? 'active-highlight' : ''}`}
                      title={`Click to highlight "${fb.meshName}" (${fb.nodeCount} driver nodes) in 3D Viewport`}
                    >
                      <MeshIcon size={11} />
                      <span>{fb.meshName}</span>
                      {fb.isMatchedInDae && <span className="submesh-dae-badge">3D</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Physical Properties (nodeWeight, nodeMaterial, frictionCoef) */}
      <div className="inspector-section">
        <div className="inspector-section-title">Physical Properties</div>

        {/* Node Physics Sanity Warnings */}
        {(() => {
          const numW = Number(nodePropsInput.nodeWeight || foundNode.nodeWeight);
          if (!isNaN(numW) && numW < 0.2 && numW > 0) {
            return (
              <div className="inspector-warning-box">
                <span className="warning-icon">
                  <WarningIcon size={14} className="text-warning" />
                </span>
                <div>
                  <strong>Physics Instability:</strong> <code>nodeWeight</code> ({numW} kg) is
                  unusually low (&lt;0.2 kg). High beam stiffness may cause mesh exploding or
                  simulation spiking.
                </div>
              </div>
            );
          }
          if (!isNaN(numW) && numW > 500) {
            return (
              <div className="inspector-warning-box">
                <span className="warning-icon">
                  <WarningIcon size={14} className="text-warning" />
                </span>
                <div>
                  <strong>High Node Mass:</strong> <code>nodeWeight</code> ({numW} kg) is very heavy
                  (&gt;500 kg). Ensure attached beams have sufficient stiffness.
                </div>
              </div>
            );
          }
          return null;
        })()}

        <div className="prop-row">
          <span className="prop-label" title="Physical weight of node in kilograms">
            nodeWeight
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type={getInputTypeForProp(nodePropsInput.nodeWeight)}
              step="0.1"
              className="inspector-prop-input"
              value={nodePropsInput.nodeWeight}
              placeholder="4.5"
              onChange={(e) =>
                setNodePropsInput((prev) => ({ ...prev, nodeWeight: e.target.value }))
              }
              onBlur={() => commitNodeProp('nodeWeight', nodePropsInput.nodeWeight)}
              onKeyDown={(e) =>
                e.key === 'Enter' && commitNodeProp('nodeWeight', nodePropsInput.nodeWeight)
              }
              title="Node mass in kilograms"
            />
            <span className="prop-unit-hint">kg</span>
          </div>
        </div>

        <div className="prop-row" style={{ alignItems: 'center' }}>
          <span className="prop-label" title="Surface collision & friction material">
            nodeMaterial
          </span>
          <CustomSelect
            value={foundNode.nodeMaterial || '|NM_METAL'}
            options={[
              { value: '|NM_METAL', label: '|NM_METAL (Steel/Sheet metal)' },
              { value: '|NM_PLASTIC', label: '|NM_PLASTIC (Polymer/Bumper)' },
              { value: '|NM_RUBBER', label: '|NM_RUBBER (Rubber/Bushing)' },
              { value: '|NM_GLASS', label: '|NM_GLASS (Glass pane)' },
              { value: '|NM_ALUMINUM', label: '|NM_ALUMINUM (Alloy/Lightweight)' }
            ]}
            onChange={(mat) =>
              onUpdateNodeProperties &&
              onUpdateNodeProperties(foundPartName, effectiveNodeId, { nodeMaterial: mat })
            }
            compact={true}
            searchable={false}
            className="inspector-custom-select"
            title="Change Node Collision Material"
          />
        </div>

        <div className="prop-row">
          <span
            className="prop-label"
            title="Surface ground/tire friction coefficient (default 0.5)"
          >
            frictionCoef
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type={getInputTypeForProp(nodePropsInput.frictionCoef)}
              step="0.05"
              min="0"
              max="3"
              className="inspector-prop-input"
              value={nodePropsInput.frictionCoef}
              placeholder="0.5"
              onChange={(e) =>
                setNodePropsInput((prev) => ({ ...prev, frictionCoef: e.target.value }))
              }
              onBlur={() => commitNodeProp('frictionCoef', nodePropsInput.frictionCoef)}
              onKeyDown={(e) =>
                e.key === 'Enter' && commitNodeProp('frictionCoef', nodePropsInput.frictionCoef)
              }
              title="Friction coefficient (0.0 = ice, 0.5 = normal, 1.0+ = sticky)"
            />
            <span className="prop-unit-hint">coef</span>
          </div>
        </div>

        {/* Other Attributes */}
        {otherProps.filter((k) => !['nodeWeight', 'nodeMaterial', 'frictionCoef'].includes(k))
          .length > 0 && (
          <div
            style={{ marginTop: 6, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 6 }}
          >
            <div
              style={{
                fontSize: 9.5,
                color: 'var(--text-muted)',
                marginBottom: 4,
                textTransform: 'uppercase',
                letterSpacing: 0.5
              }}
            >
              Other Attributes
            </div>
            {otherProps
              .filter((k) => !['nodeWeight', 'nodeMaterial', 'frictionCoef'].includes(k))
              .map((k) => (
                <div key={k} className="prop-row">
                  <span className="prop-label">{k}</span>
                  <span className="prop-value">{String(foundNode[k])}</span>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Connected Beams Graph Navigation Section */}
      <div className="inspector-section">
        <div className="inspector-section-title">Connected Beams ({connectedBeams.length})</div>
        {connectedBeams.length === 0 ? (
          <div
            className="text-muted"
            style={{ fontSize: 11, fontStyle: 'italic', padding: '4px 0' }}
          >
            No connected beams found
          </div>
        ) : (
          <div className="connected-beams-container">
            {connectedBeams.map((cb, idx) => (
              <button
                key={`${cb.partName}_${cb.beamKey || idx}`}
                type="button"
                className="connected-beam-chip"
                onClick={() => onSelectBeam && onSelectBeam(cb.partName, cb.beamKey, cb.beam)}
                title={`Click to select beam "${effectiveNodeId} ↔ ${cb.otherNodeId}" in 3D Viewport & Inspector`}
              >
                <span className="beam-chip-nodes">
                  ↔ <strong>{cb.otherNodeId}</strong>
                </span>
                {cb.beamType && cb.beamType !== '|NORMAL' && (
                  <span
                    className={`beam-chip-tag beam-chip-${cb.beamType.replace('|', '').toLowerCase()}`}
                  >
                    {cb.beamType.replace('|', '')}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {foundNode.__meta?.range && (
        <button
          onClick={() =>
            onJumpToCode &&
            onJumpToCode(foundNode.__meta.range[0] + 1, {
              partName: foundPartName,
              filePath:
                foundNode?.__filePath ||
                foundNode?.filePath ||
                jbeamParts?.[foundPartName]?.__filePath,
              id: effectiveNodeId,
              type: 'node'
            })
          }
          className="btn-secondary"
          style={{ width: '100%', marginTop: 8 }}
        >
          Jump to Node in Source (Ln {foundNode.__meta.range[0] + 1})
        </button>
      )}

      {batchRenameActive && (
        <BatchRenamerSection
          batchRenamePattern={batchRenamePattern}
          batchRenameIndex={batchRenameIndex}
          onUpdateBatchRenamePattern={onUpdateBatchRenamePattern}
          onUpdateBatchRenameIndex={onUpdateBatchRenameIndex}
          onResetBatchRenameIndex={onResetBatchRenameIndex}
          onToggleBatchRename={onToggleBatchRename}
        />
      )}
    </div>
  );
}
