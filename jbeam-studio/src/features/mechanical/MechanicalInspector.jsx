/**
 * JBeam Studio - Mechanical Component Inspector
 * Displays parameter specifications, bound 3D nodes, matching DAE submeshes,
 * quick-navigation actions, and two-way property editing for selected mechanical components.
 */

import React, { useState, useEffect } from 'react';
import { FocusIcon, CodeIcon, CubeIcon, EngineIcon, CloseIcon } from '../../components/Icons.jsx';
import { CustomSelect } from '../../components/CustomSelect.jsx';

const DEVICE_PRIORITY_KEYS = [
  { key: 'idleRPM', label: 'Idle RPM', step: 50 },
  { key: 'maxRPM', label: 'Max RPM', step: 100 },
  { key: 'maxAvailableRPM', label: 'Available RPM', step: 100 },
  { key: 'revLimiterType', label: 'Rev Limiter', type: 'text' },
  { key: 'inertia', label: 'Inertia', step: 0.01 },
  { key: 'friction', label: 'Friction', step: 0.5 },
  { key: 'dynamicFriction', label: 'Dynamic Friction', step: 0.005 },
  { key: 'maxTorque', label: 'Max Torque (Nm)', step: 5 },
  { key: 'clutchTorque', label: 'Clutch Torque (Nm)', step: 10 },
  { key: 'gearboxType', label: 'Gearbox Type', type: 'text' },
  { key: 'gearRatio', label: 'Final Drive Ratio', step: 0.05 },
  { key: 'diffType', label: 'Diff Type', type: 'diffType' },
  { key: 'lsdPreload', label: 'LSD Preload (Nm)', step: 10 },
  { key: 'lsdLockCoef', label: 'LSD Lock Coef', step: 0.02 },
  { key: 'viscousCoef', label: 'Viscous Coef', step: 1 },
  { key: 'wastegateStart', label: 'Wastegate Start (PSI)', step: 0.5 },
  { key: 'wastegateLimit', label: 'Wastegate Limit (PSI)', step: 0.5 },
  { key: 'starterTorque', label: 'Starter Torque', step: 5 },
  { key: 'starterMaxRPM', label: 'Starter Max RPM', step: 50 },
  { key: 'burnEfficiency', label: 'Burn Efficiency', step: 0.02 }
];

const BRAKE_FIELDS = [
  { key: 'brakeTorque', label: 'Brake Torque (Nm)', step: 50 },
  { key: 'parkingTorque', label: 'Parking Torque (Nm)', step: 50 },
  { key: 'brakeDiameter', label: 'Rotor Diameter (m)', step: 0.01 },
  { key: 'radius', label: 'Tire Radius (m)', step: 0.005 },
  { key: 'tireWidth', label: 'Tire Width (m)', step: 0.01 },
  { key: 'pressurePSI', label: 'Tire Pressure (PSI)', step: 1 }
];

const ENERGY_FIELDS = [
  { key: 'energyType', label: 'Fuel / Energy Type', type: 'text' },
  { key: 'fuelCapacity', label: 'Fuel Capacity (L)', step: 1 },
  { key: 'startingCapacity', label: 'Starting Fuel (L)', step: 1 },
  { key: 'energyCapacity', label: 'Battery Capacity (kWh)', step: 1 },
  { key: 'startingCharge', label: 'Starting Charge', step: 0.05 },
  { key: 'fuelLiquidDensity', label: 'Fuel Density (kg/L)', step: 0.01 }
];

export function MechanicalInspector({
  selectedCategory, // 'device' | 'hydro' | 'suspension' | 'brakes' | 'mount' | 'energy' | 'variable'
  selectedItem,
  allDevices = [],
  panelHeight = 260,
  onFocus3D,
  onJumpToCode,
  onIsolateMesh,
  onUpdateBeamProperties = null,
  onCommitSectionProperty = null,
  onConnectDevice = null,
  onRemoveDevice = null,
  onDeselect
}) {
  const [editSpring, setEditSpring] = useState('');
  const [editDamp, setEditDamp] = useState('');
  const [editStrength, setEditStrength] = useState('');
  const [editPrecomp, setEditPrecomp] = useState('');
  const [editLimitSpring, setEditLimitSpring] = useState('');
  const [editLimitDamp, setEditLimitDamp] = useState('');
  const [editLongBound, setEditLongBound] = useState('');
  const [editShortBound, setEditShortBound] = useState('');
  const [editFactor, setEditFactor] = useState('');
  const [editInRate, setEditInRate] = useState('');
  const [editOutRate, setEditOutRate] = useState('');
  const [editInputName, setEditInputName] = useState('dummy');
  const [editInputIndex, setEditInputIndex] = useState('1');
  const [sectionDraft, setSectionDraft] = useState({});
  const [saveFeedback, setSaveFeedback] = useState('');

  useEffect(() => {
    setSaveFeedback('');
    if (!selectedItem) {
      setSectionDraft({});
      return;
    }
    setEditSpring(
      selectedItem.beamSpring !== undefined && selectedItem.beamSpring !== null
        ? String(selectedItem.beamSpring)
        : ''
    );
    setEditDamp(
      selectedItem.beamDamp !== undefined && selectedItem.beamDamp !== null
        ? String(selectedItem.beamDamp)
        : ''
    );
    setEditStrength(
      selectedItem.beamStrength !== undefined && selectedItem.beamStrength !== null
        ? String(selectedItem.beamStrength)
        : ''
    );
    setEditPrecomp(
      selectedItem.beamPrecompression !== undefined && selectedItem.beamPrecompression !== null
        ? String(selectedItem.beamPrecompression)
        : ''
    );
    setEditLimitSpring(
      selectedItem.beamLimitSpring !== undefined && selectedItem.beamLimitSpring !== null
        ? String(selectedItem.beamLimitSpring)
        : ''
    );
    setEditLimitDamp(
      selectedItem.beamLimitDamp !== undefined && selectedItem.beamLimitDamp !== null
        ? String(selectedItem.beamLimitDamp)
        : ''
    );
    setEditLongBound(
      selectedItem.longBoundRange !== undefined && selectedItem.longBoundRange !== null
        ? String(selectedItem.longBoundRange)
        : ''
    );
    setEditShortBound(
      selectedItem.shortBoundRange !== undefined && selectedItem.shortBoundRange !== null
        ? String(selectedItem.shortBoundRange)
        : ''
    );
    setEditFactor(
      selectedItem.factor !== undefined && selectedItem.factor !== null
        ? String(selectedItem.factor)
        : ''
    );
    setEditInRate(
      selectedItem.inRate !== undefined && selectedItem.inRate !== null
        ? String(selectedItem.inRate)
        : ''
    );
    setEditOutRate(
      selectedItem.outRate !== undefined && selectedItem.outRate !== null
        ? String(selectedItem.outRate)
        : ''
    );
    setEditInputName(selectedItem.inputName || 'dummy');
    setEditInputIndex(
      selectedItem.inputIndex !== undefined ? String(selectedItem.inputIndex) : '1'
    );

    const draft = {};
    if (selectedCategory === 'device' && selectedItem.deviceProps) {
      for (const [k, v] of Object.entries(selectedItem.deviceProps)) {
        if (
          k !== '__meta' &&
          (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean')
        ) {
          draft[k] = String(v);
        }
      }
    } else if (selectedCategory === 'energy' && selectedItem.properties) {
      for (const [k, v] of Object.entries(selectedItem.properties)) {
        if (
          k !== '__meta' &&
          (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean')
        ) {
          draft[k] = String(v);
        }
      }
    } else if (selectedCategory === 'brakes') {
      for (const f of BRAKE_FIELDS) {
        if (selectedItem[f.key] !== undefined && selectedItem[f.key] !== null) {
          draft[f.key] = String(selectedItem[f.key]);
        }
      }
    }
    setSectionDraft(draft);
  }, [selectedItem, selectedCategory]);

  if (!selectedItem) {
    return (
      <div className="mechanical-inspector-empty">
        <div className="inspector-empty-icon">
          <EngineIcon size={24} />
        </div>
        <div className="inspector-empty-title">No Mechanical Part Selected</div>
        <div className="inspector-empty-desc">
          Hover any component in the tree to preview it in 3D, or click to inspect and edit its
          parameters.
        </div>
      </div>
    );
  }

  const isDevice = selectedCategory === 'device';
  const isHydro = selectedCategory === 'hydro';
  const isSuspension = selectedCategory === 'suspension';
  const isBrakes = selectedCategory === 'brakes';
  const isMount = selectedCategory === 'mount';
  const isEnergy = selectedCategory === 'energy';
  const isVariable = selectedCategory === 'variable';
  const isPart = selectedCategory === 'part';

  const title = isDevice
    ? selectedItem.name
    : isHydro
      ? selectedItem.beamName || `Hydro ${selectedItem.id1} ↔ ${selectedItem.id2}`
      : isMount
        ? selectedItem.breakGroup ||
          selectedItem.engineGroup ||
          `Mount ${selectedItem.id1} ↔ ${selectedItem.id2}`
        : isBrakes
          ? `Wheel ${selectedItem.name} (${selectedItem.side})`
          : isPart
            ? selectedItem.partName || selectedItem.name
            : selectedItem.name;

  const subtitle = isDevice
    ? `${selectedItem.type} (${selectedItem.category})`
    : isHydro
      ? 'Steering / Hydraulic Actuator'
      : isSuspension
        ? `${selectedItem.subType || 'Suspension Kinematics'}`
        : isBrakes
          ? 'Brake & Wheel Assembly'
          : isMount
            ? 'Engine / Transmission Mount Beam'
            : isVariable
              ? `Tuning Variable (${selectedItem.category})`
              : isPart
                ? 'Vehicle Mechanical Part'
                : selectedItem.type;

  const handleApplyBeamEdits = () => {
    if (!onUpdateBeamProperties || !selectedItem?.id1 || !selectedItem?.id2) return;
    const updates = {};
    if (isHydro) {
      if (editFactor !== '' && !isNaN(Number(editFactor))) updates.factor = Number(editFactor);
      if (editInRate !== '' && !isNaN(Number(editInRate))) updates.inRate = Number(editInRate);
      if (editOutRate !== '' && !isNaN(Number(editOutRate))) updates.outRate = Number(editOutRate);
    } else {
      if (editSpring !== '' && !isNaN(Number(editSpring))) updates.beamSpring = Number(editSpring);
      if (editDamp !== '' && !isNaN(Number(editDamp))) updates.beamDamp = Number(editDamp);
      if (editStrength !== '' && !isNaN(Number(editStrength)))
        updates.beamStrength = Number(editStrength);
      if (editPrecomp !== '' && !isNaN(Number(editPrecomp)))
        updates.beamPrecompression = Number(editPrecomp);
      if (editLimitSpring !== '' && !isNaN(Number(editLimitSpring)))
        updates.beamLimitSpring = Number(editLimitSpring);
      if (editLimitDamp !== '' && !isNaN(Number(editLimitDamp)))
        updates.beamLimitDamp = Number(editLimitDamp);
      if (editLongBound !== '' && !isNaN(Number(editLongBound)))
        updates.longBoundRange = Number(editLongBound);
      if (editShortBound !== '' && !isNaN(Number(editShortBound)))
        updates.shortBoundRange = Number(editShortBound);
    }
    if (Object.keys(updates).length === 0) return;
    const ok = onUpdateBeamProperties(selectedItem, updates);
    setSaveFeedback(ok ? 'Applied to JBeam' : 'Open source file to edit');
    setTimeout(() => setSaveFeedback(''), 2500);
  };

  const handleApplySectionEdits = async (partName, sectionCandidates, baseMap, fieldList) => {
    if (!onCommitSectionProperty || !partName) return;
    const sections = Array.isArray(sectionCandidates) ? sectionCandidates : [sectionCandidates];
    let appliedCount = 0;
    let changedCount = 0;
    for (const field of fieldList) {
      const k = field.key;
      const rawDraft = sectionDraft[k];
      if (rawDraft === undefined) continue;
      const origVal = baseMap?.[k];
      const origStr = origVal !== undefined && origVal !== null ? String(origVal) : '';
      if (String(rawDraft).trim() === String(origStr).trim()) continue;
      changedCount++;
      let parsed = rawDraft;
      if (field.type !== 'text' && field.type !== 'diffType' && field.type !== 'bool') {
        const n = Number(rawDraft);
        if (!Number.isFinite(n)) continue;
        parsed = n;
      } else if (field.type === 'bool') {
        parsed = rawDraft === 'true';
      }
      for (const secName of sections) {
        if (!secName) continue;
        const ok = await onCommitSectionProperty(partName, secName, k, parsed);
        if (ok) {
          appliedCount++;
          break;
        }
      }
    }
    if (changedCount === 0) {
      setSaveFeedback('No changes to apply');
    } else if (appliedCount > 0) {
      setSaveFeedback(`Saved ${appliedCount} property${appliedCount === 1 ? '' : 's'}`);
    } else {
      setSaveFeedback('Property defined in modifier/var');
    }
    setTimeout(() => setSaveFeedback(''), 2800);
  };

  // Build ordered editable device field list from selectedItem.deviceProps
  const deviceEditableFields = (() => {
    if (!isDevice || !selectedItem?.deviceProps) return [];
    const propsObj = selectedItem.deviceProps;
    const picked = new Set();
    const fields = [];
    for (const def of DEVICE_PRIORITY_KEYS) {
      if (
        propsObj[def.key] !== undefined &&
        (typeof propsObj[def.key] === 'number' ||
          typeof propsObj[def.key] === 'string' ||
          typeof propsObj[def.key] === 'boolean')
      ) {
        picked.add(def.key);
        fields.push(def);
      }
    }
    for (const [k, v] of Object.entries(propsObj)) {
      if (fields.length >= 14) break;
      if (k === '__meta' || k.startsWith('$') || picked.has(k)) continue;
      if (typeof v === 'number' || typeof v === 'boolean') {
        picked.add(k);
        fields.push({
          key: k,
          label: k,
          type: typeof v === 'boolean' ? 'bool' : undefined,
          step: typeof v === 'number' && Math.abs(v) < 2 ? 0.01 : 1
        });
      }
    }
    return fields;
  })();

  const targetFileName = selectedItem.filePath
    ? String(selectedItem.filePath).replace(/\\/g, '/').split('/').pop()
    : selectedItem.partName || null;

  return (
    <div
      className="mechanical-inspector-panel"
      style={panelHeight ? { height: panelHeight } : undefined}
    >
      {/* Header */}
      <div className="inspector-header-row">
        <div className="inspector-title-group">
          <span className="inspector-title">{title}</span>
          <span className="inspector-subtitle">
            {subtitle}
            {targetFileName ? ` · ${targetFileName}` : ''}
          </span>
        </div>
        {onDeselect && (
          <button
            type="button"
            className="inspector-close-btn"
            onClick={onDeselect}
            title="Deselect"
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>

      {/* Action Buttons Toolbar */}
      <div className="inspector-actions-bar">
        {onFocus3D && (
          <button
            type="button"
            className="inspector-action-btn primary"
            onClick={() => onFocus3D(selectedCategory, selectedItem)}
            title="Focus camera on this part in 3D"
          >
            <FocusIcon size={13} />
            <span>Focus 3D</span>
          </button>
        )}

        {isDevice &&
          selectedItem.boundMeshes &&
          selectedItem.boundMeshes.length > 0 &&
          onIsolateMesh && (
            <button
              type="button"
              className="inspector-action-btn"
              onClick={() => onIsolateMesh(selectedItem.boundMeshes[0])}
              title={`Isolate 3D DAE submesh: ${selectedItem.boundMeshes[0]}`}
            >
              <CubeIcon size={13} />
              <span>Isolate Mesh</span>
            </button>
          )}

        {onJumpToCode && (
          <button
            type="button"
            className="inspector-action-btn"
            onClick={() => onJumpToCode(selectedCategory, selectedItem)}
            title="Jump to definition in JBeam code editor"
          >
            <CodeIcon size={13} />
            <span>Jump to Code</span>
          </button>
        )}
      </div>

      <div className="inspector-scroll-area">
        {/* Device Properties */}
        {isDevice && (
          <div className="inspector-section">
            <div className="inspector-section-label">Device Architecture</div>
            <div className="inspector-props-table">
              <div className="prop-row">
                <span className="prop-name">Device Name</span>
                <span className="prop-val mono">{selectedItem.name}</span>
              </div>
              <div className="prop-row">
                <span className="prop-name">Device Type</span>
                <span className="prop-val mono">{selectedItem.type}</span>
              </div>
              <div className="prop-row">
                <span className="prop-name">Input Connection</span>
                <span className="prop-val mono">
                  {selectedItem.inputName || 'None (Power Source Root)'}
                </span>
              </div>
              {selectedItem.deviceProps?.idleRPM !== undefined && (
                <div className="prop-row">
                  <span className="prop-name">Idle / Max RPM</span>
                  <span className="prop-val mono">
                    {selectedItem.deviceProps.idleRPM} / {selectedItem.deviceProps.maxRPM || '—'}
                  </span>
                </div>
              )}
              {selectedItem.deviceProps?.gearRatio !== undefined && (
                <div className="prop-row">
                  <span className="prop-name">Final Drive Ratio</span>
                  <span className="prop-val mono bold">{selectedItem.deviceProps.gearRatio}:1</span>
                </div>
              )}
              {selectedItem.partName && (
                <div className="prop-row">
                  <span className="prop-name">Source Part</span>
                  <span className="prop-val mono highlight">{selectedItem.partName}</span>
                </div>
              )}
            </div>

            {/* Editable Powertrain Device Parameters */}
            {deviceEditableFields.length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 8,
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6
                }}
              >
                <div className="inspector-section-label">Device Parameters (Live JBeam)</div>
                <div className="inspector-props-table">
                  {deviceEditableFields.map((field) => {
                    const val = sectionDraft[field.key] ?? '';
                    return (
                      <div key={field.key} className="prop-row">
                        <span className="prop-name" title={field.key}>
                          {field.label}
                        </span>
                        {field.type === 'diffType' ? (
                          <CustomSelect
                            compact
                            style={{ width: 118 }}
                            value={val}
                            onChange={(v) =>
                              setSectionDraft((prev) => ({ ...prev, [field.key]: v }))
                            }
                            options={[
                              ...(['open', 'lsd', 'locked', 'viscous', 'disconnected'].includes(val)
                                ? []
                                : [{ value: val, label: val }]),
                              { value: 'open', label: 'open' },
                              { value: 'lsd', label: 'lsd' },
                              { value: 'locked', label: 'locked' },
                              { value: 'viscous', label: 'viscous' },
                              { value: 'disconnected', label: 'disconnected' }
                            ]}
                          />
                        ) : field.type === 'bool' ? (
                          <CustomSelect
                            compact
                            style={{ width: 92 }}
                            value={val === 'true' ? 'true' : 'false'}
                            onChange={(v) =>
                              setSectionDraft((prev) => ({ ...prev, [field.key]: v }))
                            }
                            options={[
                              { value: 'true', label: 'true' },
                              { value: 'false', label: 'false' }
                            ]}
                          />
                        ) : (
                          <input
                            type={field.type === 'text' ? 'text' : 'number'}
                            step={field.step || 'any'}
                            value={val}
                            onChange={(e) =>
                              setSectionDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                            }
                            className="mech-inline-input"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                {onCommitSectionProperty && selectedItem.partName && (
                  <div className="prop-row" style={{ marginTop: 4 }}>
                    <button
                      type="button"
                      className="inspector-action-btn primary"
                      onClick={() =>
                        handleApplySectionEdits(
                          selectedItem.partName,
                          selectedItem.name,
                          selectedItem.deviceProps,
                          deviceEditableFields
                        )
                      }
                    >
                      Apply Parameters
                    </button>
                    {saveFeedback && <span className="prop-val highlight">{saveFeedback}</span>}
                  </div>
                )}
              </div>
            )}

            {/* Rewire / Remove Powertrain Device */}
            {(onConnectDevice || onRemoveDevice) && (
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 8,
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6
                }}
              >
                <div className="inspector-section-label">Powertrain Wiring</div>
                {onConnectDevice && (
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                    <CustomSelect
                      compact
                      style={{ flex: '1 1 130px' }}
                      value={editInputName}
                      onChange={(v) => setEditInputName(v)}
                      title="Select upstream powertrain device"
                      options={[
                        { value: 'dummy', label: 'dummy (root)' },
                        ...allDevices
                          .filter((d) => d.name !== selectedItem.name)
                          .map((d) => ({ value: d.name, label: `${d.name} (${d.type})` }))
                      ]}
                    />
                    <input
                      type="number"
                      className="dyno-input"
                      style={{ width: 46 }}
                      value={editInputIndex}
                      min={0}
                      max={8}
                      onChange={(e) => setEditInputIndex(e.target.value)}
                      title="Input port index"
                    />
                    <button
                      type="button"
                      className="ws-action-btn primary"
                      onClick={async () => {
                        const ok = await onConnectDevice(
                          selectedItem,
                          editInputName,
                          Number(editInputIndex) || 1
                        );
                        setSaveFeedback(ok ? 'Rewired in JBeam' : 'Could not update file');
                        setTimeout(() => setSaveFeedback(''), 2500);
                      }}
                    >
                      Apply Link
                    </button>
                  </div>
                )}
                {onRemoveDevice && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                  >
                    {saveFeedback && (
                      <span style={{ fontSize: 10.5, color: 'var(--accent-primary)' }}>
                        {saveFeedback}
                      </span>
                    )}
                    <button
                      type="button"
                      className="ws-action-btn warn"
                      onClick={async () => {
                        const ok = await onRemoveDevice(selectedItem);
                        if (ok && onDeselect) onDeselect();
                      }}
                    >
                      Remove Device
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Bound 3D Nodes */}
        {isDevice && selectedItem.boundNodes && selectedItem.boundNodes.length > 0 && (
          <div className="inspector-section">
            <div className="inspector-section-label">
              Bound 3D Nodes ({selectedItem.boundNodes.length})
            </div>
            <div className="bound-nodes-pills-wrap">
              {selectedItem.boundNodes.slice(0, 16).map((nodeId) => (
                <button
                  key={nodeId}
                  type="button"
                  className="node-id-pill clickable"
                  title={`Focus node ${nodeId} in 3D Viewport`}
                  onClick={() =>
                    onFocus3D && onFocus3D('device', { ...selectedItem, boundNodes: [nodeId] })
                  }
                >
                  {nodeId}
                </button>
              ))}
              {selectedItem.boundNodes.length > 16 && (
                <span className="node-id-pill more">
                  +{selectedItem.boundNodes.length - 16} more
                </span>
              )}
            </div>
          </div>
        )}

        {/* Bound Meshes */}
        {isDevice && selectedItem.boundMeshes && selectedItem.boundMeshes.length > 0 && (
          <div className="inspector-section">
            <div className="inspector-section-label">Correlated 3D Meshes</div>
            <div className="bound-meshes-list">
              {selectedItem.boundMeshes.map((mesh) => (
                <div key={mesh} className="bound-mesh-card">
                  <CubeIcon size={12} />
                  <span>{mesh}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Hydro Specifics + Two-Way Editing */}
        {isHydro && (
          <div className="inspector-section">
            <div className="inspector-section-label">Hydraulic Parameters</div>
            <div className="inspector-props-table">
              <div className="prop-row">
                <span className="prop-name">Nodes</span>
                <span className="prop-val mono">
                  {selectedItem.id1} ↔ {selectedItem.id2}
                </span>
              </div>
              <div className="prop-row">
                <span className="prop-name">Factor</span>
                <input
                  type="number"
                  step="0.01"
                  value={editFactor}
                  onChange={(e) => setEditFactor(e.target.value)}
                  className="mech-inline-input"
                />
              </div>
              <div className="prop-row">
                <span className="prop-name">In Rate (m/s)</span>
                <input
                  type="number"
                  step="0.05"
                  value={editInRate}
                  onChange={(e) => setEditInRate(e.target.value)}
                  className="mech-inline-input"
                />
              </div>
              <div className="prop-row">
                <span className="prop-name">Out Rate (m/s)</span>
                <input
                  type="number"
                  step="0.05"
                  value={editOutRate}
                  onChange={(e) => setEditOutRate(e.target.value)}
                  className="mech-inline-input"
                />
              </div>
              {onUpdateBeamProperties && (
                <div className="prop-row">
                  <button
                    type="button"
                    className="inspector-action-btn primary"
                    onClick={handleApplyBeamEdits}
                  >
                    Apply to Code
                  </button>
                  {saveFeedback && <span className="prop-val highlight">{saveFeedback}</span>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Mount & Suspension Beam Specifics + Two-Way Editing */}
        {(isMount || isSuspension) && (
          <div className="inspector-section">
            <div className="inspector-section-label">
              {isMount ? 'Mount Elasticity & Limits' : 'Suspension Kinematics & Damping'}
            </div>
            <div className="inspector-props-table">
              {selectedItem.id1 && (
                <div className="prop-row">
                  <span className="prop-name">Anchor Nodes</span>
                  <span className="prop-val mono">
                    {selectedItem.boundNodes
                      ? selectedItem.boundNodes.join(' ↔ ')
                      : `${selectedItem.id1} ↔ ${selectedItem.id2 || ''}`}
                  </span>
                </div>
              )}
              {selectedItem.breakGroup && (
                <div className="prop-row">
                  <span className="prop-name">Break Group</span>
                  <span className="prop-val mono bold">{selectedItem.breakGroup}</span>
                </div>
              )}
              {(isMount ||
                (isSuspension &&
                  selectedItem.id1 &&
                  selectedItem.id2 &&
                  selectedItem.kind !== 'torsionbar' &&
                  selectedItem.kind !== 'rail')) && (
                <>
                  <div className="prop-row">
                    <span className="prop-name">Spring (N/m)</span>
                    <input
                      type="number"
                      step="1000"
                      value={editSpring}
                      onChange={(e) => setEditSpring(e.target.value)}
                      className="mech-inline-input"
                    />
                  </div>
                  <div className="prop-row">
                    <span className="prop-name">Damp (N·s/m)</span>
                    <input
                      type="number"
                      step="50"
                      value={editDamp}
                      onChange={(e) => setEditDamp(e.target.value)}
                      className="mech-inline-input"
                    />
                  </div>
                  {isMount && (
                    <div className="prop-row">
                      <span className="prop-name">Break Strength</span>
                      <input
                        type="number"
                        step="1000"
                        value={editStrength}
                        onChange={(e) => setEditStrength(e.target.value)}
                        className="mech-inline-input"
                      />
                    </div>
                  )}
                  {isSuspension && (
                    <>
                      <div className="prop-row">
                        <span className="prop-name">Precompression</span>
                        <input
                          type="number"
                          step="0.01"
                          value={editPrecomp}
                          onChange={(e) => setEditPrecomp(e.target.value)}
                          className="mech-inline-input"
                        />
                      </div>
                      <div className="prop-row">
                        <span className="prop-name">Limit Spring</span>
                        <input
                          type="number"
                          step="5000"
                          value={editLimitSpring}
                          onChange={(e) => setEditLimitSpring(e.target.value)}
                          className="mech-inline-input"
                        />
                      </div>
                      <div className="prop-row">
                        <span className="prop-name">Limit Damp</span>
                        <input
                          type="number"
                          step="100"
                          value={editLimitDamp}
                          onChange={(e) => setEditLimitDamp(e.target.value)}
                          className="mech-inline-input"
                        />
                      </div>
                      <div className="prop-row">
                        <span className="prop-name">Long Bound (m)</span>
                        <input
                          type="number"
                          step="0.01"
                          value={editLongBound}
                          onChange={(e) => setEditLongBound(e.target.value)}
                          className="mech-inline-input"
                        />
                      </div>
                      <div className="prop-row">
                        <span className="prop-name">Short Bound (m)</span>
                        <input
                          type="number"
                          step="0.01"
                          value={editShortBound}
                          onChange={(e) => setEditShortBound(e.target.value)}
                          className="mech-inline-input"
                        />
                      </div>
                    </>
                  )}
                  {onUpdateBeamProperties && (
                    <div className="prop-row">
                      <button
                        type="button"
                        className="inspector-action-btn primary"
                        onClick={handleApplyBeamEdits}
                      >
                        Apply to Code
                      </button>
                      {saveFeedback && <span className="prop-val highlight">{saveFeedback}</span>}
                    </div>
                  )}
                </>
              )}
              {selectedItem.partName && (
                <div className="prop-row">
                  <span className="prop-name">Part Source</span>
                  <span className="prop-val mono highlight">{selectedItem.partName}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Brakes & Wheels Specifics (Two-Way Editable) */}
        {isBrakes && (
          <div className="inspector-section">
            <div className="inspector-section-label">Brake &amp; Tire Fitment</div>
            <div className="inspector-props-table">
              {BRAKE_FIELDS.map((field) => (
                <div key={field.key} className="prop-row">
                  <span className="prop-name">{field.label}</span>
                  <input
                    type="number"
                    step={field.step}
                    value={sectionDraft[field.key] ?? ''}
                    onChange={(e) =>
                      setSectionDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="mech-inline-input"
                  />
                </div>
              ))}
              {selectedItem.partName && (
                <div className="prop-row">
                  <span className="prop-name">Source Part</span>
                  <span className="prop-val mono highlight">{selectedItem.partName}</span>
                </div>
              )}
              {onCommitSectionProperty && selectedItem.partName && (
                <div className="prop-row" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="inspector-action-btn primary"
                    onClick={() =>
                      handleApplySectionEdits(
                        selectedItem.partName,
                        ['pressureWheels', 'hubWheels'],
                        selectedItem,
                        BRAKE_FIELDS
                      )
                    }
                  >
                    Apply Brake / Tire
                  </button>
                  {saveFeedback && <span className="prop-val highlight">{saveFeedback}</span>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Energy Storage (Two-Way Editable) */}
        {isEnergy && (
          <div className="inspector-section">
            <div className="inspector-section-label">Energy Storage Specs</div>
            <div className="inspector-props-table">
              <div className="prop-row">
                <span className="prop-name">Storage Name</span>
                <span className="prop-val mono">{selectedItem.name}</span>
              </div>
              <div className="prop-row">
                <span className="prop-name">Type</span>
                <span className="prop-val">{selectedItem.type}</span>
              </div>
              {ENERGY_FIELDS.filter((f) => selectedItem.properties?.[f.key] !== undefined).map(
                (field) => (
                  <div key={field.key} className="prop-row">
                    <span className="prop-name">{field.label}</span>
                    <input
                      type={field.type === 'text' ? 'text' : 'number'}
                      step={field.step || 'any'}
                      value={sectionDraft[field.key] ?? ''}
                      onChange={(e) =>
                        setSectionDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="mech-inline-input"
                    />
                  </div>
                )
              )}
              {selectedItem.partName && (
                <div className="prop-row">
                  <span className="prop-name">Source Part</span>
                  <span className="prop-val mono highlight">{selectedItem.partName}</span>
                </div>
              )}
              {onCommitSectionProperty && selectedItem.partName && (
                <div className="prop-row" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="inspector-action-btn primary"
                    onClick={() =>
                      handleApplySectionEdits(
                        selectedItem.partName,
                        selectedItem.name,
                        selectedItem.properties,
                        ENERGY_FIELDS
                      )
                    }
                  >
                    Apply Energy Specs
                  </button>
                  {saveFeedback && <span className="prop-val highlight">{saveFeedback}</span>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tunable Variable */}
        {isVariable && (
          <div className="inspector-section">
            <div className="inspector-section-label">Tunable Parameter Range</div>
            <div className="inspector-props-table">
              <div className="prop-row">
                <span className="prop-name">Variable</span>
                <span className="prop-val mono bold">{selectedItem.name}</span>
              </div>
              <div className="prop-row">
                <span className="prop-name">Title</span>
                <span className="prop-val">{selectedItem.title}</span>
              </div>
              <div className="prop-row">
                <span className="prop-name">Default Value</span>
                <span className="prop-val bold">
                  {selectedItem.defaultVal} {selectedItem.unit}
                </span>
              </div>
              <div className="prop-row">
                <span className="prop-name">Range</span>
                <span className="prop-val mono">
                  [{selectedItem.minVal} .. {selectedItem.maxVal}]
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Vehicle Part Summary */}
        {isPart && (
          <div className="inspector-section">
            <div className="inspector-section-label">Part Overview</div>
            <div className="inspector-props-table">
              <div className="prop-row">
                <span className="prop-name">Part ID</span>
                <span className="prop-val mono highlight">
                  {selectedItem.partName || selectedItem.name}
                </span>
              </div>
              {selectedItem.filePath && (
                <div className="prop-row">
                  <span className="prop-name">File</span>
                  <span className="prop-val mono">
                    {selectedItem.filePath.split(/[/\\]/).pop()}
                  </span>
                </div>
              )}
              <div className="prop-row">
                <span className="prop-name">Flexbody Meshes</span>
                <span className="prop-val mono">
                  {Array.isArray(selectedItem.boundMeshes) && selectedItem.boundMeshes.length > 0
                    ? selectedItem.boundMeshes.join(', ')
                    : 'None'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
