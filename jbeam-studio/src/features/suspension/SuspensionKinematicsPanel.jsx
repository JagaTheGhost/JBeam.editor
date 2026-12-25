import React, { useMemo, useState } from 'react';
import { Button, Input, ValidationBanner } from '../../components/ui';
import { analyzeSuspensionKinematics, DEFAULT_SUSP_OPTIONS } from './suspensionSolver.js';

const fmt = (v, d = 2, unit = '') =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}${unit}`;

function MiniLineChart({ title, x, series, xUnit = '', yUnit = '' }) {
  const width = 280;
  const height = 115;
  const padL = 36,
    padR = 10,
    padT = 14,
    padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { minX, maxX, minY, maxY } = useMemo(() => {
    let mnX = Infinity,
      mxX = -Infinity,
      mnY = Infinity,
      mxY = -Infinity;
    for (const vx of x || []) {
      if (Number.isFinite(vx)) {
        if (vx < mnX) mnX = vx;
        if (vx > mxX) mxX = vx;
      }
    }
    for (const s of series || []) {
      for (const vy of s.values || []) {
        if (Number.isFinite(vy)) {
          if (vy < mnY) mnY = vy;
          if (vy > mxY) mxY = vy;
        }
      }
    }
    if (!Number.isFinite(mnX)) {
      mnX = -1;
      mxX = 1;
    }
    if (!Number.isFinite(mnY)) {
      mnY = -1;
      mxY = 1;
    }
    if (Math.abs(mxY - mnY) < 1e-5) {
      mnY -= 1;
      mxY += 1;
    }
    if (Math.abs(mxX - mnX) < 1e-5) {
      mnX -= 1;
      mxX += 1;
    }
    return { minX: mnX, maxX: mxX, minY: mnY, maxY: mxY };
  }, [x, series]);

  const toX = (v) => padL + ((v - minX) / (maxX - minX)) * plotW;
  const toY = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

  return (
    <div className="susp-mini-chart-card">
      <div className="susp-mini-chart-header">
        <span className="susp-mini-chart-title">{title}</span>
        <span className="susp-mini-chart-legend">
          {series.map((s) => (
            <span key={s.name} style={{ color: s.color }}>
              {s.name}
            </span>
          ))}
        </span>
      </div>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
        {minY < 0 && maxY > 0 && (
          <line
            x1={padL}
            y1={toY(0)}
            x2={width - padR}
            y2={toY(0)}
            stroke="var(--border-strong)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
        )}
        <line
          x1={padL}
          y1={padT}
          x2={padL}
          y2={height - padB}
          stroke="var(--border-default)"
          strokeWidth="1"
        />
        <line
          x1={padL}
          y1={height - padB}
          x2={width - padR}
          y2={height - padB}
          stroke="var(--border-default)"
          strokeWidth="1"
        />
        <text x={padL - 4} y={padT + 8} textAnchor="end" fontSize="8" fill="var(--text-secondary)">
          {maxY.toFixed(1)}
          {yUnit}
        </text>
        <text
          x={padL - 4}
          y={height - padB}
          textAnchor="end"
          fontSize="8"
          fill="var(--text-secondary)"
        >
          {minY.toFixed(1)}
        </text>
        <text x={padL} y={height - 6} fontSize="8" fill="var(--text-secondary)">
          {minX.toFixed(0)}
          {xUnit}
        </text>
        <text
          x={width - padR}
          y={height - 6}
          textAnchor="end"
          fontSize="8"
          fill="var(--text-secondary)"
        >
          {maxX.toFixed(0)}
          {xUnit}
        </text>
        {series.map((s) => {
          const pts = [];
          for (let i = 0; i < (x?.length || 0); i++) {
            const xv = x[i],
              yv = s.values?.[i];
            if (Number.isFinite(xv) && Number.isFinite(yv)) {
              pts.push(`${toX(xv).toFixed(1)},${toY(yv).toFixed(1)}`);
            }
          }
          if (pts.length < 2) return null;
          return (
            <polyline
              key={s.name}
              fill="none"
              stroke={s.color}
              strokeWidth="1.75"
              strokeDasharray={s.dashed ? '4 3' : undefined}
              points={pts.join(' ')}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function SuspensionKinematicsPanel({ targetParts }) {
  const [rigidThreshold, setRigidThreshold] = useState(DEFAULT_SUSP_OPTIONS.rigidThreshold);
  const [travelMm, setTravelMm] = useState(80);
  const [brakeFrac, setBrakeFrac] = useState(0.65);
  const [partPattern, setPartPattern] = useState(DEFAULT_SUSP_OPTIONS.partPattern);
  const [axleTab, setAxleTab] = useState('front');

  const result = useMemo(() => {
    return analyzeSuspensionKinematics(targetParts, {
      rigidThreshold: Number(rigidThreshold) || 100000,
      travel: Math.max(0.01, (Number(travelMm) || 80) / 1000),
      steps: 17,
      frontBrakeFraction: Number(brakeFrac) || 0.65,
      partPattern
    });
  }, [targetParts, rigidThreshold, travelMm, brakeFrac, partPattern]);

  const activeAxle = result.axles.find((a) => a.axle === axleTab) || result.axles[0] || null;
  const travelArr = activeAxle?.corners?.[0]
    ? activeAxle.curves[activeAxle.corners[0].corner.name].travel.map((t) => t * 1000)
    : [];

  return (
    <div className="susp-kinematics-root">
      {/* Controls & Summary Row */}
      <div className="susp-controls-row">
        <div className="susp-inputs-group">
          <label className="susp-field-label">
            <span className="susp-field-label-text">Rigid ≥</span>
            <Input
              type="number"
              size="sm"
              mono
              step={50000}
              value={rigidThreshold}
              onChange={(e) => setRigidThreshold(Number(e.target.value))}
              className="mech-prop-input"
              style={{ width: 78, textAlign: 'left' }}
            />
          </label>
          <label className="susp-field-label">
            <span className="susp-field-label-text">Travel ±mm</span>
            <Input
              type="number"
              size="sm"
              mono
              step={10}
              min={10}
              max={300}
              value={travelMm}
              onChange={(e) => setTravelMm(Number(e.target.value))}
              className="mech-prop-input"
              style={{ width: 54 }}
            />
          </label>
          <label className="susp-field-label">
            <span className="susp-field-label-text">Front Brake</span>
            <Input
              type="number"
              size="sm"
              mono
              step={0.05}
              min={0}
              max={1}
              value={brakeFrac}
              onChange={(e) => setBrakeFrac(Number(e.target.value))}
              className="mech-prop-input"
              style={{ width: 50 }}
            />
          </label>
          <label className="susp-field-label">
            <span className="susp-field-label-text">Parts</span>
            <Input
              type="text"
              size="sm"
              mono
              value={partPattern}
              onChange={(e) => setPartPattern(e.target.value)}
              title="Regex matching moving suspension parts"
              className="mech-prop-input"
              style={{ width: 135, minWidth: 100, textAlign: 'left' }}
            />
          </label>
        </div>

        <div className="susp-stats-pills">
          <span className="stat-pill">
            Wheelbase: <strong>{fmt(result.wheelbase, 3, ' m')}</strong>
          </span>
          {result.axles.map((a) => (
            <span key={a.axle} className="stat-pill">
              {a.axle} RC:{' '}
              <strong>{a.rollCenter ? fmt(a.rollCenter[1] * 1000, 0, ' mm') : '—'}</strong>
            </span>
          ))}
          <span className="stat-pill">
            Anti-Dive: <strong>{fmt(result.antiDive, 0, '%')}</strong>
          </span>
          <span className="stat-pill">
            Anti-Squat: <strong>{fmt(result.antiSquat, 0, '%')}</strong>
          </span>
          {result.steering && (
            <span className="stat-pill highlight">
              Ackermann: <strong>{fmt(result.steering.ackermannPct, 0, '%')}</strong>
            </span>
          )}
        </div>
      </div>

      {result.warnings.length > 0 && (
        <ValidationBanner severity="warning">{result.warnings.join(' · ')}</ValidationBanner>
      )}

      {result.axles.length > 0 && (
        <>
          <div className="susp-axle-header">
            <div className="susp-axle-tabs" role="tablist" aria-label="Suspension axles">
              {result.axles.map((a) => {
                const isActive = activeAxle?.axle === a.axle;
                return (
                  <Button
                    key={a.axle}
                    role="tab"
                    aria-selected={isActive}
                    variant="ghost"
                    size="sm"
                    active={isActive}
                    onClick={() => setAxleTab(a.axle)}
                    className={`dock-tab-btn ${isActive ? 'active' : ''}`}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {a.axle} Axle ({fmt(a.track, 3, ' m')})
                  </Button>
                );
              })}
            </div>
            <span className="susp-axle-meta">
              {result.freeNodes} moving nodes · {result.rigidBeams} rigid · {result.compliantBeams}{' '}
              compliant · residual {(result.residual * 1000).toFixed(2)} mm
            </span>
          </div>

          {activeAxle && (
            <>
              {/* Static Corner Table */}
              <div className="susp-table-wrap">
                <table className="susp-table">
                  <thead>
                    <tr>
                      <th>Corner</th>
                      <th>Camber</th>
                      <th>Toe</th>
                      <th>Caster</th>
                      <th>KPI</th>
                      <th>Scrub</th>
                      <th>Trail</th>
                      <th>Motion / Wheel Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeAxle.corners.map((c) => {
                      const topSpring = c.springs.find((s) => s.kind === 'spring') || c.springs[0];
                      return (
                        <tr
                          key={c.corner.name}
                          style={{ borderBottom: '1px solid var(--color-border-subtle)' }}
                        >
                          <td style={{ fontWeight: 600 }}>{c.corner.name}</td>
                          <td>{fmt(c.camber, 2, '°')}</td>
                          <td>{fmt(c.toe, 2, '°')}</td>
                          <td>{fmt(c.caster, 2, '°')}</td>
                          <td>{fmt(c.kpi, 2, '°')}</td>
                          <td>{c.scrub !== null ? fmt(c.scrub * 1000, 1, ' mm') : '—'}</td>
                          <td>{c.trail !== null ? fmt(c.trail * 1000, 1, ' mm') : '—'}</td>
                          <td>
                            {topSpring
                              ? `${topSpring.motionRatio.toFixed(2)} · ${(topSpring.wheelRate / 1000).toFixed(1)} kN/m`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Heave & Steering Sweep Charts */}
              <div className="susp-charts-grid">
                <MiniLineChart
                  title="Camber Gain (Heave)"
                  x={travelArr}
                  xUnit="mm"
                  yUnit="°"
                  series={activeAxle.corners.map((c, i) => ({
                    name: c.corner.name,
                    values: activeAxle.curves[c.corner.name].camber,
                    color: i === 0 ? 'var(--accent-primary)' : 'var(--status-warning)'
                  }))}
                />
                <MiniLineChart
                  title="Bump Steer / Toe (Heave)"
                  x={travelArr}
                  xUnit="mm"
                  yUnit="°"
                  series={activeAxle.corners.map((c, i) => ({
                    name: c.corner.name,
                    values: activeAxle.curves[c.corner.name].toe,
                    color: i === 0 ? 'var(--accent-primary)' : 'var(--status-warning)'
                  }))}
                />
                <MiniLineChart
                  title="Roll Centre Height (Heave)"
                  x={travelArr}
                  xUnit="mm"
                  yUnit="mm"
                  series={[
                    {
                      name: 'RC Height',
                      values: activeAxle.rcCurve.height.map((v) =>
                        Number.isFinite(v) ? v * 1000 : NaN
                      ),
                      color: 'var(--status-success)'
                    }
                  ]}
                />
                {result.steering && activeAxle.axle === 'front' && (
                  <MiniLineChart
                    title={`Steering Ackermann (${fmt(result.steering.ackermannPct, 0, '%')})`}
                    x={result.steering.input.map((v) => v * 100)}
                    xUnit="%"
                    yUnit="°"
                    series={[
                      {
                        name: 'Left',
                        values: result.steering.left,
                        color: 'var(--accent-primary)'
                      },
                      {
                        name: 'Right',
                        values: result.steering.right,
                        color: 'var(--status-warning)'
                      },
                      {
                        name: 'Ideal Inner',
                        values: result.steering.ideal,
                        color: 'var(--text-secondary)',
                        dashed: true
                      }
                    ]}
                  />
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
