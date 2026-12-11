/**
 * Generic Beam-Based Suspension Kinematics Solver for JBeam Studio
 * Generic 3D suspension kinematics solver (double-wishbone, steering sweep, and heave).
 *
 * Works for any suspension layout (double wishbone, MacPherson strut, multi-link,
 * solid axle, leaf, trailing arm) with zero hardcoded templates:
 *  - Moving parts = nodes belonging to suspension/axle/steering parts + wheel axle nodes.
 *  - Rigid beams (non-bounded/support/pressured/anisotropic and beamSpring >= rigidThreshold)
 *    become distance constraints solved via position-based Gauss-Seidel relaxation.
 *  - Steering hydros become length-driven constraints over input -1..+1.
 */

import { extractNodeCoords, normalizeBeamType } from '../../domain/jbeam/elementUtils.js';
import { extractPressureWheels } from '../jbeam/pressureWheelsParser.js';
import { calculateMassProperties } from '../viewport/cogCalculator.js';

const DEG = 180 / Math.PI;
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

function hydroRatio(r, L) {
  let inLimit = typeof r.inLimit === 'number' ? r.inLimit : 0;
  let outLimit = typeof r.outLimit === 'number' ? r.outLimit : 2;
  let inputFactor = typeof r.inputFactor === 'number' ? r.inputFactor : 1;
  if (typeof r.inExtent === 'number') inLimit = r.inExtent / (L + 1e-30);
  if (typeof r.outExtent === 'number') outLimit = r.outExtent / (L + 1e-30);
  let factor = typeof r.factor === 'number' ? r.factor : undefined;
  if (typeof r.extentFactor === 'number') factor = r.extentFactor / (L + 1e-30);
  if (factor !== undefined) {
    inLimit = 1 - Math.abs(factor);
    outLimit = 1 + Math.abs(factor);
    inputFactor = Math.sign(factor) || 1;
  }
  return (input) => {
    const v = Math.max(-1, Math.min(1, input * inputFactor));
    return v >= 0 ? 1 + v * (outLimit - 1) : 1 + v * (1 - inLimit);
  };
}

function solve3(A, b) {
  const det = (m) =>
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6]);
  const D = det(A);
  if (Math.abs(D) < 1e-14) return [0, 0, 0];
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const m = A.slice();
    m[k] = b[0];
    m[3 + k] = b[1];
    m[6 + k] = b[2];
    out[k] = det(m) / D;
  }
  return out;
}

function bodyMotion(p0, p1) {
  const n = p0.length;
  const c = [0, 0, 0];
  const v = [0, 0, 0];
  if (n === 0) return { c, v, w: [0, 0, 0] };
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      c[k] += p0[i][k] / n;
      v[k] += (p1[i][k] - p0[i][k]) / n;
    }
  }
  const A = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const bvec = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const r = sub(p0[i], c);
    const dv = sub(sub(p1[i], p0[i]), v);
    const rr = dot(r, r);
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) {
        A[a * 3 + b] += (a === b ? rr : 0) - r[a] * r[b];
      }
    }
    const cr = cross(r, dv);
    bvec[0] += cr[0];
    bvec[1] += cr[1];
    bvec[2] += cr[2];
  }
  const w = solve3(A, bvec);
  return { c, v, w };
}

function velAt(m, p) {
  return add(m.v, cross(m.w, sub(p, m.c)));
}

function ic2d(p1, v1, p2, v2) {
  const a11 = v1[0],
    a12 = v1[1],
    a21 = v2[0],
    a22 = v2[1];
  const b1 = p1[0] * v1[0] + p1[1] * v1[1];
  const b2 = p2[0] * v2[0] + p2[1] * v2[1];
  const D = a11 * a22 - a12 * a21;
  if (Math.abs(D) < 1e-12) return null;
  return [(b1 * a22 - a12 * b2) / D, (a11 * b2 - b1 * a21) / D];
}

function lineIntersect(p1, p2, p3, p4) {
  const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
  if (Math.abs(d) < 1e-12) return null;
  const t = ((p1[0] - p3[0]) * (p3[1] - p4[1]) - (p1[1] - p3[1]) * (p3[0] - p4[0])) / d;
  return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
}

/**
 * Builds a normalized vehicle structure (nodes, beams, wheels, parts) from jbeamParts.
 */
function normalizePartsForSolver(jbeamParts) {
  const nodes = [];
  const nodeIndex = new Map();
  const mergedNodesDict = {};
  const beams = [];
  const allPartsMeta = [];

  if (!jbeamParts || typeof jbeamParts !== 'object') {
    return { nodes, nodeIndex, beams, wheels: [], allPartsMeta, cogZ: 0.5 };
  }

  const partEntries = [];
  if (jbeamParts.nodes || jbeamParts.beams || jbeamParts.pressureWheels) {
    partEntries.push([jbeamParts.__partName || 'active_part', jbeamParts]);
  } else {
    for (const k of Object.keys(jbeamParts)) {
      if (k === '__meta') continue;
      if (jbeamParts[k] && typeof jbeamParts[k] === 'object') {
        partEntries.push([k, jbeamParts[k]]);
      }
    }
  }

  for (const [partName, part] of partEntries) {
    const rawSlotType = part.slotType ?? part.options?.slotType ?? '';
    const slotTypes = Array.isArray(rawSlotType)
      ? rawSlotType.map(String)
      : rawSlotType && typeof rawSlotType === 'object'
        ? Object.keys(rawSlotType)
            .filter((k) => k !== '__meta')
            .map((k) => String(rawSlotType[k]))
        : rawSlotType
          ? [String(rawSlotType)]
          : [];
    allPartsMeta.push({ name: partName, slotTypes });

    if (part.nodes && typeof part.nodes === 'object') {
      for (const nk of Object.keys(part.nodes)) {
        if (nk === '__meta') continue;
        const n = part.nodes[nk];
        if (!n || typeof n !== 'object') continue;
        const id = String(n.id || n.name || nk);
        const [x, y, z] = extractNodeCoords(n);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        mergedNodesDict[id] = n;
        const existing = nodeIndex.get(id);
        const entry = { name: id, x, y, z, partName, slotTypes };
        if (existing !== undefined) {
          nodes[existing] = entry;
        } else {
          nodeIndex.set(id, nodes.length);
          nodes.push(entry);
        }
      }
    }
  }

  const pushBeamSection = (section, isHydro) => {
    if (!section || typeof section !== 'object') return;
    for (const bk of Object.keys(section)) {
      if (bk === '__meta') continue;
      const b = section[bk];
      if (!b || typeof b !== 'object') continue;
      const id1 = b['id1:'] ?? b.id1 ?? (Array.isArray(b) ? b[0] : null);
      const id2 = b['id2:'] ?? b.id2 ?? (Array.isArray(b) ? b[1] : null);
      if (!id1 || !id2) continue;
      const ia = nodeIndex.get(String(id1));
      const ib = nodeIndex.get(String(id2));
      if (ia === undefined || ib === undefined || ia === ib) continue;
      let type = isHydro ? 'HYDRO' : normalizeBeamType(b.beamType).replace(/^\|/, '');
      if (!isHydro && b['id3:']) type = 'LBEAM';
      beams.push({ a: ia, b: ib, type, row: b });
    }
  };

  for (const [, part] of partEntries) {
    pushBeamSection(part.beams, false);
    pushBeamSection(part.hydros, true);
  }

  // Extract wheels via pressureWheelsParser
  const extractedWheels = extractPressureWheels(jbeamParts);
  const wheels = [];
  for (const w of extractedWheels) {
    if (!w?.node1 || !w?.node2) continue;
    const n1 = nodeIndex.get(String(w.node1));
    const n2 = nodeIndex.get(String(w.node2));
    if (n1 === undefined || n2 === undefined) continue;
    wheels.push({
      name: w.name || `wheel_${wheels.length}`,
      n1,
      n2,
      radius: Number(w.radius) || 0.34,
      wheelOffset: Number(w.wheelOffset) || 0,
      steerAxisUp: w.rawRow?.['steerAxisUp:'] ?? w['steerAxisUp:'],
      steerAxisDown: w.rawRow?.['steerAxisDown:'] ?? w['steerAxisDown:'],
      row: w.rawRow || w
    });
  }

  const mass = calculateMassProperties(mergedNodesDict);
  const cogZ = Number.isFinite(mass?.cogBeamng?.[2]) ? mass.cogBeamng[2] : 0.5;

  return { nodes, nodeIndex, beams, wheels, allPartsMeta, cogZ };
}

export class SuspModel {
  constructor(vehicle, opts) {
    this.v = vehicle;
    this.o = opts;
    const n = vehicle.nodes.length;
    this.pos = new Float64Array(n * 3);
    vehicle.nodes.forEach((nd, i) => this.pos.set([nd.x, nd.y, nd.z], i * 3));
    this.init = this.pos.slice();
    this.free = new Uint8Array(n);
    this.cons = [];
    this.compliant = [];
    this.corners = [];
    this.warnings = [];
    this.residual = 0;

    let re;
    try {
      re = new RegExp(opts.partPattern || DEFAULT_SUSP_OPTIONS.partPattern, 'i');
    } catch {
      re =
        /suspension|axle|strut|wishbone|subframe|hub|spindle|steering|knuckle|arm|spring|airsp|shock|swaybar|leaf|bogie|tandem|pusher|tag/i;
    }

    const freeParts = new Set();
    for (const p of vehicle.allPartsMeta) {
      const st = p.slotTypes.join(' ');
      if (opts.forceFixed?.includes(p.name)) continue;
      if (opts.forceFree?.includes(p.name) || re.test(p.name) || re.test(st)) {
        freeParts.add(p.name);
      }
    }
    this.freeParts = [...freeParts];

    vehicle.nodes.forEach((nd, i) => {
      if (freeParts.has(nd.partName)) this.free[i] = 1;
    });
    for (const w of vehicle.wheels) {
      this.free[w.n1] = 1;
      this.free[w.n2] = 1;
    }

    // Build distance & hydro constraints
    const rigidThreshold = Number(opts.rigidThreshold) || 100000;
    vehicle.beams.forEach((b, i) => {
      if (!this.free[b.a] && !this.free[b.b]) return;
      const r = b.row || {};
      const L = this.dist(b.a, b.b);
      if (L < 1e-6) return;
      if (b.type === 'HYDRO') {
        const src = r.inputSource ?? 'steering';
        if (src === 'steering') {
          this.cons.push({ a: b.a, b: b.b, rest: L, hydro: { ratio: hydroRatio(r, L) } });
        } else {
          this.cons.push({ a: b.a, b: b.b, rest: L });
        }
        return;
      }
      const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : NaN);
      const k = num(r.beamSpring);
      const precomp = num(r.beamPrecompression);
      const isCompliant =
        b.type === 'BOUNDED' ||
        b.type === 'SUPPORT' ||
        b.type === 'PRESSURED' ||
        b.type === 'ANISOTROPIC' ||
        (Number.isFinite(k) && k < rigidThreshold) ||
        (Number.isFinite(precomp) && Math.abs(precomp - 1) > 0.05);
      if (isCompliant) {
        this.compliant.push(i);
      } else {
        this.cons.push({
          a: b.a,
          b: b.b,
          rest: Number.isFinite(precomp) ? L * precomp : L
        });
      }
    });

    // Cluster wheels into distinct axles by Y coordinate (supports 1-axle trailers, 3-wheelers like pigeon, and 6x4/8x8 trucks like percheron)
    const indexedWheels = vehicle.wheels.map((w, i) => ({
      w,
      i,
      c: this.wheelCenter(w),
      yMid: (vehicle.nodes[w.n1].y + vehicle.nodes[w.n2].y) / 2
    }));
    const sortedByY = [...indexedWheels].sort((a, b) => a.yMid - b.yMid);
    const axleClusters = [];
    for (const item of sortedByY) {
      const last = axleClusters[axleClusters.length - 1];
      if (!last || Math.abs(item.yMid - last.meanY) > 0.38) {
        axleClusters.push({ items: [item], meanY: item.yMid });
      } else {
        last.items.push(item);
        last.meanY = last.items.reduce((s, x) => s + x.yMid, 0) / last.items.length;
      }
    }
    const clusterLabels = axleClusters.map((cl, idx) => {
      if (axleClusters.length === 1) return cl.meanY <= 0 ? 'front' : 'rear';
      if (axleClusters.length === 2) return idx === 0 ? 'front' : 'rear';
      if (idx === 0) return 'front';
      if (
        idx === axleClusters.length - 1 &&
        cl.meanY > 0 &&
        axleClusters.filter((c) => c.meanY > 0).length === 1
      )
        return 'rear';
      return cl.meanY <= 0
        ? `front_${idx + 1}`
        : `rear_${idx + 1 - axleClusters.filter((c) => c.meanY <= 0).length}`;
    });
    const labelByWheelIdx = new Map();
    axleClusters.forEach((cl, idx) => {
      for (const item of cl.items) labelByWheelIdx.set(item.i, clusterLabels[idx]);
    });
    this.axleOrder = clusterLabels;

    vehicle.wheels.forEach((w, i) => {
      const c = this.wheelCenter(w);
      // Treat single-wheel centered axles (|x| < 0.05m, e.g. Pigeon 3-wheeler front wheel) as side=0
      const side = Math.abs(c[0]) < 0.05 ? 0 : c[0] > 0 ? 1 : -1;
      this.corners.push({
        wheel: i,
        name: w.name || `wheel${i}`,
        side,
        axle: labelByWheelIdx.get(i) || (c[1] <= 0 ? 'front' : 'rear'),
        center: c,
        contact: [c[0], c[1], c[2] - w.radius],
        radius: w.radius
      });
    });

    if (!this.cons.length) {
      this.warnings.push(
        'No rigid suspension beams found — check moving part pattern or rigid spring threshold.'
      );
    }
  }

  dist(a, b) {
    const p = this.pos;
    return Math.hypot(
      p[a * 3] - p[b * 3],
      p[a * 3 + 1] - p[b * 3 + 1],
      p[a * 3 + 2] - p[b * 3 + 2]
    );
  }

  P(i) {
    return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]];
  }

  wheelCenter(w) {
    const a = this.P(w.n1),
      b = this.P(w.n2);
    const axis = norm(sub(b, a));
    return add(mul(add(a, b), 0.5), mul(axis, w.wheelOffset || 0));
  }

  wheelAxis(w) {
    const a = this.P(w.n1),
      b = this.P(w.n2);
    let ax = norm(sub(b, a));
    const c = mul(add(a, b), 0.5);
    const sideRef = Math.abs(c[0]) >= 0.05 ? c[0] : 1;
    if (ax[0] * sideRef < 0) ax = mul(ax, -1);
    return ax;
  }

  reset() {
    this.pos.set(this.init);
  }

  solve(targets, steer = 0, iters = 260) {
    const p = this.pos;
    const free = this.free;
    const wheels = this.v.wheels;
    let resid = 0;
    for (let it = 0; it < iters; it++) {
      resid = 0;
      for (const c of this.cons) {
        const rest = c.hydro ? c.rest * c.hydro.ratio(steer) : c.rest;
        const a = c.a * 3,
          b = c.b * 3;
        const dx = p[b] - p[a],
          dy = p[b + 1] - p[a + 1],
          dz = p[b + 2] - p[a + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-9;
        const err = d - rest;
        if (Math.abs(err) > resid) resid = Math.abs(err);
        const fa = free[c.a],
          fb = free[c.b];
        if (!fa && !fb) continue;
        const wa = fa ? (fb ? 0.5 : 1) : 0;
        const wb = fb ? (fa ? 0.5 : 1) : 0;
        const k = err / d;
        p[a] += dx * k * wa;
        p[a + 1] += dy * k * wa;
        p[a + 2] += dz * k * wa;
        p[b] -= dx * k * wb;
        p[b + 1] -= dy * k * wb;
        p[b + 2] -= dz * k * wb;
      }
      for (const [wi, z] of targets) {
        const w = wheels[wi];
        const cz = (p[w.n1 * 3 + 2] + p[w.n2 * 3 + 2]) / 2;
        const dz = z - cz;
        p[w.n1 * 3 + 2] += dz;
        p[w.n2 * 3 + 2] += dz;
      }
      if (resid < 1e-7 && it > 10) break;
    }
    this.residual = resid;
    return resid;
  }

  hubCluster(w) {
    const set = new Set([w.n1, w.n2]);
    const nb = new Map();
    for (const c of this.cons) {
      if (c.hydro) continue;
      if (!nb.has(c.a)) nb.set(c.a, new Set());
      if (!nb.has(c.b)) nb.set(c.b, new Set());
      nb.get(c.a).add(c.b);
      nb.get(c.b).add(c.a);
    }
    for (let pass = 0; pass < 6; pass++) {
      let grew = false;
      for (const [i, s] of nb) {
        if (set.has(i) || !this.free[i]) continue;
        let links = 0;
        for (const j of s) if (set.has(j)) links++;
        if (links >= Math.min(3, set.size)) {
          set.add(i);
          grew = true;
        }
      }
      if (!grew) break;
    }
    return [...set];
  }
}

export const DEFAULT_SUSP_OPTIONS = {
  rigidThreshold: 100000,
  partPattern:
    'suspension|axle|strut|wishbone|subframe|hub|spindle|steering|knuckle|arm|spring|airsp|shock|swaybar|leaf|bogie|tandem|pusher|tag',
  travel: 0.08,
  steps: 17,
  frontBrakeFraction: 0.65,
  forceFree: [],
  forceFixed: []
};

/**
 * Analyzes suspension kinematics from parsed JBeam parts.
 *
 * @param {object} jbeamParts - Active part or composite parts map
 * @param {object} [userOpts] - Solver options
 * @param {number|null} [cogZOverride] - Optional CoG Z height in BeamNG coords
 */
export function analyzeSuspensionKinematics(jbeamParts, userOpts = {}, cogZOverride = null) {
  const o = { ...DEFAULT_SUSP_OPTIONS, ...userOpts };
  const vehicle = normalizePartsForSolver(jbeamParts);
  const cogZ =
    typeof cogZOverride === 'number' && Number.isFinite(cogZOverride) ? cogZOverride : vehicle.cogZ;
  const m = new SuspModel(vehicle, o);

  const out = {
    freeNodes: 0,
    fixedNodes: 0,
    rigidBeams: m.cons.length,
    compliantBeams: m.compliant.length,
    freeParts: m.freeParts,
    allParts: vehicle.allPartsMeta.map((p) => p.name),
    axles: [],
    steering: null,
    wheelbase: 0,
    cogHeight: 0,
    antiDive: null,
    antiSquat: null,
    warnings: [...m.warnings],
    residual: 0
  };

  for (let i = 0; i < m.free.length; i++) {
    if (m.free[i]) out.freeNodes++;
    else out.fixedNodes++;
  }

  if (!vehicle.wheels.length) {
    out.warnings.push('No wheels found (pressureWheels / hubWheels).');
    return out;
  }

  m.solve(new Map(), 0, 120);
  m.init.set(m.pos);
  const groundZ = Math.min(...m.corners.map((c) => c.contact[2]));
  const axleOrder = m.axleOrder?.length ? m.axleOrder : ['front', 'rear'];
  const firstAxleCorners = m.corners.filter((c) => c.axle === axleOrder[0]);
  const lastAxleCorners =
    axleOrder.length >= 2
      ? m.corners.filter((c) => c.axle === axleOrder[axleOrder.length - 1])
      : [];
  const yF = firstAxleCorners.length
    ? firstAxleCorners.reduce((s, c) => s + c.center[1], 0) / firstAxleCorners.length
    : 0;
  const yR = lastAxleCorners.length
    ? lastAxleCorners.reduce((s, c) => s + c.center[1], 0) / lastAxleCorners.length
    : 0;
  out.wheelbase = axleOrder.length >= 2 ? Math.abs(yR - yF) : 0;
  out.cogHeight = cogZ - groundZ;

  const measure = (c) => {
    const w = vehicle.wheels[c.wheel];
    const ax = m.wheelAxis(w);
    const center = m.wheelCenter(w);
    const contact = [center[0], center[1], center[2] - c.radius];
    return {
      camber: -Math.asin(Math.max(-1, Math.min(1, ax[2]))) * DEG,
      toe: Math.atan2(-ax[1], Math.abs(ax[0])) * DEG,
      center,
      contact,
      yaw: Math.atan2(ax[1] * Math.sign(ax[0] || 1), Math.abs(ax[0])) * DEG
    };
  };

  const DT = 0.004;
  const icsFor = (c) => {
    const w = vehicle.wheels[c.wheel];
    const cl = m.hubCluster(w);
    const p0 = cl.map((i) => m.P(i));
    const base = measure(c);
    const save = m.pos.slice();
    m.solve(new Map([[c.wheel, base.center[2] + DT]]), 0, 200);
    const p1 = cl.map((i) => m.P(i));
    m.pos.set(save);
    const mo = bodyMotion(p0, p1);
    const vc = velAt(mo, base.contact);
    const vw = velAt(mo, base.center);
    return {
      fv: ic2d(
        [base.contact[0], base.contact[2]],
        [vc[0], vc[2]],
        [base.center[0], base.center[2]],
        [vw[0], vw[2]]
      ),
      sv: ic2d(
        [base.contact[1], base.contact[2]],
        [vc[1], vc[2]],
        [base.center[1], base.center[2]],
        [vw[1], vw[2]]
      )
    };
  };

  const steerHydros = m.cons.filter((x) => x.hydro).length;
  const steerAxisFor = (c) => {
    const w = vehicle.wheels[c.wheel];
    const iu = typeof w.steerAxisUp === 'string' ? vehicle.nodeIndex.get(w.steerAxisUp) : undefined;
    const id =
      typeof w.steerAxisDown === 'string' ? vehicle.nodeIndex.get(w.steerAxisDown) : undefined;
    if (iu !== undefined && id !== undefined) {
      const pUp = m.P(iu);
      const pDown = m.P(id);
      // Guard against buggy content files referencing opposite-side nodes (e.g. pigeon_suspension_F_4w FR using fh2l/fh1l)
      const sameSide =
        c.side === 0 || Math.abs(pUp[0]) < 0.08 || (pUp[0] * c.side > 0 && pDown[0] * c.side > 0);
      if (sameSide) return { up: pUp, down: pDown, src: 'jbeam' };
    }
    if (!steerHydros) return null;
    const cl = m.hubCluster(w);
    const p0 = cl.map((i) => m.P(i));
    const save = m.pos.slice();
    m.solve(new Map(), 0.02, 200);
    const p1 = cl.map((i) => m.P(i));
    m.pos.set(save);
    const mo = bodyMotion(p0, p1);
    const wl = len(mo.w);
    if (wl < 1e-7) return null;
    const dir = norm(mo.w[2] < 0 ? mul(mo.w, -1) : mo.w);
    const a = add(mo.c, mul(cross(mo.w, mo.v), 1 / (wl * wl)));
    return { up: add(a, mul(dir, 0.15)), down: sub(a, mul(dir, 0.15)), src: 'computed' };
  };

  for (const axleName of axleOrder) {
    const list = m.corners.filter((c) => c.axle === axleName);
    if (!list.length) continue;
    const axle = {
      axle: axleName,
      corners: [],
      rollCenter: null,
      track: 0,
      curves: {},
      rcCurve: { travel: [], height: [] }
    };
    for (const c of list) {
      m.reset();
      const s = measure(c);
      const ics = icsFor(c);
      const sa = steerAxisFor(c);
      let caster = null,
        kpi = null,
        scrub = null,
        trail = null;
      if (sa) {
        const d = sub(sa.up, sa.down);
        caster = Math.atan2(d[1], d[2]) * DEG;
        kpi = c.side !== 0 ? Math.atan2(-d[0] * c.side, d[2]) * DEG : Math.atan2(-d[0], d[2]) * DEG;
        const t = (s.contact[2] - sa.down[2]) / (d[2] || 1e-9);
        const g = add(sa.down, mul(d, t));
        scrub = c.side !== 0 ? (s.contact[0] - g[0]) * c.side : s.contact[0] - g[0];
        trail = s.contact[1] - g[1];
      }

      const springs = [];
      const base = m.pos.slice();
      const lens0 = m.compliant.map((bi) => m.dist(vehicle.beams[bi].a, vehicle.beams[bi].b));
      m.solve(new Map([[c.wheel, s.center[2] + 0.01]]), 0, 220);
      m.compliant.forEach((bi, k) => {
        const b = vehicle.beams[bi];
        const dl = m.dist(b.a, b.b) - lens0[k];
        const mr = Math.abs(dl) / 0.01;
        if (mr < 0.05) return;
        const r = b.row || {};
        const kk = typeof r.beamSpring === 'number' ? r.beamSpring : 0;
        const damp = typeof r.beamDamp === 'number' ? r.beamDamp : 0;
        const kind =
          b.type === 'BOUNDED'
            ? kk > 0 && kk < 1e5
              ? 'spring'
              : 'bound'
            : kk > 1000
              ? 'spring'
              : damp > 0
                ? 'damper'
                : 'other';
        springs.push({
          beam: bi,
          name: `${vehicle.nodes[b.a].name} — ${vehicle.nodes[b.b].name}`,
          kind,
          k: kk,
          damp,
          motionRatio: mr,
          wheelRate: kk * mr * mr
        });
      });
      m.pos.set(base);
      springs.sort((a, b) => b.wheelRate - a.wheelRate);

      axle.corners.push({
        corner: c,
        camber: s.camber,
        toe: s.toe,
        caster,
        kpi,
        scrub,
        trail,
        steerAxisSource: sa?.src ?? null,
        ic: ics.fv,
        svic: ics.sv,
        springs: springs.slice(0, 8),
        unsprungNodes: m.hubCluster(vehicle.wheels[c.wheel]).length
      });
    }

    const lefts = axle.corners.filter((x) => x.corner.side === 1);
    const rights = axle.corners.filter((x) => x.corner.side === -1);
    // For dually axles pick outermost L/R tire pair cleanly; undefined when single-wheel centerline axle
    const L = lefts.length
      ? lefts.reduce((a, b) => (b.corner.contact[0] > a.corner.contact[0] ? b : a))
      : undefined;
    const R = rights.length
      ? rights.reduce((a, b) => (b.corner.contact[0] < a.corner.contact[0] ? b : a))
      : undefined;
    const rcOf = (l, r, cl, cr) => {
      if (!l || !r) return null;
      const lc = cl ?? l.corner.contact;
      const rc = cr ?? r.corner.contact;
      const li = l.ic ?? [lc[0] - 100 * l.corner.side, lc[2]];
      const ri = r.ic ?? [rc[0] - 100 * r.corner.side, rc[2]];
      return lineIntersect([lc[0], lc[2]], li, [rc[0], rc[2]], ri);
    };

    const rc = rcOf(L, R);
    axle.rollCenter = rc ? [rc[0], rc[1] - groundZ] : null;
    if (L && R) axle.track = Math.abs(L.corner.contact[0] - R.corner.contact[0]);

    const steps = Math.max(3, o.steps | 0);
    const travel = [];
    for (let i = 0; i < steps; i++) travel.push(-o.travel + (2 * o.travel * i) / (steps - 1));
    const order = travel.map((t, i) => ({ t, i })).sort((a, b) => Math.abs(a.t) - Math.abs(b.t));

    for (const c of axle.corners) {
      axle.curves[c.corner.name] = {
        travel,
        camber: new Array(steps),
        toe: new Array(steps),
        trackChange: new Array(steps),
        wheelbaseChange: new Array(steps),
        rcHeight: new Array(steps)
      };
    }

    const rcH = new Array(steps);
    for (const dirSign of [1, -1]) {
      m.reset();
      for (const { t, i } of order) {
        if (t * dirSign < 0 || (t === 0 && dirSign < 0)) continue;
        const targets = new Map();
        for (const c of axle.corners) targets.set(c.corner.wheel, c.corner.center[2] + t);
        m.solve(targets, 0, 300);
        for (const c of axle.corners) {
          const s = measure(c.corner);
          const cv = axle.curves[c.corner.name];
          cv.camber[i] = s.camber;
          cv.toe[i] = s.toe;
          cv.trackChange[i] = (s.contact[0] - c.corner.contact[0]) * c.corner.side * 1000;
          cv.wheelbaseChange[i] = (s.contact[1] - c.corner.contact[1]) * 1000;
        }
        if (L && R) {
          const save = m.pos.slice();
          const icForCorner = (cornerObj) => {
            const wObj = vehicle.wheels[cornerObj.corner.wheel];
            const cl = m.hubCluster(wObj);
            const p0 = cl.map((k) => m.P(k));
            const sC = measure(cornerObj.corner);
            m.solve(new Map([...targets, [cornerObj.corner.wheel, sC.center[2] + DT]]), 0, 150);
            const mo = bodyMotion(
              p0,
              cl.map((k) => m.P(k))
            );
            m.pos.set(save);
            const vc = velAt(mo, sC.contact);
            const vw = velAt(mo, sC.center);
            return {
              ic: ic2d(
                [sC.contact[0], sC.contact[2]],
                [vc[0], vc[2]],
                [sC.center[0], sC.center[2]],
                [vw[0], vw[2]]
              ),
              contact: sC.contact
            };
          };
          const icL = icForCorner(L);
          const icR = icForCorner(R);
          const r2 = rcOf({ ...L, ic: icL.ic }, { ...R, ic: icR.ic }, icL.contact, icR.contact);
          const h = r2 ? r2[1] - (groundZ + t) : NaN;
          rcH[i] = Math.abs(h) < 2 ? h : NaN;
        }
      }
    }

    for (const c of axle.corners) axle.curves[c.corner.name].rcHeight = rcH;
    axle.rcCurve = { travel, height: rcH };
    out.axles.push(axle);
  }

  // Steering & Ackermann sweep (supports 2-wheel front axle AND single-wheel centerline vehicles like Pigeon 3W)
  const fronts = firstAxleCorners;
  if (steerHydros && fronts.length) {
    m.reset();
    const input = [];
    for (let i = 0; i <= 40; i++) input.push(-1 + i / 20);
    const left = [],
      right = [],
      ideal = [];
    const L = fronts.find((c) => c.side === 1);
    const R = fronts.find((c) => c.side === -1);
    const C = !L && !R ? fronts[0] : null;
    const yaw0L = L || C ? measure(L || C).yaw : 0;
    const yaw0R = R || C ? measure(R || C).yaw : 0;
    const track = L && R ? Math.abs(L.contact[0] - R.contact[0]) : 1.5;
    const order = input.map((t, i) => ({ t, i })).sort((a, b) => Math.abs(a.t) - Math.abs(b.t));
    const resL = new Array(input.length),
      resR = new Array(input.length);
    for (const dirSign of [1, -1]) {
      m.reset();
      for (const { t, i } of order) {
        if (t * dirSign < 0 || (t === 0 && dirSign < 0)) continue;
        m.solve(new Map(), t, 300);
        resL[i] = L || C ? measure(L || C).yaw - yaw0L : 0;
        resR[i] = R || C ? measure(R || C).yaw - yaw0R : 0;
      }
    }
    for (let i = 0; i < input.length; i++) {
      left.push(resL[i]);
      right.push(resR[i]);
      const turningLeft = resL[i] + resR[i] > 0;
      const outer = turningLeft ? resR[i] : resL[i];
      const o2 = Math.abs(outer) / DEG;
      const wb = out.wheelbase || 2.5;
      const idealInner = o2 > 1e-4 ? Math.atan(1 / (1 / Math.tan(o2) - track / wb)) * DEG : 0;
      ideal.push(Math.sign(outer || 1) * idealInner);
    }
    const end = input.length - 1;
    const turningLeft = left[end] + right[end] > 0;
    const inner = Math.abs(turningLeft ? left[end] : right[end]);
    const outer = Math.abs(turningLeft ? right[end] : left[end]);
    const idealInner = Math.abs(ideal[end]);
    out.steering = {
      input,
      left,
      right,
      ideal,
      ackermannPct:
        idealInner - outer > 0.05 ? ((inner - outer) / (idealInner - outer)) * 100 : null,
      maxLeft: Math.max(...left.map(Math.abs)),
      maxRight: Math.max(...right.map(Math.abs)),
      hydros: steerHydros
    };
  }

  // Anti-dive & Anti-squat (uses first & last axle cleanly)
  const fa = out.axles[0];
  const ra = out.axles.length >= 2 ? out.axles[out.axles.length - 1] : null;
  const svAngle = (cs, forward) => {
    if (!cs?.svic) return null;
    const dy = (cs.svic[0] - cs.corner.contact[1]) * forward;
    const dz = cs.svic[1] - cs.corner.contact[2];
    return Math.atan2(dz, Math.abs(dy) < 1e-9 ? 1e-9 : dy);
  };
  if (out.wheelbase > 0 && out.cogHeight > 0) {
    const ff = o.frontBrakeFraction ?? 0.65;
    const af = svAngle(fa?.corners[0], 1);
    if (af !== null) out.antiDive = Math.tan(af) * ff * (out.wheelbase / out.cogHeight) * 100;
    const ar = svAngle(ra?.corners[0], -1);
    if (ar !== null) out.antiSquat = Math.tan(ar) * (out.wheelbase / out.cogHeight) * 100;
  }

  out.residual = m.residual;
  if (m.residual > 0.002) {
    out.warnings.push(
      `Solver residual ${(m.residual * 1000).toFixed(1)} mm — rigid beam set may over-constrain the mechanism.`
    );
  }
  return out;
}
