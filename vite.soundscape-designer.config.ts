import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { createSoundscapeDesignerMiddleware } from './scripts/soundscape-designer-api.mjs';

export default defineConfig(() => {
  const repoRoot = import.meta.dirname;
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'soundscape-designer-api',
        configureServer(server) {
          const loadConfigFromDisk = async () => {
            const configPrefix = path.resolve(repoRoot, 'src/config/soundscape');
            for (const mod of server.moduleGraph.idToModuleMap.values()) {
              if (mod.file && path.resolve(mod.file).startsWith(configPrefix)) {
                server.moduleGraph.invalidateModule(mod);
              }
            }
            const loaded = await server.ssrLoadModule('/src/config/soundscape/index.ts');
            return loaded.DEFAULT_SOUNDSCAPE_CONFIG;
          };

          server.middlewares.use(
            createSoundscapeDesignerMiddleware(repoRoot, { loadConfigFromDisk })
          );
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(repoRoot, '.'),
      },
    },
    build: {
      outDir: 'dist-soundscape-designer',
      rollupOptions: {
        input: path.resolve(repoRoot, 'soundscape-designer.html'),
      },
    },
    server: {
      port: 3001,
      host: '0.0.0.0',
      hmr: process.env.DISABLE_HMR !== 'true',
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: ['**/src/config/soundscape/**'],
            },
    },
  };
});
