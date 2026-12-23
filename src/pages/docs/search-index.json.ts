import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

function stripMarkdown(raw: string): string {
  return raw
    .replace(/^---[\s\S]*?---/, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHeadings(raw: string): string[] {
  const matches = [...raw.matchAll(/^#{2,3}\s+(.+)$/gm)];
  return matches.map((m) => m[1].trim());
}

export const GET: APIRoute = async () => {
  const entries = await getCollection('docs');
  const index = entries.map((entry) => {
    const body = entry.body ?? '';
    return {
      slug: entry.id,
      title: entry.data.title,
      description: entry.data.description,
      group: entry.data.group,
      headings: extractHeadings(body),
      content: stripMarkdown(body).slice(0, 1400),
    };
  });

  return new Response(JSON.stringify(index), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
