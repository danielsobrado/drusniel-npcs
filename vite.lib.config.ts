import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/** In the package the worker lies beside the chunks, already built. */
function builtWorker(): Plugin {
  return {
    name: 'built-worker',
    enforce: 'pre',
    transform: (code, id) => (id.replaceAll('\\', '/').endsWith('/three/NpcBuilder.ts') ? code.replace("new URL('../worker.ts', import.meta.url)", "new URL(/* @vite-ignore */ './worker.js', import.meta.url)") : null)
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [builtWorker()],
  build: {
    outDir: 'package-dist',
    emptyOutDir: true,
    lib: {
      entry: {
        index: fileURLToPath(new URL('./src/library/index.ts', import.meta.url)),
        three: fileURLToPath(new URL('./src/library/three/index.ts', import.meta.url)),
        presets: fileURLToPath(new URL('./src/library/presets.ts', import.meta.url)),
        worker: fileURLToPath(new URL('./src/library/worker.ts', import.meta.url))
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`
    },
    rolldownOptions: { external: ['three', 'three/tsl', 'three/webgpu', /^three\/addons\//] }
  }
});
