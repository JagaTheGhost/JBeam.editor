/**
 * JBeam Studio - Dedicated Mechanical & Powertrain Engineering Workspace
 *
 * Powertrain & Suspension Mechanical Workspace with interactive topology, dyno, and tuning controls:
 * persistent 3D X-Ray + JBeam Code companion views:
 *   - Header Sub-Bar: Workbench tabs (Powertrain & Dyno | Suspension & Balance | Config Compare),
 *     verified telemetry (Peak Power, Torque, Boost PSI, HP/ton, Gearing), Companion Dock switcher
 *   - Left Rail: Full-height Mechanical System Tree (Devices, Hydros, Suspension, Brakes, Mounts, $Vars)
 *   - Center Stage:
 *       1) Powertrain & Dyno: Compact Drivetrain Flow + Interactive Boost/Dyno + KPI + Sawtooth
 *          + Editable Section Boxes (Engine, Turbo, Supercharger, Nitrous, Diffs)
 *       2) Suspension & Balance: Weight/Brake Bias/Ride Freq + Live 3D Steering/Travel + Kinematics Solver
 *       3) Config Compare: Multi-.pc Dyno curve overlay & spec matrix
 *   - Right Companion Dock (CSS Grid slotted over kept-alive Viewport & CodeEditor):
 *       Inspector | 3D X-Ray | JBeam Code | 3D + Code
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Button, CustomSelect, Input, RangeSlider } from '../../components/ui';
import './mechanicalOverrides.css';
import {
  ChevronLeftIcon,
  PowertrainIcon,
  EngineIcon,
  ShaftIcon,
  SlidersIcon,
  CubeIcon,
  CodeIcon,
  InspectorIcon,
  WarningIcon
} from '../../components/Icons.jsx';
import {
  computeEngineCurves,
  peakOfCurve,
  HP,
  kW,
  resolveMechanicalEngineBundle,
  calculateGearboxMetrics
} from '../powertrain/powertrainCurves.js';
import { MechanicalTree } from './MechanicalTree.jsx';
import { MechanicalInspector } from './MechanicalInspector.jsx';
import { PowertrainDynoInteractive } from './PowertrainDynoInteractive.jsx';
import { SuspensionKinematicsPanel } from '../suspension/SuspensionKinematicsPanel.jsx';

const ENGINE_PRIMARY_KEYS = [
  'idleRPM',
  'maxRPM',
  'revLimiterRPM',
  'hasRevLimiter',
  'revLimiterType',
  'revLimiterRPMDrop',
  'revLimiterCutTime',
  'redlineTorqueDropOffRange',
  'inertia',
  'friction',
  'dynamicFriction',
  'engineBrakeTorque',
  'maxTorqueRating',
  'maxOverTorqueDamage'
];

const TURBO_PRIMARY_KEYS = [
  'wastegateStart',
  'wastegateLimit',
  'maxExhaustPower',
  'backPressureCoef',
  'frictionCoef',
  'inertia',
  'pressureRatePSI',
  'turboSizeCoef'
];

const SC_PRIMARY_KEYS = [
  'type',
  'gearRatio',
  'pressurePSIPer1kRPM',
  'crankLossPer1kRPM',
  'clutchEngageRPM',
  'clutchDisengageRPM',
  'maxRPM',
  'twistedLobes',
  'lobes',
  'pressureRatePSI'
];

const N2O_PRIMARY_KEYS = ['addedPower', 'cutInRPM', 'cutInRange', 'minimumGear'];

export function useMechanicalMetrics(overview, targetParts = null) {
  const engineBundle = useMemo(() => resolveMechanicalEngineBundle(targetParts), [targetParts]);

  const curves = useMemo(() => {
    return computeEngineCurves(
      engineBundle.eng,
      engineBundle.turbo,
      engineBundle.sc,
      engineBundle.n2o
    );
  }, [engineBundle]);

  const peakMetrics = useMemo(() => {
    if (!curves?.final) {
      return { maxTorque: 0, maxHp: 0, maxKw: 0, peakTorqueRpm: 0, peakHpRpm: 0, peakBoostPsi: 0 };
    }
    const [maxT, tRpm] = peakOfCurve(curves.final);
    const [maxH, hRpm] = peakOfCurve(curves.final, (tq, rpm) => HP(kW(tq, rpm)));
    const [maxK] = peakOfCurve(curves.final, (tq, rpm) => kW(tq, rpm));
    const [maxPsi] = curves.boostPSI ? peakOfCurve(curves.boostPSI) : [0];
    return {
      maxTorque: Math.round(maxT),
      peakTorqueRpm: tRpm,
      maxHp: Math.round(maxH),
      maxKw: Math.round(maxK),
      peakHpRpm: hRpm,
      peakBoostPsi: Math.round(maxPsi * 10) / 10
    };
  }, [curves]);

  const gearboxInfo = useMemo(() => {
    const realRatios = overview?.gearboxSpecs?.ratios;
    const realDiff = (overview?.diffSpecs || []).find((d) => d.gearRatio > 0)?.gearRatio;
    const realTireR = (overview?.brakesList || []).find((b) => b.radius > 0)?.radius;

    const hasRealRatios = Array.isArray(realRatios) && realRatios.length > 0;
    const ratios = hasRealRatios ? realRatios : [];
    const finalDrive = realDiff || 0;
    const tireRadius = realTireR || 0;
    const maxRpm = curves?.maxRPM || Number(engineBundle.eng?.maxRPM) || 6500;
    const idleRpm = Number(engineBundle.eng?.idleRPM) || 800;

    return {
      name: overview?.gearboxSpecs?.name || 'gearbox',
      partName: overview?.gearboxSpecs?.partName || null,
      isFallback: !hasRealRatios,
      ratios,
      finalDrive,
      tireRadius,
      maxRpm,
      idleRpm
    };
  }, [overview, curves, engineBundle.eng]);

  const gearMetrics = useMemo(() => {
    if (!gearboxInfo.ratios.length || !engineBundle.eng) return [];
    return calculateGearboxMetrics(
      gearboxInfo.ratios,
      gearboxInfo.finalDrive || 3.73,
      gearboxInfo.maxRpm,
      gearboxInfo.tireRadius || 0.33,
      gearboxInfo.idleRpm
    );
  }, [gearboxInfo, engineBundle.eng]);

  const flowStages = useMemo(() => {
    const devs = overview?.devicesList || [];
    const order = [
      'engine',
      'coupling',
      'gearbox',
      'transfercase',
      'shaft',
      'differential',
      'accessory'
    ];
    const labels = {
      engine: 'Power Source',
      coupling: 'Clutch / TC',
      gearbox: 'Transmission',
      transfercase: 'Transfer Case',
      shaft: 'Shafts & Axles',
      differential: 'Differentials',
      accessory: 'Accessories'
    };
    return order
      .map((cat) => ({
        category: cat,
        title: labels[cat],
        devices: devs.filter((d) => d.category === cat)
      }))
      .filter((s) => s.devices.length > 0);
  }, [overview]);

  const massKg = overview?.vehicleBalance?.totalMassKg || 0;
  const hpPerTon =
    massKg > 0 && peakMetrics.maxHp > 0
      ? Math.round((peakMetrics.maxHp / (massKg / 1000)) * 10) / 10
      : 0;
  const kgPerHp =
    massKg > 0 && peakMetrics.maxHp > 0 ? Math.round((massKg / peakMetrics.maxHp) * 100) / 100 : 0;
  const firstGearRatio = gearboxInfo.ratios[0] || 0;
  const peakWheelTorqueNm =
    firstGearRatio > 0 && peakMetrics.maxTorque > 0
      ? Math.round(peakMetrics.maxTorque * firstGearRatio * gearboxInfo.finalDrive)
      : 0;

  return {
    engineBundle,
    curves,
    peakMetrics,
    gearboxInfo,
    gearMetrics,
    flowStages,
    massKg,
    hpPerTon,
    kgPerHp,
    peakWheelTorqueNm
  };
}

export function MechanicalLeftPane({
  overview,
  selectedItemId,
  selectedCategory,
  onSelectItem,
  centerView = 'powertrain',
  variantSlots = [],
  onSelectSlotVariant = null,
  onCreateMechPart = null,
  onFocus3D,
  onJumpToCode,
  onHoverItem,
  onCollapseSidebar = null
}) {
  return (
    <div className="mechanical-ws-left-pane">
      {onCollapseSidebar && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '4px 8px',
            borderBottom: '1px solid var(--color-border-subtle)'
          }}
        >
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: 'var(--color-text-muted)'
            }}
          >
            Mechanical Tree
          </span>
          <button
            type="button"
            onClick={onCollapseSidebar}
            className="sidebar-toggle-close-btn"
            title="Collapse Mechanical Sidebar"
            aria-label="Collapse Mechanical Sidebar"
          >
            <ChevronLeftIcon size={15} />
          </button>
        </div>
      )}
      <MechanicalTree
        overview={overview}
        selectedItemId={selectedItemId}
        selectedCategory={selectedCategory}
        onSelectItem={onSelectItem}
        centerView={centerView === 'suspension' ? 'suspension' : 'powertrain'}
        variantSlots={variantSlots}
        onSelectSlotVariant={onSelectSlotVariant}
        onCreateMechPart={onCreateMechPart}
        onFocus3D={onFocus3D}
        onJumpToCode={onJumpToCode}
        onHoverItem={onHoverItem}
      />
    </div>
  );
}

/**
 * Grouped JBeam Section Box with inline AST editing & source-part reveal.
 */
function MechanicalSectionBox({
  title,
  sectionName,
  sectionObj,
  ownerPart,
  propSources = {},
  primaryKeys = [],
  onRevealPart,
  onCommitProp
}) {
  const [showAll, setShowAll] = useState(false);
  const [drafts, setDrafts] = useState({});

  if (!sectionObj || typeof sectionObj !== 'object') return null;

  const availableKeys = Object.keys(sectionObj).filter(
    (k) =>
      k !== '__meta' &&
      sectionObj[k] !== undefined &&
      (typeof sectionObj[k] === 'number' ||
        typeof sectionObj[k] === 'boolean' ||
        typeof sectionObj[k] === 'string')
  );

  if (availableKeys.length === 0) return null;

  const orderedPrimary = primaryKeys.filter((k) => availableKeys.includes(k));
  const extraKeys = availableKeys.filter((k) => !orderedPrimary.includes(k)).sort();
  const visibleKeys = showAll
    ? [...orderedPrimary, ...extraKeys]
    : orderedPrimary.length > 0
      ? orderedPrimary
      : extraKeys.slice(0, 8);

  const formatVal = (v) => {
    if (typeof v === 'number')
      return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(4)));
    return String(v);
  };

  return (
    <div className="mech-section-box">
      <div className="mech-section-header">
        <div className="mech-section-title-group">
          <span className="mech-section-title">{title}</span>
          <span className="mech-section-sub mono">{sectionName}</span>
        </div>
        {ownerPart && onRevealPart && (
          <button
            type="button"
            className="mech-part-pill"
            onClick={() => onRevealPart(ownerPart, sectionName)}
            title={`Reveal "${sectionName}" in ${ownerPart}`}
          >
            {ownerPart}
          </button>
        )}
      </div>

      <div className="mech-props-list">
        {visibleKeys.map((key) => {
          const val = sectionObj[key];
          const sources = propSources[key] || [];
          const srcPart = sources[sources.length - 1]?.part || ownerPart;
          const isNumeric = typeof val === 'number';
          const isBool = typeof val === 'boolean';
          const draft = drafts[key];
          const displayVal = draft !== undefined ? draft : formatVal(val);

          return (
            <div key={key} className="mech-prop-row">
              <span className="mech-prop-key mono" title={key}>
                {key}
              </span>
              <div className="mech-prop-control">
                {isBool ? (
                  <button
                    type="button"
                    className={`ws-filter-chip ${val ? 'active' : ''}`}
                    onClick={() => onCommitProp?.(srcPart, sectionName, key, !val)}
                  >
                    {val ? 'true' : 'false'}
                  </button>
                ) : isNumeric ? (
                  <input
                    type="text"
                    className="mech-prop-input mono"
                    value={displayVal}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                    onBlur={() => {
                      if (draft === undefined) return;
                      const num = Number(draft);
                      setDrafts((prev) => {
                        const n = { ...prev };
                        delete n[key];
                        return n;
                      });
                      if (Number.isFinite(num) && num !== val) {
                        onCommitProp?.(srcPart, sectionName, key, num);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') {
                        setDrafts((prev) => {
                          const n = { ...prev };
                          delete n[key];
                          return n;
                        });
                        e.currentTarget.blur();
                      }
                    }}
                  />
                ) : (
                  <span className="mech-prop-text mono">{displayVal}</span>
                )}
                {srcPart && onRevealPart && (
                  <button
                    type="button"
                    className="mech-src-mini"
                    onClick={() => onRevealPart(srcPart, sectionName, key)}
                    title={`Jump to "${key}" in ${srcPart}`}
                  >
                    {srcPart}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {extraKeys.length > 0 && (
        <button
          type="button"
          className="mech-section-more-btn"
          onClick={() => setShowAll((prev) => !prev)}
        >
          {showAll ? 'Show less' : `+ ${extraKeys.length} more properties`}
        </button>
      )}
    </div>
  );
}

export function MechanicalCenterCanvas({
  overview,
  targetParts = null,
  centerView = 'powertrain',
  onChangeCenterView = null,
  selectedItem = null,
  onSelectDevice = null,
  kinematicsPreview = { steering: 0, compression: 0 },
  onPreviewKinematics = null,
  onPreviewHydroTravel = null,
  onCommitTorquePoint = null,
  onScaleTorqueLayer = null,
  onCommitSectionProperty = null,
  onRevealPartInCode = null,
  companionTab = 'inspector',
  onOpenXrayCompanion = null,
  assemblyTabs = [],
  activeAssemblyTabId = null,
  workspaceIndex = null,
  commonPartsMap = null,
  readPartFileContent = null,
  onSelectAssemblyTab = null,
  onOpenAllConfigurations = null,
  onAddPowertrainDevice = null,
  onGeneratePowertrainPack = null,
  onUpdateGearboxRatios = null,
  onAddMechanicalAnchor = null,
  onCreateMechPart = null,
  variantSlots = [],
  activeConfigFile = '__default_slots__',
  onSelectConfigFile = null,
  pickMode = null,
  onTogglePickMode = null,
  pickedNodeIds = []
}) {
  const [showCreatePart, setShowCreatePart] = useState(false);
  const createPartBtnRef = useRef(null);
  const createPartDrawerRef = useRef(null);

  useEffect(() => {
    if (!showCreatePart) return;
    const handlePointerDown = (e) => {
      if (e.target.closest?.('.ui-select-dropdown')) return;
      if (
        createPartDrawerRef.current &&
        !createPartDrawerRef.current.contains(e.target) &&
        !(createPartBtnRef.current && createPartBtnRef.current.contains(e.target))
      ) {
        setShowCreatePart(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowCreatePart(false);
        createPartBtnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [showCreatePart]);
  const [newKind, setNewKind] = useState('engine');
  const [newPartId, setNewPartId] = useState('custom_engine');
  const [newPartLabel, setNewPartLabel] = useState('Custom Engine');
  const [newSlotType, setNewSlotType] = useState('');
  const [newPeakHp, setNewPeakHp] = useState('340');
  const [newRedline, setNewRedline] = useState('7200');
  const [showAddDeviceForm, setShowAddDeviceForm] = useState(false);
  const [newDevType, setNewDevType] = useState('differential');
  const [newDevName, setNewDevName] = useState('differential_F');
  const [newDevInput, setNewDevInput] = useState('transfercase');
  const [newDevPort, setNewDevPort] = useState('1');
  const [newDevTargetPart, setNewDevTargetPart] = useState('');

  const [showPackModal, setShowPackModal] = useState(false);
  const [packVehicleId, setPackVehicleId] = useState('custom');
  const [packDrivetrain, setPackDrivetrain] = useState('RWD');
  const [packPowerType, setPackPowerType] = useState('combustion');
  const [packPeakHp, setPackPeakHp] = useState('350');
  const [packRedline, setPackRedline] = useState('7000');
  const [packBoost, setPackBoost] = useState('none');
  const [packGears, setPackGears] = useState('6');

  const [showRatioEditor, setShowRatioEditor] = useState(false);
  const [draftRatiosText, setDraftRatiosText] = useState('');
  const [draftFinalDrive, setDraftFinalDrive] = useState('');

  const [showAnchorCreator, setShowAnchorCreator] = useState(false);
  const [anchorKind, setAnchorKind] = useState('hydro'); // 'hydro' | 'bounded' | 'mount'
  const [anchorId1, setAnchorId1] = useState('');
  const [anchorId2, setAnchorId2] = useState('');
  const [anchorSpring, setAnchorSpring] = useState('150000');
  const [anchorDamp, setAnchorDamp] = useState('1200');
  const [anchorFactor, setAnchorFactor] = useState('0.14');

  // Sync picked nodes from 3D viewport directly into anchor form
  useEffect(() => {
    if (Array.isArray(pickedNodeIds)) {
      if (pickedNodeIds[0]) setAnchorId1(pickedNodeIds[0]);
      if (pickedNodeIds[1]) setAnchorId2(pickedNodeIds[1]);
    }
  }, [pickedNodeIds]);
  const {
    engineBundle,
    curves,
    peakMetrics,
    gearboxInfo,
    gearMetrics,
    flowStages,
    massKg,
    hpPerTon,
    kgPerHp,
    peakWheelTorqueNm
  } = useMechanicalMetrics(overview, targetParts);

  const steeringVal = kinematicsPreview?.steering || 0;
  const compressionVal = kinematicsPreview?.compression || 0;
  const rollVal = kinematicsPreview?.roll || 0;
  const balance = overview?.vehicleBalance || {};
  const issues = (overview?.powertrainIssues || []).filter((i) => i.severity === 'error');

  const handleKinematicsChange = (patch) => {
    const next = {
      steering: patch.steering !== undefined ? patch.steering : steeringVal,
      compression: patch.compression !== undefined ? patch.compression : compressionVal,
      roll: patch.roll !== undefined ? patch.roll : rollVal
    };
    if (onPreviewKinematics) onPreviewKinematics(next);
    if (patch.steering !== undefined && onPreviewHydroTravel) {
      onPreviewHydroTravel(patch.steering);
    }
  };

  const activeView = centerView === 'suspension' ? 'suspension' : 'powertrain';
  const has3DXrayVisible = companionTab === 'split';
  const issueCount = issues.length;

  return (
    <div className="mechanical-ws-center-canvas">
      {/* Center Panel Sticky Workbench Switcher & Telemetry Strip */}
      <div className="mech-center-topbar">
        <div className="mech-center-mode-tabs" role="tablist" aria-label="Mechanical workbench">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'powertrain'}
            className={`mech-center-mode-btn ${activeView === 'powertrain' ? 'active' : ''}`}
            onClick={() => onChangeCenterView?.('powertrain')}
          >
            <PowertrainIcon size={13} />
            <span>Powertrain &amp; Dyno</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'suspension'}
            className={`mech-center-mode-btn ${activeView === 'suspension' ? 'active' : ''}`}
            onClick={() => onChangeCenterView?.('suspension')}
          >
            <ShaftIcon size={13} />
            <span>Suspension &amp; Kinematics</span>
          </button>
        </div>

        <div className="mech-center-telemetry">
          {onSelectConfigFile && (
            <div title="Select .pc vehicle configuration for Mechanical Workspace">
              <CustomSelect
                compact
                value={activeConfigFile || '__default_slots__'}
                onChange={(val) => onSelectConfigFile(val)}
              >
                <option value="__default_slots__">Default Root Slots</option>
                {(workspaceIndex?.configurations || []).map((c) =>
                  c?.fileName ? (
                    <option key={c.fileName} value={c.fileName}>
                      {c.configurationName ? `${c.configurationName} (${c.fileName})` : c.fileName}
                    </option>
                  ) : null
                )}
              </CustomSelect>
            </div>
          )}
          {onCreateMechPart && (
            <button
              ref={createPartBtnRef}
              type="button"
              aria-expanded={showCreatePart}
              className={`structure-chip-btn ${showCreatePart ? 'active' : ''}`}
              onClick={() => {
                const defaultSlot = variantSlots.find((v) =>
                  newKind === 'engine'
                    ? /engine/i.test(v.slotType)
                    : newKind === 'gearbox'
                      ? /transmission|gearbox/i.test(v.slotType)
                      : newKind === 'transfercase'
                        ? /transfer/i.test(v.slotType)
                        : newKind === 'differential'
                          ? /diff/i.test(v.slotType)
                          : newKind === 'suspension'
                            ? /suspension/i.test(v.slotType)
                            : newKind === 'brakes'
                              ? /brake/i.test(v.slotType)
                              : /turbo|intake/i.test(v.slotType)
                );
                if (!newSlotType && defaultSlot) setNewSlotType(defaultSlot.slotType);
                setShowCreatePart((prev) => !prev);
              }}
              title="Create a new mechanical .jbeam part in this workspace"
            >
              + New Part
            </button>
          )}
          <span className="ws-metric-chip">
            Layout: <strong>{overview?.drivetrainLayout || 'None'}</strong>
          </span>
          <span className={`ws-metric-chip ${!engineBundle.isFallback ? 'highlight' : ''}`}>
            {!engineBundle.isFallback ? (
              <>
                <strong>{peakMetrics.maxHp} HP</strong> ·{' '}
                <strong>{peakMetrics.maxTorque} Nm</strong>
              </>
            ) : (
              <span>No Engine</span>
            )}
          </span>
          {!gearboxInfo.isFallback && (
            <span className="ws-metric-chip">
              {gearboxInfo.ratios.length}G ·{' '}
              {gearboxInfo.finalDrive ? `${gearboxInfo.finalDrive}:1` : '—'}
            </span>
          )}
          {issueCount > 0 && (
            <span className="ws-metric-chip warn" title="Broken powertrain connections">
              <WarningIcon size={11} /> <strong>{issueCount}</strong> Link
              {issueCount === 1 ? '' : 's'}
            </span>
          )}
          {showCreatePart && onCreateMechPart && (
            <div ref={createPartDrawerRef} className="mech-create-part-drawer">
              <div className="mech-create-row">
                <CustomSelect
                  style={{ width: '100%' }}
                  value={newKind}
                  onChange={(k) => {
                    setNewKind(k);
                    setNewPartId(`custom_${k}`);
                    setNewPartLabel(`Custom ${k.charAt(0).toUpperCase() + k.slice(1)}`);
                    const match = variantSlots.find((v) =>
                      k === 'engine'
                        ? /engine/i.test(v.slotType)
                        : k === 'gearbox'
                          ? /transmission|gearbox/i.test(v.slotType)
                          : k === 'transfercase'
                            ? /transfer/i.test(v.slotType)
                            : k === 'differential'
                              ? /diff/i.test(v.slotType)
                              : k === 'suspension'
                                ? /suspension/i.test(v.slotType)
                                : k === 'brakes'
                                  ? /brake/i.test(v.slotType)
                                  : /turbo|intake/i.test(v.slotType)
                    );
                    if (match) setNewSlotType(match.slotType);
                  }}
                >
                  <option value="engine">Engine</option>
                  <option value="gearbox">Transmission / Gearbox</option>
                  <option value="transfercase">Transfer Case</option>
                  <option value="differential">Differential</option>
                  <option value="turbo">Turbocharger</option>
                  <option value="suspension">Suspension</option>
                  <option value="brakes">Brakes</option>
                </CustomSelect>
              </div>
              <div className="mech-create-row">
                <input
                  type="text"
                  className="mech-prop-input"
                  placeholder="Part ID (e.g. my_v8_engine)"
                  value={newPartId}
                  onChange={(e) => setNewPartId(e.target.value)}
                />
              </div>
              <div className="mech-create-row">
                <input
                  type="text"
                  className="mech-prop-input"
                  placeholder="Display Name"
                  value={newPartLabel}
                  onChange={(e) => setNewPartLabel(e.target.value)}
                />
              </div>
              <div className="mech-create-row">
                <input
                  type="text"
                  className="mech-prop-input"
                  placeholder="slotType (e.g. bastion_engine)"
                  value={newSlotType}
                  onChange={(e) => setNewSlotType(e.target.value)}
                  list="mech-slot-type-list"
                />
                <datalist id="mech-slot-type-list">
                  {variantSlots.map((v) => (
                    <option key={v.slotName} value={v.slotType} />
                  ))}
                </datalist>
              </div>
              {newKind === 'engine' && (
                <div className="mech-create-row mech-create-row-gap">
                  <Input
                    type="number"
                    size="sm"
                    mono
                    className="mech-prop-input"
                    value={newPeakHp}
                    onChange={(e) => setNewPeakHp(e.target.value)}
                    placeholder="Peak HP"
                    title="Target Peak HP"
                  />
                  <Input
                    type="number"
                    size="sm"
                    mono
                    className="mech-prop-input"
                    value={newRedline}
                    onChange={(e) => setNewRedline(e.target.value)}
                    placeholder="Redline RPM"
                    title="Redline RPM"
                  />
                </div>
              )}
              <div className="mech-create-row mech-create-actions">
                <Button variant="ghost" size="sm" onClick={() => setShowCreatePart(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={async () => {
                    if (!newPartId.trim()) return;
                    const ok = await onCreateMechPart({
                      kind: newKind,
                      partName: newPartId.trim(),
                      displayName: newPartLabel.trim() || newPartId.trim(),
                      slotType: newSlotType.trim(),
                      peakHp: Number(newPeakHp) || 340,
                      redline: Number(newRedline) || 7200
                    });
                    if (ok) setShowCreatePart(false);
                  }}
                >
                  Create .jbeam
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {activeView === 'powertrain' && (
        <div className="mechanical-ws-stack">
          {/* Sleek Connected Powertrain Flow Strip */}
          <section className="mechanical-ws-card">
            <div className="mechanical-ws-card-header">
              <div className="mechanical-ws-card-title">
                <PowertrainIcon size={14} />
                <span>Powertrain Topology Flow</span>
                <span className="mech-count-pill">{overview?.totalDevices || 0}</span>
              </div>
              <div className="mech-header-cta-group">
                {onAddPowertrainDevice && (
                  <button
                    type="button"
                    className={`mech-cta-btn mech-cta-device ${showAddDeviceForm ? 'active' : ''}`}
                    onClick={() => {
                      setShowAddDeviceForm((prev) => !prev);
                      setShowPackModal(false);
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <line x1="12" y1="8" x2="12" y2="16" />
                      <line x1="8" y1="12" x2="16" y2="12" />
                    </svg>
                    <span>Add Device</span>
                  </button>
                )}
                {onGeneratePowertrainPack && (
                  <button
                    type="button"
                    className={`mech-cta-btn mech-cta-pack ${showPackModal ? 'active' : ''}`}
                    onClick={() => {
                      setShowPackModal((prev) => !prev);
                      setShowAddDeviceForm(false);
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                    <span>Generate Pack</span>
                  </button>
                )}
              </div>
            </div>

            {/* Redesigned + Add Powertrain Device Panel */}
            {showAddDeviceForm && onAddPowertrainDevice && (
              <div className="mech-author-drawer mech-drawer-device">
                <div className="mech-drawer-head">
                  <span className="mech-drawer-title">Insert Powertrain Device</span>
                  <div className="mech-preset-pills">
                    {[
                      {
                        label: 'Front Diff',
                        type: 'differential',
                        name: 'differential_F',
                        input: 'transfercase',
                        port: '2'
                      },
                      {
                        label: 'Rear Diff',
                        type: 'differential',
                        name: 'differential_R',
                        input: 'driveshaft',
                        port: '1'
                      },
                      {
                        label: 'Transfer Case',
                        type: 'splitShaft',
                        name: 'transfercase',
                        input: 'gearbox',
                        port: '1'
                      },
                      {
                        label: 'Clutch',
                        type: 'frictionClutch',
                        name: 'clutch',
                        input: 'mainEngine',
                        port: '1'
                      },
                      {
                        label: 'Axle Shaft',
                        type: 'shaft',
                        name: 'wheelaxleFL',
                        input: 'differential_F',
                        port: '1'
                      }
                    ].map((pre) => (
                      <button
                        key={pre.label}
                        type="button"
                        className="mech-preset-pill"
                        onClick={() => {
                          setNewDevType(pre.type);
                          setNewDevName(pre.name);
                          setNewDevInput(pre.input);
                          setNewDevPort(pre.port);
                        }}
                      >
                        {pre.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mech-author-grid">
                  <label className="mech-author-field">
                    <span>Device Type</span>
                    <CustomSelect value={newDevType} onChange={(val) => setNewDevType(val)}>
                      <option value="combustionEngine">combustionEngine</option>
                      <option value="electricMotor">electricMotor</option>
                      <option value="frictionClutch">frictionClutch</option>
                      <option value="centrifugalClutch">centrifugalClutch</option>
                      <option value="viscousClutch">viscousClutch</option>
                      <option value="torqueConverter">torqueConverter</option>
                      <option value="manualGearbox">manualGearbox</option>
                      <option value="automaticGearbox">automaticGearbox</option>
                      <option value="dctGearbox">dctGearbox</option>
                      <option value="sequentialGearbox">sequentialGearbox</option>
                      <option value="cvtGearbox">cvtGearbox</option>
                      <option value="rangeBox">rangeBox</option>
                      <option value="splitShaft">splitShaft</option>
                      <option value="differential">differential</option>
                      <option value="multiShaft">multiShaft</option>
                      <option value="torsionReactor">torsionReactor</option>
                      <option value="shaft">shaft</option>
                    </CustomSelect>
                  </label>
                  <label className="mech-author-field">
                    <span>Device Name</span>
                    <input
                      type="text"
                      className="mech-prop-input"
                      style={{ width: '100%', textAlign: 'left' }}
                      value={newDevName}
                      onChange={(e) => setNewDevName(e.target.value)}
                    />
                  </label>
                  <label className="mech-author-field">
                    <span>Input Source</span>
                    <CustomSelect value={newDevInput} onChange={(val) => setNewDevInput(val)}>
                      <option value="dummy">dummy (root)</option>
                      {(overview?.devicesList || []).map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name} ({d.type})
                        </option>
                      ))}
                    </CustomSelect>
                  </label>
                  <label className="mech-author-field">
                    <span>Port</span>
                    <input
                      type="number"
                      className="mech-prop-input"
                      style={{ width: '100%' }}
                      value={newDevPort}
                      onChange={(e) => setNewDevPort(e.target.value)}
                    />
                  </label>
                  <label className="mech-author-field">
                    <span>Target Part</span>
                    <CustomSelect
                      value={newDevTargetPart || engineBundle.ownerPart || ''}
                      onChange={(val) => setNewDevTargetPart(val)}
                    >
                      {Object.keys(targetParts || {})
                        .filter((k) => k !== '__meta' && k !== '__mergedDicts')
                        .map((pk) => (
                          <option key={pk} value={pk}>
                            {pk}
                          </option>
                        ))}
                    </CustomSelect>
                  </label>
                </div>
                <div className="mech-author-actions">
                  <button
                    type="button"
                    className="ws-action-btn primary"
                    onClick={async () => {
                      const ok = await onAddPowertrainDevice({
                        type: newDevType,
                        name: newDevName.trim(),
                        inputName: newDevInput,
                        inputIndex: Number(newDevPort) || 1,
                        targetPartName: newDevTargetPart || engineBundle.ownerPart || null
                      });
                      if (ok) setShowAddDeviceForm(false);
                    }}
                  >
                    Insert Into JBeam
                  </button>
                  <button
                    type="button"
                    className="ws-action-btn"
                    onClick={() => setShowAddDeviceForm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Redesigned Generate Modular Powertrain Pack Wizard */}
            {showPackModal && onGeneratePowertrainPack && (
              <div className="mech-author-drawer mech-drawer-pack">
                <div className="mech-drawer-head">
                  <span className="mech-drawer-title">Generate Modular Powertrain Pack</span>
                  <div className="mech-preset-pills">
                    {[
                      {
                        label: 'RWD V8',
                        dt: 'RWD',
                        pt: 'combustion',
                        hp: '460',
                        rpm: '7200',
                        boost: 'none',
                        gears: '6'
                      },
                      {
                        label: 'FWD I4 Turbo',
                        dt: 'FWD',
                        pt: 'combustion',
                        hp: '240',
                        rpm: '6800',
                        boost: 'turbo',
                        gears: '6'
                      },
                      {
                        label: 'AWD Rally',
                        dt: 'AWD',
                        pt: 'combustion',
                        hp: '380',
                        rpm: '7800',
                        boost: 'turbo',
                        gears: '6'
                      },
                      {
                        label: 'AWD Electric',
                        dt: 'AWD',
                        pt: 'electric',
                        hp: '520',
                        rpm: '12000',
                        boost: 'none',
                        gears: '1'
                      }
                    ].map((tp) => (
                      <button
                        key={tp.label}
                        type="button"
                        className="mech-preset-pill"
                        onClick={() => {
                          setPackDrivetrain(tp.dt);
                          setPackPowerType(tp.pt);
                          setPackPeakHp(tp.hp);
                          setPackRedline(tp.rpm);
                          setPackBoost(tp.boost);
                          setPackGears(tp.gears);
                        }}
                      >
                        {tp.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mech-author-grid">
                  <label className="mech-author-field">
                    <span>Prefix / Vehicle ID</span>
                    <input
                      type="text"
                      className="mech-prop-input"
                      style={{ width: '100%', textAlign: 'left' }}
                      value={packVehicleId}
                      onChange={(e) => setPackVehicleId(e.target.value)}
                    />
                  </label>
                  <label className="mech-author-field">
                    <span>Drivetrain</span>
                    <CustomSelect value={packDrivetrain} onChange={(val) => setPackDrivetrain(val)}>
                      <option value="RWD">RWD</option>
                      <option value="FWD">FWD</option>
                      <option value="AWD">AWD</option>
                    </CustomSelect>
                  </label>
                  <label className="mech-author-field">
                    <span>Power Source</span>
                    <CustomSelect value={packPowerType} onChange={(val) => setPackPowerType(val)}>
                      <option value="combustion">Combustion Engine</option>
                      <option value="electric">Electric Motor</option>
                    </CustomSelect>
                  </label>
                  <label className="mech-author-field">
                    <span>Peak HP</span>
                    <input
                      type="number"
                      className="mech-prop-input"
                      value={packPeakHp}
                      onChange={(e) => setPackPeakHp(e.target.value)}
                    />
                  </label>
                  <label className="mech-author-field">
                    <span>Redline RPM</span>
                    <input
                      type="number"
                      className="mech-prop-input"
                      value={packRedline}
                      onChange={(e) => setPackRedline(e.target.value)}
                    />
                  </label>
                  <label className="mech-author-field">
                    <span>Forced Induction</span>
                    <CustomSelect value={packBoost} onChange={(val) => setPackBoost(val)}>
                      <option value="none">None (NA)</option>
                      <option value="turbo">Turbocharger</option>
                      <option value="supercharger">Supercharger</option>
                    </CustomSelect>
                  </label>
                  <label className="mech-author-field">
                    <span>Gears</span>
                    <input
                      type="number"
                      className="mech-prop-input"
                      min="3"
                      max="10"
                      value={packGears}
                      onChange={(e) => setPackGears(e.target.value)}
                    />
                  </label>
                </div>
                <div className="mech-author-actions">
                  <button
                    type="button"
                    className="ws-action-btn primary"
                    onClick={async () => {
                      const ok = await onGeneratePowertrainPack({
                        vehicleId: packVehicleId.trim() || 'custom',
                        drivetrain: packDrivetrain,
                        powerType: packPowerType,
                        peakHp: Number(packPeakHp) || 300,
                        redlineRpm: Number(packRedline) || 6800,
                        forcedInduction: packBoost,
                        gearCount: Number(packGears) || 6
                      });
                      if (ok) setShowPackModal(false);
                    }}
                  >
                    Create Powertrain .jbeam Files
                  </button>
                  <button
                    type="button"
                    className="ws-action-btn"
                    onClick={() => setShowPackModal(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {issues.length > 0 && (
              <div className="dock-flow-issues" style={{ marginBottom: 10 }}>
                {issues.map((iss, idx) => (
                  <span key={idx} className={`flow-issue-pill ${iss.severity}`}>
                    <WarningIcon size={11} />
                    <span>{iss.message}</span>
                  </span>
                ))}
              </div>
            )}

            {flowStages.length === 0 ? (
              <div className="dock-empty">
                No powertrain chain found in current scope. Switch scope to{' '}
                <strong>Assembled</strong> or open an engine/drivetrain JBeam file.
              </div>
            ) : (
              <div className="mech-flow-pipeline">
                {flowStages.map((stage, sIdx) => (
                  <React.Fragment key={stage.category}>
                    <div className={`mech-flow-stage-card cat-${stage.category}`}>
                      <div className="flow-stage-header">
                        <span className="flow-stage-title">{stage.title}</span>
                        <span className="flow-stage-count">{stage.devices.length}</span>
                      </div>
                      <div className="mech-flow-chips-grid">
                        {stage.devices.map((dev) => {
                          const isActive = selectedItem?.name === dev.name;
                          return (
                            <button
                              key={dev.name}
                              type="button"
                              className={`flow-device-chip cat-${dev.category} ${isActive ? 'active' : ''}`}
                              onClick={() => onSelectDevice?.(dev)}
                              title={`${dev.name} (${dev.type})${dev.inputName ? ` ← ${dev.inputName}:${dev.inputIndex ?? 1}` : ''}`}
                            >
                              <div className="flow-dev-top">
                                <span className="flow-dev-name">{dev.name}</span>
                                {dev.inputIndex > 1 && (
                                  <span className="flow-dev-port">P{dev.inputIndex}</span>
                                )}
                              </div>
                              <span className="flow-dev-meta">
                                {dev.type}
                                {dev.inputName ? ` ← ${dev.inputName}` : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {sIdx < flowStages.length - 1 && (
                      <div className="mech-flow-connector" aria-hidden="true">
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </section>

          {/* Interactive Dyno & Boost Chart */}
          <section className="mechanical-ws-card">
            <div className="mechanical-ws-card-header">
              <div className="mechanical-ws-card-title">
                <EngineIcon size={14} />
                <span>
                  Engine Dyno & Forced Induction ({engineBundle.engName}
                  {engineBundle.ownerPart ? ` · ${engineBundle.ownerPart}` : ''})
                </span>
              </div>
              {engineBundle.ownerPart && onRevealPartInCode && (
                <button
                  type="button"
                  className="mech-part-pill"
                  onClick={() => onRevealPartInCode(engineBundle.ownerPart, engineBundle.engName)}
                >
                  Reveal {engineBundle.ownerPart}
                </button>
              )}
            </div>
            {!engineBundle.isFallback ? (
              <PowertrainDynoInteractive
                targetParts={targetParts}
                gearboxRatios={gearboxInfo.ratios}
                finalDrive={gearboxInfo.finalDrive || 3.73}
                tireRadius={gearboxInfo.tireRadius || 0.33}
                onCommitTorquePoint={onCommitTorquePoint}
                onScaleTorqueLayer={onScaleTorqueLayer}
              />
            ) : (
              <div className="mech-flow-empty">
                No combustion engine or torque curve found in loaded parts (props, standalone
                chassis, or unlinked <code>vehicles/common</code> engine slot).
              </div>
            )}
          </section>

          {/* KPI Strip & Sawtooth Gearing Chart */}
          <section className="mechanical-ws-card">
            <div className="mechanical-ws-card-header">
              <div className="mechanical-ws-card-title">
                <span>
                  Drivetrain KPIs & Shift-Drop Sawtooth (
                  {gearboxInfo.isFallback ? 'No Gearbox' : gearboxInfo.name})
                </span>
              </div>
              <div className="mech-header-meta-group">
                <span className="mechanical-ws-card-sub">
                  {gearboxInfo.finalDrive > 0 ? `Final ${gearboxInfo.finalDrive}:1` : 'Final —'} ·{' '}
                  {gearboxInfo.tireRadius > 0
                    ? `Tire r=${gearboxInfo.tireRadius.toFixed(2)}m`
                    : 'Tire r=—'}
                </span>
                {onUpdateGearboxRatios && !gearboxInfo.isFallback && (
                  <button
                    type="button"
                    className={`ws-filter-chip ${showRatioEditor ? 'active' : ''}`}
                    onClick={() => {
                      setDraftRatiosText(gearboxInfo.ratios.join(', '));
                      setDraftFinalDrive(String(gearboxInfo.finalDrive));
                      setShowRatioEditor((prev) => !prev);
                    }}
                  >
                    Edit Ratios
                  </button>
                )}
              </div>
            </div>

            {showRatioEditor && onUpdateGearboxRatios && (
              <div className="mech-author-drawer mech-author-drawer-spaced">
                <div className="mech-author-grid">
                  <label className="mech-author-field" style={{ flex: '2 1 220px' }}>
                    <span>Forward Gear Ratios (comma-separated)</span>
                    <Input
                      type="text"
                      size="sm"
                      mono
                      className="mech-prop-input"
                      style={{ width: '100%', textAlign: 'left' }}
                      value={draftRatiosText}
                      onChange={(e) => setDraftRatiosText(e.target.value)}
                    />
                  </label>
                  <label className="mech-author-field">
                    <span>Final Drive</span>
                    <Input
                      type="number"
                      size="sm"
                      mono
                      step="0.01"
                      className="mech-prop-input"
                      value={draftFinalDrive}
                      onChange={(e) => setDraftFinalDrive(e.target.value)}
                    />
                  </label>
                </div>
                <div className="mech-author-actions">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      const ratios = draftRatiosText
                        .split(',')
                        .map((s) => Number(s.trim()))
                        .filter((n) => Number.isFinite(n) && n > 0);
                      const fd = Number(draftFinalDrive);
                      if (ratios.length > 0) {
                        const ok = await onUpdateGearboxRatios({
                          gearboxName: gearboxInfo.name,
                          partName: gearboxInfo.partName,
                          ratios,
                          finalDrive: Number.isFinite(fd) && fd > 0 ? fd : null
                        });
                        if (ok) setShowRatioEditor(false);
                      }
                    }}
                  >
                    Apply Gearing
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setShowRatioEditor(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="mech-kpi-strip">
              <div className="mech-kpi-card">
                <span className="mech-kpi-label">Power / Weight</span>
                <span className="mech-kpi-val">{hpPerTon > 0 ? `${hpPerTon} HP/t` : '—'}</span>
                <span className="mech-kpi-sub">
                  {kgPerHp > 0 ? `${kgPerHp} kg/HP` : `${massKg} kg`}
                </span>
              </div>
              <div className="mech-kpi-card">
                <span className="mech-kpi-label">1st Gear Wheel Torque</span>
                <span className="mech-kpi-val">
                  {peakWheelTorqueNm > 0 ? `${peakWheelTorqueNm.toLocaleString()} Nm` : '—'}
                </span>
                <span className="mech-kpi-sub">Before tire slip</span>
              </div>
              <div className="mech-kpi-card">
                <span className="mech-kpi-label">Peak Boost Pressure</span>
                <span className="mech-kpi-val">
                  {peakMetrics.peakBoostPsi > 0.1 ? `+${peakMetrics.peakBoostPsi} PSI` : 'NA'}
                </span>
                <span className="mech-kpi-sub">
                  {curves?.hasTurbo
                    ? 'Turbocharged'
                    : curves?.hasSupercharger
                      ? 'Supercharged'
                      : 'Naturally Aspirated'}
                </span>
              </div>
              <div className="mech-kpi-card">
                <span className="mech-kpi-label">Top Calculated Speed</span>
                <span className="mech-kpi-val">
                  {gearMetrics.length > 0
                    ? `${Math.round(gearMetrics[gearMetrics.length - 1].maxSpeedKmh)} km/h`
                    : '—'}
                </span>
                <span className="mech-kpi-sub">
                  {gearMetrics.length > 0
                    ? `${Math.round(gearMetrics[gearMetrics.length - 1].maxSpeedMph)} mph @ redline`
                    : ''}
                </span>
              </div>
            </div>

            {gearMetrics.length > 0 && (
              <svg
                viewBox="0 0 800 112"
                className="sawtooth-svg-canvas mech-sawtooth-svg-spaced"
                preserveAspectRatio="none"
              >
                <line x1="30" y1="88" x2="780" y2="88" stroke="#303846" />
                {(() => {
                  const maxSpeed = Math.max(120, ...gearMetrics.map((g) => g.maxSpeedKmh));
                  const maxRpm = gearboxInfo.maxRpm || 6500;
                  const toX = (spd) => (30 + (Math.max(0, spd) / maxSpeed) * 750).toFixed(1);
                  const toY = (rpm) => (88 - (Math.max(0, rpm) / maxRpm) * 72).toFixed(1);
                  return gearMetrics.map((g, i) => {
                    const prevSpeed = i === 0 ? 0 : gearMetrics[i - 1].maxSpeedKmh;
                    return (
                      <g key={g.gearIndex}>
                        {i > 0 && (
                          <line
                            x1={toX(prevSpeed)}
                            y1={toY(maxRpm)}
                            x2={toX(prevSpeed)}
                            y2={toY(g.landingRpm)}
                            stroke="rgba(148, 163, 184, 0.3)"
                            strokeDasharray="2 2"
                          />
                        )}
                        <line
                          x1={toX(prevSpeed)}
                          y1={toY(g.landingRpm)}
                          x2={toX(g.maxSpeedKmh)}
                          y2={toY(maxRpm)}
                          stroke="#38bdf8"
                          strokeWidth="2.2"
                        />
                        <text
                          x={toX(g.maxSpeedKmh)}
                          y="103"
                          fill="#94a3b8"
                          fontSize="9.5"
                          textAnchor="middle"
                        >
                          {g.label} ({Math.round(g.maxSpeedKmh)})
                        </text>
                      </g>
                    );
                  });
                })()}
              </svg>
            )}
          </section>

          {/* Editable Section Boxes */}
          <div className="mech-sections-grid">
            <MechanicalSectionBox
              title="Engine Parameters"
              sectionName={engineBundle.engName}
              sectionObj={engineBundle.eng}
              ownerPart={engineBundle.ownerPart}
              propSources={engineBundle.engPropSources}
              primaryKeys={ENGINE_PRIMARY_KEYS}
              onRevealPart={onRevealPartInCode}
              onCommitProp={onCommitSectionProperty}
            />
            {engineBundle.turbo && (
              <MechanicalSectionBox
                title="Turbocharger"
                sectionName={engineBundle.turboName}
                sectionObj={engineBundle.turbo}
                ownerPart={engineBundle.turboPart}
                propSources={engineBundle.turboPropSources}
                primaryKeys={TURBO_PRIMARY_KEYS}
                onRevealPart={onRevealPartInCode}
                onCommitProp={onCommitSectionProperty}
              />
            )}
            {engineBundle.sc && (
              <MechanicalSectionBox
                title="Supercharger"
                sectionName={engineBundle.scName}
                sectionObj={engineBundle.sc}
                ownerPart={engineBundle.scPart}
                propSources={engineBundle.scPropSources}
                primaryKeys={SC_PRIMARY_KEYS}
                onRevealPart={onRevealPartInCode}
                onCommitProp={onCommitSectionProperty}
              />
            )}
            {engineBundle.n2o && (
              <MechanicalSectionBox
                title="Nitrous Oxide"
                sectionName={engineBundle.n2oName}
                sectionObj={engineBundle.n2o}
                ownerPart={engineBundle.n2oPart}
                propSources={engineBundle.n2oPropSources}
                primaryKeys={N2O_PRIMARY_KEYS}
                onRevealPart={onRevealPartInCode}
                onCommitProp={onCommitSectionProperty}
              />
            )}
          </div>
        </div>
      )}

      {activeView === 'suspension' && (
        <div className="mechanical-ws-stack">
          <section className="mechanical-ws-card">
            <div className="mechanical-ws-card-header">
              <div className="mechanical-ws-card-title">
                <SlidersIcon size={14} />
                <span>Weight, Brake Bias & Ride Frequency Balance</span>
              </div>
            </div>
            <div className="dock-balance-grid">
              <div className="balance-card">
                <div className="balance-card-title">Weight Distribution</div>
                <div className="balance-card-value">
                  {balance.frontWeightPct ?? 50}% F / {balance.rearWeightPct ?? 50}% R
                </div>
                <div className="mech-split-bar" aria-hidden="true">
                  <div
                    className="mech-split-front"
                    style={{ width: `${balance.frontWeightPct ?? 50}%` }}
                  />
                  <div
                    className="mech-split-rear"
                    style={{ width: `${balance.rearWeightPct ?? 50}%` }}
                  />
                </div>
                <div className="balance-card-sub">
                  Total Node Mass: {balance.totalMassKg || 0} kg
                </div>
              </div>
              <div className="balance-card">
                <div className="balance-card-title">Brake Bias</div>
                <div className="balance-card-value">
                  {balance.frontBrakePct !== null && balance.frontBrakePct !== undefined
                    ? `${balance.frontBrakePct}% F / ${balance.rearBrakePct}% R`
                    : 'No Brake Torque'}
                </div>
                {balance.frontBrakePct !== null && balance.frontBrakePct !== undefined && (
                  <div className="mech-split-bar" aria-hidden="true">
                    <div
                      className="mech-split-front brake"
                      style={{ width: `${balance.frontBrakePct}%` }}
                    />
                    <div
                      className="mech-split-rear brake"
                      style={{ width: `${balance.rearBrakePct}%` }}
                    />
                  </div>
                )}
                <div className="balance-card-sub">From pressureWheels brakeTorque</div>
              </div>
              <div className="balance-card">
                <div className="balance-card-title">Front Ride Freq / Damping</div>
                <div className="balance-card-value">
                  {balance.frontDynamics
                    ? `${balance.frontDynamics.freqHz} Hz · ζ ${balance.frontDynamics.dampingRatio}`
                    : '—'}
                </div>
                <div className="balance-card-sub">
                  {balance.frontDynamics
                    ? `Avg K: ${balance.frontDynamics.springRate.toLocaleString()} N/m`
                    : 'No front |BOUNDED springs'}
                </div>
              </div>
              <div className="balance-card">
                <div className="balance-card-title">Rear Ride Freq / Damping</div>
                <div className="balance-card-value">
                  {balance.rearDynamics
                    ? `${balance.rearDynamics.freqHz} Hz · ζ ${balance.rearDynamics.dampingRatio}`
                    : '—'}
                </div>
                <div className="balance-card-sub">
                  {balance.rearDynamics
                    ? `Avg K: ${balance.rearDynamics.springRate.toLocaleString()} N/m`
                    : 'No rear |BOUNDED springs'}
                </div>
              </div>
            </div>
          </section>

          {/* Card 2: Suspension Kinematics Inspection (Live Simulation moved to Systems workspace) */}
          <section className="mechanical-ws-card">
            <div className="mechanical-ws-card-header">
              <div className="mechanical-ws-card-title">
                <ShaftIcon size={14} />
                <span>Suspension Kinematics Inspection</span>
              </div>
              <div className="mech-sim-controls">
                <Button
                  variant="secondary"
                  size="sm"
                  className="hydro-center-btn"
                  onClick={() => handleKinematicsChange({ steering: 0, compression: 0, roll: 0 })}
                >
                  Reset
                </Button>
                {!has3DXrayVisible && onOpenXrayCompanion && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mech-cta-btn mech-cta-device"
                    onClick={onOpenXrayCompanion}
                  >
                    Open 3D &amp; Code
                  </Button>
                )}
              </div>
            </div>

            <div className="hydro-slider-panel">
              <div className="hydro-control-group">
                <div className="hydro-control-head">
                  <span className="slider-label">Steering Lock</span>
                  <div className="hydro-control-head-right">
                    <span className="limit-tag">{(steeringVal * 100).toFixed(0)}%</span>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="hydro-center-btn"
                      onClick={() => handleKinematicsChange({ steering: 0 })}
                    >
                      Center
                    </Button>
                  </div>
                </div>
                <div className="hydro-slider-track">
                  <span className="limit-tag">Left (-100%)</span>
                  <RangeSlider
                    min={-1.0}
                    max={1.0}
                    step={0.02}
                    value={steeringVal}
                    onChange={(val) => handleKinematicsChange({ steering: val })}
                    ariaLabel="Steering Lock"
                  />
                  <span className="limit-tag">Right (+100%)</span>
                </div>
              </div>

              <div className="hydro-control-group">
                <div className="hydro-control-head">
                  <span className="slider-label">Heave / Suspension Travel</span>
                  <span className="limit-tag">{(compressionVal * 100).toFixed(1)} cm</span>
                </div>
                <div className="hydro-slider-track">
                  <span className="limit-tag">Droop (-12cm)</span>
                  <RangeSlider
                    min={-0.12}
                    max={0.12}
                    step={0.005}
                    value={compressionVal}
                    onChange={(val) => handleKinematicsChange({ compression: val })}
                    ariaLabel="Heave / Suspension Travel"
                  />
                  <span className="limit-tag">Bump (+12cm)</span>
                </div>
              </div>

              <div className="hydro-control-group">
                <div className="hydro-control-head">
                  <span className="slider-label">Cornering Roll Angle</span>
                  <span className="limit-tag">{(rollVal * 100).toFixed(1)} cm</span>
                </div>
                <div className="hydro-slider-track">
                  <span className="limit-tag">Left Roll (-8cm)</span>
                  <RangeSlider
                    min={-0.08}
                    max={0.08}
                    step={0.004}
                    value={rollVal}
                    onChange={(val) => handleKinematicsChange({ roll: val })}
                    ariaLabel="Cornering Roll Angle"
                  />
                  <span className="limit-tag">Right Roll (+8cm)</span>
                </div>
              </div>
            </div>
          </section>

          {/* Card 3: Dedicated Suspension Elements & Mounts Authoring */}
          {onAddMechanicalAnchor && (
            <section className="mechanical-ws-card">
              <div className="mechanical-ws-card-header">
                <div className="mechanical-ws-card-title">
                  <SlidersIcon size={14} />
                  <span>Suspension Elements &amp; Mounts</span>
                </div>
                <button
                  type="button"
                  className={`mech-cta-btn mech-cta-device ${showAnchorCreator ? 'active' : ''}`}
                  onClick={() => setShowAnchorCreator((prev) => !prev)}
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <line x1="12" y1="8" x2="12" y2="16" />
                    <line x1="8" y1="12" x2="16" y2="12" />
                  </svg>
                  <span>{showAnchorCreator ? 'Hide Builder' : 'Add Hydro / Shock / Mount'}</span>
                </button>
              </div>
              {!showAnchorCreator ? (
                <div className="mech-flow-empty mech-anchor-empty-row">
                  <span>
                    Anchor new <code>|HYDRO</code> steering cylinders, <code>|BOUNDED</code>{' '}
                    coilovers/shocks, or engine mounts directly between two 3D nodes.
                  </span>
                </div>
              ) : (
                <div className="mech-author-drawer mech-author-drawer-flush">
                  <div className="mech-drawer-head">
                    <span className="mech-drawer-title">Anchor Beam / Hydro Into Part</span>
                    <div className="mech-preset-pills">
                      {[
                        { label: 'Steering Hydro', kind: 'hydro', factor: '0.14' },
                        {
                          label: 'Coilover / Shock',
                          kind: 'bounded',
                          spring: '150000',
                          damp: '1200'
                        },
                        { label: 'Engine Mount', kind: 'mount', spring: '850000', damp: '1800' }
                      ].map((pre) => (
                        <button
                          key={pre.label}
                          type="button"
                          className="mech-preset-pill"
                          onClick={() => {
                            setAnchorKind(pre.kind);
                            if (pre.factor) setAnchorFactor(pre.factor);
                            if (pre.spring) setAnchorSpring(pre.spring);
                            if (pre.damp) setAnchorDamp(pre.damp);
                          }}
                        >
                          {pre.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mech-author-grid">
                    <label className="mech-author-field">
                      <span>Element Type</span>
                      <CustomSelect value={anchorKind} onChange={(val) => setAnchorKind(val)}>
                        <option value="hydro">Steering Hydro (|HYDRO)</option>
                        <option value="bounded">Bounded Shock / Spring (|BOUNDED)</option>
                        <option value="mount">Engine / Trans Mount</option>
                      </CustomSelect>
                    </label>
                    <label className="mech-author-field">
                      <span>Node 1</span>
                      <input
                        type="text"
                        className="mech-prop-input"
                        value={anchorId1}
                        onChange={(e) => setAnchorId1(e.target.value)}
                        placeholder="e.g. fh6l"
                      />
                    </label>
                    <label className="mech-author-field">
                      <span>Node 2</span>
                      <input
                        type="text"
                        className="mech-prop-input"
                        value={anchorId2}
                        onChange={(e) => setAnchorId2(e.target.value)}
                        placeholder="e.g. fx5l"
                      />
                    </label>
                    {anchorKind === 'hydro' ? (
                      <label className="mech-author-field">
                        <span>Factor</span>
                        <input
                          type="number"
                          step="0.01"
                          className="mech-prop-input"
                          value={anchorFactor}
                          onChange={(e) => setAnchorFactor(e.target.value)}
                        />
                      </label>
                    ) : (
                      <>
                        <label className="mech-author-field">
                          <span>Spring (N/m)</span>
                          <input
                            type="number"
                            className="mech-prop-input"
                            value={anchorSpring}
                            onChange={(e) => setAnchorSpring(e.target.value)}
                          />
                        </label>
                        <label className="mech-author-field">
                          <span>Damp</span>
                          <input
                            type="number"
                            className="mech-prop-input"
                            value={anchorDamp}
                            onChange={(e) => setAnchorDamp(e.target.value)}
                          />
                        </label>
                      </>
                    )}
                  </div>
                  <div className="mech-author-actions">
                    {onTogglePickMode && (
                      <button
                        type="button"
                        className={`ws-action-btn ${pickMode?.active ? 'primary' : ''}`}
                        onClick={() => onTogglePickMode(!pickMode?.active)}
                      >
                        {pickMode?.active ? 'Picking Nodes in 3D...' : 'Pick 2 Nodes in 3D'}
                      </button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        if (!anchorId1.trim() || !anchorId2.trim()) return;
                        const ok = await onAddMechanicalAnchor({
                          kind: anchorKind,
                          id1: anchorId1.trim(),
                          id2: anchorId2.trim(),
                          beamSpring: Number(anchorSpring) || 150000,
                          beamDamp: Number(anchorDamp) || 1200,
                          factor: Number(anchorFactor) || 0.14
                        });
                        if (ok) {
                          setShowAnchorCreator(false);
                          onTogglePickMode?.(false);
                        }
                      }}
                    >
                      Insert Into Part
                    </Button>
                  </div>
                </div>
              )}
            </section>
          )}

          <section className="mechanical-ws-card">
            <div className="mechanical-ws-card-header">
              <div className="mechanical-ws-card-title">
                <span>Suspension Kinematics Solver</span>
              </div>
            </div>
            <SuspensionKinematicsPanel targetParts={targetParts} />
          </section>
        </div>
      )}
    </div>
  );
}

export function MechanicalCompanionHeader({ companionTab = 'split', onChangeCompanionTab }) {
  return (
    <div className="mech-companion-header">
      <div className="mech-companion-tabs" role="tablist" aria-label="Mechanical companion dock">
        <button
          type="button"
          role="tab"
          aria-selected={companionTab === 'inspector'}
          className={`assembly-ws-studio-tab ${companionTab === 'inspector' ? 'active' : ''}`}
          onClick={() => onChangeCompanionTab?.('inspector')}
        >
          <InspectorIcon size={12} />
          <span>Inspector</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={companionTab === 'split'}
          className={`assembly-ws-studio-tab ${companionTab === 'split' ? 'active' : ''}`}
          onClick={() => onChangeCompanionTab?.('split')}
        >
          <CubeIcon size={12} />
          <CodeIcon size={12} />
          <span>3D &amp; Code</span>
        </button>
      </div>
    </div>
  );
}

export function MechanicalRightInspector({
  selectedCategory,
  selectedItem,
  allDevices = [],
  onFocus3D,
  onJumpToCode,
  onIsolateMesh,
  onUpdateBeamProperties,
  onCommitSectionProperty,
  onConnectDevice,
  onRemoveDevice,
  onDeselect
}) {
  return (
    <div className="mechanical-ws-right-pane">
      <MechanicalInspector
        selectedCategory={selectedCategory}
        selectedItem={selectedItem}
        allDevices={allDevices}
        panelHeight="100%"
        onFocus3D={onFocus3D}
        onJumpToCode={onJumpToCode}
        onIsolateMesh={onIsolateMesh}
        onUpdateBeamProperties={onUpdateBeamProperties}
        onCommitSectionProperty={onCommitSectionProperty}
        onConnectDevice={onConnectDevice}
        onRemoveDevice={onRemoveDevice}
        onDeselect={onDeselect}
      />
    </div>
  );
}
