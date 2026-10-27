import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Three pages:
//   /              landing    -> TorqueTwin intro (WebGL), links to the dashboard
//   /dashboard     dashboard  -> /api  proxied to the dashboard API (backend/app.py, port 8000)
//   /vehicle.html  vehicle    -> /vapi proxied to the vehicle node   (vehicle/node.py, port 8200)
// Vite's dev server serves /dashboard from dashboard.html; backend/app.py does the same in single-port mode.
// AUTOPULSE_API_PORT moves the dashboard API when 8000 is taken by something else.
const API_PORT = process.env.AUTOPULSE_API_PORT || 8000;

// dashboard.html preloads the 3-D stage on /dashboard?intro=1 (launch intro): fill in its chunk's URL
// (the source module in dev, the hashed chunk in a build)
const stageChunk = () => ({
  name: 'stage-chunk-url',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      if (!html.includes('%STAGE_CHUNK%')) return html;
      let url = '/src/stage/StageCanvas.jsx';
      if (ctx.bundle) {
        const chunk = Object.values(ctx.bundle).find((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith('/src/stage/StageCanvas.jsx'));
        if (chunk) url = `/${chunk.fileName}`;
      }
      return html.replace('%STAGE_CHUNK%', url);
    },
  },
});

export default defineConfig({
  plugins: [react(), stageChunk()],
  server: {
    port: 5173,
    strictPort: true,
    // the e2e scripts, dev tools and look-dev images are written while the dev server runs; on OneDrive a
    // watcher on a file that is still being written can crash it (EBUSY)
    watch: { ignored: ['**/docs/**', '**/scripts/**', '**/e2e/**'] },
    proxy: {
      '/api': { target: `http://127.0.0.1:${API_PORT}`, ws: true },
      '/vapi': { target: 'http://127.0.0.1:8200', rewrite: (p) => p.replace(/^\/vapi/, '/api') },
    },
  },
  build: {
    rollupOptions: {
      input: {
        landing: resolve(__dirname, 'index.html'),
        dashboard: resolve(__dirname, 'dashboard.html'),
        vehicle: resolve(__dirname, 'vehicle.html'),
      },
    },
  },
});
