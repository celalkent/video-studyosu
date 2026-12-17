// Studio panel build. `npm run build` writes web/dist, which server.js serves at "/".
// `npm run dev:web` starts Vite with hot reload and forwards /api and /fonts to the running panel server.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { i18nCheckPlugin } from './scripts/i18n-check.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const panel = process.env.PANEL_URL || 'http://localhost:3100';

export default defineConfig({
  root,
  plugins: [react(), tailwindcss(), i18nCheckPlugin()],
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 900 },
  server: { port: 5173, proxy: { '/api': panel, '/fonts': panel } },
});
