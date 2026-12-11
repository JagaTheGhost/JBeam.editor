import React from 'react';
import CustomSelect from '../../../components/CustomSelect.jsx';
import NumberStepper from '../../../components/NumberStepper.jsx';
import { SubdivideIcon, WarningIcon, CheckIcon } from '../../../components/Icons.jsx';
import { normalizeBeamType } from '../../../domain/jbeam/elementUtils.js';
import { normalizeGroupList, getCrashGroupColor } from '../../jbeam/crashZonesParser.js';
import { BEAM_PRESETS, formatNtoMetric } from '../inspectorUtils.js';

function getInputTypeForProp(val) {
  if (typeof val === 'string' && (val.includes('$') || val.includes('=') || isNaN(Number(val)))) {
    return 'text';
  }
  return 'number';
}

export function BeamInspector({
  inspectedBeam,
  inspectedPartName,
  inspectedBeamKey,
  jbeamParts,
  beamPropsInput,
  setBeamPropsInput,
  onUpdateBeamProperties,
  onChangeBeamType,
  onSelectNode,
  onJumpToCode,
  onSubdivideBeam,
  subdivideCuts,
  setSubdivideCuts,
  customSubdivideNodeName,
  setCustomSubdivideNodeName,
  symmetryEnabled,
  onToggleSymmetry
}) {
  const beam = inspectedBeam;
  const partName = inspectedPartName || beam.__partName;
  const beamKey = inspectedBeamKey || beam.__beamKey;
  const part = jbeamParts ? jbeamParts[partName] : null;
  let n1 = part?.nodes ? part.nodes[beam['id1:']] : null;
  let n2 = part?.nodes ? part.nodes[beam['id2:']] : null;

  // Cross-part node lookup if not in current part
  if ((!n1 || !n2) && jbeamParts) {
    for (const pKey of Object.keys(jbeamParts).filter((k) => k !== '__meta')) {
      const p = jbeamParts[pKey];
      if (p?.nodes) {
        if (!n1 && p.nodes[beam['id1:']]) n1 = p.nodes[beam['id1:']];
        if (!n2 && p.nodes[beam['id2:']]) n2 = p.nodes[beam['id2:']];
      }
    }
  }

  let lengthMeters = null;
  let midPos = null;
  if (n1 && n2) {
    const p1 = [
      n1.posX ?? n1.pos?.[0] ?? n1.rx ?? 0,
      n1.posY ?? n1.pos?.[1] ?? n1.ry ?? 0,
      n1.posZ ?? n1.pos?.[2] ?? n1.rz ?? 0
    ];
    const p2 = [
      n2.posX ?? n2.pos?.[0] ?? n2.rx ?? 0,
      n2.posY ?? n2.pos?.[1] ?? n2.ry ?? 0,
      n2.posZ ?? n2.pos?.[2] ?? n2.rz ?? 0
    ];
    lengthMeters = Math.hypot(p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]);
    midPos = [
      Number(((p1[0] + p2[0]) / 2).toFixed(4)),
      Number(((p1[1] + p2[1]) / 2).toFixed(4)),
      Number(((p1[2] + p2[2]) / 2).toFixed(4))
    ];
  }

  const coreBeamPropKeys = [
    'beamSpring',
    'beamDamp',
    'beamDeform',
    'beamStrength',
    'beamPrecompression',
    'beamType'
  ];
  const crashPropKeys = ['breakGroup', 'breakGroup:', 'deformGroup', 'deformGroup:'];
  const breakGroups = normalizeGroupList(beam.breakGroup || beam['breakGroup:']);
  const deformGroups = normalizeGroupList(beam.deformGroup || beam['deformGroup:']);
  const otherBeamProps = Object.keys(beam).filter(
    (k) =>
      ![
        '__meta',
        'id1:',
        'id2:',
        'node1',
        'node2',
        '__partName',
        '__beamKey',
        ...coreBeamPropKeys,
        ...crashPropKeys
      ].includes(k)
  );

  const normType = normalizeBeamType(
    beam.beamType || (beamKey?.startsWith('hydro_') ? '|HYDRO' : '|NORMAL')
  );
  const isSpecialType = normType !== '|NORMAL';
  const typeLabel = normType.startsWith('|') ? normType.slice(1) : normType;

  // Physics sanity check (beamDeform > beamStrength)
  const numDeform = Number(beamPropsInput.beamDeform || beam.beamDeform);
  const rawStrength =
    beamPropsInput.beamStrength !== '' ? beamPropsInput.beamStrength : beam.beamStrength;
  const numStrength = rawStrength === 'FLT_MAX' ? Infinity : Number(rawStrength);
  const isDeformHigherThanStrength =
    !isNaN(numDeform) &&
    numDeform > 0 &&
    !isNaN(numStrength) &&
    isFinite(numStrength) &&
    numDeform > numStrength;

  const isFLTMax = rawStrength === 'FLT_MAX' || rawStrength === '"FLT_MAX"';

  const commitBeamProp = (propKey, rawVal) => {
    if (!onUpdateBeamProperties || !inspectedBeam) return;
    let parsed = rawVal;
    if (propKey === 'beamStrength') {
      if (rawVal === 'FLT_MAX' || rawVal === '"FLT_MAX"') {
        parsed = 'FLT_MAX';
      } else {
        const num = Number(rawVal);
        parsed = isNaN(num) ? rawVal : num;
      }
    } else if (['beamSpring', 'beamDamp', 'beamDeform', 'beamPrecompression'].includes(propKey)) {
      const num = Number(rawVal);
      parsed = isNaN(num) ? rawVal : num;
    }
    onUpdateBeamProperties(partName, beam['id1:'], beam['id2:'], { [propKey]: parsed });
  };

  const handleToggleFLTMax = () => {
    if (isFLTMax) {
      const newStrength =
        !isNaN(numDeform) && numDeform > 0 ? Math.max(100000, numDeform * 3) : 250000;
      setBeamPropsInput((prev) => ({ ...prev, beamStrength: String(newStrength) }));
      commitBeamProp('beamStrength', newStrength);
    } else {
      setBeamPropsInput((prev) => ({ ...prev, beamStrength: 'FLT_MAX' }));
      commitBeamProp('beamStrength', 'FLT_MAX');
    }
  };

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span className="badge badge-beam">BEAM</span>
        {isSpecialType && (
          <span className={`badge badge-beam-type badge-beam-${typeLabel.toLowerCase()}`}>
            {typeLabel}
          </span>
        )}
        <span className="inspector-title">
          {beam['id1:']} ↔ {beam['id2:']}
        </span>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Connection & Geometry</div>
        <div className="prop-row">
          <span className="prop-label">Part</span>
          <span className="prop-value">{partName || 'vehicle'}</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Node 1</span>
          <button
            type="button"
            className="inspector-node-chip"
            onClick={() => onSelectNode && onSelectNode(beam['id1:'])}
            title={`Select Node "${beam['id1:']}" in 3D Viewport & Inspector`}
          >
            {beam['id1:']} <span style={{ opacity: 0.6 }}>↗</span>
          </button>
        </div>
        <div className="prop-row">
          <span className="prop-label">Node 2</span>
          <button
            type="button"
            className="inspector-node-chip"
            onClick={() => onSelectNode && onSelectNode(beam['id2:'])}
            title={`Select Node "${beam['id2:']}" in 3D Viewport & Inspector`}
          >
            {beam['id2:']} <span style={{ opacity: 0.6 }}>↗</span>
          </button>
        </div>
        <div className="prop-row" style={{ alignItems: 'center' }}>
          <span className="prop-label">Beam Type</span>
          <CustomSelect
            value={normType}
            options={[
              { value: '|NORMAL', label: '|NORMAL (Standard)' },
              { value: '|SUPPORT', label: '|SUPPORT (Anti-Inversion)' },
              { value: '|HYDRO', label: '|HYDRO (Hydraulic)' },
              { value: '|BOUNDED', label: '|BOUNDED (Travel Limit)' },
              { value: '|ANISOTROPIC', label: '|ANISOTROPIC (Directional)' },
              { value: '|PRESSURED', label: '|PRESSURED (Pneumatic)' },
              { value: '|LBEAM', label: '|LBEAM (Longitudinal)' }
            ]}
            onChange={(val) => {
              if (onChangeBeamType) {
                onChangeBeamType(partName, beam['id1:'], beam['id2:'], val);
              }
            }}
            compact={true}
            searchable={false}
            className="inspector-custom-select"
            title="Change Beam Type"
          />
        </div>
        {lengthMeters !== null && (
          <div className="prop-row">
            <span className="prop-label">Calculated Length</span>
            <span className="prop-value" style={{ color: '#00e676', fontWeight: 600 }}>
              {lengthMeters.toFixed(4)} m
            </span>
          </div>
        )}
      </div>

      {midPos && onSubdivideBeam && (
        <div className="inspector-subdivide-panel">
          <div className="inspector-subdivide-title-bar">
            <div className="subdivide-title-left">
              <SubdivideIcon size={14} className="text-accent" />
              <span className="subdivide-heading">Subdivide Beam</span>
            </div>
            <span className="subdivide-cad-badge">CAD TOOL</span>
          </div>

          {/* Number of cuts / segments */}
          <div className="subdivide-control-row">
            <span className="subdivide-label">Number of Cuts</span>
            <div className="subdivide-stepper-group">
              <button
                type="button"
                className="subdivide-step-btn"
                disabled={subdivideCuts <= 1}
                onClick={() => setSubdivideCuts((c) => Math.max(1, c - 1))}
                title="Decrease cuts"
              >
                -
              </button>
              <span className="subdivide-cuts-val">{subdivideCuts}</span>
              <button
                type="button"
                className="subdivide-step-btn"
                disabled={subdivideCuts >= 8}
                onClick={() => setSubdivideCuts((c) => Math.min(8, c + 1))}
                title="Increase cuts"
              >
                +
              </button>
              <span className="subdivide-segments-info">({subdivideCuts + 1} segments)</span>
            </div>
          </div>

          {/* Quick cut presets */}
          <div className="subdivide-presets-row">
            {[1, 2, 3, 4].map((c) => (
              <button
                key={c}
                type="button"
                className={`subdivide-preset-btn ${subdivideCuts === c ? 'active' : ''}`}
                onClick={() => setSubdivideCuts(c)}
              >
                {c === 1 ? '1 Cut (Mid)' : `${c} Cuts`}
              </button>
            ))}
          </div>

          {/* Custom Node Name / Prefix */}
          <div className="subdivide-control-row">
            <span className="subdivide-label">
              {subdivideCuts === 1 ? 'Node Name' : 'Node Prefix'}
            </span>
            <input
              type="text"
              className="subdivide-name-input"
              value={customSubdivideNodeName}
              onChange={(e) => setCustomSubdivideNodeName(e.target.value)}
              placeholder={subdivideCuts === 1 ? `${beam['id1:']}_mid` : 'auto (#)'}
              title="Custom name for intermediate node(s). Leave blank for auto-numbering."
            />
          </div>

          {/* Live Geometry Preview */}
          <div className="subdivide-preview-box">
            <div className="subdivide-preview-row">
              <span>Segment Length:</span>
              <b style={{ color: '#00e676' }}>
                {lengthMeters !== null
                  ? `${(lengthMeters / (subdivideCuts + 1)).toFixed(4)} m`
                  : '—'}
              </b>
            </div>
            {subdivideCuts === 1 && midPos && (
              <div className="subdivide-preview-row">
                <span>Midpoint:</span>
                <span className="subdivide-coords-mono">
                  [{midPos.map((v) => v.toFixed(3)).join(', ')}]
                </span>
              </div>
            )}
            {symmetryEnabled && (
              <div className="subdivide-preview-row" style={{ color: '#38bdf8' }}>
                <span>X-Mirror:</span>
                <span>Active (mirrored on opposite side)</span>
              </div>
            )}
          </div>

          {/* Action Execution Button */}
          <button
            type="button"
            className="btn-subdivide-execute"
            onClick={() => {
              onSubdivideBeam({
                partName,
                id1: beam['id1:'],
                id2: beam['id2:'],
                splitPos: midPos,
                customNodeId: customSubdivideNodeName.trim() || null,
                cuts: subdivideCuts
              });
            }}
            title={`Split this beam into ${subdivideCuts + 1} equal segments by inserting ${subdivideCuts} intermediate node(s)`}
          >
            <SubdivideIcon size={14} />
            <span>Subdivide into {subdivideCuts + 1} Segments</span>
          </button>
        </div>
      )}

      {/* Quick Physics Presets Bar */}
      <div className="inspector-presets-bar">
        <div className="inspector-presets-header">Quick Physics Presets</div>
        <div className="inspector-presets-grid">
          {BEAM_PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              className="preset-chip-btn"
              onClick={() => {
                if (onUpdateBeamProperties) {
                  onUpdateBeamProperties(partName, beam['id1:'], beam['id2:'], p.properties);
                }
                if (p.beamType && onChangeBeamType) {
                  onChangeBeamType(partName, beam['id1:'], beam['id2:'], p.beamType);
                }
              }}
              title={p.tooltip}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      {/* Physics Warning Box */}
      {isDeformHigherThanStrength && (
        <div className="inspector-warning-box">
          <span className="warning-icon">
            <WarningIcon size={14} className="text-warning" />
          </span>
          <div>
            <strong>Physics Issue:</strong> <code>beamDeform</code> (
            {formatNtoMetric(numDeform, 'N')}) &gt; <code>beamStrength</code> (
            {formatNtoMetric(numStrength, 'N')}). Beam will snap before deforming. Set{' '}
            <code>beamStrength</code> to FLT_MAX or increase its value.
          </div>
        </div>
      )}

      {/* Interactive Physical Properties */}
      <div className="inspector-section">
        <div className="inspector-section-title">Physical Properties</div>

        <div className="prop-row">
          <span className="prop-label" title="Spring stiffness in Newtons per meter">
            beamSpring
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type={getInputTypeForProp(beamPropsInput.beamSpring)}
              className="inspector-prop-input"
              value={beamPropsInput.beamSpring}
              placeholder="1501000"
              onChange={(e) =>
                setBeamPropsInput((prev) => ({ ...prev, beamSpring: e.target.value }))
              }
              onBlur={() => commitBeamProp('beamSpring', beamPropsInput.beamSpring)}
              onKeyDown={(e) =>
                e.key === 'Enter' && commitBeamProp('beamSpring', beamPropsInput.beamSpring)
              }
              title="Spring stiffness in N/m (e.g. 1500000 = 1.5 MN/m)"
            />
            <span className="prop-unit-hint">
              {formatNtoMetric(beamPropsInput.beamSpring, 'N/m')}
            </span>
          </div>
        </div>

        <div className="prop-row">
          <span className="prop-label" title="Oscillation damping in N·s/m">
            beamDamp
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type={getInputTypeForProp(beamPropsInput.beamDamp)}
              className="inspector-prop-input"
              value={beamPropsInput.beamDamp}
              placeholder="120"
              onChange={(e) => setBeamPropsInput((prev) => ({ ...prev, beamDamp: e.target.value }))}
              onBlur={() => commitBeamProp('beamDamp', beamPropsInput.beamDamp)}
              onKeyDown={(e) =>
                e.key === 'Enter' && commitBeamProp('beamDamp', beamPropsInput.beamDamp)
              }
              title="Oscillation damping in N·s/m"
            />
            <span className="prop-unit-hint">N·s/m</span>
          </div>
        </div>

        <div className="prop-row">
          <span className="prop-label" title="Plastic deformation threshold in Newtons">
            beamDeform
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type={getInputTypeForProp(beamPropsInput.beamDeform)}
              className="inspector-prop-input"
              value={beamPropsInput.beamDeform}
              placeholder="35000"
              onChange={(e) =>
                setBeamPropsInput((prev) => ({ ...prev, beamDeform: e.target.value }))
              }
              onBlur={() => commitBeamProp('beamDeform', beamPropsInput.beamDeform)}
              onKeyDown={(e) =>
                e.key === 'Enter' && commitBeamProp('beamDeform', beamPropsInput.beamDeform)
              }
              title="Deformation threshold in Newtons"
            />
            <span className="prop-unit-hint">
              {formatNtoMetric(beamPropsInput.beamDeform, 'N')}
            </span>
          </div>
        </div>

        <div className="prop-row">
          <span className="prop-label" title="Failure / snap threshold">
            beamStrength
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {isFLTMax ? (
              <button
                type="button"
                className="fltmax-toggle-btn active"
                onClick={handleToggleFLTMax}
                title="Beam is unbreakable (FLT_MAX). Click to make breakable."
              >
                <CheckIcon size={12} className="inline-icon" /> FLT_MAX (Unbreakable)
              </button>
            ) : (
              <>
                <input
                  type={getInputTypeForProp(beamPropsInput.beamStrength)}
                  className="inspector-prop-input"
                  value={beamPropsInput.beamStrength}
                  placeholder="250000"
                  onChange={(e) =>
                    setBeamPropsInput((prev) => ({ ...prev, beamStrength: e.target.value }))
                  }
                  onBlur={() => commitBeamProp('beamStrength', beamPropsInput.beamStrength)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && commitBeamProp('beamStrength', beamPropsInput.beamStrength)
                  }
                  title="Snap strength in Newtons"
                />
                <button
                  type="button"
                  className="fltmax-toggle-btn"
                  onClick={handleToggleFLTMax}
                  title="Set beam to unbreakable (FLT_MAX)"
                >
                  FLT_MAX
                </button>
              </>
            )}
          </div>
        </div>

        <div className="prop-row">
          <span
            className="prop-label"
            title="Initial pre-tension / expansion factor (1.0 = neutral)"
          >
            precompression
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type={getInputTypeForProp(beamPropsInput.beamPrecompression)}
              step="0.01"
              className="inspector-prop-input"
              value={beamPropsInput.beamPrecompression}
              placeholder="1.0"
              onChange={(e) =>
                setBeamPropsInput((prev) => ({ ...prev, beamPrecompression: e.target.value }))
              }
              onBlur={() => commitBeamProp('beamPrecompression', beamPropsInput.beamPrecompression)}
              onKeyDown={(e) =>
                e.key === 'Enter' &&
                commitBeamProp('beamPrecompression', beamPropsInput.beamPrecompression)
              }
              title="Beam precompression (1.0 = neutral, <1.0 = contracted, >1.0 = expanded)"
            />
            <span className="prop-unit-hint">factor</span>
          </div>
        </div>

        {/* Other Attributes */}
        {otherBeamProps.length > 0 && (
          <div
            style={{ marginTop: 6, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 6 }}
          >
            <div
              style={{
                fontSize: 9.5,
                color: 'var(--text-muted)',
                marginBottom: 4,
                textTransform: 'uppercase',
                letterSpacing: 0.5
              }}
            >
              Other Attributes
            </div>
            {otherBeamProps.map((k) => (
              <div key={k} className="prop-row">
                <span className="prop-label">{k}</span>
                <span className="prop-value">{String(beam[k])}</span>
              </div>
            ))}
          </div>
        )}

        {/* Crash & Detachment Zones Section */}
        <div style={{ marginTop: 8, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 8 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 6
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: 0.5
              }}
            >
              Crash & Detachment Zones
            </span>
            <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>
              {breakGroups.length + deformGroups.length > 0
                ? `${breakGroups.length + deformGroups.length} Active`
                : 'Ungrouped'}
            </span>
          </div>

          {breakGroups.length > 0 && (
            <div style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 9.5, color: '#fda4af', marginBottom: 3, fontWeight: 600 }}>
                Break Group (Detachment Latch)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {breakGroups.map((bg) => (
                  <span
                    key={bg}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 10,
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: 4,
                      background: 'rgba(244,63,94,0.15)',
                      border: `1px solid ${getCrashGroupColor(bg)}`,
                      color: '#f8fafc'
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        backgroundColor: getCrashGroupColor(bg)
                      }}
                    />
                    {bg}
                  </span>
                ))}
              </div>
            </div>
          )}

          {deformGroups.length > 0 && (
            <div style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 9.5, color: '#7dd3fc', marginBottom: 3, fontWeight: 600 }}>
                Deform Group (Mesh Crush / Shatter)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {deformGroups.map((dg) => (
                  <span
                    key={dg}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 10,
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: 4,
                      background: 'rgba(14,165,233,0.15)',
                      border: `1px solid ${getCrashGroupColor(dg)}`,
                      color: '#f8fafc'
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        backgroundColor: getCrashGroupColor(dg)
                      }}
                    />
                    {dg}
                  </span>
                ))}
              </div>
            </div>
          )}

          {breakGroups.length === 0 && deformGroups.length === 0 && (
            <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic' }}>
              Standard structural member (no break or deform group triggers).
            </div>
          )}
        </div>
      </div>

      {beam.__meta?.range && (
        <button
          onClick={() =>
            onJumpToCode &&
            onJumpToCode(beam.__meta.range[0] + 1, {
              partName: inspectedPartName,
              filePath:
                inspectedBeam?.__filePath ||
                inspectedBeam?.filePath ||
                jbeamParts?.[inspectedPartName]?.__filePath,
              id: inspectedBeamKey,
              type: 'beam'
            })
          }
          className="btn-secondary"
          style={{ width: '100%', marginTop: 8 }}
        >
          Jump to Beam in Source (Ln {beam.__meta.range[0] + 1})
        </button>
      )}
    </div>
  );
}
