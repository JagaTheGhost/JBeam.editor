import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getSidebarPaneA11yProps,
  getSidebarStripA11yProps
} from '../src/utils/sidebarAccessibility.js';

function renderContainer(className, a11yProps) {
  return renderToStaticMarkup(
    React.createElement(
      'div',
      { className, ...a11yProps },
      React.createElement('button', { type: 'button' }, 'Action')
    )
  );
}

describe('Hidden Sidebar Accessibility (UX-07)', () => {
  it('1. Left expanded pane is inert when the left sidebar is closed', () => {
    const html = renderContainer('sidebar-pane-expanded', getSidebarPaneA11yProps(false));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('inert=""');
    expect(html).not.toContain('inert="false"');
  });

  it('2. Left expanded pane is not inert when the left sidebar is open', () => {
    const html = renderContainer('sidebar-pane-expanded', getSidebarPaneA11yProps(true));
    expect(html).toContain('aria-hidden="false"');
    expect(html).not.toContain('inert');
  });

  it('3. Left collapsed strip is inert when the left sidebar is open', () => {
    const html = renderContainer(
      'collapsed-sidebar-strip left-collapsed-strip',
      getSidebarStripA11yProps(true)
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('inert=""');
    expect(html).not.toContain('inert="false"');
  });

  it('4. Left collapsed strip is not inert when the left sidebar is closed', () => {
    const html = renderContainer(
      'collapsed-sidebar-strip left-collapsed-strip',
      getSidebarStripA11yProps(false)
    );
    expect(html).toContain('aria-hidden="false"');
    expect(html).not.toContain('inert');
  });

  it('5. Right expanded pane is inert when the right sidebar is closed', () => {
    const html = renderContainer('sidebar-pane-expanded', getSidebarPaneA11yProps(false));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('inert=""');
    expect(html).not.toContain('inert="false"');
  });

  it('6. Right expanded pane is not inert when the right sidebar is open', () => {
    const html = renderContainer('sidebar-pane-expanded', getSidebarPaneA11yProps(true));
    expect(html).toContain('aria-hidden="false"');
    expect(html).not.toContain('inert');
  });

  it('7. Right collapsed strip is inert when the right sidebar is open', () => {
    const html = renderContainer(
      'collapsed-sidebar-strip right-collapsed-strip',
      getSidebarStripA11yProps(true)
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('inert=""');
    expect(html).not.toContain('inert="false"');
  });

  it('8. Right collapsed strip is not inert when the right sidebar is closed', () => {
    const html = renderContainer(
      'collapsed-sidebar-strip right-collapsed-strip',
      getSidebarStripA11yProps(false)
    );
    expect(html).toContain('aria-hidden="false"');
    expect(html).not.toContain('inert');
  });
});
