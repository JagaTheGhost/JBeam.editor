export const SITE = {
  name: 'JBeam.editor',
  tagline: 'Make it. Drive it.',
  description:
    'A dedicated desktop workspace for editing, visualizing, and exploring BeamNG.drive .jbeam vehicle physics and structures.',
  version: '0.6.0',
  latestPublicVersion: '0.5.0',
  license: 'MIT',
  author: 'Jagadeeswaran A',
  email: 'jbeameditor.contact@gmail.com',
} as const;

export const EXTERNAL_LINKS = {
  github: 'https://github.com/JagaTheGhost/JBeam.editor',
  githubReleases: 'https://github.com/JagaTheGhost/JBeam.editor/releases',
  githubIssues: 'https://github.com/JagaTheGhost/JBeam.editor/issues/new/choose',
  githubDiscussions: 'https://github.com/JagaTheGhost/JBeam.editor/discussions',
  githubAnnouncements: 'https://github.com/JagaTheGhost/JBeam.editor/discussions/categories/announcements',
  githubWiki: 'https://github.com/JagaTheGhost/JBeam.editor/wiki',
  githubContributing: 'https://github.com/JagaTheGhost/JBeam.editor/blob/main/CONTRIBUTING.md',
  githubLicense: 'https://github.com/JagaTheGhost/JBeam.editor/blob/main/LICENSE',
  githubPrivacy: 'https://github.com/JagaTheGhost/JBeam.editor/blob/main/docs/legal/PRIVACY_POLICY.md',
  githubTerms: 'https://github.com/JagaTheGhost/JBeam.editor/blob/main/docs/legal/TERMS_OF_USE.md',
  githubDataRetention: 'https://github.com/JagaTheGhost/JBeam.editor/blob/main/docs/legal/DATA_RETENTION.md',
  githubContributorGuidelines:
    'https://github.com/JagaTheGhost/JBeam.editor/blob/main/docs/legal/CONTRIBUTOR_GUIDELINES.md',
  githubFeedbackDocs:
    'https://github.com/JagaTheGhost/JBeam.editor/blob/main/docs/FEEDBACK_AND_DIAGNOSTICS.md',
  githubBrandGuidelines:
    'https://github.com/JagaTheGhost/JBeam.editor/blob/main/BRAND_GUIDELINES.md',
  githubSecurity: 'https://github.com/JagaTheGhost/JBeam.editor/blob/main/SECURITY.md',
  githubCodeOfConduct: 'https://github.com/JagaTheGhost/JBeam.editor/blob/main/CODE_OF_CONDUCT.md',
  githubSponsors: 'https://github.com/sponsors/JagaTheGhost',
  microsoftStore: 'https://apps.microsoft.com/detail/9PCD44K9GSBQ',
  discord: 'https://discord.gg/znwnuWFR',
  reddit: 'https://www.reddit.com/r/jbeameditor/',
} as const;

export const BEAMNG_LINKS = {
  website: 'https://www.beamng.com/',
  steam: 'https://store.steampowered.com/app/284160/BeamNGdrive/',
  docs: 'https://documentation.beamng.com/',
  introJbeam: 'https://documentation.beamng.com/modding/vehicle/intro_jbeam/',
  vehicleSystem: 'https://documentation.beamng.com/modding/vehicle/vehicle_system/',
  jbeamSections: 'https://documentation.beamng.com/modding/vehicle/sections/',
  vehicleModding: 'https://documentation.beamng.com/modding/vehicle/',
  moddingPortal: 'https://documentation.beamng.com/modding/',
  materials: 'https://documentation.beamng.com/modding/materials/',
  programming: 'https://documentation.beamng.com/modding/programming/',
  moddingGuidelines: 'https://www.beamng.com/game/support/policies/modding-guidelines/',
  forums: 'https://www.beamng.com/forums/',
  modRepository: 'https://www.beamng.com/resources/',
  support: 'https://support.beamng.com/',
} as const;

export const NAV_LINKS = [
  { label: 'Features', href: '/features' },
  { label: 'Videos', href: '/videos' },
  { label: 'Documentation', href: '/docs' },
  { label: 'Resources', href: '/resources' },
  { label: 'Community', href: '/community' },
  { label: 'Changelog', href: '/changelog' },
] as const;

export interface FooterLinkItem {
  label: string;
  href: string;
  external?: boolean;
  icon?: string;
}

export interface FooterColumn {
  title: string;
  links: FooterLinkItem[];
}

export const FOOTER_COLUMNS: FooterColumn[] = [
  {
    title: 'Product',
    links: [
      {
        label: 'Microsoft Store',
        href: EXTERNAL_LINKS.microsoftStore,
        external: true,
        icon: '/images/icons/microsoft-store.png',
      },
      {
        label: 'Install Guide',
        href: '/download',
        icon: '/images/icons/install.png',
      },
      {
        label: 'Features',
        href: '/features',
        icon: '/images/icons/features.png',
      },
      {
        label: 'Videos & Tutorials',
        href: '/videos',
        icon: '/images/icons/youtube.png',
      },
      {
        label: 'Changelog',
        href: '/changelog',
        icon: '/images/icons/changelog.png',
      },
    ],
  },
  {
    title: 'Documentation',
    links: [
      { label: 'User Manual', href: '/docs', icon: '/images/icons/document.png' },
      {
        label: 'Getting Started',
        href: '/docs/getting-started/introduction',
        icon: '/images/icons/document.png',
      },
      {
        label: 'JBeam Editing',
        href: '/docs/jbeam-editing/understanding-jbeam',
        icon: '/images/icons/document.png',
      },
      {
        label: 'BeamNG Integration',
        href: '/docs/beamng-integration/configuring-beamng-drive',
        icon: '/images/icons/document.png',
      },
      {
        label: 'BeamNG Resources',
        href: '/resources',
        icon: '/images/icons/document.png',
      },
    ],
  },
  {
    title: 'Project & Legal',
    links: [
      {
        label: 'Privacy Policy',
        href: '/legal/privacy-policy',
        icon: '/images/icons/privacy.png',
      },
      {
        label: 'Terms of Use',
        href: '/legal/terms-of-use',
        icon: '/images/icons/license.png',
      },
      {
        label: 'Data Retention',
        href: '/legal/data-retention',
        icon: '/images/icons/document.png',
      },
      {
        label: 'Feedback & Diagnostics',
        href: '/legal/feedback-and-diagnostics',
        icon: '/images/icons/issue.png',
      },
      {
        label: 'Brand Guidelines',
        href: '/brand-guidelines',
        icon: '/images/icons/license.png',
      },
      {
        label: 'Contact',
        href: `mailto:${SITE.email}`,
        external: true,
        icon: '/images/icons/mail.png',
      },
    ],
  },
];

export const FOOTER_COMMUNITY_ICONS = [
  {
    label: 'Community Hub',
    href: '/community',
    icon: '/images/icons/community.png',
    colorIcon: '/images/icons/community-color.png',
    brandBg: 'hover:bg-[#5b9bdf]/15 active:bg-[#5b9bdf]/25 data-[clicked=true]:bg-[#5b9bdf]/25',
    external: false,
  },
  {
    label: 'GitHub Repository',
    href: EXTERNAL_LINKS.github,
    icon: '/images/icons/github.png',
    colorIcon: '/images/icons/github-color.png',
    brandBg: 'hover:bg-white/10 active:bg-white/15 data-[clicked=true]:bg-white/15',
    external: true,
  },
  {
    label: 'Discord Server',
    href: EXTERNAL_LINKS.discord,
    icon: '/images/icons/discord.png',
    colorIcon: '/images/icons/discord-color.png',
    brandBg: 'hover:bg-[#5865F2]/18 active:bg-[#5865F2]/28 data-[clicked=true]:bg-[#5865F2]/28',
    external: true,
  },
  {
    label: 'Reddit (r/jbeameditor)',
    href: EXTERNAL_LINKS.reddit,
    icon: '/images/icons/reddit.png',
    colorIcon: '/images/icons/reddit-color.png',
    brandBg: 'hover:bg-[#FF4500]/15 active:bg-[#FF4500]/25 data-[clicked=true]:bg-[#FF4500]/25',
    external: true,
  },
  {
    label: 'YouTube Channel',
    href: 'https://www.youtube.com/@GHOST_J005',
    icon: '/images/icons/youtube.png',
    colorIcon: '/images/icons/youtube-color.png',
    brandBg: 'hover:bg-[#FF0000]/15 active:bg-[#FF0000]/25 data-[clicked=true]:bg-[#FF0000]/25',
    external: true,
  },
] as const;
