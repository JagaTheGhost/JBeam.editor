import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { extractSystemsOverview } from '../features/systems/systemsExtractor.js';
import {
  insertTriggerLossless,
  insertPropLossless,
  insertBulbSlotLossless,
  insertCameraLossless,
  updateSystemItemInText,
  deleteSystemItemInText,
  insertGlowMapLossless,
  insertMirrorLossless
} from '../features/systems/systemsAstUpdater.js';
import { selectNodesInSim } from '../features/sim/simConnection.js';

/**
 * Manages Dedicated Systems Workspace state and lossless editing handlers
 * (triggers, lights/cones, glowMaps, props, cameras, openables, and suspension preview).
 */
export function useSystemsWorkspace({
  activeWorkspace,
  sysPartScope,
  sysAllCompositeParts,
  sysAssembledCompositeParts,
  mechWorkspaceTargetParts,
  workspaceIndex,
  simStatus,
  setWorkspacePrefs,
  resolveOrOpenTabForPart,
  applyEditToTab
}) {
  const [sysSelectedItem, setSysSelectedItem] = useState(null);
  const [sysToolMode, setSysToolMode] = useState('select');
  const [sysGizmoMode, setSysGizmoMode] = useState('translate');
  const [sysLayerVis, setSysLayerVis] = useState({
    triggers: true,
    lights: true,
    props: true,
    cameras: true,
    meshes: true
  });
  const [sysMeshRenderMode, setSysMeshRenderMode] = useState('shaded');
  const [sysLightSwitches, setSysLightSwitches] = useState({
    ignition: false,
    drl: false,
    lowbeam: false,
    highbeam: false,
    fog: false,
    brakelights: false,
    reverse: false,
    signal_L: false,
    signal_R: false,
    hazard: false,
    lightbar: false,
    interior: false
  });
  const [sysPendingPlacement, setSysPendingPlacement] = useState(null);
  const [sysBlinkOn, setSysBlinkOn] = useState(true);
  const [sysOpenablesProgress, setSysOpenablesProgress] = useState({});
  const [sysPropSim, setSysPropSim] = useState({
    steering: 0,
    rpm: 0,
    wheelspeed: 0,
    throttle: 0,
    brake: 0,
    turnsignal: 0,
    sunvisor: 0
  });
  const [sysSuspensionSim, setSysSuspensionSim] = useState({
    mode: 'bounce', // 'bounce' | 'steer' | 'roll' | 'bump'
    playing: false,
    steering: 0,
    compression: 0
  });
  const sysOpenablesProgressRef = useRef(sysOpenablesProgress);
  sysOpenablesProgressRef.current = sysOpenablesProgress;
  const sysOpenablesAnimRef = useRef(new Map());
  const [sysHiddenParts, setSysHiddenParts] = useState(() => new Set());
  const [sysSoloPart, setSysSoloPart] = useState(null);
  const [sysFocusTrigger, setSysFocusTrigger] = useState(null);
  const [sysCodeFilePath, setSysCodeFilePath] = useState(null);
  const [sysCodeRevealTarget, setSysCodeRevealTarget] = useState(null);

  useEffect(() => {
    const anyBlinking = Object.entries(sysLightSwitches || {}).some(
      ([k, v]) => v && /signal|hazard/i.test(k)
    );
    if (activeWorkspace !== 'systems' || !anyBlinking) {
      setSysBlinkOn(true);
      return;
    }
    const id = setInterval(() => setSysBlinkOn((prev) => !prev), 500);
    return () => clearInterval(id);
  }, [activeWorkspace, sysLightSwitches]);

  const effectiveSysLightSwitches = useMemo(
    () => ({ ...sysLightSwitches, blinkOn: sysBlinkOn }),
    [sysLightSwitches, sysBlinkOn]
  );

  const systemsTargetParts = useMemo(() => {
    if (
      sysPartScope === 'all' &&
      sysAllCompositeParts &&
      Object.keys(sysAllCompositeParts).filter((k) => k !== '__meta').length > 0
    ) {
      return sysAllCompositeParts;
    }
    const base =
      sysAssembledCompositeParts &&
      Object.keys(sysAssembledCompositeParts).filter((k) => k !== '__meta').length > 0
        ? sysAssembledCompositeParts
        : mechWorkspaceTargetParts;
    if (sysPartScope === 'systems' && base && typeof base === 'object') {
      const filtered = {};
      for (const [k, v] of Object.entries(base)) {
        if (k === '__meta' || k === '__mergedDicts') {
          filtered[k] = v;
          continue;
        }
        if (
          v &&
          typeof v === 'object' &&
          (v.triggers ||
            v.triggers2 ||
            v.props ||
            v.camerasInternal ||
            v.mirrors ||
            v.glowMap ||
            v.spotLights ||
            v.pointLights ||
            v.hydros ||
            v.couplers ||
            v.slots2 ||
            v.slots)
        ) {
          filtered[k] = v;
        }
      }
      if (Object.keys(filtered).filter((k) => k !== '__meta' && k !== '__mergedDicts').length > 0) {
        return filtered;
      }
    }
    return base;
  }, [sysPartScope, sysAllCompositeParts, sysAssembledCompositeParts, mechWorkspaceTargetParts]);

  const systemsOverview = useMemo(
    () => extractSystemsOverview(systemsTargetParts || {}),
    [systemsTargetParts]
  );

  const sysVisiblePartsSet = useMemo(() => {
    if (sysSoloPart) return new Set([sysSoloPart]);
    if (sysHiddenParts.size === 0) return null;
    const allNames = (systemsOverview.partSummaries || []).map((p) => p.partName);
    const pool = allNames.length > 0 ? allNames : systemsOverview.partNames || [];
    return new Set(pool.filter((pn) => !sysHiddenParts.has(pn)));
  }, [sysSoloPart, sysHiddenParts, systemsOverview]);

  const handleToggleSysPartVisible = useCallback((partName) => {
    setSysSoloPart(null);
    setSysHiddenParts((prev) => {
      const next = new Set(prev);
      if (next.has(partName)) next.delete(partName);
      else next.add(partName);
      return next;
    });
  }, []);

  const handleShowOnlySysSystemParts = useCallback(() => {
    setSysSoloPart(null);
    const hidden = new Set();
    for (const ps of systemsOverview.partSummaries || []) {
      if (ps.systemCount === 0) hidden.add(ps.partName);
    }
    setSysHiddenParts(hidden);
  }, [systemsOverview]);

  const activeSysSelectedItem = useMemo(() => {
    if (!sysSelectedItem) return null;
    const all = [
      ...(systemsOverview.triggers || []),
      ...(systemsOverview.lights || []),
      ...(systemsOverview.props || []),
      ...(systemsOverview.cameras || []),
      ...(systemsOverview.mirrors || []),
      ...(systemsOverview.glowMaps || []),
      ...(systemsOverview.hydros || []),
      ...(systemsOverview.couplers || []),
      ...(systemsOverview.occupants || [])
    ];
    return all.find((x) => x.uid === sysSelectedItem.uid) || sysSelectedItem;
  }, [sysSelectedItem, systemsOverview]);

  const handleSysSelectItem = useCallback(
    (item) => {
      setSysSelectedItem(item || null);
      if (!item) return;
      const fp = item.filePath || workspaceIndex?.partsMap?.[item.partName]?.filePath;
      if (fp) {
        setSysCodeFilePath(fp);
        setSysCodeRevealTarget({
          filePath: fp,
          lineNumber: item.__meta?.range ? item.__meta.range[0] + 1 : null,
          searchToken: item.id || item.mesh || item.name || item.materialKey,
          seq: Date.now()
        });
      }
      if (simStatus === 'connected') {
        const refIds = [
          item.idRef,
          item.idX,
          item.idY,
          ...(Array.isArray(item.refNodes) ? item.refNodes : [])
        ].filter(Boolean);
        if (refIds.length > 0) {
          selectNodesInSim(refIds);
        }
      }
    },
    [workspaceIndex, simStatus]
  );

  const handleSysFocus3D = useCallback((item) => {
    if (!item) return;
    setSysSelectedItem(item);
    setSysFocusTrigger({
      pos: item.origin || item.pos || item.center || [0, 0, 0.7],
      seq: Date.now()
    });
  }, []);

  const handleSysJumpToCode = useCallback(
    (item) => {
      if (!item) return;
      setSysSelectedItem(item);
      const fp = item.filePath || workspaceIndex?.partsMap?.[item.partName]?.filePath;
      if (fp) {
        setSysCodeFilePath(fp);
        setSysCodeRevealTarget({
          filePath: fp,
          lineNumber: item.__meta?.range ? item.__meta.range[0] + 1 : null,
          searchToken: item.id || item.name || item.materialKey,
          seq: Date.now()
        });
      }
      setWorkspacePrefs((prev) => ({
        ...prev,
        systems: { ...prev.systems, viewMode: 'split' }
      }));
    },
    [workspaceIndex, setWorkspacePrefs]
  );

  const animateSysOpenables = useCallback(
    (targetsMap) => {
      if (!targetsMap || typeof targetsMap !== 'object') return;
      const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

      for (const [opId, targetVal] of Object.entries(targetsMap)) {
        const existingRaf = sysOpenablesAnimRef.current.get(opId);
        if (existingRaf) cancelAnimationFrame(existingRaf);

        const startVal = Number(sysOpenablesProgressRef.current?.[opId]) || 0;
        const endVal = Math.max(0, Math.min(1, Number(targetVal) || 0));
        if (Math.abs(endVal - startVal) < 0.005) {
          setSysOpenablesProgress((prev) => ({ ...prev, [opId]: endVal }));
          continue;
        }

        const opInfo = (systemsOverview?.openables || []).find((o) => o.id === opId);
        const baseDur = opInfo?.animDurationMs || 800;
        const duration = Math.max(180, Math.round(baseDur * Math.abs(endVal - startVal)));
        const startTime = performance.now();

        const step = (now) => {
          const elapsed = now - startTime;
          const t = Math.min(1, elapsed / duration);
          const eased = easeInOutCubic(t);
          const cur = startVal + (endVal - startVal) * eased;
          setSysOpenablesProgress((prev) => ({ ...prev, [opId]: cur }));
          if (t < 1) {
            sysOpenablesAnimRef.current.set(opId, requestAnimationFrame(step));
          } else {
            sysOpenablesAnimRef.current.delete(opId);
          }
        };
        sysOpenablesAnimRef.current.set(opId, requestAnimationFrame(step));
      }
    },
    [systemsOverview?.openables]
  );

  useEffect(() => {
    if (activeWorkspace !== 'systems' || !sysSuspensionSim.playing) return;
    let rafId = null;
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) * 0.001;
      let steering = 0;
      let compression = 0;
      if (sysSuspensionSim.mode === 'bounce') {
        compression = Math.sin(t * 2.6) * 0.65;
      } else if (sysSuspensionSim.mode === 'steer') {
        steering = Math.sin(t * 2.0);
      } else if (sysSuspensionSim.mode === 'roll') {
        steering = Math.sin(t * 1.8) * 0.65;
        compression = Math.cos(t * 1.8) * 0.4;
      } else {
        compression = Math.abs(Math.sin(t * 3.1)) * 0.85;
      }
      setSysSuspensionSim((prev) => (prev.playing ? { ...prev, steering, compression } : prev));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [activeWorkspace, sysSuspensionSim.playing, sysSuspensionSim.mode]);

  const handleSysToggleOpenable = useCallback(
    (openableId) => {
      if (!openableId) return;
      const cur = Number(sysOpenablesProgressRef.current?.[openableId]) || 0;
      animateSysOpenables({ [openableId]: cur > 0.1 ? 0 : 1 });
    },
    [animateSysOpenables]
  );

  const handleSysUpdateItemTransform = useCallback(
    async (item, updates = {}) => {
      if (!item) return false;
      const tab = await resolveOrOpenTabForPart(item.partName, item.filePath);
      if (!tab) return false;

      const astUpdates = { ...updates };
      if (
        updates.absBng &&
        (item.kind === 'trigger' || item.kind === 'light' || item.kind === 'prop')
      ) {
        const origin = item.origin || item.center || [0, 0, 0];
        const delta = updates.deltaBng || [
          updates.absBng[0] - origin[0],
          updates.absBng[1] - origin[1],
          updates.absBng[2] - origin[2]
        ];
        if (item.usesGlobal || !item.idRef) {
          astUpdates.baseTranslationGlobal = updates.absBng;
        } else if (item.kind === 'trigger' && item.frame) {
          const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
          const bt = item.baseTranslation || [0, 0, 0];
          astUpdates.baseTranslation = [
            bt[0] + dot(delta, item.frame.nx),
            bt[1] + dot(delta, item.frame.camUp),
            bt[2] + dot(delta, item.frame.nz)
          ];
        } else if (item.kind === 'light' || item.kind === 'prop') {
          const bt = item.baseTranslation || [0, 0, 0];
          const ax = item.axes;
          if (ax) {
            const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            astUpdates.baseTranslation = [
              bt[0] + dot(delta, ax.X),
              bt[1] + dot(delta, ax.Y),
              bt[2] + dot(delta, ax.Z)
            ];
          } else {
            astUpdates.baseTranslationGlobal = updates.absBng;
          }
        }
      } else if (updates.absBng && item.kind === 'bulb') {
        astUpdates.origin = updates.absBng;
      } else if (updates.absBng && item.kind === 'camera') {
        astUpdates.pos = updates.absBng;
      } else if (updates.deltaBng && item.kind === 'mirror') {
        const curT = item.refBaseTranslation || [0, 0, 0];
        astUpdates.refBaseTranslation = [
          curT[0] + updates.deltaBng[0],
          curT[1] + updates.deltaBng[1],
          curT[2] + updates.deltaBng[2]
        ];
      }

      if (
        updates.rotDeltaDeg &&
        (item.kind === 'light' ||
          item.kind === 'prop' ||
          item.kind === 'trigger' ||
          item.kind === 'bulb' ||
          item.kind === 'mirror')
      ) {
        const curRot = item.rot ||
          item.rotGlobal ||
          item.baseRotationGlobal ||
          item.baseRotation || [0, 0, 0];
        const nextRot = [
          curRot[0] + updates.rotDeltaDeg[0],
          curRot[1] + updates.rotDeltaDeg[1],
          curRot[2] + updates.rotDeltaDeg[2]
        ];
        if (item.kind === 'bulb') astUpdates.rot = nextRot;
        else if (item.kind === 'mirror' || item.baseRotationGlobal)
          astUpdates.baseRotationGlobal = nextRot;
        else astUpdates.baseRotation = nextRot;
      }

      const res = updateSystemItemInText(tab.content || '', item, astUpdates);
      if (res && !res.error && res.modified && res.updatedText !== tab.content) {
        applyEditToTab(tab.id, res.updatedText, `sys-edit-${item.kind}`);
        return true;
      }
      return false;
    },
    [resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleSysPlaceNewItem = useCallback(
    async ({
      toolMode,
      posBng,
      nearestNodes,
      ownerPart,
      id,
      shape,
      action,
      electric,
      bulbType,
      lightKind,
      immediate = false
    }) => {
      const defaultPart =
        ownerPart ||
        systemsOverview.partNames.find((n) => /body|cab|dash|headlight|main/i.test(n)) ||
        systemsOverview.partNames[0] ||
        'main';
      if (!immediate) {
        setSysPendingPlacement({ toolMode, posBng, nearestNodes, ownerPart: defaultPart });
        return true;
      }
      const tab = await resolveOrOpenTabForPart(defaultPart);
      if (!tab) return false;
      const refs = nearestNodes || ['main', 'main', 'main'];
      let res = null;
      let searchToken = '';

      if (toolMode === 'place_trigger') {
        const uidNum = (systemsOverview.triggers?.length || 0) + 1;
        searchToken = (id || '').trim() || `custom_trigger_${uidNum}`;
        const trigType = shape === 'sphere' ? 'sphere' : 'box';
        res = insertTriggerLossless(tab.content || '', defaultPart, {
          id: searchToken,
          idRef: refs[0],
          idX: refs[1],
          idY: refs[2],
          type: trigType,
          action: action || undefined,
          pos: { x: posBng[0], y: posBng[1], z: posBng[2] },
          size:
            trigType === 'sphere' ? { x: 0.08, y: 0.08, z: 0.08 } : { x: 0.14, y: 0.04, z: 0.09 }
        });
      } else if (toolMode === 'place_light') {
        if (lightKind === 'bulb') {
          searchToken =
            (id || '').trim() || `custom_bulb_${(systemsOverview.lights?.length || 0) + 1}`;
          res = insertBulbSlotLossless(tab.content || '', defaultPart, {
            slotName: searchToken,
            bulb: bulbType || 'headlightBulb_halogen_55W',
            description: searchToken,
            electric: electric || 'lowbeam',
            nodeRef: refs[0],
            nodeX: refs[1],
            nodeY: refs[2],
            deformGroup: '',
            pos: { x: posBng[0], y: posBng[1], z: posBng[2] },
            rot: { x: 0, y: 0, z: posBng[1] > 0 ? 0 : 180 },
            shadow: true
          });
        } else {
          searchToken = 'SPOTLIGHT';
          res = insertPropLossless(tab.content || '', defaultPart, {
            mesh: 'SPOTLIGHT',
            func: electric || 'lowhighbeam',
            idRef: refs[0],
            idX: refs[1],
            idY: refs[2],
            pos: { x: posBng[0], y: posBng[1], z: posBng[2] },
            rot: { x: 0, y: 0, z: posBng[1] > 0 ? 0 : 180 },
            outerAngle: 55,
            range: 65
          });
        }
      } else if (toolMode === 'place_prop') {
        searchToken = (id || '').trim() || 'custom_prop';
        res = insertPropLossless(tab.content || '', defaultPart, {
          mesh: searchToken,
          func: 'steering',
          idRef: refs[0],
          idX: refs[1],
          idY: refs[2],
          pos: { x: posBng[0], y: posBng[1], z: posBng[2] }
        });
      } else if (toolMode === 'place_camera') {
        searchToken = (id || '').trim() || `cam_${(systemsOverview.cameras?.length || 0) + 1}`;
        res = insertCameraLossless(tab.content || '', defaultPart, {
          camType: searchToken,
          x: posBng[0],
          y: posBng[1],
          z: posBng[2],
          fov: 65,
          refNodes: [refs[0], refs[1], refs[2], refs[0], refs[1], refs[2]]
        });
      }

      if (res && !res.error && res.updatedText && res.updatedText !== tab.content) {
        applyEditToTab(tab.id, res.updatedText, `sys-place-${toolMode}`);
        if (tab.filePath) {
          setSysCodeFilePath(tab.filePath);
          setSysCodeRevealTarget({ filePath: tab.filePath, searchToken, seq: Date.now() });
        }
        setSysPendingPlacement(null);
        setSysToolMode('select');
        return true;
      }
      return false;
    },
    [systemsOverview, resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleSysCreateFromForm = useCallback(
    async (def) => {
      const partName = def?.partName || systemsOverview.partNames?.[0] || 'main';
      const tab = await resolveOrOpenTabForPart(partName);
      if (!tab) return false;

      let fallbackPos = [0, 0, 0.8];
      const allNodes = Object.values(systemsOverview.mergedNodesMap || {});
      if (allNodes.length > 0) {
        let sx = 0,
          sy = 0,
          sz = 0;
        for (const n of allNodes) {
          sx += Number(n.posX ?? n.pos?.[0]) || 0;
          sy += Number(n.posY ?? n.pos?.[1]) || 0;
          sz += Number(n.posZ ?? n.pos?.[2]) || 0;
        }
        fallbackPos = [sx / allNodes.length, sy / allNodes.length, sz / allNodes.length];
      }
      const posArr = Array.isArray(def.posBng) && def.posBng.length >= 3 ? def.posBng : fallbackPos;
      const nodeKeys =
        Array.isArray(def.nearestNodes) && def.nearestNodes.length >= 3
          ? def.nearestNodes
          : Object.keys(
              systemsTargetParts?.[partName]?.nodes || systemsOverview.mergedNodesMap || {}
            ).filter((k) => k !== '__meta');
      const r0 = nodeKeys[0] || 'main';
      const r1 = nodeKeys[1] || r0;
      const r2 = nodeKeys[2] || r1;
      let res = null;
      if (def.kind === 'trigger') {
        const trigType = def.shape === 'sphere' ? 'sphere' : 'box';
        res = insertTriggerLossless(tab.content || '', partName, {
          id: def.id,
          idRef: r0,
          idX: r1,
          idY: r2,
          type: trigType,
          action: def.action,
          pos: { x: posArr[0], y: posArr[1], z: posArr[2] },
          size:
            trigType === 'sphere' ? { x: 0.08, y: 0.08, z: 0.08 } : { x: 0.14, y: 0.04, z: 0.08 }
        });
      } else if (def.kind === 'spotlight' || def.kind === 'prop') {
        res = insertPropLossless(tab.content || '', partName, {
          mesh: def.kind === 'spotlight' ? 'SPOTLIGHT' : def.id,
          func: def.kind === 'spotlight' ? def.electric : 'steering',
          idRef: r0,
          idX: r1,
          idY: r2,
          pos: { x: posArr[0], y: posArr[1], z: posArr[2] },
          ...(def.kind === 'spotlight' ? { rot: { x: 0, y: 0, z: posArr[1] > 0 ? 0 : 180 } } : {})
        });
      } else if (def.kind === 'bulb') {
        res = insertBulbSlotLossless(tab.content || '', partName, {
          slotName: def.id,
          bulb: def.bulb,
          description: def.id,
          electric: def.electric,
          nodeRef: r0,
          nodeX: r1,
          nodeY: r2,
          deformGroup: '',
          pos: { x: posArr[0], y: posArr[1], z: posArr[2] },
          rot: { x: 0, y: 0, z: posArr[1] > 0 ? 0 : 180 },
          shadow: true
        });
      } else if (def.kind === 'camera') {
        res = insertCameraLossless(tab.content || '', partName, {
          camType: def.id,
          x: posArr[0],
          y: posArr[1],
          z: posArr[2],
          fov: 65,
          refNodes: [r0, r1, r2, r0, r1, r2]
        });
      }
      if (res && !res.error && res.updatedText && res.updatedText !== tab.content) {
        applyEditToTab(tab.id, res.updatedText, `sys-new-${def.kind}`);
        if (tab.filePath) {
          setSysCodeFilePath(tab.filePath);
          setSysCodeRevealTarget({ filePath: tab.filePath, searchToken: def.id, seq: Date.now() });
        }
        setSysPendingPlacement(null);
        return true;
      }
      return false;
    },
    [systemsOverview, systemsTargetParts, resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleSysDeleteItem = useCallback(
    async (item) => {
      if (!item) return false;
      const tab = await resolveOrOpenTabForPart(item.partName, item.filePath);
      if (!tab) return false;
      const res = deleteSystemItemInText(tab.content || '', item);
      if (res && !res.error && res.modified && res.updatedText !== tab.content) {
        applyEditToTab(tab.id, res.updatedText, `sys-del-${item.kind}`);
        setSysSelectedItem(null);
        return true;
      }
      return false;
    },
    [resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleSysInsertGlowMap = useCallback(
    async (partName, glowDef) => {
      if (!partName || !glowDef?.materialKey)
        return { ok: false, error: 'Missing material key or part' };
      const tab = await resolveOrOpenTabForPart(partName);
      if (!tab) return { ok: false, error: 'Could not resolve source file tab' };
      const res = insertGlowMapLossless(tab.content || '', partName, glowDef);
      if (res && !res.error && res.updatedText !== tab.content) {
        applyEditToTab(tab.id, res.updatedText, 'sys-insert-glowmap');
        return { ok: true, error: null };
      }
      return { ok: false, error: res?.error || 'Failed to insert GlowMap' };
    },
    [resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleSysInsertMirror = useCallback(
    async (partName, mirrorDef) => {
      if (!partName || !mirrorDef?.mesh) return { ok: false, error: 'Missing mesh name or part' };
      const tab = await resolveOrOpenTabForPart(partName);
      if (!tab) return { ok: false, error: 'Could not resolve source file tab' };
      const res = insertMirrorLossless(tab.content || '', partName, mirrorDef);
      if (res && !res.error && res.updatedText !== tab.content) {
        applyEditToTab(tab.id, res.updatedText, 'sys-insert-mirror');
        return { ok: true, error: null };
      }
      return { ok: false, error: res?.error || 'Failed to insert Mirror' };
    },
    [resolveOrOpenTabForPart, applyEditToTab]
  );

  return {
    handleSysInsertGlowMap,
    handleSysInsertMirror,
    sysSelectedItem,
    setSysSelectedItem,
    sysToolMode,
    setSysToolMode,
    sysGizmoMode,
    setSysGizmoMode,
    sysLayerVis,
    setSysLayerVis,
    sysMeshRenderMode,
    setSysMeshRenderMode,
    sysLightSwitches,
    setSysLightSwitches,
    sysPendingPlacement,
    setSysPendingPlacement,
    sysOpenablesProgress,
    setSysOpenablesProgress,
    sysOpenablesAnimRef,
    sysPropSim,
    setSysPropSim,
    sysSuspensionSim,
    setSysSuspensionSim,
    sysHiddenParts,
    setSysHiddenParts,
    sysSoloPart,
    setSysSoloPart,
    sysFocusTrigger,
    sysCodeFilePath,
    setSysCodeFilePath,
    sysCodeRevealTarget,
    setSysCodeRevealTarget,
    effectiveSysLightSwitches,
    systemsTargetParts,
    systemsOverview,
    sysVisiblePartsSet,
    activeSysSelectedItem,
    handleToggleSysPartVisible,
    handleShowOnlySysSystemParts,
    handleSysSelectItem,
    handleSysFocus3D,
    handleSysJumpToCode,
    animateSysOpenables,
    handleSysToggleOpenable,
    handleSysUpdateItemTransform,
    handleSysPlaceNewItem,
    handleSysCreateFromForm,
    handleSysDeleteItem
  };
}
