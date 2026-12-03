// Vite dev server. Requests to /api are forwarded to the Express server on port 4000,
// so the browser sees ONE origin (no CORS needed, cookies work simply).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:4000',
        changeOrigin: false,
        // While the API restarts (node --watch) requests are refused for a moment. Answer 503 with one short
        // log line instead of a stack trace; the game's API client retries with the same Idempotency-Key.
        configure: (proxy) => {
          proxy.on('error', (error, req, res) => {
            const code = (error as NodeJS.ErrnoException).code ?? (error as { errors?: NodeJS.ErrnoException[] }).errors?.[0]?.code;
            console.warn(`[api proxy] ${req.method} ${req.url}: API not reachable (${code ?? error.message}); the game will retry.`);
            if ('writeHead' in res && !res.headersSent) {
              res.writeHead(503, { 'Content-Type': 'text/plain' });
              res.end('API restarting');
            } else {
              res.end();
            }
          });
        },
      },
    },
  },
});
