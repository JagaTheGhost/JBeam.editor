/**
 * Trigger Placement & Quaternion Basis Math
 * Computes local coordinate frames, box orientations, and label positions for triggers2.
 */
import { extractNodeCoords } from '../../domain/jbeam/elementUtils.js';
import { getNodeXform, applyNodeXform, quatFromEulerBng, quatMul } from './nodeTransform.js';

const DEG = Math.PI / 180;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function qmul(a, b) {
  return quatMul(a, b);
}

export function qrot(q, v) {
  const t = mul(cross([q.x, q.y, q.z], v), 2);
  const c = cross([q.x, q.y, q.z], t);
  return [v[0] - t[0] * q.w + c[0], v[1] - t[1] * q.w + c[1], v[2] - t[2] * q.w + c[2]];
}

export function quatFromEuler(x, y, z) {
  x *= 0.5;
  y *= 0.5;
  z *= 0.5;
  const sx = Math.sin(x),
    cx = Math.cos(x);
  const sy = Math.sin(y),
    cy = Math.cos(y);
  const sz = Math.sin(z),
    cz = Math.cos(z);
  const cycz = cy * cz,
    sysz = sy * sz,
    sycz = sy * cz,
    cysz = cy * sz;
  return {
    x: cycz * sx + sysz * cx,
    y: sycz * cx + cysz * sx,
    z: cysz * cx - sycz * sx,
    w: cycz * cx - sysz * sx
  };
}

function qnormalize(q) {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}

export function flexbodyQuatToThree(rotDeg = [0, 0, 0]) {
  const rx = (Number(rotDeg?.[0] ?? rotDeg?.x) || 0) * DEG;
  const ry = (Number(rotDeg?.[1] ?? rotDeg?.y) || 0) * DEG;
  const rz = (Number(rotDeg?.[2] ?? rotDeg?.z) || 0) * DEG;
  const q = quatFromEulerBng(-rx, -ry, -rz);
  // Conjugated BeamNG quaternion (-q.x, -q.y, -q.z, q.w) mapped into JBeam Studio's (-x, z, y) Three.js world
  return { x: q.x, y: -q.z, z: -q.y, w: q.w };
}

export function quatFromDir(dir, up = [0, 0, 1]) {
  let d = norm(dir);
  if (Math.abs(dot(d, up)) > 0.9999) {
    const k0 = Math.abs(d[0]) + 0.5;
    const k = k0 - Math.floor(k0);
    const p = norm([-d[1], d[0] - k * d[2], k * d[1]]);
    d = norm(add(d, mul(p, 1e-5)));
  }
  const m = [[], [], []];
  m[1] = [d[0], d[1], d[2]];
  let t = norm(cross(d, up));
  m[0] = [t[0], t[1], t[2]];
  t = norm(cross(t, d));
  m[2] = [t[0], t[1], t[2]];
  const trace = m[0][0] + m[1][1] + m[2][2];
  let q;
  if (trace > 0) {
    let s = Math.sqrt(trace + 1);
    const w = s * 0.5;
    s = 0.5 / s;
    q = { x: (m[2][1] - m[1][2]) * s, y: (m[0][2] - m[2][0]) * s, z: (m[1][0] - m[0][1]) * s, w };
  } else {
    let i = 0;
    if (m[1][1] > m[0][0]) i = 1;
    if (m[2][2] > m[i][i]) i = 2;
    const j = (i + 1) % 3,
      k = (j + 1) % 3;
    const qq = [0, 0, 0];
    let s = Math.sqrt(m[i][i] - m[j][j] - (m[k][k] - 1));
    qq[i] = s * 0.5;
    s = 0.5 / s;
    qq[j] = (m[j][i] + m[i][j]) * s;
    qq[k] = (m[k][i] + m[i][k]) * s;
    q = { x: qq[0], y: qq[1], z: qq[2], w: (m[k][j] - m[j][k]) * s };
  }
  return qnormalize(q);
}

function readXYZ(v, d = 0) {
  if (v && typeof v === 'object') {
    const n = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
    return Array.isArray(v) ? [n(v[0]), n(v[1]), n(v[2])] : [n(v.x), n(v.y), n(v.z)];
  }
  if (typeof v === 'number' && Number.isFinite(v)) return [v, v, v];
  return [d, d, d];
}

export function triggerFrame(ref, px, py, baseRotDeg = [0, 0, 0]) {
  const xa = sub(px, ref),
    ya = sub(py, ref);
  if (len(xa) < 1e-5 || len(ya) < 1e-5) return null;
  const nx = norm(xa);
  const zc = cross(ya, nx);
  if (len(zc) < 1e-5) return null;
  const nz = norm(zc);
  const camUp = norm(mul(cross(nz, nx), -1));
  const [bx, by, bz] = baseRotDeg.map((a) => a * DEG);
  let q = quatFromDir(nz);
  const rotatedUp = qrot(q, [0, 0, 1]);
  const autoYaw = Math.atan2(dot(rotatedUp, nx), dot(rotatedUp, camUp));
  q = qmul(quatFromEuler(0, autoYaw + by, 0), q);
  q = qmul(quatFromEuler(0, 0, -bz), q);
  q = qmul(quatFromEuler(-bx, 0, 0), q);
  return {
    nx,
    camUp,
    nz,
    X: qrot(q, [1, 0, 0]),
    Y: qrot(q, [0, 1, 0]),
    Z: qrot(q, [0, 0, 1])
  };
}

/**
 * Computes exact 3D placement (BeamNG space) for a trigger row against a nodes dictionary.
 * @param {object} triggerRow
 * @param {Record<string, object>} nodesDict
 */
export function computeTriggerPlacement(triggerRow, nodesDict, slotOptions = null) {
  if (!triggerRow || !nodesDict) return null;
  const idRef = triggerRow['idRef:'] ?? triggerRow.idRef;
  const idX = triggerRow['idX:'] ?? triggerRow.idX;
  const idY = triggerRow['idY:'] ?? triggerRow.idY;
  if (!idRef || !idX || !idY) return null;

  const nRef = nodesDict[String(idRef)];
  const nX = nodesDict[String(idX)];
  const nY = nodesDict[String(idY)];
  if (!nRef || !nX || !nY) return null;

  const ref = extractNodeCoords(nRef);
  const px = extractNodeCoords(nX);
  const py = extractNodeCoords(nY);
  const frame = triggerFrame(ref, px, py, readXYZ(triggerRow.baseRotation, 0));
  if (!frame) return null;

  // Apply optional static `rotation` offset (degrees) to local trigger axes
  const rotOff = readXYZ(triggerRow.rotation, 0);
  if (rotOff[0] !== 0 || rotOff[1] !== 0 || rotOff[2] !== 0) {
    const rq = quatFromEuler(-rotOff[0] * DEG, rotOff[1] * DEG, -rotOff[2] * DEG);
    frame.X = qrot(rq, frame.X);
    frame.Y = qrot(rq, frame.Y);
    frame.Z = qrot(rq, frame.Z);
  }

  const gKey = [
    'baseTranslationGlobal',
    'baseTranslationGlobalElastic',
    'baseTranslationGlobalRigid'
  ].find((k) => triggerRow[k] && typeof triggerRow[k] === 'object');
  let origin;
  if (gKey) {
    const g = readXYZ(triggerRow[gKey], 0);
    const xfSource = slotOptions ? { ...slotOptions, ...triggerRow } : triggerRow;
    const p = applyNodeXform(getNodeXform(xfSource), g[0], g[1], g[2]);
    origin = [p.x, p.y, p.z];
  } else {
    const bt = readXYZ(triggerRow.baseTranslation, 0);
    origin = add(
      add(add(ref, mul(frame.nx, bt[0])), mul(frame.camUp, bt[1])),
      mul(frame.nz, bt[2])
    );
  }

  const trOff = readXYZ(triggerRow.translation, 0);
  if (trOff[0] !== 0 || trOff[1] !== 0 || trOff[2] !== 0) {
    origin = add(
      add(add(origin, mul(frame.X, trOff[0])), mul(frame.Y, trOff[1])),
      mul(frame.Z, trOff[2])
    );
  }

  const type = triggerRow.type === 'sphere' ? 'sphere' : 'box';
  const size =
    typeof triggerRow.size === 'number'
      ? [triggerRow.size, triggerRow.size, triggerRow.size]
      : readXYZ(triggerRow.size, 0.2);
  const center =
    type === 'sphere'
      ? origin
      : add(
          add(add(origin, mul(frame.X, size[0] / 2)), mul(frame.Y, size[1] / 2)),
          mul(frame.Z, size[2] / 2)
        );

  return {
    id: String(triggerRow.id || triggerRow.name || 'trigger'),
    label: triggerRow.label || triggerRow.id || 'trigger',
    type,
    origin,
    center,
    frame,
    size,
    radius: typeof triggerRow.size === 'number' ? triggerRow.size : Math.max(0.03, size[0]),
    color: Array.isArray(triggerRow.color) ? triggerRow.color : null,
    usesGlobal: Boolean(gKey)
  };
}
