import React, { useState } from 'react';
import { FolderIcon, CubeIcon } from '../../components/Icons.jsx';
import { Button, Input, Modal, ValidationBanner } from '../../components/ui/index.js';
import {
  VEHICLE_ARCHETYPES,
  sanitizeVehicleId,
  generateVehicleModFiles
} from './vehicleTemplateGenerator.js';
import './newVehicleModal.css';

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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="New Vehicle Mod Project"
      icon={<CubeIcon size={17} className="modal-icon" />}
      size="lg"
      className="new-vehicle-modal"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="new-vehicle-form"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Creating Project...' : 'Create Vehicle Project'}
          </Button>
        </>
      }
    >
      <form id="new-vehicle-form" onSubmit={handleSubmit} className="wizard-form">
        {errorMsg && <ValidationBanner severity="error">{errorMsg}</ValidationBanner>}

        {/* Section 1: Vehicle Identity */}
        <div className="wizard-section">
          <div className="wizard-section-label">IDENTITY</div>
          <div className="wizard-specs-grid">
            <div className="wizard-form-group">
              <label htmlFor="nv-display-name">Display Name</label>
              <Input
                id="nv-display-name"
                type="text"
                size="sm"
                required
                value={vehicleName}
                onChange={handleNameChange}
                placeholder="e.g., Apex GT"
              />
            </div>

            <div className="wizard-form-group">
              <label htmlFor="nv-vehicle-id">Vehicle ID</label>
              <Input
                id="nv-vehicle-id"
                type="text"
                size="sm"
                mono
                required
                value={vehicleId}
                onChange={handleIdChange}
                placeholder="e.g., apex_gt"
              />
            </div>

            <div className="wizard-form-group">
              <label htmlFor="nv-author">Author</label>
              <Input
                id="nv-author"
                type="text"
                size="sm"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="BeamModder"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Archetype Preset */}
        <div className="wizard-section">
          <div className="wizard-section-label">ARCHETYPE PRESET</div>
          <div
            className="archetype-selector archetype-grid"
            role="group"
            aria-label="Vehicle archetype preset"
          >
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
                  aria-pressed={selected}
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
                      aria-pressed={drivetrain === opt.id}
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
                <label htmlFor="nv-wheelbase">Wheelbase (m)</label>
                <Input
                  id="nv-wheelbase"
                  type="number"
                  size="sm"
                  mono
                  step="0.05"
                  min="1.2"
                  max="5.5"
                  value={wheelbase}
                  onChange={(e) => setWheelbase(e.target.value)}
                />
              </div>

              <div className="wizard-form-group">
                <label htmlFor="nv-track-width">Track Width (m)</label>
                <Input
                  id="nv-track-width"
                  type="number"
                  size="sm"
                  mono
                  step="0.02"
                  min="0.9"
                  max="2.5"
                  value={trackWidth}
                  onChange={(e) => setTrackWidth(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="wizard-toggles-grid">
            <button
              type="button"
              aria-pressed={useModFolderLayout}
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
              aria-pressed={includeStarterDae}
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
            <Input
              type="text"
              size="sm"
              mono
              readOnly
              value={destinationPreview}
              aria-label="Destination folder preview"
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
      </form>
    </Modal>
  );
}

export default NewVehicleModal;
