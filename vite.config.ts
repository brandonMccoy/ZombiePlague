import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { packs } from './tools/packs.ts';

const about = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string; trial?: string };

/** The script goes below the page, or the browser would show nothing at all until it has read it. */
const pageFirst: Plugin = {
  name: 'page-first',
  enforce: 'post',
  generateBundle: { order: 'post', handler(_, bundle) {
    const page = bundle['index.html'];
    if (page?.type !== 'asset') return;
    const html = String(page.source), from = html.indexOf('<script type="module"'), to = html.lastIndexOf('</script>') + 9, end = html.lastIndexOf('</body>');
    if (from < 0 || to > end) throw new Error('The built page is not laid out as expected');
    page.source = html.slice(0, from) + html.slice(to, end) + html.slice(from, to) + html.slice(end);
  } },
};

// The build is one page with the game's code in it, which opens with a double click, and the folder packs beside it, see tools/packs.ts.
export default defineConfig({
  define: { __VERSION__: JSON.stringify(about.version), __TRIAL__: JSON.stringify(about.trial ?? '') },
  plugins: [packs(), viteSingleFile(), pageFirst],
  assetsInclude: ['**/*.glb'],
  build: { chunkSizeWarningLimit: 8000, emptyOutDir: false },
});
