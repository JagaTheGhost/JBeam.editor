import React from 'react';
import { FilePlusIcon, CloseIcon, CheckIcon } from '../../../components/Icons.jsx';

export function MeshJBeamGeneratorSection({
  selectedCount,
  spawnedCount = 0,
  selectedMeshes,
  handleSelectAllSpawned,
  handleClearSelection,
  handleRemoveMeshFromSelection,
  compositeBBox,
  customPartName,
  setCustomPartName,
  derivedPartName,
  activePartKey,
  customSlotType,
  setCustomSlotType,
  customDescription,
  setCustomDescription,
  creationSuccessMsg,
  creationErrorMsg,
  handleGenerateJBeam,
  isCreatingJBeam
}) {
  return (
            <div className="dae-section-part2" style={{
              background: 'rgba(0, 0, 0, 0.25)',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              borderRadius: '8px',
              padding: '12px 14px'
            }}>
              {/* Header with Selected Mesh Count Badge */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <FilePlusIcon size={14} style={{ color: '#38bdf8' }} />
                  <span style={{ fontSize: '12px', fontWeight: 600, color: '#f1f5f9', letterSpacing: '0.02em' }}>
                    2. Create JBeam for 3D Mesh(es)
                  </span>
                </div>
                <span style={{
                  fontSize: '10px',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  background: selectedCount > 0 ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255, 255, 255, 0.08)',
                  color: selectedCount > 0 ? '#38bdf8' : '#94a3b8',
                  fontWeight: 600
                }}>
                  {selectedCount} {selectedCount === 1 ? 'Mesh' : 'Meshes'} Included
                </span>
              </div>

              {/* Feedback Notifications */}
              {creationSuccessMsg && (
                <div style={{
                  padding: '6px 10px',
                  background: 'rgba(34, 197, 94, 0.15)',
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                  borderRadius: '4px',
                  color: '#4ade80',
                  fontSize: '11px',
                  marginBottom: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <CheckIcon size={12} />
                  <span>{creationSuccessMsg}</span>
                </div>
              )}

              {creationErrorMsg && (
                <div style={{
                  padding: '6px 10px',
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '4px',
                  color: '#f87171',
                  fontSize: '11px',
                  marginBottom: '10px'
                }}>
                  {creationErrorMsg}
                </div>
              )}

              {/* Quick Actions Row */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <button
                  type="button"
                  onClick={handleSelectAllSpawned}
                  disabled={spawnedCount === 0}
                  title="Include all currently spawned 3D meshes in this JBeam part"
                  style={{
                    background: 'rgba(56, 189, 248, 0.1)',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    color: '#38bdf8',
                    padding: '3px 8px',
                    borderRadius: '4px',
                    fontSize: '10px',
                    fontWeight: 600,
                    cursor: spawnedCount === 0 ? 'not-allowed' : 'pointer',
                    opacity: spawnedCount === 0 ? 0.5 : 1
                  }}
                >
                  Use All Spawned in 3D ({spawnedCount})
                </button>

                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#94a3b8',
                      fontSize: '10px',
                      cursor: 'pointer',
                      padding: '2px 4px'
                    }}
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              {/* Selected Submeshes Chip Cloud (Uses Explorer solely for selection) */}
              <div style={{
                background: 'rgba(0, 0, 0, 0.25)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '6px',
                padding: '6px',
                marginBottom: '10px',
                minHeight: '44px'
              }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center' }}>
                  {Array.from(selectedMeshes).map(name => (
                    <span
                      key={name}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        background: 'rgba(56, 189, 248, 0.15)',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        borderRadius: '4px',
                        padding: '2px 6px',
                        fontSize: '11px',
                        color: '#f0f9ff'
                      }}
                    >
                      <span title={name} style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveMeshFromSelection(name)}
                        title={`Remove ${name} from JBeam part`}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#38bdf8',
                          cursor: 'pointer',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                          lineHeight: 1
                        }}
                      >
                        <CloseIcon size={10} />
                      </button>
                    </span>
                  ))}
                </div>

                {selectedCount === 0 && (
                  <div style={{ fontSize: '11px', color: '#64748b', fontStyle: 'italic', padding: '4px 0' }}>
                    Select meshes in the 3D Submesh Explorer above, or click "Use All Spawned in 3D".
                  </div>
                )}
              </div>

              {/* Combined Dimensions & Metrics Card */}
              <div style={{
                padding: '8px 10px',
                background: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.2)',
                borderRadius: '6px',
                marginBottom: '10px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 600, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Combined 3D Bounds
                  </span>
                  {compositeBBox?.totalTriangles > 0 && (
                    <span style={{ fontSize: '10px', color: '#94a3b8' }}>
                      {compositeBBox.totalTriangles.toLocaleString()} total tris
                    </span>
                  )}
                </div>

                {compositeBBox?.hasBBox ? (
                  <div style={{ display: 'flex', gap: '10px', fontSize: '11px', color: '#f1f5f9' }}>
                    <span><b>Width (X):</b> {compositeBBox.size.x.toFixed(2)}m</span>
                    <span style={{ color: 'rgba(255,255,255,0.2)' }}>•</span>
                    <span><b>Length (Y):</b> {compositeBBox.size.y.toFixed(2)}m</span>
                    <span style={{ color: 'rgba(255,255,255,0.2)' }}>•</span>
                    <span><b>Height (Z):</b> {compositeBBox.size.z.toFixed(2)}m</span>
                  </div>
                ) : (
                  <div style={{ fontSize: '11px', color: '#64748b', fontStyle: 'italic' }}>
                    Select submeshes in Explorer to inspect geometry dimensions.
                  </div>
                )}
              </div>

              {/* JBeam Part ID & Filename */}
              <div style={{ marginBottom: '8px' }}>
                <label style={{ fontSize: '11px', color: '#94a3b8', display: 'block', marginBottom: '3px' }}>
                  Part ID / Filename (.jbeam):
                </label>
                <input
                  type="text"
                  value={customPartName || derivedPartName}
                  onChange={(e) => setCustomPartName(e.target.value)}
                  placeholder="e.g. apex_gt_tanker_bed"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    background: 'rgba(0, 0, 0, 0.25)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '4px',
                    padding: '5px 8px',
                    fontSize: '11px',
                    color: '#f8fafc'
                  }}
                />
              </div>

              {/* Slot Type */}
              <div style={{ marginBottom: '8px' }}>
                <label style={{ fontSize: '11px', color: '#94a3b8', display: 'block', marginBottom: '3px' }}>
                  Slot Type:
                </label>
                <input
                  type="text"
                  value={customSlotType || activePartKey}
                  onChange={(e) => setCustomSlotType(e.target.value)}
                  placeholder="e.g. apex_gt_tanker_bed"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    background: 'rgba(0, 0, 0, 0.25)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '4px',
                    padding: '5px 8px',
                    fontSize: '11px',
                    color: '#f8fafc'
                  }}
                />
              </div>

              {/* Live Flexbody Binding Code Preview */}
              <div style={{
                background: 'rgba(0, 0, 0, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '5px',
                padding: '6px 8px',
                marginBottom: '12px'
              }}>
                <div style={{ fontSize: '10px', color: '#94a3b8', marginBottom: '4px', fontWeight: 600, display: 'flex', justifyContent: 'space-between' }}>
                  <span>Generated Flexbodies ({selectedCount}):</span>
                  <span style={{ color: '#38bdf8' }}>BeamNG Standard</span>
                </div>
                <div style={{
                  maxHeight: '75px',
                  overflowY: 'auto',
                  fontFamily: 'monospace',
                  fontSize: '10px',
                  lineHeight: '1.4',
                  color: '#93c5fd'
                }}>
                  {selectedCount === 0 ? (
                    <span style={{ color: '#64748b' }}>// Select meshes to preview flexbody bindings</span>
                  ) : (
                    Array.from(selectedMeshes).map((m, i) => (
                      <div key={m}>
                        ["{m}", ["{activePartKey}"]]{i < selectedCount - 1 ? ',' : ''}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Create Button */}
              <button
                type="button"
                onClick={handleGenerateJBeam}
                disabled={isCreatingJBeam || selectedCount === 0}
                className="btn-primary"
                style={{
                  width: '100%',
                  background: selectedCount > 0 ? '#0284c7' : '#334155',
                  border: 'none',
                  color: '#ffffff',
                  padding: '8px 12px',
                  borderRadius: '5px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: isCreatingJBeam ? 'wait' : (selectedCount > 0 ? 'pointer' : 'not-allowed'),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  opacity: isCreatingJBeam || selectedCount === 0 ? 0.6 : 1
                }}
              >
                <FilePlusIcon size={14} />
                <span>
                  {isCreatingJBeam
                    ? 'Creating JBeam File...'
                    : `Create ${activePartKey}.jbeam (${selectedCount} ${selectedCount === 1 ? 'Mesh' : 'Meshes'})`}
                </span>
              </button>
            </div>
  );
}
