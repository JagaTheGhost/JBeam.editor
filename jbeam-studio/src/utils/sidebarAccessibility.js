export function getSidebarPaneA11yProps(isOpen) {
  return {
    'aria-hidden': !isOpen,
    inert: !isOpen ? '' : undefined
  };
}

export function getSidebarStripA11yProps(isOpen) {
  return {
    'aria-hidden': isOpen,
    inert: isOpen ? '' : undefined
  };
}
