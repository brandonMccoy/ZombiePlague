// Raises the version in package.json, which the game shows at the bottom left of its menu.
//   node tools/version.mjs build      0.2.7 becomes 0.2.8. `npm run build` does this by itself.
//   node tools/version.mjs feature    0.2.7 becomes 0.3.0, so the build after it shows 0.3.1. Run it once for each new feature.
// The first number stays 0 while the game is in beta.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), kind = process.argv[2];
if (kind !== 'build' && kind !== 'feature') throw new Error('Say build or feature.');
const old = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version;
const [major, minor, build] = old.split('.').map(Number);
const next = kind === 'build' ? `${major}.${minor}.${build + 1}` : `${major}.${minor + 1}.0`;
// The lock file says it twice, both before the first dependency.
for (const [file, times] of [['package.json', 1], ['package-lock.json', 2]]) {
  let text = readFileSync(new URL(file, root), 'utf8');
  for (let i = 0, from = 0; i < times; i++) {
    const at = text.indexOf(`"version": "${old}"`, from);
    if (at < 0) break;
    text = text.slice(0, at) + `"version": "${next}"` + text.slice(at + old.length + 13);
    from = at + 13;
  }
  writeFileSync(new URL(file, root), text);
}
console.log(`Version ${next}`);
