/**
 * Pure JBeam domain constants (independent of React, Three.js, and Monaco).
 */

export const JBEAM_LANGUAGE_ID = 'jbeam';

export const BEAM_TYPE_COLORS = {
  '|NORMAL': 0x34d399, // Emerald Mint (structural skeleton / normal beams)
  '|SUPPORT': 0xfbbf24, // Warm Amber Gold (anti-inversion support lattice)
  '|HYDRO': 0x38bdf8, // Sky Blue (steering & suspension actuators)
  '|BOUNDED': 0xc084fc, // Soft Violet (bumpstops & travel limiters)
  '|ANISOTROPIC': 0xf97316, // Tangerine Orange (directional stiffness)
  '|PRESSURED': 0x818cf8, // Periwinkle Indigo (pneumatic cells & airbags)
  '|LBEAM': 0x94a3b8, // Cool Slate (limit beams)
  '|TIRESIDE': 0xa3e635, // Chartreuse Lime (tire carcass sidewalls)
  '|BROKEN': 0xf43f5e, // Rose Red (broken beams)
  '|VIRTUAL': 0xe879f9, // Orchid Pink (cross-part linkages)
  DEFAULT: 0x34d399
};

export const SELECTION_COLOR = 0xfef08a; // Crisp Soft Yellow
export const HOVER_COLOR = 0x22d3ee; // Bright Cyan
export const NODE_DEFAULT_COLOR = 0xf1f5f9; // Crisp Ice White
export const NODE_FIXED_COLOR = 0xef4444; // Alert Crimson

export const BEAM_PRESETS = {
  standard: {
    id: 'standard',
    label: 'Standard Chassis (2MN/m)',
    properties: { beamSpring: 2001000, beamDamp: 200, beamDeform: 35000, beamStrength: 150000 }
  },
  rigid: {
    id: 'rigid',
    label: 'Rigid Structural (8MN/m)',
    properties: { beamSpring: 8001000, beamDamp: 800, beamDeform: 80000, beamStrength: 'FLT_MAX' }
  },
  support: {
    id: 'support',
    label: 'Support Anti-Inversion',
    properties: { beamPrecompression: 0.95, beamType: '|SUPPORT', beamLongBound: 1 }
  },
  light: {
    id: 'light',
    label: 'Light Body Panel (800kN/m)',
    properties: { beamSpring: 801000, beamDamp: 80, beamDeform: 15000, beamStrength: 80000 }
  },
  mount_hinge: {
    id: 'mount_hinge',
    label: 'Mount: Hinge / Pivot (1.5MN)',
    properties: {
      beamSpring: 1501000,
      beamDamp: 150,
      beamDeform: 28000,
      beamStrength: 65000,
      optional: true
    }
  },
  mount_bolt: {
    id: 'mount_bolt',
    label: 'Mount: Rigid Bolt (3.5MN)',
    properties: {
      beamSpring: 3501000,
      beamDamp: 250,
      beamDeform: 45000,
      beamStrength: 95000,
      optional: true
    }
  },
  mount_latch: {
    id: 'mount_latch',
    label: 'Mount: Breakable Latch (0.8MN)',
    properties: {
      beamSpring: 801000,
      beamDamp: 100,
      beamDeform: 12000,
      beamStrength: 25000,
      optional: true
    }
  },
  inherit: {
    id: 'inherit',
    label: 'Default (Inherit)',
    properties: {}
  }
};

export const NODE_PRESETS = {
  inherit: { id: 'inherit', label: 'Default (Inherit)', properties: {} },
  light: {
    id: 'light',
    label: 'Light Panel (1.5 kg)',
    properties: { nodeWeight: 1.5, collision: true, selfCollision: true }
  },
  chassis: {
    id: 'chassis',
    label: 'Chassis (5.0 kg)',
    properties: { nodeWeight: 5.0, collision: true, selfCollision: true }
  },
  heavy: {
    id: 'heavy',
    label: 'Heavy Frame (12 kg)',
    properties: { nodeWeight: 12.0, collision: true, selfCollision: true }
  },
  anchor: {
    id: 'anchor',
    label: 'Non-Collidable (2 kg)',
    properties: { nodeWeight: 2.0, collision: false, selfCollision: false }
  }
};

export const SURFACE_PRESETS = {
  inherit: { id: 'inherit', label: 'Default (Inherit)', properties: {} },
  standard: { id: 'standard', label: 'Standard (dragCoef 8)', properties: { dragCoef: 8 } },
  aero: { id: 'aero', label: 'Aero Body (dragCoef 10)', properties: { dragCoef: 10 } },
  noncol: { id: 'noncol', label: 'Non-Collidable', properties: { dragCoef: 0 } }
};
