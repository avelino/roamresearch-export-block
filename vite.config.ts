import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    outDir: '.',
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'RoamExportBlock',
      formats: ['es'],
      fileName: () => 'extension.js'
    },
    sourcemap: false,
    emptyOutDir: false
  }
});