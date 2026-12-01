/*
  3D Visualizers for JBeam Structures (Compatibility Facade)
  Re-exports pure JBeam domain helpers (domain/jbeam/*) and Three.js visualizers (visualizers/*).
*/

import {
  BEAM_TYPE_COLORS,
  SELECTION_COLOR,
  HOVER_COLOR,
  NODE_DEFAULT_COLOR,
  NODE_FIXED_COLOR
} from '../../domain/jbeam/constants.js';
import {
  extractNodeCoords,
  resolveBaseNodeType,
  resolveNodeType,
  resolveSurfaceType,
  countVehicleElementTypes,
  normalizeBeamType
} from '../../domain/jbeam/elementUtils.js';
import {
  calculateNodeMassStats,
  calculateBeamStiffnessStats,
  calculateBeamDeformStats,
  calculateBeamStrengthStats,
  computeConnectedTopology
} from '../../domain/jbeam/statsAndTopology.js';

import {
  buildNodesGroup,
  buildNodeLabelsGroup
} from './visualizers/nodeVisualizer.js';
import {
  generateDashDotPositions,
  buildBeamsGroup
} from './visualizers/beamVisualizer.js';
import {
  buildTrianglesGroup
} from './visualizers/surfaceVisualizer.js';
import {
  buildEnvironmentGroup,
  buildFrontIndicatorGroup,
  buildCodeHoverGroup,
  buildMountingJointsGroup
} from './visualizers/overlayVisualizer.js';

export {
  BEAM_TYPE_COLORS,
  SELECTION_COLOR,
  HOVER_COLOR,
  NODE_DEFAULT_COLOR,
  NODE_FIXED_COLOR,
  extractNodeCoords,
  resolveBaseNodeType,
  resolveNodeType,
  resolveSurfaceType,
  countVehicleElementTypes,
  normalizeBeamType,
  calculateNodeMassStats,
  calculateBeamStiffnessStats,
  calculateBeamDeformStats,
  calculateBeamStrengthStats,
  computeConnectedTopology,
  buildNodesGroup,
  buildNodeLabelsGroup,
  generateDashDotPositions,
  buildBeamsGroup,
  buildTrianglesGroup,
  buildEnvironmentGroup,
  buildFrontIndicatorGroup,
  buildCodeHoverGroup,
  buildMountingJointsGroup
};

export default {
  BEAM_TYPE_COLORS,
  normalizeBeamType,
  SELECTION_COLOR,
  HOVER_COLOR,
  NODE_DEFAULT_COLOR,
  NODE_FIXED_COLOR,
  buildNodesGroup,
  buildNodeLabelsGroup,
  buildBeamsGroup,
  buildTrianglesGroup,
  computeConnectedTopology,
  buildMountingJointsGroup,
  buildCodeHoverGroup,
  buildEnvironmentGroup,
  buildFrontIndicatorGroup,
  calculateBeamStrengthStats
};
