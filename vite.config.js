import { defineConfig } from 'vite';

// Static build: everything (code, fonts, 3D assets) is bundled into dist/, with no request to another site at run time.
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
});
