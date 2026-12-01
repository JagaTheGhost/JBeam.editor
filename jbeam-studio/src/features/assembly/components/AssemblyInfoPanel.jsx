import React, { useMemo } from 'react';
import { calculateMassProperties } from '../../viewport/cogCalculator.js';
import { InfoIcon, EditIcon, CheckIcon, WarningIcon } from '../../../components/Icons.jsx';
import {
  safeFormatStr,
  cleanLocalizationString,
  rgbaArrayToHex,
  hexToRgbaArray
} from '../assemblyTreeUtils.js';

export function AssemblyInfoPanel({
  activeAssemblyTab,
  assemblyTree,
  compositeVehicleParts,
  partsMap = {},
  usedCommonParts = [],
  onUpdateMeta
}) {
  // Aggregate all active nodes for mass & CoG calculation + duplicate node ID detection
  const { massProps, duplicateNodes, missingParts } = useMemo(() => {
    const mergedNodes = {};
    const nodeOwners = {};
    const dupes = [];

    if (compositeVehicleParts) {
      for (const [partName, partData] of Object.entries(compositeVehicleParts)) {
        if (!partData?.nodes) continue;
        for (const [nid, nodeObj] of Object.entries(partData.nodes)) {
          if (nid === '__meta') continue;
          if (nodeOwners[nid]) {
            dupes.push({ nodeId: nid, parts: [nodeOwners[nid], partName] });
          } else {
            nodeOwners[nid] = partName;
          }
          mergedNodes[`${partName}::${nid}`] = nodeObj;
        }
      }
    }

    // Walk assemblyTree to find referenced parts missing from workspace partsMap
    const missing = [];
    function scanMissing(node) {
      if (!node) return;
      for (const s of node.slots || []) {
        if (!s.isNone && s.chosenPart && !partsMap[s.chosenPart]) {
          missing.push({ slotName: s.slotName, partName: s.chosenPart });
        }
        if (s.child) scanMissing(s.child);
      }
    }
    scanMissing(assemblyTree);

    return {
      massProps: calculateMassProperties(mergedNodes),
      duplicateNodes: dupes,
      missingParts: missing
    };
  }, [compositeVehicleParts, assemblyTree, partsMap]);

  const paints = activeAssemblyTab?.paints || [];

  const handleUpdatePaintColor = (idx, hex) => {
    const next = [...paints];
    while (next.length <= idx) {
      next.push({ baseColor: [1, 1, 1, 1], metallic: 0.2, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 });
    }
    const alpha = Array.isArray(next[idx]?.baseColor) && next[idx].baseColor[3] !== undefined ? next[idx].baseColor[3] : 1;
    next[idx] = { ...next[idx], baseColor: hexToRgbaArray(hex, alpha) };
    onUpdateMeta?.({ paints: next });
  };

  return (
    <div className="assembly-info-panel">
      {/* Mass & CoG Summary */}
      <div className="assembly-info-card">
        <div className="assembly-tuning-group-title">MASS & CENTER OF GRAVITY</div>
        <div className="assembly-info-grid">
          <div className="info-metric">
            <span className="info-metric-label">Curb Weight</span>
            <span className="info-metric-val">
              {massProps.totalMassKg.toFixed(1)} kg <span className="info-metric-sub">({massProps.totalMassLbs.toFixed(0)} lbs)</span>
            </span>
          </div>
          <div className="info-metric">
            <span className="info-metric-label">CoG (X, Y, Z)</span>
            <span className="info-metric-val">
              [{massProps.cogBeamng.map(v => v.toFixed(3)).join(', ')}]
            </span>
          </div>
          <div className="info-metric">
            <span className="info-metric-label">Front / Rear</span>
            <span className="info-metric-val">
              {massProps.frontWeightPercent.toFixed(1)}% / {massProps.rearWeightPercent.toFixed(1)}%
            </span>
          </div>
          <div className="info-metric">
            <span className="info-metric-label">Left / Right</span>
            <span className="info-metric-val">
              {massProps.leftWeightPercent.toFixed(1)}% / {massProps.rightWeightPercent.toFixed(1)}%
            </span>
          </div>
        </div>
      </div>

      {/* Paints & License Plate */}
      <div className="assembly-info-card">
        <div className="assembly-tuning-group-title">PAINTS & METADATA</div>
        <div className="assembly-paints-row">
          {[0, 1, 2].map(idx => {
            const p = paints[idx];
            const hex = rgbaArrayToHex(p?.baseColor);
            return (
              <label key={idx} className="assembly-paint-slot" title={`Paint Slot ${idx + 1}: ${hex.toUpperCase()} (Click to pick color)`}>
                <div className="assembly-paint-head">
                  <span>Paint {idx + 1}</span>
                  <span className="assembly-paint-hex">{hex.toUpperCase()}</span>
                </div>
                <div className="assembly-paint-swatch" style={{ backgroundColor: hex }} />
                <input
                  type="color"
                  className="assembly-paint-native-input"
                  value={hex}
                  onChange={(e) => handleUpdatePaintColor(idx, e.target.value)}
                />
              </label>
            );
          })}
        </div>
        <div className="assembly-field" style={{ marginTop: 6 }}>
          <label>License Plate Text:</label>
          <input
            type="text"
            className="assembly-tab-name-input"
            value={activeAssemblyTab?.licenseName || ''}
            onChange={(e) => onUpdateMeta?.({ licenseName: e.target.value })}
            placeholder="Optional licenseName..."
          />
        </div>
      </div>

      {/* Common Parts Used in Config */}
      {usedCommonParts.length > 0 && (
        <div className="assembly-info-card">
          <div className="assembly-tuning-group-title">COMMON PARTS USED IN CONFIG ({usedCommonParts.length})</div>
          <div className="assembly-common-list">
            {usedCommonParts.map((cp, i) => (
              <div key={`cp-${i}`} className="assembly-common-row">
                <span className="common-row-part" title={cp.partName}>{cp.partName}</span>
                <span className="common-row-slot" title={cp.slotName}>{cp.slotName}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cross-Part Diagnostics */}
      <div className="assembly-info-card">
        <div className="assembly-tuning-group-title">ASSEMBLY DIAGNOSTICS</div>
        {missingParts.length === 0 && duplicateNodes.length === 0 ? (
          <div className="assembly-diag-ok">
            <CheckIcon size={12} /> All active slots resolved cleanly with no duplicate node IDs.
          </div>
        ) : (
          <div className="assembly-diag-list">
            {missingParts.map((m, i) => (
              <div key={`m-${i}`} className="assembly-diag-item warn">
                <WarningIcon size={11} />
                <span>External/Missing part <strong>{m.partName}</strong> in [{m.slotName}]</span>
              </div>
            ))}
            {duplicateNodes.slice(0, 15).map((d, i) => (
              <div key={`d-${i}`} className="assembly-diag-item err">
                <WarningIcon size={11} />
                <span>Duplicate node <strong>{d.nodeId}</strong> in {d.parts.join(' & ')}</span>
              </div>
            ))}
            {duplicateNodes.length > 15 && (
              <div className="assembly-diag-item err">
                <span>...and {duplicateNodes.length - 15} more duplicate nodes</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
