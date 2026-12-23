/**
 * Central project metrics configuration.
 *
 * `monthlyDownloads` represents the reported total across distribution channels
 * (not exclusively Microsoft Store). Update this single string to change the
 * homepage Downloads statistic; the count-up animation parses its numeric prefix.
 */
export const PROJECT_METRICS = {
  monthlyDownloads: '150+',
  monthlyDownloadsLabel: 'Downloads last month',
} as const;

/**
 * Verified Microsoft Store metrics configuration.
 *
 * Partner Center analytics (acquisitions/installs, ratings, written reviews) are
 * developer-side metrics not exposed via an unauthenticated public API.
 * Only populate these fields with verified numbers from Partner Center.
 * When any value is `null`, it is omitted from the UI.
 */
export interface StoreMetricsConfig {
  acquisitions: number | null;
  rating: number | null;
  reviewCount: number | null;
  lastUpdated: string | null;
}

export const STORE_METRICS: StoreMetricsConfig = {
  acquisitions: null,
  rating: null,
  reviewCount: null,
  lastUpdated: null,
};
