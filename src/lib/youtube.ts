import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { YOUTUBE_CONFIG, type VideoCategory } from '../config/youtube';

export interface YouTubeVideo {
  id: string;
  title: string;
  publishedAt: string;
  publishedTimestamp: number;
  viewCount: number | null;
  watchUrl: string;
  thumbnailUrl: string;
  fallbackThumbnailUrl: string;
  channelTitle: string;
  category: VideoCategory | null;
}

export interface YouTubeFeedResult {
  videos: YouTubeVideo[];
  channelTitle: string;
  channelUrl: string;
  source: 'live' | 'cache' | 'unavailable';
  fetchedAt: string | null;
}

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
const CACHE_PATH = fileURLToPath(
  new URL('../../node_modules/.cache/jbeam-youtube.json', import.meta.url)
);
const FALLBACK_CACHE_PATH = fileURLToPath(
  new URL('../data/youtube-cache.json', import.meta.url)
);

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    );
}

export function formatVideoDate(isoDate: string): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(timestamp));
}

function classifyVideo(
  id: string,
  title: string,
  rawLink: string,
  description: string,
  manualCategories: Record<string, VideoCategory>
): VideoCategory | null {
  if (manualCategories[id]) {
    return manualCategories[id];
  }

  const combined = `${title} ${description}`.toLowerCase();
  if (rawLink.includes('/shorts/') || /#shorts\b/.test(combined)) {
    return 'Shorts';
  }
  if (/\b(livestream|live stream|stream vod)\b/.test(combined)) {
    return 'Livestreams';
  }

  return null;
}

export function parseYouTubeFeedXml(
  xml: string,
  manualCategories: Record<string, VideoCategory> = YOUTUBE_CONFIG.manualCategories
): { channelTitle: string; videos: YouTubeVideo[] } {
  if (!xml || typeof xml !== 'string' || !xml.includes('<feed')) {
    return { channelTitle: YOUTUBE_CONFIG.channelHandle, videos: [] };
  }

  const feedTitleRaw = xml.match(/<feed[\s\S]*?<title>([^<]+)<\/title>/)?.[1];
  const channelTitle = feedTitleRaw
    ? decodeXmlEntities(feedTitleRaw.trim())
    : YOUTUBE_CONFIG.channelHandle;

  const seenIds = new Set<string>();
  const videos: YouTubeVideo[] = [];

  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = match[1];
    const rawId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() ?? '';
    if (!VIDEO_ID_RE.test(rawId) || seenIds.has(rawId)) continue;

    const rawTitle = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() ?? '';
    if (!rawTitle) continue;

    const title = decodeXmlEntities(rawTitle);
    const rawPublished = entry.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() ?? '';
    const parsedTime = Date.parse(rawPublished);
    const publishedTimestamp = Number.isNaN(parsedTime) ? 0 : parsedTime;
    const publishedAt = Number.isNaN(parsedTime) ? '' : new Date(parsedTime).toISOString();

    const rawLink =
      entry.match(/<link[^>]+rel="alternate"[^>]+href="([^"]+)"/)?.[1]?.trim() ?? '';
    const rawThumb =
      entry.match(/<media:thumbnail[^>]+url="([^"]+)"/)?.[1]?.trim() ?? '';
    const rawViews =
      entry.match(/<media:statistics[^>]+views="(\d+)"/)?.[1]?.trim() ?? '';
    const parsedViews = rawViews ? Number.parseInt(rawViews, 10) : Number.NaN;
    const viewCount = Number.isNaN(parsedViews) ? null : parsedViews;
    const rawDesc =
      entry.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1]?.trim() ?? '';
    const description = rawDesc ? decodeXmlEntities(rawDesc) : '';

    const fallbackThumb = rawThumb || `https://i.ytimg.com/vi/${rawId}/hqdefault.jpg`;

    seenIds.add(rawId);
    videos.push({
      id: rawId,
      title,
      publishedAt,
      publishedTimestamp,
      viewCount,
      watchUrl: `https://www.youtube.com/watch?v=${rawId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${rawId}/maxresdefault.jpg`,
      fallbackThumbnailUrl: fallbackThumb,
      channelTitle,
      category: classifyVideo(rawId, title, rawLink, description, manualCategories),
    });
  }

  videos.sort((a, b) => b.publishedTimestamp - a.publishedTimestamp);
  return { channelTitle, videos };
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveChannelId(): Promise<string | null> {
  if (CHANNEL_ID_RE.test(YOUTUBE_CONFIG.channelId)) {
    return YOUTUBE_CONFIG.channelId;
  }
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/${YOUTUBE_CONFIG.channelHandle.replace(/^@?/, '@')}`
    );
    if (!res.ok) return null;
    const html = await res.text();
    const match =
      html.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/) ||
      html.match(/<meta itemprop="identifier" content="(UC[a-zA-Z0-9_-]{22})"/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function readCache(): YouTubeFeedResult | null {
  for (const candidate of [CACHE_PATH, FALLBACK_CACHE_PATH]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (!Array.isArray(parsed?.videos) || parsed.videos.length === 0) continue;
      return {
        videos: parsed.videos,
        channelTitle: parsed.channelTitle || YOUTUBE_CONFIG.channelHandle,
        channelUrl: YOUTUBE_CONFIG.channelUrl,
        source: 'cache',
        fetchedAt: parsed.fetchedAt ?? null,
      };
    } catch {
      // Try next cache candidate
    }
  }
  return null;
}

function writeCache(result: YouTubeFeedResult): void {
  try {
    fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    fs.writeFileSync(CACHE_PATH, JSON.stringify(result, null, 2), 'utf8');
  } catch {
    // Non-fatal: cache write is best-effort
  }
}

let inMemoryFeed: YouTubeFeedResult | null = null;
let inFlightFeed: Promise<YouTubeFeedResult> | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getChannelVideos(): Promise<YouTubeFeedResult> {
  if (inMemoryFeed && inMemoryFeed.videos.length > 0) {
    return inMemoryFeed;
  }
  if (inFlightFeed) return inFlightFeed;

  inFlightFeed = (async (): Promise<YouTubeFeedResult> => {
    const channelId = await resolveChannelId();
    if (!channelId) {
      return (
        readCache() ?? {
          videos: [],
          channelTitle: YOUTUBE_CONFIG.channelHandle,
          channelUrl: YOUTUBE_CONFIG.channelUrl,
          source: 'unavailable',
          fetchedAt: null,
        }
      );
    }

    const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt > 0) await sleep(500 * attempt);
        const res = await fetchWithTimeout(feedUrl, 8000);
        if (!res.ok) continue;
        const xml = await res.text();
        const { channelTitle, videos } = parseYouTubeFeedXml(xml);
        if (videos.length > 0) {
          const result: YouTubeFeedResult = {
            videos,
            channelTitle,
            channelUrl: YOUTUBE_CONFIG.channelUrl,
            source: 'live',
            fetchedAt: new Date().toISOString(),
          };
          writeCache(result);
          inMemoryFeed = result;
          return result;
        }
      } catch {
        // Retry on transient network error
      }
    }

    const cached = readCache();
    if (cached && cached.videos.length > 0) {
      inMemoryFeed = cached;
      return cached;
    }

    return {
      videos: [],
      channelTitle: YOUTUBE_CONFIG.channelHandle,
      channelUrl: YOUTUBE_CONFIG.channelUrl,
      source: 'unavailable',
      fetchedAt: null,
    };
  })().finally(() => {
    inFlightFeed = null;
  });

  return inFlightFeed;
}
