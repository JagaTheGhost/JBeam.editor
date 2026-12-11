/**
 * Automated Test Suite: Suspension Physics (TorsionBars, Rails, SlideNodes, Kinematics)
 */

import assert from 'assert';
import * as THREE from 'three';
import {
  extractTorsionBars,
  extractRailsAndSlideNodes
} from '../src/features/jbeam/suspensionPhysicsParser.js';
import {
  buildTorsionBarsGroup,
  buildSlideNodesGroup,
  KINEMATIC_COLORS
} from '../src/features/viewport/suspensionVisualizer.js';
import { validateJBeamDocument } from '../src/features/jbeam/jbeamValidator.js';
import { extractMechanisms } from '../src/features/jbeam/mechanismParser.js';
import { buildMechanismsGroup } from '../src/features/viewport/mechanismVisualizer.js';
import { buildBeamsGroup, buildNodesGroup } from '../src/features/viewport/visualizers.js';
import { extractCompletionSymbols } from '../src/features/jbeam/completionProvider.js';
import { DEFAULT_APP_SETTINGS, loadAppSettings } from '../src/utils/appSettings.js';

export function runSuspensionPhysicsTests() {
  console.log(
    '\n--- Running Suspension Physics Tests (TorsionBars, Rails, SlideNodes, Kinematics) ---'
  );

  // --------------------------------------------------------------------------
  // Test 1: TorsionBars Table Extraction (Array & Object formats)
  // --------------------------------------------------------------------------
  {
    const partWithArrayTb = {
      name: 'suspension_R',
      torsionbars: [
        ['id1:', 'id2:', 'id3:', 'id4:'],
        { spring: 250000, damp: 25, deform: 8000, strength: 40000 },
        ['arbr2r', 'arbr1r', 'arbr1l', 'arbr2l', { name: 'rear_swaybar', breakGroup: 'swaybar_R' }]
      ]
    };

    const extracted = extractTorsionBars(partWithArrayTb);
    assert.strictEqual(extracted.length, 1, 'Should extract 1 torsionbar from array table');
    const tb = extracted[0];
    assert.strictEqual(tb.id1, 'arbr2r', 'Arm 1 tip should be arbr2r');
    assert.strictEqual(tb.id2, 'arbr1r', 'Pivot 1 should be arbr1r');
    assert.strictEqual(tb.id3, 'arbr1l', 'Pivot 2 should be arbr1l');
    assert.strictEqual(tb.id4, 'arbr2l', 'Arm 2 tip should be arbr2l');
    assert.strictEqual(tb.spring, 250000, 'Spring rate should inherit from active options');
    assert.strictEqual(tb.damp, 25, 'Damping should inherit from active options');
    assert.strictEqual(tb.name, 'rear_swaybar', 'Inline name should be respected');
    assert.strictEqual(tb.breakGroup, 'swaybar_R', 'Inline breakGroup should be captured');

    console.log('✓ Test 1: TorsionBars table extraction passed.');
  }

  // --------------------------------------------------------------------------
  // Test 2: Rails and SlideNodes Parsing
  // --------------------------------------------------------------------------
  {
    const partWithRails = {
      name: 'steering_assembly',
      rails: {
        steeringrack: {
          'links:': ['fh6r', 'fh6l'],
          looped: false,
          capped: true
        }
      },
      slidenodes: [
        ['id:', 'railName', 'attached', 'fixToRail', 'tolerance', 'spring', 'strength'],
        ['fx5r', 'steeringrack', true, true, 0.002, 14000000, 'FLT_MAX'],
        ['fx5l', 'steeringrack', true, true, 0.002, 14000000, 'FLT_MAX']
      ]
    };

    const { rails, slideNodes } = extractRailsAndSlideNodes(partWithRails);
    assert.ok(rails.steeringrack, 'Should parse steeringrack rail');
    assert.strictEqual(rails.steeringrack.links.length, 2, 'Rail should have 2 links');
    assert.strictEqual(rails.steeringrack.capped, true, 'Rail should be capped');

    assert.strictEqual(slideNodes.length, 2, 'Should extract 2 slidenodes');
    assert.strictEqual(slideNodes[0].id, 'fx5r', 'First slidenode ID should be fx5r');
    assert.strictEqual(
      slideNodes[0].railName,
      'steeringrack',
      'First slidenode railName should match'
    );
    assert.strictEqual(slideNodes[0].spring, 14000000, 'Spring stiffness should be 14,000,000');
    assert.strictEqual(slideNodes[0].tolerance, 0.002, 'Tolerance should be 0.002');

    console.log('✓ Test 2: Rails and SlideNodes extraction passed.');
  }

  // --------------------------------------------------------------------------
  // Test 3: Three.js 3D Scene Group Construction
  // --------------------------------------------------------------------------
  {
    const nodes = {
      arbr2r: [-0.65, 1.5, 0.45],
      arbr1r: [-0.4, 1.4, 0.45],
      arbr1l: [0.4, 1.4, 0.45],
      arbr2l: [0.65, 1.5, 0.45],
      r1: [-0.3, 0.5, 0.4],
      r2: [0.3, 0.5, 0.4],
      sn1: [0.0, 0.5, 0.4]
    };

    const tbars = [
      {
        id1: 'arbr2r',
        id2: 'arbr1r',
        id3: 'arbr1l',
        id4: 'arbr2l',
        spring: 350000,
        name: 'test_swaybar'
      }
    ];

    const tbGroup = buildTorsionBarsGroup(tbars, nodes, { showLabels: false });
    assert.ok(tbGroup instanceof THREE.Group, 'Should construct Three.js group for torsionbars');
    assert.ok(
      tbGroup.children.length >= 6,
      'Should contain cylinder axis, double torque arcs, 3D lever arms, end-joints, and clamp bushings'
    );

    const cylinders = tbGroup.children.filter((c) => c.geometry instanceof THREE.CylinderGeometry);
    assert.ok(
      cylinders.length >= 5,
      'Group must include central cylinder, 3D tubular lever arms, and bushing collars'
    );
    assert.strictEqual(
      cylinders[0].userData.type,
      'torsionbar',
      'Mesh userData should identify as torsionbar'
    );
    assert.strictEqual(
      KINEMATIC_COLORS.TORSIONBAR_AXIS,
      0x2dd4bf,
      'Torsionbar color should be Teal-Mint (distinct from |NORMAL green)'
    );

    const rails = {
      test_rail: { links: ['r1', 'r2'], looped: false, capped: true }
    };
    const slideNodes = [{ id: 'sn1', railName: 'test_rail', tolerance: 0.01, spring: 500000 }];

    const snGroup = buildSlideNodesGroup(rails, slideNodes, nodes);
    assert.ok(
      snGroup instanceof THREE.Group,
      'Should construct Three.js group for rails & slidenodes'
    );
    const tubeMesh = snGroup.children.find((c) => c.geometry instanceof THREE.TubeGeometry);
    assert.ok(tubeMesh, 'Group must include guide rail tube');
    assert.strictEqual(tubeMesh.userData.type, 'rail', 'UserData must tag as rail');
    assert.strictEqual(
      KINEMATIC_COLORS.RAIL_PATH,
      0x3b82f6,
      'Rail color should be Royal Cobalt (distinct from |HYDRO cyan)'
    );

    const carriageMesh = snGroup.children.find(
      (c) => c.userData?.type === 'slidenode' && c.geometry instanceof THREE.CylinderGeometry
    );
    assert.ok(carriageMesh, 'Group must include rail-aligned slidenode carriage sleeve');
    assert.ok(carriageMesh.userData.rail, 'SlideNode userData should link its parent rail');
    const directionCones = snGroup.children.filter(
      (c) => c.userData?.type === 'slidenode' && c.geometry instanceof THREE.ConeGeometry
    );
    assert.strictEqual(
      directionCones.length,
      2,
      'SlideNode carriage should include 2 opposing directional cones'
    );

    // Verify independent showRails / showSlideNodes filtering
    const railsOnlyGroup = buildSlideNodesGroup(rails, slideNodes, nodes, {
      showRails: true,
      showSlideNodes: false
    });
    assert.ok(
      railsOnlyGroup.children.some((c) => c.userData?.type === 'rail'),
      'Rails-only filter must render rails'
    );
    assert.ok(
      !railsOnlyGroup.children.some((c) => c.userData?.type === 'slidenode'),
      'Rails-only filter must hide slidenodes'
    );

    const slidesOnlyGroup = buildSlideNodesGroup(rails, slideNodes, nodes, {
      showRails: false,
      showSlideNodes: true
    });
    assert.ok(
      !slidesOnlyGroup.children.some((c) => c.userData?.type === 'rail'),
      'SlideNodes-only filter must hide rails'
    );
    assert.ok(
      slidesOnlyGroup.children.some((c) => c.userData?.type === 'slidenode'),
      'SlideNodes-only filter must still render slidenodes'
    );

    console.log('✓ Test 4: Three.js 3D scene construction passed.');
  }

  // --------------------------------------------------------------------------
  // Test 4: Structural Diagnostics Detection
  // --------------------------------------------------------------------------
  {
    const jbeamText = `
    {
      "bad_suspension": {
        "nodes": [
          ["id", "posX", "posY", "posZ"],
          ["a1", 0.5, 1.0, 0.3],
          ["a2", 0.2, 1.0, 0.3]
        ],
        "torsionbars": [
          ["id1:", "id2:", "id3:", "id4:"],
          ["a1", "a2", "a2", "missing_node", {"spring": -500}]
        ],
        "rails": {
          "broken_rail": {"links:": ["a1"]}
        },
        "slidenodes": [
          ["id:", "railName"],
          ["a1", "non_existent_rail"]
        ]
      }
    }
    `;

    const result = validateJBeamDocument(jbeamText, 'bad_suspension.jbeam', {
      strictReferences: true
    });
    assert.ok(
      result.problems.length >= 3,
      `Should catch multiple suspension diagnostics, found: ${result.problems.length}`
    );

    const zeroLengthErr = result.problems.find(
      (p) => p.message.includes('coincident torsionbar pivots') || p.message.includes('zero length')
    );
    assert.ok(zeroLengthErr, 'Must flag zero-length torsionbar axis (id2 == id3)');

    const railLinksErr = result.problems.find((p) =>
      p.message.includes('fewer than 2 linked nodes')
    );
    assert.ok(railLinksErr, 'Must flag rail with fewer than 2 link nodes');

    const undefinedRailErr = result.problems.find((p) =>
      p.message.includes('references undefined rail')
    );
    assert.ok(undefinedRailErr, 'Must flag slidenode referencing undefined rail');

    console.log('✓ Test 4: Structural diagnostics detection passed.');
  }

  // --------------------------------------------------------------------------
  // Test 5: Specialized Beam 3D Geometry & Thrusters/Couplers/Props Visualizers
  // --------------------------------------------------------------------------
  {
    const nodes = {
      n1: { posX: 0, posY: 0, posZ: 0 },
      n2: { posX: 0, posY: 0.5, posZ: 0 },
      n3: { posX: 0.4, posY: 0.2, posZ: 0 },
      n4: { posX: 0, posY: 0, posZ: 0.4 }
    };
    const beams = {
      b_bounded: { 'id1:': 'n1', 'id2:': 'n2', beamType: '|BOUNDED' },
      b_aniso: { 'id1:': 'n1', 'id2:': 'n3', beamType: '|ANISOTROPIC' },
      b_lbeam: { 'id1:': 'n2', 'id2:': 'n3', 'id3:': 'n1', beamType: '|LBEAM' }
    };

    const beamsGroup = buildBeamsGroup(beams, nodes, null, { colorMode: 'type' });
    assert.ok(
      beamsGroup.getObjectByName('bounded_limiters_group'),
      'Should build 3D damper/collars for |BOUNDED'
    );
    assert.ok(
      beamsGroup.getObjectByName('anisotropic_beams_group'),
      'Should build 3D diamond sleeve for |ANISOTROPIC'
    );
    assert.ok(
      beamsGroup.getObjectByName('lbeam_limiters_group'),
      'Should build 3D bracket & tether for |LBEAM'
    );

    const mechPart = {
      name: 'jet_coupler_part',
      thrusters: [
        ['id1:', 'id2:', 'factor', 'thrustLimit', 'control'],
        ['n1', 'n2', 1.5, 5000, 'G']
      ],
      couplers: [
        ['id1:', 'id2:'],
        ['n3', 'n4', { couplerTag: 'tow_hook', couplerRadius: 0.08 }]
      ],
      props: [
        ['func', 'mesh', 'idRef:', 'idX:', 'idY:'],
        ['steering', 'wheel_mesh', 'n1', 'n3', 'n2']
      ],
      spotlights: [
        ['id:', 'idX:', 'idY:', 'func'],
        ['n2', 'n3', 'n4', 'headlight']
      ]
    };

    const mechs = extractMechanisms(mechPart);
    assert.strictEqual(mechs.thrusters.length, 1, 'Should extract 1 thruster');
    assert.strictEqual(mechs.couplers.length, 1, 'Should extract 1 coupler');
    assert.strictEqual(mechs.props.length, 1, 'Should extract 1 prop');
    assert.strictEqual(mechs.lights.length, 1, 'Should extract 1 light');

    const mechGroup = buildMechanismsGroup(mechs, nodes);
    assert.ok(
      mechGroup.children.some((c) => c.userData?.type === 'thruster'),
      'Should render 3D thruster nozzle & plume'
    );
    assert.ok(
      mechGroup.children.some((c) => c.userData?.type === 'coupler'),
      'Should render 3D coupler latch rings'
    );
    assert.ok(
      mechGroup.children.some((c) => c.userData?.type === 'prop'),
      'Should render 3D prop pivot & spindle'
    );
    assert.ok(
      mechGroup.children.some((c) => c.userData?.type === 'light'),
      'Should render 3D light lens & aim frustum'
    );

    const syms = extractCompletionSymbols(`{
      "variables": [["$trackoffset", "range", "m", "Wheels", 0.02, -0.05, 0.05]],
      "nodes": [["fl1", 0.7, -1.2, 0.3], ["fl2", "$trackoffset", -1.2, 0.3]]
    }`);
    assert.ok(
      syms.nodeIds.includes('fl1') && syms.nodeIds.includes('fl2'),
      'Completion extractor should find node IDs'
    );
    assert.ok(
      syms.varNames.includes('$trackoffset'),
      'Completion extractor should find $variables'
    );

    console.log(
      '✓ Test 5: Specialized beam 3D geometry & Thrusters/Couplers/Props/Lights/Autocomplete passed.'
    );
  }

  // --------------------------------------------------------------------------
  // Test 6: 3D vs 2D Node/Beam Shapes & App Settings Store
  // --------------------------------------------------------------------------
  {
    const defaults = loadAppSettings();
    assert.strictEqual(
      defaults.nodeShapeMode,
      '2d',
      'Default nodeShapeMode should be 2d clean spheres'
    );
    assert.strictEqual(
      defaults.beamShapeMode,
      '2d',
      'Default beamShapeMode should be 2d scalable lines'
    );
    assert.strictEqual(DEFAULT_APP_SETTINGS.editorTabSize, 2, 'Default editorTabSize should be 2');

    const typedNodes = {
      c1: { posX: 0, posY: 0, posZ: 0 },
      sc1: { posX: 0.2, posY: 0, posZ: 0, selfCollision: true },
      nc1: { posX: 0.4, posY: 0, posZ: 0, collision: false },
      fw1r: { posX: 0.6, posY: 0, posZ: 0 },
      em1: { posX: 0.8, posY: 0, posZ: 0 },
      fx1: { posX: 1.0, posY: 0, posZ: 0, fixed: true }
    };

    const g3d = buildNodesGroup(typedNodes, null, 'type', null, null, 'ghost', null, {
      nodeShapeMode: '3d',
      nodeScale: 1.2
    });
    assert.ok(
      g3d.getObjectByName('node_sc1').geometry instanceof THREE.OctahedronGeometry,
      'selfCollision 3D node should use OctahedronGeometry'
    );
    assert.ok(
      g3d.getObjectByName('node_fw1r').geometry instanceof THREE.CylinderGeometry,
      'wheelHub 3D node should use CylinderGeometry'
    );
    assert.ok(
      g3d.getObjectByName('node_em1').geometry instanceof THREE.TetrahedronGeometry,
      'mount 3D node should use TetrahedronGeometry'
    );
    assert.ok(
      g3d.getObjectByName('node_fx1').geometry instanceof THREE.BoxGeometry,
      'fixed 3D node should use BoxGeometry'
    );

    const g2dXray = buildNodesGroup(typedNodes, null, 'type', null, null, 'ghost', null, {
      nodeShapeMode: '2d',
      nodeScale: 1.8,
      xray: true
    });
    assert.ok(
      g2dXray.getObjectByName('node_sc1').geometry instanceof THREE.SphereGeometry,
      '2D mode should use uniform SphereGeometry'
    );
    assert.ok(
      g2dXray.getObjectByName('node_fw1r').geometry instanceof THREE.SphereGeometry,
      '2D mode should use uniform SphereGeometry for hubs'
    );
    assert.strictEqual(
      g2dXray.getObjectByName('node_sc1').scale.x,
      1.8,
      '2D node should honor nodeScale slider'
    );
    assert.strictEqual(
      g2dXray.getObjectByName('node_sc1').material.depthTest,
      false,
      'X-Ray nodes should disable depthTest'
    );

    const typedBeams = {
      b1: { 'id1:': 'c1', 'id2:': 'sc1', beamType: '|NORMAL' },
      b2: { 'id1:': 'sc1', 'id2:': 'nc1', beamType: '|SUPPORT' }
    };
    const b3d = buildBeamsGroup(typedBeams, typedNodes, null, 'type', null, 'ghost', null, null, {
      beamShapeMode: '3d',
      beamThickness: 1.25
    });
    assert.ok(
      b3d.getObjectByName('3d_beams_instanced') instanceof THREE.InstancedMesh,
      '3D beam mode should render InstancedMesh rods'
    );
    assert.ok(
      b3d.getObjectByName('3d_support_dashes_instanced') instanceof THREE.InstancedMesh,
      '3D beam mode should render InstancedMesh support dashes'
    );

    const b2d = buildBeamsGroup(typedBeams, typedNodes, null, 'type', null, 'ghost', null, null, {
      beamShapeMode: '2d',
      xray: true
    });
    assert.ok(
      b2d.getObjectByName('beams_lines') instanceof THREE.LineSegments,
      'Headless 2D beam mode should render LineSegments'
    );
    assert.ok(
      b2d.getObjectByName('support_beams_lines') instanceof THREE.LineSegments,
      'Headless 2D beam mode should render dashed support LineSegments'
    );
    assert.strictEqual(
      b2d.getObjectByName('beams_lines').material.depthTest,
      false,
      'X-Ray beams should disable depthTest'
    );

    console.log('✓ Test 6: Scalable 2D Node/Beam Shapes, X-Ray & App Settings store passed.');
  }

  console.log('All Suspension Physics tests passed successfully!\n');
}

// Run immediately if invoked as main script
if (process.argv[1]?.endsWith('suspensionPhysics.test.js')) {
  runSuspensionPhysicsTests();
}
