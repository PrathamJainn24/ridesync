import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // Read client/.env. The '' prefix loads all variables, not just VITE_*.
  // API_PROXY_TARGET is only used here and never reaches the browser.
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react()],
    server: {
      port: 5173,
      // In development the browser calls /api/... on the Vite server (port 5173),
      // and Vite forwards it to Express. The browser sees a single origin,
      // so CORS isn't needed in development.
      proxy: {
        '/api': {
          target: env.API_PROXY_TARGET || 'http://localhost:5000',
          changeOrigin: true,
        },
      },
    },
  };
});
