/**
 * System Generators & Catalogs (triggers2, modular slots2 light bulbs, occupants)
 * Builds JBeam snippets and parameter presets for interactive vehicle systems.
 */

const A = (id, label) => ({ id, label });

export const TRIGGER_ACTIONS = [
  {
    group: 'Lights',
    actions: [
      A('common:toggle_headlights', 'Headlights'),
      A('common:highbeam', 'High beam'),
      A('common:toggle_foglights', 'Fog lights'),
      A('common:toggle_left_signal', 'Left signal'),
      A('common:toggle_right_signal', 'Right signal'),
      A('common:toggle_hazard_signal', 'Hazard lights'),
      A('common:toggle_lightbar_signal', 'Lightbar'),
      A('common:toggleLightbarMode', 'Lightbar mode'),
      A('common:toggle_underglow', 'Underglow'),
      A('toggle_lowbeam', 'Low beam (generic)'),
      A('toggle_highbeam', 'High beam (generic)')
    ]
  },
  {
    group: 'Ignition & horn',
    actions: [
      A('common:activateStarterMotor', 'Starter motor'),
      A('common:setIgnitionLevel3Momentary', 'Key to start (momentary)'),
      A('common:setIgnitionLevel0', 'Ignition off'),
      A('common:setIgnitionLevel1', 'Ignition accessory'),
      A('common:setIgnitionLevel2', 'Ignition on'),
      A('common:setIgnitionLevel3', 'Ignition start'),
      A('common:horn', 'Horn'),
      A('common:enterSeat', 'Enter seat')
    ]
  },
  {
    group: 'Brakes',
    actions: [
      A('common:parkingbrake_toggle', 'Parking brake (toggle)'),
      A('common:parkingbrake', 'Parking brake (hold)'),
      A('common:parkingbrake_temporary', 'Parking brake (hydraulic handbrake)'),
      A('parkingBrake_on', 'Parking brake pedal: on'),
      A('parkingBrake_off', 'Parking brake pedal: release'),
      A('common:toggleTransbrake', 'Transbrake'),
      A('common:toggleLineLock', 'Line lock')
    ]
  },
  {
    group: 'Gearbox',
    actions: [
      A('common:shiftUp', 'Shift up'),
      A('common:shiftDown', 'Shift down'),
      A('common:gearN', 'Neutral'),
      A('common:gearR', 'Reverse'),
      A('common:gear1', 'Gear 1'),
      A('common:gear2', 'Gear 2'),
      A('common:gear3', 'Gear 3'),
      A('common:gear4', 'Gear 4'),
      A('common:gear5', 'Gear 5'),
      A('common:gear6', 'Gear 6'),
      A('common:toggleShifterMode', 'Shifter mode')
    ]
  },
  {
    group: 'Doors & openables',
    actions: [
      A('door_FL', 'Door FL'),
      A('door_FR', 'Door FR'),
      A('door_RL', 'Door RL'),
      A('door_RR', 'Door RR'),
      A('door_L', 'Door L'),
      A('door_R', 'Door R'),
      A('door_rear', 'Rear door'),
      A('sidedoor', 'Side door'),
      A('hoodCatch', 'Hood catch (outside)'),
      A('hoodRelease', 'Hood release (inside)'),
      A('trunk', 'Trunk'),
      A('decklid', 'Decklid'),
      A('hatch', 'Hatch'),
      A('tailgate', 'Tailgate'),
      A('tailgateCatch', 'Tailgate catch'),
      A('tailgateRelease', 'Tailgate release'),
      A('roofbox', 'Roof box')
    ]
  },
  {
    group: 'Drivetrain',
    actions: [
      A('toggleFrontDiff', 'Front diff lock'),
      A('toggleRearDiff', 'Rear diff lock'),
      A('toggleInteraxleDiff', 'Centre diff lock'),
      A('toggleRangebox', 'Range box'),
      A('toggleTransfercase', 'Transfer case'),
      A('toggleCompressionBrake', 'Compression brake')
    ]
  },
  {
    group: 'Police & Hydraulics',
    actions: [
      A('toggle_lightbar', 'Lightbar'),
      A('toggle_siren', 'Siren'),
      A('toggle_lightbar_siren', 'Lightbar and siren'),
      A('toggle_beacon', 'Beacon'),
      A('hydraulics_jump_full', 'Hop all'),
      A('hydraulics_raise_full', 'Raise all'),
      A('hydraulics_lower_full', 'Lower all')
    ]
  }
];

export const LIGHT_ROLES = [
  {
    id: 'low',
    label: 'Low beam',
    bulb: 'headlightBulb_halogen_55W',
    electric: 'lowhighbeam',
    token: 'headlight_low',
    desc: 'lowbeam headlight',
    rot: { x: 0, y: 0, z: 180 },
    pattern: true
  },
  {
    id: 'high',
    label: 'High beam',
    bulb: 'headlightBulb_halogen_60W',
    electric: 'highbeam',
    token: 'headlight_high',
    desc: 'highbeam headlight',
    rot: { x: 0, y: 0, z: 180 },
    pattern: true
  },
  {
    id: 'signalF',
    label: 'Front signal',
    bulb: 'incandescent_amber_21W',
    electric: 'signal_L',
    token: 'signal_F',
    desc: 'front signal',
    rot: { x: 0, y: 0, z: 150 }
  },
  {
    id: 'tail',
    label: 'Tail / brake',
    bulb: 'incandescent_red_21W',
    electric: 'brakelights',
    token: 'taillight',
    desc: 'taillight',
    rot: { x: 0, y: 0, z: 20 }
  },
  {
    id: 'signalR',
    label: 'Rear signal',
    bulb: 'incandescent_red_21W',
    electric: 'signal_L',
    token: 'signal_R',
    desc: 'rear signal',
    rot: { x: 0, y: 0, z: 20 }
  },
  {
    id: 'reverse',
    label: 'Reverse',
    bulb: 'incandescent_white_21W',
    electric: 'reverse',
    token: 'reverse',
    desc: 'reverse light',
    rot: { x: 0, y: 0, z: 0 }
  },
  {
    id: 'fog',
    label: 'Fog',
    bulb: 'incandescent_white_55W',
    electric: 'fog',
    token: 'foglight',
    desc: 'fog light',
    rot: { x: 0, y: 0, z: 180 }
  },
  {
    id: 'markerF',
    label: 'Marker front',
    bulb: 'incandescent_amber_5W',
    electric: 'lowhighbeam',
    token: 'marker_F',
    desc: 'front side marker',
    rot: { x: 0, y: 0, z: -270 },
    small: true
  },
  {
    id: 'markerR',
    label: 'Marker rear',
    bulb: 'incandescent_red_5W',
    electric: 'lowhighbeam',
    token: 'marker_R',
    desc: 'rear side marker',
    rot: { x: 0, y: 0, z: -270 },
    small: true
  },
  {
    id: 'plate',
    label: 'Plate',
    bulb: 'incandescent_white_5W',
    electric: 'lowhighbeam',
    token: 'licenseplate',
    desc: 'license plate light',
    rot: { x: 100, y: 0, z: 0 },
    small: true,
    centre: true
  },
  {
    id: 'interior',
    label: 'Interior',
    bulb: 'incandescent_white_5W',
    electric: 'lowhighbeam',
    token: 'interior',
    desc: 'interior light',
    rot: { x: 90, y: 0, z: 0 },
    small: true,
    centre: true
  },
  {
    id: 'trunk',
    label: 'Trunk',
    bulb: 'incandescent_white_5W',
    electric: 'lowhighbeam',
    token: 'trunk',
    desc: 'trunk light',
    rot: { x: 90, y: 0, z: 0 },
    small: true,
    centre: true
  }
];

export const COMMON_ELECTRICS = [
  'lowhighbeam',
  'lowbeam',
  'highbeam',
  'brakelights',
  'reverse',
  'fog',
  'signal_L',
  'signal_R',
  'hazard',
  'parkingbrake',
  'lightbar'
];

export const BULB_TYPES = [
  { id: 'headlightBulb_halogen_55W', use: 'Low beam' },
  { id: 'headlightBulb_halogen_60W', use: 'High beam' },
  { id: 'incandescent_amber_21W', use: 'Front signal' },
  { id: 'incandescent_red_21W', use: 'Brake / tail / rear signal' },
  { id: 'incandescent_white_21W', use: 'Reverse' },
  { id: 'incandescent_amber_5W', use: 'Front side marker' },
  { id: 'incandescent_red_5W', use: 'Rear side marker' },
  { id: 'incandescent_white_5W', use: 'Plate / trunk / cabin' },
  { id: 'incandescent_white_55W', use: 'Fog light' }
];

function fmtNum(n, decimals = 3) {
  if (n === Infinity) return '"FLT_MAX"';
  if (n === -Infinity) return '"MINUS_FLT_MAX"';
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  let s = n.toFixed(decimals);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}

const n3 = (v, d = 3) => `{"x":${fmtNum(v.x, d)}, "y":${fmtNum(v.y, d)}, "z":${fmtNum(v.z, d)}}`;

// ------------------------------------------------------------------------------------------
// triggers2 & legacy triggers
// ------------------------------------------------------------------------------------------

export function triggerRow(t) {
  const size = t.type === 'sphere' ? fmtNum(t.size.x, 4) : n3(t.size, 4);
  const opts = [`"baseTranslationGlobal":${n3(t.pos, 4)}`];
  if (t.mesh) opts.push(`"mesh":${JSON.stringify(t.mesh)}`);
  else opts.push(`"color":${JSON.stringify(t.color ?? [1, 0.5, 0, 1])}`);
  const z = '{"x":0, "y":0, "z":0}';
  return `[${JSON.stringify(t.id)}, ${JSON.stringify(t.idRef)}, ${JSON.stringify(t.idX)}, ${JSON.stringify(t.idY)}, ${JSON.stringify(t.type)}, ${size}, ${z}, ${z}, ${z}, ${z}, {${opts.join(', ')}}]`;
}

export function triggerLinkRows(t) {
  const out = [];
  if (t.action) out.push(`[${JSON.stringify(t.id)}, "action0", ${JSON.stringify(t.action)}]`);
  if (t.action2) out.push(`[${JSON.stringify(t.id)}, "action2", ${JSON.stringify(t.action2)}]`);
  return out;
}

export function legacyTriggerRow(t) {
  const r = triggerRow(t);
  const head = `[${JSON.stringify(t.id)}, `;
  return head + `${JSON.stringify(t.label || t.id)}, ` + r.slice(head.length);
}

export function legacyLinkRow(id, event) {
  return `[${JSON.stringify(id)}, "action0", ${JSON.stringify(event)}]`;
}

export function legacyEventRow(id, title, onDown) {
  return `[${JSON.stringify(id)}, ${JSON.stringify(title)}, ${JSON.stringify(title)}, {"onDown":${JSON.stringify(onDown)}}]`;
}

export function needsActionsEnabled(action) {
  return Boolean(action) && !action.startsWith('common:');
}

// ------------------------------------------------------------------------------------------
// modular slots2 bulbs
// ------------------------------------------------------------------------------------------

export function bulbSlotRow(b) {
  const extra = Object.entries(b.extra ?? {})
    .map(
      ([k, v]) =>
        `\n    ${JSON.stringify(k)}:${typeof v === 'number' ? fmtNum(v, 4) : JSON.stringify(v)},`
    )
    .join('');
  return (
    `[${JSON.stringify(b.slotName)}, [${JSON.stringify(b.bulb)}], [], ${JSON.stringify(b.bulb)}, ${JSON.stringify(b.description)},` +
    `\n  {` +
    `\n    "coreSlot":true,` +
    `\n    "variables":{` +
    `\n      "$electric":${JSON.stringify(b.electric)},` +
    `\n      "$nodeRef":${JSON.stringify(b.nodeRef)}, "$nodeX":${JSON.stringify(b.nodeX)}, "$nodeY":${JSON.stringify(b.nodeY)},` +
    `\n      "$deformGroup":${JSON.stringify(b.deformGroup)},` +
    `\n      "$posX":${fmtNum(b.pos.x, 4)}, "$posY":${fmtNum(b.pos.y, 4)}, "$posZ":${fmtNum(b.pos.z, 4)},` +
    `\n      "$rotX":${fmtNum(b.rot.x, 2)}, "$rotY":${fmtNum(b.rot.y, 2)}, "$rotZ":${fmtNum(b.rot.z, 2)},` +
    `\n      "$shadowEnable":${b.shadow ? 1 : 0}${extra ? ',' + extra.slice(0, -1) : ''}` +
    `\n    }` +
    `\n  }]`
  );
}

export function bulbDirection(rotX, rotZ) {
  const z = (rotZ * Math.PI) / 180;
  const x = (rotX * Math.PI) / 180;
  const hx = Math.sin(z),
    hy = Math.cos(z);
  return { x: hx, y: hy * Math.cos(x), z: -hy * Math.sin(x) };
}

export const BULB_ROT_PRESETS = [
  { label: 'Forward (headlight)', rot: { x: 0, y: 0, z: 180 } },
  { label: 'Rearward (tail/brake/reverse)', rot: { x: 0, y: 0, z: 0 } },
  { label: 'Down (dome / trunk / footwell)', rot: { x: 90, y: 0, z: 0 } },
  { label: 'Left side marker (+X)', rot: { x: 0, y: 0, z: -270 } },
  { label: 'Right side marker (-X)', rot: { x: 0, y: 0, z: -90 } },
  { label: 'Front corner left', rot: { x: 0, y: 0, z: 150 } },
  { label: 'Front corner right', rot: { x: 0, y: 0, z: 210 } },
  { label: 'Rear corner left', rot: { x: 0, y: 0, z: 20 } },
  { label: 'Rear corner right', rot: { x: 0, y: 0, z: 340 } },
  { label: 'Plate light above plate', rot: { x: 100, y: 0, z: 0 } },
  { label: 'Plate light below plate', rot: { x: -100, y: 0, z: 0 } }
];

// ------------------------------------------------------------------------------------------
// occupants (0.40 seat_occupant / occupant_generic)
// ------------------------------------------------------------------------------------------

export function occupantSlotRow(o) {
  const a = o.attach;
  return (
    `[${JSON.stringify(o.slotName)}, ["seat_occupant"], [], "occupant_generic", ${JSON.stringify(o.description)}, {` +
    `\n  "coreSlot":true,` +
    `\n  "nodeMove":${n3(o.nodeMove, 3)},` +
    `\n  "nodeRotate1":{"x":${fmtNum(o.recline, 2)}, "y":0, "z":0},` +
    `\n  "variables": {` +
    `\n    "$seatID": ${JSON.stringify(o.seatID)},` +
    (o.highlightMesh ? `\n    "$TriggerHighlightMesh": ${JSON.stringify(o.highlightMesh)},` : '') +
    `\n    "$occupant_camPitch": ${fmtNum(-o.recline, 2)},` +
    `\n    "$occupantDragCoef": ${fmtNum(o.dragCoef, 2)},` +
    `\n    "$seatAttachmentStrength": "FLT_MAX",` +
    `\n    "$occupant_attachnodeFL": ${JSON.stringify(a.FL)},` +
    `\n    "$occupant_attachnodeFR": ${JSON.stringify(a.FR)},` +
    `\n    "$occupant_attachnodeRL": ${JSON.stringify(a.RL)},` +
    `\n    "$occupant_attachnodeRR": ${JSON.stringify(a.RR)},` +
    `\n    "$occupant_attachnodeTL": ${JSON.stringify(a.TL)},` +
    `\n    "$occupant_attachnodeTR": ${JSON.stringify(a.TR)},` +
    `\n    "$occupant_attachnodeRigifier": ${JSON.stringify(o.rigidifier)}` +
    (o.noSelfCol ? `,\n    "$occupant_Node2SelfCol": "$=false"` : '') +
    `\n  }` +
    `\n}]`
  );
}

export function rigidifierPosition(nodes) {
  const avg = (...pts) => ({
    x: pts.reduce((s, q) => s + q.x, 0) / pts.length,
    y: pts.reduce((s, q) => s + q.y, 0) / pts.length,
    z: pts.reduce((s, q) => s + q.z, 0) / pts.length
  });
  const rear = avg(nodes.RL, nodes.RR);
  const top = avg(nodes.TL, nodes.TR);
  const front = avg(nodes.FL, nodes.FR);
  const p = {
    x: rear.x + (top.x - rear.x) * 0.75,
    y: rear.y + (top.y - rear.y) * 0.75,
    z: rear.z + (top.z - rear.z) * 0.75
  };
  let dx = rear.x - front.x;
  let dy = rear.y - front.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l;
  dy /= l;
  return { x: p.x + dx * 0.45, y: p.y + dy * 0.45, z: p.z };
}

export function rigidifierBeams(rig, attach) {
  return [
    '{"beamPrecompression":1, "beamType":"|NORMAL", "beamLongBound":1.0, "beamShortBound":1.0}',
    '{"beamSpring":400000,"beamDamp":300}',
    '{"beamDeform":20000,"beamStrength":"FLT_MAX"}',
    '{"deformLimitExpansion":1.2}',
    `[${JSON.stringify(rig)}, ${JSON.stringify(attach.RL)}]`,
    `[${JSON.stringify(rig)}, ${JSON.stringify(attach.RR)}]`,
    `[${JSON.stringify(rig)}, ${JSON.stringify(attach.TL)}]`,
    `[${JSON.stringify(rig)}, ${JSON.stringify(attach.TR)}]`,
    '{"deformLimitExpansion":""}'
  ];
}
