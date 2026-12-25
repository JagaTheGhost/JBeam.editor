import { useEffect } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getNodeSpriteMaterial } from '../visualizers/nodeVisualizer.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  beamngToThree,
  threeToBeamng,
  getSymmetricNodeId,
  getSymmetricCoordinates
} from '../coordinateUtils.js';
import { buildEnvironmentGroup, buildFrontIndicatorGroup } from '../visualizers.js';
import ColladaMeshManager from '../ColladaMeshManager.js';
import { disposeObject3D } from '../disposeUtils.js';
import { VIEWPORT_BG_PRESETS } from '../viewportConstants.js';
import { loadAppSettings } from '../../../utils/appSettings.js';
import { isViewportEditableTarget, hasViewportModifier } from '../../../utils/shortcutMatchers.js';
import { BEAM_PRESETS, NODE_PRESETS, SURFACE_PRESETS } from '../../../domain/jbeam/constants.js';

/**
 * Initializes and manages the Three.js WebGL scene, camera, renderer,
 * OrbitControls, TransformControls gizmos, pointer/marquee/creation raycasting,
 * DAE vertex snapping, animation loop, and resource disposal.
 */
export function useViewportScene({
  containerRef,
  sceneRef,
  cameraRef,
  rendererRef,
  orbitControlsRef,
  transformControlsRef,
  multiSelectPivotRef,
  multiDragStateRef,
  isTransformInteractingRef,
  blueprintGroupRef,
  isTransformDraggingRef,
  justFinishedTransformDragRef,
  structureGroupRef,
  nodesGroupRef,
  beamsGroupRef,
  surfacesGroupRef,
  frontIndicatorGroupRef,
  nodePosMapRef,
  jbeamPartsRef,
  onNodeMovedRef,
  onLiveNodeMoveRef,
  onAddNodeRef,
  onAddBeamRef,
  onAddTriangleRef,
  onAddQuadRef,
  onSubdivideBeamRef,
  onSelectNodeRef,
  onSelectBeamRef,
  onSelectSurfaceRef,
  onSelectWheelRef,
  onSelectTorsionBarRef,
  onSelectSlideNodeRef,
  onSelectMechanismRef,
  onBatchRenameNodeRef,
  onHighlightSubmeshRef,
  activeToolRef,
  symmetryEnabledRef,
  gridSnapRef,
  isReadOnlyModeRef,
  beamPresetRef,
  nodePresetRef,
  nodePlacementOptionsRef = null,
  surfacePresetRef,
  setPendingBeamStart,
  pendingBeamStartRef,
  setPendingTriNodes,
  pendingTriNodesRef,
  setPendingQuadNodes,
  pendingQuadNodesRef,
  setHoveredNodeId,
  hoveredNodeIdRef,
  setHoveredNodeInfo,
  hoveredNodeInfoRef,
  hoveredBeamRef,
  setHoveredBeamInfo,
  pointerDownPosRef,
  setCursorCoords,
  setBeamLength,
  viewPresetRef,
  visualMeshManagerRef,
  snapToMeshVertexRef,
  snapModeRef,
  handleToggleDaeSnapValue,
  setMultiSelectedNodes,
  multiSelectedNodesRef,
  setMarqueeBox,
  isBoxSelectingRef,
  codeHoverGroupRef,
  pressureWheelsGroupRef,
  torsionBarsGroupRef,
  slideNodesGroupRef,
  mechanismsGroupRef,
  envGroupRef,
  lightsRef = null,
  viewportSizeRef = null,
  requestRenderRef = null,
  selectableFilterRef = null,
  setFocusConnectedTopology,
  setViewportWidth,
  viewportBg,
  ghostMeshRef,
  mirrorGhostMeshRef,
  snapRingRef,
  rubberBandLineRef,
  triPreviewMeshRef,
  normalArrowRef,
  setViewPreset,
  setIsPanMode,
  isPanModeRef,
  updateTransformGizmoAttachmentRef,
  matchesNode,
  handleSetTool,
  cycleGridSnap,
  handleCancelTool,
  handleQuickConnect,
  handleExtrude,
  handleDeleteClick,
  appSettings,
  selectedNodeId,
  onMultiSelectChange,
  jbeamParts,
  fitToStructureRef,
  initialCameraStateRef = null,
  onCameraStateChangeRef = null
}) {
  // Initialize Three.js scene
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    if (viewportSizeRef) {
      viewportSizeRef.current = { width, height };
    }

    // Scene
    const scene = new THREE.Scene();
    const bgPreset = VIEWPORT_BG_PRESETS[viewportBg] || VIEWPORT_BG_PRESETS.editorGray;
    scene.background = new THREE.Color(bgPreset.threeColor);
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.05, 2000);
    camera.position.set(-2.5, 2.0, -3.5);
    cameraRef.current = camera;

    // Renderer (High-Performance Discrete GPU Priority: NVIDIA / AMD over Integrated)
    const appCfg = loadAppSettings();
    const dprCap = Number(appCfg.viewportPixelRatioCap) || 2;
    const toneMode = appCfg.viewportToneMapping || 'aces';

    let renderer = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: appCfg.viewportAntialias !== false,
        alpha: false,
        powerPreference: 'high-performance',
        precision: 'highp',
        failIfMajorPerformanceCaveat: false
      });
    } catch (err) {
      console.warn('[JBeam Viewport] WebGLRenderer init failed:', err);
      return undefined;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.shadowMap.enabled = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping =
      toneMode === 'none'
        ? THREE.NoToneMapping
        : toneMode === 'neutral'
          ? THREE.ReinhardToneMapping
          : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = toneMode === 'none' ? 1.0 : 1.05;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // WebGL Context Loss Recovery
    const handleContextLost = (e) => {
      e.preventDefault();
      console.warn('[JBeam Viewport] WebGL Context Lost. Attempting GPU recovery...');
    };
    const handleContextRestored = () => {
      console.log('[JBeam Viewport] WebGL Context Restored.');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Studio PBR Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x404850, 1.35);
    scene.add(hemiLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight1.position.set(5, 10, 7);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x90caf9, 0.55);
    dirLight2.position.set(-5, 4, -5);
    scene.add(dirLight2);

    if (lightsRef) {
      lightsRef.current = { hemiLight, dirLight1, dirLight2 };
    }

    // Environment (Ground grid & Origin axes)
    const envGroup = buildEnvironmentGroup();
    envGroup.visible = appSettings?.showGrid !== false;
    scene.add(envGroup);
    envGroupRef.current = envGroup;

    // Front Vehicle Direction Indicator (+Y Forward in BeamNG)
    const frontIndicatorGroup = buildFrontIndicatorGroup();
    scene.add(frontIndicatorGroup);
    frontIndicatorGroupRef.current = frontIndicatorGroup;

    // Structure root group
    const structureGroup = new THREE.Group();
    structureGroup.name = 'structure_root';
    scene.add(structureGroup);
    structureGroupRef.current = structureGroup;

    // Visual Mesh Overlay (.dae Collada) Root Group
    scene.add(visualMeshManagerRef.current.meshGroup);

    // Blueprint Reference Planes Root Group
    const blueprintGroup = new THREE.Group();
    blueprintGroup.name = 'blueprint_root';
    scene.add(blueprintGroup);
    blueprintGroupRef.current = blueprintGroup;

    // Code-Hover Overlay Group (Dynamic 3D Focus for Monaco Hover)
    const codeHoverGroup = new THREE.Group();
    codeHoverGroup.name = 'code_hover_overlay';
    scene.add(codeHoverGroup);
    codeHoverGroupRef.current = codeHoverGroup;

    // Creation Tools Overlay Group
    const toolOverlayGroup = new THREE.Group();
    toolOverlayGroup.name = 'tool_overlay';
    scene.add(toolOverlayGroup);

    // 1. Ghost placement 2D sprite for +Node
    const ghostMesh = new THREE.Sprite(getNodeSpriteMaterial(0x00f0ff, 0.85, false));
    ghostMesh.scale.setScalar(0.072);
    ghostMesh.renderOrder = 998;
    ghostMesh.visible = false;
    toolOverlayGroup.add(ghostMesh);
    ghostMeshRef.current = ghostMesh;

    // 2. Mirror ghost placement 2D sprite
    const mirrorGhostMesh = new THREE.Sprite(getNodeSpriteMaterial(0x00f0ff, 0.45, false));
    mirrorGhostMesh.scale.setScalar(0.072);
    mirrorGhostMesh.renderOrder = 998;
    mirrorGhostMesh.visible = false;
    toolOverlayGroup.add(mirrorGhostMesh);
    mirrorGhostMeshRef.current = mirrorGhostMesh;

    // 3. Snap Ring for node hover in +Beam and +Tri
    const snapGeom = new THREE.RingGeometry(0.048, 0.065, 32);
    const snapMat = new THREE.MeshBasicMaterial({
      color: 0x00ff88,
      side: THREE.DoubleSide,
      depthTest: false
    });
    const snapRing = new THREE.Mesh(snapGeom, snapMat);
    snapRing.visible = false;
    snapRing.renderOrder = 999;
    toolOverlayGroup.add(snapRing);
    snapRingRef.current = snapRing;

    // 4. Rubber-band line for +Beam and +Tri
    const lineGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3()
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      linewidth: 3,
      depthTest: false
    });
    const rubberBandLine = new THREE.Line(lineGeom, lineMat);
    rubberBandLine.visible = false;
    rubberBandLine.renderOrder = 998;
    toolOverlayGroup.add(rubberBandLine);
    rubberBandLineRef.current = rubberBandLine;

    // 5. Triangle Preview Mesh
    const triGeom = new THREE.BufferGeometry();
    const triMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthTest: false
    });
    const triMesh = new THREE.Mesh(triGeom, triMat);
    triMesh.visible = false;
    triMesh.renderOrder = 997;
    toolOverlayGroup.add(triMesh);
    triPreviewMeshRef.current = triMesh;

    // 6. Normal Arrow Helper for +Tri
    const normalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      0.3,
      0xffd600,
      0.08,
      0.04
    );
    normalArrow.visible = false;
    toolOverlayGroup.add(normalArrow);
    normalArrowRef.current = normalArrow;

    // Controls
    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.08;
    const initCam = initialCameraStateRef?.current;
    if (
      initCam &&
      Array.isArray(initCam.position) &&
      initCam.position.length === 3 &&
      Array.isArray(initCam.target) &&
      initCam.target.length === 3
    ) {
      camera.position.fromArray(initCam.position);
      orbitControls.target.fromArray(initCam.target);
    } else {
      orbitControls.target.set(0, 0.5, 0);
    }
    orbitControls.mouseButtons.LEFT = isPanModeRef.current ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    orbitControlsRef.current = orbitControls;

    // On-demand render scheduler (avoids burning GPU/CPU at 60fps when scene and camera are idle)
    let isDisposed = false;
    let animationFrameId = 0;
    let renderPending = false;
    const renderFrame = () => {
      animationFrameId = 0;
      if (isDisposed) return;
      const moved = orbitControls.update();
      renderer.render(scene, camera);
      if (moved || transformControls.dragging) {
        renderPending = true;
        animationFrameId = requestAnimationFrame(renderFrame);
      } else {
        renderPending = false;
      }
    };
    const requestRender = () => {
      if (isDisposed || renderPending) return;
      renderPending = true;
      animationFrameId = requestAnimationFrame(renderFrame);
    };
    if (requestRenderRef) {
      requestRenderRef.current = requestRender;
    }

    // Detect when user rotates away from a snapped view (side/front/top) and automatically switch to iso mode
    const _orbitDirScratch = new THREE.Vector3();
    const handleOrbitChange = () => {
      requestRender();
      const currentPreset = viewPresetRef.current;
      if (!currentPreset || currentPreset === 'iso') return;

      camera.getWorldDirection(_orbitDirScratch);

      let isAligned = false;
      if (currentPreset === 'side' || currentPreset === 'side-left') {
        isAligned = _orbitDirScratch.x > 0.996;
      } else if (currentPreset === 'side-right') {
        isAligned = _orbitDirScratch.x < -0.996;
      } else if (currentPreset === 'front') {
        isAligned = _orbitDirScratch.z > 0.996;
      } else if (currentPreset === 'rear') {
        isAligned = _orbitDirScratch.z < -0.996;
      } else if (currentPreset === 'top') {
        isAligned = _orbitDirScratch.y < -0.996;
      } else if (currentPreset === 'bottom') {
        isAligned = _orbitDirScratch.y > 0.996;
      }

      if (!isAligned) {
        viewPresetRef.current = 'iso';
        setViewPreset('iso');
      }
    };
    const handleOrbitEnd = () => {
      onCameraStateChangeRef?.current?.({
        position: camera.position.toArray(),
        target: orbitControls.target.toArray()
      });
    };
    orbitControls.addEventListener('change', handleOrbitChange);
    orbitControls.addEventListener('start', requestRender);
    orbitControls.addEventListener('end', handleOrbitEnd);

    // TransformControls for node manipulation
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.size = 0.85;
    transformControls.setTranslationSnap(0.001); // 1mm snapping
    transformControlsRef.current = transformControls;
    transformControls.addEventListener('change', requestRender);
    scene.add(transformControls);
    scene.add(multiSelectPivotRef.current);

    // Reusable scratch math objects for beam drag updates & hover raycasts
    const _dummyObj = new THREE.Object3D();
    const _pAScratch = new THREE.Vector3();
    const _pBScratch = new THREE.Vector3();
    const _dirScratch = new THREE.Vector3();
    const _upScratch = new THREE.Vector3(0, 1, 0);
    const _projScratch1 = new THREE.Vector3();
    const _projScratch2 = new THREE.Vector3();
    const _lerpScratch = new THREE.Vector3();

    // Helper to live update beam line vertices for moved nodes during gizmo drag
    const updateBeamsForMovedNodes = (movedNodeIdSet) => {
      const beamsGroup = beamsGroupRef.current;
      if (!beamsGroup || !beamsGroup.userData?.beamSegments || !nodesGroupRef.current) return;
      const segments = beamsGroup.userData.beamSegments;
      const posAttr = beamsGroup.userData.positionAttr;
      const supportPosAttr = beamsGroup.userData.supportPosAttr;
      const virtualPosAttr = beamsGroup.userData.virtualPosAttr;
      let beamModified = false;
      let supportModified = false;
      let virtualModified = false;

      const nodeMeshMap = new Map();
      for (const child of nodesGroupRef.current.children) {
        if (child.userData?.id && movedNodeIdSet.has(child.userData.id)) {
          nodeMeshMap.set(child.userData.id, child.position);
        }
      }

      for (const seg of segments) {
        const targetAttr = seg.isVirtual
          ? virtualPosAttr
          : seg.isSupport
            ? supportPosAttr
            : posAttr;
        if (!targetAttr) continue;

        if (nodeMeshMap.has(seg.id1)) {
          const p = nodeMeshMap.get(seg.id1);
          targetAttr.setXYZ(seg.vertexIdx1, p.x, p.y, p.z);
          if (seg.isVirtual) virtualModified = true;
          else if (seg.isSupport) supportModified = true;
          else beamModified = true;
        }
        if (nodeMeshMap.has(seg.id2)) {
          const p = nodeMeshMap.get(seg.id2);
          targetAttr.setXYZ(seg.vertexIdx2, p.x, p.y, p.z);
          if (seg.isVirtual) virtualModified = true;
          else if (seg.isSupport) supportModified = true;
          else beamModified = true;
        }
      }
      if (beamModified && posAttr) {
        posAttr.needsUpdate = true;
        if (beamsGroup.userData.wideBeamsGeom) {
          beamsGroup.userData.wideBeamsGeom.setPositions(posAttr.array);
        }
        const instBeams = beamsGroup.userData.instancedBeams;
        if (instBeams) {
          for (const seg of segments) {
            if (seg.isVirtual || seg.isSupport) continue;
            if (!nodeMeshMap.has(seg.id1) && !nodeMeshMap.has(seg.id2)) continue;
            const instIdx = Math.floor(seg.vertexIdx1 / 2);
            _pAScratch.fromBufferAttribute(posAttr, seg.vertexIdx1);
            _pBScratch.fromBufferAttribute(posAttr, seg.vertexIdx2);
            _dirScratch.subVectors(_pBScratch, _pAScratch);
            const len = _dirScratch.length();
            _dummyObj.position.addVectors(_pAScratch, _pBScratch).multiplyScalar(0.5);
            if (len > 0.0001) {
              _dummyObj.quaternion.setFromUnitVectors(_upScratch, _dirScratch.divideScalar(len));
              _dummyObj.scale.set(1, len, 1);
            } else {
              _dummyObj.scale.set(0, 0, 0);
            }
            _dummyObj.updateMatrix();
            instBeams.setMatrixAt(instIdx, _dummyObj.matrix);
          }
          instBeams.instanceMatrix.needsUpdate = true;
        }
      }
      if (supportModified && supportPosAttr) {
        supportPosAttr.needsUpdate = true;
        beamsGroup.userData.supportLines?.computeLineDistances();
        if (beamsGroup.userData.wideSupportGeom) {
          beamsGroup.userData.wideSupportGeom.setPositions(supportPosAttr.array);
          beamsGroup.userData.wideSupportLines?.computeLineDistances();
        }
        const instDashes = beamsGroup.userData.instancedSupportDashes;
        if (instDashes) {
          const dashesPerSeg = 4;
          for (const seg of segments) {
            if (!seg.isSupport) continue;
            if (!nodeMeshMap.has(seg.id1) && !nodeMeshMap.has(seg.id2)) continue;
            const segIdx = Math.floor(seg.vertexIdx1 / 2);
            _pAScratch.fromBufferAttribute(supportPosAttr, seg.vertexIdx1);
            _pBScratch.fromBufferAttribute(supportPosAttr, seg.vertexIdx2);
            _dirScratch.subVectors(_pBScratch, _pAScratch);
            const len = _dirScratch.length();
            const dashLen = len > 0.001 ? len / (dashesPerSeg * 2) : 0;
            if (len > 0.001) {
              _dummyObj.quaternion.setFromUnitVectors(_upScratch, _dirScratch.divideScalar(len));
            }
            for (let d = 0; d < dashesPerSeg; d++) {
              _dummyObj.position.lerpVectors(_pAScratch, _pBScratch, (d + 0.5) / dashesPerSeg);
              _dummyObj.scale.set(1, dashLen, 1);
              _dummyObj.updateMatrix();
              instDashes.setMatrixAt(segIdx * dashesPerSeg + d, _dummyObj.matrix);
            }
          }
          instDashes.instanceMatrix.needsUpdate = true;
        }
      }
      if (virtualModified && virtualPosAttr) {
        virtualPosAttr.needsUpdate = true;
        beamsGroup.userData.virtualLines?.computeLineDistances();
        if (beamsGroup.userData.wideVirtualGeom) {
          beamsGroup.userData.wideVirtualGeom.setPositions(virtualPosAttr.array);
        }
      }
    };

    transformControls.addEventListener('dragging-changed', (event) => {
      orbitControls.enabled = !event.value;
      isTransformDraggingRef.current = Boolean(event.value);
      isTransformInteractingRef.current = Boolean(event.value);

      if (event.value) {
        // Drag started -> snapshot positions if multi-select pivot
        const attachedMesh = transformControls.object;
        if (attachedMesh === multiSelectPivotRef.current) {
          const nodeStarts = new Map();
          const mirrorStarts = new Map();
          const curMulti = multiSelectedNodesRef.current || [];
          for (const nid of curMulti) {
            const m = nodesGroupRef.current?.children.find(
              (c) => matchesNode(c, nid) && !c.userData?.isNonActive
            );
            if (m) {
              nodeStarts.set(nid, m.position.clone());
              if (symmetryEnabledRef.current) {
                const mirrorId = getSymmetricNodeId(nid);
                if (mirrorId && mirrorId !== nid) {
                  const mMesh = nodesGroupRef.current?.children.find(
                    (c) => matchesNode(c, mirrorId) && !c.userData?.isNonActive
                  );
                  if (mMesh) mirrorStarts.set(mirrorId, mMesh.position.clone());
                }
              }
            }
          }
          multiDragStateRef.current = {
            pivotStart: multiSelectPivotRef.current.position.clone(),
            nodeStarts,
            mirrorStarts
          };
        }
      } else {
        justFinishedTransformDragRef.current = Date.now();
        // Drag finished -> commit new coordinates in a single batch
        const attachedMesh = transformControls.object;
        if (attachedMesh === multiSelectPivotRef.current) {
          const { nodeStarts, mirrorStarts } = multiDragStateRef.current;
          if ((nodeStarts.size > 0 || mirrorStarts.size > 0) && onNodeMovedRef.current) {
            const batch = [];
            const processedIds = new Set();
            for (const nid of nodeStarts.keys()) {
              const mesh = nodesGroupRef.current?.children.find(
                (c) => matchesNode(c, nid) && !c.userData?.isNonActive
              );
              if (mesh) {
                const newPos = threeToBeamng(mesh.position.x, mesh.position.y, mesh.position.z);
                batch.push({ id: nid, pos: newPos });
                processedIds.add(nid);
              }
            }
            if (symmetryEnabledRef.current) {
              for (const mid of mirrorStarts.keys()) {
                if (processedIds.has(mid)) continue;
                const mesh = nodesGroupRef.current?.children.find(
                  (c) => matchesNode(c, mid) && !c.userData?.isNonActive
                );
                if (mesh) {
                  const newPos = threeToBeamng(mesh.position.x, mesh.position.y, mesh.position.z);
                  batch.push({ id: mid, pos: newPos });
                  processedIds.add(mid);
                }
              }
            }
            if (batch.length > 0) {
              onNodeMovedRef.current(batch);
            }
          }
          multiDragStateRef.current = {
            pivotStart: null,
            nodeStarts: new Map(),
            mirrorStarts: new Map()
          };
        } else if (attachedMesh && attachedMesh.userData?.id) {
          const newPos = threeToBeamng(
            attachedMesh.position.x,
            attachedMesh.position.y,
            attachedMesh.position.z
          );
          // Optimistically lock new position on the mesh so it never snaps back before React re-renders
          attachedMesh.userData.initialBeamngPos = newPos;
          if (onNodeMovedRef.current) {
            const batch = [{ id: attachedMesh.userData.id, pos: newPos }];
            if (symmetryEnabledRef.current) {
              const mirrorId = getSymmetricNodeId(attachedMesh.userData.id);
              if (mirrorId && mirrorId !== attachedMesh.userData.id) {
                const mirrorPos = [-newPos[0], newPos[1], newPos[2]];
                const mirrorMesh = nodesGroupRef.current?.children.find(
                  (c) => matchesNode(c, mirrorId) && !c.userData?.isNonActive
                );
                if (mirrorMesh) mirrorMesh.userData.initialBeamngPos = mirrorPos;
                batch.push({ id: mirrorId, pos: mirrorPos });
              }
            }
            onNodeMovedRef.current(batch);
          }
        }
      }
    });

    transformControls.addEventListener('objectChange', () => {
      const attachedMesh = transformControls.object;
      if (!attachedMesh) return;

      // Case A: Multi-node transformation via selection centroid pivot
      if (attachedMesh === multiSelectPivotRef.current && multiDragStateRef.current.pivotStart) {
        const delta = multiSelectPivotRef.current.position
          .clone()
          .sub(multiDragStateRef.current.pivotStart);
        const { nodeStarts, mirrorStarts } = multiDragStateRef.current;
        const movedIds = new Set();

        for (const [nid, sPos] of nodeStarts.entries()) {
          const mesh = nodesGroupRef.current?.children.find(
            (c) => matchesNode(c, nid) && !c.userData?.isNonActive
          );
          if (mesh) {
            mesh.position.copy(sPos.clone().add(delta));
            mesh.updateMatrix();
            movedIds.add(nid);
          }
        }

        if (symmetryEnabledRef.current) {
          const mirrorDelta = new THREE.Vector3(-delta.x, delta.y, delta.z);
          for (const [mirrorId, sPos] of mirrorStarts.entries()) {
            const mesh = nodesGroupRef.current?.children.find(
              (c) => matchesNode(c, mirrorId) && !c.userData?.isNonActive
            );
            if (mesh) {
              mesh.position.copy(sPos.clone().add(mirrorDelta));
              mesh.updateMatrix();
              movedIds.add(mirrorId);
            }
          }
        }

        updateBeamsForMovedNodes(movedIds);
        return;
      }

      // Case B: Single node transformation
      if (attachedMesh.userData?.id) {
        // Direct DAE Mesh Magnetic Vertex Snapping
        if (snapToMeshVertexRef.current && visualMeshManagerRef.current) {
          const meshSnap = visualMeshManagerRef.current.findClosestVertex(
            attachedMesh.position,
            0.35
          );
          if (meshSnap.found && meshSnap.point) {
            attachedMesh.position.copy(meshSnap.point);
          }
        }

        const livePos = threeToBeamng(
          attachedMesh.position.x,
          attachedMesh.position.y,
          attachedMesh.position.z
        );

        let mirrorId = null;
        if (symmetryEnabledRef.current) {
          mirrorId = getSymmetricNodeId(attachedMesh.userData.id);
          if (mirrorId && nodesGroupRef.current) {
            const mirroredMesh = nodesGroupRef.current.children.find(
              (c) => c.userData?.id === mirrorId && !c.userData?.isNonActive
            );
            if (mirroredMesh) {
              mirroredMesh.position.set(
                -attachedMesh.position.x,
                attachedMesh.position.y,
                attachedMesh.position.z
              );
              mirroredMesh.updateMatrix();
            }
          }
        }

        const movedIds = new Set([attachedMesh.userData.id]);
        if (mirrorId) movedIds.add(mirrorId);
        updateBeamsForMovedNodes(movedIds);

        if (onLiveNodeMoveRef.current) {
          onLiveNodeMoveRef.current(attachedMesh.userData.id, livePos);
        }
      }
    });

    // Raycaster for interaction & visual creation
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    // High-precision node snapping helper (direct raycast + screen proximity fallback)
    const findHoveredOrNearNode = (clientX, clientY, maxScreenDistance = 18) => {
      if (!nodesGroupRef.current || !nodesGroupRef.current.parent || !camera) return null;
      if (
        !jbeamPartsRef.current ||
        Object.keys(jbeamPartsRef.current).filter((k) => k !== '__meta').length === 0
      )
        return null;
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      // 1. Direct mesh intersection (skip hidden/un-isolated nodes)
      const hits = raycaster.intersectObjects(nodesGroupRef.current.children, false);
      const visibleHit = hits.find((h) => h.object.visible && h.object.userData?.id);
      if (visibleHit) {
        return visibleHit.object;
      }

      // 2. Proximity check with screen-space distance threshold (18px radius)
      let bestNode = null;
      let minDistanceSq = maxScreenDistance * maxScreenDistance;

      for (const child of nodesGroupRef.current.children) {
        if (!child.visible || !child.userData?.id) continue;
        _projScratch1.copy(child.position).project(camera);
        if (_projScratch1.z > 1) continue; // Behind camera
        const sx = ((_projScratch1.x + 1) / 2) * rect.width;
        const sy = ((-_projScratch1.y + 1) / 2) * rect.height;
        const distSq = (clientX - rect.left - sx) ** 2 + (clientY - rect.top - sy) ** 2;
        if (distSq < minDistanceSq) {
          minDistanceSq = distSq;
          bestNode = child;
        }
      }
      return bestNode;
    };

    // Helper: 2D segment distance squared from (px, py) to (x1, y1)-(x2, y2)
    const distToSegmentSq2D = (px, py, x1, y1, x2, y2) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return { distSq: (px - x1) * (px - x1) + (py - y1) * (py - y1), t: 0.5 };
      let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const nx = x1 + t * dx;
      const ny = y1 + t * dy;
      return { distSq: (px - nx) * (px - nx) + (py - ny) * (py - ny), t };
    };

    // Find nearest beam segment under mouse pointer (using screen-space projection for effortless clicking at any zoom distance)
    const findHoveredBeamSegment = (clientX, clientY, maxScreenDistance = 20) => {
      const beamsGroup = beamsGroupRef.current;
      if (!beamsGroup || !beamsGroup.parent || !beamsGroup.userData?.beamSegments || !camera)
        return null;
      if (
        !jbeamPartsRef.current ||
        Object.keys(jbeamPartsRef.current).filter((k) => k !== '__meta').length === 0
      )
        return null;
      const segments = beamsGroup.userData.beamSegments;
      const rect = renderer.domElement.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;

      let bestSeg = null;
      let minScreenDistSq = maxScreenDistance * maxScreenDistance;
      let closestCamDist = Infinity;

      for (const seg of segments) {
        if (!seg.pos1 || !seg.pos2) continue;
        _projScratch1.copy(seg.pos1).project(camera);
        _projScratch2.copy(seg.pos2).project(camera);

        // Skip if both points are behind the camera (z > 1 or z < -1 in NDC)
        if (_projScratch1.z > 1 && _projScratch2.z > 1) continue;
        if (_projScratch1.z < -1 && _projScratch2.z < -1) continue;

        const x1 = ((_projScratch1.x + 1) / 2) * rect.width;
        const y1 = ((-_projScratch1.y + 1) / 2) * rect.height;
        const x2 = ((_projScratch2.x + 1) / 2) * rect.width;
        const y2 = ((-_projScratch2.y + 1) / 2) * rect.height;

        const { distSq, t } = distToSegmentSq2D(mx, my, x1, y1, x2, y2);
        if (distSq < minScreenDistSq) {
          _lerpScratch.lerpVectors(seg.pos1, seg.pos2, t);
          const camDist = camera.position.distanceTo(_lerpScratch);

          const isSignificantlyCloserOnScreen = distSq < minScreenDistSq - 16;
          const isComparableScreenDist = Math.abs(distSq - minScreenDistSq) <= 16;
          const isCloserInDepth = isComparableScreenDist && camDist < closestCamDist;

          if (isSignificantlyCloserOnScreen || isCloserInDepth || !bestSeg) {
            minScreenDistSq = distSq;
            closestCamDist = camDist;
            bestSeg = {
              ...seg,
              pointOnBeam: _lerpScratch.clone(),
              screenDist: Math.sqrt(distSq),
              t
            };
          }
        }
      }
      return bestSeg;
    };

    // Adaptive 3D Construction Plane for Node Placement
    // Calculates view-aligned / dominant axis planes through the target reference point
    const getConstructionPlaneIntersection = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      // Height/depth reference: selected node, orbit target, or default vehicle center
      let refPt =
        orbitControls && orbitControls.target
          ? orbitControls.target.clone()
          : new THREE.Vector3(0, 0.5, 0);
      if (selectedNodeId && nodePosMapRef.current && nodePosMapRef.current.has(selectedNodeId)) {
        refPt = nodePosMapRef.current.get(selectedNodeId).clone();
      }

      const intersect = new THREE.Vector3();
      const curView = viewPresetRef.current;

      // 1. View-aligned construction planes for Top, Front, Side orthographic presets
      if (curView === 'top') {
        const topPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -refPt.y);
        if (raycaster.ray.intersectPlane(topPlane, intersect)) return intersect;
      } else if (curView === 'front') {
        const frontPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -refPt.z);
        if (raycaster.ray.intersectPlane(frontPlane, intersect)) return intersect;
      } else if (curView === 'side') {
        const sidePlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -refPt.x);
        if (raycaster.ray.intersectPlane(sidePlane, intersect)) return intersect;
      }

      // 2. Perspective / 3D Orbit: dynamically pick the dominant camera viewing axis plane
      const camDir = camera.getWorldDirection(new THREE.Vector3());
      const absX = Math.abs(camDir.x);
      const absY = Math.abs(camDir.y);
      const absZ = Math.abs(camDir.z);

      if (absY >= absX && absY >= absZ) {
        // Camera looking primarily up/down -> horizontal plane (normal 0, 1, 0)
        const hPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -refPt.y);
        if (raycaster.ray.intersectPlane(hPlane, intersect)) return intersect;
      } else if (absZ >= absX && absZ >= absY) {
        // Camera looking primarily front/back -> coronal plane (normal 0, 0, 1)
        const cPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -refPt.z);
        if (raycaster.ray.intersectPlane(cPlane, intersect)) return intersect;
      } else {
        // Camera looking primarily left/right -> sagittal side plane (normal 1, 0, 0)
        const sPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -refPt.x);
        if (raycaster.ray.intersectPlane(sPlane, intersect)) return intersect;
      }

      // 3. Fallback: Plane facing camera through reference point
      const camNormal = camDir.clone().negate();
      const camPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camNormal, refPt);
      if (raycaster.ray.intersectPlane(camPlane, intersect)) {
        return intersect;
      }

      return null;
    };

    // Unified 3D Space Node Placement Resolver
    // Resolves screen coordinates into precise 3D points via direct DAE mesh raycasting or adaptive planes
    const resolveNodePlacementPoint = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      // 1. Direct DAE 3D Mesh Magnetic Vertex / Surface Snapping
      if (snapToMeshVertexRef.current && visualMeshManagerRef.current) {
        const meshSnap = visualMeshManagerRef.current.snapRayToMesh(raycaster, 0.35);
        if (meshSnap.found && meshSnap.point) {
          const threePt = meshSnap.point.clone();
          const bPos = threeToBeamng(threePt.x, threePt.y, threePt.z);
          // Centerline snap: if lateral position within 3cm of center, snap to 0
          if (Math.abs(bPos[0]) < 0.03) {
            bPos[0] = 0;
            const reThree = beamngToThree(bPos[0], bPos[1], bPos[2]);
            threePt.x = reThree.x;
          }
          return {
            threePoint: threePt,
            beamngPos: bPos,
            isMeshSnap: true,
            isVertex: meshSnap.isVertex,
            submesh: meshSnap.submesh
          };
        }
      }

      // 2. Adaptive Construction Plane
      const planeIntersect = getConstructionPlaneIntersection(clientX, clientY);
      if (!planeIntersect) return null;

      let bPos = threeToBeamng(planeIntersect.x, planeIntersect.y, planeIntersect.z);
      const snapStep = gridSnapRef.current;

      // Only apply grid snap rounding when Grid Snap is active and DAE Snap is OFF
      if (!snapToMeshVertexRef.current && snapStep > 0) {
        bPos[0] = Math.round(bPos[0] / snapStep) * snapStep;
        bPos[1] = Math.round(bPos[1] / snapStep) * snapStep;
        bPos[2] = Math.round(bPos[2] / snapStep) * snapStep;
      }

      // Centerline snap
      if (Math.abs(bPos[0]) < 0.03) {
        bPos[0] = 0;
      }

      const snappedThree = beamngToThree(bPos[0], bPos[1], bPos[2]);
      return {
        threePoint: snappedThree,
        beamngPos: bPos,
        isMeshSnap: false,
        isVertex: false,
        submesh: null
      };
    };

    // Pointer Move Handler for live hover cues & creation previews
    const handlePointerMove = (e) => {
      // If user is dragging or interacting with the transform gizmo, skip hover updates
      if (
        isTransformDraggingRef.current ||
        isTransformInteractingRef.current ||
        (transformControlsRef.current && transformControlsRef.current.dragging)
      ) {
        return;
      }

      // 0. Marquee Box Dragging
      if (isBoxSelectingRef.current) {
        const minX = Math.min(pointerDownPosRef.current.x, e.clientX);
        const maxX = Math.max(pointerDownPosRef.current.x, e.clientX);
        const minY = Math.min(pointerDownPosRef.current.y, e.clientY);
        const maxY = Math.max(pointerDownPosRef.current.y, e.clientY);
        setMarqueeBox({ x: minX, y: minY, w: maxX - minX, h: maxY - minY });
        return;
      }

      const curTool = activeToolRef.current;

      if (
        !jbeamPartsRef.current ||
        Object.keys(jbeamPartsRef.current).filter((k) => k !== '__meta').length === 0
      ) {
        hoveredNodeIdRef.current = null;
        setHoveredNodeId(null);
        hoveredNodeInfoRef.current = null;
        setHoveredNodeInfo(null);
        hoveredBeamRef.current = null;
        setHoveredBeamInfo(null);
        if (ghostMeshRef.current) {
          ghostMeshRef.current.position.set(0, -9999, 0);
          ghostMeshRef.current.visible = false;
        }
        if (mirrorGhostMeshRef.current) {
          mirrorGhostMeshRef.current.position.set(0, -9999, 0);
          mirrorGhostMeshRef.current.visible = false;
        }
        if (snapRingRef.current) {
          snapRingRef.current.position.set(0, -9999, 0);
          snapRingRef.current.visible = false;
        }
        if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
        if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
        if (normalArrowRef.current) normalArrowRef.current.visible = false;
        setCursorCoords(null);
        setBeamLength(null);
        return;
      }

      const selFilter = selectableFilterRef?.current || {
        nodes: true,
        beams: true,
        triangles: true,
        wheels: true
      };
      const allowNodeHover = curTool !== 'select' || selFilter.nodes !== false;
      const hitNode = allowNodeHover ? findHoveredOrNearNode(e.clientX, e.clientY) : null;

      if (hitNode) {
        const nid = hitNode.userData.id;
        const nPart = hitNode.userData.partName;
        const nTab = hitNode.userData.tabTitle || nPart || '';
        const isNonActive = Boolean(hitNode.userData.isNonActive);
        if (hoveredNodeIdRef.current !== nid || hoveredNodeInfoRef.current?.partName !== nPart) {
          hoveredNodeIdRef.current = nid;
          setHoveredNodeId(nid);
          const hInfo = {
            id: nid,
            partName: nPart,
            tabTitle: nTab,
            isNonActive,
            mesh: hitNode
          };
          hoveredNodeInfoRef.current = hInfo;
          setHoveredNodeInfo(hInfo);
        }
      } else if (hoveredNodeIdRef.current !== null || hoveredNodeInfoRef.current !== null) {
        hoveredNodeIdRef.current = null;
        setHoveredNodeId(null);
        hoveredNodeInfoRef.current = null;
        setHoveredNodeInfo(null);
      }

      // 2. Mode-Specific Visual Feedback
      if (
        !jbeamPartsRef.current ||
        Object.keys(jbeamPartsRef.current).filter((k) => k !== '__meta').length === 0
      ) {
        hoveredBeamRef.current = null;
        setHoveredBeamInfo(null);
        ghostMesh.position.set(0, -9999, 0);
        ghostMesh.visible = false;
        mirrorGhostMesh.position.set(0, -9999, 0);
        mirrorGhostMesh.visible = false;
        snapRing.position.set(0, -9999, 0);
        snapRing.visible = false;
        rubberBandLine.visible = false;
        triMesh.visible = false;
        normalArrow.visible = false;
        setCursorCoords(null);
        setBeamLength(null);
        return;
      }

      if (curTool === 'addNode') {
        // Check if hovering near an existing beam to offer Subdivide Node insertion
        const hitBeam = findHoveredBeamSegment(e.clientX, e.clientY);
        if (hitBeam) {
          hoveredBeamRef.current = hitBeam;
          setHoveredBeamInfo(hitBeam);
          ghostMesh.position.copy(hitBeam.pointOnBeam);
          ghostMesh.visible = true;

          const bPos = threeToBeamng(
            hitBeam.pointOnBeam.x,
            hitBeam.pointOnBeam.y,
            hitBeam.pointOnBeam.z
          );
          if (symmetryEnabledRef.current && Math.abs(bPos[0]) > 0.005) {
            mirrorGhostMesh.position.set(
              -hitBeam.pointOnBeam.x,
              hitBeam.pointOnBeam.y,
              hitBeam.pointOnBeam.z
            );
            mirrorGhostMesh.visible = true;
          } else {
            mirrorGhostMesh.visible = false;
          }

          snapRing.position.copy(hitBeam.pointOnBeam);
          snapRing.visible = true;
          setCursorCoords(bPos);
          return;
        }

        hoveredBeamRef.current = null;
        setHoveredBeamInfo(null);

        const placement = resolveNodePlacementPoint(e.clientX, e.clientY);
        if (placement) {
          ghostMesh.position.copy(placement.threePoint);
          ghostMesh.visible = true;

          if (placement.isMeshSnap) {
            snapRing.position.copy(placement.threePoint);
            snapRing.visible = true;
          } else {
            snapRing.visible = false;
          }

          if (symmetryEnabledRef.current && Math.abs(placement.beamngPos[0]) > 0.005) {
            mirrorGhostMesh.position.set(
              -placement.threePoint.x,
              placement.threePoint.y,
              placement.threePoint.z
            );
            mirrorGhostMesh.visible = true;
          } else {
            mirrorGhostMesh.visible = false;
          }

          setCursorCoords(placement.beamngPos);
        }
      } else if (curTool === 'addBeam') {
        ghostMesh.visible = false;
        mirrorGhostMesh.visible = false;

        let targetPos = null;
        if (hitNode) {
          targetPos = hitNode.position.clone();
          snapRing.position.copy(targetPos);
          snapRing.lookAt(camera.position);
          snapRing.visible = true;
        } else {
          snapRing.visible = false;
          const planeIntersect = getConstructionPlaneIntersection(e.clientX, e.clientY);
          if (planeIntersect) {
            targetPos = planeIntersect;
          }
        }

        if (pendingBeamStartRef.current && targetPos) {
          const startData = pendingBeamStartRef.current;
          const startPos =
            startData.pos ||
            (typeof startData === 'string' && nodePosMapRef.current
              ? nodePosMapRef.current.get(startData)
              : null);
          if (startPos) {
            rubberBandLine.geometry.setFromPoints([startPos, targetPos]);
            rubberBandLine.visible = true;
            const dist = startPos.distanceTo(targetPos);
            setBeamLength(dist);

            const isCrossPart =
              hitNode &&
              (hitNode.userData.partName !== startData.partName ||
                Boolean(hitNode.userData.isNonActive) !== Boolean(startData.isNonActive));
            if (isCrossPart) {
              rubberBandLine.material.color.setHex(0xf59e0b); // Bright Amber / Gold for cross-part mount preview!
            } else {
              rubberBandLine.material.color.setHex(0x38bdf8); // Sky blue
            }
          }
        } else {
          rubberBandLine.visible = false;
          setBeamLength(null);
        }
      } else if (curTool === 'addTri') {
        ghostMesh.visible = false;
        mirrorGhostMesh.visible = false;

        let targetPos = null;
        if (hitNode) {
          targetPos = hitNode.position.clone();
          snapRing.position.copy(targetPos);
          snapRing.lookAt(camera.position);
          snapRing.visible = true;
        } else {
          snapRing.visible = false;
          const planeIntersect = getConstructionPlaneIntersection(e.clientX, e.clientY);
          if (planeIntersect) {
            targetPos = planeIntersect;
          }
        }

        const triNodes = pendingTriNodesRef.current;
        if (triNodes.length === 1 && targetPos && nodePosMapRef.current) {
          const p0 = nodePosMapRef.current.get(triNodes[0]);
          if (p0) {
            rubberBandLine.geometry.setFromPoints([p0, targetPos]);
            rubberBandLine.visible = true;
            triMesh.visible = false;
            normalArrow.visible = false;
          }
        } else if (triNodes.length === 2 && targetPos && nodePosMapRef.current) {
          const p0 = nodePosMapRef.current.get(triNodes[0]);
          const p1 = nodePosMapRef.current.get(triNodes[1]);
          if (p0 && p1) {
            rubberBandLine.visible = false;
            triMesh.geometry.setFromPoints([p0, p1, targetPos]);
            triMesh.geometry.computeVertexNormals();
            triMesh.visible = true;

            // Compute outward normal
            const vA = new THREE.Vector3().subVectors(p1, p0);
            const vB = new THREE.Vector3().subVectors(targetPos, p0);
            const normal = new THREE.Vector3().crossVectors(vA, vB).normalize();
            const center = new THREE.Vector3().add(p0).add(p1).add(targetPos).divideScalar(3);

            normalArrow.position.copy(center);
            normalArrow.setDirection(normal);
            normalArrow.visible = true;
          }
        } else {
          rubberBandLine.visible = false;
          triMesh.visible = false;
          normalArrow.visible = false;
        }
      } else if (curTool === 'addQuad') {
        ghostMesh.visible = false;
        mirrorGhostMesh.visible = false;

        let targetPos = null;
        if (hitNode) {
          targetPos = hitNode.position.clone();
          snapRing.position.copy(targetPos);
          snapRing.lookAt(camera.position);
          snapRing.visible = true;
        } else {
          snapRing.visible = false;
          const planeIntersect = getConstructionPlaneIntersection(e.clientX, e.clientY);
          if (planeIntersect) {
            targetPos = planeIntersect;
          }
        }

        const quadNodes = pendingQuadNodesRef.current;
        if (quadNodes.length === 1 && targetPos && nodePosMapRef.current) {
          const p0 = nodePosMapRef.current.get(quadNodes[0]);
          if (p0) {
            rubberBandLine.geometry.setFromPoints([p0, targetPos]);
            rubberBandLine.visible = true;
            triMesh.visible = false;
            normalArrow.visible = false;
          }
        } else if (quadNodes.length === 2 && targetPos && nodePosMapRef.current) {
          const p0 = nodePosMapRef.current.get(quadNodes[0]);
          const p1 = nodePosMapRef.current.get(quadNodes[1]);
          if (p0 && p1) {
            rubberBandLine.visible = false;
            triMesh.geometry.setFromPoints([p0, p1, targetPos]);
            triMesh.geometry.computeVertexNormals();
            triMesh.visible = true;
            normalArrow.visible = false;
          }
        } else if (quadNodes.length === 3 && targetPos && nodePosMapRef.current) {
          const p0 = nodePosMapRef.current.get(quadNodes[0]);
          const p1 = nodePosMapRef.current.get(quadNodes[1]);
          const p2 = nodePosMapRef.current.get(quadNodes[2]);
          if (p0 && p1 && p2) {
            rubberBandLine.visible = false;
            triMesh.geometry.setFromPoints([p0, p1, p2, p0, p2, targetPos]);
            triMesh.geometry.computeVertexNormals();
            triMesh.visible = true;

            const vA = new THREE.Vector3().subVectors(p1, p0);
            const vB = new THREE.Vector3().subVectors(p2, p0);
            const normal = new THREE.Vector3().crossVectors(vA, vB).normalize();
            const center = new THREE.Vector3()
              .add(p0)
              .add(p1)
              .add(p2)
              .add(targetPos)
              .divideScalar(4);

            normalArrow.position.copy(center);
            normalArrow.setDirection(normal);
            normalArrow.visible = true;
          }
        } else {
          rubberBandLine.visible = false;
          triMesh.visible = false;
          normalArrow.visible = false;
        }
      } else {
        // Select tool
        ghostMesh.visible = false;
        mirrorGhostMesh.visible = false;
        snapRing.visible = false;
        rubberBandLine.visible = false;
        triMesh.visible = false;
        normalArrow.visible = false;
      }
    };

    // Track click vs drag for OrbitControls & Marquee Box Selection
    const handlePointerDown = (e) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      const curTool = activeToolRef.current;

      // If user presses pointer on the TransformControls gizmo axis, disable OrbitControls so dragging doesn't rotate camera
      if (
        transformControlsRef.current &&
        (transformControlsRef.current.dragging || transformControlsRef.current.axis !== null)
      ) {
        if (orbitControls) orbitControls.enabled = false;
      }

      // In box select or creation modes, keep OrbitControls from hijacking Left-Click
      if (e.button === 0 && orbitControls) {
        if (curTool === 'boxSelect' || (curTool === 'select' && e.shiftKey)) {
          isBoxSelectingRef.current = true;
          orbitControls.enabled = false;
        } else if (curTool !== 'select') {
          orbitControls.enabled = false;
        }
      }
    };

    // Pointer Click Handler (fires on release)
    const handlePointerUp = (e) => {
      if (e.button !== 0) return; // Only process left click

      // If user was actively dragging the transform gizmo, do NOT process click raycast or deselect
      const justDraggedTransform = Date.now() - (justFinishedTransformDragRef.current || 0) < 250;
      const wasTransformDragging = isTransformDraggingRef.current || justDraggedTransform;

      isTransformInteractingRef.current = false;
      isTransformDraggingRef.current = false;

      // Restore orbit controls
      if (orbitControls) {
        orbitControls.enabled = true;
      }

      if (wasTransformDragging) {
        justFinishedTransformDragRef.current = 0;
        return;
      }

      const distMoved = Math.hypot(
        e.clientX - pointerDownPosRef.current.x,
        e.clientY - pointerDownPosRef.current.y
      );

      const curTool = activeToolRef.current;

      if (
        !jbeamPartsRef.current ||
        Object.keys(jbeamPartsRef.current).filter((k) => k !== '__meta').length === 0
      ) {
        hoveredNodeIdRef.current = null;
        setHoveredNodeId(null);
        hoveredNodeInfoRef.current = null;
        setHoveredNodeInfo(null);
        hoveredBeamRef.current = null;
        setHoveredBeamInfo(null);
        if (ghostMeshRef.current) {
          ghostMeshRef.current.position.set(0, -9999, 0);
          ghostMeshRef.current.visible = false;
        }
        if (mirrorGhostMeshRef.current) {
          mirrorGhostMeshRef.current.position.set(0, -9999, 0);
          mirrorGhostMeshRef.current.visible = false;
        }
        if (snapRingRef.current) {
          snapRingRef.current.position.set(0, -9999, 0);
          snapRingRef.current.visible = false;
        }
        if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
        if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
        if (normalArrowRef.current) normalArrowRef.current.visible = false;
        setCursorCoords(null);
        setBeamLength(null);
        return;
      }

      const selFilter = selectableFilterRef?.current || {
        nodes: true,
        beams: true,
        triangles: true,
        wheels: true
      };
      const allowNodeHover = curTool !== 'select' || selFilter.nodes !== false;
      const hitNode = allowNodeHover ? findHoveredOrNearNode(e.clientX, e.clientY) : null;

      if (curTool === 'addNode') {
        if (distMoved <= 16) {
          // If hovering over an existing beam, subdivide it by inserting a node in between!
          if (hoveredBeamRef.current) {
            const hitBeam = hoveredBeamRef.current;
            const bPos = threeToBeamng(
              hitBeam.pointOnBeam.x,
              hitBeam.pointOnBeam.y,
              hitBeam.pointOnBeam.z
            );
            if (onSubdivideBeamRef.current) {
              onSubdivideBeamRef.current({
                partName: hitBeam.partName,
                id1: hitBeam.id1,
                id2: hitBeam.id2,
                point: bPos
              });
            }
            return;
          }

          const placement = resolveNodePlacementPoint(e.clientX, e.clientY);
          if (placement && onAddNodeRef.current) {
            const nodeProps = NODE_PRESETS[nodePresetRef.current]?.properties || {};
            onAddNodeRef.current(
              placement.beamngPos,
              nodeProps,
              nodePlacementOptionsRef?.current || {}
            );
          }
        }
        return;
      }

      if (curTool === 'addBeam') {
        if (hitNode) {
          const nid = hitNode.userData.id;
          const nPart = hitNode.userData.partName;
          const nTab = hitNode.userData.tabTitle || nPart || 'component';
          const isNonActive = Boolean(hitNode.userData.isNonActive);
          const isExternal = Boolean(hitNode.userData.isExternal);

          if (!pendingBeamStartRef.current) {
            const startData = {
              id: nid,
              partName: nPart,
              tabTitle: nTab,
              isNonActive,
              isExternal,
              pos: hitNode.position.clone(),
              mesh: hitNode
            };
            setPendingBeamStart(startData);
            pendingBeamStartRef.current = startData;
          } else {
            const startData = pendingBeamStartRef.current;
            // If user clicked the exact same mesh object, cancel pending start
            if (startData.mesh === hitNode) {
              setPendingBeamStart(null);
              pendingBeamStartRef.current = null;
              if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
              return;
            }

            const isCrossPart =
              startData.partName !== nPart ||
              startData.isNonActive !== isNonActive ||
              startData.isExternal !== isExternal;
            const hasCollision = isCrossPart && startData.id === nid;
            const presetProps = BEAM_PRESETS[beamPresetRef.current]?.properties || {};

            if (onAddBeamRef.current) {
              onAddBeamRef.current(startData.id, nid, presetProps, isCrossPart, {
                startData,
                endData: {
                  id: nid,
                  partName: nPart,
                  tabTitle: nTab,
                  isNonActive,
                  isExternal,
                  pos: hitNode.position.clone(),
                  mesh: hitNode
                },
                hasCollision
              });
            }

            if (isCrossPart) {
              // End chain after cross-part link to allow clean next selection
              setPendingBeamStart(null);
              pendingBeamStartRef.current = null;
              if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
            } else {
              // Continuous chaining within the same component
              const nextStart = {
                id: nid,
                partName: nPart,
                tabTitle: nTab,
                isNonActive,
                pos: hitNode.position.clone(),
                mesh: hitNode
              };
              setPendingBeamStart(nextStart);
              pendingBeamStartRef.current = nextStart;
            }
          }
        } else if (distMoved <= 8) {
          // Clicked empty space: end chain
          setPendingBeamStart(null);
          pendingBeamStartRef.current = null;
          if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
        }
        return;
      }

      if (curTool === 'addTri') {
        if (hitNode) {
          const nid = hitNode.userData.id;
          const currentList = pendingTriNodesRef.current;
          if (currentList.length === 0) {
            setPendingTriNodes([nid]);
            pendingTriNodesRef.current = [nid];
          } else if (currentList.length === 1 && currentList[0] !== nid) {
            setPendingTriNodes([currentList[0], nid]);
            pendingTriNodesRef.current = [currentList[0], nid];
          } else if (currentList.length === 2 && !currentList.includes(nid)) {
            if (onAddTriangleRef.current) {
              const triProps = SURFACE_PRESETS[surfacePresetRef.current]?.properties || {};
              onAddTriangleRef.current(currentList[0], currentList[1], nid, triProps);
            }
            setPendingTriNodes([]);
            pendingTriNodesRef.current = [];
            if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
            if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
            if (normalArrowRef.current) normalArrowRef.current.visible = false;
          }
        }
        return;
      }

      if (curTool === 'addQuad') {
        if (hitNode) {
          const nid = hitNode.userData.id;
          const currentList = pendingQuadNodesRef.current;
          if (currentList.length === 0) {
            setPendingQuadNodes([nid]);
            pendingQuadNodesRef.current = [nid];
          } else if (currentList.length === 1 && currentList[0] !== nid) {
            setPendingQuadNodes([currentList[0], nid]);
            pendingQuadNodesRef.current = [currentList[0], nid];
          } else if (currentList.length === 2 && !currentList.includes(nid)) {
            setPendingQuadNodes([currentList[0], currentList[1], nid]);
            pendingQuadNodesRef.current = [currentList[0], currentList[1], nid];
          } else if (currentList.length === 3 && !currentList.includes(nid)) {
            if (onAddQuadRef.current) {
              const quadProps = SURFACE_PRESETS[surfacePresetRef.current]?.properties || {};
              onAddQuadRef.current(currentList[0], currentList[1], currentList[2], nid, quadProps);
            }
            setPendingQuadNodes([]);
            pendingQuadNodesRef.current = [];
            if (rubberBandLineRef.current) rubberBandLineRef.current.visible = false;
            if (triPreviewMeshRef.current) triPreviewMeshRef.current.visible = false;
            if (normalArrowRef.current) normalArrowRef.current.visible = false;
          }
        }
        return;
      }

      if (curTool === 'batchRename') {
        if (hitNode && distMoved <= 16) {
          const clickedId = hitNode.userData.id;
          if (onBatchRenameNodeRef.current) {
            onBatchRenameNodeRef.current(clickedId);
          }
        }
        return;
      }

      if (curTool === 'extrude') {
        if (distMoved <= 16) {
          const placement = resolveNodePlacementPoint(e.clientX, e.clientY);
          if (placement) {
            const bPos = placement.beamngPos;
            const refNodeId = selectedNodeId || multiSelectedNodesRef.current[0];
            let delta = [0, -0.3, 0];
            if (refNodeId && nodePosMapRef.current && nodePosMapRef.current.has(refNodeId)) {
              const refThree = nodePosMapRef.current.get(refNodeId);
              const refB = threeToBeamng(refThree.x, refThree.y, refThree.z);
              delta = [bPos[0] - refB[0], bPos[1] - refB[1], bPos[2] - refB[2]];
            }
            handleExtrude(delta);
          }
        }
        return;
      }

      // 0. Handle Box Marquee Drag Release
      if (isBoxSelectingRef.current) {
        isBoxSelectingRef.current = false;
        setMarqueeBox(null);
        if (orbitControls) orbitControls.enabled = true;

        if (distMoved > 8) {
          const minX = Math.min(pointerDownPosRef.current.x, e.clientX);
          const maxX = Math.max(pointerDownPosRef.current.x, e.clientX);
          const minY = Math.min(pointerDownPosRef.current.y, e.clientY);
          const maxY = Math.max(pointerDownPosRef.current.y, e.clientY);

          const rect = renderer.domElement.getBoundingClientRect();
          const newlySelected = [];
          if (selFilter.nodes !== false && nodesGroupRef.current) {
            for (const child of nodesGroupRef.current.children) {
              if (!child.userData?.id) continue;
              const screenPos = child.position.clone().project(camera);
              if (screenPos.z > 1) continue; // Behind camera
              const sx = ((screenPos.x + 1) / 2) * rect.width + rect.left;
              const sy = ((-screenPos.y + 1) / 2) * rect.height + rect.top;
              if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
                newlySelected.push(child.userData.id);
              }
            }
          }

          if (newlySelected.length > 0) {
            const merged = e.shiftKey
              ? Array.from(new Set([...(multiSelectedNodesRef.current || []), ...newlySelected]))
              : newlySelected;
            setMultiSelectedNodes(merged);
            multiSelectedNodesRef.current = merged;
            if (merged.length === 1) {
              if (onSelectNodeRef.current) onSelectNodeRef.current(merged[0]);
            } else {
              if (onMultiSelectChange) onMultiSelectChange(merged);
              if (onSelectNodeRef.current) onSelectNodeRef.current(merged[0], true);
            }
            updateTransformGizmoAttachmentRef.current?.(merged, merged[0]);
            return;
          }
        }
      }

      if (distMoved > 10) {
        // User dragged camera to orbit in select mode
        return;
      }

      // Default: Select Tool (Single Click)

      // 1. Direct Node Mesh Intersection & Screen-Space Proximity Snapping
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      let nearestNode = null;
      let minNodeDist = 18; // 18px snapping radius for nodes

      if (selFilter.nodes !== false && nodesGroupRef.current && camera) {
        // Direct raycast hit takes absolute precedence (screenDist = 0)
        const directNodeHits = raycaster.intersectObjects(
          nodesGroupRef.current.children || [],
          false
        );
        if (directNodeHits.length > 0 && directNodeHits[0].object.userData?.id) {
          nearestNode = { mesh: directNodeHits[0].object, screenDist: 0 };
        } else {
          // Screen proximity to node centers
          for (const child of nodesGroupRef.current.children) {
            if (!child.userData?.id) continue;
            const screenPos = child.position.clone().project(camera);
            if (screenPos.z > 1 || screenPos.z < -1) continue;
            const sx = ((screenPos.x + 1) / 2) * rect.width + rect.left;
            const sy = ((-screenPos.y + 1) / 2) * rect.height + rect.top;
            const dist = Math.hypot(e.clientX - sx, e.clientY - sy);
            if (dist < minNodeDist) {
              minNodeDist = dist;
              nearestNode = { mesh: child, screenDist: dist };
            }
          }
        }
      }

      // 2. Screen-Space Beam Proximity (16px tolerance)
      const hitBeam =
        selFilter.beams !== false ? findHoveredBeamSegment(e.clientX, e.clientY, 16) : null;

      // 3. 3D Surface Face Raycasting (Triangles & Quads)
      const surfacesGroup = surfacesGroupRef.current;
      let surfaceHitMeta = null;
      if (selFilter.triangles !== false && surfacesGroup && surfacesGroup.children.length > 0) {
        const surfaceMeshes = surfacesGroup.children.filter(
          (c) => c.userData?.type === 'surface_mesh'
        );
        if (surfaceMeshes.length > 0) {
          const sHits = raycaster.intersectObjects(surfaceMeshes, false);
          if (sHits.length > 0) {
            const hit = sHits[0];
            if (hit.faceIndex !== undefined && hit.object.userData?.surfaceLookup) {
              surfaceHitMeta = hit.object.userData.surfaceLookup[hit.faceIndex];
            }
          }
        }
      }

      // Determine what was clicked with smart prioritization
      let selectedType = null;
      if (nearestNode && hitBeam) {
        // When clicking near a node junction, favor the node unless mouse is significantly closer to beam line
        if (nearestNode.screenDist <= 8 || nearestNode.screenDist <= hitBeam.screenDist + 4) {
          selectedType = 'node';
        } else {
          selectedType = 'beam';
        }
      } else if (nearestNode) {
        selectedType = 'node';
      } else if (hitBeam && (!surfaceHitMeta || hitBeam.screenDist <= 14)) {
        selectedType = 'beam';
      } else if (surfaceHitMeta) {
        selectedType = 'surface';
      } else if (hitBeam) {
        selectedType = 'beam';
      }

      if (selectedType === 'node') {
        const targetNode = nearestNode.mesh;
        const nid = targetNode.userData.id;
        if (e.shiftKey || e.ctrlKey) {
          const prev = multiSelectedNodesRef.current || [];
          const next = prev.includes(nid) ? prev.filter((x) => x !== nid) : [...prev, nid];
          setMultiSelectedNodes(next);
          multiSelectedNodesRef.current = next;
          updateTransformGizmoAttachmentRef.current?.(next, next[next.length - 1]);
          if (next.length > 1) {
            if (onMultiSelectChange) onMultiSelectChange(next);
            if (onSelectNodeRef.current) onSelectNodeRef.current(next[next.length - 1], true);
          } else if (next.length === 1) {
            if (onSelectNodeRef.current) onSelectNodeRef.current(next[0]);
          } else {
            if (onSelectNodeRef.current) onSelectNodeRef.current(null);
          }
        } else {
          setMultiSelectedNodes([nid]);
          multiSelectedNodesRef.current = [nid];
          if (
            !isReadOnlyModeRef.current &&
            transformControlsRef.current &&
            (activeToolRef.current === 'select' || activeToolRef.current === 'boxSelect')
          ) {
            transformControlsRef.current.attach(targetNode);
          }
          if (onSelectNodeRef.current) onSelectNodeRef.current(nid);
        }
        return;
      }

      if (selectedType === 'beam') {
        if (transformControlsRef.current) transformControlsRef.current.detach();
        setMultiSelectedNodes([]);
        multiSelectedNodesRef.current = [];
        if (onSelectBeamRef.current) {
          onSelectBeamRef.current(
            hitBeam.partName,
            hitBeam.beamKey,
            hitBeam.beamData || {
              'id1:': hitBeam.id1,
              'id2:': hitBeam.id2,
              beamType: hitBeam.beamType,
              partName: hitBeam.partName,
              beamKey: hitBeam.beamKey
            }
          );
        }
        return;
      }

      if (selectedType === 'surface') {
        if (transformControlsRef.current) transformControlsRef.current.detach();
        setMultiSelectedNodes([]);
        multiSelectedNodesRef.current = [];
        const pName = surfaceHitMeta.partName || Object.keys(jbeamParts || {})[0] || 'default_part';
        if (onSelectSurfaceRef.current) {
          onSelectSurfaceRef.current({ ...surfaceHitMeta, partName: pName });
        }
        return;
      }

      // Check Pressure Wheels 3D raycasting
      let hitWheel = null;
      if (
        selFilter.wheels !== false &&
        pressureWheelsGroupRef.current &&
        pressureWheelsGroupRef.current.children.length > 0
      ) {
        const wheelHits = raycaster.intersectObjects(pressureWheelsGroupRef.current.children, true);
        if (wheelHits.length > 0) {
          let curr = wheelHits[0].object;
          while (curr && curr !== pressureWheelsGroupRef.current) {
            if (curr.userData?.type === 'pressureWheel' && curr.userData.wheelDef) {
              hitWheel = curr.userData;
              break;
            }
            curr = curr.parent;
          }
        }
      }

      if (hitWheel && !selectedType) {
        if (transformControlsRef.current) transformControlsRef.current.detach();
        setMultiSelectedNodes([]);
        multiSelectedNodesRef.current = [];
        if (onSelectWheelRef.current) {
          onSelectWheelRef.current(hitWheel);
        }
        return;
      }

      // Check Torsion Bars 3D raycasting
      let hitTorsionBar = null;
      if (
        selFilter.wheels !== false &&
        torsionBarsGroupRef.current &&
        torsionBarsGroupRef.current.children.length > 0
      ) {
        const tbHits = raycaster.intersectObjects(torsionBarsGroupRef.current.children, true);
        if (tbHits.length > 0) {
          let curr = tbHits[0].object;
          while (curr && curr !== torsionBarsGroupRef.current) {
            if (curr.userData?.type === 'torsionbar' && curr.userData.torsionBar) {
              hitTorsionBar = curr.userData;
              break;
            }
            curr = curr.parent;
          }
        }
      }

      if (hitTorsionBar && !selectedType) {
        if (transformControlsRef.current) transformControlsRef.current.detach();
        setMultiSelectedNodes([]);
        multiSelectedNodesRef.current = [];
        if (onSelectTorsionBarRef.current) {
          onSelectTorsionBarRef.current(hitTorsionBar.torsionBar);
        }
        return;
      }

      // Check SlideNodes & Rails 3D raycasting
      let hitSlideNodeOrRail = null;
      if (
        selFilter.wheels !== false &&
        slideNodesGroupRef.current &&
        slideNodesGroupRef.current.children.length > 0
      ) {
        const snHits = raycaster.intersectObjects(slideNodesGroupRef.current.children, true);
        if (snHits.length > 0) {
          let curr = snHits[0].object;
          while (curr && curr !== slideNodesGroupRef.current) {
            if (curr.userData?.type === 'slidenode' || curr.userData?.type === 'rail') {
              hitSlideNodeOrRail = curr.userData;
              break;
            }
            curr = curr.parent;
          }
        }
      }

      if (hitSlideNodeOrRail && !selectedType) {
        if (transformControlsRef.current) transformControlsRef.current.detach();
        setMultiSelectedNodes([]);
        multiSelectedNodesRef.current = [];
        if (onSelectSlideNodeRef.current) {
          onSelectSlideNodeRef.current(hitSlideNodeOrRail);
        }
        return;
      }

      // Check Mechanisms (Thrusters, Couplers, Props, Lights) 3D raycasting
      let hitMechanism = null;
      if (
        selFilter.wheels !== false &&
        mechanismsGroupRef.current &&
        mechanismsGroupRef.current.children.length > 0
      ) {
        const mechHits = raycaster.intersectObjects(mechanismsGroupRef.current.children, true);
        if (mechHits.length > 0) {
          let curr = mechHits[0].object;
          while (curr && curr !== mechanismsGroupRef.current) {
            if (curr.userData?.selectable && curr.userData.type) {
              hitMechanism = curr.userData;
              break;
            }
            curr = curr.parent;
          }
        }
      }

      if (hitMechanism && !selectedType) {
        if (transformControlsRef.current) transformControlsRef.current.detach();
        setMultiSelectedNodes([]);
        multiSelectedNodesRef.current = [];
        if (onSelectMechanismRef.current) {
          onSelectMechanismRef.current(hitMechanism);
        }
        return;
      }

      // Direct 3D Submesh Raycasting (Collada .dae Visual Mesh Panel)
      const visualMeshManager = visualMeshManagerRef.current;
      if (
        visualMeshManager &&
        visualMeshManager.meshGroup &&
        visualMeshManager.meshGroup.visible &&
        visualMeshManager.meshGroup.children.length > 0
      ) {
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);

        const submeshHits = raycaster.intersectObjects(visualMeshManager.meshGroup.children, true);
        if (submeshHits.length > 0) {
          const hitObj = submeshHits[0].object;
          const submeshName = hitObj.name;
          if (submeshName && onHighlightSubmeshRef.current) {
            if (transformControlsRef.current) transformControlsRef.current.detach();
            setMultiSelectedNodes([]);
            multiSelectedNodesRef.current = [];
            onHighlightSubmeshRef.current(submeshName);
            if (onSelectNodeRef.current) onSelectNodeRef.current(null);
            if (onSelectBeamRef.current) onSelectBeamRef.current(null, null, null);
            if (onSelectSurfaceRef.current) onSelectSurfaceRef.current(null);
            if (onSelectWheelRef.current) onSelectWheelRef.current(null);
            if (onSelectTorsionBarRef.current) onSelectTorsionBarRef.current(null);
            if (onSelectSlideNodeRef.current) onSelectSlideNodeRef.current(null);
            if (onSelectMechanismRef.current) onSelectMechanismRef.current(null);
            return;
          }
        }
      }

      // Clicked empty space
      if (transformControlsRef.current) transformControlsRef.current.detach();
      setMultiSelectedNodes([]);
      multiSelectedNodesRef.current = [];
      if (onSelectNodeRef.current) onSelectNodeRef.current(null);
      if (onSelectBeamRef.current) onSelectBeamRef.current(null, null, null);
      if (onSelectSurfaceRef.current) onSelectSurfaceRef.current(null);
      if (onSelectWheelRef.current) onSelectWheelRef.current(null);
      if (onSelectTorsionBarRef.current) onSelectTorsionBarRef.current(null);
      if (onSelectSlideNodeRef.current) onSelectSlideNodeRef.current(null);
      if (onSelectMechanismRef.current) onSelectMechanismRef.current(null);
      if (onHighlightSubmeshRef.current) onHighlightSubmeshRef.current(null);
    };

    const handleContextMenu = (e) => {
      e.preventDefault();
      if (activeToolRef.current === 'addNode') return;
      handleCancelTool();
    };

    const handleKeyDown = (e) => {
      if (isViewportEditableTarget(e.target)) {
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setFocusConnectedTopology((prev) => !prev);
        return;
      }

      if (hasViewportModifier(e)) {
        return;
      }

      if (e.key === 'w' || e.key === 'W' || e.key === 'v' || e.key === 'V') {
        handleSetTool('select');
      } else if (e.key === 'b' || e.key === 'B') {
        handleSetTool(activeToolRef.current === 'boxSelect' ? 'select' : 'boxSelect');
      } else if (!isReadOnlyModeRef.current && (e.key === 'n' || e.key === 'N')) {
        handleSetTool(activeToolRef.current === 'addNode' ? 'select' : 'addNode');
      } else if (!isReadOnlyModeRef.current && (e.key === 'c' || e.key === 'C')) {
        handleSetTool(activeToolRef.current === 'addBeam' ? 'select' : 'addBeam');
      } else if (!isReadOnlyModeRef.current && (e.key === 't' || e.key === 'T')) {
        handleSetTool(activeToolRef.current === 'addTri' ? 'select' : 'addTri');
      } else if (!isReadOnlyModeRef.current && (e.key === 'q' || e.key === 'Q')) {
        handleSetTool(activeToolRef.current === 'addQuad' ? 'select' : 'addQuad');
      } else if (!isReadOnlyModeRef.current && (e.key === 'e' || e.key === 'E')) {
        if (selectedNodeId || multiSelectedNodesRef.current.length > 0) {
          handleExtrude([0, -0.3, 0]);
        } else {
          handleSetTool(activeToolRef.current === 'extrude' ? 'select' : 'extrude');
        }
      } else if (!isReadOnlyModeRef.current && (e.key === 'f' || e.key === 'F')) {
        handleQuickConnect();
      } else if (!isReadOnlyModeRef.current && (e.key === 'r' || e.key === 'R')) {
        handleSetTool(activeToolRef.current === 'batchRename' ? 'select' : 'batchRename');
      } else if (e.key === 'g' || e.key === 'G') {
        if (snapModeRef.current === 'grid') {
          cycleGridSnap();
        } else {
          handleToggleDaeSnapValue();
        }
      } else if (e.key === 'Escape') {
        handleCancelTool();
        if (isPanModeRef.current) {
          setIsPanMode(false);
        }
      } else if (!isReadOnlyModeRef.current && e.key === 'Delete') {
        const targetTag = e.target?.tagName?.toLowerCase();
        if (targetTag !== 'input' && targetTag !== 'textarea') {
          e.preventDefault();
          handleDeleteClick();
        }
      } else if (e.key === '.' || e.key === 'Home') {
        fitToStructureRef.current?.();
      }
    };

    let pointerMoveRafId = 0;
    let pendingPointerEvent = null;
    const throttledPointerMove = (e) => {
      if (isBoxSelectingRef.current) {
        handlePointerMove(e);
        return;
      }
      pendingPointerEvent = {
        clientX: e.clientX,
        clientY: e.clientY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey
      };
      if (pointerMoveRafId) return;
      pointerMoveRafId = requestAnimationFrame(() => {
        pointerMoveRafId = 0;
        if (isDisposed || !pendingPointerEvent) return;
        const ev = pendingPointerEvent;
        pendingPointerEvent = null;
        handlePointerMove(ev);
        if (activeToolRef.current !== 'select') requestRender();
      });
    };

    renderer.domElement.addEventListener('pointermove', throttledPointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('contextmenu', handleContextMenu);

    const currentWindow = container.ownerDocument?.defaultView || window;
    currentWindow.addEventListener('keydown', handleKeyDown);

    // Initial render
    requestRender();

    // Resize Observer to keep Three.js drawing buffer and aspect ratio in sync
    let resizeTimer = null;
    let resizeRafId = null;
    let lastW = 0;
    let lastH = 0;
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: newW, height: newH } = entry.contentRect;
        if (newW > 0 && newH > 0 && (Math.abs(newW - lastW) > 1 || Math.abs(newH - lastH) > 1)) {
          lastW = newW;
          lastH = newH;
          if (viewportSizeRef) {
            viewportSizeRef.current = { width: newW, height: newH };
          }
          if (beamsGroupRef.current) {
            beamsGroupRef.current.traverse((obj) => {
              if (obj.material && obj.material.isLineMaterial && obj.material.resolution) {
                obj.material.resolution.set(newW, newH);
              }
            });
          }
          setViewportWidth(Math.round(newW));
          // Immediately update camera aspect per frame without clearing the GPU buffer
          camera.aspect = newW / newH;
          camera.updateProjectionMatrix();

          // Debounce heavy WebGL buffer reallocations during CSS transitions to prevent flickering
          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(() => {
            if (isDisposed || !containerRef.current) return;
            if (resizeRafId) cancelAnimationFrame(resizeRafId);
            resizeRafId = requestAnimationFrame(() => {
              if (isDisposed || !containerRef.current) return;
              renderer.setSize(newW, newH, false);
              renderer.domElement.style.width = '100%';
              renderer.domElement.style.height = '100%';
              requestRender();
            });
          }, 100);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      onCameraStateChangeRef?.current?.({
        position: camera.position.toArray(),
        target: orbitControls.target.toArray()
      });
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      if (pointerMoveRafId) cancelAnimationFrame(pointerMoveRafId);
      if (resizeTimer) clearTimeout(resizeTimer);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      if (requestRenderRef) requestRenderRef.current = null;
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', throttledPointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      currentWindow.removeEventListener('keydown', handleKeyDown);
      transformControls.removeEventListener('change', requestRender);
      transformControls.dispose();
      orbitControls.removeEventListener('change', handleOrbitChange);
      orbitControls.removeEventListener('start', requestRender);
      orbitControls.removeEventListener('end', handleOrbitEnd);
      orbitControls.dispose();
      disposeObject3D(scene);
      if (typeof renderer.forceContextLoss === 'function') {
        renderer.forceContextLoss();
      }
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);
}
