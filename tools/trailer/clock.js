// Runs in the page before the game does. Time stands still until a frame is asked for, and sound is collected instead of played.
(() => {
  const RATE = 48000, native = requestAnimationFrame.bind(window);
  let now = 1000, heard = 0, queue = [], context = null, decoded = Date.now(), seed = 12345;
  const realNow = Date.now.bind(Date);
  window.requestAnimationFrame = (f) => queue.push(f);
  performance.now = () => now;
  Date.now = () => 1.7e12;
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const decode = BaseAudioContext.prototype.decodeAudioData;
  let pending = 0;
  BaseAudioContext.prototype.decodeAudioData = function (...a) { pending++; decoded = realNow(); return decode.apply(this, a).finally(() => { pending--; decoded = realNow(); }); };
  window.AudioContext = class extends OfflineAudioContext {
    constructor() { super(2, RATE * 40, RATE); context = this; }
    get currentTime() { return heard; }
    get state() { return 'running'; }
    resume() { return Promise.resolve(); }
  };
  const proto = AudioScheduledSourceNode.prototype, bproto = AudioBufferSourceNode.prototype, start = bproto.start, stop = proto.stop;
  bproto.start = function (when, ...rest) { return start.call(this, when ?? heard, ...rest); };
  proto.stop = function (when) { try { return stop.call(this, when ?? heard); } catch { /* Never started. */ } };
  const value = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
  Object.defineProperty(AudioParam.prototype, 'value', { get: value.get, set(v) { if (context && heard > 0) this.setValueAtTime(v, heard); else value.set.call(this, v); } });

  const ages = new WeakMap(), log = [];
  const film = window.__film = {
    takes: {}, take: null, log, get now() { return now; },
    quiet: () => pending === 0 && realNow() - decoded > 2500,
    begin(name) {
      const take = film.take = film.takes[name], game = window.zombiePlague;
      seed = take.seed ?? 7;
      const idle = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, aimAssist: true, reload: false, cycleWeapon: 0, selectWeapon: null };
      let next = { confirm: true };
      game.input.device = 'gamepad';
      game.input.poll = () => { const n = next; next = {}; return { player: { ...idle, ...n.player }, confirm: !!n.confirm, pause: false, togglePerf: false, menuStep: n.menuStep ?? 0, menuPick: null }; };
      film.send = (n) => { next = n; };
      const { view } = game;
      // Drawn larger and scaled down, which smooths the edges.
      view.setQuality = () => {}; view.renderer.setPixelRatio(4 / 3); view.renderer.setSize(1920, 1080, false);
      view.post.resize(view.renderer.domElement.width, view.renderer.domElement.height);
      film.tick(0); // Presses start.
      const world = game.world;
      world.runDirector = () => {};
      const drain = world.drainEvents.bind(world);
      world.drainEvents = () => { const e = drain(); for (const o of e) if (o.type !== 'zombieHit') log.push([+heard.toFixed(3), o.type, o.kind?.weapon ?? o.kind?.item ?? o.kind ?? o.weapon ?? '']); return e; };
      take.setup(game, film);
      for (let i = 0; i < 20; i++) film.tick(0); // Settles the picture.
      return Math.round(take.seconds * 60);
    },
    /** `ms` of game time. Zero redraws. */
    tick(ms) {
      now += ms;
      const due = queue; queue = [];
      for (const f of due) f(now);
    },
    async step(f, shown) {
      heard = f / 60 + 0.001;
      const t = f / 60, { take } = film, speed = take.speed?.(t, window.zombiePlague) ?? 1;
      film.send(take.play?.(t, window.zombiePlague, speed / 60) ?? {});
      film.tick(1000 / 60 * speed);
      for (const a of document.getAnimations()) {
        const age = (ages.get(a) ?? -1000 / 60) + 1000 / 60;
        ages.set(a, age);
        if (age >= a.effect.getComputedTiming().endTime) a.finish(); else { a.pause(); a.currentTime = age; }
      }
      if (shown) { await new Promise(native); await new Promise(native); }
    },
    report: () => JSON.stringify(log),
    summary() { const n = {}; for (const [, type, kind] of log) { const k = `${type}:${kind}`; n[k] = (n[k] ?? 0) + 1; } const p = window.zombiePlague.world.player; return JSON.stringify(n) + ` health ${p.health} level ${window.zombiePlague.world.progression.level}`; },
    async sound() {
      const b = await context.startRendering(), n = Math.min(b.length, Math.round((film.take.seconds + 3) * RATE)), l = b.getChannelData(0), r = b.getChannelData(1), both = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { both[i * 2] = l[i]; both[i * 2 + 1] = r[i]; }
      const bytes = new Uint8Array(both.buffer);
      for (let i = 0; i < bytes.length; i += 30000) saveSound(btoa(String.fromCharCode(...bytes.subarray(i, i + 30000))));
    },
  };
})();
