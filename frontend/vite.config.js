import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
    },
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 1000, // the lazy three.js chunk is ~250 kB gzipped and only loads on the marketing/login pages
    rollupOptions: {
      output: {
        // three.js only loads on the marketing page and login screen, never inside the app.
        // Match by path so shared deps (e.g. `scheduler`, used by react-dom too) stay out of the 3D chunk.
        manualChunks(id) {
          if (/node_modules[\\/](three|@react-three)[\\/]/.test(id)) return 'three';
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|@reduxjs|react-redux|scheduler)[\\/]/.test(id)) return 'vendor';
          return undefined;
        },
      },
    },
  },
});
