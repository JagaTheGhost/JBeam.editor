export interface DocsNavItem {
  title: string;
  slug: string;
}

export interface DocsNavGroup {
  title: string;
  slugPrefix: string;
  items: DocsNavItem[];
}

export const DOCS_NAV_GROUPS: DocsNavGroup[] = [
  {
    title: 'Getting Started',
    slugPrefix: 'getting-started',
    items: [
      { title: 'Introduction', slug: 'getting-started/introduction' },
      { title: 'What is JBeam.editor?', slug: 'getting-started/what-is-jbeam-editor' },
      { title: 'Installation', slug: 'getting-started/installation' },
      { title: 'First Launch', slug: 'getting-started/first-launch' },
      { title: 'Interface Overview', slug: 'getting-started/interface-overview' },
      { title: 'Your First JBeam Project', slug: 'getting-started/your-first-jbeam-project' },
    ],
  },
  {
    title: 'Workspaces',
    slugPrefix: 'workspaces',
    items: [
      { title: 'Workspace Overview', slug: 'workspaces/workspace-overview' },
      { title: 'JBeam Editor', slug: 'workspaces/jbeam-editor' },
      { title: '3D Viewport', slug: 'workspaces/3d-viewport' },
      { title: 'Structure Tree', slug: 'workspaces/structure-tree' },
      { title: 'Mechanical Workspace', slug: 'workspaces/mechanical-workspace' },
      { title: 'Parts Library', slug: 'workspaces/parts-library' },
      { title: 'Systems Workspace', slug: 'workspaces/systems-workspace' },
    ],
  },
  {
    title: 'JBeam Editing',
    slugPrefix: 'jbeam-editing',
    items: [
      { title: 'Understanding JBeam', slug: 'jbeam-editing/understanding-jbeam' },
      { title: 'Nodes', slug: 'jbeam-editing/nodes' },
      { title: 'Beams', slug: 'jbeam-editing/beams' },
      { title: 'Triangles and Quads', slug: 'jbeam-editing/triangles-and-quads' },
      { title: 'Editing Workflows', slug: 'jbeam-editing/editing-workflows' },
      { title: 'Validation and Diagnostics', slug: 'jbeam-editing/validation-and-diagnostics' },
    ],
  },
  {
    title: '3D Tools',
    slugPrefix: '3d-tools',
    items: [
      { title: 'View Modes', slug: '3d-tools/view-modes' },
      { title: 'Part Isolation', slug: '3d-tools/part-isolation' },
      { title: 'Multi-Part Isolation', slug: '3d-tools/multi-part-isolation' },
      { title: 'Assembly Mode', slug: '3d-tools/assembly-mode' },
      { title: 'Camera and Navigation', slug: '3d-tools/camera-and-navigation' },
      { title: 'Blueprints', slug: '3d-tools/blueprints' },
    ],
  },
  {
    title: 'DAE Tools',
    slugPrefix: 'dae-tools',
    items: [
      { title: 'DAE Import', slug: 'dae-tools/dae-import' },
      { title: 'Submesh Explorer', slug: 'dae-tools/submesh-explorer' },
      { title: 'Materials and Textures', slug: 'dae-tools/materials-and-textures' },
      { title: 'DAE to JBeam Workflow', slug: 'dae-tools/dae-to-jbeam-workflow' },
      { title: 'Mesh Selection and Snapping', slug: 'dae-tools/mesh-selection-and-snapping' },
    ],
  },
  {
    title: 'BeamNG Integration',
    slugPrefix: 'beamng-integration',
    items: [
      { title: 'Configuring BeamNG.drive', slug: 'beamng-integration/configuring-beamng-drive' },
      { title: 'Vehicle Parts', slug: 'beamng-integration/vehicle-parts' },
      { title: 'Game Integration', slug: 'beamng-integration/game-integration' },
      { title: 'Gridmap Testing', slug: 'beamng-integration/gridmap-testing' },
      { title: 'SimConnection', slug: 'beamng-integration/simconnection' },
      { title: 'Troubleshooting', slug: 'beamng-integration/troubleshooting' },
    ],
  },
  {
    title: 'Reference',
    slugPrefix: 'reference',
    items: [
      { title: 'Keyboard Shortcuts', slug: 'reference/keyboard-shortcuts' },
      { title: 'Supported File Formats', slug: 'reference/supported-file-formats' },
      { title: 'FAQ', slug: 'reference/faq' },
      { title: 'Troubleshooting', slug: 'reference/troubleshooting' },
    ],
  },
];

export const FLAT_DOCS_NAV: Array<DocsNavItem & { group: string }> = DOCS_NAV_GROUPS.flatMap(
  (group) => group.items.map((item) => ({ ...item, group: group.title }))
);

export function getPrevNextDocs(slug: string): {
  prev: (DocsNavItem & { group: string }) | null;
  next: (DocsNavItem & { group: string }) | null;
} {
  const index = FLAT_DOCS_NAV.findIndex((item) => item.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: index > 0 ? FLAT_DOCS_NAV[index - 1] : null,
    next: index < FLAT_DOCS_NAV.length - 1 ? FLAT_DOCS_NAV[index + 1] : null,
  };
}
