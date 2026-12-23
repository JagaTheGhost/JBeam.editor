export const VIDEO_CATEGORIES = [
  'All',
  'Tutorials',
  'Features',
  'Development',
  'Showcases',
  'Shorts',
  'Livestreams',
] as const;

export type VideoCategoryFilter = (typeof VIDEO_CATEGORIES)[number];
export type VideoCategory = Exclude<VideoCategoryFilter, 'All'>;

export interface YouTubeConfig {
  /** YouTube channel handle (e.g. '@GHOST_J005'). */
  channelHandle: string;
  /** Resolved YouTube Channel ID for @GHOST_J005. */
  channelId: string;
  /** Public YouTube channel URL. */
  channelUrl: string;
  /**
   * Optional 11-character YouTube video ID to pin as the Featured Video on /videos.
   * Leave as `null` to automatically feature the latest valid upload.
   */
  featuredVideoId: string | null;
  /** Number of latest videos shown in the homepage "From the Workshop" section. */
  homepageCount: number;
  /** Number of videos shown per page/batch on /videos before clicking "Load More". */
  videosPerPage: number;
  /**
   * Manual category assignments keyed by 11-character YouTube video ID.
   * Example:
   *   'IpiMmtJsGsw': 'Development',
   *   '0QHGm84K3cQ': 'Showcases',
   */
  manualCategories: Record<string, VideoCategory>;
}

/**
 * Central YouTube integration configuration.
 *
 * Feed refresh behavior:
 * - Videos are fetched from YouTube's public Atom RSS feed at build time
 *   (`https://www.youtube.com/feeds/videos.xml?channel_id=...`).
 * - The last valid feed response is cached in `node_modules/.cache/jbeam-youtube.json`
 *   so temporary YouTube 503s or offline builds fall back gracefully without failing.
 * - Re-running `npm run build` (or restarting `npm run dev`) refreshes the feed.
 */
export const YOUTUBE_CONFIG: YouTubeConfig = {
  channelHandle: '@GHOST_J005',
  channelId: 'UCu7ZcNrT7rgoCx29qwcpX-A',
  channelUrl: 'https://www.youtube.com/@GHOST_J005',
  featuredVideoId: null,
  homepageCount: 3,
  videosPerPage: 9,
  manualCategories: {
    IpiMmtJsGsw: 'Development',
    tWf_3XByOUg: 'Development',
    '5yPnICo_os4': 'Showcases',
    mlEUdA4MwD4: 'Development',
    '0QHGm84K3cQ': 'Showcases',
  },
};
