/**
 * Viewport background presets and grid snap constants.
 */

export const VIEWPORT_BG_PRESETS = {
  editorGray: {
    id: 'editorGray',
    label: 'Editor Gray',
    hex: '#1e2127',
    threeColor: 0x1e2127,
    description: 'Matches the main editor dark gray theme (Default)'
  },
  themeCharcoal: {
    id: 'themeCharcoal',
    label: 'Charcoal',
    hex: '#1a1a1a',
    threeColor: 0x1a1a1a,
    description: 'Matches the main UI panels and sidebar background'
  },
  blenderSlate: {
    id: 'blenderSlate',
    label: 'CAD Slate',
    hex: '#282c34',
    threeColor: 0x282c34,
    description: 'Blender & CAD style neutral gray'
  },
  deepBlack: {
    id: 'deepBlack',
    label: 'Pitch Black',
    hex: '#0d0e11',
    threeColor: 0x0d0e11,
    description: 'High-contrast OLED pitch black'
  }
};

export const GRID_SNAP_STEPS = [0.05, 0.1, 0.25, 0.5, 0];
