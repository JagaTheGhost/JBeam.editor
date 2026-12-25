import React, { useState } from 'react';
import { FileIcon } from '../../components/Icons.jsx';
import {
  Button,
  CustomSelect,
  Input,
  Modal,
  Tabs,
  ValidationBanner
} from '../../components/ui/index.js';
import { convertObjToJBeam, convertJBeamToObj, AXIS_PRESETS } from './objConverter.js';
import { BEAM_PRESETS } from '../../domain/jbeam/constants.js';
import './objConverterModal.css';

export function ObjConverterModal({ isOpen, onClose, activePartData, onImportJBeamText }) {
  const [activeTab, setActiveTab] = useState('import'); // 'import' | 'export'

  // Import options
  const [objFileText, setObjFileText] = useState('');
  const [objFileName, setObjFileName] = useState('');
  const [partName, setPartName] = useState('imported_skeleton');
  const [nodePrefix, setNodePrefix] = useState('n');
  const [nodeWeight, setNodeWeight] = useState(5.0);
  const [axisPreset, setAxisPreset] = useState('direct');
  const [scale, setScale] = useState(1.0);
  const [weldDistance, setWeldDistance] = useState(0.002);
  const [beamPreset, setBeamPreset] = useState('standard');
  const [importStatus, setImportStatus] = useState(null);

  // Export options
  const [copiedObj, setCopiedObj] = useState(false);

  if (!isOpen) return null;

  const handleFileLoad = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setObjFileName(file.name);
    const baseName = file.name.replace(/\.obj$/i, '').replace(/[^a-zA-Z0-9_]/g, '_');
    setPartName(baseName || 'imported_part');

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        setObjFileText(text);
        try {
          const preview = convertObjToJBeam(text, {
            partName: baseName || 'imported_part',
            nodePrefix,
            nodeWeight,
            axisPreset,
            scale,
            weldDistance
          });
          setImportStatus(
            `Parsed ${preview.nodeCount} nodes, ${preview.beamCount} beams, ${preview.triangleCount} triangles`
          );
        } catch (err) {
          setImportStatus(`Error: ${err.message}`);
        }
      }
    };
    reader.readAsText(file);
  };

  const handlePerformImport = (asNewFile = true) => {
    if (!objFileText) return;
    try {
      const preset = BEAM_PRESETS[beamPreset]?.properties || {};
      const res = convertObjToJBeam(objFileText, {
        partName,
        nodePrefix,
        nodeWeight: Number(nodeWeight) || 5.0,
        axisPreset,
        scale: Number(scale) || 1.0,
        weldDistance: Number(weldDistance) || 0.002,
        beamProperties: preset
      });

      if (onImportJBeamText) {
        onImportJBeamText(res.jbeamText, `${partName}.jbeam`, asNewFile);
      }
      onClose();
    } catch (err) {
      alert(`Import error: ${err.message}`);
    }
  };

  const handleExportObj = () => {
    if (!activePartData) return '';
    return convertJBeamToObj(activePartData);
  };

  const handleDownloadObj = () => {
    const text = handleExportObj();
    if (!text) return;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${partName || 'skeleton'}.obj`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyObj = () => {
    const text = handleExportObj();
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedObj(true);
      setTimeout(() => setCopiedObj(false), 2000);
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Wavefront OBJ ⇄ JBeam Skeleton Converter"
      icon={<FileIcon size={16} />}
      size="lg"
      className="obj-converter-modal"
    >
      {/* Tabs: Import vs Export */}
      <Tabs
        variant="panel"
        ariaLabel="OBJ converter mode"
        className="obj-tabs"
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'import', label: 'Import (.obj → JBeam)' },
          { id: 'export', label: 'Export (JBeam → .obj)' }
        ]}
      />

      <div className="obj-modal-body">
        {activeTab === 'import' ? (
          <>
            <div className="obj-upload-card">
              <p className="obj-upload-hint">
                {objFileName
                  ? `Loaded: ${objFileName}`
                  : 'Select a Wavefront .OBJ file to convert into nodes & beams'}
              </p>
              <label className="blueprint-file-upload-btn">
                Choose .OBJ File...
                <input
                  type="file"
                  accept=".obj"
                  style={{ display: 'none' }}
                  onChange={handleFileLoad}
                />
              </label>
              {importStatus && (
                <ValidationBanner
                  severity={importStatus.startsWith('Error:') ? 'error' : 'info'}
                >
                  {importStatus}
                </ValidationBanner>
              )}
            </div>

            {/* Import Options Form */}
            <div className="obj-options-grid">
              <div>
                <label className="obj-label">Part Identifier</label>
                <Input
                  type="text"
                  size="sm"
                  mono
                  value={partName}
                  onChange={(e) => setPartName(e.target.value)}
                />
              </div>
              <div>
                <label className="obj-label">Node Prefix</label>
                <Input
                  type="text"
                  size="sm"
                  mono
                  value={nodePrefix}
                  onChange={(e) => setNodePrefix(e.target.value)}
                />
              </div>
              <div>
                <label className="obj-label">Coordinate Mapping</label>
                <CustomSelect
                  value={axisPreset}
                  onChange={(val) => setAxisPreset(val)}
                  style={{ width: '100%' }}
                >
                  {Object.values(AXIS_PRESETS).map((ax) => (
                    <option key={ax.id} value={ax.id}>
                      {ax.label}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="obj-label">Beam Preset</label>
                <CustomSelect
                  value={beamPreset}
                  onChange={(val) => setBeamPreset(val)}
                  style={{ width: '100%' }}
                >
                  {Object.entries(BEAM_PRESETS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="obj-label">Default Node Weight (kg)</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step="0.5"
                  value={nodeWeight}
                  onChange={(e) => setNodeWeight(parseFloat(e.target.value) || 5.0)}
                />
              </div>
              <div>
                <label className="obj-label">Vertex Weld Tolerance (m)</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step="0.001"
                  value={weldDistance}
                  onChange={(e) => setWeldDistance(parseFloat(e.target.value) || 0.002)}
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="obj-actions-row">
              <Button
                variant="primary"
                size="md"
                disabled={!objFileText}
                onClick={() => handlePerformImport(true)}
              >
                Import as New JBeam Tab
              </Button>
            </div>
          </>
        ) : (
          <>
            {/* Export Tab */}
            <div className="obj-export-card">
              <p className="obj-export-title">
                Export active JBeam skeleton as a 3D Wavefront .OBJ wireframe.
              </p>
              <p className="obj-export-desc">
                Vertices are exported as <code>v</code> coordinates, beams as <code>l</code> edge
                elements, and triangles/quads as <code>f</code> polygon faces. You can open and
                model around this exact physics geometry in Blender.
              </p>
            </div>

            <div className="obj-actions-row">
              <Button variant="secondary" size="md" onClick={handleCopyObj}>
                {copiedObj ? 'Copied!' : 'Copy OBJ to Clipboard'}
              </Button>
              <Button variant="primary" size="md" onClick={handleDownloadObj}>
                Download .OBJ File
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

export default ObjConverterModal;
