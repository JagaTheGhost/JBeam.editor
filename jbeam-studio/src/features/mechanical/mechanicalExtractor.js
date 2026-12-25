/**
 * JBeam Studio - Mechanical System Extractor
 * Extracts, unifies, and correlates powertrain DAGs, steering hydros,
 * suspension kinematics, brakes/wheels, engine/transmission mounts,
 * energy storage, and tunable mechanical variables across JBeam parts.
 */

import { parsePowertrainGraph } from '../powertrain/powertrainParser.js';
import { extractPressureWheels } from '../jbeam/pressureWheelsParser.js';
import { extractTorsionBars, extractRailsAndSlideNodes } from '../jbeam/suspensionPhysicsParser.js';
import { getRowsList } from '../../domain/jbeam/elementUtils.js';

function getRowEndpointIds(row) {
  if (!row || typeof row !== 'object') return [null, null];
  if (Array.isArray(row)) {
    const id1 = row[0];
    const id2 = row[1];
    if (typeof id1 === 'string' && (id1 === 'id1:' || id1 === 'id1')) return [null, null];
    return [id1 ? String(id1) : null, id2 ? String(id2) : null];
  }
  const id1 = row['id1:'] ?? row.id1 ?? null;
  const id2 = row['id2:'] ?? row.id2 ?? null;
  if (id1 === 'id1:' || id1 === 'id1') return [null, null];
  return [id1 ? String(id1) : null, id2 ? String(id2) : null];
}

function normalizeBreakGroupText(bg) {
  if (!bg) return null;
  if (typeof bg === 'string') return bg.trim() || null;
  if (Array.isArray(bg)) {
    const strs = bg.filter((v) => typeof v === 'string' && v.trim());
    return strs.length > 0 ? strs.join(', ') : null;
  }
  if (typeof bg === 'object') {
    const strs = Object.keys(bg)
      .filter((k) => k !== '__meta' && typeof bg[k] === 'string' && bg[k].trim())
      .map((k) => bg[k].trim());
    return strs.length > 0 ? strs.join(', ') : null;
  }
  return String(bg);
}

function detectAxleFromNames(...names) {
  const joined = names.filter(Boolean).join(' ').toLowerCase();
  if (
    /(^|[_\s])(f|fa\d*|2fa\d*|sw\d*|2sw\d*)($|[_\s\d])|front|_fl\b|_fr\b|\bf[whx]\d/i.test(joined)
  )
    return 'front';
  if (/(^|[_\s])(r|ra\d*|r1|r2|tag|pusher)($|[_\s\d])|rear|_rl\b|_rr\b|\br[whx]\d/i.test(joined))
    return 'rear';
  return 'other';
}

function normalizeBeamTypeStr(bt) {
  if (bt === undefined || bt === null || bt === '') return '|NORMAL';
  if (typeof bt === 'number') {
    switch (bt) {
      case 1:
        return '|ANISOTROPIC';
      case 2:
        return '|BOUNDED';
      case 3:
        return '|PRESSURED';
      case 4:
        return '|LBEAM';
      case 6:
        return '|HYDRO';
      case 7:
        return '|SUPPORT';
      default:
        return '|NORMAL';
    }
  }
  return String(bt).trim().toUpperCase();
}

/**
 * Extracts all mechanical subsystems from a given jbeamParts dictionary
 * @param {Object} jbeamParts - Map of partName -> parsed JBeam part structure
 * @param {string|null} activePartName - Currently focused or active part key
 * @returns {Object} Comprehensive mechanical overview
 */
export function extractMechanicalOverview(jbeamParts, activePartName = null) {
  if (!jbeamParts || typeof jbeamParts !== 'object') {
    return {
      graph: { devices: {}, roots: [], edges: [], drivetrainLayout: 'None' },
      devicesList: [],
      hydrosList: [],
      mountsList: [],
      suspensionList: [],
      brakesList: [],
      variablesList: [],
      energyList: [],
      powertrainPartsList: [],
      suspensionPartsList: [],
      suspArmBeams: [],
      mechMeshBuckets: { all: [], powertrain: [], suspension: [], brakes: [] },
      gearboxSpecs: null,
      diffSpecs: [],
      totalDevices: 0,
      drivetrainLayout: 'None',
      mechanicalNodeNames: new Set(),
      submeshNames: []
    };
  }

  // 1. Extract Powertrain DAG
  const graph = parsePowertrainGraph(jbeamParts);
  const devicesList = Object.values(graph.devices || {});
  const knownDeviceNames = new Set(devicesList.map((d) => d.name));

  const hydrosList = [];
  const mountsList = [];
  const suspensionList = [];
  const suspArmBeams = [];
  const anisoBeamsList = [];
  const energyList = [];
  const variablesList = [];
  const powertrainPartsList = [];
  const suspensionPartsList = [];
  const diffSpecs = [];
  let gearboxSpecs = null;
  let frontMassKg = 0;
  let rearMassKg = 0;
  let totalMassKg = 0;

  const mechanicalNodeNames = new Set();
  const submeshNames = new Set();
  const mechMeshSets = {
    all: new Set(),
    powertrain: new Set(),
    suspension: new Set(),
    brakes: new Set()
  };

  const POWERTRAIN_PART_RE =
    /engine|ecu|intake|exhaust|turbo|supercharger|nitrous|n2o|clutch|torqueconverter|trans|gearbox|transfercase|diff|driveshaft|halfshaft|radiator|oilpan|oilcooler|intercooler|fueltank|flywheel|header|engbay/i;
  const SUSP_PART_RE =
    /susp|strut|coilover|shock|spring|swaybar|antiroll|subframe|steering|steer|hub|knuckle|spindle|wishbone|controlarm|trailingarm|axle|brake|caliper|rotor|wheel|tire|tyre/i;
  const BRAKE_WHEEL_RE = /brake|caliper|rotor|disc|pad|wheel|tire|tyre|rim|hub/i;

  const partKeys = Object.keys(jbeamParts).filter((k) => k !== '__meta');

  for (const partKey of partKeys) {
    const part = jbeamParts[partKey];
    if (!part || typeof part !== 'object') continue;
    const filePath = part.__filePath || part.filePath || null;
    const slotTypeStr = Array.isArray(part.slotType)
      ? part.slotType.join(' ')
      : String(part.slotType || '');
    const partLabel = `${partKey} ${slotTypeStr}`;

    const modifiedPtSections = [];
    for (const secKey of Object.keys(part)) {
      if (secKey === '__meta') continue;
      if (
        knownDeviceNames.has(secKey) ||
        /^(mainEngine|turbocharger|supercharger|nitrousOxideInjection|vehicleController|gearbox|differential(_.*)?|transfercase(_.*)?|splitter|tCaseRangebox|torsionReactor(_.*)?)$/i.test(
          secKey
        )
      ) {
        modifiedPtSections.push(secKey);
      }
    }
    const hasPtTable = Boolean(part.powertrain && getRowsList(part.powertrain).length > 0);
    const hasEnergy = Boolean(part.energyStorage && getRowsList(part.energyStorage).length > 0);
    const isPowertrainPart = Boolean(
      hasPtTable || hasEnergy || modifiedPtSections.length > 0 || POWERTRAIN_PART_RE.test(partLabel)
    );

    const hasHydros = Boolean(
      (part.hydros && getRowsList(part.hydros).length > 0) ||
        (part.torsionHydros && getRowsList(part.torsionHydros).length > 0)
    );
    const hasTorsion = Boolean(part.torsionbars && getRowsList(part.torsionbars).length > 0);
    const hasRails = Boolean(part.rails && Object.keys(part.rails).some((k) => k !== '__meta'));
    const hasSlideNodes = Boolean(part.slidenodes && getRowsList(part.slidenodes).length > 0);
    const hasWheels = Boolean(part.pressureWheels || part.hubWheels || part.wheels);
    const isBrakeOrWheelPart = Boolean(hasWheels || BRAKE_WHEEL_RE.test(partLabel));
    const isSuspPart = Boolean(
      hasHydros ||
      hasTorsion ||
      hasRails ||
      hasSlideNodes ||
      isBrakeOrWheelPart ||
      SUSP_PART_RE.test(partLabel)
    );
    const partNodesCount = part.nodes
      ? Object.keys(part.nodes).filter((k) => k !== '__meta').length
      : 0;
    const isNonSuspShellPart =
      /(?:^|_)(?:body|cab|door|hood|trunk|tailgate|fender|bumper|roof|interior|seat|dash|glass|windshield|bed|cargo|frame_limo|sunroof|hatch)(?:_|$)/i.test(
        partLabel
      );
    const collectSuspArms = Boolean(
      !isNonSuspShellPart &&
        ((SUSP_PART_RE.test(partLabel) && !BRAKE_WHEEL_RE.test(partLabel)) ||
          ((hasHydros || hasTorsion || hasSlideNodes) && partNodesCount < 140))
    );

    // 2. Extract Hydros & TorsionHydros (nodeBeam.lua & hydros.lua) - carry forward localOptions like tableSchema.lua
    for (const [hydroSectionKey, isTorsionHydro] of [
      ['hydros', false],
      ['torsionHydros', true]
    ]) {
      const hydroSec = part[hydroSectionKey];
      if (!hydroSec || typeof hydroSec !== 'object') continue;
      let hydroLocalOptions = {};
      for (const row of getRowsList(hydroSec)) {
        if (!row || typeof row !== 'object') continue;
        if (!Array.isArray(row) && !row['id1:'] && !row.id1 && !row['id2:'] && !row.id2) {
          const { __meta, ...restOpts } = row;
          hydroLocalOptions = { ...hydroLocalOptions, ...restOpts };
          continue;
        }
        const [id1, id2] = getRowEndpointIds(row);
        if (!id1 || !id2) continue;

        const rowOpts = Array.isArray(row)
          ? typeof row[row.length - 1] === 'object' && !Array.isArray(row[row.length - 1])
            ? row[row.length - 1]
            : {}
          : row;
        const opts = { ...hydroLocalOptions, ...rowOpts };

        const rawInRate =
          opts.inRate !== undefined && !isNaN(Number(opts.inRate)) ? Number(opts.inRate) : 2;
        const rawOutRate =
          opts.outRate !== undefined && !isNaN(Number(opts.outRate))
            ? Number(opts.outRate)
            : rawInRate;
        const hasFactor = opts.factor !== undefined && !isNaN(Number(opts.factor));
        const rawFactor = hasFactor ? Number(opts.factor) : 1.0;
        const rawInLimit =
          opts.inLimit !== undefined && !isNaN(Number(opts.inLimit))
            ? Number(opts.inLimit)
            : hasFactor
              ? 1 - Math.abs(rawFactor)
              : 0;
        const rawOutLimit =
          opts.outLimit !== undefined && !isNaN(Number(opts.outLimit))
            ? Number(opts.outLimit)
            : hasFactor
              ? 1 + Math.abs(rawFactor)
              : 2;
        const rawInputSource =
          opts.inputSource === 'steering' || !opts.inputSource
            ? 'steering_input'
            : String(opts.inputSource);

        mechanicalNodeNames.add(id1);
        mechanicalNodeNames.add(id2);
        hydrosList.push({
          id1,
          id2,
          isTorsionHydro,
          beamName: opts.beamName || `${isTorsionHydro ? 'torsionHydro' : 'hydro'}_${id1}_${id2}`,
          inputSource: rawInputSource,
          factor: rawFactor,
          inRate: rawInRate,
          outRate: rawOutRate,
          inLimit: rawInLimit,
          outLimit: rawOutLimit,
          steeringWheelLock: opts.steeringWheelLock || null,
          beamSpring: opts.beamSpring !== undefined ? Number(opts.beamSpring) : null,
          beamDamp: opts.beamDamp !== undefined ? Number(opts.beamDamp) : null,
          partName: partKey,
          filePath,
          __meta: row.__meta || null
        });
      }
    }

    // 3. Extract Mounts, BreakGroups & Suspension Beams (|BOUNDED shocks/springs, |SUPPORT bumpstops)
    if (part.beams && typeof part.beams === 'object') {
      let beamLocalOptions = {};

      for (const row of getRowsList(part.beams)) {
        if (!row || typeof row !== 'object') continue;

        if (!Array.isArray(row) && !row['id1:'] && !row.id1 && !row['id2:'] && !row.id2) {
          const { __meta, ...restOpts } = row;
          beamLocalOptions = { ...beamLocalOptions, ...restOpts };
          continue;
        }

        const [id1, id2] = getRowEndpointIds(row);
        if (!id1 || !id2) continue;

        const rowOptions = Array.isArray(row)
          ? typeof row[row.length - 1] === 'object' && !Array.isArray(row[row.length - 1])
            ? row[row.length - 1]
            : {}
          : row;
        const inlineOptions = { ...beamLocalOptions, ...rowOptions };

        const bg = normalizeBreakGroupText(inlineOptions.breakGroup);
        const eg = normalizeBreakGroupText(inlineOptions.engineGroup);
        const normType = normalizeBeamTypeStr(inlineOptions.beamType);

        const isMountLike = Boolean(
          (bg && /mount|engine|trans|subframe_mount|engmount/i.test(bg)) || (eg && eg.length > 0)
        );

        if (isMountLike) {
          mechanicalNodeNames.add(id1);
          mechanicalNodeNames.add(id2);
          mountsList.push({
            id1,
            id2,
            breakGroup: bg || null,
            engineGroup: eg || null,
            beamSpring: inlineOptions.beamSpring !== undefined ? inlineOptions.beamSpring : null,
            beamDamp: inlineOptions.beamDamp !== undefined ? inlineOptions.beamDamp : null,
            beamStrength:
              inlineOptions.beamStrength !== undefined ? inlineOptions.beamStrength : null,
            beamDeform: inlineOptions.beamDeform !== undefined ? inlineOptions.beamDeform : null,
            partName: partKey,
            filePath,
            __meta: row.__meta || null
          });
        }

        if (normType === '|BOUNDED' || normType === '|SUPPORT' || normType === '|ANISOTROPIC') {
          const beamLabel =
            inlineOptions.name ||
            inlineOptions.beamName ||
            (normType === '|BOUNDED'
              ? `Shock/Spring ${id1} ↔ ${id2}`
              : normType === '|SUPPORT'
                ? `Bumpstop/Limit ${id1} ↔ ${id2}`
                : `Aniso ${id1} ↔ ${id2}`);
          const itemObj = {
            kind:
              normType === '|BOUNDED' ? 'bounded' : normType === '|SUPPORT' ? 'support' : 'aniso',
            subType: normType,
            axle: detectAxleFromNames(partKey, id1, id2, beamLabel),
            name: beamLabel,
            id1,
            id2,
            boundNodes: [id1, id2],
            beamSpring:
              inlineOptions.beamSpring !== undefined ? Number(inlineOptions.beamSpring) : null,
            beamDamp: inlineOptions.beamDamp !== undefined ? Number(inlineOptions.beamDamp) : null,
            beamLimitSpring:
              inlineOptions.beamLimitSpring !== undefined
                ? Number(inlineOptions.beamLimitSpring)
                : null,
            beamLimitDamp:
              inlineOptions.beamLimitDamp !== undefined
                ? Number(inlineOptions.beamLimitDamp)
                : null,
            beamPrecompression:
              inlineOptions.beamPrecompression !== undefined
                ? Number(inlineOptions.beamPrecompression)
                : null,
            longBoundRange:
              inlineOptions.longBoundRange !== undefined
                ? Number(inlineOptions.longBoundRange)
                : null,
            shortBoundRange:
              inlineOptions.shortBoundRange !== undefined
                ? Number(inlineOptions.shortBoundRange)
                : null,
            partName: partKey,
            filePath,
            __meta: row.__meta || null
          };
          if (normType === '|ANISOTROPIC') {
            anisoBeamsList.push(itemObj);
          } else {
            suspensionList.push(itemObj);
          }
        } else if (collectSuspArms && normType === '|NORMAL') {
          suspArmBeams.push({
            id1,
            id2,
            partName: partKey,
            filePath
          });
          mechanicalNodeNames.add(id1);
          mechanicalNodeNames.add(id2);
        }
      }
    }

    // 4. Extract Energy Storage (Fuel tanks, batteries)
    if (part.energyStorage && typeof part.energyStorage === 'object') {
      for (const row of getRowsList(part.energyStorage)) {
        if (!row || typeof row !== 'object') continue;
        if (Array.isArray(row) && (row[0] === 'type' || row[1] === 'name')) continue;
        const type = row.type || (Array.isArray(row) ? row[0] : null);
        const name = row.name || (Array.isArray(row) ? row[1] : null);
        if (name && name !== 'name') {
          energyList.push({
            name: String(name),
            type: String(type || 'fuelTank'),
            partName: partKey,
            filePath,
            properties: part[name] || {},
            __meta: row.__meta || part[name]?.__meta || null
          });
        }
      }
    }

    // 5. Merge Device Sub-Objects across installed parts (base setter + modifiers)
    for (const dev of devicesList) {
      const devBlock = part[dev.name];
      if (devBlock && typeof devBlock === 'object') {
        if (!dev.deviceProps || dev.partName === partKey) {
          dev.deviceProps = { ...(dev.deviceProps || {}), ...devBlock };
        } else {
          // Merge plain overrides & additive/multiplicative keys without wiping base metadata
          for (const [k, v] of Object.entries(devBlock)) {
            if (k === '__meta') continue;
            if (!k.startsWith('$')) dev.deviceProps[k] = v;
          }
        }
        if (dev.category === 'gearbox') {
          const rawGears = devBlock.gearRatios || devBlock.gears;
          let ratios = [];
          if (Array.isArray(rawGears)) {
            ratios = rawGears.map(Number).filter((n) => Number.isFinite(n) && n > 0);
          } else if (rawGears && typeof rawGears === 'object') {
            ratios = Object.keys(rawGears)
              .filter((k) => k !== '__meta')
              .map((k) => Number(rawGears[k]))
              .filter((n) => Number.isFinite(n) && n > 0);
          }
          // Prefer primary transmission over auxiliary splitters / 2-speed rangeboxes
          const isAuxRatioDevice = /splitter|range/i.test(`${dev.name} ${partKey}`);
          const shouldReplace =
            ratios.length > 0 &&
            (!gearboxSpecs ||
              dev.name === gearboxSpecs.name ||
              (!isAuxRatioDevice &&
                (/splitter|range/i.test(gearboxSpecs.name) ||
                  dev.name === 'gearbox' ||
                  ratios.length > gearboxSpecs.ratios.length)));
          if (shouldReplace) {
            gearboxSpecs = {
              name: dev.name,
              type: dev.type,
              ratios,
              allGears: Array.isArray(rawGears)
                ? rawGears.filter((v) => typeof v === 'number')
                : Object.keys(rawGears || {})
                    .filter((k) => k !== '__meta')
                    .map((k) => Number(rawGears[k]))
                    .filter(Number.isFinite),
              partName: partKey
            };
          }
        }
        if (dev.category === 'differential') {
          const ratio = Number(devBlock.gearRatio);
          if (dev.partName === partKey || (Number.isFinite(ratio) && ratio > 0)) {
            const existingIdx = diffSpecs.findIndex((d) => d.name === dev.name);
            const nextDiff = {
              name: dev.name,
              diffType:
                devBlock.diffType || (existingIdx >= 0 ? diffSpecs[existingIdx].diffType : 'open'),
              gearRatio:
                Number.isFinite(ratio) && ratio > 0
                  ? ratio
                  : existingIdx >= 0
                    ? diffSpecs[existingIdx].gearRatio
                    : null,
              lsdPreload:
                devBlock.lsdPreload ??
                (existingIdx >= 0 ? diffSpecs[existingIdx].lsdPreload : undefined),
              lsdLockCoef:
                devBlock.lsdLockCoef ??
                (existingIdx >= 0 ? diffSpecs[existingIdx].lsdLockCoef : undefined),
              partName: partKey
            };
            if (existingIdx >= 0) diffSpecs[existingIdx] = nextDiff;
            else diffSpecs.push(nextDiff);
          }
        }
      }
    }

    // 6. Extract Tunable Mechanical Variables ($camber, $toe, $spring, $damp, $gear, $trackoffset, etc.)
    if (part.variables && typeof part.variables === 'object') {
      for (const row of getRowsList(part.variables)) {
        if (!row || typeof row !== 'object') continue;
        const varName = Array.isArray(row) ? row[0] : row.name;
        if (
          !varName ||
          varName === 'name' ||
          typeof varName !== 'string' ||
          !varName.startsWith('$')
        )
          continue;
        const category = Array.isArray(row) ? row[3] || 'General' : row.category || 'General';
        const defVal = Array.isArray(row) ? Number(row[4]) : Number(row.default);
        const minVal = Array.isArray(row) ? Number(row[5]) : Number(row.min);
        const maxVal = Array.isArray(row) ? Number(row[6]) : Number(row.max);
        variablesList.push({
          name: varName,
          title: Array.isArray(row) ? row[7] || varName : row.title || varName,
          unit: Array.isArray(row) ? row[2] || '' : row.unit || '',
          category: String(category),
          defaultVal: Number.isFinite(defVal) ? defVal : 0,
          minVal: Number.isFinite(minVal) ? minVal : 0,
          maxVal: Number.isFinite(maxVal) ? maxVal : 1,
          partName: partKey,
          filePath,
          __meta: row.__meta || null
        });
      }
    }

    // 7. Correlate Flexbodies & Props DAE Submeshes directly from Mechanical Parts
    const partFlexbodyMeshes = [];
    const harvestMeshNames = (sec) => {
      if (!sec || typeof sec !== 'object') return;
      for (const row of getRowsList(sec)) {
        if (!row) continue;
        const meshName = Array.isArray(row) ? row[0] : row.mesh || row[0];
        if (typeof meshName === 'string' && meshName.trim() && meshName.toLowerCase() !== 'mesh') {
          partFlexbodyMeshes.push(meshName.trim());
        }
      }
    };
    harvestMeshNames(part.flexbodies);
    harvestMeshNames(part.props);

    for (const meshName of partFlexbodyMeshes) {
      const lower = meshName.toLowerCase();
      const nameIsPow = POWERTRAIN_PART_RE.test(lower);
      const nameIsSusp =
        /susp|steering|strut|spring|shock|swaybar|subframe|arm|knuckle|rack|coilover|stabilizer|wishbone/i.test(
          lower
        );
      const nameIsBrakeWheel = BRAKE_WHEEL_RE.test(lower);

      if (isPowertrainPart || nameIsPow) {
        mechMeshSets.powertrain.add(meshName);
        mechMeshSets.all.add(meshName);
        submeshNames.add(meshName);
      }
      if (isBrakeOrWheelPart || nameIsBrakeWheel) {
        mechMeshSets.brakes.add(meshName);
        mechMeshSets.all.add(meshName);
        submeshNames.add(meshName);
      }
      if ((isSuspPart && !isBrakeOrWheelPart) || nameIsSusp) {
        mechMeshSets.suspension.add(meshName);
        mechMeshSets.all.add(meshName);
        submeshNames.add(meshName);
      }
    }

    if (isPowertrainPart) {
      powertrainPartsList.push({
        partName: partKey,
        filePath,
        slotType: slotTypeStr || 'powertrain',
        modifiedSections: modifiedPtSections,
        flexbodyMeshes: partFlexbodyMeshes
      });
    }
    if (isSuspPart) {
      suspensionPartsList.push({
        partName: partKey,
        filePath,
        slotType: slotTypeStr || 'suspension',
        axle: detectAxleFromNames(partKey, slotTypeStr),
        isBrakeOrWheel: isBrakeOrWheelPart,
        flexbodyMeshes: partFlexbodyMeshes
      });
    }

    // 8. Harvest node names associated with mechanical prefixes & accumulate mass distribution
    if (part.nodes && typeof part.nodes === 'object') {
      for (const row of getRowsList(part.nodes)) {
        if (!row || typeof row !== 'object') continue;
        const id = Array.isArray(row) ? row[0] : row.id || row.name;
        if (typeof id === 'string' && id !== 'id' && id !== 'id:') {
          const nw = Number(Array.isArray(row) ? undefined : row.nodeWeight);
          const py = Number(Array.isArray(row) ? row[2] : (row.posY ?? row.y ?? row.ry ?? 0));
          if (Number.isFinite(nw) && nw > 0) {
            totalMassKg += nw;
            if (py < 0) frontMassKg += nw;
            else rearMassKg += nw;
          }
          const lower = id.toLowerCase();
          if (
            /^e\d+[lr]?$/i.test(lower) ||
            lower.startsWith('eng') ||
            lower.startsWith('tra') ||
            lower.startsWith('rdiff') ||
            lower.startsWith('fdiff') ||
            lower.includes('diff') ||
            /^s\d+[lr]?$/i.test(lower) ||
            lower.startsWith('fh') ||
            lower.startsWith('rh') ||
            lower.startsWith('fx') ||
            lower.startsWith('rx')
          ) {
            mechanicalNodeNames.add(id);
          }
        }
      }
    }
  }

  // 9. Extract TorsionBars, Rails & SlideNodes into Suspension & Kinematics
  try {
    const tbars = extractTorsionBars(jbeamParts) || [];
    for (const tb of tbars) {
      const ids = tb.nodes || [tb.id1, tb.id2, tb.id3, tb.id4].filter(Boolean);
      suspensionList.push({
        kind: 'torsionbar',
        subType: 'TorsionBar',
        axle: detectAxleFromNames(tb.partName, tb.name, ...ids),
        name: tb.name || `TorsionBar (${ids.join(' - ')})`,
        id1: ids[0] || null,
        id2: ids[1] || null,
        boundNodes: ids,
        spring: tb.spring,
        damp: tb.damp,
        partName: tb.partName || activePartName,
        filePath: jbeamParts[tb.partName]?.__filePath || null,
        __meta: tb.__meta || null
      });
    }
  } catch {}

  try {
    const { rails, slideNodes } = extractRailsAndSlideNodes(jbeamParts) || {};
    if (rails) {
      for (const [rKey, rail] of Object.entries(rails)) {
        const ids = rail.nodes || rail.links || [];
        const resolvedPartName = rail.partName || rail.partOrigin || activePartName;
        suspensionList.push({
          kind: 'rail',
          subType: 'Rail',
          name: `Rail: ${rail.name || rKey}`,
          id1: ids[0] || null,
          id2: ids[1] || null,
          boundNodes: ids,
          looped: rail.looped,
          partName: resolvedPartName,
          filePath: jbeamParts[resolvedPartName]?.__filePath || null,
          __meta: rail.__meta || null
        });
      }
    }
    if (Array.isArray(slideNodes)) {
      for (const sn of slideNodes) {
        if (!sn?.id) continue;
        const resolvedPartName = sn.partName || sn.partOrigin || activePartName;
        suspensionList.push({
          kind: 'slidenode',
          subType: 'SlideNode',
          name: `SlideNode: ${sn.id} → ${sn.railName || 'rail'}`,
          id1: sn.id,
          id2: null,
          boundNodes: [sn.id],
          railName: sn.railName,
          partName: resolvedPartName,
          filePath: jbeamParts[resolvedPartName]?.__filePath || null,
          __meta: sn.__meta || null
        });
      }
    }
  } catch {}

  // 10. Extract Brakes & Wheel Hub Specs from PressureWheels
  const brakesList = [];
  try {
    const wheels = extractPressureWheels(jbeamParts) || [];
    for (const w of wheels) {
      brakesList.push({
        name: w.name,
        side: w.side,
        brakeTorque: w.brakeTorque || 0,
        parkingTorque: w.parkingTorque || 0,
        brakeDiameter: w.brakeDiameter || 0,
        radius: w.radius,
        hubRadius: w.hubRadius,
        tireWidth: w.tireWidth,
        pressurePSI: w.pressurePSI,
        id1: w.node1 || w.nodeArm || null,
        id2: w.node2 || null,
        boundNodes: [w.node1, w.node2, w.nodeArm].filter(Boolean),
        partName: w.partName || activePartName,
        filePath: jbeamParts[w.partName]?.__filePath || null,
        range: w.range || null
      });
    }
  } catch {}

  // 11. Correlate devices with their node bindings and submeshes
  for (const dev of devicesList) {
    const boundNodes = [];
    for (const nodeName of mechanicalNodeNames) {
      const lowerNode = nodeName.toLowerCase();
      if (
        dev.category === 'engine' &&
        (/^e\d+[lr]?$/i.test(lowerNode) || lowerNode.includes('eng'))
      ) {
        boundNodes.push(nodeName);
      } else if (
        dev.category === 'gearbox' &&
        (lowerNode.startsWith('tra') || lowerNode.includes('trans'))
      ) {
        boundNodes.push(nodeName);
      } else if (
        dev.category === 'differential' &&
        (lowerNode.startsWith('rd') || lowerNode.startsWith('fd') || lowerNode.includes('diff'))
      ) {
        boundNodes.push(nodeName);
      }
    }

    // Fallback: If boundNodes is empty, check nodes and beams from the defining part
    if (boundNodes.length === 0 && dev.partName && jbeamParts[dev.partName]) {
      const pObj = jbeamParts[dev.partName];
      if (pObj.nodes && typeof pObj.nodes === 'object') {
        for (const r of getRowsList(pObj.nodes)) {
          if (!r) continue;
          const nid = Array.isArray(r) ? r[0] : r.id || r.name;
          if (nid && nid !== 'id:' && nid !== 'id' && typeof nid === 'string') {
            boundNodes.push(nid);
          }
        }
      }
      if (boundNodes.length === 0 && pObj.beams && typeof pObj.beams === 'object') {
        for (const b of getRowsList(pObj.beams)) {
          if (!b) continue;
          const [b1, b2] = getRowEndpointIds(b);
          if (b1) boundNodes.push(b1);
          if (b2) boundNodes.push(b2);
        }
      }
    }

    dev.boundNodes = Array.from(new Set(boundNodes));
    dev.filePath =
      dev.filePath ||
      jbeamParts[dev.partName]?.__filePath ||
      jbeamParts[dev.partName]?.filePath ||
      null;

    // Bound submesh
    const boundMeshes = [];
    for (const mesh of submeshNames) {
      const lowerMesh = mesh.toLowerCase();
      if (dev.category === 'engine' && lowerMesh.includes('engine')) {
        boundMeshes.push(mesh);
      } else if (
        dev.category === 'gearbox' &&
        (lowerMesh.includes('trans') || lowerMesh.includes('gearbox'))
      ) {
        boundMeshes.push(mesh);
      } else if (dev.category === 'differential' && lowerMesh.includes('diff')) {
        boundMeshes.push(mesh);
      } else if (
        dev.category === 'shaft' &&
        (lowerMesh.includes('shaft') || lowerMesh.includes('axle'))
      ) {
        boundMeshes.push(mesh);
      }
    }
    dev.boundMeshes = boundMeshes;
  }

  // 12. Compute Vehicle Balance Metrics (Weight Split, Brake Bias, Ride Frequency & Damping Ratio)
  const frontWeightPct = totalMassKg > 0 ? Math.round((frontMassKg / totalMassKg) * 1000) / 10 : 50;
  const rearWeightPct = totalMassKg > 0 ? Math.round((100 - frontWeightPct) * 10) / 10 : 50;

  let frontBrakeTorque = 0;
  let rearBrakeTorque = 0;
  for (const b of brakesList) {
    const lbl = `${b.name || ''} ${b.partName || ''}`;
    if (/^(f|fa|2fa)/i.test(b.name || '') || /_f(?:[lr\d]|\b)|front/i.test(lbl))
      frontBrakeTorque += b.brakeTorque || 0;
    else if (/^(r|ra|tag|pusher)/i.test(b.name || '') || /_r(?:[lr\d]|\b)|rear/i.test(lbl))
      rearBrakeTorque += b.brakeTorque || 0;
  }
  const totalBrakeTorque = frontBrakeTorque + rearBrakeTorque;
  const frontBrakePct =
    totalBrakeTorque > 0 ? Math.round((frontBrakeTorque / totalBrakeTorque) * 1000) / 10 : null;
  const rearBrakePct = totalBrakeTorque > 0 ? Math.round((100 - frontBrakePct) * 10) / 10 : null;

  const calcAxleDynamics = (axleKey, axleMassKg) => {
    const cornerMass = axleMassKg > 10 ? axleMassKg / 2 : 350;
    const bounded = suspensionList.filter(
      (s) =>
        s.kind === 'bounded' &&
        s.axle === axleKey &&
        Number.isFinite(s.beamSpring) &&
        s.beamSpring > 0
    );
    if (bounded.length === 0) return null;
    const avgK = bounded.reduce((acc, s) => acc + s.beamSpring, 0) / bounded.length;
    const damped = bounded.filter((s) => Number.isFinite(s.beamDamp) && s.beamDamp > 0);
    const avgC =
      damped.length > 0 ? damped.reduce((acc, s) => acc + s.beamDamp, 0) / damped.length : 0;
    const freqHz = (1 / (2 * Math.PI)) * Math.sqrt(avgK / cornerMass);
    const zeta = avgC > 0 ? avgC / (2 * Math.sqrt(avgK * cornerMass)) : 0;
    return {
      springRate: Math.round(avgK),
      dampingRate: Math.round(avgC),
      freqHz: Math.round(freqHz * 100) / 100,
      dampingRatio: Math.round(zeta * 100) / 100
    };
  };

  const vehicleBalance = {
    totalMassKg: Math.round(totalMassKg),
    frontWeightPct,
    rearWeightPct,
    frontBrakePct,
    rearBrakePct,
    frontDynamics: calcAxleDynamics('front', frontMassKg),
    rearDynamics: calcAxleDynamics('rear', rearMassKg)
  };

  // 13. Powertrain Topology Integrity Checks
  const powertrainIssues = [];
  for (const dev of devicesList) {
    if (dev.inputName && dev.inputName !== 'dummy' && !graph.devices?.[dev.inputName]) {
      // Non-driven free-rolling spindles (e.g. front spindles on RWD cars have type "shaft" & name "spindleFL")
      const isFreeSpindle =
        (dev.type === 'spindle' || /^spindle/i.test(dev.name || '')) &&
        /^wheelaxle/i.test(dev.inputName);
      if (!isFreeSpindle) {
        powertrainIssues.push({
          severity: 'error',
          device: dev.name,
          message: `"${dev.name}" references missing input "${dev.inputName}"`
        });
      }
    }
  }
  if (devicesList.length > 0 && !devicesList.some((d) => d.category === 'engine')) {
    powertrainIssues.push({
      severity: 'info',
      device: null,
      message: 'No engine device found in current scope (switch to Assembled or open engine file)'
    });
  }

  return {
    graph,
    devicesList,
    hydrosList,
    mountsList,
    suspensionList,
    suspArmBeams,
    anisoBeamsList,
    brakesList,
    variablesList,
    energyList,
    powertrainPartsList,
    suspensionPartsList,
    mechMeshBuckets: {
      all: Array.from(mechMeshSets.all),
      powertrain: Array.from(mechMeshSets.powertrain),
      suspension: Array.from(mechMeshSets.suspension),
      brakes: Array.from(mechMeshSets.brakes)
    },
    gearboxSpecs,
    diffSpecs,
    vehicleBalance,
    powertrainIssues,
    totalDevices: devicesList.length,
    drivetrainLayout: graph.drivetrainLayout || 'None',
    mechanicalNodeNames,
    submeshNames: Array.from(submeshNames)
  };
}
