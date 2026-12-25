import React from 'react';
import { Button } from '../../../components/ui/index.js';

export function WheelInspector({ selectedWheelInfo, onJumpToCode, onSelectNode, jbeamParts }) {
  const wheel = selectedWheelInfo.wheelDef || selectedWheelInfo;
  const stats = selectedWheelInfo.stats || {};
  const radiusInch = wheel.radius ? (wheel.radius / 0.0254).toFixed(1) : '—';
  const hubInch = wheel.hubRadius ? ((wheel.hubRadius * 2) / 0.0254).toFixed(1) : '—';
  const widthMm = wheel.tireWidth ? Math.round(wheel.tireWidth * 1000) : '—';

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span
          className="badge"
          style={{
            backgroundColor: 'var(--color-accent-fill)',
            color: 'var(--color-text-inverse)'
          }}
        >
          PRESSURE WHEEL
        </span>
        <div className="inspector-title-row">
          <span className="inspector-title">Wheel [{wheel.name}]</span>
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Identity & Axle Spindle</div>
        <div className="prop-row">
          <span className="prop-label">Wheel Name</span>
          <span
            className="prop-value"
            style={{ fontWeight: 600, color: 'var(--color-accent-primary)' }}
          >
            {wheel.name} ({wheel.side === 'left' ? 'Left Side' : 'Right Side'})
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Spindle Axis</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {wheel.node1 && (
              <button
                type="button"
                className="inspector-node-chip"
                onClick={() => onSelectNode && onSelectNode(wheel.node1)}
                title={`Select Inner Spindle Node "${wheel.node1}"`}
              >
                {wheel.node1} ↗
              </button>
            )}
            {wheel.node2 && (
              <button
                type="button"
                className="inspector-node-chip"
                onClick={() => onSelectNode && onSelectNode(wheel.node2)}
                title={`Select Outer Spindle Node "${wheel.node2}"`}
              >
                {wheel.node2} ↗
              </button>
            )}
          </div>
        </div>
        {wheel.nodeArm && (
          <div className="prop-row">
            <span className="prop-label">Torque / Brake Arm</span>
            <button
              type="button"
              className="inspector-node-chip"
              onClick={() => onSelectNode && onSelectNode(wheel.nodeArm)}
              title={`Select Torque Arm Node "${wheel.nodeArm}"`}
            >
              {wheel.nodeArm} ↗
            </button>
          </div>
        )}
        <div className="prop-row">
          <span className="prop-label">Part Origin</span>
          <span className="prop-value">{wheel.partName || 'Active Part'}</span>
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Physical Tire & Rim Dimensions</div>
        <div className="prop-row">
          <span className="prop-label">Tire Outer Radius</span>
          <span className="prop-value">
            {wheel.radius} m ({radiusInch}" overall)
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Rim Diameter</span>
          <span className="prop-value">
            {hubInch}" rim ({wheel.hubRadius} m radius)
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Tire Section Width</span>
          <span className="prop-value">
            {widthMm} mm ({wheel.tireWidth} m)
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Circumferential Rays</span>
          <span className="prop-value" style={{ color: '#00e5ff', fontWeight: 600 }}>
            {wheel.numRays} rays
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Inflation Pressure</span>
          <span className="prop-value" style={{ color: '#38bdf8', fontWeight: 600 }}>
            {wheel.pressurePSI} PSI
          </span>
        </div>
        {wheel.wheelOffset !== undefined && wheel.wheelOffset !== 0 && (
          <div className="prop-row">
            <span className="prop-label">Axle Offset</span>
            <span className="prop-value">{wheel.wheelOffset} m</span>
          </div>
        )}
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Braking & Dynamics</div>
        <div className="prop-row">
          <span className="prop-label">Brake Torque</span>
          <span className="prop-value">{wheel.brakeTorque || 0} N·m</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Parking Torque</span>
          <span className="prop-value">{wheel.parkingTorque || 0} N·m</span>
        </div>
        {stats.nodeCount && (
          <div className="prop-row">
            <span className="prop-label">Generated Mesh</span>
            <span className="prop-value">
              {stats.nodeCount} nodes · {stats.beamCount} beams · {stats.surfaceCount} faces
            </span>
          </div>
        )}
      </div>

      {wheel.range && (
        <Button
          variant="primary"
          size="md"
          className="inspector-full-btn"
          onClick={() =>
            onJumpToCode &&
            onJumpToCode(wheel.range[0] + 1, {
              partName: wheel.partName,
              filePath: wheel.filePath || jbeamParts?.[wheel.partName]?.__filePath,
              type: 'wheel'
            })
          }
        >
          Jump to Wheel in Source (Ln {wheel.range[0] + 1})
        </Button>
      )}
    </div>
  );
}

export function TorsionBarInspector({
  selectedTorsionBarInfo,
  onJumpToCode,
  onSelectNode,
  jbeamParts
}) {
  const tb = selectedTorsionBarInfo.torsionBar || selectedTorsionBarInfo;
  const springKn = tb.spring ? (tb.spring / 1000).toFixed(1) : 0;

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span
          className="badge"
          style={{ backgroundColor: '#2dd4bf', color: '#042f2e', fontWeight: 700 }}
        >
          TORSION BAR / SWAYBAR
        </span>
        <div className="inspector-title-row">
          <span className="inspector-title">{tb.name || 'Torsion Bar'}</span>
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Nodes & Topology</div>
        <div className="prop-row">
          <span className="prop-label">Arm 1 Tip (id1:)</span>
          <button
            type="button"
            className="inspector-node-chip"
            onClick={() => onSelectNode && onSelectNode(tb.id1)}
            title={`Select Arm Node "${tb.id1}"`}
          >
            {tb.id1} ↗
          </button>
        </div>
        <div className="prop-row">
          <span className="prop-label">Pivot 1 (id2:)</span>
          <button
            type="button"
            className="inspector-node-chip"
            onClick={() => onSelectNode && onSelectNode(tb.id2)}
            title={`Select Pivot Node "${tb.id2}"`}
          >
            {tb.id2} ↗
          </button>
        </div>
        <div className="prop-row">
          <span className="prop-label">Pivot 2 (id3:)</span>
          <button
            type="button"
            className="inspector-node-chip"
            onClick={() => onSelectNode && onSelectNode(tb.id3)}
            title={`Select Pivot Node "${tb.id3}"`}
          >
            {tb.id3} ↗
          </button>
        </div>
        <div className="prop-row">
          <span className="prop-label">Arm 2 Tip (id4:)</span>
          <button
            type="button"
            className="inspector-node-chip"
            onClick={() => onSelectNode && onSelectNode(tb.id4)}
            title={`Select Arm Node "${tb.id4}"`}
          >
            {tb.id4} ↗
          </button>
        </div>
        <div className="prop-row">
          <span className="prop-label">Part Origin</span>
          <span className="prop-value">{tb.partOrigin || 'Active Part'}</span>
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Torsional Elasticity & Limits</div>
        <div className="prop-row">
          <span className="prop-label">Spring Stiffness</span>
          <span className="prop-value" style={{ color: '#2dd4bf', fontWeight: 600 }}>
            {tb.spring?.toLocaleString()} N/m ({springKn} kN/m)
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Damping</span>
          <span className="prop-value">{tb.damp || 0} N·s/m</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Deformation Threshold</span>
          <span className="prop-value">{tb.deform}</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Yield Strength</span>
          <span className="prop-value">{tb.strength}</span>
        </div>
        {tb.breakGroup && (
          <div className="prop-row">
            <span className="prop-label">Break Group</span>
            <span className="prop-value" style={{ color: '#f59e0b', fontWeight: 600 }}>
              {tb.breakGroup}
            </span>
          </div>
        )}
      </div>

      {tb.lineRange && (
        <Button
          variant="primary"
          size="md"
          className="inspector-full-btn"
          onClick={() =>
            onJumpToCode &&
            onJumpToCode(tb.lineRange[0] + 1, {
              partName: tb.partOrigin,
              filePath: jbeamParts?.[tb.partOrigin]?.__filePath,
              type: 'torsionbar'
            })
          }
        >
          Jump to Torsion Bar in Source (Ln {tb.lineRange[0] + 1})
        </Button>
      )}
    </div>
  );
}

export function SlideNodeInspector({
  selectedSlideNodeInfo,
  onJumpToCode,
  onSelectNode,
  jbeamParts
}) {
  const sn = selectedSlideNodeInfo.slideNode || selectedSlideNodeInfo;
  const rail = selectedSlideNodeInfo.rail;

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span
            className="badge"
            style={{ backgroundColor: '#fb7185', color: '#1f060c', fontWeight: 700 }}
          >
            SLIDENODE
          </span>
          <span
            className="badge"
            style={{ backgroundColor: '#3b82f6', color: '#eff6ff', fontWeight: 700 }}
          >
            RAIL
          </span>
        </div>
        <div className="inspector-title-row">
          <span className="inspector-title">
            Node [{sn.id}] on Rail [{sn.railName}]
          </span>
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Slide Node Details</div>
        <div className="prop-row">
          <span className="prop-label">Sliding Node ID</span>
          <button
            type="button"
            className="inspector-node-chip"
            onClick={() => onSelectNode && onSelectNode(sn.id)}
            title={`Select Sliding Node "${sn.id}"`}
          >
            {sn.id} ↗
          </button>
        </div>
        <div className="prop-row">
          <span className="prop-label">Assigned Rail</span>
          <span className="prop-value" style={{ color: '#3b82f6', fontWeight: 600 }}>
            {sn.railName}
          </span>
        </div>
        {rail && (
          <div className="prop-row">
            <span className="prop-label">Rail Properties</span>
            <span className="prop-value" style={{ color: '#94a3b8' }}>
              {rail.looped ? 'Looped' : rail.capped !== false ? 'Capped Ends' : 'Open Ends'} ·{' '}
              {rail.links?.length || 0} links
            </span>
          </div>
        )}
        {rail && rail.links && (
          <div className="prop-row">
            <span className="prop-label">Rail Path Nodes</span>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {rail.links.map((nid) => (
                <button
                  key={nid}
                  type="button"
                  className="inspector-node-chip"
                  onClick={() => onSelectNode && onSelectNode(nid)}
                  title={`Select Rail Link Node "${nid}"`}
                >
                  {nid} ↗
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="prop-row">
          <span className="prop-label">Attached to Rail</span>
          <span className="prop-value">{sn.attached ? 'Yes (Constrained)' : 'No'}</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Tolerance</span>
          <span className="prop-value">{sn.tolerance || 0} m</span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Spring Stiffness</span>
          <span className="prop-value">
            {typeof sn.spring === 'number' ? sn.spring.toLocaleString() : sn.spring} N/m
          </span>
        </div>
        <div className="prop-row">
          <span className="prop-label">Strength</span>
          <span className="prop-value">{sn.strength}</span>
        </div>
      </div>

      {sn.lineRange && (
        <Button
          variant="primary"
          size="md"
          className="inspector-full-btn"
          onClick={() =>
            onJumpToCode &&
            onJumpToCode(sn.lineRange[0] + 1, {
              partName: sn.partOrigin,
              filePath: jbeamParts?.[sn.partOrigin]?.__filePath,
              type: 'slidenode'
            })
          }
        >
          Jump to SlideNode in Source (Ln {sn.lineRange[0] + 1})
        </Button>
      )}
    </div>
  );
}

export function MechanismInspector({
  selectedMechanismInfo,
  onJumpToCode,
  onSelectNode,
  jbeamParts
}) {
  const mType = selectedMechanismInfo.type;
  const payload =
    selectedMechanismInfo.thruster ||
    selectedMechanismInfo.coupler ||
    selectedMechanismInfo.prop ||
    selectedMechanismInfo.light ||
    selectedMechanismInfo;
  const badgeStyles = {
    thruster: { label: 'THRUSTER', bg: '#f43f5e', fg: '#fff' },
    coupler: { label: 'COUPLER', bg: '#a855f7', fg: '#fff' },
    prop: { label: 'PROP AXIS', bg: '#38bdf8', fg: '#082f49' },
    light: { label: 'LIGHT / SPOTLIGHT', bg: '#fde047', fg: '#422006' }
  };
  const badge = badgeStyles[mType] || {
    label: String(mType || 'MECHANISM').toUpperCase(),
    bg: '#64748b',
    fg: '#fff'
  };

  return (
    <div className="inspector-panel">
      <div className="inspector-header">
        <span
          className="badge"
          style={{ backgroundColor: badge.bg, color: badge.fg, fontWeight: 700 }}
        >
          {badge.label}
        </span>
        <div className="inspector-title-row">
          <span className="inspector-title">
            {payload.func ||
              payload.couplerTag ||
              payload.control ||
              payload.id1 ||
              payload.idRef ||
              'Mechanism'}
          </span>
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-section-title">Anchor Nodes & Parameters</div>
        {['id1', 'id2', 'idRef', 'idX', 'idY'].map((key) =>
          payload[key] ? (
            <div className="prop-row" key={key}>
              <span className="prop-label">{key}:</span>
              <button
                type="button"
                className="inspector-node-chip"
                onClick={() => onSelectNode && onSelectNode(payload[key])}
              >
                {payload[key]} ↗
              </button>
            </div>
          ) : null
        )}
        {payload.mesh && (
          <div className="prop-row">
            <span className="prop-label">Mesh</span>
            <span className="prop-value">{payload.mesh}</span>
          </div>
        )}
        {payload.factor !== undefined && (
          <div className="prop-row">
            <span className="prop-label">Thrust Factor</span>
            <span className="prop-value">{payload.factor}</span>
          </div>
        )}
        {payload.thrustLimit !== undefined && (
          <div className="prop-row">
            <span className="prop-label">Thrust Limit</span>
            <span className="prop-value">{payload.thrustLimit} N</span>
          </div>
        )}
        {payload.couplerTag && (
          <div className="prop-row">
            <span className="prop-label">Coupler Tag</span>
            <span className="prop-value" style={{ color: '#a855f7', fontWeight: 600 }}>
              {payload.couplerTag}
            </span>
          </div>
        )}
        {payload.couplerStrength !== null && payload.couplerStrength !== undefined && (
          <div className="prop-row">
            <span className="prop-label">Coupler Strength</span>
            <span className="prop-value">{payload.couplerStrength}</span>
          </div>
        )}
        <div className="prop-row">
          <span className="prop-label">Part Origin</span>
          <span className="prop-value">{payload.partOrigin || 'Active Part'}</span>
        </div>
      </div>

      {payload.lineRange && (
        <Button
          variant="primary"
          size="md"
          className="inspector-full-btn"
          onClick={() =>
            onJumpToCode &&
            onJumpToCode(payload.lineRange[0] + 1, {
              partName: payload.partOrigin,
              filePath: jbeamParts?.[payload.partOrigin]?.__filePath,
              type: mType
            })
          }
        >
          Jump to {badge.label} in Source (Ln {payload.lineRange[0] + 1})
        </Button>
      )}
    </div>
  );
}
