// Fits both hands to a gun, with the wrists as straight as it allows. Run it after clip.js and a page script that has the player holding
// it, through shoot.mjs. fitHands(game, want) gives the wrist, the two directions for handAt and the finger bends of holds.ts.
// `want` is, for each hand, the way the forearm points in the space of the gun.
// `tips` gives fingertips a place to reach for, by hand and finger: { L: { 0: [x, y, z] } }.
// `slack` is how many radians each wrist may bend for free, and `sides` the hands to fit. The left hand on the pistol lies over the right one.
function fitHands(game, want, seconds = 16, tips = {}, { slack = { R: 0.1, L: 0.1 }, sides = ['R', 'L'], start = {} } = {}) {
  const gun = game.world.weapon.id;
  const { view } = game, P = view.hero.person, { mesh } = P, g = mesh.geometry, V = view.camera.position.constructor, M = mesh.matrixWorld.constructor, Q = view.player.hand.quaternion.constructor;
  const hand = view.player.hand, inv = hand.matrixWorld.clone().invert(), sk = g.attributes.skinIndex, sw = g.attributes.skinWeight, end = g.userData.fine ?? g.index.count;
  const cell = 0.002, long = gun !== 'pistol'; let lo = [-0.12, -0.16, -0.16]; const n = [120, 120, 150], size = n[0] * n[1] * n[2], id = (i, j, k) => (i * n[1] + j) * n[2] + k;
  /** Distance from the surface for every cell, below 0 inside. */
  const field = (solid) => {
    const sweep = (on) => {
      const d = new Float32Array(size).fill(1e3), steps = [];
      for (let i = 0; i < size; i++) if (on(i)) d[i] = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a < 0 || (a === 0 && (b < 0 || (b === 0 && c < 0)))) steps.push([a, b, c, Math.hypot(a, b, c)]);
      for (const s of [1, -1]) for (let q = 0; q < size; q++) {
        const at = s > 0 ? q : size - 1 - q, k = at % n[2], j = ((at - k) / n[2]) % n[1], i = Math.floor(at / (n[1] * n[2]));
        for (const [a, b, c, l] of steps) { const x = i + a * s, y = j + b * s, z = k + c * s; if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue; const v = d[id(x, y, z)] + l; if (v < d[at]) d[at] = v; }
      }
      return d;
    };
    const out = sweep((i) => solid[i]), ins = sweep((i) => !solid[i]);
    for (let i = 0; i < size; i++) out[i] = (out[i] ? out[i] - 0.5 : 0.5 - ins[i]) * cell;
    return out;
  };
  const read = (d, x, y, z) => { const i = Math.round((x - lo[0]) / cell - 0.5), j = Math.round((y - lo[1]) / cell - 0.5), k = Math.round((z - lo[2]) / cell - 0.5); return i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2] ? 0.05 : d[id(i, j, k)]; };
  /** Fills whatever these triangles enclose, along x. */
  const fill = (solid, tris) => {
    const columns = new Map();
    for (let t = 0; t < tris.length; t += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(t, t + 9), area = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      if (Math.abs(area) < 1e-14) continue;
      const at = (q, a) => (q - lo[a]) / cell - 0.5;
      for (let j = Math.max(0, Math.ceil(at(Math.min(ay, by, cy), 1))); j <= Math.min(n[1] - 1, at(Math.max(ay, by, cy), 1)); j++) for (let k = Math.max(0, Math.ceil(at(Math.min(az, bz, cz), 2))); k <= Math.min(n[2] - 1, at(Math.max(az, bz, cz), 2)); k++) {
        const y = lo[1] + (j + 0.50013) * cell, z = lo[2] + (k + 0.50017) * cell, u = ((y - ay) * (cz - az) - (z - az) * (cy - ay)) / area, w = ((by - ay) * (z - az) - (bz - az) * (y - ay)) / area;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const key = j * 4096 + k; if (!columns.has(key)) columns.set(key, []);
        columns.get(key).push([ax + u * (bx - ax) + w * (cx - ax), Math.sign(area)]);
      }
    }
    for (const [key, hits] of columns) {
      hits.sort((a, b) => a[0] - b[0]);
      let deep = 0;
      for (let h = 0; h < hits.length - 1; h++) { deep -= hits[h][1]; if (deep > 0) for (let i = Math.max(0, Math.ceil((hits[h][0] - lo[0]) / cell - 0.5)); i <= Math.min(n[0] - 1, (hits[h + 1][0] - lo[0]) / cell - 0.5); i++) solid[id(i, Math.floor(key / 4096), key % 4096)] = 1; }
    }
  };
  let solid = new Uint8Array(size); const tris = [], v = new V();
  view.weapons[gun].root.traverse((o) => { if (!o.isMesh || !o.visible || !o.parent.visible) return; const p = o.geometry.attributes.position, ix = o.geometry.index, m = inv.clone().multiply(o.matrixWorld); for (let i = 0; i < ix.count; i++) { v.fromBufferAttribute(p, ix.getX(i)).applyMatrix4(m); tris.push(v.x, v.y, v.z); } });
  if (!long) fill(solid, tris);
  const strongest = (i) => { let b = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k; return sk.getComponent(i, b); };
  const seen = new Set(); for (let i = 0; i < end; i++) seen.add(g.index.getX(i));
  const result = {};
  let dist = long ? null : field(solid);
  for (const S of sides) {
    const first = 21 + (S === 'R' ? 15 : 0), parts = [[], [], [], [], [], []];
    for (const i of seen) { const j = strongest(i), f = j >= first && j < first + 15 ? Math.floor((j - first) / 3) : (S === 'R' ? [13, 14] : [8, 9]).includes(j) ? 5 : -1; if (f >= 0) parts[f].push([i, f < 5 ? (j - first) % 3 : 0]); }
    const pick = parts.map((l, f) => { const most = f < 5 ? 110 : 500, step = Math.max(1, l.length / most), out = []; for (let k = 0; k < l.length; k += step) out.push(l[Math.floor(k)]); return out; });
    const hold = { ...view.holds[gun][S], ...start[S] }, pose = hold.fingers.map((f, i) => (i ? [...f] : f.map((x) => Math.max(-0.2, x))));
    /** The skin of one part in the space of the hand, with the fingers as in `pose`. */
    const local = (f, bends) => {
      if (f < 5) { const all = pose.map((x, i) => (i === f ? bends : x)); P.fingers.close(S, all, 1); }
      P.fingers.bones[S].forEach((b) => b.updateMatrix()); view.player.root.updateMatrixWorld(true);
      const m = P.facing(`hand${S}`, new M()).invert().multiply(P.root.matrixWorld.clone().invert()).multiply(mesh.matrixWorld);
      return pick[f].map(([i, j]) => { mesh.getVertexPosition(i, v).applyMatrix4(m); return [v.x, v.y, v.z, j]; });
    };
    const skin = pose.map((b, f) => local(f, b)); skin.push(local(5));
    const knuckle = new V(), F0 = P.facing(`hand${S}`, new M()).invert().multiply(P.root.matrixWorld.clone().invert());
    P.fingers.bones[S][6].getWorldPosition(knuckle).applyMatrix4(F0).normalize();
    const T = { w: hold.wrist.clone(), q: hold.turn.clone() }, m = new M(), one = new V(1, 1, 1), way = new V(...want[S]).normalize(), line = new V();
    const tip = (l, m) => { const c = new V(); let k = 0; for (const [x, y, z, j] of l) if (j === 2) { c.add(v.set(x, y, z).applyMatrix4(m)); k++; } return c.multiplyScalar(1 / k); };
    if (long) { // Only the gun around this hand.
      const mid = v.copy(knuckle).multiplyScalar(0.085).applyQuaternion(T.q).add(T.w); lo = [mid.x - 0.12, mid.y - 0.12, mid.z - 0.15];
      solid = new Uint8Array(size); fill(solid, tris); dist = field(solid);
    }
    m.compose(T.w, T.q, one);
    // The trigger finger and the thumbs stay where they lie on the gun.
    const keep = skin.slice(0, 5).map((l) => tip(l, m)), hard = pose.map((f) => [...f]);
    const touch = (l, m, f, bends) => {
      const near = [[], [], []]; let bad = 0;
      for (const [x, y, z, j] of l) { const d = read(dist, ...v.set(x, y, z).applyMatrix4(m).toArray()); if (d < 0.0005) bad += (d - 0.0005) ** 2; near[j].push(d); }
      let c = (bad / l.length) * 6e6;
      for (const [j, a] of near.entries()) { if (!a.length) continue; a.sort((p, q) => p - q); const some = a.slice(0, Math.ceil(a.length * 0.25)), mean = some.reduce((t, d) => t + Math.max(0, d), 0) / some.length; c += mean ** 2 * (f === 5 ? 1.2e5 : f === 1 || f === 0 ? 1.5e4 : 5e4) * (j ? 1 : 0.4); }
      const to = tips[S]?.[f];
      if (to) c += tip(l, m).distanceToSquared(v.set(...to)) * 6e3;
      else if (f < 2) c += tip(l, m).distanceToSquared(keep[f]) * (f === 1 && S === 'R' ? 2e4 : 4e3);
      if (f < 5) { const [a, b1, b2, b3] = bends; c += 0.25 * (a - hard[f][0]) ** 2 + 0.06 * ((b1 - hard[f][1]) ** 2 + (b2 - hard[f][2]) ** 2 + (b3 - hard[f][3]) ** 2) + 4 * (Math.max(0, -0.1 - b2) ** 2 + Math.max(0, -0.1 - b3) ** 2 + Math.max(0, b1 - 1.6) ** 2 + Math.max(0, b2 - 1.7) ** 2 + Math.max(0, b3 - 1.2) ** 2); }
      // No finger bends back, and neighbours stay side by side.
      if (f < 5) for (const b of bends.slice(1)) c += 400 * Math.max(0, -0.2 - b) ** 2;
      if (f > 0 && f < 5) c += 8 * Math.max(0, Math.abs(bends[0] - 0.25 + 0.17 * (f - 1)) - 0.12) ** 2;
      if (f > 1 && f < 5) for (const g of [f - 1, f + 1]) if (g > 1 && g < 5) c += 1.5e4 * Math.max(0, tip(l, m).distanceTo(tip(skin[g], m)) - 0.021) ** 2;
      return c;
    };
    const bend = (q) => line.copy(knuckle).applyQuaternion(q).angleTo(way);
    const whole = (w, q) => { m.compose(w, q, one); const a = bend(q); let c = 1500 * Math.max(0, a - slack[S]) ** 2; for (let f = 0; f < 6; f++) c += touch(skin[f], m, f, pose[f]); return c; };
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
    // It starts with the wrist nearly straight, turned about the palm.
    const palm = knuckle.clone().multiplyScalar(0.085), centre = palm.clone().applyQuaternion(T.q).add(T.w);
    T.q.premultiply(new Q().slerp(new Q().setFromUnitVectors(knuckle.clone().applyQuaternion(T.q), way), 0.85)); T.w.copy(centre).sub(palm.applyQuaternion(T.q));
    let best = whole(T.w, T.q), round = 0; const began = best, t0 = performance.now(), last = seconds * 500;
    for (;;) {
      const t = (performance.now() - t0) / last; if (t > 1) break;
      const heat = 1 - 0.9 * t; round++;
      for (let k = 0; k < 60; k++) {
        const w = T.w.clone().add(v.set(gauss(), gauss(), gauss()).multiplyScalar(0.007 * heat * Math.random())), q = new Q().setFromAxisAngle(new V(gauss(), gauss(), gauss()).normalize(), 0.2 * heat * Math.random()).multiply(T.q);
        // Turned about the middle of the palm, not about the wrist.
        if (Math.random() < 0.7) w.add(new V().copy(knuckle).multiplyScalar(0.08).applyQuaternion(T.q)).sub(new V().copy(knuckle).multiplyScalar(0.08).applyQuaternion(q));
        const c = whole(w, q); if (c < best) { best = c; T.w.copy(w); T.q.copy(q); }
      }
      m.compose(T.w, T.q, one); const now = m.clone();
      for (let f = 0; f < 5; f++) {
        let own = touch(skin[f], now, f, pose[f]);
        // A thumb has many ways to lie, so it also tries places far from where it is.
        for (let k = 0; k < (f ? 4 : 8); k++) { const far = !f && k > 3 && t < 0.7, b = pose[f].map((x, i) => (far ? (i ? -0.2 + Math.random() * 0.9 : -0.8 + Math.random() * 1.8) : x + gauss() * heat * (i ? 0.22 : 0.1) * Math.random())), l = local(f, b), c = touch(l, now, f, b); if (c < own) { own = c; pose[f] = b; skin[f] = l; } }
      }
      best = whole(T.w, T.q);
    }
    const r = (a) => a.map((x) => +x.toFixed(4)), x = new V(1, 0, 0).applyQuaternion(T.q), y = new V(0, 1, 0).applyQuaternion(T.q);
    result[S] = { began: +began.toFixed(2), cost: +best.toFixed(2), rounds: round, bend: +(bend(T.q) * 57.3).toFixed(1), wrist: r(T.w.toArray()), fingers: r(y.negate().toArray()), palm: r((S === 'R' ? x : x.negate()).toArray()), bends: pose.map((f) => f.map((q) => +q.toFixed(2))) };
    if (S === 'L' || long) continue;
    // The left hand lies over the right one, so that belongs to what it must not enter.
    m.compose(T.w, T.q, one); P.fingers.close('R', pose, 1); view.player.root.updateMatrixWorld(true);
    const to = m.clone().multiply(P.facing('handR', new M()).invert()).multiply(P.root.matrixWorld.clone().invert()).multiply(mesh.matrixWorld), arm = [];
    const mine = (i) => { const j = strongest(i); return j >= 36 || [13, 14].includes(j); };
    for (let i = 0; i < end; i += 3) { const c = [0, 1, 2].map((k) => g.index.getX(i + k)); if (c.some(mine)) for (const k of c) { mesh.getVertexPosition(k, v).applyMatrix4(to); arm.push(v.x, v.y, v.z); } }
    fill(solid, arm);
    dist = field(solid);
  }
  return result;
}
