import React, { useMemo, useRef, useState } from 'react';
import { Button, CustomSelect, Input } from '../../components/ui';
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
          {curves?.isElectric && <span className="ws-metric-chip highlight">Electric Motor</span>}
          {engineBundle.isFallback && (
            <span className="ws-metric-chip warn">No engine loaded (preview curve)</span>
          )}
        </div>

        <div className="dyno-unit-switch" role="group" aria-label="Power unit">
          {['HP', 'kW', 'PS'].map((u) => (
            <Button
              key={u}
              variant="ghost"
              size="sm"
              active={powerUnit === u}
              aria-pressed={powerUnit === u}
              onClick={() => setPowerUnit(u)}
              className={`ws-filter-chip ${powerUnit === u ? 'active' : ''}`}
            >
              {u}
            </Button>
          ))}
        </div>
      </div>

      {/* Main Layout: SVG Dyno Chart + Layer Scale & Gear Speeds */}
      <div className="dyno-main-grid">
        <div className="dyno-subcard dyno-chart-card">
          <div className="dyno-chart-legend-row">
            <span>
              {hoverReadout ? (
                <strong className="dyno-legend-readout">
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
            <defs>
              <linearGradient id="dynoTqGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id="dynoPwrGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
              </linearGradient>
            </defs>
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
            {/* Final Torque Area + Line */}
            {curves &&
              (() => {
                const tqPts = samplePath(curves.final);
                if (!tqPts) return null;
                const baseLineY = (H - padB).toFixed(1);
                return (
                  <>
                    <polygon
                      fill="url(#dynoTqGrad)"
                      points={`${padL},${baseLineY} ${tqPts} ${toX(maxRpm).toFixed(1)},${baseLineY}`}
                    />
                    <polyline fill="none" stroke="#38bdf8" strokeWidth="2.4" points={tqPts} />
                  </>
                );
              })()}
            {/* Power Area + Line */}
            {curves &&
              (() => {
                const pwrPts = samplePath(curves.final, powerFn);
                if (!pwrPts) return null;
                const baseLineY = (H - padB).toFixed(1);
                return (
                  <>
                    <polygon
                      fill="url(#dynoPwrGrad)"
                      points={`${padL},${baseLineY} ${pwrPts} ${toX(maxRpm).toFixed(1)},${baseLineY}`}
                    />
                    <polyline fill="none" stroke="#f97316" strokeWidth="2.2" points={pwrPts} />
                  </>
                );
              })()}
            {/* Peak Markers */}
            {curves && peakTq > 0 && (
              <circle
                cx={toX(peakTqRpm)}
                cy={toY(peakTq)}
                r="4"
                fill="#38bdf8"
                stroke="#0f172a"
                strokeWidth="1.5"
              />
            )}
            {curves && peakPwr > 0 && (
              <circle
                cx={toX(peakPwrRpm)}
                cy={toY(peakPwr)}
                r="4"
                fill="#f97316"
                stroke="#0f172a"
                strokeWidth="1.5"
              />
            )}
            {/* Interactive Hover Crosshair */}
            {hoverReadout && (
              <g pointerEvents="none">
                <line
                  x1={toX(hoverReadout.rpm)}
                  y1={padT}
                  x2={toX(hoverReadout.rpm)}
                  y2={H - padB}
                  stroke="rgba(226, 232, 240, 0.35)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={toX(hoverReadout.rpm)}
                  cy={toY(hoverReadout.tq)}
                  r="4.5"
                  fill="#38bdf8"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <circle
                  cx={toX(hoverReadout.rpm)}
                  cy={toY(hoverReadout.pwr)}
                  r="4.5"
                  fill="#f97316"
                  stroke="#ffffff"
                  strokeWidth="1.5"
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
                <Input
                  type="number"
                  size="sm"
                  placeholder="Target"
                  value={targetPeakValue}
                  onChange={(e) => setTargetPeakValue(e.target.value)}
                  className="dyno-input"
                  aria-label="Target peak value"
                />
                <Button variant="primary" size="sm" onClick={handleSolveAndScale}>
                  Scale
                </Button>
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
