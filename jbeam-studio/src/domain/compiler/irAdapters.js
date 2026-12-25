/**
 * JBeam Studio - Phase 4 VehicleIR Consumer Adapters
 * Translates the single immutable VehicleIR into clean, read-only projections
 * for Assembly, Mechanical, Systems, Validator, and the 3D Viewport — guaranteeing
 * consistent HP/Nm/mass/parts/flexbodies across every workspace with zero regex guessing.
 */
import { mergeTriggerActionGroups } from '../../features/jbeam/interactionLoader.js';

export function irToStatsSummary(ir) {
  if (!ir) {
    return {
      totalMassKg: 0,
      frontMassKg: 0,
      rearMassKg: 0,
      peakPowerHp: null,
      peakTorqueNm: null,
      partCount: 0,
      nodeCount: 0,
      beamCount: 0,
      triangleCount: 0,
      propCount: 0,
      triggerCount: 0,
      mirrorCount: 0,
      wheelCount: 0
    };
  }
  return {
    totalMassKg: ir.stats?.totalMassKg || 0,
    frontMassKg: ir.stats?.frontMassKg || 0,
    rearMassKg: ir.stats?.rearMassKg || 0,
    peakPowerHp: ir.stats?.peakPowerHp ?? null,
    peakTorqueNm: ir.stats?.peakTorqueNm ?? null,
    partCount: Object.keys(ir.activePartsByPath || {}).length,
    nodeCount: (ir.nodes || []).length,
    beamCount: (ir.beams || []).length,
    triangleCount: (ir.triangles || []).length,
    propCount: (ir.props || []).length,
    triggerCount: (ir.triggers || []).length,
    mirrorCount: (ir.mirrors || []).length,
    wheelCount: (ir.wheels || []).length
  };
}

export function irToActiveFlexbodies(ir) {
  if (!ir || !Array.isArray(ir.flexbodies)) return [];
  return ir.flexbodies.filter((fb) => fb && fb.disable !== true);
}

export function irToPowertrainSummary(ir) {
  if (!ir || !ir.powertrain) {
    return { devices: [], roots: [], edges: [] };
  }
  return {
    devices: ir.powertrain.devices || [],
    roots: ir.powertrain.roots || [],
    edges: ir.powertrain.edges || []
  };
}

export function irToInteractionGroups(ir, fallbackGroups = []) {
  const dynamicGroups = ir?.interactionCatalog?.groupedActions || [];
  return mergeTriggerActionGroups(dynamicGroups, fallbackGroups);
}

export function irToDiagnostics(ir) {
  if (!ir || !Array.isArray(ir.diagnostics)) return [];
  return ir.diagnostics;
}

/**
 * Projects a canonical VehicleIR into the compositeParts map shape consumed by
 * existing viewports/panels, while attaching the authoritative immutable `__ir`
 * as a non-enumerable property so consumers can read exact IR fields directly.
 *
 * Every mounted instance is uniquely keyed by `partPath` (single instances keep
 * `partName` for backwards compatibility; duplicates get `${partName}@${partPath}`).
 */
export function irToCompositeParts(ir, partVisibility = {}) {
  if (!ir || typeof ir !== 'object') return null;

  const partNameCounts = new Map();
  for (const meta of Object.values(ir.activePartsByPath || {})) {
    if (!meta?.partName) continue;
    partNameCounts.set(meta.partName, (partNameCounts.get(meta.partName) || 0) + 1);
  }

  const keyByPath = new Map();
  const composite = {};
  const palette = [
    '#00e5ff',
    '#ff9100',
    '#00e676',
    '#d500f9',
    '#ffd600',
    '#2979ff',
    '#ff1744',
    '#76ff03',
    '#b388ff',
    '#1de9b6',
    '#ff6d00',
    '#00b0ff'
  ];
  const colorOf = (name, depth = 0) => {
    let h = 0;
    for (let i = 0; i < String(name || '').length; i++) {
      h = (h << 5) - h + name.charCodeAt(i);
      h |= 0;
    }
    return palette[Math.abs(h + depth) % palette.length];
  };

  const ensurePart = (partPath, partName, filePath, depth = 0) => {
    let key = keyByPath.get(partPath);
    if (!key) {
      const isDup = (partNameCounts.get(partName) || 0) > 1;
      key = isDup && partPath ? `${partName}@${partPath}` : partName;
      if (Object.prototype.hasOwnProperty.call(composite, key)) {
        key = `${partName}@${partPath || key}`;
      }
      keyByPath.set(partPath, key);
    }
    if (!composite[key]) {
      const visKey = partPath && partVisibility[partPath] !== undefined ? partPath : partName;
      composite[key] = {
        __partName: partName,
        __partPath: partPath || null,
        __instanceKey: key,
        __filePath: filePath || null,
        __color: colorOf(partName, depth),
        __hidden: partVisibility[visKey] === false,
        nodes: {},
        beams: {},
        triangles: {},
        quads: {},
        flexbodies: {},
        props: {},
        triggers: {},
        triggerEventLinks: {},
        actionsEnabled: {},
        camerasInternal: {},
        glowMap: {},
        couplers: {},
        mirrors: {},
        hydros: {},
        torsionbars: {},
        slidenodes: {},
        powertrain: {},
        pressureWheels: {}
      };
    }
    return composite[key];
  };

  for (const [pPath, meta] of Object.entries(ir.activePartsByPath || {})) {
    const p = ensurePart(pPath, meta.partName, meta.filePath, meta.depth || 0);
    if (meta.slotType) p.slotType = meta.slotType;
    if (meta.slots !== undefined) p.slots = meta.slots;
    if (meta.slots2 !== undefined) p.slots2 = meta.slots2;
    if (meta.information !== undefined) p.information = meta.information;
    if (meta.slotOptions && Object.keys(meta.slotOptions).length > 0) {
      p.__slotOptions = meta.slotOptions;
    }
    if (meta.activeVars) p.__activeVars = meta.activeVars;
    if (meta.variablesMap && Object.keys(meta.variablesMap).length > 0) {
      p.variablesMap = meta.variablesMap;
    }
  }

  for (const n of ir.nodes || []) {
    const p = ensurePart(n.partPath, n.partOrigin, n.filePath);
    p.nodes[n.id] = {
      id: n.id,
      pos: n.pos,
      posX: n.pos[0],
      posY: n.pos[1],
      posZ: n.pos[2],
      nodeWeight: n.nodeWeight,
      group: n.group,
      __partName: n.partOrigin,
      __partColor: p.__color,
      __filePath: n.filePath
    };
  }

  const pushIndexed = (bucket, item) => {
    const idx = Object.keys(bucket).length;
    bucket[String(idx)] = item;
  };

  for (const b of ir.beams || []) {
    const p = ensurePart(b.partPath, b.partOrigin, b.filePath);
    pushIndexed(p.beams, {
      'id1:': b.id1,
      'id2:': b.id2,
      id1: b.id1,
      id2: b.id2,
      beamType: b.beamType,
      beamSpring: b.beamSpring,
      beamDamp: b.beamDamp,
      beamDeform: b.beamDeform,
      beamStrength: b.beamStrength,
      breakGroup: b.breakGroup,
      deformGroup: b.deformGroup,
      __partName: b.partOrigin,
      __partColor: p.__color,
      __filePath: b.filePath
    });
  }

  for (const t of ir.triangles || []) {
    const p = ensurePart(t.partPath, t.partOrigin, t.filePath);
    pushIndexed(p.triangles, { ...t, __partName: t.partOrigin, __partColor: p.__color });
  }
  for (const q of ir.quads || []) {
    const p = ensurePart(q.partPath, q.partOrigin, q.filePath);
    pushIndexed(p.quads, { ...q, __partName: q.partOrigin, __partColor: p.__color });
  }
  for (const fb of ir.flexbodies || []) {
    const p = ensurePart(fb.partPath, fb.partOrigin, fb.filePath);
    pushIndexed(p.flexbodies, {
      mesh: fb.mesh,
      '[group]:': fb.groups,
      pos: { x: fb.pos[0], y: fb.pos[1], z: fb.pos[2] },
      rot: { x: fb.rot[0], y: fb.rot[1], z: fb.rot[2] },
      scale: { x: fb.scale[0], y: fb.scale[1], z: fb.scale[2] },
      disable: false,
      materialOverride: fb.materialOverride,
      deformGroup: fb.deformGroup
    });
  }
  for (const pr of ir.props || []) {
    const p = ensurePart(pr.partPath, pr.partOrigin, pr.filePath);
    pushIndexed(p.props, pr);
  }
  for (const tr of ir.triggers || []) {
    const p = ensurePart(tr.partPath, tr.partOrigin, tr.filePath);
    pushIndexed(p.triggers, tr);
  }
  for (const link of ir.triggerEventLinks || []) {
    const p = ensurePart(link.partPath, link.partOrigin, link.filePath);
    pushIndexed(p.triggerEventLinks, link);
  }
  for (const act of ir.actionsEnabledRows || []) {
    const p = ensurePart(act.partPath, act.partOrigin, act.filePath);
    pushIndexed(p.actionsEnabled, act);
  }
  for (const cam of ir.cameras?.onboard || []) {
    const p = ensurePart(cam.partPath, cam.partOrigin, cam.filePath);
    pushIndexed(p.camerasInternal, cam);
  }
  for (const cp of ir.couplers || []) {
    const p = ensurePart(cp.partPath, cp.partOrigin, cp.filePath);
    pushIndexed(p.couplers, cp);
  }
  if (ir.refNodes && ir.refNodes.partPath) {
    const p = ensurePart(ir.refNodes.partPath, ir.refNodes.partOrigin, ir.refNodes.filePath);
    p.refNodes = { 0: ir.refNodes };
  }
  if (ir.glowMap && Object.keys(ir.glowMap).length > 0) {
    const rootKey = Object.keys(composite)[0];
    if (rootKey && composite[rootKey]) {
      composite[rootKey].glowMap = { ...ir.glowMap };
    }
  }
  for (const mr of ir.mirrors || []) {
    const p = ensurePart(mr.partPath, mr.partOrigin, mr.filePath);
    pushIndexed(p.mirrors, mr);
  }
  for (const h of ir.hydros || []) {
    const p = ensurePart(h.partPath, h.partOrigin, h.filePath);
    pushIndexed(p.hydros, h);
  }
  for (const tb of ir.torsionbars || []) {
    const p = ensurePart(tb.partPath, tb.partOrigin, tb.filePath);
    pushIndexed(p.torsionbars, tb);
  }
  for (const sn of ir.slidenodes || []) {
    const p = ensurePart(sn.partPath, sn.partOrigin, sn.filePath);
    pushIndexed(p.slidenodes, sn);
  }
  for (const dev of ir.powertrain?.devices || []) {
    const p = ensurePart(dev.partPath, dev.partOrigin, dev.filePath);
    pushIndexed(p.powertrain, dev);
    if (dev.name && dev.spec) p[dev.name] = dev.spec;
  }
  for (const w of ir.wheels || []) {
    const p = ensurePart(w.partPath, w.partOrigin, w.filePath);
    const sec = w.wheelSection || 'pressureWheels';
    if (!p[sec]) p[sec] = {};
    pushIndexed(p[sec], w);
  }

  Object.defineProperty(composite, '__ir', {
    value: ir,
    enumerable: false,
    configurable: true
  });
  Object.defineProperty(composite, '__mergedDicts', {
    value: {
      options: ir.options || {},
      energyStorage: ir.energyStorage || {}
    },
    enumerable: false,
    configurable: true
  });
  Object.defineProperty(composite, '__modifierLeaks', {
    value: [],
    enumerable: false,
    configurable: true
  });

  return composite;
}
