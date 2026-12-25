/**
 * JBeam Studio - Mechanical Component Inspector
 * Displays parameter specifications, bound 3D nodes, matching DAE submeshes,
 * quick-navigation actions, and two-way property editing for selected mechanical components.
 */

import React, { useState, useEffect, useRef } from 'react';
import { FocusIcon, CodeIcon, CubeIcon, EngineIcon, CloseIcon } from '../../components/Icons.jsx';
import { Button, CustomSelect, EmptyState, IconButton, Input } from '../../components/ui';

const DEVICE_PRIORITY_KEYS = [
  { key: 'idleRPM', label: 'Idle RPM', step: 50 },
  { key: 'maxRPM', label: 'Max RPM', step: 100 },
  { key: 'maxAvailableRPM', label: 'Available RPM', step: 100 },
  { key: 'revLimiterType', label: 'Rev Limiter', type: 'text' },
  { key: 'inertia', label: 'Inertia', step: 0.01 },
  { key: 'friction', label: 'Friction', step: 0.5 },
  { key: 'dynamicFriction', label: 'Dynamic Friction', step: 0.005 },
  { key: 'torqueLossCoef', label: 'Torque Loss Coef', step: 0.005 },
  { key: 'maxTorque', label: 'Max Torque (Nm)', step: 5 },
  { key: 'maximumWantedRegenTorque', label: 'Max Regen Torque (Nm)', step: 10 },
  { key: 'clutchTorque', label: 'Clutch Torque (Nm)', step: 10 },
  { key: 'converterDiameter', label: 'Converter Diameter (m)', step: 0.01 },
  { key: 'stallTorqueRatio', label: 'Stall Torque Ratio', step: 0.05 },
  { key: 'couplingAVRatio', label: 'Coupling AV Ratio', step: 0.02 },
  { key: 'lockupClutchTorque', label: 'Lockup Clutch (Nm)', step: 10 },
  { key: 'gearboxType', label: 'Gearbox Type', type: 'text' },
  { key: 'gearRatio', label: 'Final Drive Ratio', step: 0.05 },
  { key: 'diffType', label: 'Diff Type', type: 'diffType' },
  { key: 'diffTorqueSplit', label: 'Diff Torque Split', step: 0.05 },
  { key: 'lsdPreload', label: 'LSD Preload (Nm)', step: 10 },
  { key: 'lsdLockCoef', label: 'LSD Lock Coef', step: 0.02 },
  { key: 'lsdRevLockCoef', label: 'LSD Rev Lock Coef', step: 0.02 },
  { key: 'viscousCoef', label: 'Viscous Coef', step: 1 },
  { key: 'lockTorque', label: 'Lock Torque (Nm)', step: 50 },
  { key: 'lockSpring', label: 'Lock Spring', step: 50 },
  { key: 'lockDampRatio', label: 'Lock Damp Ratio', step: 0.02 },
  { key: 'activeLockTorque', label: 'Active Lock Torque (Nm)', step: 50 },
  { key: 'wastegateStart', label: 'Wastegate Start (PSI)', step: 0.5 },
  { key: 'wastegateLimit', label: 'Wastegate Limit (PSI)', step: 0.5 },
  { key: 'starterTorque', label: 'Starter Torque', step: 5 },
  { key: 'starterMaxRPM', label: 'Starter Max RPM', step: 50 },
  { key: 'burnEfficiency', label: 'Burn Efficiency', step: 0.02 }
];

const BRAKE_FIELDS = [
  { key: 'brakeTorque', label: 'Brake Torque (Nm)', step: 50 },
  { key: 'parkingTorque', label: 'Parking Torque (Nm)', step: 50 },
  { key: 'brakeType', label: 'Brake Type', type: 'text' },
  { key: 'padMaterial', label: 'Pad Material', type: 'text' },
  { key: 'brakeDiameter', label: 'Rotor Diameter (m)', step: 0.01 },
  { key: 'brakeInputSplit', label: 'Brake Input Split', step: 0.05 },
  { key: 'brakeSplitCoef', label: 'Brake Split Coef', step: 0.05 },
  { key: 'absSlipRatioTarget', label: 'ABS Slip Target', step: 0.01 },
  { key: 'radius', label: 'Tire Radius (m)', step: 0.005 },
  { key: 'tireWidth', label: 'Tire Width (m)', step: 0.01 },
  { key: 'pressurePSI', label: 'Tire Pressure (PSI)', step: 1 }
];

const ENERGY_FIELDS = [
  { key: 'energyType', label: 'Fuel / Energy Type', type: 'text' },
  { key: 'fuelCapacity', label: 'Fuel Capacity (L)', step: 1 },
  { key: 'startingFuelCapacity', label: 'Starting Fuel (L)', step: 1 },
  { key: 'batteryCapacity', label: 'Battery Capacity (kWh)', step: 1 },
  { key: 'startingCapacity', label: 'Starting Capacity', step: 1 },
  { key: 'capacity', label: 'Tank Capacity (kg/m³)', step: 0.5 },
  { key: 'fuelLiquidDensity', label: 'Fuel Density (kg/L)', step: 0.01 },
  { key: 'energyDensity', label: 'Energy Density (J/kg)', step: 100000 }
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
  onUpdateGearboxRatios = null,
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
  const [ratioDrafts, setRatioDrafts] = useState([]);
  const [ratioError, setRatioError] = useState('');
  const [ratioFeedback, setRatioFeedback] = useState('');
  const ratioInputRefs = useRef([]);
  const activeSelectionKeyRef = useRef('');

  const isGearboxWithRatios =
    selectedCategory === 'device' &&
    Boolean(selectedItem) &&
    /gearbox/i.test(String(selectedItem.type || selectedItem.name || '')) &&
    Array.isArray(selectedItem.deviceProps?.gearRatios);

  useEffect(() => {
    activeSelectionKeyRef.current = selectedItem
      ? `${selectedItem.partName || ''}::${selectedItem.name || ''}`
      : '';
    setSaveFeedback('');
    setRatioError('');
    setRatioFeedback('');
    if (!selectedItem) {
      setSectionDraft({});
      setRatioDrafts([]);
      return;
    }
    if (Array.isArray(selectedItem.deviceProps?.gearRatios)) {
      setRatioDrafts(selectedItem.deviceProps.gearRatios.map((r) => String(r)));
    } else {
      setRatioDrafts([]);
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
        ? selectedItem.beamStrength === Infinity || selectedItem.beamStrength === 'Infinity'
          ? ''
          : String(selectedItem.beamStrength)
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
        <EmptyState
          icon={<EngineIcon size={24} />}
          title="No Mechanical Part Selected"
          description="Hover any component in the tree to preview it in 3D, or click to inspect and edit its parameters."
        />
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
          <IconButton
            size="sm"
            className="inspector-close-btn"
            onClick={onDeselect}
            tooltip="Deselect"
            ariaLabel="Deselect"
            icon={<CloseIcon size={12} />}
          />
        )}
      </div>

      {/* Action Buttons Toolbar */}
      <div className="inspector-actions-bar">
        {onFocus3D && (
          <Button
            variant="primary"
            size="sm"
            icon={<FocusIcon size={13} />}
            className="inspector-action-btn primary"
            onClick={() => onFocus3D(selectedCategory, selectedItem)}
            title="Focus camera on this part in 3D"
          >
            Focus 3D
          </Button>
        )}

        {isDevice &&
          selectedItem.boundMeshes &&
          selectedItem.boundMeshes.length > 0 &&
          onIsolateMesh && (
            <Button
              variant="secondary"
              size="sm"
              icon={<CubeIcon size={13} />}
              className="inspector-action-btn"
              onClick={() => onIsolateMesh(selectedItem.boundMeshes[0])}
              title={`Isolate 3D DAE submesh: ${selectedItem.boundMeshes[0]}`}
            >
              Isolate Mesh
            </Button>
          )}

        {onJumpToCode && (
          <Button
            variant="secondary"
            size="sm"
            icon={<CodeIcon size={13} />}
            className="inspector-action-btn"
            onClick={() => onJumpToCode(selectedCategory, selectedItem)}
            title="Jump to definition in JBeam code editor"
          >
            Jump to Code
          </Button>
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
                    <Button
                      variant="primary"
                      size="sm"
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
                    </Button>
                    {saveFeedback && <span className="prop-val highlight">{saveFeedback}</span>}
                  </div>
                )}
              </div>
            )}

            {/* Gearbox gearRatios Array Editor */}
            {isGearboxWithRatios && (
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
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6
                  }}
                >
                  <span className="inspector-section-label">Gear Ratios (gearRatios)</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setRatioError('');
                      setRatioFeedback('');
                      setRatioDrafts((prev) => {
                        const next = [...prev, '1.0'];
                        setTimeout(() => ratioInputRefs.current[next.length - 1]?.focus(), 0);
                        return next;
                      });
                    }}
                  >
                    + Add Ratio
                  </Button>
                </div>

                {ratioDrafts.length === 0 ? (
                  <div className="prop-row">
                    <span className="prop-name">No gear ratios defined</span>
                  </div>
                ) : (
                  <div className="inspector-props-table">
                    {ratioDrafts.map((ratioVal, idx) => (
                      <div key={idx} className="prop-row" style={{ gap: 6 }}>
                        <span className="prop-name" style={{ minWidth: 54 }}>
                          Index {idx}
                        </span>
                        <input
                          ref={(el) => {
                            ratioInputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          aria-label={`Gear ratio ${idx}`}
                          value={ratioVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRatioError('');
                            setRatioFeedback('');
                            setRatioDrafts((prev) => prev.map((r, i) => (i === idx ? val : r)));
                          }}
                          className="mech-inline-input"
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={ratioDrafts.length <= 1}
                          aria-label={`Remove gear ratio ${idx}`}
                          title={
                            ratioDrafts.length <= 1
                              ? 'At least one gear ratio is required'
                              : `Remove gear ratio ${idx}`
                          }
                          onClick={() => {
                            setRatioError('');
                            setRatioFeedback('');
                            setRatioDrafts((prev) => {
                              const next = prev.filter((_, i) => i !== idx);
                              const focusIdx = Math.min(idx, next.length - 1);
                              setTimeout(() => ratioInputRefs.current[focusIdx]?.focus(), 0);
                              return next;
                            });
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                {ratioError && (
                  <span className="prop-val" style={{ color: 'var(--color-state-error, #ef4444)' }}>
                    {ratioError}
                  </span>
                )}

                {onUpdateGearboxRatios && selectedItem.partName && (
                  <div className="prop-row" style={{ marginTop: 4 }}>
                    <Button
                      variant="primary"
                      size="sm"
                      className="inspector-action-btn primary"
                      disabled={ratioDrafts.length === 0}
                      onClick={async () => {
                        const parsed = [];
                        for (const raw of ratioDrafts) {
                          const trimmed = String(raw).trim();
                          if (trimmed === '' || !Number.isFinite(Number(trimmed))) {
                            setRatioError('Enter valid numbers for all gear ratios.');
                            return;
                          }
                          parsed.push(Number(trimmed));
                        }
                        const expectedKey = activeSelectionKeyRef.current;
                        const ok = await onUpdateGearboxRatios({
                          gearboxName: selectedItem.name,
                          partName: selectedItem.partName,
                          ratios: parsed,
                          finalDrive: null
                        });
                        if (activeSelectionKeyRef.current !== expectedKey) return;
                        if (ok) {
                          setRatioError('');
                          setRatioFeedback('Saved');
                        } else {
                          setRatioError('Could not update gearRatios in source.');
                        }
                      }}
                    >
                      Apply Ratios
                    </Button>
                    {ratioFeedback && <span className="prop-val highlight">{ratioFeedback}</span>}
                  </div>
                )}
              </div>
            )}

            {/* Rewire / Remove Powertrain Device */}
            {(onConnectDevice || onRemoveDevice) && (
              <div className="mech-inspector-wiring">
                <div className="inspector-section-label">Powertrain Wiring</div>
                {onConnectDevice && (
                  <div className="mech-wiring-row">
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
                    <Input
                      type="number"
                      size="sm"
                      mono
                      className="dyno-input"
                      style={{ width: 46 }}
                      value={editInputIndex}
                      min={0}
                      max={8}
                      onChange={(e) => setEditInputIndex(e.target.value)}
                      title="Input port index"
                      aria-label="Input port index"
                    />
                    <Button
                      variant="primary"
                      size="sm"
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
                    </Button>
                  </div>
                )}
                {onRemoveDevice && (
                  <div className="mech-wiring-actions">
                    {saveFeedback && <span className="mech-save-feedback">{saveFeedback}</span>}
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={async () => {
                        const ok = await onRemoveDevice(selectedItem);
                        if (ok && onDeselect) onDeselect();
                      }}
                    >
                      Remove Device
                    </Button>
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
