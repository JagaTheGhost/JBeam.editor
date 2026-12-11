import React from 'react';
import { CheckIcon } from '../Icons.jsx';

export const CATEGORIES = [
  { id: 'viewport', label: '3D Viewport & Shapes' },
  { id: 'editor', label: 'Code Editor' },
  { id: 'modeling', label: 'Modeling & Physics' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'general', label: 'General & BeamNG' },
  { id: 'sim', label: 'SimConnection' }
];

export const CATEGORY_KEYS = {
  viewport: [
    'viewportBg',
    'nodeShapeMode',
    'beamShapeMode',
    'nodeScale',
    'beamThickness',
    'triangleOpacity',
    'lightIntensity',
    'showGrid',
    'showGizmo',
    'viewportFov',
    'viewportPixelRatioCap',
    'daeOpacityDefault',
    'viewportProjection',
    'cameraSensitivity',
    'showNodeLabelsDefault',
    'showBackfaces'
  ],
  editor: [
    'editorFontSize',
    'editorTabSize',
    'editorWordWrap',
    'editorMinimap',
    'editorLineNumbers',
    'editorBracketGuides',
    'editorHoverDocs',
    'editorWhitespace',
    'editorFontLigatures',
    'editorSmoothScrolling',
    'editorAutoCloseBrackets',
    'editorHighlightActiveLine'
  ],
  modeling: [
    'defaultSymmetry',
    'symmetryTolerance',
    'defaultGridSnap',
    'strictValidation',
    'autoHighlightCodeOn3DSelect',
    'autoSelectMirrorPair',
    'defaultNodeWeight',
    'defaultBeamSpring',
    'defaultBeamDamp'
  ],
  general: [
    'restoreWorkspaceOnStartup',
    'autoCheckUpdates',
    'confirmDeletes',
    'autoLoadCommonParts',
    'includeCommonInSlotDropdowns',
    'defaultAuthor',
    'maxRecentWorkspaces',
    'beamngCommonAccess',
    'beamngGamePath'
  ],
  accessibility: [
    'uiScale',
    'highContrastUi',
    'reducedMotion',
    'alwaysShowFocusRings',
    'largeHitTargets'
  ],
  sim: ['simHost', 'simPort', 'autoReloadSimOnSave', 'simPollIntervalMs']
};

export function ToggleSwitch({ checked, onChange, ariaLabel }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`settings-checkbox ${checked ? 'checked' : ''}`}
    >
      {checked && <CheckIcon size={11} />}
    </button>
  );
}

export function SegmentedControl({ options, value, onChange }) {
  return (
    <div className="settings-segmented">
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`settings-seg-btn ${value === opt.value ? 'active' : ''}`}
          title={opt.title}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function SettingRow({ title, description, control, modified }) {
  return (
    <div className="settings-row">
      <div className="settings-row-info">
        <div className="settings-row-title">
          <span>{title}</span>
          {modified && <span className="settings-modified-dot" title="Modified from default" />}
        </div>
        {description && <div className="settings-row-desc">{description}</div>}
      </div>
      <div className="settings-row-control">{control}</div>
    </div>
  );
}

export function SliderControl({
  value,
  min,
  max,
  step,
  suffix = '',
  decimals = 0,
  formatValue = null,
  onChange
}) {
  const numVal = Number(value);
  const pct = Math.max(0, Math.min(100, ((numVal - min) / (max - min)) * 100));
  const formatted = formatValue
    ? formatValue(numVal)
    : `${decimals > 0 ? numVal.toFixed(decimals) : String(numVal)}${suffix}`;

  return (
    <div className="settings-slider-wrap">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={numVal}
        onChange={(e) => onChange(Number(e.target.value))}
        className="settings-slider"
        style={{ '--slider-pct': `${pct}%` }}
      />
      <span className="settings-slider-badge">{formatted}</span>
    </div>
  );
}
