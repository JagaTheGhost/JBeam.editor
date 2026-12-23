import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodeXmlEntities, formatVideoDate } from './youtube';

export interface AnnouncementItem {
  id: string;
  title: string;
  url: string;
  author: string;
  publishedAt: string;
  formattedDate: string;
  excerpt: string;
}

export interface ContributorItem {
  login: string;
  avatarUrl: string;
  profileUrl: string;
  contributions: number;
}

const ANNOUNCEMENTS_FEED_URL =
  'https://github.com/JagaTheGhost/JBeam.editor/discussions/categories/announcements.atom';
const CONTRIBUTORS_API_URL =
  'https://api.github.com/repos/JagaTheGhost/JBeam.editor/contributors';

const ANNOUNCEMENTS_CACHE = fileURLToPath(
  new URL('../../node_modules/.cache/jbeam-announcements.json', import.meta.url)
);
const CONTRIBUTORS_CACHE = fileURLToPath(
  new URL('../../node_modules/.cache/jbeam-contributors.json', import.meta.url)
);

function stripHtmlToPlainText(htmlEscaped: string): string {
  const unescaped = decodeXmlEntities(htmlEscaped);
  return unescaped
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAnnouncementsAtom(xml: string): AnnouncementItem[] {
  if (!xml || typeof xml !== 'string' || !xml.includes('<feed')) return [];

  const items: AnnouncementItem[] = [];
  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = match[1];
    const id = entry.match(/<id>([^<]+)<\/id>/)?.[1]?.trim() ?? '';
    const rawTitle = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() ?? '';
    const rawUrl =
      entry.match(/<link[^>]+rel="alternate"[^>]+href="([^"]+)"/)?.[1]?.trim() ?? '';
    const author = entry.match(/<author>[\s\S]*?<name>([^<]+)<\/name>/)?.[1]?.trim() ?? 'Maintainer';
    const publishedAt =
      entry.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() ??
      entry.match(/<updated>([^<]+)<\/updated>/)?.[1]?.trim() ??
      '';
    const rawContent = entry.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] ?? '';

    if (
      !rawTitle ||
      !rawUrl.startsWith('https://github.com/JagaTheGhost/JBeam.editor/discussions/')
    ) {
      continue;
    }

    const plain = stripHtmlToPlainText(rawContent);
    const excerpt = plain.length > 220 ? `${plain.slice(0, 217).trimEnd()}…` : plain;

    items.push({
      id: id || rawUrl,
      title: decodeXmlEntities(rawTitle),
      url: rawUrl,
      author: decodeXmlEntities(author),
      publishedAt,
      formattedDate: formatVideoDate(publishedAt),
      excerpt,
    });
  }

  return items.slice(0, 4);
}

async function fetchWithTimeout(url: string, accept: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'JBeamEditorWebsite/1.0',
        Accept: accept,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function readJsonCache<T>(cachePath: string): T | null {
  try {
    if (!fs.existsSync(cachePath)) return null;
    return JSON.parse(fs.readFileSync(cachePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function writeJsonCache<T>(cachePath: string, data: T): void {
  try {
    fs.mkdirSync(new URL('.', `file://${cachePath}`).pathname.replace(/^\/([A-Za-z]:)/, '$1'), {
      recursive: true,
    });
    fs.writeFileSync(cachePath, JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

export async function getAnnouncements(): Promise<AnnouncementItem[]> {
  try {
    const res = await fetchWithTimeout(
      ANNOUNCEMENTS_FEED_URL,
      'application/atom+xml,application/xml,text/xml'
    );
    if (res.ok) {
      const xml = await res.text();
      const items = parseAnnouncementsAtom(xml);
      if (items.length > 0) {
        writeJsonCache(ANNOUNCEMENTS_CACHE, items);
        return items;
      }
    }
  } catch {
    // Fall back to cache
  }
  return readJsonCache<AnnouncementItem[]>(ANNOUNCEMENTS_CACHE) ?? [];
}

export async function getContributors(): Promise<ContributorItem[]> {
  try {
    const res = await fetchWithTimeout(CONTRIBUTORS_API_URL, 'application/vnd.github+json');
    if (res.ok) {
      const data = (await res.json()) as Array<{
        login?: string;
        avatar_url?: string;
        html_url?: string;
        contributions?: number;
        type?: string;
      }>;
      if (Array.isArray(data)) {
        const list = data
          .filter(
            (u) =>
              u.login &&
              u.html_url &&
              u.avatar_url &&
              u.type !== 'Bot' &&
              !u.login.endsWith('[bot]')
          )
          .slice(0, 12)
          .map((u) => ({
            login: u.login!,
            avatarUrl: `${u.avatar_url!}${u.avatar_url!.includes('?') ? '&' : '?'}s=64`,
            profileUrl: u.html_url!,
            contributions: u.contributions ?? 0,
          }));
        if (list.length > 0) {
          writeJsonCache(CONTRIBUTORS_CACHE, list);
          return list;
        }
      }
    }
  } catch {
    // Fall back to cache
  }
  return readJsonCache<ContributorItem[]>(CONTRIBUTORS_CACHE) ?? [];
}
