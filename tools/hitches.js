// Plays the entrance and the death of a boss at the game's own speed, and tells every moment the picture stood still.
//   npm run dev -- --port 5199
//   node tools/shoot.mjs tools/hitches.js
// It plays all bosses. To play some, put `const only = ['garage'];` at the top of a copy. Ids are in src/data/levels.ts.
const { view } = game, { renderer } = view, wanted = typeof only === 'undefined' ? null : only, report = [];
view.render = view.rendering; // This one is about the page's own loop.
const foe = (w) => w.captain ?? w.bear ?? w.ringmaster ?? w.anchor ?? w.ratking ?? w.pumper ?? w.attendant ?? w.hauler ?? w.boss;
const keyOf = (l) => `${l.id}`, stageOf = (w) => (w.captain ? view.captain : w.bear ? view.polar : w.ringmaster ? view.ring : w.anchor ? view.anchor : w.ratking ? view.ratking : w.pumper ? view.pumper : w.attendant ? view.attendant : w.hauler ? view.hauler : view.boss);
/** One number that changes with anything the boss does. */
const posture = (root) => { let sum = 0; root?.traverse((o) => { if (o.visible && (o.isBone || o === root || o.parent === root)) { const { quaternion: q, position: p } = o; sum += q.x * 3 + q.y * 5 + q.z * 7 + p.x + p.y * 2 + p.z * 4; } }); return sum; };
const programs = () => new Set((renderer.info.programs ?? []).map((p) => p.cacheKey));
/** What is drawn with a shader that was not there before. */
const owners = (fresh) => { const out = new Set(); view.scene.traverse((o) => { for (const m of [o.material ?? []].flat()) for (const k of renderer.properties.get(m).programs?.keys() ?? []) if (fresh.has(k)) { const path = []; for (let q = o; q && path.length < 4; q = q.parent) path.push(q.name || q.type); out.add(`${m.type}: ${path.join(' < ')}`); } }); return [...out].slice(0, 5); };

for (const level of game.levels) {
  if (wanted && !wanted.includes(keyOf(level))) continue;
  const loading = performance.now();
  await game.play(level, true);
  const loaded = performance.now() - loading;
  const w = game.world, step = w.step.bind(w), lines = [], times = [];
  let fought = 0, beats = [], sent = 0, last = null;
  // Walks up to the boss, cannot be hurt, and kills him after a second of fighting.
  w.step = (input, dt) => {
    const f = foe(w), at = level.def.lot ?? level.def.roof ?? level.def.station ?? level.def.den ?? level.def.plaza ?? level.def.ring ?? level.def.rink ?? level.def.pier, p = w.player;
    p.health = 1e5; input.dodge = false;
    if (!f) { const x = at?.x ?? p.x + 10, z = at?.z ?? w.span?.z ?? p.z, d = Math.hypot(x - p.x, z - p.z) || 1; input.moveX = (x - p.x) / d; input.moveZ = (z - p.z) / d; }
    if (f?.phase === 'fight' && (fought += dt) > 1 && f.deadFor < 0) for (const z of [...w.zombies]) w.harmBoss(z, 1e7, {});
    step(input, dt);
  };
  const drain = w.drainEvents.bind(w);
  w.drainEvents = () => { const e = drain(); beats.push(...e.map((o) => o.type + (o.beat ? `:${o.beat}` : ''))); return e; };
  let was = programs(), pictures = renderer.info.memory.textures, still = 0, stood = 0;
  await new Promise((done) => {
    const from = performance.now(); let before = from;
    const look = () => {
      const now = performance.now(), gap = now - before, f = foe(w), phase = f?.phase ?? 'none', scene = f && (phase === 'enter' || f.deadFor >= 0); before = now;
      const next = programs(), fresh = new Set([...next].filter((k) => !was.has(k))), tex = renderer.info.memory.textures - pictures; was = next; pictures += tex;
      const at = posture(stageOf(w).body?.root), usual = times.length > 20 ? [...times.slice(-60)].sort((a, b) => a - b)[Math.min(30, times.length >> 1)] : 1e9; times.push(gap);
      // Time goes on in the game, and the body does not.
      if (scene && last === at) { still += gap; } else { if (still > 120) lines.push(`${w.time.toFixed(2)}s ${phase}: POSE STOOD STILL for ${still.toFixed(0)} ms of running game`); still = 0; }
      last = at;
      if (f && (fresh.size || gap > Math.max(40, usual * 2.5))) { stood += gap; lines.push(`${w.time.toFixed(2)}s ${phase}${f.deadFor >= 0 ? ' dead ' + f.deadFor.toFixed(2) : ''}: frame ${gap.toFixed(0)} ms (usual ${usual > 1e8 ? '?' : usual.toFixed(1)}), ${fresh.size} new shaders, ${tex} new pictures, after ${beats.slice(-6).join(' ')} ${owners(fresh).join(' | ')}`); }
      beats = [];
      if ((f?.deadFor ?? -1) > 11 || now - from > 75000 || game.screen !== 'playing' && now - from > 3000 && game.screen !== 'levelup') { done(); return; }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  report.push(`===== ${keyOf(level)}: screen ${game.screen}, ${times.length} frames, loaded in ${(loaded / 1000).toFixed(1)} s, last phase ${foe(w)?.phase} ${foe(w)?.deadFor.toFixed(1)}`, ...lines);
}
return report.join('\n');
