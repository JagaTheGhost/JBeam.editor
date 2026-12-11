import React from 'react';
import { DEFAULT_APP_SETTINGS } from '../../utils/appSettings.js';
import { FolderIcon } from '../Icons.jsx';
import {
  ToggleSwitch,
  SegmentedControl,
  SettingRow,
  SliderControl
} from './SettingsControls.jsx';

export function SettingsCategoryPanels({
  s,
  q,
  showCat,
  matches,
  update,
  resetCategory,
  onUpdateSettings,
  onResetBetaNotice
}) {
  return (
          <div className="settings-content">
            {showCat('viewport') && (
              <div className="settings-section-group">
                <div className="settings-section-head">
                  <h4>3D Viewport & Geometry</h4>
                  {!q && (
                    <button type="button" className="settings-reset-link" onClick={() => resetCategory('viewport')}>
                      Reset Section
                    </button>
                  )}
                </div>

                {matches('default camera projection perspective orthographic') && (
                  <SettingRow
                    title="Default Camera Projection"
                    description="Perspective gives 3D depth; Orthographic gives flat CAD blueprints."
                    modified={s.viewportProjection !== DEFAULT_APP_SETTINGS.viewportProjection}
                    control={
                      <SegmentedControl
                        value={s.viewportProjection}
                        onChange={(v) => update('viewportProjection', v)}
                        options={[
                          { value: 'perspective', label: 'Perspective' },
                          { value: 'orthographic', label: 'Ortho' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('node size scale') && (
                  <SettingRow
                    title="Node Size"
                    description="Size multiplier for node spheres in the viewport."
                    modified={s.nodeScale !== DEFAULT_APP_SETTINGS.nodeScale}
                    control={
                      <SliderControl
                        value={s.nodeScale} min={0.4} max={2.5} step={0.05}
                        decimals={2} suffix="x"
                        onChange={(v) => update('nodeScale', v)}
                      />
                    }
                  />
                )}

                {matches('beam width thickness 3d') && (
                  <SettingRow
                    title="Beam Width"
                    description="Stroke width multiplier for JBeam lines and actuators."
                    modified={s.beamThickness !== DEFAULT_APP_SETTINGS.beamThickness}
                    control={
                      <SliderControl
                        value={s.beamThickness} min={0.5} max={3.0} step={0.1}
                        decimals={2} suffix="x"
                        onChange={(v) => update('beamThickness', v)}
                      />
                    }
                  />
                )}

                {matches('triangle surface opacity') && (
                  <SettingRow
                    title="Default Triangle Opacity"
                    description="Default opacity for collision and aerodynamic triangle surfaces."
                    modified={s.triangleOpacity !== DEFAULT_APP_SETTINGS.triangleOpacity}
                    control={
                      <SliderControl
                        value={s.triangleOpacity ?? 0.32} min={0.04} max={0.9} step={0.02}
                        decimals={2}
                        onChange={(v) => update('triangleOpacity', v)}
                      />
                    }
                  />
                )}

                {matches('scene light intensity brightness') && (
                  <SettingRow
                    title="Scene Light Intensity"
                    description="Brightness multiplier for viewport key, fill, and hemisphere lights."
                    modified={s.lightIntensity !== DEFAULT_APP_SETTINGS.lightIntensity}
                    control={
                      <SliderControl
                        value={s.lightIntensity ?? 1.0} min={0.4} max={2.0} step={0.05}
                        decimals={2} suffix="x"
                        onChange={(v) => update('lightIntensity', v)}
                      />
                    }
                  />
                )}

                {matches('camera field of view fov') && (
                  <SettingRow
                    title="Viewport Camera FOV"
                    description="Perspective camera vertical field of view in degrees."
                    modified={s.viewportFov !== DEFAULT_APP_SETTINGS.viewportFov}
                    control={
                      <SliderControl
                        value={s.viewportFov} min={30} max={75} step={1}
                        suffix="°"
                        onChange={(v) => update('viewportFov', v)}
                      />
                    }
                  />
                )}

                {matches('camera orbit sensitivity speed') && (
                  <SettingRow
                    title="Camera Orbit Sensitivity"
                    description="Mouse orbit, pan, and zoom speed multiplier."
                    modified={s.cameraSensitivity !== DEFAULT_APP_SETTINGS.cameraSensitivity}
                    control={
                      <SliderControl
                        value={s.cameraSensitivity} min={0.4} max={2.0} step={0.1}
                        decimals={1} suffix="x"
                        onChange={(v) => update('cameraSensitivity', v)}
                      />
                    }
                  />
                )}

                {matches('default dae mesh opacity') && (
                  <SettingRow
                    title="Default 3D Mesh (.dae) Opacity"
                    description="Initial opacity of Collada meshes when loading a vehicle."
                    modified={s.daeOpacityDefault !== DEFAULT_APP_SETTINGS.daeOpacityDefault}
                    control={
                      <SliderControl
                        value={s.daeOpacityDefault} min={0.2} max={1.0} step={0.05}
                        decimals={2}
                        onChange={(v) => update('daeOpacityDefault', v)}
                      />
                    }
                  />
                )}

                {matches('render pixel ratio dpr performance') && (
                  <SettingRow
                    title="Render Resolution (DPR Cap)"
                    description="Cap device pixel ratio for smoother 3D FPS on 4K/HiDPI screens."
                    modified={s.viewportPixelRatioCap !== DEFAULT_APP_SETTINGS.viewportPixelRatioCap}
                    control={
                      <SegmentedControl
                        value={s.viewportPixelRatioCap}
                        onChange={(v) => update('viewportPixelRatioCap', v)}
                        options={[
                          { value: 1, label: '1.0x' },
                          { value: 1.5, label: '1.5x' },
                          { value: 2, label: '2.0x' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('viewport background theme editor gray charcoal cad slate pitch black') && (
                  <SettingRow
                    title="Viewport Background"
                    description="Shared 3D canvas background across JBeam, Assembly, Mechanical, and Systems workspaces."
                    modified={s.viewportBg !== DEFAULT_APP_SETTINGS.viewportBg}
                    control={
                      <SegmentedControl
                        value={s.viewportBg || 'editorGray'}
                        onChange={(v) => update('viewportBg', v)}
                        options={[
                          { value: 'editorGray', label: 'Editor Gray' },
                          { value: 'themeCharcoal', label: 'Charcoal' },
                          { value: 'blenderSlate', label: 'CAD Slate' },
                          { value: 'deepBlack', label: 'Pitch Black' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('show ground grid') && (
                  <SettingRow
                    title="Show Ground Grid"
                    description="Display the metric reference grid on Z=0."
                    modified={s.showGrid !== DEFAULT_APP_SETTINGS.showGrid}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.showGrid)}
                        onChange={(v) => update('showGrid', v)}
                        ariaLabel="Show Ground Grid"
                      />
                    }
                  />
                )}

                {matches('show orientation gizmo') && (
                  <SettingRow
                    title="Show Orientation Gizmo"
                    description="Display the interactive XYZ axis cube in the viewport corner."
                    modified={s.showGizmo !== DEFAULT_APP_SETTINGS.showGizmo}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.showGizmo)}
                        onChange={(v) => update('showGizmo', v)}
                        ariaLabel="Show Orientation Gizmo"
                      />
                    }
                  />
                )}

                {matches('show node labels default') && (
                  <SettingRow
                    title="Show Node Labels by Default"
                    description="Automatically show floating node ID labels when opening a vehicle."
                    modified={s.showNodeLabelsDefault !== DEFAULT_APP_SETTINGS.showNodeLabelsDefault}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.showNodeLabelsDefault)}
                        onChange={(v) => update('showNodeLabelsDefault', v)}
                        ariaLabel="Show Node Labels by Default"
                      />
                    }
                  />
                )}

                {matches('show surface backfaces double sided') && (
                  <SettingRow
                    title="Render Surface Backfaces"
                    description="Render both sides of triangles/quads; disable to spot inverted normals."
                    modified={s.showBackfaces !== DEFAULT_APP_SETTINGS.showBackfaces}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.showBackfaces)}
                        onChange={(v) => update('showBackfaces', v)}
                        ariaLabel="Render Surface Backfaces"
                      />
                    }
                  />
                )}
              </div>
            )}

            {showCat('editor') && (
              <div className="settings-section-group">
                <div className="settings-section-head">
                  <h4>Monaco Source Editor</h4>
                  {!q && (
                    <button type="button" className="settings-reset-link" onClick={() => resetCategory('editor')}>
                      Reset Section
                    </button>
                  )}
                </div>

                {matches('font size') && (
                  <SettingRow
                    title="Editor Font Size"
                    description="Font size for the primary JBeam code editor."
                    modified={s.editorFontSize !== DEFAULT_APP_SETTINGS.editorFontSize}
                    control={
                      <SliderControl
                        value={s.editorFontSize} min={11} max={20} step={1}
                        suffix="px"
                        onChange={(v) => update('editorFontSize', v)}
                      />
                    }
                  />
                )}

                {matches('tab size spaces indentation') && (
                  <SettingRow
                    title="Tab Size"
                    description="Spaces inserted per indentation level."
                    modified={s.editorTabSize !== DEFAULT_APP_SETTINGS.editorTabSize}
                    control={
                      <SegmentedControl
                        value={s.editorTabSize}
                        onChange={(v) => update('editorTabSize', v)}
                        options={[
                          { value: 2, label: '2 Spaces' },
                          { value: 4, label: '4 Spaces' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('word wrap') && (
                  <SettingRow
                    title="Word Wrap"
                    description="Wrap long JBeam table rows at the editor viewport edge."
                    modified={s.editorWordWrap !== DEFAULT_APP_SETTINGS.editorWordWrap}
                    control={
                      <SegmentedControl
                        value={s.editorWordWrap}
                        onChange={(v) => update('editorWordWrap', v)}
                        options={[
                          { value: 'off', label: 'Off' },
                          { value: 'on', label: 'On' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('line numbers relative') && (
                  <SettingRow
                    title="Line Numbers"
                    description="Gutter line numbering style."
                    modified={s.editorLineNumbers !== DEFAULT_APP_SETTINGS.editorLineNumbers}
                    control={
                      <SegmentedControl
                        value={s.editorLineNumbers}
                        onChange={(v) => update('editorLineNumbers', v)}
                        options={[
                          { value: 'on', label: 'On' },
                          { value: 'relative', label: 'Rel' },
                          { value: 'off', label: 'Off' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('whitespace render') && (
                  <SettingRow
                    title="Render Whitespace"
                    description="Show subtle dots for spaces and tabs."
                    modified={s.editorWhitespace !== DEFAULT_APP_SETTINGS.editorWhitespace}
                    control={
                      <SegmentedControl
                        value={s.editorWhitespace}
                        onChange={(v) => update('editorWhitespace', v)}
                        options={[
                          { value: 'none', label: 'None' },
                          { value: 'selection', label: 'Select' },
                          { value: 'boundary', label: 'All' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('show minimap') && (
                  <SettingRow
                    title="Show Minimap"
                    description="Display the code overview minimap on the right edge."
                    modified={s.editorMinimap !== DEFAULT_APP_SETTINGS.editorMinimap}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.editorMinimap)}
                        onChange={(v) => update('editorMinimap', v)}
                        ariaLabel="Show Minimap"
                      />
                    }
                  />
                )}

                {matches('bracket pair colorization indent guides') && (
                  <SettingRow
                    title="Bracket Colors & Indent Guides"
                    description="Colorize matching brackets and show vertical indent guides."
                    modified={s.editorBracketGuides !== DEFAULT_APP_SETTINGS.editorBracketGuides}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.editorBracketGuides)}
                        onChange={(v) => update('editorBracketGuides', v)}
                        ariaLabel="Bracket Colors & Indent Guides"
                      />
                    }
                  />
                )}

                {matches('inline hover documentation tooltips') && (
                  <SettingRow
                    title="JBeam Hover Documentation"
                    description="Show BeamNG property descriptions when hovering keywords in code."
                    modified={s.editorHoverDocs !== DEFAULT_APP_SETTINGS.editorHoverDocs}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.editorHoverDocs)}
                        onChange={(v) => update('editorHoverDocs', v)}
                        ariaLabel="JBeam Hover Documentation"
                      />
                    }
                  />
                )}

                {matches('smooth scrolling cursor animation') && (
                  <SettingRow
                    title="Smooth Scrolling & Caret"
                    description="Animate cursor movement and editor scrolling."
                    modified={s.editorSmoothScrolling !== DEFAULT_APP_SETTINGS.editorSmoothScrolling}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.editorSmoothScrolling)}
                        onChange={(v) => update('editorSmoothScrolling', v)}
                        ariaLabel="Smooth Scrolling & Caret"
                      />
                    }
                  />
                )}

                {matches('auto close brackets quotes') && (
                  <SettingRow
                    title="Auto-Close Brackets & Quotes"
                    description="Automatically insert matching ], }, and quotes while typing."
                    modified={s.editorAutoCloseBrackets !== DEFAULT_APP_SETTINGS.editorAutoCloseBrackets}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.editorAutoCloseBrackets)}
                        onChange={(v) => update('editorAutoCloseBrackets', v)}
                        ariaLabel="Auto-Close Brackets & Quotes"
                      />
                    }
                  />
                )}

                {matches('highlight active line') && (
                  <SettingRow
                    title="Highlight Active Line"
                    description="Highlight the current cursor line in the code editor."
                    modified={s.editorHighlightActiveLine !== DEFAULT_APP_SETTINGS.editorHighlightActiveLine}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.editorHighlightActiveLine)}
                        onChange={(v) => update('editorHighlightActiveLine', v)}
                        ariaLabel="Highlight Active Line"
                      />
                    }
                  />
                )}

                {matches('font ligatures') && (
                  <SettingRow
                    title="Font Ligatures"
                    description="Enable programming ligatures if supported by your monospace font."
                    modified={s.editorFontLigatures !== DEFAULT_APP_SETTINGS.editorFontLigatures}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.editorFontLigatures)}
                        onChange={(v) => update('editorFontLigatures', v)}
                        ariaLabel="Font Ligatures"
                      />
                    }
                  />
                )}
              </div>
            )}

            {showCat('modeling') && (
              <div className="settings-section-group">
                <div className="settings-section-head">
                  <h4>Modeling, Symmetry & Physics Defaults</h4>
                  {!q && (
                    <button type="button" className="settings-reset-link" onClick={() => resetCategory('modeling')}>
                      Reset Section
                    </button>
                  )}
                </div>

                {matches('default x-mirror symmetry') && (
                  <SettingRow
                    title="Default X-Mirror Symmetry"
                    description="Mirror node moves, additions, and renames across X=0 by default."
                    modified={s.defaultSymmetry !== DEFAULT_APP_SETTINGS.defaultSymmetry}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.defaultSymmetry)}
                        onChange={(v) => update('defaultSymmetry', v)}
                        ariaLabel="Default X-Mirror Symmetry"
                      />
                    }
                  />
                )}

                {matches('auto select mirrored pair') && (
                  <SettingRow
                    title="Auto-Select Mirrored Pair"
                    description="Automatically include opposite-side X-mirror nodes in selection."
                    modified={s.autoSelectMirrorPair !== DEFAULT_APP_SETTINGS.autoSelectMirrorPair}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.autoSelectMirrorPair)}
                        onChange={(v) => update('autoSelectMirrorPair', v)}
                        ariaLabel="Auto-Select Mirrored Pair"
                      />
                    }
                  />
                )}

                {matches('symmetry match tolerance') && (
                  <SettingRow
                    title="Symmetry Match Tolerance"
                    description="Maximum distance when pairing opposite-side nodes."
                    modified={s.symmetryTolerance !== DEFAULT_APP_SETTINGS.symmetryTolerance}
                    control={
                      <SegmentedControl
                        value={s.symmetryTolerance}
                        onChange={(v) => update('symmetryTolerance', v)}
                        options={[
                          { value: 0.001, label: '1mm' },
                          { value: 0.005, label: '5mm' },
                          { value: 0.01, label: '1cm' },
                          { value: 0.05, label: '5cm' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('default grid snap') && (
                  <SettingRow
                    title="Default Grid Snap"
                    description="Initial snap increment when moving or creating nodes in 3D."
                    modified={s.defaultGridSnap !== DEFAULT_APP_SETTINGS.defaultGridSnap}
                    control={
                      <SegmentedControl
                        value={s.defaultGridSnap}
                        onChange={(v) => update('defaultGridSnap', v)}
                        options={[
                          { value: 0.01, label: '0.01m' },
                          { value: 0.05, label: '0.05m' },
                          { value: 0.1, label: '0.10m' },
                          { value: 0.25, label: '0.25m' },
                          { value: 0.5, label: '0.50m' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('default node weight kg') && (
                  <SettingRow
                    title="Default Node Weight"
                    description="Fallback nodeWeight (kg) used for newly created nodes."
                    modified={s.defaultNodeWeight !== DEFAULT_APP_SETTINGS.defaultNodeWeight}
                    control={
                      <SliderControl
                        value={s.defaultNodeWeight} min={0.5} max={30} step={0.5}
                        decimals={1} suffix="kg"
                        onChange={(v) => update('defaultNodeWeight', v)}
                      />
                    }
                  />
                )}

                {matches('default beam spring stiffness') && (
                  <SettingRow
                    title="Default Beam Spring"
                    description="Fallback beamSpring (N/m) for newly created beams."
                    modified={s.defaultBeamSpring !== DEFAULT_APP_SETTINGS.defaultBeamSpring}
                    control={
                      <SliderControl
                        value={s.defaultBeamSpring} min={250000} max={5000000} step={250000}
                        formatValue={(v) => `${(v / 1000000).toFixed(2)}M`}
                        onChange={(v) => update('defaultBeamSpring', v)}
                      />
                    }
                  />
                )}

                {matches('default beam damp damping') && (
                  <SettingRow
                    title="Default Beam Damping"
                    description="Fallback beamDamp for newly created beams."
                    modified={s.defaultBeamDamp !== DEFAULT_APP_SETTINGS.defaultBeamDamp}
                    control={
                      <SliderControl
                        value={s.defaultBeamDamp} min={20} max={400} step={10}
                        onChange={(v) => update('defaultBeamDamp', v)}
                      />
                    }
                  />
                )}

                {matches('strict jbeam reference validation') && (
                  <SettingRow
                    title="Strict JBeam Reference Validation"
                    description="Flag cross-part or missing node references as errors."
                    modified={s.strictValidation !== DEFAULT_APP_SETTINGS.strictValidation}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.strictValidation)}
                        onChange={(v) => update('strictValidation', v)}
                        ariaLabel="Strict JBeam Reference Validation"
                      />
                    }
                  />
                )}

                {matches('auto highlight code 3d selection') && (
                  <SettingRow
                    title="Auto-Jump Code on 3D Select"
                    description="Highlight & scroll to the matching line in Monaco when clicking 3D elements."
                    modified={s.autoHighlightCodeOn3DSelect !== DEFAULT_APP_SETTINGS.autoHighlightCodeOn3DSelect}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.autoHighlightCodeOn3DSelect)}
                        onChange={(v) => update('autoHighlightCodeOn3DSelect', v)}
                        ariaLabel="Auto-Jump Code on 3D Select"
                      />
                    }
                  />
                )}
              </div>
            )}

            {showCat('accessibility') && (
              <div className="settings-section-group">
                <div className="settings-section-head">
                  <h4>Accessibility</h4>
                  {!q && (
                    <button type="button" className="settings-reset-link" onClick={() => resetCategory('accessibility')}>
                      Reset Section
                    </button>
                  )}
                </div>

                {matches('ui scale zoom text size interface') && (
                  <SettingRow
                    title="Interface Scale"
                    description="Scale panels, toolbars, and text across all workspaces."
                    modified={s.uiScale !== DEFAULT_APP_SETTINGS.uiScale}
                    control={
                      <SegmentedControl
                        value={s.uiScale}
                        onChange={(v) => update('uiScale', v)}
                        options={[
                          { value: 0.9, label: '90%' },
                          { value: 1, label: '100%' },
                          { value: 1.1, label: '110%' },
                          { value: 1.2, label: '120%' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('high contrast border text legibility') && (
                  <SettingRow
                    title="High Contrast UI"
                    description="Increase panel border contrast, selection highlights, and text legibility."
                    modified={s.highContrastUi !== DEFAULT_APP_SETTINGS.highContrastUi}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.highContrastUi)}
                        onChange={(v) => update('highContrastUi', v)}
                        ariaLabel="High Contrast UI"
                      />
                    }
                  />
                )}

                {matches('reduced motion animation transitions') && (
                  <SettingRow
                    title="Reduced Motion"
                    description="Minimize UI transitions and snap openables immediately."
                    modified={s.reducedMotion !== DEFAULT_APP_SETTINGS.reducedMotion}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.reducedMotion)}
                        onChange={(v) => update('reducedMotion', v)}
                        ariaLabel="Reduced Motion"
                      />
                    }
                  />
                )}

                {matches('keyboard focus rings outline tab navigation') && (
                  <SettingRow
                    title="Always Show Focus Rings"
                    description="Keep clear keyboard navigation outlines visible on buttons and inputs."
                    modified={s.alwaysShowFocusRings !== DEFAULT_APP_SETTINGS.alwaysShowFocusRings}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.alwaysShowFocusRings)}
                        onChange={(v) => update('alwaysShowFocusRings', v)}
                        ariaLabel="Always Show Focus Rings"
                      />
                    }
                  />
                )}

                {matches('larger controls hit targets padding') && (
                  <SettingRow
                    title="Larger Hit Targets"
                    description="Increase button and tree-row padding for easier clicking."
                    modified={s.largeHitTargets !== DEFAULT_APP_SETTINGS.largeHitTargets}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.largeHitTargets)}
                        onChange={(v) => update('largeHitTargets', v)}
                        ariaLabel="Larger Hit Targets"
                      />
                    }
                  />
                )}
              </div>
            )}

            {showCat('general') && (
              <div className="settings-section-group">
                <div className="settings-section-head">
                  <h4>Workspace, Updates & BeamNG Integration</h4>
                  {!q && (
                    <button type="button" className="settings-reset-link" onClick={() => resetCategory('general')}>
                      Reset Section
                    </button>
                  )}
                </div>

                {matches('default author name modder') && (
                  <SettingRow
                    title="Default Mod Author Name"
                    description="Pre-filled author name when creating new vehicle mod projects."
                    modified={s.defaultAuthor !== DEFAULT_APP_SETTINGS.defaultAuthor}
                    control={
                      <input
                        type="text"
                        className="wizard-input"
                        value={s.defaultAuthor || ''}
                        onChange={(e) => update('defaultAuthor', e.target.value)}
                        style={{ width: 160 }}
                      />
                    }
                  />
                )}

                {matches('max recent workspaces history') && (
                  <SettingRow
                    title="Recent Workspaces Limit"
                    description="Maximum number of recent project folders remembered."
                    modified={s.maxRecentWorkspaces !== DEFAULT_APP_SETTINGS.maxRecentWorkspaces}
                    control={
                      <SegmentedControl
                        value={s.maxRecentWorkspaces}
                        onChange={(v) => update('maxRecentWorkspaces', v)}
                        options={[
                          { value: 5, label: '5' },
                          { value: 8, label: '8' },
                          { value: 12, label: '12' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('restore last workspace tabs startup') && (
                  <SettingRow
                    title="Restore Workspace on Startup"
                    description="Re-open your last vehicle folder and open editor tabs."
                    modified={s.restoreWorkspaceOnStartup !== DEFAULT_APP_SETTINGS.restoreWorkspaceOnStartup}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.restoreWorkspaceOnStartup)}
                        onChange={(v) => update('restoreWorkspaceOnStartup', v)}
                        ariaLabel="Restore Workspace on Startup"
                      />
                    }
                  />
                )}

                {matches('auto load common parts') && (
                  <SettingRow
                    title="Auto-Load Common Parts"
                    description="Automatically resolve vehicles/common parts when permission is granted."
                    modified={s.autoLoadCommonParts !== DEFAULT_APP_SETTINGS.autoLoadCommonParts}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.autoLoadCommonParts)}
                        onChange={(v) => update('autoLoadCommonParts', v)}
                        ariaLabel="Auto-Load Common Parts"
                      />
                    }
                  />
                )}

                {matches('common parts slot dropdowns assembly') && (
                  <SettingRow
                    title="Include Common+ Parts in Slot Dropdowns"
                    description="Show official BeamNG vehicles/common parts inside Assembly slot dropdown lists."
                    modified={s.includeCommonInSlotDropdowns !== DEFAULT_APP_SETTINGS.includeCommonInSlotDropdowns}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.includeCommonInSlotDropdowns)}
                        onChange={(v) => update('includeCommonInSlotDropdowns', v)}
                        ariaLabel="Include Common+ Parts in Slot Dropdowns"
                      />
                    }
                  />
                )}

                {matches('auto check updates launch') && (
                  <SettingRow
                    title="Auto-Check for Updates"
                    description="Check GitHub releases for JBeam Studio updates on startup."
                    modified={s.autoCheckUpdates !== DEFAULT_APP_SETTINGS.autoCheckUpdates}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.autoCheckUpdates)}
                        onChange={(v) => update('autoCheckUpdates', v)}
                        ariaLabel="Auto-Check for Updates"
                      />
                    }
                  />
                )}

                {matches('confirm element deletions') && (
                  <SettingRow
                    title="Confirm Element Deletions"
                    description="Ask before deleting nodes, beams, or surfaces."
                    modified={s.confirmDeletes !== DEFAULT_APP_SETTINGS.confirmDeletes}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.confirmDeletes)}
                        onChange={(v) => update('confirmDeletes', v)}
                        ariaLabel="Confirm Element Deletions"
                      />
                    }
                  />
                )}

                {onResetBetaNotice && matches('early beta safety notice') && (
                  <SettingRow
                    title="Early Beta Safety Notice"
                    description="Re-display the startup safety & backup reminder."
                    control={
                      <button type="button" className="modal-btn secondary" onClick={onResetBetaNotice}>
                        Show Notice
                      </button>
                    }
                  />
                )}

                {matches('beamng common parts vehicles/common install folder') && (
                  <div className="settings-subcard">
                    <div className="settings-subcard-title">BeamNG.drive Common Parts (<code>vehicles/common</code>)</div>
                    <div className="settings-row-desc" style={{ marginBottom: 4 }}>
                      Allow read-only access to your BeamNG.drive install folder to resolve official shared wheels, tires, brakes, and common parts.
                    </div>
                    <SettingRow
                      title="Enable Common Parts Access"
                      modified={s.beamngCommonAccess !== DEFAULT_APP_SETTINGS.beamngCommonAccess}
                      control={
                        <ToggleSwitch
                          checked={s.beamngCommonAccess === 'granted'}
                          onChange={(v) => update('beamngCommonAccess', v ? 'granted' : 'denied')}
                          ariaLabel="Enable Common Parts Access"
                        />
                      }
                    />
                    <div className="folder-picker-row" style={{ marginTop: 4 }}>
                      <input
                        type="text"
                        className="wizard-input folder-path-input"
                        value={s.beamngGamePath || ''}
                        onChange={(e) => update('beamngGamePath', e.target.value)}
                        placeholder="e.g. D:\BeamNGDrive\current or E:\SteamLibrary\...\BeamNG.drive"
                      />
                      {(window.jbeamAPI?.pickBeamngFolder || window.jbeamAPI?.openFolderDialog) && (
                        <button
                          type="button"
                          className="folder-picker-btn"
                          onClick={async () => {
                            const picker = window.jbeamAPI.pickBeamngFolder || window.jbeamAPI.openFolderDialog;
                            const res = await picker();
                            if (!res?.canceled && res?.folderPath) {
                              onUpdateSettings({ ...s, beamngGamePath: res.folderPath, beamngCommonAccess: 'granted' });
                            }
                          }}
                        >
                          <FolderIcon size={13} />
                          <span>Browse...</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {showCat('sim') && (
              <div className="settings-section-group">
                <div className="settings-section-head">
                  <h4>BeamNG.drive Live SimConnection</h4>
                  {!q && (
                    <button type="button" className="settings-reset-link" onClick={() => resetCategory('sim')}>
                      Reset Section
                    </button>
                  )}
                </div>

                {matches('sim host ip localhost') && (
                  <SettingRow
                    title="Sim Host"
                    description="TCP/WebSocket host running the BeamNG.drive JBeam bridge."
                    modified={s.simHost !== DEFAULT_APP_SETTINGS.simHost}
                    control={
                      <input
                        type="text"
                        className="wizard-input wizard-mono"
                        value={s.simHost}
                        onChange={(e) => update('simHost', e.target.value)}
                        style={{ width: 150 }}
                      />
                    }
                  />
                )}

                {matches('sim port') && (
                  <SettingRow
                    title="Sim Port"
                    description="Port used for live telemetry and vehicle reload."
                    modified={s.simPort !== DEFAULT_APP_SETTINGS.simPort}
                    control={
                      <input
                        type="number"
                        className="wizard-input wizard-mono"
                        value={s.simPort}
                        onChange={(e) => update('simPort', Number(e.target.value))}
                        style={{ width: 110 }}
                      />
                    }
                  />
                )}

                {matches('telemetry sync rate poll interval') && (
                  <SettingRow
                    title="Telemetry Sync Rate"
                    description="Live node polling interval when connected to BeamNG."
                    modified={s.simPollIntervalMs !== DEFAULT_APP_SETTINGS.simPollIntervalMs}
                    control={
                      <SegmentedControl
                        value={s.simPollIntervalMs}
                        onChange={(v) => update('simPollIntervalMs', v)}
                        options={[
                          { value: 50, label: '20 Hz' },
                          { value: 100, label: '10 Hz' },
                          { value: 250, label: '4 Hz' }
                        ]}
                      />
                    }
                  />
                )}

                {matches('auto reload vehicle on save ctrl+s') && (
                  <SettingRow
                    title="Auto-Reload Vehicle on Save (Ctrl+S)"
                    description="Automatically trigger Ctrl+R in BeamNG.drive after saving a JBeam file."
                    modified={s.autoReloadSimOnSave !== DEFAULT_APP_SETTINGS.autoReloadSimOnSave}
                    control={
                      <ToggleSwitch
                        checked={Boolean(s.autoReloadSimOnSave)}
                        onChange={(v) => update('autoReloadSimOnSave', v)}
                        ariaLabel="Auto-Reload Vehicle on Save"
                      />
                    }
                  />
                )}
              </div>
            )}
          </div>
  );
}
