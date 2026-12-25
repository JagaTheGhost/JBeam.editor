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
    useEffect: (fn) => {
      fn();
    }
  };
});

import { updateGearboxRatiosInText } from '../src/features/powertrain/powertrainParser.js';
import { MechanicalInspector } from '../src/features/mechanical/MechanicalInspector.jsx';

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

function getText(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(getText).join('');
  return getText(node.props?.children);
}

describe('Phase 7.2A Gearbox gearRatios Array Editor', () => {
  beforeEach(() => {
    resetHooks();
  });

  it('updateGearboxRatiosInText updates only the target gearbox gearRatios and preserves negative/unrelated properties', () => {
    const src = `{
  "my_part": {
    // keep comment
    "gearbox_A": {
      "gearRatios": [-3.1, 0, 2.5, 1.5],
      "friction": 1.2
    },
    "gearbox_B": {
      "gearRatios": [-2.9, 0, 3.0]
    }
  }
}`;
    const updated = updateGearboxRatiosInText(src, 'gearbox_A', [-3.4, 0, 2.8, 1.6, 1.0], null);
    expect(updated).toContain('"gearRatios": [-3.4, 0, 2.8, 1.6, 1]');
    expect(updated).toContain('"friction": 1.2');
    expect(updated).toContain('// keep comment');
    expect(updated).toContain('"gearRatios": [-2.9, 0, 3.0]');
  });

  it('renders existing gearRatios in order, supports edit/add/remove, and commits via onUpdateGearboxRatios', async () => {
    const onUpdateGearboxRatios = vi.fn().mockResolvedValue(true);
    const props = {
      selectedCategory: 'device',
      selectedItem: {
        name: 'gearbox',
        type: 'manualGearbox',
        partName: 'etk800_transmission_6M',
        deviceProps: {
          gearRatios: [-3.2, 0, 3.6, 2.1]
        }
      },
      onUpdateGearboxRatios
    };

    MechanicalInspector(props);
    hookState.cursor = 0;
    let tree = MechanicalInspector(props);
    let els = collectElements(tree);

    const ratioInputs = els.filter(
      (el) =>
        el.type === 'input' && String(el.props?.['aria-label'] || '').startsWith('Gear ratio ')
    );
    expect(ratioInputs.map((i) => i.props.value)).toEqual(['-3.2', '0', '3.6', '2.1']);

    // Edit ratio at index 2
    ratioInputs[2].props.onChange({ target: { value: '3.85' } });
    // Add a ratio
    const addBtn = els.find(
      (el) => typeof el.props?.onClick === 'function' && getText(el).includes('+ Add Ratio')
    );
    expect(addBtn).toBeDefined();
    addBtn.props.onClick();

    // Remove ratio at index 3
    const removeBtns = els.filter((el) =>
      String(el.props?.['aria-label'] || '').startsWith('Remove gear ratio ')
    );
    removeBtns[3].props.onClick();

    // Re-render with updated hookState
    hookState.cursor = 0;
    tree = MechanicalInspector(props);
    els = collectElements(tree);

    const applyBtn = els.find(
      (el) =>
        el.props?.className === 'inspector-action-btn primary' &&
        getText(el).includes('Apply Ratios')
    );
    expect(applyBtn).toBeDefined();
    await applyBtn.props.onClick();

    expect(onUpdateGearboxRatios).toHaveBeenCalledWith({
      gearboxName: 'gearbox',
      partName: 'etk800_transmission_6M',
      ratios: [-3.2, 0, 3.85, 1],
      finalDrive: null
    });
  });

  it('rejects invalid input without calling updater and handles empty/missing gearRatios safely', async () => {
    const onUpdateGearboxRatios = vi.fn().mockResolvedValue(false);
    const props = {
      selectedCategory: 'device',
      selectedItem: {
        name: 'gearbox',
        type: 'manualGearbox',
        partName: 'test_trans',
        deviceProps: { gearRatios: ['-3.0', 'abc'] }
      },
      onUpdateGearboxRatios
    };

    MechanicalInspector(props);
    hookState.cursor = 0;
    let tree = MechanicalInspector(props);
    let els = collectElements(tree);
    const applyBtn = els.find(
      (el) =>
        el.props?.className === 'inspector-action-btn primary' &&
        getText(el).includes('Apply Ratios')
    );
    await applyBtn.props.onClick();
    expect(onUpdateGearboxRatios).not.toHaveBeenCalled();

    // Missing gearRatios should not render the Gear Ratios section
    resetHooks();
    const missingTree = MechanicalInspector({
      selectedCategory: 'device',
      selectedItem: {
        name: 'gearbox',
        type: 'manualGearbox',
        partName: 'test_trans',
        deviceProps: {}
      },
      onUpdateGearboxRatios
    });
    const missingEls = collectElements(missingTree);
    expect(missingEls.some((el) => getText(el).includes('Gear Ratios (gearRatios)'))).toBe(false);

    // Empty gearRatios array renders empty state without crashing
    resetHooks();
    const emptyTree = MechanicalInspector({
      selectedCategory: 'device',
      selectedItem: {
        name: 'gearbox',
        type: 'manualGearbox',
        partName: 'test_trans',
        deviceProps: { gearRatios: [] }
      },
      onUpdateGearboxRatios
    });
    const emptyEls = collectElements(emptyTree);
    expect(emptyEls.some((el) => getText(el).includes('No gear ratios defined'))).toBe(true);
  });
});
