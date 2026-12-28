// For press.py: where the player's body reaches into each of the guns, in the game. Writes press.json, a list of [x, y, z, millimetres].
//   npm run dev -- --port 5199
//   node tools/shoot.mjs art/hero/press.js art/library/hero/tripo 900 900
function gunRoom(game, cell = 0.0015) {
  const { view } = game, id = game.world.weapon.id, root = view.weapons[id].root, inv = view.player.hand.matrixWorld.clone(), tris = [], v = view.camera.position.clone();
  view.player.root.updateMatrixWorld(true); inv.copy(view.player.hand.matrixWorld).invert();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position, ix = o.geometry.index, m = inv.clone().multiply(o.matrixWorld);
    for (let i = 0; i < (ix ? ix.count : p.count); i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m); tris.push(v.x, v.y, v.z); }
  });
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < tris.length; i++) { lo[i % 3] = Math.min(lo[i % 3], tris[i]); hi[i % 3] = Math.max(hi[i % 3], tris[i]); }
  const n = lo.map((l, a) => Math.ceil((hi[a] - l) / cell) + 1), columns = new Map();
  // Columns across the gun. Going in and out of its parts is counted, so parts may overlap.
  for (let t = 0; t < tris.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(t, t + 9), area = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    if (Math.abs(area) < 1e-14) continue;
    const at = (q, a) => (q - lo[a]) / cell - 0.5;
    for (let j = Math.ceil(at(Math.min(ay, by, cy), 1)); j <= at(Math.max(ay, by, cy), 1); j++) for (let k = Math.ceil(at(Math.min(az, bz, cz), 2)); k <= at(Math.max(az, bz, cz), 2); k++) {
      const y = lo[1] + (j + 0.50013) * cell, z = lo[2] + (k + 0.50017) * cell;
      const u = ((y - ay) * (cz - az) - (z - az) * (cy - ay)) / area, w = ((by - ay) * (z - az) - (bz - az) * (y - ay)) / area;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const key = j * 4096 + k;
      if (!columns.has(key)) columns.set(key, []);
      columns.get(key).push([ax + u * (bx - ax) + w * (cx - ax), Math.sign(area)]);
    }
  }
  const full = new Uint8Array(n[0] * n[1] * n[2]), place = (i, j, k) => (i * n[1] + j) * n[2] + k;
  for (const [key, hits] of columns) {
    hits.sort((a, b) => a[0] - b[0]);
    const j = Math.floor(key / 4096), k = key % 4096;
    let deep = 0;
    for (let h = 0; h < hits.length - 1; h++) { deep -= hits[h][1]; if (deep > 0) for (let i = Math.max(0, Math.ceil((hits[h][0] - lo[0]) / cell - 0.5)); i <= (hits[h + 1][0] - lo[0]) / cell - 0.5; i++) full[place(i, j, k)] = 1; }
  }
  // How deep each cell lies, spread inward from the surface.
  const inside = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < n[0] && j < n[1] && k < n[2] && full[place(i, j, k)] === 1;
  const depth = (x, y, z) => {
    const c = [x, y, z].map((q, a) => Math.floor((q - lo[a]) / cell));
    if (!inside(...c)) return 0;
    for (let r = 1; r < 16; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const e = r * r - a * a - b * b; if (e < 0) continue; const s = Math.round(Math.sqrt(e)); if (!inside(c[0] + a, c[1] + b, c[2] + s) || !inside(c[0] + a, c[1] + b, c[2] - s)) return r * cell; }
    return 16 * cell;
  };
  return { depth, lo, hi };
}
/** Corners of the body in the space of the gun, with the joint that moves each the most. */
function bodyNow(game) {
  const { view } = game, { mesh } = view.hero.person, g = mesh.geometry, end = g.userData.fine ?? g.index.count, seen = new Set(), v = view.camera.position.clone(), out = [];
  view.player.root.updateMatrixWorld(true);
  mesh.skeleton.update();
  const m = view.player.hand.matrixWorld.clone().invert().multiply(mesh.matrixWorld), w = g.attributes.skinWeight, s = g.attributes.skinIndex;
  for (let i = 0; i < end; i++) seen.add(g.index.getX(i));
  for (const i of seen) {
    mesh.getVertexPosition(i, v).applyMatrix4(m);
    let best = 0;
    for (let k = 1; k < 4; k++) if (w.getComponent(i, k) > w.getComponent(i, best)) best = k;
    out.push([v.x, v.y, v.z, s.getComponent(i, best), i]);
  }
  return out;
}
await game.begin(); tools.clear(); tools.play(0.5);
const player = () => game.world.player, all = new Map(), worst = {}, PARTS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
const partOf = (j) => (j >= 21 ? `${PARTS[Math.floor(((j - 21) % 15) / 3)]}${j < 36 ? 'L' : 'R'}` : { 8: 'handL', 9: 'handL', 13: 'handR', 14: 'handR' }[j] ?? 'body');
for (const id of ['pistol', 'shotgun', 'smg', 'rifle', 'minigun', 'flamethrower']) {
  player().weapons[player().current].id = id; for (let i = 0; i < 40; i++) tools.draw(1 / 60);
  const room = gunRoom(game), at = game.view.hero.person.mesh.geometry.attributes.position, most = {};
  for (const [x, y, z, j, i] of bodyNow(game)) { const d = room.depth(x, y, z) * 1000; if (!d) continue; all.set(i, Math.max(all.get(i) ?? 0, d)); const part = partOf(j); most[part] = Math.max(most[part] ?? 0, d); }
  worst[id] = Object.entries(most).map(([k, d]) => `${k} ${d.toFixed(1)}`).join(', ');
  window.savePicture(JSON.stringify({ name: 'press.json', data: ',' + btoa(JSON.stringify([...all].map(([i, d]) => [at.getX(i), at.getY(i), at.getZ(i), d]))) }));
}
return worst;
