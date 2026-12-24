// What happens in each shot. The game itself runs as always; a take only places zombies, holds the controller and may move the camera.
(() => {
  const film = window.__film, T = film.takes, D = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const off = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  /** Empties the street and puts the player in it. */
  function stage(game, { x, z, facing, guns = ['pistol'], gun = guns[0], hud = true, level = 5, xp = 0, kills = 0 }) {
    const { world, view } = game, p = world.player;
    world.zombies = [];
    world.pickups = world.pickups.filter((o) => Math.hypot(o.x - x, o.z - z) > 14);
    for (const g of guns) world.giveWeapon(g);
    p.current = p.weapons.findIndex((w) => w.id === gun);
    p.x = x; p.z = z; p.heading = facing * D; p.health = 100;
    view.focus.set(x + Math.sin(p.heading) * 2.4, 0, z + Math.cos(p.heading) * 2.4);
    // Low enough that a take does not end in a level up of its own.
    Object.assign(world.progression, { level, xp }); world.kills = kills;
    const style = document.createElement('style');
    // The menus are drawn larger, to be read on a phone.
    style.textContent = `#perf { display: none !important } #hud { zoom: 1.35; ${hud ? '' : 'display: none'} } #menu-levelup { zoom: 1.5 } #menu-levelup .start { visibility: hidden }`;
    document.head.append(style);
    if (!hud) view.laser.material.opacity = 0;
    document.getElementById('toast').classList.remove('on');
  }
  const zombie = (game, kind, x, z, state = 'chase', health) => {
    const o = game.world.addZombie(kind, x, z, state), p = game.world.player;
    o.heading = Math.atan2(p.x - x, p.z - z);
    if (health) o.health = health;
    return o;
  };
  /** The game's own camera, closer or further: `pull(t)` is a share of its usual distance, `shift` metres to the right. */
  function closer(game, pull, shift = 0) {
    const { view } = game, own = view.updateCamera.bind(view);
    view.updateCamera = (dt) => {
      own(dt);
      const c = view.camera, f = view.focus, k = pull(film.t ?? 0);
      c.position.set(c.position.x + shift, 1 + (c.position.y - 1) * k, f.z + (c.position.z - f.z) * k);
    };
  }
  /** A film camera. `where(t)` gives eye, target and lens. */
  function cine(game, where) {
    const { view } = game, own = view.updateCamera.bind(view), c = view.camera, fog = view.scene.fog;
    view.updateCamera = (dt) => {
      own(dt);
      const { eye, at, fov = 34, roll = 0, near } = where(film.t ?? 0), j = view.shake ** 1.5 * 0.5;
      c.fov = fov; c.near = near ?? 0.3; c.updateProjectionMatrix();
      c.position.set(eye[0] + Math.sin(view.time * 71) * j, eye[1] + Math.sin(view.time * 93) * j, eye[2]);
      c.lookAt(...at); c.rotateZ(roll * D);
    };
  }
  /** Turns the stick toward the best target and pulls the trigger once it points there. */
  function gunner({ range = 15, turn = 9, prefer = () => 0, from = 0, hold = false, tap = 0 } = {}) {
    let target = null, last = -9;
    return (t, game, dt) => {
      const { world } = game, p = world.player;
      film.t = t;
      const live = world.zombies.filter((z) => z.state !== 'thrown' && z.health > 0), cost = (z) => Math.hypot(z.x - p.x, z.z - p.z) + Math.abs(off(p.heading, Math.atan2(z.x - p.x, z.z - p.z))) * 1.6 + prefer(z);
      if (!live.includes(target) || Math.random() < 0.02) target = live.sort((a, b) => cost(a) - cost(b))[0];
      let heading = p.heading, fire = false;
      if (target) {
        const want = Math.atan2(target.x - p.x, target.z - p.z), d = off(p.heading, want);
        heading += clamp(d, -turn * dt, turn * dt) * (Math.abs(d) < 0.3 ? 0.55 : 1);
        fire = t >= from && Math.abs(d) < 0.13 && Math.hypot(target.x - p.x, target.z - p.z) < range;
        if (fire && tap) { if (t - last < tap) fire = false; else last = t; }
      }
      return { aimX: Math.sin(heading), aimZ: Math.cos(heading), fire: hold ? t >= from : fire, live };
    };
  }
  const near = (game, n) => game.world.zombies.filter((z) => Math.hypot(z.x - game.world.player.x, z.z - game.world.player.z) < n).length;
  Object.assign(film, { kit: { clamp, mix, ease, off, stage, zombie, closer, cine, gunner, near, D } });

  // 1. The street, nobody left alive.
  T.street = {
    seconds: 4.5, seed: 3,
    setup(game) {
      const { view } = game;
      stage(game, { x: -17, z: 0.4, facing: 90, hud: false });
      // Nobody is here yet, so there is no torch.
      view.player.root.visible = false; view.torch.color.setHex(0); view.bounce.color.setHex(0);
      for (const [k, x, z] of [['walker', -6, -1.6], ['walker', -4.4, 1.6], ['walker', -1.5, -3], ['walker', 0.5, 0.2], ['brute', 3.5, -1.4], ['walker', 3, 2.6], ['walker', 6, 0.6], ['walker', 6.5, -3.4], ['walker', 9.5, 1], ['walker', 10, -1.6]]) zombie(game, k, x, z);
      cine(game, (t) => ({ eye: [mix(-15.5, -13.8, t / 4.5), mix(0.55, 0.8, t / 4.5), 0.5], at: [0, mix(1.9, 1.5, t / 4.5), -0.8], fov: 34 }));
    },
    play(t) { film.t = t; return {}; },
  };

  // 2. The survivor walks into the light.
  T.hero = {
    seconds: 3.2, seed: 5,
    setup(game) {
      stage(game, { x: -36, z: 0.6, facing: 90, guns: ['pistol'], hud: false });
      cine(game, (t) => { const p = game.world.player; return { eye: [p.x + mix(4.6, 3.6, t / 3), mix(0.6, 1.1, t / 3), p.z + 2], at: [p.x + 0.2, 1.4, p.z - 0.2], fov: 30 }; });
    },
    play(t) { film.t = t; return { player: { moveX: 0.42, aimX: 1, aimZ: 0.12 * Math.sin(t * 1.3) } }; },
  };

  // 3. Pistol.
  T.pistol = {
    seconds: 4, seed: 9,
    setup(game) {
      stage(game, { x: -40, z: -0.6, facing: 90, level: 4, xp: 20, kills: 3 });
      for (const [k, x, z, h] of [['walker', -34.6, -1.6, 36], ['walker', -33.6, 1.6, 36], ['walker', -32, -3.6, 36], ['walker', -31, 0.4, 36], ['walker', -29.4, 2.4], ['walker', -44.8, 3, 36]]) zombie(game, k, x, z, 'chase', h);
      closer(game, (t) => mix(0.62, 0.72, ease(t / 4)));
      this.gun = gunner();
    },
    play(t, game, dt) { const g = this.gun(t, game, dt); return { player: { ...g, moveX: -0.35, moveZ: 0.25 * Math.sin(t * 2) } }; },
  };

  // 4. Picks up the SMG, and needs it at once.
  T.smg = {
    seconds: 4, seed: 11,
    setup(game) {
      stage(game, { x: 8.8, z: 0.7, facing: 90, level: 4, xp: 60, kills: 19 });
      game.world.addPickup({ weapon: 'smg' }, 12.6, 0.7);
      for (const [k, x, z] of [['runner', 21, 0], ['runner', 22, 3], ['walker', 18, 1.6], ['walker', 18.6, -1], ['runner', 24, -1], ['walker', 20, 0.8], ['runner', 25, 5], ['runner', 27, 0], ['walker', 19.6, 3.4], ['runner', 29, -1.6], ['runner', 30, 1]]) zombie(game, k, x, z);
      closer(game, (t) => mix(0.55, 0.72, ease(t / 3)));
      this.gun = gunner({ from: 0.72, turn: 12 });
    },
    play(t, game, dt) { const g = this.gun(t, game, dt), go = t < 0.62; return { player: { ...g, moveZ: go ? 0 : 0.3 * Math.sin(t * 3), moveX: go ? 1 : -0.3 } }; },
  };

  // 5. Shotgun against a brute and his friends.
  T.shotgun = {
    seconds: 3.5, seed: 21,
    setup(game) {
      stage(game, { x: -20.5, z: 0.6, facing: -90, guns: ['pistol', 'shotgun', 'smg'], gun: 'shotgun', level: 4, xp: 60, kills: 31 });
      for (const [k, x, z, h] of [['walker', -23.6, -0.4], ['walker', -24.2, 1.6], ['walker', -25.4, 0.4], ['runner', -28, 3], ['walker', -26.4, 2], ['brute', -26.6, 0.8, 120], ['walker', -25, -1.4], ['walker', -27.6, 1.6], ['runner', -31, 2]]) zombie(game, k, x, z, 'chase', h);
      closer(game, () => 0.56);
      this.gun = gunner({ range: 6, turn: 12 });
    },
    play(t, game, dt) { const g = this.gun(t, game, dt); return { player: { ...g, moveX: 0.4, moveZ: 0.2 * Math.sin(t * 2) } }; },
  };

  // 6. The kill that brings the cards.
  T.levelup = {
    seconds: 5, seed: 31,
    setup(game, film) {
      const { world } = game;
      stage(game, { x: -14, z: 1, facing: 90, guns: ['pistol', 'shotgun', 'smg'], gun: 'shotgun', level: 4, kills: 44 });
      world.progression.xp = world.progression.xpNeeded - 4;
      for (const [k, x, z] of [['walker', -9.6, 0.8], ['walker', -6.6, 0.4], ['walker', -6, 1.8], ['walker', -5.6, -0.4], ['walker', -4.8, 0.9], ['walker', -4.4, 2.4], ['walker', -4, -1]]) zombie(game, k, x, z);
      const deal = (id) => window.__upgrades.find((u) => u.id === id), xp = world.progression, effect = xp.effect.bind(xp);
      world.offer = ['buckshot', 'incendiary', 'chain_reaction'].map(deal);
      // Lucky, for the camera.
      xp.effect = (type, gun) => { const e = effect(type, gun); return e && type === 'explodeOnDeath' ? { ...e, chance: 1 } : e; };
      closer(game, () => 0.68, 2);
      this.gun = gunner({ range: 7.5, turn: 12, from: 0.35 });
      world.addPickup = () => {}; // Nothing dropped, so nothing in front of the blast.
      // The wide glow and ring of a blast end in a visible square edge. The fire itself is bright enough.
      const { sprites } = game.view.effects, add = sprites.add.bind(sprites);
      sprites.add = (o) => { if (!(o.look === 'bits' && (o.cell === 6 || o.cell === 15) && Math.max(o.size, o.end ?? 0) > 4)) add(o); };
      this.opened = null;
    },
    play(t, game, dt) {
      if (game.screen === 'levelup') {
        this.opened ??= t;
        const o = t - this.opened, f = Math.round(o * 60);
        return { menuStep: f === 57 ? 1 : 0, confirm: f === 111 };
      }
      return { player: { ...this.gun(t, game, dt), moveX: -0.2 } };
    },
  };

  // 7. Rifle, straight through a queue of them.
  T.rifle = {
    seconds: 4.5, seed: 41,
    setup(game) {
      stage(game, { x: 27, z: 4.2, facing: 80, guns: ['pistol', 'shotgun', 'smg', 'rifle'], gun: 'rifle', xp: 40, kills: 58 });
      for (let i = 0; i < 16; i++) zombie(game, i % 5 === 4 ? 'runner' : 'walker', 32.5 + i * 0.85, 0.4 + ((i * 7) % 5) * 0.8, 'chase');
      closer(game, (t) => mix(0.66, 0.8, ease(t / 3)));
      this.gun = gunner({ range: 18, turn: 8 });
    },
    play(t, game, dt) { return { player: { ...this.gun(t, game, dt), moveX: -0.3, moveZ: 0 } }; },
  };

  // 8. Bloater, closer than anyone should be.
  T.bloater = {
    seconds: 4, seed: 51,
    setup(game) {
      stage(game, { x: -14.6, z: 1.2, facing: 90, guns: ['pistol', 'shotgun', 'smg', 'rifle'], gun: 'smg', xp: 230, kills: 74 });
      this.it = zombie(game, 'bloater', -11.1, 1.2, 'chase', 400);
      for (const [k, x, z] of [['walker', -8.8, 0], ['walker', -8.6, 2.4], ['walker', -7.6, 1.2], ['walker', -9, 3.6]]) zombie(game, k, x, z);
      closer(game, () => 0.46);
    },
    speed(t, game) { const b = game.world.zombies.includes(this.it); if (!b) { this.gone ??= t; return mix(0.22, 1, ease((t - this.gone - 0.6) / 0.5)); } return 1; },
    play(t, game) { film.t = t; const p = game.world.player, b = this.it; return { player: { aimX: b.x - p.x, aimZ: b.z - p.z, moveX: b.state === 'windup' && game.world.zombies.includes(b) ? -0.36 : 0, fire: t < 0.7 } }; },
  };

  // 9. Matron.
  T.matron = {
    seconds: 4, seed: 61,
    setup(game) {
      stage(game, { x: 14, z: 0.6, facing: 90, guns: ['pistol', 'shotgun', 'smg', 'rifle'], gun: 'rifle', xp: 230, kills: 81 });
      this.it = zombie(game, 'matron', 19.8, 0.4, 'chase', 400);
      for (const [k, x, z] of [['walker', 22.4, 2], ['walker', 22.6, -1.4]]) zombie(game, k, x, z);
      closer(game, () => 0.6, 1.2);
    },
    speed(t, game) { const b = game.world.zombies.includes(this.it); if (!b) { this.gone ??= t; return mix(0.22, 1, ease((t - this.gone - 0.7) / 0.5)); } return 1; },
    play(t, game) { film.t = t; const p = game.world.player, b = this.it, alive = game.world.zombies.includes(b); return { player: { aimX: b.x - p.x, aimZ: b.z - p.z, moveX: alive ? 0 : -0.7, fire: t > 0.1 && t < 0.8 } }; },
  };

  // Over the shoulder, as they come running.
  T.rush = {
    seconds: 2.5, seed: 81,
    setup(game) {
      stage(game, { x: 10, z: 0.2, facing: 90, guns: ['pistol'], hud: false });
      for (let i = 0; i < 16; i++) zombie(game, i % 3 ? 'runner' : 'walker', 16.5 + i * 0.7 + (i % 3 ? 3 : 0), -2.4 + ((i * 5) % 7) * 0.9);
      cine(game, (t) => { const p = game.world.player; return { eye: [p.x - mix(3.2, 2.5, t / 2.5), 1.75, p.z + 1.15], at: [p.x + 5, 1.15, p.z - 0.3], fov: 40 }; });
    },
    play(t) { film.t = t; return { player: { aimX: 1, aimZ: 0, moveX: -0.25 } }; },
  };

  // 10. Too many.
  T.horde = {
    seconds: 5, seed: 71,
    setup(game) {
      stage(game, { x: 0, z: 0, facing: 90, guns: ['pistol', 'shotgun', 'smg', 'rifle'], gun: 'smg', xp: 60, kills: 97 });
      for (let i = 0; i < 44; i++) { const a = i * 2.39996, r = 4.2 + (i % 11) * 0.8; zombie(game, i % 11 === 10 ? 'brute' : i % 5 === 4 ? 'runner' : 'walker', Math.sin(a) * r * 1.15, Math.cos(a) * r * 0.85); }
      closer(game, (t) => mix(0.5, 1, ease(t / 4)));
      game.world.player.invulnerable = 1e9;
      this.gun = gunner({ turn: 14 });
    },
    play(t, game, dt) { const w = game.world.weapon; return { player: { ...this.gun(t, game, dt), cycleWeapon: w.mag === 0 ? 1 : 0 } }; },
  };
})();
