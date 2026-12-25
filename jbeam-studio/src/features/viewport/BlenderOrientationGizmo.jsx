import React, { useEffect, useRef, useState, useCallback, useId } from 'react';
import * as THREE from 'three';

/**
 * Interactive 3D Viewport Navigation & Orientation Gizmo
 * - Rotates synchronously in real-time with the Three.js viewport camera
 * - 6 Color-coded axes (X, Y, Z, -X, -Y, -Z) with depth-sorting
 * - Interactive: Click any bubble to smoothly snap camera to that principal view
 * - Drag anywhere on gizmo / center hub to fluidly orbit the 3D camera
 * - Integrated viewport navigation controls: Smooth Zoom, Screen Pan, Perspective/Ortho, and Fit
 */
const GIZMO_CENTER = 50;
const GIZMO_RADIUS = 34;

// Axis definitions in Three.js coordinates
// BeamNG Coordinate Mapping:
//   X Lateral: Driver side (+X BeamNG) = (-1, 0, 0) Three.js; Passenger side (-X BeamNG) = (1, 0, 0) Three.js
//   Y Longitudinal: Front (-Y BeamNG) = (0, 0, -1) Three.js; Rear (+Y BeamNG) = (0, 0, 1) Three.js
//   Z Vertical: Up (+Z BeamNG) = (0, 1, 0) Three.js; Down (-Z BeamNG) = (0, -1, 0) Three.js
const AXES_DEF = [
  {
    id: 'x-pos',
    label: 'X',
    color: '#e06c75',
    vec: new THREE.Vector3(1, 0, 0),
    preset: 'side-right',
    title: 'Right Side View (+X Passenger)',
    isPositive: true
  },
  {
    id: 'x-neg',
    label: '-X',
    color: '#e06c75',
    vec: new THREE.Vector3(-1, 0, 0),
    preset: 'side',
    title: 'Left Side View (-X Driver)',
    isPositive: false
  },
  {
    id: 'z-pos',
    label: 'Z',
    color: '#6aa8e8',
    vec: new THREE.Vector3(0, 1, 0),
    preset: 'top',
    title: 'Top View (+Z Vertical)',
    isPositive: true
  },
  {
    id: 'z-neg',
    label: '-Z',
    color: '#6aa8e8',
    vec: new THREE.Vector3(0, -1, 0),
    preset: 'bottom',
    title: 'Bottom View (-Z Vertical)',
    isPositive: false
  },
  {
    id: 'y-front',
    label: 'Y',
    color: '#5ec28f',
    vec: new THREE.Vector3(0, 0, -1),
    preset: 'front',
    title: 'Front View (-Y Forward)',
    isPositive: true
  },
  {
    id: 'y-rear',
    label: '-Y',
    color: '#38d39f',
    vec: new THREE.Vector3(0, 0, 1),
    preset: 'rear',
    title: 'Rear View (+Y Backward)',
    isPositive: false
  }
];

export function BlenderOrientationGizmo({
  cameraRef,
  orbitControlsRef,
  onSetPreset,
  onFit,
  viewPreset,
  isPanMode = false,
  onTogglePan
}) {
  const uid = useId().replace(/:/g, '');
  const gradXId = `gizmo-grad-x-${uid}`;
  const gradYId = `gizmo-grad-y-${uid}`;
  const gradZId = `gizmo-grad-z-${uid}`;
  const containerRef = useRef(null);
  const svgRef = useRef(null);
  const axesContainerRef = useRef(null);
  const axisDomRefs = useRef({});
  const lastOrderRef = useRef('');
  const scratchQuatRef = useRef(new THREE.Quaternion());
  const scratchVecRef = useRef(new THREE.Vector3());
  const [hoveredAxis, setHoveredAxis] = useState(null);
  const [isDraggingGizmo, setIsDraggingGizmo] = useState(false);

  // Drag & Click tracking state
  const dragRef = useRef({
    isDragging: false,
    hasMoved: false,
    dragType: null, // 'orbit' | 'zoom' | 'pan'
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    targetPreset: null
  });

  const hoveredAxisRef = useRef(hoveredAxis);
  hoveredAxisRef.current = hoveredAxis;
  const viewPresetRef = useRef(viewPreset);
  viewPresetRef.current = viewPreset;

  const updateGizmoDom = useCallback(() => {
    const cam = cameraRef?.current;
    const container = axesContainerRef.current;
    if (!container) return;

    const invQuat = scratchQuatRef.current;
    if (cam) {
      invQuat.copy(cam.quaternion).invert();
    } else {
      invQuat.identity();
    }
    const tmp = scratchVecRef.current;
    const projected = [];

    for (let i = 0; i < AXES_DEF.length; i++) {
      const axis = AXES_DEF[i];
      tmp.copy(axis.vec).applyQuaternion(invQuat);
      projected.push({
        axis,
        x: GIZMO_CENTER + tmp.x * GIZMO_RADIUS,
        y: GIZMO_CENTER - tmp.y * GIZMO_RADIUS,
        depth: tmp.z
      });
    }

    projected.sort((a, b) => a.depth - b.depth);

    const orderKey = projected.map((p) => p.axis.id).join(',');
    if (lastOrderRef.current !== orderKey) {
      lastOrderRef.current = orderKey;
      for (const item of projected) {
        const refs = axisDomRefs.current[item.axis.id];
        if (refs?.group && refs.group.parentNode === container) {
          container.appendChild(refs.group);
        }
      }
    }

    const curHover = hoveredAxisRef.current;
    const curPreset = viewPresetRef.current;

    for (const item of projected) {
      const { axis, x, y, depth } = item;
      const refs = axisDomRefs.current[axis.id];
      if (!refs) continue;

      const isHovered = curHover === axis.id;
      const isActive = curPreset === axis.preset;
      const depthAlpha = Math.max(
        0.42,
        Math.min(1, 0.72 + (Number.isFinite(depth) ? depth : 0) * 0.28)
      );
      const xStr = x.toFixed(2);
      const yStr = y.toFixed(2);

      if (refs.group) {
        refs.group.style.opacity = isHovered || isActive ? '1' : String(depthAlpha);
      }
      if (refs.line) {
        refs.line.setAttribute('x2', xStr);
        refs.line.setAttribute('y2', yStr);
      }
      if (refs.activeRing) {
        refs.activeRing.setAttribute('cx', xStr);
        refs.activeRing.setAttribute('cy', yStr);
      }
      if (refs.hoverRing) {
        refs.hoverRing.setAttribute('cx', xStr);
        refs.hoverRing.setAttribute('cy', yStr);
      }
      if (refs.bubble) {
        refs.bubble.setAttribute('cx', xStr);
        refs.bubble.setAttribute('cy', yStr);
      }
      if (refs.label) {
        refs.label.setAttribute('x', xStr);
        refs.label.setAttribute('y', (y + 3.2).toFixed(2));
      }
      if (refs.hit) {
        refs.hit.setAttribute('cx', xStr);
        refs.hit.setAttribute('cy', yStr);
      }
    }
  }, [cameraRef]);

  // Keep gizmo synced in real-time with camera rotations (rAF + OrbitControls 'change', zero React re-renders)
  useEffect(() => {
    const lastQuat = new THREE.Quaternion();
    let hasSynced = false;
    let disposed = false;
    let rafId = 0;

    const syncIfChanged = () => {
      const cam = cameraRef?.current;
      if (!cam) return;
      if (!hasSynced || !cam.quaternion.equals(lastQuat)) {
        hasSynced = true;
        lastQuat.copy(cam.quaternion);
        updateGizmoDom();
      }
    };

    const tick = () => {
      if (disposed) return;
      syncIfChanged();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    let boundControls = null;
    let pollTimer = null;
    const attach = () => {
      if (disposed) return;
      const oc = orbitControlsRef?.current;
      if (oc) {
        boundControls = oc;
        oc.addEventListener('change', syncIfChanged);
        syncIfChanged();
      } else {
        pollTimer = setTimeout(attach, 50);
      }
    };
    attach();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (pollTimer) clearTimeout(pollTimer);
      if (boundControls) boundControls.removeEventListener('change', syncIfChanged);
    };
  }, [cameraRef, orbitControlsRef, updateGizmoDom]);

  useEffect(() => {
    updateGizmoDom();
  }, [hoveredAxis, viewPreset, updateGizmoDom]);

  const center = GIZMO_CENTER;
  const axesDef = AXES_DEF;

  // Orbit camera via Gizmo drag or Click to snap
  const handlePointerDownGizmo = (e, dragType = 'orbit') => {
    e.preventDefault();
    e.stopPropagation();

    dragRef.current = {
      isDragging: false,
      hasMoved: false,
      dragType,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      targetPreset: dragRef.current.targetPreset || null
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}
  };

  const handlePointerMoveGizmo = (e) => {
    const drag = dragRef.current;
    if (!drag.dragType) return;

    const totalDist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    if (!drag.hasMoved && totalDist > 3) {
      drag.hasMoved = true;
      drag.isDragging = true;
      setIsDraggingGizmo(true);
    }

    if (!drag.isDragging) return;

    e.preventDefault();
    e.stopPropagation();

    const cam = cameraRef?.current;
    const controls = orbitControlsRef?.current;
    if (!cam || !controls) return;

    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    const target = controls.target;
    const offset = new THREE.Vector3().subVectors(cam.position, target);

    if (drag.dragType === 'orbit') {
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta -= dx * 0.015;
      spherical.phi = Math.max(0.01, Math.min(Math.PI - 0.01, spherical.phi - dy * 0.015));
      offset.setFromSpherical(spherical);
      cam.position.copy(target).add(offset);
      cam.lookAt(target);
      const wasDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = wasDamping;
      updateGizmoDom();
    } else if (drag.dragType === 'zoom') {
      const factor = 1 - dy * 0.015;
      offset.multiplyScalar(Math.max(0.1, factor));
      cam.position.copy(target).add(offset);
      const wasDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = wasDamping;
      updateGizmoDom();
    } else if (drag.dragType === 'pan') {
      const dir = new THREE.Vector3();
      cam.getWorldDirection(dir);
      const right = new THREE.Vector3().crossVectors(cam.up, dir).negate().normalize();
      const up = new THREE.Vector3().copy(cam.up).normalize();

      const pan = right
        .clone()
        .multiplyScalar(-dx * 0.005)
        .add(up.clone().multiplyScalar(dy * 0.005));
      cam.position.add(pan);
      target.add(pan);
      controls.target.copy(target);
      const wasDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = wasDamping;
      updateGizmoDom();
    }
  };

  const handlePointerUpGizmo = (e) => {
    const drag = dragRef.current;
    if (drag.dragType) {
      if (!drag.hasMoved && drag.targetPreset) {
        if (onSetPreset) onSetPreset(drag.targetPreset);
      }
      drag.isDragging = false;
      drag.hasMoved = false;
      drag.dragType = null;
      drag.targetPreset = null;
      setIsDraggingGizmo(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (_) {}
    }
  };

  // Zoom button click
  const handleZoomClick = (dir = 1) => {
    const cam = cameraRef?.current;
    const controls = orbitControlsRef?.current;
    if (!cam || !controls) return;
    const target = controls.target;
    const offset = new THREE.Vector3().subVectors(cam.position, target);
    offset.multiplyScalar(dir > 0 ? 0.85 : 1.18);
    cam.position.copy(target).add(offset);
    controls.update();
  };

  return (
    <div
      ref={containerRef}
      className={`blender-orientation-gizmo-wrapper ${isDraggingGizmo ? 'dragging' : ''}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* 3D Orientation Bubble Gizmo */}
      <div
        className="blender-gizmo-sphere-container"
        onPointerDown={(e) => handlePointerDownGizmo(e, 'orbit')}
        onPointerMove={handlePointerMoveGizmo}
        onPointerUp={handlePointerUpGizmo}
        onPointerCancel={handlePointerUpGizmo}
      >
        <svg
          ref={svgRef}
          width="100"
          height="100"
          viewBox="0 0 100 100"
          className="blender-gizmo-svg"
        >
          {/* Matte Charcoal-Harmonized Gradients for Axis Bubbles */}
          <defs>
            <radialGradient id={gradXId} cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#e88a92" />
              <stop offset="60%" stopColor="#c95862" />
              <stop offset="100%" stopColor="#8d3740" />
            </radialGradient>
            <radialGradient id={gradYId} cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#7ed4a6" />
              <stop offset="60%" stopColor="#46a374" />
              <stop offset="100%" stopColor="#2c6f4e" />
            </radialGradient>
            <radialGradient id={gradZId} cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#85baf0" />
              <stop offset="60%" stopColor="#5b9bdf" />
              <stop offset="100%" stopColor="#32649a" />
            </radialGradient>
          </defs>

          {/* Guidance Disc - Neutral Charcoal Matte */}
          <circle
            cx={center}
            cy={center}
            r="43"
            fill="transparent"
            stroke="none"
          />
          <circle
            cx={center}
            cy={center}
            r="24"
            fill="none"
            stroke="rgba(255, 255, 255, 0.05)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Render axes sorted by depth (mutated directly via refs for zero-lag 60fps sync) */}
          <g ref={axesContainerRef}>
            {axesDef.map((axis) => {
              const isHovered = hoveredAxis === axis.id;
              const isActive = viewPreset === axis.preset;
              const bubbleRadius = axis.isPositive ? 9 : isHovered ? 7.5 : 5.5;

              const getFill = () => {
                if (axis.isPositive) {
                  if (axis.id === 'x-pos') return `url(#${gradXId})`;
                  if (axis.id === 'y-front') return `url(#${gradYId})`;
                  return `url(#${gradZId})`;
                }
                return isHovered ? axis.color : 'rgba(24, 30, 39, 0.92)';
              };

              const ensureRef = (key, el) => {
                if (!axisDomRefs.current[axis.id]) axisDomRefs.current[axis.id] = {};
                axisDomRefs.current[axis.id][key] = el;
              };

              return (
                <g
                  key={axis.id}
                  ref={(el) => ensureRef('group', el)}
                  className={`gizmo-axis-group ${isHovered ? 'hovered' : ''} ${isActive ? 'active-axis' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onPointerEnter={() => setHoveredAxis(axis.id)}
                  onPointerLeave={() => setHoveredAxis(null)}
                  onPointerDown={(e) => {
                    dragRef.current.targetPreset = axis.preset;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onSetPreset) onSetPreset(axis.preset);
                  }}
                >
                  {/* Connecting stem line */}
                  <line
                    ref={(el) => ensureRef('line', el)}
                    x1={center}
                    y1={center}
                    x2={center}
                    y2={center}
                    stroke={axis.color}
                    strokeWidth={axis.isPositive ? 2 : 1.2}
                    strokeDasharray={axis.isPositive ? 'none' : '2 2'}
                    opacity={axis.isPositive ? 0.9 : 0.45}
                    strokeLinecap="round"
                  />

                  {/* Active Axis Snapped Ring */}
                  {isActive && (
                    <circle
                      ref={(el) => ensureRef('activeRing', el)}
                      cx={center}
                      cy={center}
                      r={bubbleRadius + 3}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="1.75"
                      opacity="0.95"
                    />
                  )}

                  {/* Hover Halo */}
                  {isHovered && !isActive && (
                    <circle
                      ref={(el) => ensureRef('hoverRing', el)}
                      cx={center}
                      cy={center}
                      r={bubbleRadius + 3}
                      fill="none"
                      stroke={axis.color}
                      strokeWidth="1.5"
                      opacity="0.85"
                    />
                  )}

                  {/* Axis Bubble / Dot */}
                  <circle
                    ref={(el) => ensureRef('bubble', el)}
                    cx={center}
                    cy={center}
                    r={bubbleRadius}
                    fill={getFill()}
                    stroke={axis.isPositive ? 'rgba(255,255,255,0.22)' : axis.color}
                    strokeWidth={axis.isPositive ? 0.8 : 1.6}
                    style={{ transition: 'r 0.12s ease' }}
                  />

                  {/* Axis Letter Label */}
                  {(axis.isPositive || isHovered) && (
                    <text
                      ref={(el) => ensureRef('label', el)}
                      x={center}
                      y={center + 3.2}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={axis.isPositive ? '9' : '7.5'}
                      fontWeight="700"
                      fontFamily="system-ui, -apple-system, sans-serif"
                      pointerEvents="none"
                    >
                      {axis.label}
                    </text>
                  )}

                  {/* Generous Hit Area for easy clicking on small dots */}
                  <circle
                    ref={(el) => ensureRef('hit', el)}
                    cx={center}
                    cy={center}
                    r={bubbleRadius + 5}
                    fill="transparent"
                    style={{ cursor: 'pointer' }}
                  />
                </g>
              );
            })}
          </g>

          {/* Central Pivot Hub */}
          <circle
            cx={center}
            cy={center}
            r="6"
            fill="rgba(32, 38, 48, 0.95)"
            stroke="rgba(220, 227, 236, 0.25)"
            strokeWidth="1.2"
            style={{ pointerEvents: 'none' }}
          />
          <circle
            cx={center}
            cy={center}
            r="2"
            fill="rgba(220, 227, 236, 0.55)"
            style={{ pointerEvents: 'none' }}
          />
        </svg>

        {/* Hover Tooltip (Styled, Dark Theme, Left Positioned) */}
        {hoveredAxis && (
          <div className="blender-gizmo-tooltip">
            {axesDef.find((a) => a.id === hoveredAxis)?.title}
          </div>
        )}
      </div>

      {/* Curved Arc Camera Controls merged into the left perimeter of the Gizmo */}
      <div className="gizmo-arc-controls" aria-label="Camera Controls">
        {/* Zoom Button (top of arc: 135°) */}
        <button
          type="button"
          className="gizmo-nav-btn gizmo-arc-btn"
          style={{ left: 62.5, top: 21.5 }}
          title="Zoom View (Click to zoom, Drag to scrub)"
          onClick={() => handleZoomClick(1)}
          onPointerDown={(e) => handlePointerDownGizmo(e, 'zoom')}
          onPointerMove={handlePointerMoveGizmo}
          onPointerUp={handlePointerUpGizmo}
          onPointerCancel={handlePointerUpGizmo}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="7.5" />
            <line x1="20.5" y1="20.5" x2="16.3" y2="16.3" />
            <line x1="11" y1="8" x2="11" y2="14" />
            <line x1="8" y1="11" x2="14" y2="11" />
          </svg>
        </button>

        {/* Pan / Move Toggle Button (upper-mid of arc: 165°) */}
        <button
          type="button"
          className={`gizmo-nav-btn gizmo-arc-btn ${isPanMode ? 'active' : ''}`}
          style={{ left: 48.8, top: 45.3 }}
          title={
            isPanMode
              ? 'Pan Mode: ACTIVE (Click to return to Orbit, or press Esc)'
              : 'Toggle Pan Mode (Left-click & drag anywhere to pan view)'
          }
          onClick={(e) => {
            e.stopPropagation();
            if (onTogglePan) onTogglePan();
          }}
          onPointerDown={(e) => handlePointerDownGizmo(e, 'pan')}
          onPointerMove={handlePointerMoveGizmo}
          onPointerUp={handlePointerUpGizmo}
          onPointerCancel={handlePointerUpGizmo}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="5 9 2 12 5 15" />
            <polyline points="9 5 12 2 15 5" />
            <polyline points="15 19 12 22 9 19" />
            <polyline points="19 9 22 12 19 15" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <line x1="12" y1="2" x2="12" y2="22" />
          </svg>
        </button>

        {/* Isometric Snap Button (lower-mid of arc: 195°) */}
        <button
          type="button"
          className={`gizmo-nav-btn gizmo-arc-btn ${viewPreset === 'iso' ? 'active' : ''}`}
          style={{ left: 48.8, top: 72.7 }}
          title="Isometric 3D Perspective View (Iso)"
          onClick={() => onSetPreset && onSetPreset('iso')}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
            <line x1="12" y1="22.08" x2="12" y2="12" />
          </svg>
        </button>

        {/* Frame / Fit Button (bottom of arc: 225°) */}
        <button
          type="button"
          className="gizmo-nav-btn gizmo-arc-btn"
          style={{ left: 62.5, top: 96.5 }}
          title="Frame / Fit Entire Vehicle into View (. or Home)"
          onClick={() => onFit && onFit()}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="2.75" />
            <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8" />
            <path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8" />
            <path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16" />
            <path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
          </svg>
        </button>
      </div>
    </div>
  );
}

export default BlenderOrientationGizmo;
