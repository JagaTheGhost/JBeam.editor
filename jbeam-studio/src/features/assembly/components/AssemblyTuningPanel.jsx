import React, { useState, useMemo } from 'react';
import { SlidersIcon, ReloadIcon, EditIcon } from '../../../components/Icons.jsx';
import { safeFormatStr, cleanLocalizationString } from '../assemblyTreeUtils.js';
import {
  resolveMechanicalEngineBundle,
  computeEngineCurves,
  peakOfCurve,
  HP,
  kW
} from '../../powertrain/powertrainCurves.js';

function extractLiveTuningSummary(compositeVehicleParts) {
  if (!compositeVehicleParts) return null;
  const bundle = resolveMechanicalEngineBundle(compositeVehicleParts);
  const curves = computeEngineCurves(bundle.eng, bundle.turbo, bundle.sc, bundle.n2o);
  const [peakTq, peakTqRpm] = curves ? peakOfCurve(curves.final) : [0, 0];
  const [peakHp, peakHpRpm] = curves
    ? peakOfCurve(curves.final, (tq, rpm) => HP(kW(tq, rpm)))
    : [0, 0];
  const [peakBoost] = curves?.boostPSI ? peakOfCurve(curves.boostPSI) : [0];

  let finalDrive = null;
  let totalMass = 0;
  for (const [k, part] of Object.entries(compositeVehicleParts)) {
    if (k === '__meta' || !part || typeof part !== 'object') continue;
    for (const [secKey, secVal] of Object.entries(part)) {
      if (
        secKey.startsWith('differential') &&
        secVal &&
        typeof secVal === 'object' &&
        Number.isFinite(Number(secVal.gearRatio))
      ) {
        finalDrive = Number(secVal.gearRatio);
      }
    }
    if (part.nodes) {
      const rows = Array.isArray(part.nodes) ? part.nodes : Object.values(part.nodes);
      for (const n of rows) {
        const w = Number(n?.nodeWeight);
        if (Number.isFinite(w) && w > 0) totalMass += w;
      }
    }
  }

  return {
    hasEngine: !bundle.isFallback,
    peakHp: Math.round(peakHp),
    peakHpRpm,
    peakTq: Math.round(peakTq),
    peakTqRpm,
    peakBoost: Math.round(peakBoost * 10) / 10,
    finalDrive,
    massKg: Math.round(totalMass)
  };
}

export function AssemblyTuningPanel({
  compositeVehicleParts,
  configVars = {},
  otherTabs = [],
  onUpdateVar,
  onResetVars,
  onCopyVarsToTab
}) {
  const [varFilter, setVarFilter] = useState('');
  const [showCopyMenu, setShowCopyMenu] = useState(false);

  const groupedVars = useMemo(() => {
    const map = {};
    if (compositeVehicleParts) {
      for (const [partName, partData] of Object.entries(compositeVehicleParts)) {
        const vMap = partData?.variablesMap || {};
        for (const [varName, def] of Object.entries(vMap)) {
          if (!map[varName]) {
            map[varName] = { ...def, partName };
          }
        }
      }
    }

    const q = varFilter.trim().toLowerCase();
    const groups = {};
    for (const def of Object.values(map)) {
      const cat = def.category || 'General';
      const label = (def.title || def.subCategory || def.name || '').toLowerCase();
      if (
        q &&
        !def.name.toLowerCase().includes(q) &&
        !label.includes(q) &&
        !cat.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(def);
    }
    return groups;
  }, [compositeVehicleParts, varFilter]);

  const categories = Object.keys(groupedVars).sort();
  const overrideCount = Object.keys(configVars || {}).length;
  const hasAnyOverride = overrideCount > 0;
  const liveSummary = useMemo(
    () => extractLiveTuningSummary(compositeVehicleParts),
    [compositeVehicleParts]
  );

  return (
    <div className="assembly-tuning-panel">
      {liveSummary && (
        <div className="assembly-tuning-summary-strip">
          {liveSummary.hasEngine && (
            <span className="tuning-stat-pill accent">
              <strong>{liveSummary.peakHp} HP</strong> · <strong>{liveSummary.peakTq} Nm</strong>
            </span>
          )}
          {liveSummary.peakBoost > 0.1 && (
            <span className="tuning-stat-pill">+{liveSummary.peakBoost} PSI</span>
          )}
          {liveSummary.finalDrive !== null && (
            <span className="tuning-stat-pill">
              FD <strong>{liveSummary.finalDrive}:1</strong>
            </span>
          )}
          {liveSummary.massKg > 0 && (
            <span className="tuning-stat-pill">{liveSummary.massKg} kg</span>
          )}
          <span className="tuning-stat-pill" title="Active .pc $variable overrides">
            {overrideCount} tuned
          </span>
        </div>
      )}
      <div className="assembly-tuning-toolbar">
        <input
          type="text"
          placeholder="Filter $variables..."
          value={varFilter}
          onChange={(e) => setVarFilter(e.target.value)}
          className="assembly-filter-input"
        />
        {otherTabs.length > 0 && hasAnyOverride && (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="action-pill-btn"
              onClick={() => setShowCopyMenu((prev) => !prev)}
              title="Copy tuning $vars to another open config tab"
            >
              Copy To...
            </button>
            {showCopyMenu && (
              <div className="assembly-add-dropdown" style={{ minWidth: 160 }}>
                <div className="assembly-add-section-label">Copy Tuning To Tab</div>
                {otherTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="assembly-add-item"
                    onClick={() => {
                      onCopyVarsToTab?.(t.id, configVars);
                      setShowCopyMenu(false);
                    }}
                  >
                    <span className="add-item-name">{t.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {hasAnyOverride && (
          <button
            type="button"
            className="action-pill-btn"
            onClick={() => onResetVars?.(null)}
            title="Reset all tuning variables to part defaults"
          >
            Reset All
          </button>
        )}
      </div>

      {categories.length === 0 ? (
        <div className="assembly-empty">
          <p>No tuning variables found.</p>
          <p className="subtext">
            Active parts in this configuration do not declare any JBeam `variables`.
          </p>
        </div>
      ) : (
        <div className="assembly-tuning-groups">
          {categories.map((cat) => (
            <div key={cat} className="assembly-tuning-group">
              <div className="assembly-tuning-group-title">{cat.toUpperCase()}</div>
              {groupedVars[cat].map((def) => {
                const rawOverride = configVars?.[def.name] ?? configVars?.[def.name.slice(1)];
                const isModified = rawOverride !== undefined;
                const currentVal =
                  typeof rawOverride === 'number'
                    ? rawOverride
                    : typeof def.default === 'number'
                      ? def.default
                      : 0;
                const min = typeof def.min === 'number' ? def.min : currentVal - 1;
                const max = typeof def.max === 'number' ? def.max : currentVal + 1;
                const step =
                  typeof def.step === 'number' && def.step > 0
                    ? def.step
                    : Number(((max - min) / 100).toPrecision(2)) || 0.01;

                return (
                  <div
                    key={def.name}
                    className={`assembly-tuning-row ${isModified ? 'modified' : ''}`}
                  >
                    <div className="assembly-tuning-row-head">
                      <span
                        className="tuning-var-name"
                        title={`${def.name} (from ${def.partName})`}
                      >
                        {def.title || def.name}
                        <span className="tuning-var-id"> {def.name}</span>
                      </span>
                      <div className="tuning-var-value-wrap">
                        <input
                          type="number"
                          className="tuning-var-number"
                          value={Number.isFinite(currentVal) ? Number(currentVal.toFixed(4)) : 0}
                          min={min}
                          max={max}
                          step={step}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) onUpdateVar?.(def.name, v);
                          }}
                        />
                        {def.unit && <span className="tuning-var-unit">{def.unit}</span>}
                        {isModified && (
                          <button
                            type="button"
                            className="tuning-reset-btn"
                            onClick={() => onResetVars?.([def.name, def.name.slice(1)])}
                            title={`Reset to default (${def.default})`}
                          >
                            <ReloadIcon size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      className="tuning-var-slider"
                      min={min}
                      max={max}
                      step={step}
                      value={Math.min(max, Math.max(min, currentVal))}
                      onChange={(e) => onUpdateVar?.(def.name, parseFloat(e.target.value))}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Info & Cross-Part Diagnostics panel for the active config tab.
 */
