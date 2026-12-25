import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      strict: true,
      allow: [
        path.resolve(__dirname),
        path.resolve(__dirname, '../docs/legal'),
        path.resolve(__dirname, '../THIRD_PARTY_NOTICES.md'),
        path.resolve(__dirname, '../LICENSE')
      ],
      deny: ['**/.env', '**/.env.*', '**/*.pem', '**/*.key', '**/*private-key*', '**/.git/**']
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
