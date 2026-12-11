import React, { useState } from 'react';
import { CloseIcon, FolderIcon, CubeIcon } from '../../components/Icons.jsx';
import {
  VEHICLE_ARCHETYPES,
  sanitizeVehicleId,
  generateVehicleModFiles
} from './vehicleTemplateGenerator.js';

const DRIVETRAIN_OPTIONS = [
  { id: 'rwd', label: 'RWD', title: 'Rear-Wheel Drive' },
  { id: 'fwd', label: 'FWD', title: 'Front-Wheel Drive' },
  { id: 'awd', label: 'AWD', title: 'All-Wheel / 4WD' }
];

export function NewVehicleModal({ isOpen, onClose, currentWorkspacePath, onVehicleCreated }) {
  const defaultPreset = VEHICLE_ARCHETYPES.sports;
  const [vehicleName, setVehicleName] = useState('Apex GT');
  const [vehicleId, setVehicleId] = useState('apex_gt');
  const [idTouched, setIdTouched] = useState(false);
  const [author, setAuthor] = useState('BeamModder');
  const [archetype, setArchetype] = useState(defaultPreset.id);
  const [drivetrain, setDrivetrain] = useState(defaultPreset.drivetrain);
  const [wheelbase, setWheelbase] = useState(String(defaultPreset.wheelbase));
  const [trackWidth, setTrackWidth] = useState(String(defaultPreset.trackWidth));
  const [useModFolderLayout, setUseModFolderLayout] = useState(true);
  const [includeStarterDae, setIncludeStarterDae] = useState(true);
  const [customFolder, setCustomFolder] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleNameChange = (e) => {
    const val = e.target.value;
    setVehicleName(val);
    if (!idTouched) {
      setVehicleId(sanitizeVehicleId(val));
    }
  };

  const handleIdChange = (e) => {
    setIdTouched(true);
    setVehicleId(e.target.value);
  };

  const handleArchetypeChange = (nextId) => {
    setArchetype(nextId);
    const preset = VEHICLE_ARCHETYPES[nextId];
    if (preset) {
      setDrivetrain(preset.drivetrain);
      setWheelbase(String(preset.wheelbase));
      setTrackWidth(String(preset.trackWidth));
    }
  };

  const handleSelectFolder = async () => {
    const picker = window.jbeamAPI?.pickBeamngFolder || window.jbeamAPI?.openFolderDialog;
    if (picker) {
      try {
        const res = await picker();
        if (res && !res.canceled && res.folderPath) {
          setCustomFolder(res.folderPath);
        }
      } catch (err) {
        console.error('Error selecting target folder:', err);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanId = sanitizeVehicleId(vehicleId);
    if (!cleanId) {
      setErrorMsg('Please enter a valid internal vehicle ID.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const parsedWheelbase = Number.parseFloat(wheelbase);
      const parsedTrack = Number.parseFloat(trackWidth);

      const files = generateVehicleModFiles({
        vehicleId: cleanId,
        vehicleName,
        author,
        archetype,
        drivetrain,
        wheelbase:
          Number.isFinite(parsedWheelbase) && parsedWheelbase > 0 ? parsedWheelbase : undefined,
        trackWidth: Number.isFinite(parsedTrack) && parsedTrack > 0 ? parsedTrack : undefined,
        useModFolderLayout,
        includeStarterDae
      });

      const prefix = useModFolderLayout ? `vehicles/${cleanId}/` : '';
      const mainJBeamKey = `${prefix}${cleanId}.jbeam`;
      const daeKey = `${prefix}${cleanId}.dae`;

      const baseTarget = (customFolder || currentWorkspacePath || '').replace(/[\\/]+$/, '');
      const projectTargetDir = baseTarget ? `${baseTarget}/${cleanId}` : cleanId;

      if (window.jbeamAPI?.createVehicleProject) {
        const res = await window.jbeamAPI.createVehicleProject({
          targetDir: projectTargetDir,
          vehicleId: cleanId,
          files
        });

        if (res.success) {
          onVehicleCreated({
            folderPath: res.folderPath,
            files: res.files,
            vehicleId: cleanId,
            mainJBeamContent: files[mainJBeamKey],
            mainJBeamPath: `${res.folderPath}/${mainJBeamKey}`,
            daeContent: includeStarterDae ? files[daeKey] : undefined,
            daeFileName: includeStarterDae ? `${cleanId}.dae` : undefined
          });
          onClose();
        } else {
          setErrorMsg(res.error || 'Failed to create vehicle project.');
        }
      } else {
        onVehicleCreated({
          folderPath: customFolder || cleanId,
          files: Object.keys(files),
          vehicleId: cleanId,
          mainJBeamContent: files[mainJBeamKey],
          mainJBeamPath: mainJBeamKey,
          daeContent: includeStarterDae ? files[daeKey] : undefined,
          daeFileName: includeStarterDae ? `${cleanId}.dae` : undefined
        });
        onClose();
      }
    } catch (err) {
      setErrorMsg(err.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isMinimal = archetype === 'prop' || archetype === 'none';
  const cleanIdPreview = sanitizeVehicleId(vehicleId) || 'new_vehicle';
  const basePath = customFolder || currentWorkspacePath;
  const destinationPreview = basePath
    ? useModFolderLayout
      ? `${basePath}\\${cleanIdPreview}\\vehicles\\${cleanIdPreview}`
      : `${basePath}\\${cleanIdPreview}`
    : useModFolderLayout
      ? `${cleanIdPreview}\\vehicles\\${cleanIdPreview}`
      : cleanIdPreview;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-container vehicle-wizard-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <CubeIcon size={17} className="modal-icon" />
            <h3 className="modal-title">New Vehicle Mod Project</h3>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} title="Close">
            <CloseIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="wizard-form">
          <div className="modal-body">
            {errorMsg && <div className="wizard-error-banner">{errorMsg}</div>}

            {/* Section 1: Vehicle Identity */}
            <div className="wizard-section">
              <div className="wizard-section-label">IDENTITY</div>
              <div className="wizard-specs-grid">
                <div className="wizard-form-group">
                  <label>Display Name</label>
                  <input
                    type="text"
                    required
                    value={vehicleName}
                    onChange={handleNameChange}
                    placeholder="e.g., Apex GT"
                    className="wizard-input"
                  />
                </div>

                <div className="wizard-form-group">
                  <label>Vehicle ID</label>
                  <input
                    type="text"
                    required
                    value={vehicleId}
                    onChange={handleIdChange}
                    placeholder="e.g., apex_gt"
                    className="wizard-input wizard-mono"
                  />
                </div>

                <div className="wizard-form-group">
                  <label>Author</label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="BeamModder"
                    className="wizard-input"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Archetype Preset */}
            <div className="wizard-section">
              <div className="wizard-section-label">ARCHETYPE PRESET</div>
              <div className="archetype-selector archetype-grid">
                {Object.values(VEHICLE_ARCHETYPES).map((preset) => {
                  const selected = archetype === preset.id;
                  const badgeText =
                    preset.id === 'prop'
                      ? 'Static / Rigid'
                      : preset.id === 'none'
                        ? 'Empty'
                        : `${preset.wheelbase.toFixed(2)}m · ${preset.drivetrain.toUpperCase()}`;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleArchetypeChange(preset.id)}
                      className={`wizard-preset-card ${selected ? 'selected' : ''}`}
                    >
                      <div className="wizard-preset-top">
                        <span className="wizard-preset-title">
                          <span className={`wizard-preset-dot ${selected ? 'active' : ''}`} />
                          {preset.label}
                        </span>
                        <span className="wizard-preset-badge">{badgeText}</span>
                      </div>
                      <span className="wizard-preset-desc">{preset.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 3: Chassis Specs & Output Options */}
            <div className="wizard-section">
              <div className="wizard-section-label">
                {isMinimal ? 'PROJECT OPTIONS' : 'CHASSIS SPECS & OPTIONS'}
              </div>

              {!isMinimal && (
                <div className="wizard-specs-grid">
                  <div className="wizard-form-group">
                    <label>Drivetrain</label>
                    <div className="wizard-segmented" role="group" aria-label="Drivetrain">
                      {DRIVETRAIN_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.title}
                          onClick={() => setDrivetrain(opt.id)}
                          className={`wizard-seg-btn ${drivetrain === opt.id ? 'active' : ''}`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="wizard-form-group">
                    <label>Wheelbase (m)</label>
                    <input
                      type="number"
                      step="0.05"
                      min="1.2"
                      max="5.5"
                      value={wheelbase}
                      onChange={(e) => setWheelbase(e.target.value)}
                      className="wizard-input wizard-mono"
                    />
                  </div>

                  <div className="wizard-form-group">
                    <label>Track Width (m)</label>
                    <input
                      type="number"
                      step="0.02"
                      min="0.9"
                      max="2.5"
                      value={trackWidth}
                      onChange={(e) => setTrackWidth(e.target.value)}
                      className="wizard-input wizard-mono"
                    />
                  </div>
                </div>
              )}

              <div className="wizard-toggles-grid">
                <button
                  type="button"
                  onClick={() => setUseModFolderLayout((v) => !v)}
                  className={`wizard-toggle-chip ${useModFolderLayout ? 'active' : ''}`}
                >
                  <span className="wizard-toggle-switch" />
                  <span>
                    Mod Folder Layout (<code>vehicles/{cleanIdPreview}/</code>)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIncludeStarterDae((v) => !v)}
                  className={`wizard-toggle-chip ${includeStarterDae ? 'active' : ''}`}
                >
                  <span className="wizard-toggle-switch" />
                  <span>
                    Starter 3D Mesh (<code>{cleanIdPreview}.dae</code>)
                  </span>
                </button>
              </div>
            </div>

            {/* Section 4: Destination */}
            <div className="wizard-section">
              <div className="wizard-section-label">DESTINATION</div>
              <div className="folder-picker-row">
                <input
                  type="text"
                  readOnly
                  value={destinationPreview}
                  className="wizard-input folder-path-input"
                />
                <button
                  type="button"
                  onClick={handleSelectFolder}
                  className="folder-picker-btn"
                  title="Browse Destination Folder"
                >
                  <FolderIcon size={14} />
                  <span>Browse...</span>
                </button>
              </div>

              <div className="wizard-output-pills">
                <span className="wizard-out-pill">{isMinimal ? '1× .jbeam' : '6× .jbeam'}</span>
                {includeStarterDae && <span className="wizard-out-pill">1× .dae</span>}
                <span className="wizard-out-pill">{isMinimal ? '1× .pc (v2)' : '2× .pc (v2)'}</span>
                <span className="wizard-out-pill">info.json</span>
                {!isMinimal && <span className="wizard-out-pill">slots2 + $vars</span>}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="modal-btn secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button type="submit" className="modal-btn primary" disabled={isSubmitting}>
              {isSubmitting ? 'Creating Project...' : 'Create Vehicle Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default NewVehicleModal;
