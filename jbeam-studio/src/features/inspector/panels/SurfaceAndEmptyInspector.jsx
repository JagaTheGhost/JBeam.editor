import React from 'react';
import CustomSelect from '../../../components/CustomSelect.jsx';
import { getSymmetricNodeId } from '../../jbeam/symmetryUtils.js';
import {
  MeshIcon,
  FocusIcon,
  CloseIcon,
  WarningIcon,
  SubdivideIcon
} from '../../../components/Icons.jsx';
import { Button } from '../../../components/ui/index.js';
import { BatchRenamerSection } from './BatchRenamerSection.jsx';

export function SurfaceInspector({
  selectedSurfaceInfo,
  jbeamParts,
  symmetryEnabled,
  onFlipSurfaceNormal,
  onSelectNode,
  onJumpToCode,
  onDeleteSelected = null,
  readOnly = false
}) {
  const isQuad = selectedSurfaceInfo.type === 'quad';
  const nodes =
    selectedSurfaceInfo.nodes ||
    [
      selectedSurfaceInfo.id1,
      selectedSurfaceInfo.id2,
      selectedSurfaceInfo.id3,
      selectedSurfaceInfo.id4
    ].filter(Boolean);
  const normal = selectedSurfaceInfo.normal || [0, 1, 0];
  const area = selectedSurfaceInfo.area || 0;
  const surfaceType = String(
    selectedSurfaceInfo.triangleType || selectedSurfaceInfo.quadType || 'NORMALTYPE'
  ).toUpperCase();
  const dragCoef = selectedSurfaceInfo.dragCoef;
  const liftCoef = selectedSurfaceInfo.liftCoef;
  const groundModel = selectedSurfaceInfo.groundModel;
  const pressureGroup = selectedSurfaceInfo.pressureGroup;

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span className={`badge ${isQuad ? 'badge-quad' : 'badge-triangle'}`}>
          {isQuad ? 'QUAD' : 'TRIANGLE'}
        </span>
        <span className="inspector-title" style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
          {nodes.join(' - ')}
        </span>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Surface Geometry</div>
        <div className="prop-row">
          <span className="prop-label">Part</span>
          <span className="prop-value">{selectedSurfaceInfo.partName || 'Active Part'}</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Vertices ({nodes.length})</span>
          <span
            className="prop-value"
            style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}
          >
            [{nodes.join(', ')}]
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Surface Area</span>
          <span className="prop-value">{area.toFixed(4)} m²</span>
        </div>
        <div className="prop-row">
          <span
            className="prop-label"
            title="Projected area resisting oncoming airflow (BeamNG -Y longitudinal axis)"
          >
            Frontal Proj. (Drag)
          </span>
          <span className="prop-value" style={{ fontFamily: 'var(--font-mono)', color: '#f59e0b' }}>
            {(area * Math.abs(normal[1] || 0)).toFixed(4)} m²
          </span>
        </div>
        <div className="prop-row">
          <span
            className="prop-label"
            title="Projected horizontal area contributing to downforce or lift (BeamNG +Z vertical axis)"
          >
            Planform Proj. (Lift)
          </span>
          <span className="prop-value" style={{ fontFamily: 'var(--font-mono)', color: '#00e5ff' }}>
            {(area * Math.abs(normal[2] || 0)).toFixed(4)} m²
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Normal Vector</span>
          <span className="prop-value" style={{ fontFamily: 'var(--font-mono)', fontSize: 10 }}>
            [{normal.map((n) => Number(n).toFixed(3)).join(', ')}]
          </span>
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Physics & Aerodynamics Classification</div>
        <div className="prop-row">
          <span className="prop-label">Surface Type</span>
          <span className="prop-value" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {surfaceType === 'NONCOLLIDABLE' && (
              <span
                className="type-badge aero"
                style={{
                  background: 'rgba(16, 185, 129, 0.2)',
                  color: '#34d399',
                  padding: '2px 6px',
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 600
                }}
              >
                NONCOLLIDABLE (Aero Only)
              </span>
            )}
            {surfaceType === 'PRESSURE' && (
              <span
                className="type-badge pressure"
                style={{
                  background: 'rgba(245, 158, 11, 0.2)',
                  color: '#fbbf24',
                  padding: '2px 6px',
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 600
                }}
              >
                PRESSURE (Pneumatic)
              </span>
            )}
            {surfaceType !== 'NONCOLLIDABLE' && surfaceType !== 'PRESSURE' && (
              <span
                className="type-badge normal"
                style={{
                  background: 'rgba(37, 99, 235, 0.2)',
                  color: '#60a5fa',
                  padding: '2px 6px',
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 600
                }}
              >
                NORMALTYPE (Collidable Hull)
              </span>
            )}
          </span>
        </div>

        {dragCoef !== null && dragCoef !== undefined && (
          <div className="prop-row">
            <span className="prop-label" title="Aerodynamic Drag Coefficient">
              dragCoef
            </span>
            <span
              className="prop-value"
              style={{ fontFamily: 'var(--font-mono)', color: '#f59e0b', fontWeight: 600 }}
            >
              {dragCoef}
            </span>
          </div>
        )}

        {liftCoef !== null && liftCoef !== undefined && (
          <div className="prop-row">
            <span className="prop-label" title="Aerodynamic Lift Coefficient">
              liftCoef
            </span>
            <span
              className="prop-value"
              style={{ fontFamily: 'var(--font-mono)', color: '#00e5ff', fontWeight: 600 }}
            >
              {liftCoef}
            </span>
          </div>
        )}

        {groundModel && (
          <div className="prop-row">
            <span className="prop-label" title="Ground Contact Material Override">
              groundModel
            </span>
            <span
              className="prop-value"
              style={{ fontFamily: 'var(--font-mono)', color: '#e2e8f0' }}
            >
              {groundModel}
            </span>
          </div>
        )}

        {pressureGroup && (
          <div className="prop-row">
            <span className="prop-label" title="Pressurized Chamber Group">
              pressureGroup
            </span>
            <span
              className="prop-value"
              style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}
            >
              {pressureGroup}
            </span>
          </div>
        )}
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Face Orientation & Winding Order</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, lineHeight: 1.4 }}>
          Winding order controls aerodynamic lift/drag and physical collision normals in BeamNG.
        </div>

        <Button
          variant="primary"
          size="md"
          icon={<SubdivideIcon size={13} />}
          className="inspector-full-btn"
          disabled={readOnly}
          onClick={() =>
            !readOnly && onFlipSurfaceNormal && onFlipSurfaceNormal(selectedSurfaceInfo)
          }
          title="Flip surface normal (reverses vertex winding order)"
        >
          Flip Normal ({isQuad ? '[1,2,3,4] ↔ [4,3,2,1]' : '[1,2,3] ↔ [3,2,1]'})
        </Button>
      </div>

      {selectedSurfaceInfo.range && (
        <Button
          variant="secondary"
          size="md"
          className="inspector-full-btn"
          onClick={() =>
            onJumpToCode &&
            onJumpToCode(selectedSurfaceInfo.range[0] + 1, {
              partName: selectedSurfaceInfo.partName,
              filePath:
                selectedSurfaceInfo.filePath ||
                jbeamParts?.[selectedSurfaceInfo.partName]?.__filePath,
              type: 'surface'
            })
          }
        >
          Jump to Surface in Source (Ln {selectedSurfaceInfo.range[0] + 1})
        </Button>
      )}

      {!readOnly && onDeleteSelected && selectedSurfaceInfo && nodes.length > 0 && (
        <Button
          variant="danger"
          size="md"
          className="inspector-full-btn"
          aria-label={`Delete ${isQuad ? 'quad' : 'triangle'}`}
          onClick={() => onDeleteSelected()}
        >
          <CloseIcon size={12} />
          <span>Delete {isQuad ? 'Quad' : 'Triangle'}</span>
        </Button>
      )}
    </div>
  );
}

export function SubmeshOrEmptyInspector({
  highlightedSubmesh,
  onHighlightSubmesh,
  visualMeshName,
  visualMeshSubnames,
  visualMeshSubmeshDetails,
  flexbodyAssociations,
  isolateMatchingMesh,
  onToggleIsolateMesh,
  jbeamParts,
  onSelectNode,
  onJumpToCode,
  discoveredDaeFiles,
  onSelectProjectDae,
  onOpenDaeDialog,
  onUnloadVisualMesh,
  batchRenameActive,
  batchRenamePattern,
  batchRenameIndex,
  onUpdateBatchRenamePattern,
  onUpdateBatchRenameIndex,
  onResetBatchRenameIndex,
  onToggleBatchRename,
  readOnly = false
}) {
  const flexbodyList = flexbodyAssociations?.flexbodies || [];

  let totalNodes = 0;
  let totalBeams = 0;
  let totalTriangles = 0;
  const partList = [];

  if (jbeamParts) {
    for (const pKey of Object.keys(jbeamParts).filter((k) => k !== '__meta')) {
      const p = jbeamParts[pKey];
      if (!p || typeof p !== 'object') continue;
      partList.push(pKey);
      if (p.nodes) totalNodes += Object.keys(p.nodes).filter((k) => k !== '__meta').length;
      if (p.beams) totalBeams += Object.keys(p.beams).filter((k) => k !== '__meta').length;
      if (p.triangles)
        totalTriangles += Object.keys(p.triangles).filter((k) => k !== '__meta').length;
    }
  }

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span className="inspector-title">Structure Summary</span>
      </div>

      <div className="inspector-section">
        <div className="prop-row">
          <span className="prop-label">Active Parts</span>
          <span className="prop-value">{partList.length}</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Total Nodes</span>
          <span className="prop-value">{totalNodes}</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Total Beams</span>
          <span className="prop-value">{totalBeams}</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Total Triangles</span>
          <span className="prop-value">{totalTriangles}</span>
        </div>
      </div>

      {/* Option 3: Visual Mesh Overlay Controls */}
      <div className="inspector-section">
        <div className="inspector-section-title">
          <span>Visual Mesh Overlay (.dae)</span>
          {visualMeshName ? (
            <span className="mesh-active-badge">{visualMeshName}</span>
          ) : (
            <span className="fb-status-pill status-unmatched">None</span>
          )}
        </div>

        {discoveredDaeFiles && discoveredDaeFiles.length > 0 && (
          <div className="mesh-select-row">
            <CustomSelect
              value={
                visualMeshName &&
                (visualMeshName === '__all__' || visualMeshName.startsWith('All Project Models'))
                  ? '__all__'
                  : visualMeshName
                    ? discoveredDaeFiles.find((d) => d.name === visualMeshName)?.path || ''
                    : ''
              }
              options={[
                { value: '', label: '-- No Overlay --' },
                ...(discoveredDaeFiles.length > 1
                  ? [
                      {
                        value: '__all__',
                        label: `All Project Models (${discoveredDaeFiles.length} files)`
                      }
                    ]
                  : []),
                ...discoveredDaeFiles.map((f) => ({
                  value: f.path,
                  label: f.name,
                  sublabel: f.path
                })),
                { value: '__browse__', label: '+ Browse other .dae...' }
              ]}
              onChange={(val) => {
                if (val === '__browse__') {
                  onOpenDaeDialog && onOpenDaeDialog();
                } else {
                  onSelectProjectDae && onSelectProjectDae(val);
                }
              }}
              className="inspector-custom-select"
              placeholder="-- No Overlay --"
              title="Select 3D Visual Mesh from project folder"
            />
          </div>
        )}

        <div className="mesh-actions-row">
          <Button
            variant="secondary"
            size="sm"
            icon={<MeshIcon size={12} />}
            onClick={() => onOpenDaeDialog && onOpenDaeDialog()}
            style={{ flex: 1 }}
          >
            Load .dae Model
          </Button>
          {visualMeshName && onUnloadVisualMesh && (
            <Button
              variant="destructive"
              size="sm"
              onClick={onUnloadVisualMesh}
              title="Unload active visual mesh"
            >
              Unload
            </Button>
          )}
        </div>

        {visualMeshName && (
          <div style={{ marginTop: 8 }}>
            <Button
              variant="secondary"
              size="sm"
              active={isolateMatchingMesh}
              aria-pressed={isolateMatchingMesh}
              icon={<FocusIcon size={12} />}
              onClick={onToggleIsolateMesh}
              style={{ width: '100%' }}
              title="Filter .dae 3D overlay to show only submeshes matching the active .jbeam file"
            >
              {isolateMatchingMesh ? 'Matching Part Meshes (Active)' : 'Show All .dae Meshes'}
            </Button>
          </div>
        )}
      </div>

      {/* Flexbody Visual Bindings Table */}
      {flexbodyList.length > 0 && (
        <div className="inspector-section">
          <div className="inspector-section-title">
            <span>Flexbody Bindings ({flexbodyList.length})</span>
          </div>
          <div className="flexbody-list">
            {flexbodyList.map((fb, idx) => {
              const isHighlighted = highlightedSubmesh === fb.meshName;
              const isMatched = fb.isMatchedInDae;
              return (
                <div
                  key={`${fb.meshName}_${idx}`}
                  className={`flexbody-item ${isHighlighted ? 'active' : ''}`}
                  onClick={() => onHighlightSubmesh && onHighlightSubmesh(fb.meshName)}
                  title={`Submesh: "${fb.meshName}" deformed by node groups: [${fb.groups.join(', ') || 'default'}] (${fb.nodeCount} nodes). Click to highlight in 3D.`}
                >
                  <div className="fb-item-header">
                    <span className="fb-mesh-name" title={fb.meshName}>
                      <MeshIcon
                        size={12}
                        style={{ marginRight: 4, verticalAlign: -1, flexShrink: 0 }}
                      />
                      <span className="fb-mesh-name-text">{fb.meshName}</span>
                    </span>
                    <div className="fb-badges-group">
                      {fb.daeStats && (
                        <span
                          className="fb-stat-pill"
                          title={`${fb.daeStats.vertices.toLocaleString()} vertices, ${fb.daeStats.triangles.toLocaleString()} triangles${fb.daeStats.daeFile ? ` (${fb.daeStats.daeFile})` : ''}`}
                        >
                          {fb.daeStats.vertices.toLocaleString()}v /{' '}
                          {fb.daeStats.triangles.toLocaleString()}t
                        </span>
                      )}
                      <span
                        className={`fb-status-pill ${isMatched ? 'status-matched' : 'status-unmatched'}`}
                        title={
                          isMatched
                            ? fb.daeStats?.daeFile
                              ? `Submesh found in ${fb.daeStats.daeFile}`
                              : 'Submesh found in loaded 3D visual mesh'
                            : visualMeshName
                              ? 'Submesh missing from active .dae'
                              : 'JBeam'
                        }
                      >
                        {isMatched ? 'Bound in 3D' : visualMeshName ? 'Not in .dae' : 'JBeam'}
                      </span>
                    </div>
                  </div>
                  <div className="fb-item-details">
                    <span
                      className="fb-groups-text"
                      title={`Groups: [${fb.groups.join(', ') || 'all'}]`}
                    >
                      Groups: [{fb.groups.join(', ') || 'all'}]
                    </span>
                    <div className="fb-actions-group">
                      {fb.nodeCount > 0 ? (
                        <span className="fb-node-count-badge">
                          {fb.nodeCount} node{fb.nodeCount === 1 ? '' : 's'}
                        </span>
                      ) : (
                        <span
                          className="fb-node-count-badge badge-warning"
                          title="No nodes have this group in this vehicle. The mesh will not deform."
                        >
                          0 nodes (unbound)
                        </span>
                      )}
                      {fb.range && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToCode &&
                              onJumpToCode(fb.range[0] + 1, {
                                partName: fb.partName,
                                filePath: jbeamParts?.[fb.partName]?.__filePath,
                                type: 'flexbody'
                              });
                          }}
                          className="jump-link"
                          title="Jump to flexbody row in source code"
                        >
                          Ln {fb.range[0] + 1}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Bound Nodes Interactive Chip List when highlighted */}
                  {isHighlighted && fb.boundNodeIds.length > 0 && (
                    <div className="fb-bound-nodes-container" onClick={(e) => e.stopPropagation()}>
                      <div className="fb-bound-nodes-label">
                        <span>Driver Nodes ({fb.boundNodeIds.length}):</span>
                      </div>
                      <div className="fb-bound-nodes-chips">
                        {fb.boundNodeIds.slice(0, 36).map((nid) => (
                          <button
                            key={nid}
                            onClick={() => onSelectNode && onSelectNode(nid)}
                            className="fb-node-chip"
                            title={`Select node "${nid}"`}
                          >
                            {nid}
                          </button>
                        ))}
                        {fb.boundNodeIds.length > 36 && (
                          <span className="fb-node-chip-more">
                            +{fb.boundNodeIds.length - 36} more
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!readOnly && batchRenameActive && (
        <BatchRenamerSection
          batchRenamePattern={batchRenamePattern}
          batchRenameIndex={batchRenameIndex}
          onUpdateBatchRenamePattern={onUpdateBatchRenamePattern}
          onUpdateBatchRenameIndex={onUpdateBatchRenameIndex}
          onResetBatchRenameIndex={onResetBatchRenameIndex}
          onToggleBatchRename={onToggleBatchRename}
          readOnly={readOnly}
        />
      )}

      <div className="inspector-hint">
        Click any node or beam in the 3D Viewport or Structure Explorer to inspect properties,
        calculate physical lengths, and manipulate coordinates.
      </div>
    </div>
  );
}
