import React, { useMemo, useRef, useState } from 'react';
import CustomSelect from '../../components/CustomSelect.jsx';
import {
  computeEngineCurves,
  peakOfCurve,
  kW,
  HP,
  PS,
  resolveMechanicalEngineBundle,
  calculateGearboxMetrics,
  solveTorqueLayerScale
} from '../powertrain/powertrainCurves.js';

const LAYER_OPTIONS = [
  { key: 'torque', label: 'Base Torque (Nm)' },
  { key: 'torqueModMult', label: 'Multiplier (×)' },
  { key: 'torqueModIntake', label: 'Intake (Nm)' },
  { key: 'torqueModExhaust', label: 'Exhaust (Nm)' }
];

export function PowertrainDynoInteractive({
  targetParts,
  gearboxRatios = [],
  finalDrive = 3.73,
  tireRadius = 0.33,
  ghostCurves = [], // Optional Array<{ label, final }> for .pc config comparison
  onCommitTorquePoint = null,
  onScaleTorqueLayer = null
}) {
  const [powerUnit, setPowerUnit] = useState('HP'); // 'HP' | 'kW' | 'PS'
  const [selectedLayer, setSelectedLayer] = useState('torque');
  const [targetPeakValue, setTargetPeakValue] = useState('');
  const [targetMetric, setTargetMetric] = useState('power'); // 'power' | 'torque'
  const [dragState, setDragState] = useState(null); // { idx, rpm, torque }
  const [hoverRpm, setHoverRpm] = useState(null);
  const svgRef = useRef(null);

  const engineBundle = useMemo(() => resolveMechanicalEngineBundle(targetParts), [targetParts]);

  // Apply live drag preview if active
  const effectiveEng = useMemo(() => {
    if (!dragState || !engineBundle.eng) return engineBundle.eng;
    const rawT = engineBundle.eng.torque;
    const rows = Array.isArray(rawT)
      ? rawT
      : Object.keys(rawT)
          .filter((k) => k !== '__meta' && !isNaN(Number(k)))
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => rawT[k]);
    const hasHead = rows[0] && (typeof rows[0][0] === 'string' || typeof rows[0]['0'] === 'string');
    const offset = hasHead ? 1 : 0;
    const cloned = rows.map((r, ri) => {
      const arr = Array.isArray(r) ? [...r] : [r[0] ?? r['0'], r[1] ?? r['1']];
      if (ri - offset === dragState.idx) {
        arr[0] = dragState.rpm;
        arr[1] = dragState.torque;
      }
      return arr;
    });
    return { ...engineBundle.eng, torque: cloned };
  }, [engineBundle.eng, dragState]);

  const curves = useMemo(() => {
    return computeEngineCurves(effectiveEng, engineBundle.turbo, engineBundle.sc, engineBundle.n2o);
  }, [effectiveEng, engineBundle]);

  const powerFn = (tq, rpm) => {
    const kw = kW(tq, rpm);
    if (powerUnit === 'kW') return kw;
    if (powerUnit === 'PS') return PS(kw);
    return HP(kw);
  };

  const [peakTq, peakTqRpm] = curves ? peakOfCurve(curves.final) : [0, 0];
  const [peakPwr, peakPwrRpm] = curves ? peakOfCurve(curves.final, powerFn) : [0, 0];
  const [peakBoost] = curves?.boostPSI ? peakOfCurve(curves.boostPSI) : [0, 0];

  // Chart geometry
  const W = 620,
    H = 228;
  const padL = 44,
    padR = curves?.boostPSI ? 44 : 20,
    padT = 18,
    padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxRpm = Math.max(2000, curves?.maxRPM || 7000);

  let maxGhostTq = 0;
  for (const g of ghostCurves || []) {
    const [gt] = peakOfCurve(g.final);
    if (gt > maxGhostTq) maxGhostTq = gt;
  }
  const maxY = Math.max(100, Math.ceil(Math.max(peakTq, peakPwr, maxGhostTq, 200) / 50) * 50);
  const maxBoost = Math.max(5, Math.ceil(peakBoost / 5) * 5);

  const toX = (rpm) => padL + (Math.max(0, Math.min(maxRpm, rpm)) / maxRpm) * plotW;
  const toY = (val) => padT + plotH - (Math.max(0, Math.min(maxY, val)) / maxY) * plotH;
  const toYBoost = (psi) =>
    padT + plotH - (Math.max(0, Math.min(maxBoost, psi)) / maxBoost) * plotH;

  const samplePath = (arr, transform = (v) => v, yMap = toY) => {
    if (!arr) return '';
    const pts = [];
    const step = Math.max(20, Math.floor(arr.length / 140));
    for (let r = 0; r < arr.length; r += step) {
      if (Number.isNaN(arr[r])) continue;
      pts.push(`${toX(r).toFixed(1)},${yMap(transform(arr[r], r)).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const handlePointPointerDown = (e, idx, rpm, tq) => {
    if (!onCommitTorquePoint) return;
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;

    const updateFromClient = (clientX, clientY) => {
      const rect = svg.getBoundingClientRect();
      const sx = ((clientX - rect.left) / rect.width) * W;
      const sy = ((clientY - rect.top) / rect.height) * H;
      const nextRpm =
        idx === 0
          ? rpm
          : Math.max(0, Math.min(maxRpm, Math.round((((sx - padL) / plotW) * maxRpm) / 50) * 50));
      const nextTq = Math.max(0, Math.min(maxY, Math.round(((padT + plotH - sy) / plotH) * maxY)));
      const next = { idx, rpm: nextRpm, torque: nextTq };
      setDragState(next);
      return next;
    };

    let latest = { idx, rpm, torque: tq };
    setDragState(latest);

    const onMove = (me) => {
      latest = updateFromClient(me.clientX, me.clientY);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDragState(null);
      if (latest) {
        onCommitTorquePoint(
          engineBundle.ownerPart,
          engineBundle.engName,
          'torque',
          latest.idx,
          latest.rpm,
          latest.torque
        );
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSolveAndScale = () => {
    const target = Number(targetPeakValue);
    if (!Number.isFinite(target) || target <= 0 || !onScaleTorqueLayer) return;
    const metric = targetMetric === 'torque' ? (v) => v : powerFn;
    const scale = solveTorqueLayerScale(
      engineBundle.eng,
      engineBundle.turbo,
      engineBundle.sc,
      engineBundle.n2o,
      selectedLayer,
      target,
      metric
    );
    if (scale !== null && Number.isFinite(scale)) {
      onScaleTorqueLayer(engineBundle.ownerPart, engineBundle.engName, selectedLayer, scale);
    }
  };

  const handleSvgPointerMove = (e) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    const rpm = Math.round(((sx - padL) / plotW) * maxRpm);
    if (rpm >= 0 && rpm <= maxRpm) {
      setHoverRpm(rpm);
    } else {
      setHoverRpm(null);
    }
  };

  const hoverReadout = useMemo(() => {
    if (hoverRpm === null || !curves?.final) return null;
    const idx = Math.min(curves.final.length - 1, Math.max(0, hoverRpm));
    const tq = curves.final[idx];
    if (!Number.isFinite(tq)) return null;
    const pwr = powerFn(tq, idx);
    const psi = curves.boostPSI ? curves.boostPSI[idx] : null;
    return { rpm: idx, tq, pwr, psi };
  }, [hoverRpm, curves, powerUnit]);

  const availableLayers = LAYER_OPTIONS.filter((l) => Boolean(engineBundle.eng?.[l.key]));
  const gearRows = useMemo(
    () =>
      calculateGearboxMetrics(
        gearboxRatios,
        finalDrive,
        maxRpm,
        tireRadius,
        engineBundle.eng?.idleRPM || 800
      ),
    [gearboxRatios, finalDrive, maxRpm, tireRadius, engineBundle.eng?.idleRPM]
  );

  return (
    <div className="dyno-interactive-root">
      {/* Top Toolbar */}
      <div className="dyno-toolbar-row">
        <div className="dyno-badges-row">
          <span className="ws-metric-chip highlight">
            Peak Power:{' '}
            <strong>
              {Math.round(peakPwr)} {powerUnit}
            </strong>{' '}
            @ {peakPwrRpm} RPM
          </span>
          <span className="ws-metric-chip">
            Peak Torque: <strong>{Math.round(peakTq)} Nm</strong> @ {peakTqRpm} RPM
          </span>
          {peakBoost > 0.1 && (
            <span className="ws-metric-chip">
              Boost: <strong>+{peakBoost.toFixed(1)} PSI</strong>
            </span>
          )}
          {curves?.hasTurbo && <span className="ws-metric-chip">Turbo</span>}
          {curves?.hasSupercharger && <span className="ws-metric-chip">Supercharger</span>}
          {curves?.hasNitrous && <span className="ws-metric-chip">N2O</span>}
          {engineBundle.isFallback && (
            <span className="ws-metric-chip warn">No engine loaded (preview curve)</span>
          )}
        </div>

        <div className="dyno-unit-switch">
          {['HP', 'kW', 'PS'].map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setPowerUnit(u)}
              className={`ws-filter-chip ${powerUnit === u ? 'active' : ''}`}
            >
              {u}
            </button>
          ))}
        </div>
      </div>

      {/* Main Layout: SVG Dyno Chart + Layer Scale & Gear Speeds */}
      <div className="dyno-main-grid">
        <div className="dyno-subcard dyno-chart-card">
          <div className="dyno-chart-legend-row">
            <span>
              {hoverReadout ? (
                <strong style={{ color: '#e2e8f0' }}>
                  {hoverReadout.rpm} RPM · {Math.round(hoverReadout.tq)} Nm ·{' '}
                  {Math.round(hoverReadout.pwr)} {powerUnit}
                  {hoverReadout.psi !== null && hoverReadout.psi > 0.05
                    ? ` · +${hoverReadout.psi.toFixed(1)} PSI`
                    : ''}
                </strong>
              ) : onCommitTorquePoint ? (
                'Hover for RPM readout · Drag points to edit .jbeam'
              ) : (
                'Engine Dyno Curves'
              )}
            </span>
            <span className="dyno-legend-keys">
              <span style={{ color: '#38bdf8' }}>— Final Nm</span>
              <span style={{ color: '#94a3b8' }}>-- NA Nm</span>
              <span style={{ color: '#f97316' }}>— {powerUnit}</span>
              {curves?.boostPSI && <span style={{ color: '#34d399' }}>-- PSI</span>}
            </span>
          </div>

          <svg
            ref={svgRef}
            width="100%"
            viewBox={`0 0 ${W} ${H}`}
            className="dyno-svg"
            onPointerMove={handleSvgPointerMove}
            onPointerLeave={() => setHoverRpm(null)}
          >
            {[0.25, 0.5, 0.75, 1].map((frac) => {
              const yVal = frac * maxY;
              const y = toY(yVal);
              return (
                <g key={frac}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} className="dyno-grid-line" />
                  <text x={padL - 6} y={y + 3} textAnchor="end" className="dyno-axis-text">
                    {Math.round(yVal)}
                  </text>
                  {curves?.boostPSI && (
                    <text x={W - padR + 6} y={y + 3} textAnchor="start" className="dyno-axis-boost">
                      +{(frac * maxBoost).toFixed(0)}
                    </text>
                  )}
                </g>
              );
            })}
            <line x1={padL} y1={padT} x2={padL} y2={H - padB} className="dyno-axis-line" />
            <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} className="dyno-axis-line" />
            <text x={padL} y={H - 7} className="dyno-axis-text">
              0 RPM
            </text>
            <text x={padL + plotW * 0.5} y={H - 7} textAnchor="middle" className="dyno-axis-text">
              {Math.round(maxRpm * 0.5)} RPM
            </text>
            <text x={W - padR} y={H - 7} textAnchor="end" className="dyno-axis-text">
              {Math.round(maxRpm)} RPM
            </text>
            {curves?.boostPSI && (
              <text x={W - padR + 6} y={padT - 5} className="dyno-axis-boost">
                PSI
              </text>
            )}

            {/* Comparison Ghost Curves */}
            {(ghostCurves || []).map((g, gi) => (
              <polyline
                key={`ghost-${gi}`}
                fill="none"
                stroke="rgba(148, 163, 184, 0.36)"
                strokeWidth="1.4"
                strokeDasharray="3 3"
                points={samplePath(g.final)}
              />
            ))}

            {/* Base Table */}
            {curves && (
              <polyline
                fill="none"
                stroke="rgba(148, 163, 184, 0.35)"
                strokeWidth="1"
                points={samplePath(curves.table)}
              />
            )}
            {/* NA Curve (dashed) */}
            {curves && (
              <polyline
                fill="none"
                stroke="#94a3b8"
                strokeWidth="1.4"
                strokeDasharray="4 3"
                points={samplePath(curves.na)}
              />
            )}
            {/* Boost PSI Curve */}
            {curves?.boostPSI && (
              <polyline
                fill="none"
                stroke="#34d399"
                strokeWidth="1.5"
                strokeDasharray="5 3"
                points={samplePath(curves.boostPSI, (v) => v, toYBoost)}
              />
            )}
            {/* Final Torque */}
            {curves && (
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.3"
                points={samplePath(curves.final)}
              />
            )}
            {/* Power Curve */}
            {curves && (
              <polyline
                fill="none"
                stroke="#f97316"
                strokeWidth="2"
                points={samplePath(curves.final, powerFn)}
              />
            )}

            {/* Hover Crosshair */}
            {hoverReadout && (
              <g>
                <line
                  x1={toX(hoverReadout.rpm)}
                  y1={padT}
                  x2={toX(hoverReadout.rpm)}
                  y2={H - padB}
                  stroke="rgba(226, 232, 240, 0.35)"
                  strokeWidth="1"
                  strokeDasharray="3 2"
                />
                <circle
                  cx={toX(hoverReadout.rpm)}
                  cy={toY(hoverReadout.tq)}
                  r="3.5"
                  fill="#38bdf8"
                />
                <circle
                  cx={toX(hoverReadout.rpm)}
                  cy={toY(hoverReadout.pwr)}
                  r="3.5"
                  fill="#f97316"
                />
              </g>
            )}

            {/* Draggable Base Torque Points */}
            {curves?.basePts.map(([rpm, tq], idx) => (
              <circle
                key={idx}
                cx={toX(rpm)}
                cy={toY(tq)}
                r={dragState?.idx === idx ? 5.5 : 4}
                fill={dragState?.idx === idx ? '#fde047' : '#38bdf8'}
                stroke="#11141a"
                strokeWidth="1.5"
                style={{
                  cursor: onCommitTorquePoint && !engineBundle.isFallback ? 'grab' : 'default'
                }}
                onPointerDown={(e) =>
                  !engineBundle.isFallback && handlePointPointerDown(e, idx, rpm, tq)
                }
              >
                <title>{`${rpm} RPM · ${tq} Nm`}</title>
              </circle>
            ))}
          </svg>
        </div>

        <div className="dyno-side-column">
          {/* Target Peak Solver */}
          {availableLayers.length > 0 && onScaleTorqueLayer && !engineBundle.isFallback && (
            <div className="dyno-subcard">
              <div className="dyno-subcard-title">Target Peak Layer Scaler</div>
              <div className="dyno-scaler-row">
                <CustomSelect
                  value={selectedLayer}
                  onChange={(val) => setSelectedLayer(val)}
                  style={{ flex: '1 1 110px' }}
                >
                  {availableLayers.map((l) => (
                    <option key={l.key} value={l.key}>
                      {l.label}
                    </option>
                  ))}
                </CustomSelect>
                <CustomSelect value={targetMetric} onChange={(val) => setTargetMetric(val)} compact>
                  <option value="power">Peak {powerUnit}</option>
                  <option value="torque">Peak Nm</option>
                </CustomSelect>
                <input
                  type="number"
                  placeholder="Target"
                  value={targetPeakValue}
                  onChange={(e) => setTargetPeakValue(e.target.value)}
                  className="dyno-input"
                />
                <button
                  type="button"
                  onClick={handleSolveAndScale}
                  className="ws-action-btn primary"
                >
                  Scale
                </button>
              </div>
            </div>
          )}

          {/* Gearbox Speeds & Upshift RPM Drop Table */}
          <div className="dyno-subcard dyno-gears-card">
            <div className="dyno-subcard-title">
              Gear Ratios, Top Speeds & Shift Drop ({finalDrive}:1 · r={tireRadius.toFixed(2)} m)
            </div>
            <div className="dyno-gears-scroll">
              <table className="dyno-table">
                <thead>
                  <tr>
                    <th>Gear</th>
                    <th>Ratio</th>
                    <th>Redline Speed</th>
                    <th>Upshift Drop</th>
                  </tr>
                </thead>
                <tbody>
                  {gearRows.map((row) => (
                    <tr key={row.gearIndex}>
                      <td className="mono bold">{row.label}</td>
                      <td className="mono">{row.ratio.toFixed(2)}</td>
                      <td>
                        {row.maxSpeedKmh.toFixed(0)} km/h{' '}
                        <span className="muted">({row.maxSpeedMph.toFixed(0)} mph)</span>
                      </td>
                      <td className="mono muted">
                        {row.rpmDrop > 0 ? `-${row.rpmDrop} RPM` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
