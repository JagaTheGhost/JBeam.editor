import React, { useRef } from 'react';

/**
 * Shared top workspace header bar used by both JBeam (EditorTabs) and Assembly
 * (AssemblyWorkspaceHeader) so left/right viewport portal slots, tab strip,
 * and workspace-specific controls share one unified layout.
 */
export function UnifiedWorkspaceHeader({
  containerRef = null,
  className = '',
  tabBarRef = null,
  tabListAriaLabel = 'Open Tabs',
  tabsContent,
  afterTabsContent = null,
  rightControls = null,
  showRightSlot = true,
  children = null
}) {
  const internalTabBarRef = useRef(null);

  const assignTabBarRef = (el) => {
    internalTabBarRef.current = el;
    if (typeof tabBarRef === 'function') tabBarRef(el);
    else if (tabBarRef && typeof tabBarRef === 'object') tabBarRef.current = el;
  };

  const handleTabBarWheel = (e) => {
    const el = internalTabBarRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  return (
    <div ref={containerRef} className={`tab-bar-container ${className}`.trim()}>
      {/* Portaled View Modes button at the far left */}
      <div id="viewport-top-left-slot" className="tb-portal-slot tb-portal-left" />

      <div
        className="tab-bar"
        ref={assignTabBarRef}
        onWheel={handleTabBarWheel}
        role="tablist"
        aria-label={tabListAriaLabel}
      >
        {tabsContent}
      </div>

      {afterTabsContent}

      {(rightControls || showRightSlot) && (
        <div className="tab-bar-actions">
          {rightControls}
          {showRightSlot && <div id="viewport-top-right-slot" className="tb-portal-slot" />}
        </div>
      )}

      {children}
    </div>
  );
}

export default UnifiedWorkspaceHeader;
