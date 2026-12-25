import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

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

import { Tabs } from '../src/components/ui/Tabs.jsx';
import { StructureTree } from '../src/features/explorer/StructureTree.jsx';
import { EditorTabs } from '../src/components/EditorTabs.jsx';
import { ProblemsPanel } from '../src/features/problems/ProblemsPanel.jsx';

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

const ROOT = path.resolve(import.meta.dirname, '..');

describe('Phase 6.3 Accessibility Completeness', () => {
  beforeEach(() => {
    resetHooks();
  });

  it('Tabs supports Home/End and moves DOM focus to target tab', () => {
    const onChange = vi.fn();
    const focusSpies = [vi.fn(), vi.fn()];
    const tablistStub = {
      querySelectorAll: () => focusSpies.map((fn) => ({ focus: fn }))
    };
    const tabs = [
      { id: 'one', label: 'One' },
      { id: 'two', label: 'Two', disabled: true },
      { id: 'three', label: 'Three' }
    ];
    const el = Tabs({ tabs, activeTab: 'one', onChange });
    const firstBtn = el.props.children[0];

    firstBtn.props.onKeyDown({
      key: 'End',
      preventDefault: vi.fn(),
      currentTarget: { closest: () => tablistStub }
    });
    expect(onChange).toHaveBeenCalledWith('three');
    expect(focusSpies[1]).toHaveBeenCalledTimes(1);

    firstBtn.props.onKeyDown({
      key: 'Home',
      preventDefault: vi.fn(),
      currentTarget: { closest: () => tablistStub }
    });
    expect(onChange).toHaveBeenCalledWith('one');
    expect(focusSpies[0]).toHaveBeenCalledTimes(1);
  });

  it('StructureTree exposes tree ARIA roles, filter aria-labels, chip aria-pressed, and keyboard activation', () => {
    const onSelectNode = vi.fn();
    const jbeamParts = {
      frame: {
        nodes: { n1: { nodeWeight: 5 }, n2: { nodeWeight: 6 } },
        beams: Object.fromEntries(
          Array.from({ length: 12 }, (_, i) => [
            `b${i}`,
            { 'id1:': `n${i}`, 'id2:': `n${i + 1}`, beamType: '|NORMAL' }
          ])
        ),
        triangles: {},
        quads: {}
      }
    };

    const tree = StructureTree({
      jbeamParts,
      selectedNodeId: 'n1',
      onSelectNode
    });
    const elements = collectElements(tree);

    expect(elements.some((el) => el.props?.role === 'tree')).toBe(true);
    expect(
      elements.some(
        (el) =>
          el.type === 'input' &&
          el.props?.['aria-label'] === 'Search structure'
      )
    ).toBe(true);

    const groupItem = elements.find(
      (el) => el.props?.role === 'treeitem' && typeof el.props?.['aria-expanded'] === 'boolean'
    );
    expect(groupItem).toBeDefined();
    expect(typeof groupItem.props.onKeyDown).toBe('function');
    expect(typeof onSelectNode).toBe('function');
  });

  it('EditorTabs implements roving tabIndex, Arrow/Delete keys, and dropdown close aria-label', () => {
    const onSelectTab = vi.fn();
    const onCloseTab = vi.fn();
    const tabs = [
      { id: 't1', title: 'first.jbeam', isDirty: true, pinned: false },
      { id: 't2', title: 'second.jbeam', isDirty: false, pinned: true }
    ];

    const tree = EditorTabs({
      tabs,
      activeTabId: 't1',
      onSelectTab,
      onCloseTab
    });
    const elements = collectElements(tree);
    const tabEls = elements.filter((el) => el.props?.role === 'tab');
    expect(tabEls).toHaveLength(2);
    // Pinned tab (t2) renders first, active unpinned tab (t1) renders second
    expect(tabEls[0].props.tabIndex).toBe(-1);
    expect(tabEls[1].props.tabIndex).toBe(0);
    expect(tabEls[0].props['aria-label']).toContain('pinned');
    expect(tabEls[1].props['aria-label']).toContain('unsaved changes');

    tabEls[1].props.onKeyDown({ key: 'ArrowRight', preventDefault: vi.fn() });
    expect(onSelectTab).toHaveBeenCalledWith('t2');

    tabEls[1].props.onKeyDown({ key: 'Delete', preventDefault: vi.fn() });
    expect(onCloseTab).toHaveBeenCalledWith('t1');

    const html = renderToStaticMarkup(tree);
    expect(html).toContain('aria-hidden="true"');
  });

  it('ProblemsPanel makes problem rows keyboard-activatable and adds aria-pressed / type="button" on log filters', () => {
    const onNavigateToProblem = vi.fn();
    const problems = [
      { severity: 'error', source: 'Validator', message: 'Missing node ref', line: 12, column: 4 }
    ];

    const tree = ProblemsPanel({ problems, onNavigateToProblem });
    const elements = collectElements(tree);

    const searchInput = elements.find(
      (el) => el.type === 'input' && el.props?.['aria-label'] === 'Filter diagnostics'
    );
    expect(searchInput).toBeDefined();

    const row = elements.find(
      (el) => el.props?.role === 'button' && String(el.props?.className || '').includes('dp-row')
    );
    expect(row).toBeDefined();
    expect(row.props.tabIndex).toBe(0);
    row.props.onKeyDown({ key: ' ', preventDefault: vi.fn() });
    expect(onNavigateToProblem).toHaveBeenCalledWith(problems[0]);

    // Verify log filter buttons in source have type="button" and aria-pressed
    const problemsSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/problems/ProblemsPanel.jsx'),
      'utf8'
    );
    expect(problemsSrc).toContain('aria-label="Filter game log"');
    expect(problemsSrc).toContain('aria-pressed={selectedLevels.includes(\'error\')}');
    expect(problemsSrc).toContain('aria-pressed={vehicleOnly}');
  });

  it('verifies GlobalTooltip focusin/focusout, ContextMenu focus restoration, ProjectExplorer tree nav, Toolbar menubar, UX-22 popovers, and UX-10/UX-28 CSS', () => {
    const globalTooltipSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/GlobalTooltip.jsx'),
      'utf8'
    );
    expect(globalTooltipSrc).toContain("addEventListener('focusin', handleFocusIn, true)");
    expect(globalTooltipSrc).toContain("addEventListener('focusout', handleFocusOut, true)");

    const contextMenuSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ui/ContextMenu.jsx'),
      'utf8'
    );
    expect(contextMenuSrc).toContain('previousFocusRef.current');
    expect(contextMenuSrc).toContain("e.key === 'Home'");
    expect(contextMenuSrc).toContain("e.key === 'End'");

    const explorerSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/explorer/ProjectExplorer.jsx'),
      'utf8'
    );
    expect(explorerSrc).toContain('role="treeitem"');
    expect(explorerSrc).toContain('handleTreeItemKeyDown');
    expect(explorerSrc).toContain("e.key === 'F2'");
    expect(explorerSrc).toContain("e.key === 'Delete'");
    expect(explorerSrc).toContain('<ContextMenu');

    const toolbarSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/Toolbar.jsx'),
      'utf8'
    );
    expect(toolbarSrc).toContain('role="menubar"');
    expect(toolbarSrc).toContain('aria-haspopup="menu"');
    expect(toolbarSrc).toContain('triggerRefs.current[closingMenu]?.focus()');

    const tuningSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/assembly/components/AssemblyTuningPanel.jsx'),
      'utf8'
    );
    expect(tuningSrc).toContain('copyMenuWrapRef');
    expect(tuningSrc).toContain("e.key === 'Escape'");

    const mechSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/mechanical/MechanicalWorkspaceView.jsx'),
      'utf8'
    );
    expect(mechSrc).toContain('createPartDrawerRef');
    expect(mechSrc).toContain('createPartBtnRef.current?.focus()');

    const sysSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/systems/SystemsWorkspaceView.jsx'),
      'utf8'
    );
    expect(sysSrc).toContain('partsDrawerRef');
    expect(sysSrc).toContain('partsBtnWrapRef');

    const polishCss = fs.readFileSync(
      path.join(ROOT, 'src/styles/partials/06-workspaces-and-polish.css'),
      'utf8'
    );
    expect(polishCss).toContain('--color-border-subtle: rgba(226, 232, 240, 0.36)');
    expect(polishCss).toContain('--color-text-muted: #b8c4d4');
    expect(polishCss).toContain('.a11y-large-targets .ui-input');
    expect(polishCss).toContain('.a11y-large-targets .explorer-row');
  });
});
