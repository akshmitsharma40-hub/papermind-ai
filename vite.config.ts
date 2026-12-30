import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves the site from /papermind-ai/; local dev stays at the root.
  base: process.env.GITHUB_ACTIONS === 'true' ? '/papermind-ai/' : '/',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
  build: { chunkSizeWarningLimit: 2200 },
});
