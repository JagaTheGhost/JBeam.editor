/**
 * JBeam Node Transform Engine
 * Applies hierarchical node transforms in editor order:
 * Supports nodeRotate / nodeOffset / nodeMove (including numbered suffixes like nodeRotate1, nodeOffset2, nodeMove10),
 * pivot points (px, py, pz), ignoreNodeOffset, exact ZXY Euler / conjugate quaternion math,
 * exact inverse coordinate recovery (for lossless AST editing), and flexbody/prop transforms.
 */

const RAD = Math.PI / 180;

/**
 * Radians, matching BeamNG MatrixF (ZXY intrinsic) Euler parametrization.
 */
export function quatFromEulerBng(x, y, z) {
  const hx = x * 0.5;
  const hy = y * 0.5;
  const hz = z * 0.5;
  const sx = Math.sin(hx),
    cx = Math.cos(hx);
  const sy = Math.sin(hy),
    cy = Math.cos(hy);
  const sz = Math.sin(hz),
    cz = Math.cos(hz);
  return {
    x: cz * sx * cy - sz * cx * sy,
    y: cz * cx * sy + sz * sx * cy,
    z: sz * cx * cy + cz * sx * sy,
    w: cz * cx * cy - sz * sx * sy
  };
}

export function quatMul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y + a.y * b.w + a.z * b.x - a.x * b.z,
    z: a.w * b.z + a.z * b.w + a.x * b.y - a.y * b.x,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
  };
}

export function quatInverse(q) {
  const n = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w || 1;
  return { x: -q.x / n, y: -q.y / n, z: -q.z / n, w: q.w / n };
}

/**
 * BeamNG vec3:setRotate(q) (conjugate quaternion rotation).
 */
export function rotateBng(q, x, y, z) {
  const tx = 2 * (q.y * z - q.z * y);
  const ty = 2 * (q.z * x - q.x * z);
  const tz = 2 * (q.x * y - q.y * x);
  return {
    x: x - tx * q.w + (q.y * tz - q.z * ty),
    y: y - ty * q.w + (q.z * tx - q.x * tz),
    z: z - tz * q.w + (q.x * ty - q.y * tx)
  };
}

export function quatToEulerBng(q) {
  const { x, y, z, w } = q;
  const xx = x * x,
    yy = y * y,
    zz = z * z,
    ww = w * w;
  const cxsy = 2 * (w * y - x * z);
  const cxcy = ww - xx - yy + zz;
  const cx = Math.sqrt(cxsy * cxsy + cxcy * cxcy);
  const ex = Math.atan2(2 * (y * z + w * x), cx);
  if (cx < 1e-7) {
    return { x: ex, y: 0, z: Math.atan2(2 * (x * y + w * z), ww + xx - yy - zz) };
  }
  return {
    x: ex,
    y: Math.atan2(cxsy, cxcy),
    z: Math.atan2(2 * (w * z - x * y), ww - xx + yy - zz)
  };
}

const IDENTITY_XFORM = Object.freeze({
  identity: true,
  hasRot: false,
  rot: { x: 0, y: 0, z: 0, w: 1 },
  tPos: { x: 0, y: 0, z: 0 },
  tZero: { x: 0, y: 0, z: 0 },
  tNeg: { x: 0, y: 0, z: 0 }
});

function toFiniteOp(d, evalFn) {
  if (!d || typeof d !== 'object') return null;
  const rx = evalFn ? evalFn(d.x) : Number(d.x);
  const ry = evalFn ? evalFn(d.y) : Number(d.y);
  const rz = evalFn ? evalFn(d.z) : Number(d.z);
  if (!Number.isFinite(rx) || !Number.isFinite(ry) || !Number.isFinite(rz)) return null;
  const op = { x: rx, y: ry, z: rz };
  if (d.px !== undefined) {
    const px = evalFn ? evalFn(d.px) : Number(d.px);
    if (Number.isFinite(px)) op.px = px;
  }
  if (d.py !== undefined) {
    const py = evalFn ? evalFn(d.py) : Number(d.py);
    if (Number.isFinite(py)) op.py = py;
  }
  if (d.pz !== undefined) {
    const pz = evalFn ? evalFn(d.pz) : Number(d.pz);
    if (Number.isFinite(pz)) op.pz = pz;
  }
  return op;
}

function opIndex(key, prefixLen) {
  const c1 = key.charCodeAt(prefixLen);
  const c2 = key.charCodeAt(prefixLen + 1);
  let idx = Number.isNaN(c1) ? 0 : c1 - 48;
  if (!Number.isNaN(c2)) idx = idx * 10 + c2 - 48;
  return idx;
}

function computeXform(rots, offs, moves, sign) {
  let rot = { x: 0, y: 0, z: 0, w: 1 };
  let px = 0,
    py = 0,
    pz = 0;
  const idxs = new Set([...rots.keys(), ...offs.keys(), ...moves.keys()]);
  const sorted = [...idxs].sort((a, b) => a - b);
  for (const i of sorted) {
    const r = rots.get(i);
    if (r) {
      const cx = typeof r.px === 'number' ? r.px : 0;
      const cy = typeof r.py === 'number' ? r.py : 0;
      const cz = typeof r.pz === 'number' ? r.pz : 0;
      const q = quatFromEulerBng(-r.x * RAD, -r.y * RAD, -r.z * RAD);
      const rv = rotateBng(q, cx, cy, cz);
      const d = rotateBng(rot, cx - rv.x, cy - rv.y, cz - rv.z);
      px += d.x;
      py += d.y;
      pz += d.z;
      rot = quatMul(q, rot);
    }
    const o = offs.get(i);
    if (o) {
      const d = rotateBng(rot, sign * o.x, o.y, o.z);
      px += d.x;
      py += d.y;
      pz += d.z;
    }
    const m = moves.get(i);
    if (m) {
      const d = rotateBng(rot, m.x, m.y, m.z);
      px += d.x;
      py += d.y;
      pz += d.z;
    }
  }
  return { rot, t: { x: px, y: py, z: pz } };
}

/**
 * Collects nodeRotate / nodeOffset / nodeMove operators from merged node/slot options.
 * Supports numbered suffixes (e.g., nodeOffset, nodeOffset1, nodeRotate2, nodeMove10)
 * and optional expression evaluator callback for dynamic "$..." fields.
 *
 * @param {Record<string, any>} data
 * @param {(v: any) => number} [evalNumFn]
 */
export function getNodeXform(data, evalNumFn = null) {
  if (!data || typeof data !== 'object') return IDENTITY_XFORM;
  let rots = null;
  let offs = null;
  let moves = null;
  const ignoreOffset = Boolean(data.ignoreNodeOffset);

  const evalNum =
    evalNumFn ||
    ((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : NaN;
    });

  for (const key of Object.keys(data)) {
    if (key.charCodeAt(0) !== 110 /* n */ || !key.startsWith('node')) continue;
    if (key.startsWith('Rotate', 4)) {
      const op = toFiniteOp(data[key], evalNum);
      if (op) (rots ??= new Map()).set(opIndex(key, 10), op);
    } else if (key.startsWith('Offset', 4)) {
      if (!ignoreOffset) {
        const op = toFiniteOp(data[key], evalNum);
        if (op) (offs ??= new Map()).set(opIndex(key, 10), op);
      }
    } else if (key.startsWith('Move', 4)) {
      const op = toFiniteOp(data[key], evalNum);
      if (op) (moves ??= new Map()).set(opIndex(key, 8), op);
    }
  }

  if (!rots && !offs && !moves) return IDENTITY_XFORM;
  const r = rots ?? new Map();
  const o = offs ?? new Map();
  const m = moves ?? new Map();
  const p = computeXform(r, o, m, 1);
  const hasOff = o.size > 0;
  return {
    identity: false,
    hasRot: r.size > 0,
    rot: p.rot,
    tPos: p.t,
    tZero: hasOff ? computeXform(r, o, m, 0).t : p.t,
    tNeg: hasOff ? computeXform(r, o, m, -1).t : p.t
  };
}

/**
 * Applies a compiled NodeXform to a raw [x, y, z] position.
 * Matches BeamNG's bilateral X-sign convention: x > 0 -> +offset.x, x < 0 -> -offset.x, x == 0 -> 0.
 */
export function applyNodeXform(xf, x, y, z) {
  if (!xf || xf.identity) return { x, y, z };
  const t = x > 0 ? xf.tPos : x < 0 ? xf.tNeg : xf.tZero;
  if (xf.hasRot) {
    const r = rotateBng(xf.rot, x, y, z);
    return { x: r.x + t.x, y: r.y + t.y, z: r.z + t.z };
  }
  return { x: x + t.x, y: y + t.y, z: z + t.z };
}

/**
 * Inverse transform: given a final (world) position, recovers the raw JBeam position.
 */
export function invertNodeXform(xf, x, y, z) {
  if (!xf || xf.identity) return { x, y, z };
  const inv = xf.hasRot ? quatInverse(xf.rot) : null;
  const solve = (t) => {
    const dx = x - t.x,
      dy = y - t.y,
      dz = z - t.z;
    return inv ? rotateBng(inv, dx, dy, dz) : { x: dx, y: dy, z: dz };
  };
  const EPS = 1e-9;
  let r = solve(xf.tPos);
  if (r.x > EPS) return r;
  r = solve(xf.tZero);
  if (Math.abs(r.x) <= EPS) return { x: 0, y: r.y, z: r.z };
  return solve(xf.tNeg);
}

/**
 * Applies a NodeXform to a flexbody or prop position & rotation (meshs.lua).
 * Returns null when identity (nothing applies).
 */
export function flexbodyXform(xf, x, y, z, rx = 0, ry = 0, rz = 0, refX = x) {
  if (!xf || xf.identity) return null;
  const sideX = x !== 0 ? x : refX;
  const t = sideX > 0 ? xf.tPos : sideX < 0 ? xf.tNeg : xf.tZero;
  if (xf.hasRot) {
    const p = rotateBng(xf.rot, x, y, z);
    const q = quatMul(xf.rot, quatFromEulerBng(-rx * RAD, -ry * RAD, -rz * RAD));
    const e = quatToEulerBng(q);
    return {
      pos: { x: p.x + t.x, y: p.y + t.y, z: p.z + t.z },
      rot: { x: -e.x / RAD, y: -e.y / RAD, z: -e.z / RAD }
    };
  }
  return {
    pos: { x: x + t.x, y: y + t.y, z: z + t.z },
    rot: null
  };
}
