import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const hookState = {
  slots: [],
  cursor: 0,
  effects: []
};

function resetHooks() {
  hookState.slots = [];
  hookState.cursor = 0;
  hookState.effects = [];
}

function depsChanged(prevDeps, nextDeps) {
  if (!prevDeps || !nextDeps) return true;
  if (prevDeps.length !== nextDeps.length) return true;
  for (let i = 0; i < prevDeps.length; i += 1) {
    if (!Object.is(prevDeps[i], nextDeps[i])) return true;
  }
  return false;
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
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useEffect: (fn, deps) => {
      const idx = hookState.cursor++;
      const prev = hookState.slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        hookState.effects.push({ idx, fn, deps, prevCleanup: prev?.cleanup });
      }
    }
  };
});

import { SubmeshTreeList } from '../src/features/meshes/components/SubmeshTreeList.jsx';
import { useDaeMeshManager } from '../src/hooks/useDaeMeshManager.js';

function flushEffects() {
  const pending = hookState.effects.splice(0);
  for (const eff of pending) {
    if (typeof eff.prevCleanup === 'function') eff.prevCleanup();
    const cleanup = eff.fn();
    hookState.slots[eff.idx] = { deps: eff.deps, cleanup };
  }
}

function unmountAll() {
  for (const slot of hookState.slots) {
    if (slot && typeof slot.cleanup === 'function') {
      slot.cleanup();
      slot.cleanup = undefined;
    }
  }
  resetHooks();
}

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

describe('DAE Submesh Hover-to-3D Highlighting (UX-13)', () => {
  beforeEach(() => {
    resetHooks();
  });

  afterEach(() => {
    unmountAll();
  });

  function renderSubmeshTree(overrides = {}) {
    hookState.cursor = 0;
    const props = {
      filteredSubnames: ['hood_mesh', 'door_L'],
      submeshTree: {
        nodes: [
          { type: 'leaf', name: 'hood_mesh', label: 'hood_mesh' },
          { type: 'leaf', name: 'door_L', label: 'door_L' }
        ]
      },
      explorerViewMode: 'flat',
      searchQuery: '',
      expandedFolderIds: new Set(),
      toggleFolderExpand: vi.fn(),
      spawnedMeshNames: new Set(['hood_mesh', 'door_L']),
      selectedMeshes: new Set(),
      visualMeshSubmeshDetails: {},
      highlightedSubmesh: null,
      onHighlightSubmesh: vi.fn(),
      onHoverSubmesh: vi.fn(),
      onToggleSpawnMesh: vi.fn(),
      handleToggleMeshSelection: vi.fn(),
      handleToggleGroupSelection: vi.fn(),
      ...overrides
    };
    const tree = SubmeshTreeList(props);
    flushEffects();
    return { tree, props };
  }

  it('calls onHoverSubmesh on leaf hover/leave without invoking selection or spawn toggles, and protects row-to-row transitions', () => {
    const onHoverSubmesh = vi.fn();
    const handleToggleMeshSelection = vi.fn();
    const onToggleSpawnMesh = vi.fn();
    const onHighlightSubmesh = vi.fn();

    const { tree } = renderSubmeshTree({
      onHoverSubmesh,
      handleToggleMeshSelection,
      onToggleSpawnMesh,
      onHighlightSubmesh
    });
    const els = collectElements(tree);
    const rows = els.filter((el) => el.props?.role === 'treeitem');
    expect(rows).toHaveLength(2);

    // 1. Leaf hover enters hood_mesh
    rows[0].props.onMouseEnter();
    expect(onHoverSubmesh).toHaveBeenLastCalledWith('hood_mesh');
    // 3 & 4. Hover never calls click selection, spawn toggle, or persistent highlight
    expect(handleToggleMeshSelection).not.toHaveBeenCalled();
    expect(onToggleSpawnMesh).not.toHaveBeenCalled();
    expect(onHighlightSubmesh).not.toHaveBeenCalled();

    // Pointer transitions directly from hood_mesh -> door_L -> hood_mesh leave fires late
    rows[1].props.onMouseEnter();
    expect(onHoverSubmesh).toHaveBeenLastCalledWith('door_L');
    rows[0].props.onMouseLeave(); // stale leave from previous row must NOT clear door_L
    expect(onHoverSubmesh).toHaveBeenLastCalledWith('door_L');

    // 2. Active leaf leave clears hover
    rows[1].props.onMouseLeave();
    expect(onHoverSubmesh).toHaveBeenLastCalledWith(null);

    // 5. Container leave clears active hover
    rows[0].props.onMouseEnter();
    const treeContainer = els.find((el) => el.props?.role === 'tree');
    treeContainer.props.onMouseLeave();
    expect(onHoverSubmesh).toHaveBeenLastCalledWith(null);
  });

  it('clears hover when filtering removes the hovered row, when view mode changes, and on unmount', () => {
    const onHoverSubmesh = vi.fn();
    const { tree } = renderSubmeshTree({ onHoverSubmesh });
    const rows = collectElements(tree).filter((el) => el.props?.role === 'treeitem');

    // 7. Filtering out hovered row clears hover
    rows[0].props.onMouseEnter();
    onHoverSubmesh.mockClear();
    renderSubmeshTree({ onHoverSubmesh, filteredSubnames: ['door_L'] });
    expect(onHoverSubmesh).toHaveBeenCalledWith(null);

    // 8. Changing explorerViewMode clears hover
    const { tree: tree2 } = renderSubmeshTree({ onHoverSubmesh, explorerViewMode: 'flat' });
    const rows2 = collectElements(tree2).filter((el) => el.props?.role === 'treeitem');
    rows2[1].props.onMouseEnter();
    onHoverSubmesh.mockClear();
    renderSubmeshTree({ onHoverSubmesh, explorerViewMode: 'tree' });
    expect(onHoverSubmesh).toHaveBeenCalledWith(null);

    // 6. Unmounting while hovered clears hover
    const { tree: tree3 } = renderSubmeshTree({ onHoverSubmesh, explorerViewMode: 'tree' });
    const rows3 = collectElements(tree3).filter((el) => el.props?.role === 'treeitem');
    rows3[0].props.onMouseEnter();
    onHoverSubmesh.mockClear();
    unmountAll();
    expect(onHoverSubmesh).toHaveBeenCalledWith(null);
  });

  it('keeps hoveredSubmesh independent of highlightedSubmesh in useDaeMeshManager and clears hover on load/unload', () => {
    const setRightTab = vi.fn();
    const setLayoutMode = vi.fn();

    function renderManager() {
      hookState.cursor = 0;
      const api = useDaeMeshManager({
        workspacePath: '',
        workspaceFiles: [],
        setWorkspaceFiles: vi.fn(),
        layoutMode: 'hybrid',
        setLayoutMode,
        setRightTab,
        openSpecialTab: vi.fn()
      });
      flushEffects();
      return api;
    }

    let api = renderManager();

    // 13. Persistent click selection sets highlightedSubmesh and switches right tab
    api.handleHighlightSubmesh('door_L');
    api = renderManager();
    expect(api.highlightedSubmesh).toBe('door_L');
    expect(setRightTab).toHaveBeenCalledWith('inspector');
    setRightTab.mockClear();

    // 9. Hover preview overrides persistent selection via hoveredSubmesh ?? highlightedSubmesh
    api.setHoveredSubmesh('hood_mesh');
    api = renderManager();
    expect(api.hoveredSubmesh).toBe('hood_mesh');
    expect(api.highlightedSubmesh).toBe('door_L');
    expect(api.hoveredSubmesh ?? api.highlightedSubmesh).toBe('hood_mesh');
    expect(setRightTab).not.toHaveBeenCalled();

    // 10. Clearing hover restores persistent selection
    api.setHoveredSubmesh(null);
    api = renderManager();
    expect(api.hoveredSubmesh ?? api.highlightedSubmesh).toBe('door_L');

    // 11. Clearing hover with no persistent selection restores null
    api.handleHighlightSubmesh('door_L'); // toggles off persistent selection
    api = renderManager();
    expect(api.highlightedSubmesh).toBeNull();
    api.setHoveredSubmesh('hood_mesh');
    api = renderManager();
    expect(api.hoveredSubmesh ?? api.highlightedSubmesh).toBe('hood_mesh');
    api.setHoveredSubmesh(null);
    api = renderManager();
    expect(api.hoveredSubmesh ?? api.highlightedSubmesh).toBeNull();

    // 12. DAE load & unload clear transient hover
    api.setHoveredSubmesh('hood_mesh');
    api = renderManager();
    expect(api.hoveredSubmesh).toBe('hood_mesh');
    api.handleLoadDaeContent('<COLLADA/>', 'new.dae');
    api = renderManager();
    expect(api.hoveredSubmesh).toBeNull();

    api.setHoveredSubmesh('hood_mesh');
    api = renderManager();
    expect(api.hoveredSubmesh).toBe('hood_mesh');
    api.handleUnloadDae();
    api = renderManager();
    expect(api.hoveredSubmesh).toBeNull();
    expect(api.highlightedSubmesh).toBeNull();
  });
});
