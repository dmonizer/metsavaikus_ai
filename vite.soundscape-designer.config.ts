import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { createSoundscapeDesignerMiddleware } from './scripts/soundscape-designer-api.mjs';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'soundscape-designer-api',
        configureServer(server) {
          server.middlewares.use(createSoundscapeDesignerMiddleware(import.meta.dirname));
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      outDir: 'dist-soundscape-designer',
      rollupOptions: {
        input: path.resolve(import.meta.dirname, 'soundscape-designer.html'),
      },
    },
    server: {
      port: 3001,
      host: '0.0.0.0',
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
