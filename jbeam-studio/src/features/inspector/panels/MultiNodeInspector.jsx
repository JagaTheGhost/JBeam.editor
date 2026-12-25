import React from 'react';
import CustomSelect from '../../../components/CustomSelect.jsx';
import { Button } from '../../../components/ui/index.js';
import { CloseIcon } from '../../../components/Icons.jsx';

export function MultiNodeInspector({
  multiSelectedNodes,
  jbeamParts,
  onBatchUpdateNodes,
  onSelectNode,
  onMultiSelectChange,
  onDeleteSelected = null,
  readOnly = false
}) {
  const selectedNodesList = [];
  let sumMass = 0;
  let avgX = 0,
    avgY = 0,
    avgZ = 0;

  for (const nid of multiSelectedNodes) {
    let nObj = null;
    let pName = null;
    if (jbeamParts) {
      for (const pKey of Object.keys(jbeamParts).filter((k) => k !== '__meta')) {
        const p = jbeamParts[pKey];
        if (p?.nodes) {
          if (p.nodes[nid]) {
            nObj = p.nodes[nid];
            pName = pKey;
            break;
          }
          if (p.nodes[`${pKey}_${nid}`]) {
            nObj = p.nodes[`${pKey}_${nid}`];
            pName = pKey;
            break;
          }
          for (const [nk, nd] of Object.entries(p.nodes)) {
            if (nk === nid || nk === nid.replace(`${pKey}_`, '')) {
              nObj = nd;
              pName = pKey;
              break;
            }
          }
          if (nObj) break;
        }
      }
    }
    const [nx, ny, nz] = nObj
      ? [
          nObj.posX ?? nObj.pos?.[0] ?? nObj.rx ?? 0,
          nObj.posY ?? nObj.pos?.[1] ?? nObj.ry ?? 0,
          nObj.posZ ?? nObj.pos?.[2] ?? nObj.rz ?? 0
        ]
      : [0, 0, 0];
    const mass = Number(nObj?.nodeWeight) || 5.0;
    sumMass += mass;
    avgX += nx;
    avgY += ny;
    avgZ += nz;
    selectedNodesList.push({ id: nid, partName: pName, node: nObj, coords: [nx, ny, nz] });
  }
  const count = multiSelectedNodes.length;
  avgX = (avgX / count).toFixed(4);
  avgY = (avgY / count).toFixed(4);
  avgZ = (avgZ / count).toFixed(4);

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span className="badge badge-node">MULTI-NODES</span>
        <span className="inspector-title">{count} Nodes Selected</span>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Selected Nodes ({count})</div>
        <div className="multi-node-chips-grid">
          {selectedNodesList.map((item) => (
            <div
              key={item.id}
              className="multi-node-chip"
              onClick={() => onSelectNode && onSelectNode(item.id)}
              title={`Click to inspect node "${item.id}" alone`}
            >
              <span className="chip-name">{item.id}</span>
              {onMultiSelectChange && (
                <button
                  className="chip-remove-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMultiSelectChange(multiSelectedNodes.filter((x) => x !== item.id));
                  }}
                  title="Remove from selection"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Selection Center & Mass</div>
        <div className="prop-row">
          <span className="prop-label">Average Center</span>
          <span className="prop-value inspector-val-mono">
            [{avgX}, {avgY}, {avgZ}]
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Total Mass</span>
          <span className="prop-value inspector-val-success">{sumMass.toFixed(2)} kg</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Node Count</span>
          <span className="prop-value">{count}</span>
        </div>
      </div>

      {!readOnly && onBatchUpdateNodes && (
        <div className="inspector-section">
          <div className="inspector-section-title">Batch Edit Selected Nodes</div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const updates = {};
              const w = fd.get('batchWeight')?.toString().trim();
              const g = fd.get('batchGroup')?.toString().trim();
              const c = fd.get('batchCollision')?.toString();
              const sc = fd.get('batchSelfCollision')?.toString();
              if (w !== '' && !Number.isNaN(Number(w))) updates.nodeWeight = Number(w);
              if (g !== '') updates.group = g;
              if (c === 'true') updates.collision = true;
              else if (c === 'false') updates.collision = false;
              if (sc === 'true') updates.selfCollision = true;
              else if (sc === 'false') updates.selfCollision = false;
              if (Object.keys(updates).length > 0) {
                onBatchUpdateNodes(multiSelectedNodes, updates);
              }
            }}
            className="inspector-batch-form"
          >
            <div className="prop-row">
              <label className="prop-label" htmlFor="batchWeight">
                Node Weight (kg)
              </label>
              <input
                id="batchWeight"
                name="batchWeight"
                type="number"
                step="0.1"
                placeholder="Unchanged"
                className="inspector-input inspector-batch-control"
              />
            </div>
            <div className="prop-row">
              <label className="prop-label" htmlFor="batchGroup">
                Group
              </label>
              <input
                id="batchGroup"
                name="batchGroup"
                type="text"
                placeholder="Unchanged"
                className="inspector-input inspector-batch-control"
              />
            </div>
            <div className="prop-row">
              <label className="prop-label" htmlFor="batchCollision">
                Collision
              </label>
              <CustomSelect
                id="batchCollision"
                name="batchCollision"
                className="inspector-batch-control"
                defaultValue=""
              >
                <option value="">Unchanged</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </CustomSelect>
            </div>
            <div className="prop-row">
              <label className="prop-label" htmlFor="batchSelfCollision">
                Self-Collision
              </label>
              <CustomSelect
                id="batchSelfCollision"
                name="batchSelfCollision"
                className="inspector-batch-control"
                defaultValue=""
              >
                <option value="">Unchanged</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </CustomSelect>
            </div>
            <Button type="submit" variant="primary" size="lg" className="inspector-full-btn">
              Apply to {count} Nodes
            </Button>
          </form>
        </div>
      )}

      <div className="inspector-hint">
        Hold Shift and click in 3D to add/remove nodes, or drag a selection box (Shift+Drag).
      </div>

      {!readOnly && onDeleteSelected && count > 1 && (
        <Button
          variant="danger"
          size="md"
          className="inspector-full-btn"
          aria-label={`Delete ${count} selected nodes`}
          onClick={() => onDeleteSelected()}
        >
          <CloseIcon size={12} />
          <span>Delete Selected Nodes ({count})</span>
        </Button>
      )}
    </div>
  );
}
