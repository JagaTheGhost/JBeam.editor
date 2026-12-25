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

import { SystemsLeftPane } from '../src/features/systems/SystemsWorkspaceView.jsx';
import { MultiNodeInspector } from '../src/features/inspector/panels/MultiNodeInspector.jsx';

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

describe('Phase 7.4 Systems Creation & Multi-Node Deletion', () => {
  beforeEach(() => {
    resetHooks();
  });

  it('SystemsLeftPane creates a GlowMap, validates required/duplicate keys, and respects readOnly', async () => {
    const onInsertGlowMap = vi.fn().mockResolvedValue({ ok: true, error: null });
    const baseProps = {
      overview: {
        partSummaries: [{ partName: 'etk800_headlight_L' }],
        glowMaps: [{ uid: 'glow:1', materialKey: 'existing_mat', partName: 'etk800_headlight_L' }],
        triggers: [],
        lights: [],
        props: [],
        cameras: [],
        mirrors: []
      },
      onInsertGlowMap,
      readOnly: false
    };

    let tree = SystemsLeftPane(baseProps);
    let els = collectElements(tree);
    const addGmBtn = els.find((el) => el.props?.['aria-label'] === 'Add GlowMap');
    expect(addGmBtn).toBeDefined();
    addGmBtn.props.onClick({ stopPropagation: vi.fn() });

    hookState.cursor = 0;
    tree = SystemsLeftPane(baseProps);
    els = collectElements(tree);

    // Empty submit does not call onInsertGlowMap
    const createBtn = els.find(
      (el) => typeof el.props?.onClick === 'function' && getText(el).includes('Create GlowMap')
    );
    await createBtn.props.onClick();
    expect(onInsertGlowMap).not.toHaveBeenCalled();

    // Enter duplicate key -> blocked
    const keyInput = els.find((el) => el.props?.['aria-label'] === 'New GlowMap material key');
    keyInput.props.onChange({ target: { value: 'existing_mat' } });
    hookState.cursor = 0;
    tree = SystemsLeftPane(baseProps);
    els = collectElements(tree);
    await els
      .find(
        (el) => typeof el.props?.onClick === 'function' && getText(el).includes('Create GlowMap')
      )
      .props.onClick();
    expect(onInsertGlowMap).not.toHaveBeenCalled();

    // Enter valid key -> calls onInsertGlowMap
    els
      .find((el) => el.props?.['aria-label'] === 'New GlowMap material key')
      .props.onChange({ target: { value: 'etk800_lights' } });
    hookState.cursor = 0;
    tree = SystemsLeftPane(baseProps);
    els = collectElements(tree);
    await els
      .find(
        (el) => typeof el.props?.onClick === 'function' && getText(el).includes('Create GlowMap')
      )
      .props.onClick();
    expect(onInsertGlowMap).toHaveBeenCalledWith('etk800_headlight_L', {
      materialKey: 'etk800_lights',
      simpleFunction: 'lowhighbeam',
      off: '',
      on: '',
      on_intense: ''
    });

    // Read-only hides Add GlowMap
    resetHooks();
    const roEls = collectElements(SystemsLeftPane({ ...baseProps, readOnly: true }));
    expect(roEls.some((el) => el.props?.['aria-label'] === 'Add GlowMap')).toBe(false);
  });

  it('SystemsLeftPane creates a Mirror, validates required mesh, and respects readOnly', async () => {
    const onInsertMirror = vi.fn().mockResolvedValue({ ok: true, error: null });
    const baseProps = {
      overview: {
        partSummaries: [{ partName: 'etk800_mirror_L' }],
        glowMaps: [],
        triggers: [],
        lights: [],
        props: [],
        cameras: [],
        mirrors: []
      },
      onInsertMirror,
      readOnly: false
    };

    let tree = SystemsLeftPane(baseProps);
    let els = collectElements(tree);
    const addMirrorBtn = els.find((el) => el.props?.['aria-label'] === 'Add Mirror');
    expect(addMirrorBtn).toBeDefined();
    addMirrorBtn.props.onClick({ stopPropagation: vi.fn() });

    hookState.cursor = 0;
    tree = SystemsLeftPane(baseProps);
    els = collectElements(tree);

    await els
      .find(
        (el) => typeof el.props?.onClick === 'function' && getText(el).includes('Create Mirror')
      )
      .props.onClick();
    expect(onInsertMirror).not.toHaveBeenCalled();

    els
      .find((el) => el.props?.['aria-label'] === 'New mirror mesh name')
      .props.onChange({ target: { value: 'etk800_mirror_L_glass' } });
    hookState.cursor = 0;
    tree = SystemsLeftPane(baseProps);
    els = collectElements(tree);
    await els
      .find(
        (el) => typeof el.props?.onClick === 'function' && getText(el).includes('Create Mirror')
      )
      .props.onClick();
    expect(onInsertMirror).toHaveBeenCalledWith('etk800_mirror_L', {
      mesh: 'etk800_mirror_L_glass',
      idRef: 'main',
      refBaseTranslation: [0, 0, 0],
      baseRotationGlobal: [0, 0, 0]
    });

    resetHooks();
    const roEls = collectElements(SystemsLeftPane({ ...baseProps, readOnly: true }));
    expect(roEls.some((el) => el.props?.['aria-label'] === 'Add Mirror')).toBe(false);
  });

  it('MultiNodeInspector renders Delete Selected Nodes for valid multi-selection and hides in readOnly or <=1 node', () => {
    const onDeleteSelected = vi.fn();
    const baseProps = {
      multiSelectedNodes: ['n1', 'n2'],
      jbeamParts: {
        frame: {
          nodes: {
            n1: { posX: 0, posY: 0, posZ: 0, nodeWeight: 2 },
            n2: { posX: 1, posY: 0, posZ: 0, nodeWeight: 3 }
          }
        }
      },
      onBatchUpdateNodes: vi.fn(),
      onSelectNode: vi.fn(),
      onMultiSelectChange: vi.fn(),
      onDeleteSelected,
      readOnly: false
    };

    const els = collectElements(MultiNodeInspector(baseProps));
    const delBtn = els.find((el) => el.props?.['aria-label'] === 'Delete 2 selected nodes');
    expect(delBtn).toBeDefined();
    delBtn.props.onClick();
    expect(onDeleteSelected).toHaveBeenCalledTimes(1);

    const roEls = collectElements(MultiNodeInspector({ ...baseProps, readOnly: true }));
    expect(roEls.some((el) => el.props?.['aria-label'] === 'Delete 2 selected nodes')).toBe(false);

    const singleEls = collectElements(
      MultiNodeInspector({ ...baseProps, multiSelectedNodes: ['n1'] })
    );
    expect(
      singleEls.some((el) => String(el.props?.['aria-label'] || '').startsWith('Delete '))
    ).toBe(false);
  });
});
