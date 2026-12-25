import React from 'react';
import { FilePlusIcon, CloseIcon } from '../../../components/Icons.jsx';
import { Button, IconButton, Input, ValidationBanner } from '../../../components/ui/index.js';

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
  customDescription: _customDescription,
  setCustomDescription: _setCustomDescription,
  creationSuccessMsg,
  creationErrorMsg,
  handleGenerateJBeam,
  isCreatingJBeam
}) {
  return (
    <div className="dae-section-part2">
      {/* Header with Selected Mesh Count Badge */}
      <div className="dae-section-header">
        <div className="dae-section-title-group">
          <FilePlusIcon size={14} className="dae-panel-title-icon" />
          <span className="dae-section-title">2. Create JBeam for 3D Mesh(es)</span>
        </div>
        <span className={`dae-count-badge ${selectedCount > 0 ? 'is-active' : ''}`}>
          {selectedCount} {selectedCount === 1 ? 'Mesh' : 'Meshes'} Included
        </span>
      </div>

      {/* Feedback Notifications */}
      {creationSuccessMsg && (
        <ValidationBanner severity="success">{creationSuccessMsg}</ValidationBanner>
      )}
      {creationErrorMsg && (
        <ValidationBanner severity="error">{creationErrorMsg}</ValidationBanner>
      )}

      {/* Quick Actions Row */}
      <div className="dae-section-header">
        <Button
          variant="secondary"
          size="sm"
          onClick={handleSelectAllSpawned}
          disabled={spawnedCount === 0}
          title="Include all currently spawned 3D meshes in this JBeam part"
        >
          Use All Spawned in 3D ({spawnedCount})
        </Button>

        {selectedCount > 0 && (
          <Button variant="ghost" size="sm" onClick={handleClearSelection}>
            Clear Selection
          </Button>
        )}
      </div>

      {/* Selected Submeshes Chip Cloud */}
      <div className="dae-chip-cloud-box">
        <div className="dae-chip-cloud">
          {Array.from(selectedMeshes).map((name) => (
            <span key={name} className="dae-mesh-chip">
              <span title={name} className="dae-mesh-chip-name">
                {name}
              </span>
              <IconButton
                size="sm"
                variant="ghost"
                ariaLabel={`Remove ${name} from JBeam part`}
                tooltip={`Remove ${name}`}
                icon={<CloseIcon size={10} />}
                onClick={() => handleRemoveMeshFromSelection(name)}
                style={{ width: 16, height: 16 }}
              />
            </span>
          ))}
        </div>

        {selectedCount === 0 && (
          <div className="dae-model-fallback-text">
            Select meshes in the 3D Submesh Explorer above, or click "Use All Spawned in 3D".
          </div>
        )}
      </div>

      {/* Combined Dimensions & Metrics Card */}
      <div className="dae-bounds-card">
        <div className="dae-bounds-header">
          <span className="dae-bounds-title">Combined 3D Bounds</span>
          {compositeBBox?.totalTriangles > 0 && (
            <span className="dae-tris-badge">
              {compositeBBox.totalTriangles.toLocaleString()} total tris
            </span>
          )}
        </div>

        {compositeBBox?.hasBBox ? (
          <div className="dae-bounds-metrics">
            <span>
              <b>Width (X):</b> {compositeBBox.size.x.toFixed(2)}m
            </span>
            <span>•</span>
            <span>
              <b>Length (Y):</b> {compositeBBox.size.y.toFixed(2)}m
            </span>
            <span>•</span>
            <span>
              <b>Height (Z):</b> {compositeBBox.size.z.toFixed(2)}m
            </span>
          </div>
        ) : (
          <div className="dae-model-fallback-text">
            Select submeshes in Explorer to inspect geometry dimensions.
          </div>
        )}
      </div>

      {/* JBeam Part ID & Filename */}
      <div className="dae-form-field">
        <label htmlFor="dae-part-id-input" className="dae-form-label">
          Part ID / Filename (.jbeam):
        </label>
        <Input
          id="dae-part-id-input"
          type="text"
          size="sm"
          mono
          value={customPartName || derivedPartName}
          onChange={(e) => setCustomPartName(e.target.value)}
          placeholder="e.g. apex_gt_tanker_bed"
        />
      </div>

      {/* Slot Type */}
      <div className="dae-form-field">
        <label htmlFor="dae-slot-type-input" className="dae-form-label">
          Slot Type:
        </label>
        <Input
          id="dae-slot-type-input"
          type="text"
          size="sm"
          mono
          value={customSlotType || activePartKey}
          onChange={(e) => setCustomSlotType(e.target.value)}
          placeholder="e.g. apex_gt_tanker_bed"
        />
      </div>

      {/* Live Flexbody Binding Code Preview */}
      <div className="dae-flexbody-preview">
        <div className="dae-flexbody-preview-head">
          <span>Generated Flexbodies ({selectedCount}):</span>
          <span style={{ color: 'var(--color-accent-primary)' }}>BeamNG Standard</span>
        </div>
        <div className="dae-flexbody-code">
          {selectedCount === 0 ? (
            <span className="dae-model-fallback-text">
              // Select meshes to preview flexbody bindings
            </span>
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
      <Button
        variant="primary"
        size="lg"
        loading={isCreatingJBeam}
        disabled={selectedCount === 0}
        icon={<FilePlusIcon size={14} />}
        onClick={handleGenerateJBeam}
        style={{ width: '100%' }}
      >
        {isCreatingJBeam
          ? 'Creating JBeam File...'
          : `Create ${activePartKey}.jbeam (${selectedCount} ${selectedCount === 1 ? 'Mesh' : 'Meshes'})`}
      </Button>
    </div>
  );
}
