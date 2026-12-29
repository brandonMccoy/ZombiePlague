// Splits the built game into a small page and files of data beside it, called packs, that are read only when a level needs them.
//
// A page opened with a double click may not fetch files, but it may run scripts. So each pack is a script that hands its files over
// as text. src/assets/packs.ts is the other half and turns them back into bytes.
//
// Files imported with `?pack` go into packs, by the rules in packOf(). Nothing has to be listed anywhere when files are added.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, readSync, closeSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

/** People share one folder. The first letters of their pictures say which file their bodies are in. */
const PEOPLE: Record<string, string> = { se: 'crew', ci: 'citizens', pa: 'park', zo: 'zoofolk', do: 'dockfolk', so: 'soldiers' };

/** The pack a file goes into. `path` starts at src/assets. */
export function packOf(path: string): string {
  const [top, folder, name = ''] = path.split('/');
  if (top === 'sounds') {
    if (!name) return 'sounds-guns';
    if (folder !== 'music') return `sounds-${folder}`;
    const piece = name.replace(/\.\w+$/, '').split('-');
    return `music-${piece.length > 1 ? piece[0] : piece[0] === 'menu' ? 'menu' : 'street'}`;
  }
  // A model's file and its folder of pictures belong together, and so do all parts of one body.
  if (top === 'models') return folder === 'people' ? PEOPLE[name.slice(0, 2)] ?? 'people' : folder.replace(/\.\w+$/, '').split('_')[0];
  if (top === 'posters') return 'posters';
  // Each picture by itself, as they are large and looked at one at a time.
  if (top === 'concept-art') return `art-${path.slice(12).replace(/\.\w+$/, '').replace(/[^A-Za-z0-9]+/g, '_').toLowerCase()}`;
  throw new Error(`No pack for ${path}. See packOf() in tools/packs.ts.`);
}

/** The names of the models in a .glb file, from the list at its front. */
function namesIn(file: string): string[] {
  const f = openSync(file, 'r'), head = Buffer.alloc(20);
  readSync(f, head, 0, 20, 0);
  const text = Buffer.alloc(head.readUInt32LE(12));
  readSync(f, text, 0, text.length, 20);
  closeSync(f);
  const { nodes = [] } = JSON.parse(text.toString('utf8')) as { nodes?: { name: string; mesh?: number }[] };
  return nodes.filter((n) => n.mesh !== undefined).map((n) => n.name.replace(/\.leaf$/, '').replace(/\d+$/, ''));
}

const LIST = '__PACK_FILES__', HOMES = 'virtual:model-homes';

export function packs(): Plugin {
  let root = '', out = '', serving = false;
  const testing = !!process.env.VITEST, wanted = new Map<string, Set<string>>();
  let written = new Set<string>();
  return {
    name: 'packs',
    enforce: 'pre',
    configResolved(config) {
      root = join(config.root, 'src/assets').replaceAll('\\', '/');
      out = join(config.root, config.build.outDir, 'packs');
      serving = config.command === 'serve';
    },
    resolveId: (id) => (id === HOMES ? `\0${HOMES}` : undefined),
    load(id) {
      if (id === `\0${HOMES}`) {
        // Which file each model is in, so that a level that forgot to ask for one can be told so.
        const homes: Record<string, string> = {}, folder = join(root, 'models');
        for (const file of existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.glb')).sort() : []) for (const name of namesIn(join(folder, file))) (homes[name] ??= file.slice(0, -4));
        return { code: `export default ${JSON.stringify(homes)}`, moduleType: 'js' };
      }
      const [file, query = ''] = id.split('?');
      if (!/(^|&)pack\b/.test(query)) return;
      const path = relative(root, file).replaceAll('\\', '/');
      let at = path;
      if (testing) at = path.startsWith('sounds/') ? `data:;base64,${readFileSync(file, 'base64')}` : file;
      else if (serving) at = `/src/assets/${path}`;
      else {
        const pack = packOf(path);
        wanted.set(pack, (wanted.get(pack) ?? new Set()).add(path));
        at = `${pack}:${path}`;
      }
      return { code: `export default ${JSON.stringify(at)}`, moduleType: 'js' };
    },
    generateBundle: { order: 'pre', handler(_, bundle) {
      const files: Record<string, string> = {};
      let fresh = 0;
      written = new Set();
      mkdirSync(out, { recursive: true });
      for (const [pack, paths] of [...wanted].sort()) {
        const text = `ZP(${JSON.stringify(pack)},{\n${[...paths].sort().map((p) => `${JSON.stringify(p)}:"${readFileSync(join(root, p), 'base64')}"`).join(',\n')}\n})\n`;
        // The name changes with what is inside. So a page never reads a pack of another build, and a pack that did not change is not written again.
        const name = `${pack}-${createHash('sha256').update(text).digest('hex').slice(0, 10)}.js`;
        files[pack] = name; written.add(name);
        if (!existsSync(join(out, name))) { writeFileSync(join(out, name), text, 'latin1'); fresh++; }
      }
      const code = Object.values(bundle).find((o) => o.type === 'chunk' && o.code.includes(LIST));
      if (code?.type !== 'chunk') throw new Error('The built code has no place for the list of packs');
      code.code = code.code.replace(new RegExp(`["'\`]${LIST}["'\`]`), () => JSON.stringify(files));
      console.log(`${written.size} packs, ${fresh} of them new or changed`);
    } },
    /** Packs of older builds go once the new page is in place. Whatever else lies in dist is left alone. */
    closeBundle() {
      if (!written.size) return;
      for (const name of readdirSync(out)) if (/^[\w-]+-[0-9a-f]{10}\.js$/.test(name) && !written.has(name)) rmSync(join(out, name));
    },
  };
}
