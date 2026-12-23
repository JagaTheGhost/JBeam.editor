import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const docs = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/docs' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    group: z.enum([
      'Getting Started',
      'Workspaces',
      'JBeam Editing',
      '3D Tools',
      'DAE Tools',
      'BeamNG Integration',
      'Reference',
    ]),
    order: z.number().int().positive(),
    badge: z.string().optional(),
  }),
});

const changelog = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/changelog' }),
  schema: z.object({
    version: z.string(),
    date: z
      .union([z.string(), z.date()])
      .transform((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d)),
    status: z.enum(['released', 'pending']),
    summary: z.string(),
    order: z.number().int().positive(),
  }),
});

export const collections = { docs, changelog };
