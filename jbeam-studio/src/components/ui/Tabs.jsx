import React from 'react';

/**
 * Accessible Tabs primitive with Left/Right/Home/End arrow keyboard navigation.
 */
export function Tabs({
  tabs = [],
  activeTab,
  onChange,
  variant = 'panel',
  ariaLabel = 'Tabs',
  className = ''
}) {
  const handleKeyDown = (e, idx) => {
    if (
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowLeft' &&
      e.key !== 'Home' &&
      e.key !== 'End'
    ) {
      return;
    }
    e.preventDefault();
    const enabledTabs = tabs.filter((t) => !t.disabled);
    if (enabledTabs.length === 0) return;

    let nextTab = null;
    if (e.key === 'Home') {
      nextTab = enabledTabs[0];
    } else if (e.key === 'End') {
      nextTab = enabledTabs[enabledTabs.length - 1];
    } else {
      const curId = tabs[idx]?.id;
      const curEnabledIdx = enabledTabs.findIndex((t) => t.id === curId);
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextIdx = (curEnabledIdx + delta + enabledTabs.length) % enabledTabs.length;
      nextTab = enabledTabs[nextIdx];
    }

    if (nextTab) {
      onChange?.(nextTab.id);
      const tablist = e.currentTarget?.closest?.('[role="tablist"]');
      if (tablist) {
        const nextBtnIdx = enabledTabs.indexOf(nextTab);
        const tabButtons = tablist.querySelectorAll('[role="tab"]:not(:disabled)');
        tabButtons[nextBtnIdx]?.focus?.();
      }
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`ui-tabs ${variant === 'segmented' ? 'ui-tabs--segmented' : ''} ${className}`}
    >
      {tabs.map((tab, idx) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={tab.disabled}
            tabIndex={isActive ? 0 : -1}
            onClick={() => !tab.disabled && onChange?.(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`ui-tab-btn ${isActive ? 'is-active' : ''}`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && (
              <span className="ui-tab-badge">{tab.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Hairline Divider primitive ('horizontal' | 'vertical').
 */
export function Divider({ orientation = 'horizontal', className = '' }) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={`ui-divider ui-divider--${orientation} ${className}`}
    />
  );
}

export default Tabs;
