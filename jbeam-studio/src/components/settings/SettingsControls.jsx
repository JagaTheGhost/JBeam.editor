import React from 'react';
import { CheckIcon } from '../Icons.jsx';
import { RangeSlider } from '../ui/index.js';

export const CATEGORIES = [
  { id: 'viewport', label: '3D Viewport & Shapes' },
  { id: 'editor', label: 'Code Editor' },
  { id: 'modeling', label: 'Modeling & Physics' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'general', label: 'General & BeamNG' },
  { id: 'sim', label: 'SimConnection' },
  { id: 'privacy', label: 'Privacy & Diagnostics' }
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
  sim: ['simHost', 'simPort', 'autoReloadSimOnSave', 'simPollIntervalMs'],
  privacy: [
    'defaultAttachDiagnostics',
    'diagnosticLogRetentionFiles',
    'crashDumpRetentionCount'
  ]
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
    <div className="settings-segmented" role="group">
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          aria-pressed={value === opt.value}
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
  return (
    <RangeSlider
      value={value}
      min={min}
      max={max}
      step={step}
      suffix={suffix}
      decimals={decimals}
      formatValue={formatValue}
      onChange={onChange}
    />
  );
}
