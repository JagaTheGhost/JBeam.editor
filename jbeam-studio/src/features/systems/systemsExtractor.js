/**
 * JBeam Studio - Vehicle Systems Extractor (Triggers, Lights, Props, Cameras, Mirrors, GlowMaps & Openables)
 * Independent of Assembly .pc files: operates directly on workspace JBeam part maps and open tabs.
 */
import * as THREE from 'three';
import {
  extractNodeCoords,
  toJsArray as toRowArray,
  getRowsList
} from '../../domain/jbeam/elementUtils.js';
import { computeTriggerPlacement } from '../jbeam/triggersMath.js';
import { bulbDirection } from '../jbeam/systemPlacers.js';

const DEG = Math.PI / 180;

function normalizeRowWithHeader(row, header) {
  if (!row || typeof row !== 'object') return null;
  const arr = toRowArray(row);
  if (!arr) return row;
  if (!Array.isArray(header)) return null;
  const obj = { __meta: row.__meta || null };
  for (let i = 0; i < header.length; i++) {
    const h = header[i];
    if (h !== undefined && arr[i] !== undefined) {
      obj[h] = arr[i];
    }
  }
  const tail = arr[arr.length - 1];
  if (tail && typeof tail === 'object' && !toRowArray(tail)) {
    for (const [k, v] of Object.entries(tail)) {
      if (k !== '__meta') obj[k] = v;
    }
  }
  return obj;
}

function readXYZ(v, d = 0) {
  if (v && typeof v === 'object') {
    const n = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
    return Array.isArray(v) ? [n(v[0]), n(v[1]), n(v[2])] : [n(v.x), n(v.y), n(v.z)];
  }
  if (typeof v === 'number' && Number.isFinite(v)) return [v, v, v];
  return [d, d, d];
}

function parseColorRgb(raw, fallback = [255, 240, 170]) {
  if (!raw) return fallback;
  if (typeof raw === 'object' && 'r' in raw) {
    return [Number(raw.r) || 0, Number(raw.g) || 0, Number(raw.b) || 0];
  }
  if (Array.isArray(raw) && raw.length >= 3) {
    const scale = raw[0] <= 1 && raw[1] <= 1 && raw[2] <= 1 ? 255 : 1;
    return [Math.round(raw[0] * scale), Math.round(raw[1] * scale), Math.round(raw[2] * scale)];
  }
  return fallback;
}

function extractSlotRowInfo(row) {
  if (!row || typeof row !== 'object') return null;
  const arr = toRowArray(row);
  if (arr) {
    if (typeof arr[0] !== 'string' || arr[0] === 'name' || arr[0] === 'type') return null;
    const opts = arr.find((c) => c && typeof c === 'object' && !toRowArray(c)) || null;
    const rawAllow = arr[1];
    const allowArr = toRowArray(rawAllow);
    const allowTypes = allowArr
      ? allowArr.map(String)
      : typeof rawAllow === 'string' && rawAllow
        ? [rawAllow]
        : [];
    return {
      slotName: arr[0],
      allowTypes,
      defaultPart: typeof arr[3] === 'string' ? arr[3] : typeof arr[2] === 'string' ? arr[2] : '',
      description: typeof arr[4] === 'string' ? arr[4] : arr[0],
      variables: opts?.variables || null
    };
  }
  const slotName =
    typeof row.name === 'string' ? row.name : typeof row.type === 'string' ? row.type : '';
  if (!slotName || slotName === 'name' || slotName === 'type') return null;
  const rawAllow = row.allowTypes ?? row.type;
  const allowTypes = Array.isArray(rawAllow)
    ? rawAllow.map(String)
    : typeof rawAllow === 'string' && rawAllow
      ? [rawAllow]
      : [];
  return {
    slotName,
    allowTypes,
    defaultPart: typeof row.default === 'string' ? row.default : '',
    description: typeof row.description === 'string' ? row.description : slotName,
    variables: row.variables || row.options?.variables || null
  };
}

function inferElectricChannel(funcOrElectric = '', hintName = '') {
  const s = `${funcOrElectric || ''} ${hintName || ''}`.toLowerCase();
  if (/highbeam/.test(s)) return 'highbeam';
  if (/lowhighbrake|brakelight|brake/.test(s)) return 'brakelights';
  if (/lowhighbeam|lowbeam|running|drl|marker|plate|parking|nightlight/.test(s))
    return /drl/.test(s) ? 'drl' : 'lowbeam';
  if (/reverse/.test(s)) return 'reverse';
  if (/signal_l|signal.*_l\b|left/.test(s)) return 'signal_L';
  if (/signal_r|signal.*_r\b|right/.test(s)) return 'signal_R';
  if (/hazard/.test(s)) return 'hazard';
  if (/fog/.test(s)) return 'fog';
  if (/lightbar|beacon|police|strobe|flasher/.test(s)) return 'lightbar';
  if (/interior|dome|trunk.*light|cabin/.test(s)) return 'interior';
  return funcOrElectric || 'lowbeam';
}

function inferOpenableCategory(partKey = '', idOrAction = '') {
  const s = `${partKey} ${idOrAction}`.toLowerCase();
  if (/(?:^|_|\s)(hood)(?:_|\s|$)|hoodcatch|hoodrelease/.test(s))
    return { id: 'hood', label: 'Hood', axis: 'x-', maxDeg: 52 };
  if (/cab_tilt|cabtilt/.test(s))
    return { id: 'cab_tilt', label: 'Cab Tilt', axis: 'x-', maxDeg: 48 };
  if (/(?:^|_|\s)(tailgate)(?:_|\s|$)|tailgatecatch|tailgaterelease/.test(s))
    return { id: 'tailgate', label: 'Tailgate', axis: 'x+', maxDeg: 85 };
  if (/(?:^|_|\s)(trunk|decklid|hatch)(?:_|\s|$)/.test(s))
    return { id: 'trunk', label: 'Trunk / Hatch', axis: 'x+', maxDeg: 58 };
  if (/door_fl|door_l(?:_|\s|$)|doorglass_fl|doorpanel_fl|mirror_l(?:_|\s|$)|cab_door_l/.test(s))
    return { id: 'door_FL', label: 'Front Left Door', axis: 'z-', maxDeg: 62 };
  if (/door_fr|door_r(?:_|\s|$)|doorglass_fr|doorpanel_fr|mirror_r(?:_|\s|$)|cab_door_r/.test(s))
    return { id: 'door_FR', label: 'Front Right Door', axis: 'z+', maxDeg: 62 };
  if (/door_rl|doorglass_rl|doorpanel_rl/.test(s))
    return { id: 'door_RL', label: 'Rear Left Door', axis: 'z-', maxDeg: 60 };
  if (/door_rr|doorglass_rr|doorpanel_rr/.test(s))
    return { id: 'door_RR', label: 'Rear Right Door', axis: 'z+', maxDeg: 60 };
  if (/cargobox.*reardoor_l|reardoor_l|storage.*_l(?:_|\s|$)/.test(s))
    return { id: 'reardoor_L', label: 'Rear/Storage Left Door', axis: 'z-', maxDeg: 95 };
  if (/cargobox.*reardoor_r|reardoor_r|storage.*_r(?:_|\s|$)/.test(s))
    return { id: 'reardoor_R', label: 'Rear/Storage Right Door', axis: 'z+', maxDeg: 95 };
  return null;
}

function isNonPanelCarrierPart(partKey = '') {
  return /(?:^|_)(body|dash|interior|console|chassis|frame|unibody|floor|cockpit)(?:_|$)/i.test(
    String(partKey)
  );
}

function collectFlexbodyNamesFromPart(part) {
  const names = [];
  if (!part?.flexbodies) return names;
  for (const row of getRowsList(part.flexbodies)) {
    if (!row) continue;
    const arr = toRowArray(row);
    if (arr && typeof arr[0] === 'string' && arr[0].toLowerCase() !== 'mesh') {
      names.push(arr[0]);
    } else if (typeof row === 'object' && typeof row.mesh === 'string') {
      names.push(row.mesh);
    }
  }
  return names;
}

function computeHingeForOpenable(openMeta, nodesList = []) {
  if (!nodesList.length) {
    if (openMeta.id === 'hood') return { pivot: [0, -0.75, 0.96], axis: [-1, 0, 0] };
    if (openMeta.id === 'cab_tilt') return { pivot: [0, -1.9, 0.72], axis: [-1, 0, 0] };
    if (openMeta.id === 'tailgate') return { pivot: [0, 1.45, 0.55], axis: [1, 0, 0] };
    if (openMeta.id === 'trunk') return { pivot: [0, 1.45, 1.02], axis: [1, 0, 0] };
    if (openMeta.id.includes('FL')) return { pivot: [0.88, -0.82, 0.72], axis: [0, 0, -1] };
    if (openMeta.id.includes('FR')) return { pivot: [-0.88, -0.82, 0.72], axis: [0, 0, 1] };
    if (openMeta.id.includes('RL') || openMeta.id === 'reardoor_L')
      return { pivot: [0.88, 0.3, 0.72], axis: [0, 0, -1] };
    if (openMeta.id.includes('RR') || openMeta.id === 'reardoor_R')
      return { pivot: [-0.88, 0.3, 0.72], axis: [0, 0, 1] };
    return { pivot: [0, 0, 0.7], axis: [-1, 0, 0] };
  }

  let minX = Infinity,
    maxX = -Infinity;
  let minY = Infinity,
    maxY = -Infinity;
  let minZ = Infinity,
    maxZ = -Infinity;
  let sumZ = 0;
  for (const p of nodesList) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
    if (p[2] < minZ) minZ = p[2];
    if (p[2] > maxZ) maxZ = p[2];
    sumZ += p[2];
  }
  const midX = (minX + maxX) * 0.5;
  const fallbackZ = sumZ / nodesList.length;

  const avgZWhere = (pred) => {
    const matched = nodesList.filter(pred);
    if (!matched.length) return fallbackZ;
    return matched.reduce((s, p) => s + p[2], 0) / matched.length;
  };

  if (openMeta.id === 'hood') {
    const hingeZ = avgZWhere((p) => p[1] >= maxY - 0.16);
    return { pivot: [midX, maxY, hingeZ], axis: [-1, 0, 0] };
  }
  if (openMeta.id === 'cab_tilt') {
    // Cab tilts forward around front lower mounts (minY, bottom Z band)
    const hingeZ = avgZWhere((p) => p[1] <= minY + 0.35 && p[2] <= minZ + 0.45);
    return { pivot: [midX, minY, hingeZ], axis: [-1, 0, 0] };
  }
  if (openMeta.id === 'tailgate') {
    // Pickup/keitora tailgate pivots along bottom edge (minZ) opening rear wall downward (+Z -> +Y)
    const hingeY = nodesList
      .filter((p) => p[2] <= minZ + 0.15)
      .reduce((s, p, _, a) => s + p[1] / a.length, maxY);
    return { pivot: [midX, hingeY, minZ], axis: [1, 0, 0] };
  }
  if (openMeta.id === 'trunk') {
    const hingeZ = avgZWhere((p) => p[1] <= minY + 0.16);
    return { pivot: [midX, minY, hingeZ], axis: [1, 0, 0] };
  }
  if (openMeta.id === 'reardoor_L' || openMeta.id === 'reardoor_R') {
    const isLeft = openMeta.id.endsWith('_L') || midX > 0;
    const edgeX = isLeft ? maxX : minX;
    return { pivot: [edgeX, maxY, fallbackZ], axis: [0, 0, isLeft ? 1 : -1] };
  }
  // Side Doors: hinge sits at front-most (minY) outer edge (maxX for left/+X, minX for right/-X)
  const isLeft = openMeta.id.includes('L') || midX > 0;
  const edgeX = isLeft ? maxX : minX;
  const hingeZ = avgZWhere((p) => p[1] <= minY + 0.28);
  return {
    pivot: [edgeX, minY, hingeZ],
    axis: [0, 0, isLeft ? -1 : 1]
  };
}

function buildNodeFrame(ref, px, py) {
  const xa = new THREE.Vector3(px[0] - ref[0], px[1] - ref[1], px[2] - ref[2]);
  const ya = new THREE.Vector3(py[0] - ref[0], py[1] - ref[1], py[2] - ref[2]);
  if (xa.lengthSq() < 1e-10 || ya.lengthSq() < 1e-10) return null;
  const X = xa.normalize();
  const Y = new THREE.Vector3().crossVectors(ya, X);
  if (Y.lengthSq() < 1e-10) return null;
  Y.normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
  return { X, Y, Z };
}

/**
 * Computes light/prop placement & oriented local axes in BeamNG world coords (nodeFrame + propRotation).
 */
function resolvePropPlacement(rowObj, nodesDict) {
  const idRef = rowObj['idRef:'] ?? rowObj.idRef;
  const idX = rowObj['idX:'] ?? rowObj.idX;
  const idY = rowObj['idY:'] ?? rowObj.idY;
  const nRef = idRef ? nodesDict[String(idRef)] : null;
  const nX = idX ? nodesDict[String(idX)] : null;
  const nY = idY ? nodesDict[String(idY)] : null;

  const hasGlobalPos =
    rowObj.baseTranslationGlobal && typeof rowObj.baseTranslationGlobal === 'object';
  const hasGlobalRot = rowObj.baseRotationGlobal && typeof rowObj.baseRotationGlobal === 'object';
  let origin = hasGlobalPos ? readXYZ(rowObj.baseTranslationGlobal, 0) : null;
  let axes = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
  let dir = [0, -1, 0];

  if (nRef && nX && nY) {
    const ref = extractNodeCoords(nRef);
    const px = extractNodeCoords(nX);
    const py = extractNodeCoords(nY);
    const nf = buildNodeFrame(ref, px, py);
    if (nf) {
      if (!origin) {
        const bt = readXYZ(rowObj.baseTranslation, 0);
        const oVec = new THREE.Vector3(ref[0], ref[1], ref[2])
          .addScaledVector(nf.X, bt[0])
          .addScaledVector(nf.Y, bt[1])
          .addScaledVector(nf.Z, bt[2]);
        origin = [oVec.x, oVec.y, oVec.z];
      }
      const qBasis = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(nf.X, nf.Y, nf.Z)
      );
      let qFinal;
      if (hasGlobalRot) {
        const rg = readXYZ(rowObj.baseRotationGlobal, 0);
        qFinal = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(-rg[0] * DEG, -rg[1] * DEG, -rg[2] * DEG, 'XZY')
        );
      } else {
        const br = readXYZ(rowObj.baseRotation, 0);
        const qLocal = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(br[0] * DEG, br[1] * DEG, br[2] * DEG, 'ZYX')
        );
        qFinal = qBasis.multiply(qLocal);
      }
      const axX = new THREE.Vector3(1, 0, 0).applyQuaternion(qFinal);
      const axY = new THREE.Vector3(0, 1, 0).applyQuaternion(qFinal);
      const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(qFinal);
      axes = {
        X: [axX.x, axX.y, axX.z],
        Y: [axY.x, axY.y, axY.z],
        Z: [axZ.x, axZ.y, axZ.z]
      };
      dir = [axY.x, axY.y, axY.z];
    }
  } else {
    if (nRef && !origin) {
      const ref = extractNodeCoords(nRef);
      const bt = readXYZ(rowObj.baseTranslation, 0);
      origin = [ref[0] + bt[0], ref[1] + bt[1], ref[2] + bt[2]];
    }
    if (hasGlobalRot) {
      const rg = readXYZ(rowObj.baseRotationGlobal, 0);
      const qGlobal = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(-rg[0] * DEG, -rg[1] * DEG, -rg[2] * DEG, 'XZY')
      );
      const axX = new THREE.Vector3(1, 0, 0).applyQuaternion(qGlobal);
      const axY = new THREE.Vector3(0, 1, 0).applyQuaternion(qGlobal);
      const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(qGlobal);
      axes = {
        X: [axX.x, axX.y, axX.z],
        Y: [axY.x, axY.y, axY.z],
        Z: [axZ.x, axZ.y, axZ.z]
      };
      dir = [axY.x, axY.y, axY.z];
    }
  }

  if (!origin) origin = [0, 0, 0.7];
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  dir = [dir[0] / len, dir[1] / len, dir[2] / len];
  return {
    origin,
    dir,
    axes,
    usesGlobal: Boolean(hasGlobalPos),
    idRef: idRef ? String(idRef) : null,
    idX: idX ? String(idX) : null,
    idY: idY ? String(idY) : null
  };
}

/**
 * Evaluates whether a BeamNG electrics/glowMap light channel is active for a switch state map.
 */
export function isLightChannelOn(channel = '', lightSwitches = {}, defaultWhenEmpty = false) {
  const k = String(channel || '')
    .toLowerCase()
    .replace(/(?:_filament(?:_alt|_dim)?|_alt|_dim|^generic_)/g, '')
    .trim();
  if (!k || k === 'always') return k === 'always' ? true : defaultWhenEmpty;
  if (k.includes('lowhighbeam') || k.includes('runninglight'))
    return Boolean(lightSwitches.lowbeam || lightSwitches.highbeam);
  if (k === 'lowbeam' || k.startsWith('lowbeam')) return Boolean(lightSwitches.lowbeam);
  if (k.startsWith('highbeam')) return Boolean(lightSwitches.highbeam);
  if (k.includes('lowhighbrake'))
    return Boolean(lightSwitches.lowbeam || lightSwitches.highbeam || lightSwitches.brakelights);
  if (k.includes('brake')) return Boolean(lightSwitches.brakelights);
  if (k.includes('reverse')) return Boolean(lightSwitches.reverse);
  if (k.includes('fog')) return Boolean(lightSwitches.fog);
  if (k === 'drl' || k.startsWith('drl'))
    return Boolean(lightSwitches.drl || lightSwitches.lowbeam || lightSwitches.ignition);
  if (k.includes('signal_l'))
    return Boolean(
      (lightSwitches.signal_L || lightSwitches.hazard) && lightSwitches.blinkOn !== false
    );
  if (k.includes('signal_r'))
    return Boolean(
      (lightSwitches.signal_R || lightSwitches.hazard) && lightSwitches.blinkOn !== false
    );
  if (k.includes('hazard')) return Boolean(lightSwitches.hazard && lightSwitches.blinkOn !== false);
  if (
    k.includes('lightbar') ||
    k.includes('beacon') ||
    k.includes('strobe') ||
    /^(red|blue|amber)_?\d*/.test(k)
  )
    return Boolean(lightSwitches.lightbar);
  if (
    k.includes('dome') ||
    k.includes('interior') ||
    k.includes('nightlight') ||
    k.includes('courtesy')
  )
    return Boolean(lightSwitches.interior || lightSwitches.lowbeam);
  if (k === 'ignitionlevel' || k === 'ignition') return Boolean(lightSwitches.ignition);
  return false;
}

/**
 * Evaluates active glowMap material overrides given current lightSwitch state.
 */
export function evaluateGlowMapActive(glowMaps = [], lightSwitches = {}) {
  const out = new Map();

  for (const gm of glowMaps) {
    if (!gm?.materialKey) continue;
    const rawFn = gm.simpleFunction;
    const fns = typeof rawFn === 'string' ? [[rawFn, 1]] : Object.entries(rawFn || {});
    let active = false;
    let intense = false;
    for (const [fnKey, weight] of fns) {
      if (isLightChannelOn(fnKey, lightSwitches, false)) {
        active = true;
        const kl = String(fnKey).toLowerCase();
        if (
          Number(weight) >= 1 &&
          gm.on_intense &&
          (kl.includes('brake') || kl.includes('highbeam'))
        ) {
          intense = true;
        }
      }
    }
    if (active) {
      const target = intense && gm.on_intense ? gm.on_intense : gm.on || gm.off;
      if (target) out.set(gm.materialKey.toLowerCase(), target);
    } else if (gm.off) {
      out.set(gm.materialKey.toLowerCase(), gm.off);
    }
  }
  return out;
}

/**
 * Extracts all Triggers, Lights/Bulbs, Props, Cameras, Mirrors, GlowMaps & Openables across JBeam parts.
 */
export function extractSystemsOverview(jbeamParts) {
  const empty = {
    triggers: [],
    lights: [],
    props: [],
    cameras: [],
    mirrors: [],
    glowMaps: [],
    openables: [],
    mergedNodesMap: {},
    partNames: [],
    partSummaries: []
  };
  if (!jbeamParts || typeof jbeamParts !== 'object') return empty;

  const mergedNodesMap = {};
  const partEntries = Object.entries(jbeamParts).filter(
    ([k, p]) => k !== '__meta' && k !== '__mergedDicts' && p && typeof p === 'object'
  );

  // Index slotType -> partKeys and seed child-slot inheritance from primary openable parts (doors, hood, trunk)
  const slotChildToOpenable = new Map();
  const slotTypeToParts = new Map();
  for (const [pKey, p] of partEntries) {
    const st = typeof p.slotType === 'string' ? p.slotType : pKey;
    if (!slotTypeToParts.has(st)) slotTypeToParts.set(st, []);
    slotTypeToParts.get(st).push(pKey);
  }
  const propagateSlots = (partObj, openId, depth = 0) => {
    if (!partObj || depth > 4) return;
    for (const secName of ['slots2', 'slots']) {
      for (const row of getRowsList(partObj[secName])) {
        const info = extractSlotRowInfo(row);
        if (!info) continue;
        const candidates = [info.slotName, ...info.allowTypes];
        if (info.defaultPart) candidates.push(info.defaultPart);
        for (const c of candidates) {
          if (!c || slotChildToOpenable.has(c)) continue;
          slotChildToOpenable.set(c, openId);
          for (const childKey of slotTypeToParts.get(c) || []) {
            if (!slotChildToOpenable.has(childKey)) {
              slotChildToOpenable.set(childKey, openId);
              propagateSlots(jbeamParts[childKey], openId, depth + 1);
            }
          }
        }
      }
    }
  };
  for (const [pKey, p] of partEntries) {
    if (isNonPanelCarrierPart(pKey)) continue;
    const directMeta = inferOpenableCategory(pKey, pKey);
    if (directMeta) {
      slotChildToOpenable.set(pKey, directMeta.id);
      propagateSlots(p, directMeta.id, 0);
    }
  }

  const normalizeNodeEntry = (nid, raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const arr = toRowArray(raw);
    if (arr) {
      if (
        typeof arr[0] === 'string' &&
        typeof arr[1] === 'number' &&
        typeof arr[2] === 'number' &&
        typeof arr[3] === 'number'
      ) {
        return { id: arr[0], posX: arr[1], posY: arr[2], posZ: arr[3] };
      }
      return null;
    }
    if (raw.posX !== undefined || raw.pos !== undefined || raw.rx !== undefined) {
      return { id: raw.id || nid, ...raw };
    }
    return null;
  };

  for (const [pKey, p] of partEntries) {
    if (!p.nodes || typeof p.nodes !== 'object') continue;
    for (const [nid, nObj] of Object.entries(p.nodes)) {
      if (nid === '__meta') continue;
      const norm = normalizeNodeEntry(nid, nObj);
      if (!norm) continue;
      const key = String(norm.id || nid);
      if (!mergedNodesMap[key]) mergedNodesMap[key] = { ...norm, __partName: pKey };
    }
  }

  const triggers = [];
  const lights = [];
  const props = [];
  const cameras = [];
  const mirrors = [];
  const glowMaps = [];
  const openablesMap = new Map();

  const registerOpenable = (
    partKey,
    hintId,
    nodeCoordsList,
    flexMeshes,
    triggerId = null,
    isPrimaryPanel = false
  ) => {
    const inheritedId = slotChildToOpenable.get(partKey) || null;
    const meta = inferOpenableCategory(partKey, inheritedId || hintId);
    if (!meta) return null;
    const carrierBlocked = isNonPanelCarrierPart(partKey);
    const safeNodeCoords = !carrierBlocked && isPrimaryPanel ? nodeCoordsList : [];
    const safeFlexMeshes = carrierBlocked ? [] : flexMeshes;
    let entry = openablesMap.get(meta.id);
    if (!entry) {
      const hinge = computeHingeForOpenable(meta, safeNodeCoords);
      entry = {
        id: meta.id,
        label: meta.label,
        partNames: new Set(),
        flexbodyMeshes: new Set(),
        triggerIds: new Set(),
        pivot: hinge.pivot,
        axis: hinge.axis,
        maxAngleDeg: meta.maxDeg,
        massKg: 0,
        _nodeCoords: [...safeNodeCoords],
        _hasPrimaryNodes: safeNodeCoords.length > 0
      };
      openablesMap.set(meta.id, entry);
    } else if (safeNodeCoords.length > 0 && !entry._hasPrimaryNodes) {
      entry._nodeCoords.push(...safeNodeCoords);
      const hinge = computeHingeForOpenable(meta, entry._nodeCoords);
      entry.pivot = hinge.pivot;
      entry.axis = hinge.axis;
      entry._hasPrimaryNodes = true;
    }
    if (partKey && !carrierBlocked) entry.partNames.add(partKey);
    for (const fm of safeFlexMeshes) entry.flexbodyMeshes.add(fm);
    if (triggerId) entry.triggerIds.add(triggerId);
    return meta.id;
  };

  const DEFAULT_OPENABLE_MASS = {
    hood: 20,
    trunk: 14,
    tailgate: 24,
    cab_tilt: 140,
    door_FL: 26,
    door_FR: 26,
    door_RL: 23,
    door_RR: 23,
    reardoor_L: 22,
    reardoor_R: 22
  };

  for (const [partKey, part] of partEntries) {
    const filePath = part.__filePath || null;
    const localNodesMap = {};
    const partNodeCoords = [];
    if (part.nodes && typeof part.nodes === 'object') {
      for (const [nid, nObj] of Object.entries(part.nodes)) {
        if (nid === '__meta') continue;
        const norm = normalizeNodeEntry(nid, nObj);
        if (!norm) continue;
        const key = String(norm.id || nid);
        localNodesMap[key] = norm;
        partNodeCoords.push(extractNodeCoords(norm));
      }
    }
    const partNodesDict =
      Object.keys(localNodesMap).length > 0
        ? { ...mergedNodesMap, ...localNodesMap }
        : mergedNodesMap;
    const partFlexMeshes = collectFlexbodyNamesFromPart(part);

    // Detect openables (and inherited child panel slots like mirrors/doorglass/doorpanel/spoiler) directly
    const isDirectPrimary =
      Boolean(inferOpenableCategory(partKey, partKey)) &&
      !/doorglass|doorpanel|mirror|spoiler|lettering|strut|latch/i.test(partKey);
    const inheritedOpenId = slotChildToOpenable.get(partKey) || null;
    if ((partFlexMeshes.length > 0 || inheritedOpenId) && !isNonPanelCarrierPart(partKey)) {
      const opId = registerOpenable(
        partKey,
        inheritedOpenId || partKey,
        partNodeCoords,
        partFlexMeshes,
        null,
        isDirectPrimary
      );
      if (opId && openablesMap.has(opId) && part.nodes && typeof part.nodes === 'object') {
        let partMass = 0;
        for (const [nid, nObj] of Object.entries(part.nodes)) {
          if (nid === '__meta' || !nObj || typeof nObj !== 'object') continue;
          const nw = Number(nObj.nodeWeight);
          if (Number.isFinite(nw) && nw > 0) partMass += nw;
        }
        if (partMass > 0) openablesMap.get(opId).massKg += partMass;
      }
    }

    // 1. Trigger Event Links lookup (triggers2 / triggers)
    const linksByTrigger = new Map();
    for (const linkSecName of ['triggerEventLinks2', 'triggerEventLinks']) {
      const rows = getRowsList(part[linkSecName]);
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const arr = toRowArray(row);
        const tid = arr
          ? arr[0]
          : (row['triggerId:triggers2'] ?? row['triggerId:triggers'] ?? row.triggerId);
        const input = arr ? arr[1] : row.triggerInput;
        const action = arr ? arr[2] : (row.inputAction ?? row.targetEventId);
        if (!tid || String(tid).startsWith('triggerId')) continue;
        const key = String(tid);
        if (!linksByTrigger.has(key)) linksByTrigger.set(key, []);
        linksByTrigger
          .get(key)
          .push({ input: String(input || 'action0'), action: String(action || '') });
      }
    }

    // 2. Triggers & triggers2
    for (const trigSecName of ['triggers2', 'triggers']) {
      const rawSection = part[trigSecName];
      if (!rawSection || typeof rawSection !== 'object') continue;
      const rows = getRowsList(rawSection);
      const headerArr = toRowArray(rows[0]);
      const header =
        headerArr ||
        (trigSecName === 'triggers2'
          ? [
              'id',
              'idRef:',
              'idX:',
              'idY:',
              'type',
              'size',
              'baseRotation',
              'rotation',
              'translation',
              'baseTranslation'
            ]
          : [
              'id',
              'label',
              'idRef:',
              'idX:',
              'idY:',
              'type',
              'size',
              'baseRotation',
              'rotation',
              'translation',
              'baseTranslation'
            ]);

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== 'object') continue;
        const arr = toRowArray(row);
        if (arr && (arr[0] === 'id' || arr[0] === 'name')) continue;
        const obj = normalizeRowWithHeader(row, header);
        if (!obj || !obj.id) continue;

        const placed = computeTriggerPlacement(
          obj,
          partNodesDict,
          part.__slotOptions || part.options || null
        );
        const linkedActions = linksByTrigger.get(String(obj.id)) || [];
        const primaryAction = linkedActions[0]?.action || '';
        const openableId = registerOpenable(
          partKey,
          `${obj.id} ${primaryAction}`,
          partNodeCoords,
          partFlexMeshes,
          String(obj.id),
          isDirectPrimary
        );

        triggers.push({
          uid: `trig:${partKey}:${trigSecName}:${obj.id}:${triggers.length}`,
          kind: 'trigger',
          id: String(obj.id),
          label: String(obj.label || obj.id),
          sectionName: trigSecName,
          type: placed?.type || (obj.type === 'sphere' ? 'sphere' : 'box'),
          size:
            placed?.size ||
            (typeof obj.size === 'number'
              ? [obj.size, obj.size, obj.size]
              : readXYZ(obj.size, 0.12)),
          radius: placed?.radius || 0.06,
          origin: placed?.origin || [0, 0, 0.8],
          center: placed?.center || placed?.origin || [0, 0, 0.8],
          frame: placed?.frame || null,
          usesGlobal: placed?.usesGlobal ?? Boolean(obj.baseTranslationGlobal),
          baseTranslation: readXYZ(obj.baseTranslation, 0),
          baseTranslationGlobal: obj.baseTranslationGlobal
            ? readXYZ(obj.baseTranslationGlobal, 0)
            : null,
          baseRotation: readXYZ(obj.baseRotation, 0),
          idRef: String(obj['idRef:'] ?? obj.idRef ?? ''),
          idX: String(obj['idX:'] ?? obj.idX ?? ''),
          idY: String(obj['idY:'] ?? obj.idY ?? ''),
          color: placed?.color || [1, 0.5, 0, 1],
          actions: linkedActions,
          openableId: openableId || slotChildToOpenable.get(partKey) || null,
          partName: partKey,
          filePath,
          __meta: row.__meta || obj.__meta || null
        });
      }
    }

    // 3. Props (Lights + Gauges/Wheels/Pedals/Mirrors)
    if (part.props && typeof part.props === 'object') {
      const rows = getRowsList(part.props);
      const headerArr = toRowArray(rows[0]);
      const header =
        headerArr && headerArr.includes('mesh')
          ? headerArr
          : [
              'func',
              'mesh',
              'idRef:',
              'idX:',
              'idY:',
              'baseRotation',
              'rotation',
              'translation',
              'min',
              'max',
              'offset',
              'multiplier'
            ];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== 'object') continue;
        const arr = toRowArray(row);
        if (arr && (arr[0] === 'func' || arr[1] === 'mesh')) continue;
        const obj = normalizeRowWithHeader(row, header);
        if (!obj || !obj.mesh) continue;
        const meshStr = String(obj.mesh);
        const isSpot = meshStr === 'SPOTLIGHT';
        const isPoint = meshStr === 'POINTLIGHT';
        const placed = resolvePropPlacement(obj, partNodesDict);

        if (isSpot || isPoint) {
          const rgb = parseColorRgb(obj.lightColor, [255, 240, 180]);
          const electric = inferElectricChannel(obj.func, partKey);
          lights.push({
            uid: `light:${partKey}:props:${lights.length}`,
            kind: 'light',
            lightKind: isSpot ? 'spotlight' : 'pointlight',
            name: `${isSpot ? 'Spot' : 'Point'} · ${obj.func || partKey}`,
            mesh: meshStr,
            sectionName: 'props',
            origin: placed.origin,
            dir: placed.dir,
            axes: placed.axes,
            usesGlobal: placed.usesGlobal,
            baseTranslation: readXYZ(obj.baseTranslation, 0),
            baseTranslationGlobal: obj.baseTranslationGlobal
              ? readXYZ(obj.baseTranslationGlobal, 0)
              : null,
            baseRotation: readXYZ(obj.baseRotation, 0),
            baseRotationGlobal: obj.baseRotationGlobal ? readXYZ(obj.baseRotationGlobal, 0) : null,
            idRef: placed.idRef || '',
            idX: placed.idX || '',
            idY: placed.idY || '',
            rgb,
            range: Number(obj.lightRange) || 60,
            outerAngle: Number(obj.lightOuterAngle) || (isSpot ? 55 : 180),
            innerAngle: Number(obj.lightInnerAngle) || 25,
            brightness: Number(obj.lightBrightness) || 0.75,
            flareName: obj.flareName || '',
            flareScale: Number(obj.flareScale) || 0.08,
            func: String(obj.func || ''),
            electric,
            openableId: slotChildToOpenable.get(partKey) || null,
            partName: partKey,
            filePath,
            __meta: row.__meta || obj.__meta || null
          });
        } else {
          const isOccupant = /occupant|driver|seat/i.test(partKey);
          props.push({
            uid: `prop:${partKey}:${meshStr}:${props.length}`,
            kind: 'prop',
            name: meshStr,
            mesh: meshStr,
            sectionName: 'props',
            func: String(obj.func || ''),
            origin: placed.origin,
            axes: placed.axes,
            usesGlobal: placed.usesGlobal,
            baseTranslation: readXYZ(obj.baseTranslation, 0),
            baseTranslationGlobal: obj.baseTranslationGlobal
              ? readXYZ(obj.baseTranslationGlobal, 0)
              : null,
            baseRotation: readXYZ(obj.baseRotation, 0),
            baseRotationGlobal: obj.baseRotationGlobal ? readXYZ(obj.baseRotationGlobal, 0) : null,
            rotation: readXYZ(obj.rotation, 0),
            translation: readXYZ(obj.translation, 0),
            min: Number.isFinite(Number(obj.min)) ? Number(obj.min) : 0,
            max: Number.isFinite(Number(obj.max)) ? Number(obj.max) : 1,
            offset: Number.isFinite(Number(obj.offset)) ? Number(obj.offset) : 0,
            multiplier: Number.isFinite(Number(obj.multiplier)) ? Number(obj.multiplier) : 1,
            idRef: placed.idRef || '',
            idX: placed.idX || '',
            idY: placed.idY || '',
            isOccupant,
            boundMeshes: [meshStr],
            openableId: slotChildToOpenable.get(partKey) || null,
            partName: partKey,
            filePath,
            __meta: row.__meta || obj.__meta || null
          });
        }
      }
    }

    // 4. 0.40 Modular slots2 light bulbs ($posX/$posY/$posZ/$rotX/$rotZ) — handles both raw arrays and tableSchema keyed objects
    for (const slotSecName of ['slots2', 'slots']) {
      const rawSlots = part[slotSecName];
      if (!rawSlots || typeof rawSlots !== 'object') continue;
      for (const row of getRowsList(rawSlots)) {
        const info = extractSlotRowInfo(row);
        if (!info || !info.variables) continue;
        const vars = info.variables;
        const px = Number(vars.$posX);
        const py = Number(vars.$posY);
        const pz = Number(vars.$posZ);
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;
        const hintStr = `${info.slotName} ${info.defaultPart} ${info.description} ${info.allowTypes.join(' ')}`;
        if (!/bulb|light|lamp|signal|marker|drl|fog|beacon|strobe/i.test(hintStr)) continue;

        const rx = Number(vars.$rotX) || 0;
        const ry = Number(vars.$rotY) || 0;
        const rz = Number(vars.$rotZ) || 0;
        const d = bulbDirection(rx, rz);
        const bulbName = info.defaultPart || info.allowTypes[0] || info.slotName;
        const electric = inferElectricChannel(vars.$electric, `${info.slotName} ${bulbName}`);
        const rgb =
          /red/i.test(bulbName) || electric === 'brakelights'
            ? [255, 55, 45]
            : /amber/i.test(bulbName) || electric.startsWith('signal') || electric === 'hazard'
              ? [255, 165, 30]
              : /blue/i.test(bulbName)
                ? [60, 145, 255]
                : [255, 244, 195];

        lights.push({
          uid: `bulb:${partKey}:${info.slotName}:${lights.length}`,
          kind: 'bulb',
          lightKind: 'bulb',
          name: String(info.description || info.slotName),
          slotName: info.slotName,
          bulbPart: bulbName,
          sectionName: slotSecName,
          origin: [px, py, pz],
          dir: [d.x, d.y, d.z],
          rot: [rx, ry, rz],
          rgb,
          range: Number(vars.$lightRange) || 45,
          outerAngle: Number(vars.$lightOuterAngle) || 50,
          innerAngle: 20,
          brightness: 0.85,
          electric,
          func: String(vars.$electric || electric),
          idRef: String(vars.$nodeRef || ''),
          idX: String(vars.$nodeX || ''),
          idY: String(vars.$nodeY || ''),
          openableId: slotChildToOpenable.get(partKey) || null,
          partName: partKey,
          filePath,
          __meta: row.__meta || null
        });
      }
    }

    // 5. Internal Cameras (camerasInternal)
    if (part.camerasInternal && typeof part.camerasInternal === 'object') {
      const rows = getRowsList(part.camerasInternal);
      const headerArr = toRowArray(rows[0]);
      const header =
        headerArr && headerArr.includes('type')
          ? headerArr
          : ['type', 'x', 'y', 'z', 'fov', 'id1:', 'id2:', 'id3:', 'id4:', 'id5:', 'id6:'];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== 'object') continue;
        const arr = toRowArray(row);
        if (arr && (arr[0] === 'type' || arr[1] === 'x')) continue;
        const obj = normalizeRowWithHeader(row, header);
        if (!obj || obj.type === undefined) continue;
        const x = Number(obj.x);
        const y = Number(obj.y);
        const z = Number(obj.z);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        cameras.push({
          uid: `cam:${partKey}:${obj.type}:${cameras.length}`,
          kind: 'camera',
          name: `${obj.type} Camera`,
          camType: String(obj.type),
          sectionName: 'camerasInternal',
          pos: [x, y, z],
          fov: Number(obj.fov) || 65,
          dir: [0, -1, 0],
          refNodes: ['id1:', 'id2:', 'id3:', 'id4:', 'id5:', 'id6:']
            .map((k) => obj[k] || obj[k.slice(0, -1)])
            .filter(Boolean)
            .map(String),
          partName: partKey,
          filePath,
          __meta: row.__meta || null
        });
      }
    }

    // 6. Mirrors
    if (part.mirrors && typeof part.mirrors === 'object') {
      const rows = getRowsList(part.mirrors);
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const arr = toRowArray(row);
        if (arr && arr[0] === 'mesh') continue;
        const mesh = arr ? arr[0] : row.mesh;
        if (!mesh || mesh === 'mesh') continue;
        const idRef = arr ? arr[1] : (row['idRef:'] ?? row.idRef);
        const nRef = idRef ? partNodesDict[String(idRef)] : null;
        const opts = arr ? arr.find((c) => c && typeof c === 'object' && !toRowArray(c)) : row;
        const baseRef = nRef ? extractNodeCoords(nRef) : [0, 0, 1.1];
        const t = opts?.refBaseTranslation ? readXYZ(opts.refBaseTranslation, 0) : [0, 0, 0];
        const pos = [baseRef[0] + t[0], baseRef[1] + t[1], baseRef[2] + t[2]];
        mirrors.push({
          uid: `mirror:${partKey}:${mesh}:${mirrors.length}`,
          kind: 'mirror',
          name: String(mesh),
          mesh: String(mesh),
          sectionName: 'mirrors',
          pos,
          rotGlobal: opts?.baseRotationGlobal ? readXYZ(opts.baseRotationGlobal, 0) : [0, 0, 0],
          boundMeshes: [String(mesh)],
          openableId: slotChildToOpenable.get(partKey) || null,
          partName: partKey,
          filePath,
          __meta: row.__meta || null
        });
      }
    }

    // 7. GlowMaps (handles simpleFunction string/map as well as advancedFunction keys)
    if (part.glowMap && typeof part.glowMap === 'object') {
      for (const [matName, gm] of Object.entries(part.glowMap)) {
        if (matName === '__meta' || !gm || typeof gm !== 'object') continue;
        const fnMap = {};
        if (typeof gm.simpleFunction === 'string' && gm.simpleFunction.trim()) {
          fnMap[gm.simpleFunction.trim()] = 1;
        } else if (gm.simpleFunction && typeof gm.simpleFunction === 'object') {
          Object.assign(fnMap, gm.simpleFunction);
        }
        if (typeof gm.advancedFunction === 'string' && gm.advancedFunction.trim()) {
          fnMap[gm.advancedFunction.trim()] = 1;
        } else if (gm.advancedFunction && typeof gm.advancedFunction === 'object') {
          Object.assign(fnMap, gm.advancedFunction);
        }
        glowMaps.push({
          uid: `glow:${partKey}:${matName}`,
          kind: 'glowMap',
          materialKey: matName,
          off: gm.off || '',
          on: gm.on || '',
          on_intense: gm.on_intense || '',
          simpleFunction: fnMap,
          partName: partKey,
          filePath,
          __meta: gm.__meta || null
        });
      }
    }
  }

  const openables = Array.from(openablesMap.values()).map((o) => {
    const massKg =
      Math.round((o.massKg > 0 ? o.massKg : DEFAULT_OPENABLE_MASS[o.id] || 20) * 10) / 10;
    const animDurationMs = Math.round(Math.min(1350, Math.max(520, 480 + massKg * 14)));
    return {
      id: o.id,
      label: o.label,
      partNames: Array.from(o.partNames),
      flexbodyMeshes: Array.from(o.flexbodyMeshes),
      triggerIds: Array.from(o.triggerIds),
      pivot: o.pivot,
      axis: o.axis,
      maxAngleDeg: o.maxAngleDeg,
      massKg,
      animDurationMs
    };
  });

  const summaryMap = new Map();
  const ensureSummary = (pk) => {
    if (!summaryMap.has(pk)) {
      const infoName = jbeamParts[pk]?.information?.name;
      const label = typeof infoName === 'string' ? infoName : infoName?.txt || pk;
      summaryMap.set(pk, {
        partName: pk,
        label,
        flexCount: collectFlexbodyNamesFromPart(jbeamParts[pk]).length,
        triggers: 0,
        lights: 0,
        props: 0,
        cameras: 0
      });
    }
    return summaryMap.get(pk);
  };
  for (const [pk] of partEntries) ensureSummary(pk);
  for (const t of triggers) if (t.partName) ensureSummary(t.partName).triggers += 1;
  for (const l of lights) if (l.partName) ensureSummary(l.partName).lights += 1;
  for (const p of props) if (p.partName) ensureSummary(p.partName).props += 1;
  for (const c of cameras) if (c.partName) ensureSummary(c.partName).cameras += 1;

  const partSummaries = Array.from(summaryMap.values())
    .map((s) => ({
      ...s,
      systemCount: s.triggers + s.lights + s.props + s.cameras
    }))
    .filter((s) => s.systemCount > 0 || s.flexCount > 0)
    .sort(
      (a, b) =>
        b.systemCount - a.systemCount ||
        b.flexCount - a.flexCount ||
        a.partName.localeCompare(b.partName)
    );

  return {
    triggers,
    lights,
    props,
    cameras,
    mirrors,
    glowMaps,
    openables,
    mergedNodesMap,
    partNames: partEntries.map(([k]) => k),
    partSummaries
  };
}
