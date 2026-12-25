import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

const hookState = {
  slots: [],
  cursor: 0
};

function resetHooks() {
  hookState.slots = [];
  hookState.cursor = 0;
}

vi.mock('react', async () => {
  const actual = await vi.importActual('react');
  return {
    ...actual,
    default: actual,
    useState: (initial) => {
      const idx = hookState.cursor++;
      if (!(idx in hookState.slots)) {
        hookState.slots[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (updater) => {
        hookState.slots[idx] =
          typeof updater === 'function' ? updater(hookState.slots[idx]) : updater;
      };
      return [hookState.slots[idx], setState];
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (initial) => {
      const idx = hookState.cursor++;
      if (!(idx in hookState.slots)) {
        hookState.slots[idx] = { current: initial };
      }
      return hookState.slots[idx];
    },
    useEffect: () => {}
  };
});

import { NodeInspector } from '../src/features/inspector/panels/NodeInspector.jsx';
import { BeamInspector } from '../src/features/inspector/panels/BeamInspector.jsx';
import { SurfaceInspector } from '../src/features/inspector/panels/SurfaceAndEmptyInspector.jsx';

function collectElements(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (node.type) out.push(node);
  if (node.props?.children) collectElements(node.props.children, out);
  return out;
}

describe('Phase 7.2B Discoverable Inspector Delete Actions', () => {
  beforeEach(() => {
    resetHooks();
  });

  it('NodeInspector renders Delete Node for valid selection, invokes onDeleteSelected, and hides in readOnly', async () => {
    const onDeleteSelected = vi.fn().mockResolvedValue(true);
    const baseProps = {
      foundNode: { posX: 0.5, posY: 1.0, posZ: 0.2 },
      foundPartName: 'frame',
      jbeamParts: { frame: { nodes: { n1: {} }, beams: {} } },
      effectiveNodeId: 'n1',
      localCoords: { x: 0.5, y: 1.0, z: 0.2 },
      handleCoordInput: vi.fn(),
      nodePropsInput: { nodeWeight: '1.0', frictionCoef: '1.0' },
      connectedBeams: [],
      flexbodyAssociations: { nodeToGroups: {}, getFlexbodiesForNode: () => [] },
      onDeleteSelected,
      readOnly: false
    };

    const tree = NodeInspector(baseProps);
    const els = collectElements(tree);
    const delBtn = els.find((el) => el.props?.['aria-label'] === 'Delete node n1');
    expect(delBtn).toBeDefined();
    expect(delBtn.props.variant).toBe('danger');
    await delBtn.props.onClick();
    expect(onDeleteSelected).toHaveBeenCalledTimes(1);

    resetHooks();
    const roTree = NodeInspector({ ...baseProps, readOnly: true });
    const roEls = collectElements(roTree);
    expect(roEls.some((el) => el.props?.['aria-label'] === 'Delete node n1')).toBe(false);
  });

  it('BeamInspector renders Delete Beam for valid selection, invokes onDeleteSelected, and hides for invalid/readOnly', async () => {
    const onDeleteSelected = vi.fn().mockResolvedValue(true);
    const baseProps = {
      inspectedBeam: { 'id1:': 'n1', 'id2:': 'n2', beamSpring: 1000 },
      inspectedPartName: 'frame',
      inspectedBeamKey: 'b0',
      jbeamParts: {
        frame: { nodes: { n1: {}, n2: {} }, beams: { b0: { 'id1:': 'n1', 'id2:': 'n2' } } }
      },
      beamPropsInput: {
        beamSpring: '1000',
        beamDamp: '',
        beamDeform: '',
        beamStrength: '',
        beamPrecompression: '',
        beamType: '|NORMAL'
      },
      setBeamPropsInput: vi.fn(),
      onDeleteSelected,
      readOnly: false
    };

    const tree = BeamInspector(baseProps);
    const els = collectElements(tree);
    const delBtn = els.find((el) => el.props?.['aria-label'] === 'Delete beam n1 to n2');
    expect(delBtn).toBeDefined();
    await delBtn.props.onClick();
    expect(onDeleteSelected).toHaveBeenCalledTimes(1);

    // Read-only hides Delete Beam
    resetHooks();
    const roEls = collectElements(BeamInspector({ ...baseProps, readOnly: true }));
    expect(roEls.some((el) => el.props?.['aria-label'] === 'Delete beam n1 to n2')).toBe(false);

    // Invalid beam (missing id2:) hides Delete Beam
    resetHooks();
    const invalidEls = collectElements(
      BeamInspector({ ...baseProps, inspectedBeam: { 'id1:': 'n1' } })
    );
    expect(
      invalidEls.some((el) => String(el.props?.['aria-label'] || '').startsWith('Delete beam'))
    ).toBe(false);
  });

  it('SurfaceInspector renders Delete Triangle / Delete Quad, invokes onDeleteSelected, and hides in readOnly or empty nodes', async () => {
    const onDeleteSelected = vi.fn().mockResolvedValue(true);
    const triProps = {
      selectedSurfaceInfo: { type: 'triangle', nodes: ['n1', 'n2', 'n3'], partName: 'frame' },
      jbeamParts: { frame: {} },
      onDeleteSelected,
      readOnly: false
    };

    const triEls = collectElements(SurfaceInspector(triProps));
    const delTriBtn = triEls.find((el) => el.props?.['aria-label'] === 'Delete triangle');
    expect(delTriBtn).toBeDefined();
    await delTriBtn.props.onClick();
    expect(onDeleteSelected).toHaveBeenCalledTimes(1);

    resetHooks();
    const quadEls = collectElements(
      SurfaceInspector({
        ...triProps,
        selectedSurfaceInfo: { type: 'quad', nodes: ['n1', 'n2', 'n3', 'n4'], partName: 'frame' }
      })
    );
    expect(quadEls.some((el) => el.props?.['aria-label'] === 'Delete quad')).toBe(true);

    resetHooks();
    const roEls = collectElements(SurfaceInspector({ ...triProps, readOnly: true }));
    expect(roEls.some((el) => el.props?.['aria-label'] === 'Delete triangle')).toBe(false);

    resetHooks();
    const emptyEls = collectElements(
      SurfaceInspector({
        ...triProps,
        selectedSurfaceInfo: { type: 'triangle', nodes: [], partName: 'frame' }
      })
    );
    expect(emptyEls.some((el) => el.props?.['aria-label'] === 'Delete triangle')).toBe(false);
  });
});
