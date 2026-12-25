import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';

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
    useEffect: () => {},
    useLayoutEffect: () => {}
  };
});

import { ViewportHeaderBar } from '../src/features/viewport/components/ViewportHeaderBar.jsx';
import { EditorTabs } from '../src/components/EditorTabs.jsx';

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

const ROOT = path.resolve(import.meta.dirname, '..');

function makeViewportHeaderProps(overrides = {}) {
  return {
    isAssemblyWorkspace: false,
    isCompactHeader: false,
    isNarrowHeader: false,
    onChangeViewportSource: vi.fn(),
    isMeshesTabActive: false,
    isMechanicalTabActive: false,
    viewportSource: 'active',
    viewModeMenuRef: { current: null },
    toggleHeaderMenu: vi.fn(),
    showViewModeDropdown: false,
    setShowViewModeDropdown: vi.fn(),
    availableTabs: [],
    partsAndFlexbodiesData: { parts: [] },
    visibility: { nodes: true, beams: true, triangles: false, labels: false },
    setVisibility: vi.fn(),
    appSettings: {},
    detectedPhysics: {},
    collidingNodes: [],
    varOverrides: {},
    declaredVariables: {},
    setIsHudOpen: vi.fn(),
    setIsColorHudCollapsed: vi.fn(),
    selectedPartScope: 'all',
    setSelectedPartScope: vi.fn(),
    hasUndoRedo: false,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    showGrid: true,
    setShowGrid: vi.fn(),
    gridSnap: 0.05,
    setGridSnap: vi.fn(),
    snapMenuRef: { current: null },
    showSnapDropdown: false,
    setShowSnapDropdown: vi.fn(),
    snapMode: 'grid',
    setSnapMode: vi.fn(),
    xMirror: false,
    setXMirror: vi.fn(),
    hasJbeamData: true,
    showNodes: true,
    setShowNodes: vi.fn(),
    showBeams: true,
    setShowBeams: vi.fn(),
    showTriangles: false,
    setShowTriangles: vi.fn(),
    nodesDropdownRef: { current: null },
    showNodesDropdown: false,
    setShowNodesDropdown: vi.fn(),
    nodeSizeMultiplier: 1,
    setNodeSizeMultiplier: vi.fn(),
    showLabels: false,
    setShowLabels: vi.fn(),
    showOnlySelectedLabels: false,
    setShowOnlySelectedLabels: vi.fn(),
    nodeColorMode: 'uniform',
    setNodeColorMode: vi.fn(),
    beamsDropdownRef: { current: null },
    showBeamsDropdown: false,
    setShowBeamsDropdown: vi.fn(),
    beamColorMode: 'type',
    setBeamColorMode: vi.fn(),
    beamOpacity: 1,
    setBeamOpacity: vi.fn(),
    isHybridSplit: false,
    renderDimNonActive: true,
    setRenderDimNonActive: vi.fn(),
    trisDropdownRef: { current: null },
    showTrisDropdown: false,
    setShowTrisDropdown: vi.fn(),
    triangleOpacity: 0.35,
    setTriangleOpacity: vi.fn(),
    showPhysicsOverlays: false,
    setShowPhysicsOverlays: vi.fn(),
    physicsDropdownRef: { current: null },
    showPhysicsDropdown: false,
    setShowPhysicsDropdown: vi.fn(),
    physicsStats: {},
    viewMenuRef: { current: null },
    showViewMenu: false,
    setShowViewMenu: vi.fn(),
    viewportBgColor: '#171b22',
    setViewportBgColor: vi.fn(),
    showGizmoCube: true,
    setShowGizmoCube: vi.fn(),
    showGroundPlane: false,
    setShowGroundPlane: vi.fn(),
    showOriginAxes: true,
    setShowOriginAxes: vi.fn(),
    onOpenBlueprintModal: vi.fn(),
    onOpenObjModal: vi.fn(),
    daeMenuRef: { current: null },
    showDaeDropdown: false,
    setShowDaeDropdown: vi.fn(),
    daeModels: [],
    overflowMenuRef: { current: null },
    showOverflowMenu: false,
    setShowOverflowMenu: vi.fn(),
    onDetachViewport: null,
    isDetachedWindow: false,
    onReattachViewport: null,
    ...overrides
  };
}

describe('Phase 6.4 Responsive & Adaptive Workspace Polish', () => {
  beforeEach(() => {
    resetHooks();
  });

  it('keeps Blueprint & Reference Tracing reachable via View menu at standard and <660px narrow header widths', () => {
    const onOpenBlueprintModal = vi.fn();
    const setShowViewMenu = vi.fn();

    // Standard / <900px width: View menu open exposes Blueprint action
    const standardTree = ViewportHeaderBar(
      makeViewportHeaderProps({
        isCompactHeader: true,
        isNarrowHeader: false,
        showViewMenu: true,
        setShowViewMenu,
        onOpenBlueprintModal
      })
    );
    const standardEls = collectElements(standardTree);
    const bpItem = standardEls.find(
      (el) =>
        el.props?.className === 'dropdown-menu-action-item' &&
        getText(el).includes('Blueprint & Reference Tracing')
    );
    expect(bpItem).toBeDefined();
    bpItem.props.onClick();
    expect(onOpenBlueprintModal).toHaveBeenCalledTimes(1);
    expect(setShowViewMenu).toHaveBeenCalledWith(false);

    // Narrow <660px width: View & Display Overlays moves into More overflow menu, opening View -> Blueprint
    const setShowViewMenuNarrow = vi.fn();
    const setShowOverflowMenu = vi.fn();
    const narrowTree = ViewportHeaderBar(
      makeViewportHeaderProps({
        isCompactHeader: true,
        isNarrowHeader: true,
        showOverflowMenu: true,
        setShowOverflowMenu,
        setShowViewMenu: setShowViewMenuNarrow,
        onOpenBlueprintModal
      })
    );
    const narrowEls = collectElements(narrowTree);
    const overflowViewItem = narrowEls.find(
      (el) =>
        el.props?.className === 'dropdown-menu-action-item' &&
        getText(el).includes('View & Display Overlays...')
    );
    expect(overflowViewItem).toBeDefined();
    overflowViewItem.props.onClick();
    expect(setShowOverflowMenu).toHaveBeenCalledWith(false);
    expect(setShowViewMenuNarrow).toHaveBeenCalledWith(true);
  });

  it('EditorTabs preserves scrollable tab-bar and Open Tabs dropdown under many open tabs', () => {
    const tabs = Array.from({ length: 14 }, (_, i) => ({
      id: `tab-${i}`,
      title: `part_component_${i}.jbeam`,
      isDirty: i === 0,
      pinned: i === 1
    }));
    const tree = EditorTabs({
      tabs,
      activeTabId: 'tab-0',
      onSelectTab: vi.fn(),
      onCloseTab: vi.fn()
    });
    const elements = collectElements(tree);

    const tabBar = elements.find((el) => el.props?.className === 'tab-bar');
    expect(tabBar).toBeDefined();
    const renderedTabs = elements.filter((el) => el.props?.role === 'tab');
    expect(renderedTabs).toHaveLength(14);

    const dropdownBtn = elements.find(
      (el) =>
        el.type === 'button' && String(el.props?.className || '').includes('tab-bar-action-btn')
    );
    expect(dropdownBtn).toBeDefined();
  });

  it('aligns bottom panel clamp bounds between App.jsx and 02-tabs-inspector.css and prevents shell/overlay clipping', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
    expect(appSrc).toContain('Math.max(100, Math.min(350, startBottomH + delta))');

    const baseCss = fs.readFileSync(
      path.join(ROOT, 'src/styles/partials/01-base-layout.css'),
      'utf8'
    );
    expect(baseCss).toMatch(/\.center-workspace\s*\{[^}]*min-width:\s*0;/s);
    expect(baseCss).toMatch(
      /\.left-sidebar\.is-expanded\s*\{[^}]*max-width:\s*min\(900px,\s*46vw\)/s
    );

    const tabsCss = fs.readFileSync(
      path.join(ROOT, 'src/styles/partials/02-tabs-inspector.css'),
      'utf8'
    );
    expect(tabsCss).toMatch(
      /\.status-bar\s*\{[^}]*overflow:\s*hidden;[^}]*white-space:\s*nowrap;/s
    );
    expect(tabsCss).toMatch(
      /\.tab-bar-dropdown-menu\s*\{[^}]*width:\s*min\(250px,\s*calc\(100vw - 24px\)\)/s
    );

    const hudCss = fs.readFileSync(
      path.join(ROOT, 'src/styles/partials/05-viewport-hud-powertrain.css'),
      'utf8'
    );
    expect(hudCss).toMatch(
      /\.heatmap-legend-hud\s*\{[^}]*width:\s*min\(392px,\s*calc\(100% - 72px\)\)/s
    );
    expect(hudCss).toMatch(/\.heatmap-legend-hud\s*\{[^}]*max-height:\s*calc\(100% - 60px\)/s);

    const viewportCss = fs.readFileSync(
      path.join(ROOT, 'src/styles/partials/03-viewport.css'),
      'utf8'
    );
    expect(viewportCss).toMatch(
      /\.blender-tool-shelf\s*\{[^}]*max-height:\s*calc\(100% - 56px\);[^}]*overflow-y:\s*auto;/s
    );

    const plCss = fs.readFileSync(
      path.join(ROOT, 'src/features/partsLibrary/partsLibrary.css'),
      'utf8'
    );
    expect(plCss).toContain('@container pl-center (max-width: 760px)');
    expect(plCss).toContain('@container pl-center (max-width: 660px)');
    expect(plCss).toContain('@container pl-center (max-width: 460px)');
  });
});
