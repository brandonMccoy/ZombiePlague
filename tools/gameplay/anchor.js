// Plays the fight with the news anchor on a controller, the way `bout` in tests/anchorfight.ts does, but with steadier hands. Nothing in the game is changed for it.
(() => {
  const film = window.__film, STEP = 1 / 60, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), off = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const offLine = (p, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k); };
  const CARDS = ['hollow_points', 'hollow_points', 'quick_trigger', 'quick_trigger', 'fast_hands', 'thick_skin', 'extended_mags', 'padded_jacket'];

  /** What a player may well have by the sixth level. */
  film.equip = (world) => {
    const p = world.player;
    for (const g of ['shotgun', 'rifle', 'flamethrower', 'smg']) world.giveWeapon(g);
    for (const id of CARDS) world.progression.take(window.__upgrades.find((u) => u.id === id));
    world.progression.level = 1 + CARDS.length;
    p.armor = world.progression.stats.maxArmor * 0.6; p.health = world.progression.stats.maxHealth;
  };
  film.player = (n, { wits = 0.9, guns = ['rifle', 'smg', 'shotgun'] } = {}) => {
    let s = n * 7919 + 13; const luck = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    let side = 1, heeds = true, seen = false, rolled = false, dodge = false, last = null, stick = { x: 0, z: 0 }, way0 = null, anger = -1;
    return (w) => {
      const a = w.anchor, p = w.player, input = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, aimAssist: true, reload: false, cycleWeapon: 0, selectWeapon: null, aimThrow: false, throwAt: null, cycleThrowable: false, dodge: false };
      if (a && a.anger !== anger && a.phase === 'fight') { anger = a.anger; input.selectWeapon = guns[anger]; }
      if (!a || a.phase !== 'fight' || a.holds) { if (!a) input.moveZ = -0.6; else { input.aimX = a.x - p.x; input.aimZ = a.z - p.z; } return input; }
      const act = a.act + a.actPhase; if (act !== last) { last = act; if (a.actPhase === 'windup') heeds = luck() < wits; }
      const lot = a.plaza.lot, keep = w.weapon.id === 'shotgun' ? 4.8 : 7;
      const lights = a.commercial >= 0 ? a.gear.filter((g) => g.what === 'light' && g.body).map((g) => g.body) : [];
      const tower = a.act === 'perch' && a.perchOn >= 0 ? a.gear.find((g) => g.what === 'tower' && g.i === a.perchOn)?.body : null, camera = a.onAir ? a.gear.find((g) => g.what === 'camera')?.body : null;
      const aim = lights[0] ?? (heeds ? tower ?? camera : null) ?? (a.zombie.under ? null : a);
      if (luck() < 0.004) side = -side;
      let best = -Infinity, bx = 0, bz = 0, bw = null;
      for (let k = 0; k <= 16; k++) {
        const way = (k / 16) * Math.PI * 2, go = k < 16 ? 1 : 0, x = p.x + Math.sin(way) * go * 1.3, z = p.z + Math.cos(way) * go * 1.3, at = { x, z }, d = Math.hypot(x - a.x, z - a.z) || 1;
        let v = -Math.max(0, lot.x0 + 1.5 - x, x - lot.x1 + 1.5) * 6 - Math.max(0, lot.z0 + 1.5 - z, z - lot.z1 + 1.5) * 6;
        v -= Math.abs(d - keep) * 0.5;
        v += (side * (Math.sin(way) * (p.z - a.z) - Math.cos(way) * (p.x - a.x)) / d) * 0.6 * go;
        if (way0 !== null && go) v += Math.cos(way - way0) * 0.35; // Does not change its mind every frame.
        if (a.spot.mends <= 0) v += Math.min(0, Math.hypot(x - a.spot.x, z - a.spot.z) - 14) * 0.08;
        for (const o of a.vans) if (Math.hypot(o.x - x, o.z - z) < 3.2) v -= 2;
        if (heeds) {
          if (a.act === 'swing') v -= Math.max(0, 7.8 - d) * 3;
          if (a.act === 'scream' && a.actPhase !== 'recover') v -= Math.max(0, 1 - Math.abs(off(a.heading, Math.atan2(x - a.x, z - a.z))) / 0.6) * 9;
          for (const o of a.dangers) v -= Math.max(0, o.radius + 0.85 - Math.hypot(o.x - x, o.z - z)) * 5;
          if (a.lane) v -= Math.max(0, 2.55 - offLine(at, a.lane.from, a.lane.to)) * 6;
          for (const o of a.wires) if (o.live) v -= Math.max(0, 1.9 - offLine(at, o, o.tip)) * 5;
          if (a.weather && a.weather.squares[a.squareAt({ x: p.x + Math.sin(way) * go * 4, z: p.z + Math.cos(way) * go * 4 })]) v -= 6;
          if (a.weather && a.weather.squares[a.squareAt(at)]) v -= 3;
        }
        if (v > best) { best = v; bx = Math.sin(way) * go; bz = Math.cos(way) * go; bw = go ? way : null; }
      }
      way0 = bw;
      stick.x += (bx - stick.x) * 0.16; stick.z += (bz - stick.z) * 0.16; // A thumb takes a moment.
      input.moveX = stick.x; input.moveZ = stick.z;
      if (aim) {
        const want = Math.atan2(aim.x - p.x, aim.z - p.z), d = off(p.heading, want), to = p.heading + clamp(d, -0.17, 0.17) * (Math.abs(d) < 0.3 ? 0.6 : 1);
        input.aimX = Math.sin(to); input.aimZ = Math.cos(to); input.fire = Math.abs(d) < 0.14;
      }
      const gun = p.weapons[p.current];
      if (gun.reserve + gun.mag === 0) { const more = p.weapons.filter((g) => g.reserve + g.mag > 0 && g.id !== 'pistol' && g.id !== 'flamethrower').sort((q, r) => r.reserve - q.reserve)[0]; if (more) input.selectWeapon = more.id; }
      const danger = a.threatens(0.2);
      if (danger && (!seen || (rolled && !p.roll))) dodge = luck() < wits;
      seen = danger; rolled = !!p.roll;
      if (danger && dodge) { input.dodge = true; dodge = false; }
      return input;
    };
  };
  const QUIET = /^(zombieHit|shot|anchorStep|switch|reloaded|step|wallHit|impact|casing)/;
  /** Plays a fight without a picture, to choose one. The same number gives the same fight when it is filmed. */
  film.scout = async (n, how) => {
    const game = window.zombiePlague; film.date = n;
    await game.play(game.levels.find((l) => l.id === 'city'), true);
    const w = game.world; film.equip(w); const play = film.player(n, how), log = [];
    let f = 0, act = '', hurt = 0, health = w.player.health;
    for (; f < 60 * 240 && !w.player.dead && !(w.anchor && w.anchor.deadFor > 9); f++) {
      w.step(play(w), STEP);
      for (const e of w.drainEvents()) if (!QUIET.test(e.type)) log.push([+(f / 60).toFixed(2), e.type, e.act ?? e.kind ?? e.beat ?? e.who ?? '', e.hit === undefined ? '' : e.hit]);
      const a = w.anchor; if (a && a.act !== act) { act = a.act; log.push([+(f / 60).toFixed(2), 'ACT', act, Math.round(a.share * 100)]); }
      if (w.player.health < health) hurt += health - w.player.health; health = w.player.health;
    }
    return { n, seconds: f / 60, won: !!w.anchor && !w.anchor.alive, share: w.anchor?.share, hurt: Math.round(hurt), left: Math.round(w.player.health), log };
  };
})();
