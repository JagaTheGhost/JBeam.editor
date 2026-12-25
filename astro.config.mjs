import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

const BASE_PATH = '/JBeam.editor';

function rehypePrefixBase() {
  return (tree) => {
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'element' && node.properties) {
        for (const attr of ['href', 'src']) {
          const val = node.properties[attr];
          if (
            typeof val === 'string' &&
            val.startsWith('/') &&
            !val.startsWith('//') &&
            val !== BASE_PATH &&
            !val.startsWith(`${BASE_PATH}/`)
          ) {
            node.properties[attr] = `${BASE_PATH}${val}`;
          }
        }
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children) visit(child);
      }
    };
    visit(tree);
  };
}

export default defineConfig({
  site: 'https://jagatheghost.github.io',
  base: BASE_PATH,
  markdown: {
    rehypePlugins: [rehypePrefixBase],
  },
  integrations: [react(), mdx(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
