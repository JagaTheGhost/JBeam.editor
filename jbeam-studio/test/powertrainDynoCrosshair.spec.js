import { describe, it, expect, vi, beforeEach } from 'vitest';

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
    useRef: (initial) => {
      const idx = hookState.cursor++;
      if (!(idx in hookState.slots)) {
        hookState.slots[idx] = { current: initial };
      }
      return hookState.slots[idx];
    },
    useMemo: (fn) => fn()
  };
});

import { PowertrainDynoInteractive } from '../src/features/mechanical/PowertrainDynoInteractive.jsx';

function collectElements(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (node.$$typeof) {
    out.push(node);
    if (node.props?.children) {
      collectElements(node.props.children, out);
    }
  }
  return out;
}

const sampleTargetParts = {
  test_engine: {
    mainEngine: {
      rpm: 6500,
      maxRPM: 7000,
      torque: [
        ['rpm', 'torque'],
        [1000, 140],
        [3000, 240],
        [5000, 260],
        [7000, 190]
      ]
    }
  }
};

describe('PowertrainDynoInteractive Hover Crosshair (UX-12)', () => {
  beforeEach(() => {
    resetHooks();
  });

  function renderDyno(props = {}) {
    hookState.cursor = 0;
    return PowertrainDynoInteractive({
      targetParts: sampleTargetParts,
      ...props
    });
  }

  it('renders a single pointer-events="none" crosshair group with stroked markers on hover', () => {
    const initialTree = renderDyno();
    const initialEls = collectElements(initialTree);
    const svg = initialEls.find((el) => el.type === 'svg' && el.props?.className === 'dyno-svg');
    expect(svg).toBeDefined();

    const initialGroups = initialEls.filter((el) => el.type === 'g');
    const baselineGroupCount = initialGroups.length;
    expect(initialGroups.filter((g) => g.props?.pointerEvents === 'none')).toHaveLength(0);

    // Simulate pointer move over the SVG plot area
    svg.ref.current = {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 220 })
    };
    svg.props.onPointerMove({ clientX: 280, clientY: 100 });

    const hoveredTree = renderDyno();
    const hoveredEls = collectElements(hoveredTree);

    // Hover readout remains available
    const readout = hoveredEls.find((el) => el.props?.className === 'dyno-legend-readout');
    expect(readout).toBeDefined();

    // Exactly one crosshair <g> group is added on hover
    const hoveredGroups = hoveredEls.filter((el) => el.type === 'g');
    expect(hoveredGroups).toHaveLength(baselineGroupCount + 1);
    const crosshairGroups = hoveredGroups.filter((g) => g.props?.pointerEvents === 'none');
    expect(crosshairGroups).toHaveLength(1);

    // Retained group contains 1 dashed guide line and 2 white-stroked r=4.5 circles
    const groupEls = collectElements(crosshairGroups[0]);
    const lines = groupEls.filter((el) => el.type === 'line');
    const circles = groupEls.filter((el) => el.type === 'circle');
    expect(lines).toHaveLength(1);
    expect(lines[0].props.strokeDasharray).toBe('3 3');
    expect(circles).toHaveLength(2);
    for (const c of circles) {
      expect(c.props.r).toBe('4.5');
      expect(c.props.stroke).toBe('#ffffff');
    }

    // No duplicate r=3.5 crosshair circles anywhere in SVG
    const svgCircles = collectElements(
      hoveredEls.find((el) => el.type === 'svg' && el.props?.className === 'dyno-svg')
    ).filter((el) => el.type === 'circle');
    expect(svgCircles.filter((c) => c.props.r === '3.5')).toHaveLength(0);

    // Pointer leave clears hover readout and crosshair
    svg.props.onPointerLeave();
    const clearedTree = renderDyno();
    const clearedEls = collectElements(clearedTree);
    expect(clearedEls.filter((el) => el.type === 'g')).toHaveLength(baselineGroupCount);
    expect(clearedEls.find((el) => el.props?.className === 'dyno-legend-readout')).toBeUndefined();
  });
});
