import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ViewportToolShelf } from '../src/features/viewport/components/ViewportToolShelf.jsx';
import { SystemsLeftPane } from '../src/features/systems/SystemsWorkspaceView.jsx';
import { findTooltipTarget } from '../src/components/GlobalTooltip.jsx';

function makeElement({
  tagName = 'BUTTON',
  attrs = {},
  classes = [],
  childNodes = [],
  parentElement = null,
  style = {},
  hasToolTooltipDescendant = false
} = {}) {
  const attrMap = new Map(Object.entries(attrs));
  const classSet = new Set(classes);
  return {
    nodeType: 1,
    tagName,
    style,
    childNodes,
    parentElement,
    classList: {
      contains: (cls) => classSet.has(cls)
    },
    querySelector: (sel) => (sel === '.tool-tooltip' && hasToolTooltipDescendant ? {} : null),
    hasAttribute: (k) => attrMap.has(k),
    getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
    setAttribute: (k, v) => attrMap.set(k, String(v)),
    removeAttribute: (k) => attrMap.delete(k)
  };
}

describe('Icon-Only Accessible Names & GlobalTooltip Preservation (UX-08)', () => {
  it('renders meaningful aria-labels on all 6 ViewportToolShelf controls', () => {
    const html = renderToStaticMarkup(
      React.createElement(ViewportToolShelf, {
        currentTool: 'select',
        handleSetTool: () => {},
        isReadOnlyMode: false,
        focusConnectedTopology: false,
        setFocusConnectedTopology: () => {},
        selectedNodeId: null,
        multiSelectedNodes: [],
        handleExtrudeSelected: () => {},
        handleQuickConnectSelected: () => {},
        selectedBeamKey: null,
        handleSubdivideSelectedBeam: () => {},
        selectedSurfaceInfo: null,
        handleDeleteClick: () => {},
        viewportSource: 'openTabs',
        nonActiveViewType: 'cadWire',
        onChangeNonActiveViewType: () => {},
        onAutoLinkMounts: () => {},
        autoMountPreview: null,
        onToggleAutoMountPreview: () => {},
        nodeCollisionCount: 2,
        collidingNodes: [],
        onPrefixActiveNodes: () => {},
        showClashPopover: true,
        setShowClashPopover: () => {},
        clashMenuRef: { current: null },
        suggestedPrefix: 'fr_'
      })
    );

    expect(html).toContain('aria-label="CAD wireframe"');
    expect(html).toContain('aria-label="Toggle joints view"');
    expect(html).toContain('aria-label="Toggle cross-beams"');
    expect(html).toContain('aria-label="Auto-mount preview"');
    expect(html).toContain('aria-label="Show clashes (2)"');
    expect(html).toContain('aria-label="Close clash details"');
  });

  it('renders contextual aria-labels on all 5 SystemsLeftPane item action buttons', () => {
    const html = renderToStaticMarkup(
      React.createElement(SystemsLeftPane, {
        overview: {
          triggers: [],
          lights: [],
          props: [{ uid: 'p1', name: 'steering_wheel', func: 'steering', partName: 'steer' }],
          cameras: [{ uid: 'c1', name: 'driver', kind: 'camera', fov: 65, partName: 'body' }],
          glowMaps: [{ uid: 'g1', materialKey: 'headlight_L', partName: 'lights' }],
          openables: [],
          allParts: []
        },
        activeFilter: 'all',
        defaultExpanded: {
          triggers: true,
          lights: true,
          props: true,
          cameras: true,
          glowMaps: true
        }
      })
    );

    expect(html).toContain('aria-label="Focus prop steering_wheel in 3D"');
    expect(html).toContain('aria-label="Edit prop steering_wheel code"');
    expect(html).toContain('aria-label="Focus camera driver in 3D"');
    expect(html).toContain('aria-label="Edit camera driver code"');
    expect(html).toContain('aria-label="Edit GlowMap headlight_L code"');
  });

  it('copies title to aria-label for title-only icon buttons and preserves data-tooltip', () => {
    const iconChild = makeElement({ tagName: 'SVG', attrs: { 'aria-hidden': 'true' } });
    const btn = makeElement({
      attrs: { title: 'Save active file' },
      childNodes: [iconChild]
    });

    const match = findTooltipTarget(btn);
    expect(match).toEqual({ el: btn, text: 'Save active file' });
    expect(btn.getAttribute('aria-label')).toBe('Save active file');
    expect(btn.getAttribute('data-tooltip')).toBe('Save active file');
    expect(btn.hasAttribute('title')).toBe(false);
  });

  it('never overwrites an existing aria-label or aria-labelledby', () => {
    const btnWithLabel = makeElement({
      attrs: { title: 'Tooltip text', 'aria-label': 'Explicit label' }
    });
    const match1 = findTooltipTarget(btnWithLabel);
    expect(match1).toEqual({ el: btnWithLabel, text: 'Tooltip text' });
    expect(btnWithLabel.getAttribute('aria-label')).toBe('Explicit label');

    const btnWithLabelledBy = makeElement({
      attrs: { title: 'Tooltip text', 'aria-labelledby': 'heading-id' }
    });
    const match2 = findTooltipTarget(btnWithLabelledBy);
    expect(match2).toEqual({ el: btnWithLabelledBy, text: 'Tooltip text' });
    expect(btnWithLabelledBy.hasAttribute('aria-label')).toBe(false);
    expect(btnWithLabelledBy.getAttribute('aria-labelledby')).toBe('heading-id');
  });

  it('does not add redundant aria-label when visible text exists, and ignores hidden descendant text', () => {
    const visibleBtn = makeElement({
      attrs: { title: 'Save all changes' },
      childNodes: [{ nodeType: 3, textContent: 'Save' }]
    });
    findTooltipTarget(visibleBtn);
    expect(visibleBtn.hasAttribute('aria-label')).toBe(false);

    const hiddenSpan = makeElement({
      tagName: 'SPAN',
      style: { display: 'none' },
      childNodes: [{ nodeType: 3, textContent: 'Hidden text' }]
    });
    const iconOnlyWithHidden = makeElement({
      attrs: { title: 'Visible tooltip' },
      childNodes: [hiddenSpan]
    });
    findTooltipTarget(iconOnlyWithHidden);
    expect(iconOnlyWithHidden.getAttribute('aria-label')).toBe('Visible tooltip');
  });

  it('handles empty and whitespace-only titles safely', () => {
    const emptyBtn = makeElement({ attrs: { title: '' } });
    expect(findTooltipTarget(emptyBtn)).toBeNull();
    expect(emptyBtn.hasAttribute('aria-label')).toBe(false);
    expect(emptyBtn.hasAttribute('data-tooltip')).toBe(false);

    const spaceBtn = makeElement({ attrs: { title: '   ' } });
    expect(findTooltipTarget(spaceBtn)).toBeNull();
    expect(spaceBtn.hasAttribute('aria-label')).toBe(false);
    expect(spaceBtn.hasAttribute('data-tooltip')).toBe(false);
  });

  it('excludes .blender-tool-btn and .tool-tooltip before any title mutation', () => {
    const shelfBtn = makeElement({
      classes: ['blender-tool-btn'],
      attrs: { title: 'Select (W)' },
      hasToolTooltipDescendant: true
    });
    expect(findTooltipTarget(shelfBtn)).toBeNull();
    expect(shelfBtn.getAttribute('title')).toBe('Select (W)');
    expect(shelfBtn.hasAttribute('data-tooltip')).toBe(false);
    expect(shelfBtn.hasAttribute('aria-label')).toBe(false);

    const inlineTip = makeElement({
      classes: ['tool-tooltip'],
      attrs: { title: 'Inline tip' },
      parentElement: shelfBtn
    });
    expect(findTooltipTarget(inlineTip)).toBeNull();
    expect(inlineTip.getAttribute('title')).toBe('Inline tip');
    expect(shelfBtn.getAttribute('title')).toBe('Select (W)');
  });
});
