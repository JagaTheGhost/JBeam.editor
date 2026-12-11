/**
 * JBeam Modifier Carry-Over & Leak Detector
 * Scans part tables for unreset stateful modifiers that leak across subsequent rows.
 *
 * Row modifiers (e.g. {"beamSpring": 1500000}) stay in effect for the rest of their section
 * and carry into the same section of downstream parts assembled after it unless reset
 * with {"beamSpring": ""} or the section's default value.
 */

const F = Infinity;

const BEAMS_DEFAULTS = {
  beamPrecompression: [1],
  beamType: ['|NORMAL', 0, 'NORMAL'],
  beamLongBound: [1],
  beamShortBound: [1],
  beamSpring: [4300000],
  beamDamp: [580],
  beamDeform: [220000],
  beamStrength: [F, 'FLT_MAX'],
  deformLimitExpansion: [F, 'FLT_MAX'],
  deformLimitStress: [F, 'FLT_MAX'],
  breakGroupType: [0],
  beamLimitDamp: [1],
  beamLimitSpring: [1],
  springExpansion: [4300000],
  beamLimitDampRebound: [1],
  beamDampRebound: [580],
  beamDampFast: [580],
  beamDampReboundFast: [1],
  beamDampVelocitySplit: [F, 'FLT_MAX'],
  beamDampVelocitySplitRebound: [F, 'FLT_MAX'],
  deformLimit: [F, 'FLT_MAX'],
  transitionZone: [0],
  boundZone: [1],
  dampCutoffHz: [0],
  shortBoundRange: [0],
  longBoundRange: [0],
  pressurePSI: [30],
  volumeCoef: [1],
  surface: [1]
};

export const MODIFIER_DEFAULTS = {
  nodes: {
    frictionCoef: [1],
    slidingFrictionCoef: [1],
    selfCollision: [false],
    collision: [true],
    nodeWeight: [25],
    volumeCoef: [0.1],
    noLoadCoef: [1],
    fullLoadCoef: [0],
    stribeckVelMult: [1],
    stribeckExponent: [1.75],
    softnessCoef: [0.5],
    treadCoef: [0.5],
    loadSensitivitySlope: [0],
    couplerStrength: [F, 'FLT_MAX'],
    fixed: [false],
    couplerLock: [false]
  },
  beams: BEAMS_DEFAULTS,
  hydros: BEAMS_DEFAULTS,
  triangles: {
    dragCoef: [100],
    liftCoef: [100],
    stallAngle: [0.58],
    triangleType: ['NORMALTYPE', 0],
    pressurePSI: [30],
    groundModel: ['asphalt'],
    skinDragCoef: [0]
  },
  props: {
    min: [0],
    max: [100],
    offset: [0],
    multiplier: [1],
    lightInnerAngle: [40],
    lightOuterAngle: [45],
    lightBrightness: [1],
    lightRange: [10],
    flareName: ['vehicleDefaultLightflare'],
    flareScale: [1],
    texSize: [256],
    shadowSoftness: [1]
  },
  flexbodies: {}
};

const IGNORE_MOD_KEYS = new Set([
  'partOrigin',
  'partPath',
  'variables',
  'coreSlot',
  '__meta',
  'nodeOffset',
  'nodeMove',
  'nodeRotate'
]);

/** Sections where modifiers set in one part are intentionally shared with downstream parts */
export const SHARED_BY_DESIGN_SECTIONS = new Set([
  'pressureWheels',
  'hubWheels',
  'hubWheelsTSV',
  'hubWheelsTSI',
  'monoHubWheels',
  'wheels',
  'soundscape'
]);

/** Physics-critical keys reported as warnings rather than notices when leaked */
export const RISKY_MODIFIER_KEYS = new Set([
  'beamSpring',
  'beamDamp',
  'beamDeform',
  'beamStrength',
  'beamPrecompression',
  'beamType',
  'beamLongBound',
  'beamShortBound',
  'deformLimitExpansion',
  'nodeWeight',
  'collision',
  'selfCollision',
  'frictionCoef',
  'nodeMaterial',
  'fixed',
  'deformGroup',
  'breakGroup',
  'group',
  'triangleType',
  'dragCoef',
  'liftCoef'
]);

export function isResetValue(section, key, val) {
  if (val === '' || val === false || val === undefined || val === null) return true;
  if (val === 'FLT_MAX') val = Infinity;
  const defaults = MODIFIER_DEFAULTS[section]?.[key];
  if (!defaults) return false;
  return defaults.includes(val);
}

/**
 * Inspects assembled composite parts (whose rows carry __meta.modOrigins from carry-over)
 * and returns a deduplicated list of modifier leaks across part boundaries.
 *
 * @param {Record<string, Object>} assembledParts
 * @returns {Array<{
 *   section: string,
 *   key: string,
 *   value: any,
 *   origin: { partName: string, filePath?: string, range?: number[] },
 *   intoParts: string[],
 *   affectedRowCount: number,
 *   severity: 'warning' | 'info'
 * }>}
 */
export function detectModifierLeaks(assembledParts) {
  if (!assembledParts || typeof assembledParts !== 'object') return [];
  const leaks = new Map();

  for (const [partName, part] of Object.entries(assembledParts)) {
    if (partName === '__meta' || !part || typeof part !== 'object') continue;
    for (const [section, table] of Object.entries(part)) {
      if (section === '__meta' || SHARED_BY_DESIGN_SECTIONS.has(section)) continue;
      if (!table || typeof table !== 'object' || Array.isArray(table)) continue;

      for (const [rowKey, row] of Object.entries(table)) {
        if (rowKey === '__meta' || !row || typeof row !== 'object') continue;
        const origins = row.__meta?.modOrigins;
        if (!origins || typeof origins !== 'object') continue;

        for (const [key, origin] of Object.entries(origins)) {
          if (IGNORE_MOD_KEYS.has(key) || /^node(Move|Offset|Rotate)\d*$/.test(key)) continue;
          if (!origin || !origin.partName || origin.partName === partName) continue;
          const val = row[key];
          if (isResetValue(section, key, val)) continue;

          const rangeKey = Array.isArray(origin.range) ? origin.range.join(':') : '0';
          const leakId = `${origin.filePath || origin.partName}|${section}|${key}|${rangeKey}`;
          let leak = leaks.get(leakId);
          if (!leak) {
            leak = {
              section,
              key,
              value: val,
              origin,
              intoPartsSet: new Set(),
              affectedRowCount: 0,
              severity: RISKY_MODIFIER_KEYS.has(key) ? 'warning' : 'info'
            };
            leaks.set(leakId, leak);
          }
          leak.intoPartsSet.add(partName);
          leak.affectedRowCount++;
        }
      }
    }
  }

  return Array.from(leaks.values()).map((l) => ({
    section: l.section,
    key: l.key,
    value: l.value,
    origin: l.origin,
    intoParts: Array.from(l.intoPartsSet),
    affectedRowCount: l.affectedRowCount,
    severity: l.severity
  }));
}

/**
 * Converts detected modifier leaks into ProblemsPanel / Monaco diagnostic entries.
 */
export function formatModifierLeakDiagnostics(leaks = []) {
  return leaks.map((leak) => {
    const range = Array.isArray(leak.origin?.range) ? leak.origin.range : [0, 0, 0, 0];
    const targetList =
      leak.intoParts.slice(0, 3).join(', ') +
      (leak.intoParts.length > 3 ? ` (+${leak.intoParts.length - 3} more)` : '');
    return {
      source: 'Modifiers',
      severity: leak.severity,
      filePath: leak.origin?.filePath || null,
      partName: leak.origin?.partName || null,
      message: `Leaking "${leak.key}" (${JSON.stringify(leak.value)}) in "${leak.section}" from part "${leak.origin?.partName}" carries into ${targetList} (${leak.affectedRowCount} rows). Reset with {"${leak.key}": ""} at end of section.`,
      line: range[0] + 1,
      column: range[1] + 1,
      endLine: range[2] + 1,
      endColumn: range[3] + 1,
      range
    };
  });
}
