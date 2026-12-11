/**
 * Pure JBeam domain constants (independent of React, Three.js, and Monaco).
 */

export const JBEAM_LANGUAGE_ID = 'jbeam';

export const BEAM_TYPE_COLORS = {
  '|NORMAL': 0x22c55e, // Vivid Spring Green (structural skeleton / normal beams)
  '|SUPPORT': 0xfbbf24, // Radiant Sun Gold (anti-inversion support lattice)
  '|HYDRO': 0x00e5ff, // Electric Sky Cyan (steering & suspension actuators)
  '|BOUNDED': 0xd946ef, // Electric Magenta / Fuchsia (bumpstops & travel limiters)
  '|ANISOTROPIC': 0xff6b00, // Vibrant Flame Orange (directional stiffness & tire compliance)
  '|PRESSURED': 0x818cf8, // Radiant Indigo (pneumatic cells & airbags)
  '|LBEAM': 0x94a3b8, // Slate Gray (limit beams)
  '|TIRESIDE': 0x84cc16, // Lime (tire carcass sidewalls)
  '|BROKEN': 0xef4444, // Deep Red
  '|VIRTUAL': 0xc084fc, // Bright Orchid Purple (cross-part chassis linkages)
  DEFAULT: 0x22c55e
};

export const SELECTION_COLOR = 0xffeb3b; // Bright yellow
export const HOVER_COLOR = 0x00e5ff; // Cyan
export const NODE_DEFAULT_COLOR = 0xf8fafc; // Clean Diamond White / Platinum
export const NODE_FIXED_COLOR = 0xff5252; // Red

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
