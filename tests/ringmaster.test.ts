import { describe, expect, it } from 'vitest';
import { bossName, hasBoss } from '../src/data/level';
import { BIGTOP, CANVAS, ELEPHANT, RING_ATTACKS, RING_DEATH, RING_SCENE, RINGMASTER, type ElephantAct, type RingAct } from '../src/data/ringmaster';
import { ahead, apart, toward } from '../src/sim/ringmaster';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';
import { bout, STAGE } from './ringfight';

const STEP = 1 / 60;
function until(w: World, done: () => boolean, most = 30, each?: () => Partial<PlayerInput> | void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * 60 && !done(); i++) { w.step({ ...NO_INPUT, ...(each?.() ?? {}) }, STEP); all.push(...w.drainEvents()); }
  return all;
}
const place = (w: World, x: number, z: number) => { w.player.x = x; w.player.z = z; w.player.vx = w.player.vz = 0; };
const types = (all: GameEvent[]) => all.map((e) => e.type);
const hit = (w: World, damage: number) => w.harmBoss(w.ringmaster!.zombie, damage, {});
const hurt = (all: GameEvent[]) => all.some((e) => e.type === 'playerHurt');
/** In one of the acts, with a player who cannot be hurt unless asked. */
function meet(anger = 0, safe = true, seed = 3): World {
  const w = new World(STAGE, seed, null, true);
  until(w, () => w.ringmaster?.phase === 'fight');
  w.player.invulnerable = Infinity;
  const r = w.ringmaster!;
  if (anger > 0) until(w, () => r.anger >= 1, 60, () => { if (!r.zombie.under) hit(w, 400); });
  if (anger > 1) until(w, () => r.riding, 90, () => { if (!r.zombie.under) hit(w, 400); });
  if (anger > 2) until(w, () => r.anger === 3 && r.act === 'move', 60, () => { if (r.elephant!.alive && !r.elephant!.zombie.under) w.harmBoss(r.elephant!.zombie, 400, {}); });
  expect(r.anger).toBe(anger);
  if (!safe) w.player.invulnerable = 0;
  return w;
}
const awaits = (w: World, act: RingAct, part = 'windup', each?: () => Partial<PlayerInput> | void) => {
  const r = w.ringmaster!, seen = until(w, () => r.act === act && r.actPhase === part, 90, () => { w.player.health = 100; return each?.(); });
  expect(r.act, act).toBe(act);
  return seen;
};
const lures = (w: World, act: ElephantAct, part = 'windup', each?: () => Partial<PlayerInput> | void) => {
  const e = w.ringmaster!.elephant!, seen = until(w, () => e.act === act && e.actPhase === part, 90, () => { w.player.health = 100; return each?.(); });
  expect(e.act, act).toBe(act);
  return seen;
};

describe('the boss of the amusement park', () => {
  it('is a boss like any other', () => { expect(hasBoss(STAGE)).toBe(true); expect(bossName(STAGE)).toBe('The Ringmaster'); });

  it('shuts the way in behind the player and saves a checkpoint, and can be started from there', () => {
    const w = new World(STAGE);
    const seen = until(w, () => !!w.ringmaster, 20, () => ({ moveZ: -1 }));
    expect(types(seen)).toEqual(expect.arrayContaining(['ringShuts', 'checkpoint']));
    until(w, () => false, 16, () => ({ moveZ: 1 }));
    expect(w.player.z).toBeLessThan(BIGTOP.radius);
    const v = new World(STAGE, 1, null, true);
    expect(apart(v.player, STAGE.ring!)).toBeLessThan(BIGTOP.radius - 3);
    until(v, () => !!v.ringmaster, 4);
    expect(v.ringmaster).toBeTruthy();
  });

  it('can only be reached through the way in', () => {
    const w = new World(STAGE);
    for (const [x, z, dx, dz] of [[-31, 0, 1, 0], [31, 0, -1, 0], [0, -31, 0, 1], [20, 24, -1, -1]]) {
      place(w, x, z);
      until(w, () => false, 6, () => ({ moveX: dx, moveZ: dz }));
      expect(apart(w.player, STAGE.ring!)).toBeGreaterThan(BIGTOP.radius + 5);
    }
  });

  it('opens in the dark, while the player can only watch, and a dodge skips to the lights', () => {
    const w = new World(STAGE, 1, null, true), stood = { x: w.player.x, z: w.player.z };
    until(w, () => !!w.ringmaster);
    const seen = until(w, () => !w.ringmaster!.holds, 20, () => ({ moveX: 1 })).flatMap((e) => (e.type === 'ringScene' ? [e.beat] : []));
    expect(seen).toEqual(['spot', 'turns', 'bows', 'hat', 'whispers', 'speaks', 'lights', 'whole']);
    expect(apart(w.player, stood)).toBeLessThan(0.6);
    const v = new World(STAGE, 1, null, true);
    until(v, () => !!v.ringmaster);
    until(v, () => false, 1);
    const from = v.time;
    until(v, () => v.ringmaster!.phase === 'fight', 5, () => ({ dodge: true }));
    expect(v.time - from).toBeLessThan(2);
    expect(RING_SCENE.ends).toBeGreaterThan(RING_SCENE.whole);
  });

  it('never brings another zombie into the fight but his elephant', () => {
    for (const anger of [1, 2]) { const w = meet(anger); until(w, () => false, 25); expect(w.zombies.every((z) => ['ringmaster', 'elephant', 'ringgear'].includes(z.kind))).toBe(true); }
  });

  it('cracks his whip along a line that a step to the side gets out of', () => {
    for (const steps of [false, true]) {
      const w = meet(0, false), r = w.ringmaster!;
      awaits(w, 'whip', 'windup', () => { w.player.invulnerable = 1; });
      until(w, () => r.t >= RING_ATTACKS.whip.locks, 2);
      const way = toward(r, r.aim) + Math.PI / 2;
      w.player.invulnerable = 0;
      const seen = until(w, () => r.actPhase !== 'windup', 2, () => (steps ? { moveX: Math.sin(way), moveZ: Math.cos(way) } : {}));
      expect(types(seen)).toContain('whipCracks');
      expect(hurt(seen)).toBe(!steps);
    }
  });

  it('rolls burning hoops that come off the curb once, and that a roll goes through', () => {
    for (const rolls of [false, true]) {
      const w = meet(0, false), r = w.ringmaster!;
      awaits(w, 'hoops', 'hit', () => { w.player.invulnerable = 1; });
      const [h] = r.hoops;
      expect(r.hoops.length).toBe(RING_ATTACKS.hoops.count[0]);
      r.hoops = [h];
      const at = ahead(h, h.way, 3.5); const side = h.way + Math.PI / 2, by = ahead(at, side, rolls ? -1.4 : 0); place(w, by.x, by.z);
      w.player.invulnerable = 0; w.player.health = 100;
      const seen = until(w, () => h.rolled > 4.6, 2, () => ({ dodge: rolls && apart(h, at) < 0.9, moveX: Math.sin(side) * 0.01, moveZ: Math.cos(side) * 0.01 }));
      if (rolls) expect(types(seen)).toContain('hoopJumped'); else expect(hurt(seen)).toBe(true);
    }
    const w = meet(0), r = w.ringmaster!;
    awaits(w, 'hoops', 'hit');
    const seen = until(w, () => !r.hoops.length, 14);
    expect(types(seen).filter((t) => t === 'hoopBounces').length).toBe(RING_ATTACKS.hoops.count[0]);
  });

  it('throws his hat, which comes back, and takes more while the small face is bare', () => {
    const w = meet(0), r = w.ringmaster!;
    awaits(w, 'hat', 'recover');
    expect(r.hat.state).not.toBe('worn');
    const before = r.zombie.health, bare = r.takes(r.zombie); hit(w, 100);
    expect(before - r.zombie.health).toBeCloseTo(100 * RING_ATTACKS.hat.takes, 0);
    expect(bare).toBe(RING_ATTACKS.hat.takes);
    expect(types(until(w, () => r.hat.state === 'worn', 8))).toContain('hatCaught');
  });

  describe('the cannon', () => {
    it('comes at two thirds, shows where he lands, and leaves time to get away', () => {
      const w = meet(1), r = w.ringmaster!;
      awaits(w, 'cannon');
      expect(r.hidden && r.tense && r.zombie.under).toBe(true);
      awaits(w, 'flight', 'hit');
      const [d] = r.dangers;
      expect(d.radius).toBe(RING_ATTACKS.cannon.radius);
      until(w, () => r.actPhase === 'recover', 3);
      expect(r.zombie.under).toBe(false);
      expect(RING_ATTACKS.cannon.locks * 5.2).toBeGreaterThan(RING_ATTACKS.cannon.radius * 0.8);
    });
    it('backfires if it is shot while he is inside, and is as good as before afterwards', () => {
      const w = meet(1), r = w.ringmaster!;
      for (let k = 0; k < 2; k++) {
        awaits(w, 'cannon');
        until(w, () => false, 0.1);
        const own = r.zombie.health, gun = r.gear.find((g) => g.what === 'cannon')!.body;
        expect(gun.under).toBe(false);
        w.harmBoss(gun, 1e4, {});
        expect(types(w.drainEvents())).toContain('cannonBackfires');
        expect(r.act).toBe('sooty');
        expect(own - r.zombie.health).toBeGreaterThan(RING_ATTACKS.cannon.backfire * 0.99);
        until(w, () => r.actPhase === 'hit', 2);
        expect(r.takes(r.zombie)).toBeGreaterThan(1);
        r.zombie.health = r.zombie.fullHealth * 0.6;
      }
    });
  });

  describe('the vanishing box', () => {
    const asked = (seed: number) => { const w = meet(1, true, seed), r = w.ringmaster!; awaits(w, 'box', 'hit'); until(w, () => r.asks, 6); until(w, () => false, 0.1); return { w, r }; };
    it('shuffles three boxes that end where three boxes stood', () => {
      const { r } = asked(3), at = BIGTOP.boxes.map((b) => `${b.x},${b.z}`).sort();
      expect(r.boxes.map((b) => `${b.x.toFixed(1).replace('.0', '')},${b.z}`).sort()).toEqual(at);
      expect(r.boxes.filter((b) => b.holds).length).toBe(1);
      const ends = new Set([1, 2, 3, 4, 5, 6].map((s) => { const { r: q } = asked(s); return Math.round(q.boxes.find((b) => b.holds)!.x); }));
      expect(ends.size).toBeGreaterThan(1);
    });
    it('stuns him if the right one is shot, and the wrong ones are full of fireworks', () => {
      const right = asked(3);
      w: { const { w, r } = right; w.harmBoss(r.gear.find((g) => r.boxes[g.i].holds)!.body, 1e4, {}); expect(types(w.drainEvents())).toContain('boxFound'); expect(r.act).toBe('stunned'); expect(r.gear.length).toBe(0); break w; }
      const { w, r } = asked(3);
      w.harmBoss(r.gear.find((g) => !r.boxes[g.i].holds)!.body, 1e4, {});
      expect(types(w.drainEvents())).toContain('boxBursts');
      expect(r.rockets.length).toBe(RING_ATTACKS.fireworks.rockets);
      expect(r.act).toBe('box');
      const seen = until(w, () => r.act !== 'box', 8);
      expect(types(seen)).toEqual(expect.arrayContaining(['rocketBursts', 'boxOpens', 'boxBursts']));
      until(w, () => r.boxes.every((b) => b.up === 0), 4);
      expect(r.boxes.every((b) => b.up === 0)).toBe(true);
    });
  });

  describe('the elephant', () => {
    it('comes through the curtain at 30%, with him on its back and out of reach', () => {
      const w = meet(2), r = w.ringmaster!;
      expect(r.zombie.health / r.zombie.fullHealth).toBeCloseTo(RINGMASTER.elephant, 2);
      expect(r.elephant!.alive && r.zombie.under && !r.elephant!.zombie.under).toBe(true);
      const own = r.zombie.health; hit(w, 500);
      expect(r.zombie.health).toBe(own);
    });
    it('is stunned by a tent pole it is lured into, and burning canvas makes the ring smaller', () => {
      const w = meet(2), r = w.ringmaster!, e = r.elephant!, health = () => e.zombie.health;
      let before = health();
      const seen = until(w, () => e.act === 'stunned', 120, () => {
        before = health();
        // On the far side of the nearest pole.
        const o = [...r.poles].filter((q) => q.state === 'up').sort((a, b) => apart(a, e) - apart(b, e))[0], at = ahead(o, toward(e, o), 2.2);
        if (e.act === 'walk' || e.actPhase === 'windup') place(w, at.x, at.z);
      });
      expect(e.act).toBe('stunned');
      expect(before - health()).toBeGreaterThan(e.zombie.fullHealth * ELEPHANT.pole * 0.99);
      expect(types(seen)).toContain('poleFalls');
      const i = r.poles.findIndex((q) => q.state === 'falling');
      expect(types(until(w, () => r.poles[i].state === 'down', CANVAS.falls + 0.2))).toContain('canvasLands');
      const c = r.poles[i].canvas;
      w.player.invulnerable = 0; w.player.health = 100; place(w, c.x, c.z);
      until(w, () => false, 0.6, () => place(w, c.x, c.z));
      expect(w.player.health < 100 || !!w.player.ailing.active.fire).toBe(true);
      expect(apart(r.cannonAt, c)).toBeGreaterThan(CANVAS.radius + 1.5);
    });
    it('stomps rings a roll goes over, and sprays a jet that sweeps past', () => {
      const w = meet(2), e = w.ringmaster!.elephant!;
      lures(w, 'stomp', 'hit');
      expect(e.waves.length).toBe(ELEPHANT.stomp.rings);
      lures(w, 'spray', 'hit');
      const from = e.jet;
      until(w, () => e.actPhase !== 'hit', 3);
      expect(Math.abs(e.jet - from)).toBeGreaterThan(1);
    });
    it('stays inside the ring whatever it does, and so does he', () => {
      const w = meet(2), r = w.ringmaster!, e = r.elephant!;
      until(w, () => false, 40, () => { place(w, Math.sin(w.time) * 11, Math.cos(w.time * 0.7) * 11); expect(apart(e, r.ring)).toBeLessThan(BIGTOP.radius); });
    });
    it('goes down at the side, clear of the cannon and of the middle, and he goes on alone', () => {
      for (const seed of [3, 4, 5]) {
        const w = meet(3, true, seed), r = w.ringmaster!, e = r.elephant!;
        until(w, () => e.act === 'down', 5);
        expect(e.act).toBe('down');
        expect(apart(e, r.cannonAt)).toBeGreaterThan(5);
        expect(apart(e, r.ring)).toBeGreaterThan(8);
        expect(r.zombie.under).toBe(false);
        expect(r.anger).toBe(3);
        expect(r.alive).toBe(true);
      }
    });
  });

  it('plays to a crowd that cheers when he hits the player and boos when he is hit', () => {
    const moods = (all: GameEvent[]) => all.flatMap((e) => (e.type === 'crowd' ? [e.mood] : []));
    const w = meet(0), r = w.ringmaster!;
    until(w, () => false, 3);
    hit(w, 300);
    expect(moods(until(w, () => false, 1))).toContain('boo');
    expect(r.mood).toBeLessThan(0);
    until(w, () => false, 3);
    w.player.invulnerable = 0; w.damagePlayer(20);
    expect(moods(until(w, () => false, 1))).toContain('cheer');
  });

  it('dies at the main pole: won and saved at once, cards wait for the end of it, and then the film takes over', () => {
    const w = meet(3), r = w.ringmaster!;
    const last = until(w, () => !r.alive, 40, () => { if (!r.zombie.under) hit(w, 1500); });
    expect(types(last)).toContain('ringDied');
    expect(w.won && !w.beaten).toBe(true);
    const seen = until(w, () => r.phase === 'dead', 10, () => { if (r.phase === 'dying') expect(w.cardsWait).toBe(true); });
    expect(w.progression.pendingChoices).toBeGreaterThan(0);
    expect(seen.flatMap((e) => (e.type === 'ringBeat' ? [e.beat] : []))).toEqual(['limps', 'stands', 'hat', 'hush']);
    expect(apart(r, BIGTOP.bow)).toBeLessThan(0.3);
    expect(Math.abs(Math.sin(r.heading))).toBeLessThan(0.1);
    until(w, () => w.beaten, 8);
    expect(w.beaten).toBe(true);
    expect(r.deadFor).toBeGreaterThanOrEqual(RING_DEATH.leaves);
  });

  it('can be beaten by somebody who heeds what it shows', () => { expect([1, 2, 3, 4].map((s) => bout(s, 'rifle', 1)).filter((b) => b.won).length).toBeGreaterThanOrEqual(2); }, 60000);
  it('and not by somebody who does not', () => { expect([1, 2, 3].map((s) => bout(s, 'rifle', 0)).filter((b) => b.won).length).toBe(0); }, 60000);
});
