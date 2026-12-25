import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Button,
  IconButton,
  Input,
  NumberInput,
  Checkbox,
  Toggle,
  RadioGroup,
  RangeSlider,
  Tabs,
  Divider,
  Spinner,
  EmptyState,
  ValidationBanner,
  Tooltip,
  CustomSelect
} from '../src/components/ui/index.js';
import {
  MeshIcon,
  LayersIcon,
  CubeIcon,
  ObjModelIcon,
  SettingsIcon,
  GearboxIcon,
  CloseIcon
} from '../src/components/Icons.jsx';

describe('Shared UI Primitives (Phase 2)', () => {
  it('renders Button variants, sizes, loading, and disabled states', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Button,
        { variant: 'primary', size: 'lg', loading: true },
        'Save'
      )
    );
    expect(html).toContain('ui-btn--primary');
    expect(html).toContain('ui-btn--lg');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('ui-spinner');
  });

  it('renders IconButton with accessible label and tooltip', () => {
    const html = renderToStaticMarkup(
      React.createElement(IconButton, {
        icon: React.createElement(CloseIcon, { size: 12 }),
        ariaLabel: 'Close dialog',
        tooltip: 'Close (Esc)',
        variant: 'ghost',
        size: 'sm'
      })
    );
    expect(html).toContain('ui-icon-btn');
    expect(html).toContain('aria-label="Close dialog"');
    expect(html).toContain('data-tooltip="Close (Esc)"');
  });

  it('renders Input with search clear button, readonly, and invalid states', () => {
    const html = renderToStaticMarkup(
      React.createElement(Input, {
        type: 'search',
        value: 'bastion',
        onChange: () => {},
        onClear: () => {},
        invalid: true,
        errorMessage: 'Invalid filter'
      })
    );
    expect(html).toContain('ui-input--has-left');
    expect(html).toContain('ui-input--has-clear');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-label="Clear input"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Invalid filter');
  });

  it('renders NumberInput (NumberStepper) with accessible step buttons', () => {
    const html = renderToStaticMarkup(
      React.createElement(NumberInput, { value: 5, min: 1, max: 10, onChange: () => {} })
    );
    expect(html).toContain('dark-number-stepper');
    expect(html).toContain('aria-label="Increase value"');
    expect(html).toContain('aria-label="Decrease value"');
  });

  it('renders Checkbox, Toggle, and RadioGroup with ARIA semantics', () => {
    const cbHtml = renderToStaticMarkup(
      React.createElement(Checkbox, {
        checked: false,
        indeterminate: true,
        label: 'Select group',
        onChange: () => {}
      })
    );
    expect(cbHtml).toContain('aria-checked="mixed"');
    expect(cbHtml).toContain('is-indeterminate');

    const toggleHtml = renderToStaticMarkup(
      React.createElement(Toggle, {
        checked: true,
        ariaLabel: 'Enable X-Mirror',
        onChange: () => {}
      })
    );
    expect(toggleHtml).toContain('role="switch"');
    expect(toggleHtml).toContain('aria-checked="true"');
    expect(toggleHtml).toContain('is-checked');

    const radioHtml = renderToStaticMarkup(
      React.createElement(RadioGroup, {
        name: 'proj',
        value: 'ortho',
        ariaLabel: 'Projection',
        options: [
          { value: 'persp', label: 'Perspective' },
          { value: 'ortho', label: 'Orthographic' }
        ],
        onChange: () => {}
      })
    );
    expect(radioHtml).toContain('role="radiogroup"');
    expect(radioHtml).toContain('checked=""');
  });

  it('renders RangeSlider with computed percentage and formatted badge', () => {
    const html = renderToStaticMarkup(
      React.createElement(RangeSlider, {
        value: 0.5,
        min: 0,
        max: 1,
        step: 0.05,
        decimals: 2,
        suffix: 'x',
        ariaLabel: 'Opacity',
        onChange: () => {}
      })
    );
    expect(html).toContain('--slider-pct:50%');
    expect(html).toContain('0.50x');
    expect(html).toContain('aria-label="Opacity"');
  });

  it('renders Tabs with ARIA tablist/tab and handles ArrowRight keyboard navigation', () => {
    const onChange = vi.fn();
    const tabs = [
      { id: 'a', label: 'Tab A' },
      { id: 'b', label: 'Tab B', disabled: true },
      { id: 'c', label: 'Tab C' }
    ];
    const el = Tabs({ tabs, activeTab: 'a', onChange, variant: 'segmented' });
    const html = renderToStaticMarkup(el);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('ui-tabs--segmented');
    expect(html).toContain('aria-selected="true"');

    // Simulate ArrowRight on Tab A -> skips disabled Tab B -> selects Tab C
    const firstBtn = el.props.children[0];
    firstBtn.props.onKeyDown({ key: 'ArrowRight', preventDefault: vi.fn() });
    expect(onChange).toHaveBeenCalledWith('c');

    const divHtml = renderToStaticMarkup(React.createElement(Divider, { orientation: 'vertical' }));
    expect(divHtml).toContain('role="separator"');
    expect(divHtml).toContain('aria-orientation="vertical"');
  });

  it('renders Feedback primitives (Spinner, EmptyState, ValidationBanner, Tooltip)', () => {
    const spHtml = renderToStaticMarkup(React.createElement(Spinner, { label: 'Loading...' }));
    expect(spHtml).toContain('role="status"');
    expect(spHtml).toContain('Loading...');

    const emptyHtml = renderToStaticMarkup(
      React.createElement(EmptyState, { title: 'No Data', description: 'Open a file' })
    );
    expect(emptyHtml).toContain('ui-empty-title');

    const bannerHtml = renderToStaticMarkup(
      React.createElement(ValidationBanner, { severity: 'error' }, 'Parse failed')
    );
    expect(bannerHtml).toContain('role="alert"');
    expect(bannerHtml).toContain('ui-banner--error');

    const tipHtml = renderToStaticMarkup(
      React.createElement(
        Tooltip,
        { content: 'Help', position: 'right' },
        React.createElement('button', { type: 'button' }, '?')
      )
    );
    expect(tipHtml).toContain('data-tooltip="Help"');
    expect(tipHtml).toContain('data-tooltip-pos="right"');
  });

  it('renders CustomSelect with listbox ARIA attributes', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        CustomSelect,
        { value: 'a', onChange: () => {} },
        React.createElement('option', { value: 'a' }, 'Option A'),
        React.createElement('option', { value: 'b' }, 'Option B')
      )
    );
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Option A');
  });

  it('consolidates duplicate icon definitions in Icons.jsx without breaking exports', () => {
    expect(renderToStaticMarkup(React.createElement(LayersIcon, { size: 16 }))).toBe(
      renderToStaticMarkup(React.createElement(MeshIcon, { size: 16 }))
    );
    expect(renderToStaticMarkup(React.createElement(ObjModelIcon, { size: 16 }))).toBe(
      renderToStaticMarkup(React.createElement(CubeIcon, { size: 16 }))
    );
    expect(renderToStaticMarkup(React.createElement(GearboxIcon, { size: 14 }))).toBe(
      renderToStaticMarkup(React.createElement(SettingsIcon, { size: 14 }))
    );
  });
});
