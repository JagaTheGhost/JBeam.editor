/**
 * Game-Accurate Powertrain Torque & Power Curve Engine
 * Powertrain Curve & Forced Induction Solver (Catmull-Rom torque spline, turbo/supercharger boost curves).
 * combustionEngine.lua, turbocharger.lua, supercharger.lua, nitrousOxideInjection.lua).
 */

import { toJsArray, getRowsList } from '../../domain/jbeam/elementUtils.js';

const RPM_TO_AV = Math.PI / 30;
const AV_TO_RPM = 30 / Math.PI;
const PSI_TO_PA = 6894.757;

export const kW = (torque, rpm) => (torque * rpm) / 9549;
export const PS = (kw) => kw * 1.35962;
export const HP = (kw) => kw * 1.34102;

export function roadSpeed(rpm, gear, finalDrive, radius) {
  if (!gear || !finalDrive) return 0;
  return ((rpm / (Math.abs(gear) * finalDrive)) * 2 * Math.PI * radius * 60) / 1000;
}

/**
 * BeamNG ve_utils.lua createCurve: Catmull-Rom spline per whole RPM.
 * @param {Array<[number, number]>} points
 * @returns {Float64Array|null}
 */
export function createCurve(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const last = sorted[sorted.length - 1][0];
  const res = new Float64Array(Math.max(0, Math.floor(last) + 1)).fill(NaN);
  const put = (x, y) => {
    if (x >= 0 && x < res.length) res[x] = y;
  };
  if (sorted.length === 2) {
    const [p1, p2] = sorted;
    const span = p2[0] - p1[0] || 1;
    const step = 1 / span;
    let t = 0;
    for (let x = Math.floor(p1[0]); x <= Math.floor(p2[0]); x++) {
      put(x, p1[1] + t * (p2[1] - p1[1]));
      t += step;
    }
    return res;
  }
  const n = sorted.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = sorted[Math.max(i - 1, 0)];
    const p1 = sorted[i];
    const p2 = sorted[i + 1];
    const p3 = sorted[Math.min(i + 2, n - 1)];
    const span = p2[0] - p1[0] || 1;
    const step = 1 / span;
    let t = 0;
    const y0 = p0[1],
      y1 = p1[1],
      y2 = p2[1],
      y3 = p3[1];
    const c1 = 3 * (y1 - y2) + y3 - y0;
    const c2 = 2 * y0 - 5 * y1 + 4 * y2 - y3;
    const c3 = y2 - y0;
    for (let x = Math.floor(p1[0]); x <= Math.floor(p2[0]); x++) {
      put(x, y1 + 0.5 * t * (c3 + (c1 * t + c2) * t));
      t += step;
    }
  }
  return res;
}

export function extractLutPoints(t, xKey = 'rpm', yKey = 'torque') {
  if (!t || typeof t !== 'object') return [];
  const rows = getRowsList(t);
  if (!rows.length) return [];
  const first = toJsArray(rows[0]);
  const head = first && first.every((x) => typeof x === 'string') ? first : null;
  const xi = head ? Math.max(0, head.indexOf(xKey)) : 0;
  const yi = head ? (head.indexOf(yKey) >= 0 ? head.indexOf(yKey) : 1) : 1;
  const out = [];
  for (const raw of head ? rows.slice(1) : rows) {
    const r = toJsArray(raw);
    if (!r) continue;
    const x = Number(r[xi]);
    const y = Number(r[yi]);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
  }
  return out;
}

const at = (c, i) => (c && i >= 0 && i < c.length && !Number.isNaN(c[i]) ? c[i] : undefined);

/**
 * Computes BeamNG torque & power curves across RPM for an electricMotor (electricMotor.lua getTorqueData).
 */
export function computeElectricMotorCurves(motor) {
  if (!motor || typeof motor !== 'object') return null;
  const basePts = extractLutPoints(motor.torque);
  if (basePts.length < 2) return null;

  let maxRPM = 0;
  for (const p of basePts) maxRPM = Math.max(maxRPM, p[0]);
  if (Number(motor.maxRPM) > 0) maxRPM = Math.min(Number(motor.maxRPM), maxRPM);
  const rawBase = createCurve(basePts);
  if (!rawBase) return null;

  const n = Math.max(0, Math.ceil(maxRPM) + 1);
  const friction = Number(motor.friction) || 0;
  const dynFriction = Number(motor.dynamicFriction) || 0;
  const table = new Float64Array(n).fill(NaN);
  const combined = new Float64Array(n).fill(NaN);
  const na = new Float64Array(n).fill(NaN);
  const final = new Float64Array(n).fill(NaN);

  for (let k = 0; k < n; k++) {
    const v = at(rawBase, k);
    if (v === undefined) continue;
    table[k] = v;
    combined[k] = v;
    const net = v - friction - dynFriction * k * RPM_TO_AV;
    na[k] = net;
    final[k] = net;
  }

  return {
    maxRPM,
    basePts,
    table,
    combined,
    na,
    final,
    boostCoef: null,
    boostPSI: null,
    nitrous: null,
    hasTurbo: false,
    hasSupercharger: false,
    hasNitrous: false,
    isElectric: true
  };
}

/**
 * Computes full BeamNG torque & power curves across RPM for a combustion engine + forced induction + nitrous,
 * or an electricMotor.
 */
export function computeEngineCurves(eng, turbo = null, sc = null, n2o = null) {
  if (!eng || typeof eng !== 'object') return null;
  if (eng.__isElectricMotor) return computeElectricMotorCurves(eng);
  const basePts = extractLutPoints(eng.torque);
  if (basePts.length < 2) return null;

  let maxAvailable = 0;
  for (const p of basePts) maxAvailable = Math.max(maxAvailable, p[0]);
  const rawBase = createCurve(basePts);

  const modCurve = (t) => {
    const pts = extractLutPoints(t);
    for (const p of pts) maxAvailable = Math.max(maxAvailable, p[0]);
    return pts.length >= 2 ? createCurve(pts) : null;
  };
  const mult = eng.torqueModMult ? modCurve(eng.torqueModMult) : null;
  const intake = eng.torqueModIntake ? modCurve(eng.torqueModIntake) : null;
  const exhaust = eng.torqueModExhaust ? modCurve(eng.torqueModExhaust) : null;
  const lastOf = (c) => (c && c.length ? (at(c, c.length - 1) ?? 0) : 0);
  const lastIntake = lastOf(intake);
  const lastExhaust = lastOf(exhaust);

  const cb = extractLutPoints(
    eng.torqueCompressionBrake ?? [
      ['rpm', 'torque'],
      [0, 0],
      [1000, 500],
      [3000, 1500]
    ]
  );
  for (const p of cb) maxAvailable = Math.max(maxAvailable, p[0]);

  const raw = new Float64Array(Math.floor(maxAvailable) + 1);
  for (let i = 0; i < raw.length; i++) {
    raw[i] =
      (at(rawBase, i) ?? 0) * (at(mult, i) ?? 1) +
      (intake ? (at(intake, i) ?? lastIntake) : 0) +
      (exhaust ? (at(exhaust, i) ?? lastExhaust) : 0);
  }

  const jbMax = Number(eng.maxRPM) || maxAvailable;
  let maxRPM = Math.min(jbMax, maxAvailable);
  const preRev = maxRPM;
  const hasRev = eng.hasRevLimiter === undefined ? true : Boolean(eng.hasRevLimiter);
  if (hasRev) maxRPM = Number(eng.revLimiterRPM) || maxRPM;
  const idle = Number(eng.idleRPM) || 0;
  for (let i = 0; i <= idle * 0.3 && i < raw.length; i++) raw[i] = 0;

  const pts = [];
  for (let i = 0; i <= preRev; i++) pts.push([i, i < raw.length ? raw[i] : 0]);
  const drop = Math.min(Math.max(Number(eng.redlineTorqueDropOffRange ?? 500), 10), preRev);
  const rawMax = Number.isInteger(preRev) && preRev < raw.length ? raw[preRev] : 0;
  pts.push(
    [preRev + drop * 0.5, rawMax * 0.7],
    [preRev + drop, rawMax / 5],
    [preRev + drop * 2, 0]
  );
  if (preRev + drop * 2 < maxRPM) pts.push([maxRPM, 0]);
  const curve = createCurve(pts);
  if (!curve) return null;

  const n = Math.max(0, Math.ceil(maxRPM));
  const friction = Number(eng.friction) || 0;
  const dynFriction = Number(eng.dynamicFriction) || 0;
  const fr = (k) => friction + dynFriction * k * RPM_TO_AV;

  const table = new Float64Array(n).fill(NaN);
  const combined = new Float64Array(n).fill(NaN);
  const na = new Float64Array(n).fill(NaN);
  const final = new Float64Array(n).fill(NaN);

  for (let k = 0; k < n; k++) {
    table[k] = at(rawBase, k) ?? NaN;
    const c = at(curve, k);
    if (c === undefined) continue;
    combined[k] = c;
    na[k] = c - fr(k);
  }

  // Turbocharger
  let turboCoef = null;
  let turboPSI = null;
  if (turbo && turbo.pressurePSI && turbo.engineDef) {
    const pp = extractLutPoints(turbo.pressurePSI, 'turboRPM', 'psi');
    if (pp.length >= 2) {
      let maxTurboAV = 1;
      for (const p of pp) maxTurboAV = Math.max(maxTurboAV, p[0] * RPM_TO_AV);
      const pressure = createCurve(pp);
      const defRows = (
        Array.isArray(turbo.engineDef) ? turbo.engineDef : Object.values(turbo.engineDef)
      )
        .map((r) =>
          Array.isArray(r)
            ? r
            : r && typeof r === 'object'
              ? Object.values(r).filter((x) => typeof x === 'number')
              : null
        )
        .filter((r) => Array.isArray(r) && r.length >= 3 && r.every((x) => typeof x === 'number'));
      if (defRows.length >= 2) {
        const exhaustCurve = createCurve(defRows.map((r) => [r[0], Math.min(r[2], 1)]));
        const effCurve = createCurve(defRows.map((r) => [r[0], r[1]]));
        const starts = (
          Array.isArray(turbo.wastegateStart) ? turbo.wastegateStart : [turbo.wastegateStart ?? 0]
        ).map((x) => Number(x) * PSI_TO_PA);
        const limits = Array.isArray(turbo.wastegateLimit)
          ? turbo.wastegateLimit.map((x) => Number(x) * PSI_TO_PA)
          : typeof turbo.wastegateLimit === 'number'
            ? [turbo.wastegateLimit * PSI_TO_PA]
            : starts.map((s) => s + 0.01 * PSI_TO_PA);
        const maxStart = starts[starts.length - 1] || 0;
        const maxLimit = limits[limits.length - 1] || maxStart;
        const maxRange = (limits[starts.length - 1] ?? maxLimit) - maxStart;
        const wgLimitPsi = (maxStart + maxRange * 0.5) / PSI_TO_PA;
        const maxExhaustPower = turbo.maxExhaustPower ?? 1;
        const backPressure = turbo.backPressureCoef ?? 0.0005;
        const tFriction = turbo.frictionCoef ?? 0.01;
        const invEngMaxAV = 1 / ((maxRPM || 8000) * RPM_TO_AV);
        turboCoef = new Float64Array(n).fill(1);
        turboPSI = new Float64Array(n).fill(0);
        for (let k = 0; k < n; k++) {
          let av = Math.sqrt(
            Math.max(
              0.9 * k * RPM_TO_AV * invEngMaxAV * (at(exhaustCurve, k) ?? 1) * maxExhaustPower -
                tFriction,
              0
            ) / (backPressure || 0.0005)
          );
          av = Math.min(av, maxTurboAV);
          const p = at(pressure, Math.floor(av * AV_TO_RPM)) ?? 0;
          const clampedP = Math.min(p, wgLimitPsi);
          turboPSI[k] = clampedP;
          turboCoef[k] = 1 + 0.0000087 * clampedP * PSI_TO_PA * (at(effCurve, k) ?? 0);
        }
      }
    }
  }

  // Supercharger
  let scCoef = null;
  let scPSI = null;
  if (sc && typeof sc.pressurePSIPer1kRPM === 'number') {
    const ratio = sc.gearRatio ?? 1;
    const maxBlower = Math.max(0, sc.maxRPM ?? Math.ceil(maxRPM * ratio));
    const crankLoss = (sc.crankLossPer1kRPM ?? 5) * 0.001;
    const engage = sc.clutchEngageRPM ?? 1000;
    const invEngage = 1 / (sc.clutchEngageRange ?? engage * 0.2);
    const disengage = sc.clutchDisengageRPM ?? maxRPM * 2;
    const invDisengage = 1 / (sc.clutchDisengageRange ?? disengage * 0.05);
    const type = String(sc.type ?? '').toLowerCase();
    const eff =
      type === 'screws'
        ? [0.3, 0, 0.7]
        : type === 'centrifugal'
          ? [0.6, 0, 0.45]
          : sc.twistedLobes
            ? [-0.35, 0, 1]
            : [-0.55, 0, 1];
    const perRpm = sc.pressurePSIPer1kRPM * 0.001;
    const pressure = new Float64Array(maxBlower + 1);
    for (let i = 0; i <= maxBlower; i++) {
      const rel = maxBlower ? i / maxBlower : 0;
      pressure[i] = Math.max((eff[0] * rel * rel + eff[1] * rel + eff[2]) * perRpm * i, 0);
    }
    scCoef = new Float64Array(n).fill(1);
    scPSI = new Float64Array(n).fill(0);
    for (let k = 0; k < n; k++) {
      const clutch = Math.min(
        Math.min(Math.max((k - engage) * invEngage, 0), 1),
        Math.min(Math.max(-(k - disengage) * invDisengage + 1, 0), 1)
      );
      const blower = k * ratio * clutch;
      const bi = Math.floor(blower);
      const p = bi >= 0 && bi <= maxBlower ? pressure[bi] : 0;
      scPSI[k] = p;
      scCoef[k] = 1 + 0.0000087 * p * PSI_TO_PA - crankLoss * blower;
    }
  }

  // Nitrous
  let nitrous = null;
  if (n2o && typeof n2o.addedPower === 'number') {
    const added = (Number(n2o.addedPower) || 0) * 1000;
    const cutIn = Math.min(Math.max(Number(n2o.cutInRPM) || idle, 1), maxRPM * 0.9);
    const range = n2o.cutInRange ?? 50;
    nitrous = new Float64Array(n);
    for (let k = 1; k < n; k++) {
      nitrous[k] =
        Math.min(Math.max((added * (k - (cutIn - range))) / range, 0), added) / (k * RPM_TO_AV);
    }
  }

  let boostCoef = null;
  let boostPSI = null;
  if (turboCoef || scCoef) {
    boostCoef = new Float64Array(n);
    boostPSI = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      boostCoef[k] = (turboCoef ? turboCoef[k] : 1) * (scCoef ? scCoef[k] : 1);
      boostPSI[k] = (turboPSI ? turboPSI[k] : 0) + (scPSI ? scPSI[k] : 0);
    }
  }

  for (let k = 0; k < n; k++) {
    if (Number.isNaN(combined[k])) continue;
    final[k] = combined[k] * (boostCoef ? boostCoef[k] : 1) + (nitrous ? nitrous[k] : 0) - fr(k);
  }

  return {
    maxRPM,
    basePts,
    table,
    combined,
    na,
    final,
    boostCoef,
    boostPSI,
    nitrous,
    hasTurbo: Boolean(turboCoef),
    hasSupercharger: Boolean(scCoef),
    hasNitrous: Boolean(nitrous)
  };
}

export function peakOfCurve(c, fn = (v) => v) {
  let best = -Infinity;
  let atRpm = 0;
  if (!c) return [0, 0];
  for (let k = 0; k < c.length; k++) {
    if (Number.isNaN(c[k])) continue;
    const x = fn(c[k], k);
    if (x > best) {
      best = x;
      atRpm = k;
    }
  }
  return [best === -Infinity ? 0 : best, atRpm];
}

/**
 * Finds the scale factor on a torque/modifier layer so peak torque or peak power hits `target`.
 */
export function solveTorqueLayerScale(eng, turbo, sc, n2o, layerKey, target, metric = (v) => v) {
  const curVal = eng?.[layerKey];
  if (!curVal) return null;
  const pts = extractLutPoints(curVal);
  if (pts.length < 2) return null;

  const evalPeak = (scale) => {
    const scaledTable = [['rpm', 'torque'], ...pts.map(([x, y]) => [x, y * scale])];
    const nextEng = { ...eng, [layerKey]: scaledTable };
    const curves = computeEngineCurves(nextEng, turbo, sc, n2o);
    return curves ? peakOfCurve(curves.final, metric)[0] : NaN;
  };

  let lo = 0,
    hi = 10;
  const flo = evalPeak(lo),
    fhi = evalPeak(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return null;
  const up = fhi > flo;
  if ((up && (target < flo || target > fhi)) || (!up && (target > flo || target < fhi)))
    return null;

  for (let k = 0; k < 48; k++) {
    const mid = (lo + hi) / 2;
    const fm = evalPeak(mid);
    if (fm < target === up) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Resolves the active engine, turbocharger, supercharger, nitrous, gearbox, and owning parts
 * from either assembled vehicle parts (with __mergedDicts) or single/open tab parts.
 */
export function resolveMechanicalEngineBundle(targetParts) {
  const merged = targetParts?.__mergedDicts;
  const partEntries =
    targetParts && typeof targetParts === 'object'
      ? Object.entries(targetParts).filter(
          ([k, p]) => k !== '__meta' && k !== '__mergedDicts' && p && typeof p === 'object'
        )
      : [];

  let engName = 'mainEngine';
  let ownerPart = null;
  let eng = merged?.mainEngine || merged?.engine || null;
  let isElectricMotor = false;

  if (merged?.engine && !merged?.mainEngine) engName = 'engine';

  if (!eng) {
    for (const [pKey, part] of partEntries) {
      for (const candidate of ['mainEngine', 'engine']) {
        if (part[candidate] && typeof part[candidate] === 'object') {
          eng = part[candidate];
          engName = candidate;
          ownerPart = pKey;
          break;
        }
      }
      if (eng) break;
    }
  }

  // Fallback to electricMotor (e.g. EVs with mainMotor / rearMotor / frontMotor)
  if (!eng || !eng.torque) {
    const motorNames = ['mainMotor', 'electricMotor', 'rearMotor', 'frontMotor'];
    if (merged) {
      for (const mn of motorNames) {
        if (merged[mn] && typeof merged[mn] === 'object' && merged[mn].torque) {
          eng = { ...merged[mn], __isElectricMotor: true };
          engName = mn;
          isElectricMotor = true;
          break;
        }
      }
    }
    if (!isElectricMotor) {
      for (const [pKey, part] of partEntries) {
        const ptRows = getRowsList(part.powertrain);
        const motorRow = ptRows.find(
          (r) =>
            (Array.isArray(r) && r[0] === 'electricMotor' && r[1]) ||
            (r && typeof r === 'object' && r.type === 'electricMotor' && r.name)
        );
        const motorName = motorRow
          ? Array.isArray(motorRow)
            ? motorRow[1]
            : motorRow.name
          : motorNames.find((mn) => part[mn]?.torque);
        if (motorName && part[motorName]?.torque) {
          eng = { ...part[motorName], __isElectricMotor: true };
          engName = motorName;
          ownerPart = pKey;
          isElectricMotor = true;
          break;
        }
      }
    }
  }

  if (eng && !ownerPart) {
    for (const [pKey, part] of partEntries) {
      if (part[engName]?.torque) {
        ownerPart = pKey;
        break;
      }
    }
    if (!ownerPart) {
      for (const [pKey, part] of partEntries) {
        if (part[engName] && typeof part[engName] === 'object') {
          ownerPart = pKey;
          break;
        }
      }
    }
  }

  const turboName = typeof eng?.turbocharger === 'string' ? eng.turbocharger : 'turbocharger';
  const scName = typeof eng?.supercharger === 'string' ? eng.supercharger : 'supercharger';
  const n2oName =
    typeof eng?.nitrousOxideInjection === 'string'
      ? eng.nitrousOxideInjection
      : 'nitrousOxideInjection';

  const findSectionOwner = (secName) => {
    for (const [pKey, part] of partEntries) {
      if (part[secName] && typeof part[secName] === 'object') return pKey;
    }
    return ownerPart;
  };

  let turbo = eng?.turbocharger && merged?.[eng.turbocharger] ? merged[eng.turbocharger] : null;
  let sc = eng?.supercharger && merged?.[eng.supercharger] ? merged[eng.supercharger] : null;
  let n2o =
    eng?.nitrousOxideInjection && merged?.[eng.nitrousOxideInjection]
      ? merged[eng.nitrousOxideInjection]
      : null;

  if (!turbo) {
    for (const [, part] of partEntries) {
      if (part[turboName] && typeof part[turboName] === 'object') {
        turbo = part[turboName];
        break;
      }
    }
  }
  if (!sc) {
    for (const [, part] of partEntries) {
      if (part[scName] && typeof part[scName] === 'object') {
        sc = part[scName];
        break;
      }
    }
  }
  if (!n2o) {
    for (const [, part] of partEntries) {
      if (part[n2oName] && typeof part[n2oName] === 'object') {
        n2o = part[n2oName];
        break;
      }
    }
  }

  // Track which part sets/modifies each key inside a given section name
  const collectPropertySources = (secName) => {
    const map = {};
    for (const [pKey, part] of partEntries) {
      const sec = part[secName];
      if (!sec || typeof sec !== 'object') continue;
      for (const [k, val] of Object.entries(sec)) {
        if (k === '__meta' || typeof val === 'object') continue;
        if (!map[k]) map[k] = [];
        map[k].push({ part: pKey, filePath: part.__filePath || null, value: val });
      }
    }
    return map;
  };

  const isFallback = !eng || !eng.torque;
  if (isFallback) {
    eng = null;
  }

  return {
    isFallback,
    engName,
    ownerPart,
    eng,
    engPropSources: collectPropertySources(engName),
    turbo,
    turboName,
    turboPart: turbo ? findSectionOwner(turboName) : null,
    turboPropSources: turbo ? collectPropertySources(turboName) : {},
    sc,
    scName,
    scPart: sc ? findSectionOwner(scName) : null,
    scPropSources: sc ? collectPropertySources(scName) : {},
    n2o,
    n2oName,
    n2oPart: n2o ? findSectionOwner(n2oName) : null,
    n2oPropSources: n2o ? collectPropertySources(n2oName) : {}
  };
}

/**
 * Computes per-gear top speed, landing RPM, and upshift RPM drop across forward gears.
 */
export function calculateGearboxMetrics(
  ratios = [],
  finalDrive = 3.73,
  maxRpm = 6500,
  tireRadius = 0.33,
  idleRpm = 800
) {
  const fwd = (Array.isArray(ratios) ? ratios : [])
    .filter((r) => Number.isFinite(Number(r)) && Number(r) > 0)
    .map(Number);
  return fwd.map((ratio, idx) => {
    const maxSpeedKmh = roadSpeed(maxRpm, ratio, finalDrive, tireRadius);
    const maxSpeedMph = maxSpeedKmh * 0.621371;
    let landingRpm = idleRpm;
    if (idx > 0 && fwd[idx - 1] > 0) {
      landingRpm = Math.min(maxRpm, Math.max(idleRpm, Math.round(maxRpm * (ratio / fwd[idx - 1]))));
    }
    const rpmDrop = idx > 0 ? Math.max(0, Math.round(maxRpm - landingRpm)) : 0;
    return {
      gearIndex: idx + 1,
      label: `G${idx + 1}`,
      ratio,
      maxSpeedKmh,
      maxSpeedMph,
      landingRpm,
      rpmDrop
    };
  });
}
