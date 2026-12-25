import React, { useState, useRef, useEffect } from 'react';
import { LayersIcon } from '../../components/Icons.jsx';
import { Button, Checkbox, Input, Modal, RangeSlider, Tabs } from '../../components/ui/index.js';
import { calibrateBlueprintScale } from './blueprintManager.js';
import './blueprintOverlayModal.css';

export function BlueprintOverlayModal({
  isOpen,
  onClose,
  blueprintConfig,
  onChangeBlueprintConfig,
  activeViewPreset = 'side'
}) {
  const [selectedPlane, setSelectedPlane] = useState('side');
  const [calibrating, setCalibrating] = useState(false);
  const [calibPoints, setCalibPoints] = useState([]);
  const [calibDistance, setCalibDistance] = useState(2.85); // Default wheelbase 2.85m
  const imagePreviewRef = useRef(null);

  // Sync with current viewport camera preset if applicable
  useEffect(() => {
    if (activeViewPreset === 'front' || activeViewPreset === 'top' || activeViewPreset === 'side') {
      setSelectedPlane(activeViewPreset);
    }
  }, [activeViewPreset]);

  if (!isOpen) return null;

  const currentCfg = blueprintConfig[selectedPlane] || {};

  const handleUpdate = (updates) => {
    onChangeBlueprintConfig({
      ...blueprintConfig,
      [selectedPlane]: {
        ...currentCfg,
        ...updates
      }
    });
  };

  const handleImageFileLoad = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result;
      if (!dataUrl) return;

      const img = new Image();
      img.onload = () => {
        const ar = img.width / img.height;
        handleUpdate({
          imageUrl: dataUrl,
          enabled: true,
          aspectRatio: ar,
          imageWidth: img.width,
          imageHeight: img.height
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handlePreviewClick = (e) => {
    if (!calibrating || !imagePreviewRef.current) return;
    const rect = imagePreviewRef.current.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (calibPoints.length === 0) {
      setCalibPoints([{ u, v }]);
    } else if (calibPoints.length === 1) {
      const p1 = calibPoints[0];
      const p2 = { u, v };
      setCalibPoints([p1, p2]);

      try {
        const imgW = currentCfg.imageWidth || 1000;
        const imgH = currentCfg.imageHeight || Math.round(1000 / (currentCfg.aspectRatio || 1));
        const res = calibrateBlueprintScale(
          p1,
          p2,
          Number(calibDistance) || 2.85,
          imgW,
          imgH,
          selectedPlane
        );

        handleUpdate({
          scale: res.scale,
          aspectRatio: res.aspectRatio,
          offset: {
            x: currentCfg.offset?.x || 0,
            y: res.centerOffset.y,
            z: res.centerOffset.z
          }
        });
        setCalibrating(false);
      } catch (err) {
        alert(err.message || 'Calibration failed');
        setCalibPoints([]);
      }
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Blueprint & Reference Tracing Studio"
      icon={<LayersIcon size={16} />}
      size="xl"
      className="bp-overlay-modal"
    >
      {/* Plane Selector Tabs */}
      <Tabs
        variant="panel"
        ariaLabel="Blueprint plane"
        className="bp-plane-tabs"
        activeTab={selectedPlane}
        onChange={(plane) => {
          setSelectedPlane(plane);
          setCalibrating(false);
          setCalibPoints([]);
        }}
        tabs={['side', 'front', 'top'].map((plane) => ({
          id: plane,
          label: (
            <>
              <span>{plane.toUpperCase()} VIEW</span>
              {blueprintConfig[plane]?.enabled && <span className="tab-active-dot" />}
            </>
          )
        }))}
      />

        <div className="blueprint-modal-body">
          {/* Left Column: Image Preview & 2-Point Calibration Canvas */}
          <div className="blueprint-preview-pane">
            {currentCfg.imageUrl ? (
              <div
                className={`blueprint-canvas-wrapper ${calibrating ? 'calibrating' : ''}`}
                onClick={handlePreviewClick}
              >
                <img
                  ref={imagePreviewRef}
                  src={currentCfg.imageUrl}
                  alt={`${selectedPlane} blueprint`}
                  className="blueprint-preview-img"
                  style={{
                    opacity: currentCfg.opacity ?? 0.65,
                    transform: `scaleX(${currentCfg.flipX ? -1 : 1}) scaleY(${currentCfg.flipY ? -1 : 1})`
                  }}
                />
                {/* Calibration markers */}
                {calibPoints.map((pt, idx) => (
                  <div
                    key={idx}
                    className="blueprint-calib-marker"
                    style={{ left: `${pt.u * 100}%`, top: `${pt.v * 100}%` }}
                  >
                    <span className="calib-pin" />
                    <span className="calib-label">{idx === 0 ? 'Point 1' : 'Point 2'}</span>
                  </div>
                ))}
                {calibrating && (
                  <div className="blueprint-calib-hint">
                    {calibPoints.length === 0
                      ? 'Click Point 1 (e.g. Front Axle Hub)'
                      : 'Click Point 2 (e.g. Rear Axle Hub)'}
                  </div>
                )}
              </div>
            ) : (
              <div className="blueprint-empty-placeholder">
                <LayersIcon size={36} className="bp-empty-icon" />
                <p className="bp-empty-text">
                  No reference image loaded for {selectedPlane.toUpperCase()} view.
                </p>
                <label className="blueprint-file-upload-btn">
                  Choose Reference Image...
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleImageFileLoad}
                  />
                </label>
              </div>
            )}
          </div>

          {/* Right Column: Settings, Scale, Offset, and 2-Point Calibration */}
          <div className="blueprint-controls-pane">
            <div className="blueprint-control-row toggle-row bp-control-row-padded">
              <Checkbox
                checked={Boolean(currentCfg.enabled)}
                onChange={(checked) => handleUpdate({ enabled: checked })}
                label={`Enable ${selectedPlane.toUpperCase()} Blueprint`}
              />

              {currentCfg.imageUrl && (
                <label className="blueprint-file-upload-btn small">
                  Replace...
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleImageFileLoad}
                  />
                </label>
              )}
            </div>

            {/* Opacity Slider */}
            <div className="blueprint-control-group bp-control-row-padded">
              <div className="control-label-row">
                <span>Opacity</span>
                <span className="bp-opacity-value">
                  {Math.round((currentCfg.opacity ?? 0.65) * 100)}%
                </span>
              </div>
              <RangeSlider
                min={0.1}
                max={1.0}
                step={0.05}
                value={currentCfg.opacity ?? 0.65}
                showValue={false}
                ariaLabel="Blueprint Opacity"
                onChange={(val) => handleUpdate({ opacity: val })}
              />
            </div>

            {/* 2-Point Real-World Wheelbase Calibration */}
            <div className="blueprint-section-card">
              <div className="card-header">
                <b>2-Point Scale Calibration</b>
                <span className="sub">Real-world Metric Tracing</span>
              </div>
              <div className="control-label-row bp-label-row-spaced">
                <span>Known Distance:</span>
                <div className="bp-num-unit-wrap">
                  <Input
                    type="number"
                    size="sm"
                    mono
                    step="0.05"
                    value={calibDistance}
                    onChange={(e) => setCalibDistance(parseFloat(e.target.value) || 2.85)}
                    wrapperClassName="bp-num-input-fixed"
                    aria-label="Known Distance (m)"
                  />
                  <span className="bp-unit-label">m</span>
                </div>
              </div>
              <Button
                variant={calibrating ? 'primary' : 'secondary'}
                size="md"
                active={calibrating}
                className="bp-calib-btn"
                onClick={() => {
                  setCalibrating(!calibrating);
                  setCalibPoints([]);
                }}
              >
                {calibrating ? 'Cancel Calibration' : 'Start 2-Point Calibration'}
              </Button>
            </div>

            {/* Fine Tuning: Scale & Offsets */}
            <div className="blueprint-section-card">
              <div className="card-header">
                <b>Dimensions & Alignment</b>
              </div>
              <div className="control-label-row bp-label-row-spaced">
                <span>Plane Width / Span:</span>
                <div className="bp-num-unit-wrap">
                  <Input
                    type="number"
                    size="sm"
                    mono
                    step="0.1"
                    value={Number(currentCfg.scale || 5.0).toFixed(2)}
                    onChange={(e) =>
                      handleUpdate({ scale: Math.max(0.1, parseFloat(e.target.value) || 5.0) })
                    }
                    wrapperClassName="bp-num-input-fixed"
                    aria-label="Plane Width / Span (m)"
                  />
                  <span className="bp-unit-label">m</span>
                </div>
              </div>

              {/* Offset Sliders */}
              <div className="offset-inputs-grid bp-offset-grid-spaced">
                <div className="offset-field">
                  <span>Offset X (m)</span>
                  <Input
                    type="number"
                    size="sm"
                    mono
                    step="0.05"
                    value={Number(currentCfg.offset?.x || 0).toFixed(2)}
                    onChange={(e) =>
                      handleUpdate({
                        offset: { ...currentCfg.offset, x: parseFloat(e.target.value) || 0 }
                      })
                    }
                    aria-label="Offset X (m)"
                  />
                </div>
                <div className="offset-field">
                  <span>Offset Y (m)</span>
                  <Input
                    type="number"
                    size="sm"
                    mono
                    step="0.05"
                    value={Number(currentCfg.offset?.y || 0).toFixed(2)}
                    onChange={(e) =>
                      handleUpdate({
                        offset: { ...currentCfg.offset, y: parseFloat(e.target.value) || 0 }
                      })
                    }
                    aria-label="Offset Y (m)"
                  />
                </div>
                <div className="offset-field">
                  <span>Offset Z (m)</span>
                  <Input
                    type="number"
                    size="sm"
                    mono
                    step="0.05"
                    value={Number(currentCfg.offset?.z || 0).toFixed(2)}
                    onChange={(e) =>
                      handleUpdate({
                        offset: { ...currentCfg.offset, z: parseFloat(e.target.value) || 0 }
                      })
                    }
                    aria-label="Offset Z (m)"
                  />
                </div>
              </div>

              {/* Flip Toggles */}
              <div className="bp-flip-row">
                <Checkbox
                  checked={Boolean(currentCfg.flipX)}
                  onChange={(checked) => handleUpdate({ flipX: checked })}
                  label="Flip Horizontal"
                />
                <Checkbox
                  checked={Boolean(currentCfg.flipY)}
                  onChange={(checked) => handleUpdate({ flipY: checked })}
                  label="Flip Vertical"
                />
              </div>
            </div>
          </div>
        </div>
    </Modal>
  );
}

export default BlueprintOverlayModal;
