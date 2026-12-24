import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build is one self-contained HTML file, so it can be opened with a double click.
export default defineConfig({
  define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version) },
  plugins: [viteSingleFile()],
  assetsInclude: ['**/*.glb'],
  build: { chunkSizeWarningLimit: 2000 },
});
