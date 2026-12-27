import { describe, expect, it } from 'vitest';
import { ANCHOR, ANCHOR_ACTS, ANCHOR_ATTACKS, ANCHOR_DEATH, ANCHOR_SCENE, COMMERCIAL, PLAZA, SPOTLIGHT, WEATHER, WIRES, type AnchorAct } from '../src/data/anchor';
import { bossName, hasBoss } from '../src/data/level';
import { MIDTOWN } from '../src/data/midtown';
import { NEWS } from '../src/data/ticker';
import { headingOf } from '../src/sim/math';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';
import { bout, STAGE } from './anchorfight';

const STEP = 1 / 60;
function until(w: World, done: () => boolean, most = 30, each?: () => Partial<PlayerInput> | void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * 60 && !done(); i++) { w.step({ ...NO_INPUT, ...(each?.() ?? {}) }, STEP); all.push(...w.drainEvents()); }
  return all;
}
const place = (w: World, x: number, z: number) => { w.player.x = x; w.player.z = z; w.player.vx = w.player.vz = 0; };
const types = (all: GameEvent[]) => all.map((e) => e.type);
const hit = (w: World, damage: number) => w.harmBoss(w.anchor!.zombie, damage, {});
/** In one of the three parts of the fight, with a player who cannot be hurt unless asked. */
function meet(anger = 0, safe = true, seed = 3): World {
  const w = new World(STAGE, seed, null, true);
  until(w, () => w.anchor?.phase === 'fight');
  w.player.invulnerable = Infinity;
  const a = w.anchor!;
  for (let k = 1; k <= anger; k++) {
    // Each part has a commercial that comes before the next.
    until(w, () => a.anger === k, 60, () => { if (!a.zombie.under) hit(w, 400); });
    expect(a.anger).toBe(k);
  }
  if (!safe) w.player.invulnerable = 0;
  return w;
}
const awaits = (w: World, act: AnchorAct, part = 'windup', each?: () => Partial<PlayerInput> | void) => {
  const a = w.anchor!, seen = until(w, () => a.act === act && a.actPhase === part, 90, () => { w.player.health = 100; return each?.(); });
  expect(a.act, act).toBe(act);
  return seen;
};
const body = (w: World, what: 'camera' | 'light' | 'tower', i = 0) => w.anchor!.gear.find((g) => g.what === what && g.i === i)!.body;

describe('the boss of the city center', () => {
  it('belongs to level 6', () => { expect(hasBoss(MIDTOWN)).toBe(true); expect(bossName(MIDTOWN)).toBe(MIDTOWN.plaza!.name); });

  it('shuts the gate behind the player and saves a checkpoint, and can be started from there', () => {
    const w = new World(STAGE);
    place(w, 0, PLAZA.way.z + 3);
    const seen = until(w, () => !!w.anchor, 12, () => ({ moveZ: -1 }));
    expect(types(seen)).toEqual(expect.arrayContaining(['plazaShuts', 'checkpoint']));
    until(w, () => false, 14, () => ({ moveZ: 1 }));
    expect(w.player.z).toBeLessThan(PLAZA.way.z);
    for (const level of [STAGE, MIDTOWN]) {
      const v = new World(level, 1, null, true), at = level.plaza!;
      expect(v.player.x > at.lot.x0 && v.player.x < at.lot.x1 && v.player.z > at.lot.z0 && v.player.z < at.lot.z1).toBe(true);
      until(v, () => !!v.anchor, 4);
      expect(v.anchor).toBeTruthy();
    }
  });

  it('opens with the news and a leap through the glass, while the player can only watch, and a dodge skips to the fight', () => {
    const w = new World(STAGE, 1, null, true), stood = { x: w.player.x, z: w.player.z };
    until(w, () => !!w.anchor);
    const seen = until(w, () => !w.anchor!.holds, 20, () => ({ moveX: 1 })).flatMap((e) => (e.type === 'anchorScene' ? [e.beat] : []));
    expect(seen).toEqual(['stops', 'looks', 'stands', 'leaps', 'glass', 'lands', 'cables', 'jaw', 'scream', 'whole']);
    expect(Math.hypot(w.player.x - stood.x, w.player.z - stood.z)).toBeLessThan(0.6);
    const v = new World(STAGE, 1, null, true);
    until(v, () => !!v.anchor);
    until(v, () => false, 1);
    const skipped = until(v, () => v.anchor!.phase === 'fight', 3, () => ({ dodge: true }));
    expect(v.anchor!.phase).toBe('fight');
    expect(skipped.some((e) => e.type === 'anchorScene' && e.beat === 'glass')).toBe(true);
  });

  it('never brings another zombie into the fight', () => {
    const w = meet(0);
    for (let k = 0; k < 3; k++) { until(w, () => false, 20, () => { if (!w.anchor!.zombie.under) hit(w, 3); }); expect(w.zombies.every((z) => z.kind === 'anchor' || z.kind === 'newsgear')).toBe(true); }
  });

  it('whirls his microphone round him, which a roll goes under, and slams it down where the player was', () => {
    for (const rolls of [false, true]) {
      const w = meet(0, false), a = w.anchor!;
      awaits(w, 'swing', 'hit', () => { const d = Math.hypot(w.player.x - a.x, w.player.z - a.z); w.player.invulnerable = 0; return d > 4 ? { moveX: a.x - w.player.x, moveZ: a.z - w.player.z } : {}; });
      w.player.health = 100;
      const hurt = until(w, () => a.act !== 'swing', 3, () => ({ dodge: rolls && a.threatens(0.12), moveX: 0.01 })).some((e) => e.type === 'playerHurt');
      if (rolls) expect(a.act).toBe('slam'); else expect(hurt).toBe(true);
    }
  });

  it('screams in a cone that shoves the player back, and is not heard behind the desk', () => {
    const w = meet(0, false), a = w.anchor!;
    awaits(w, 'scream', 'hit');
    const far = Math.hypot(w.player.x - a.x, w.player.z - a.z);
    expect(a.hears(w.player)).toBe(true);
    until(w, () => a.act !== 'scream', 3, () => { w.player.health = 100; });
    expect(Math.hypot(w.player.x - a.x, w.player.z - a.z)).toBeGreaterThan(far + 0.8);
    expect(ANCHOR_ATTACKS.scream.arc).toBeLessThan(45);
  });

  it('hurls his desk, which stays as cover until he smashes it', () => {
    const w = meet(0), a = w.anchor!;
    awaits(w, 'desk');
    until(w, () => a.desk.state === 'lying', 6);
    expect(a.desk.state).toBe('lying');
    const near = w.colliders.some((c) => Math.hypot(c.x - a.desk.x, c.z - a.desk.z) < 0.01);
    expect(near).toBe(true);
    const seen = until(w, () => a.desk.state !== 'lying', 40);
    expect(types(seen)).toContain('deskBreaks');
    expect(w.colliders.some((c) => Math.hypot(c.x - a.desk.x, c.z - a.desk.z) < 0.01)).toBe(false);
  });

  describe('the weather', () => {
    it('comes at two thirds, shows its squares in time, and always leaves some free', () => {
      const w = meet(1), a = w.anchor!, kinds = new Set<string>();
      for (let k = 0; k < 6; k++) {
        until(w, () => !!a.weather, 60);
        const { kind, squares } = a.weather!;
        kinds.add(kind);
        expect(squares.length).toBe(WEATHER.across * WEATHER.deep);
        expect(squares.some(Boolean) && !squares.every(Boolean)).toBe(true);
        const told = w.time;
        until(w, () => !a.weather || a.strikes! <= 0, 10);
        expect(w.time - told).toBeGreaterThan(1.2);
        until(w, () => !a.weather, 20);
      }
      expect(kinds.size).toBe(3);
    });

    it('hurts only where the map says so', () => {
      for (const inside of [true, false]) {
        const w = meet(1), a = w.anchor!, harmed: boolean[] = [];
        until(w, () => a.weather?.kind === 'lightning', 120);
        const i = a.weather!.squares.indexOf(inside), at = a.square(i);
        const seen = until(w, () => a.weather?.round !== 0, 6, () => { place(w, at.x, at.z); w.player.health = 100; w.player.ailing.active = {}; w.player.invulnerable = a.strikes! < 0.02 ? 0 : 1; });
        expect(types(seen)).toContain('weatherHits');
        harmed.push(!!w.player.ailing.active.electric || w.player.health < 95);
        expect(harmed).toEqual([inside]);
      }
    });
  });

  it('takes less and is faster in the spotlight, until the camera is shot', () => {
    const w = meet(0), a = w.anchor!;
    until(w, () => a.onAir, 60);
    expect(a.takes).toBe(SPOTLIGHT.takes);
    const before = a.zombie.health; hit(w, 100);
    expect(before - a.zombie.health).toBeCloseTo(100 * SPOTLIGHT.takes, 0);
    const lens = body(w, 'camera')!;
    w.harmBoss(lens, 1e4, {});
    expect(a.spot.mends).toBeGreaterThan(SPOTLIGHT.mends - 1);
    expect(a.onAir).toBe(false);
    const seen = until(w, () => a.spot.mends <= 0, SPOTLIGHT.mends + 2);
    expect(types(seen)).toContain('cameraOn');
    expect(body(w, 'camera')).toBeTruthy();
  });

  it('goes for a commercial once in each part and heals, and shooting out the lights cuts it short', () => {
    const run = (cut: boolean) => {
      const w = meet(0), a = w.anchor!;
      until(w, () => a.share < ANCHOR.breaks[0], 20, () => { if (!a.zombie.under) hit(w, 100); });
      awaits(w, 'break', 'hit');
      const low = a.zombie.health, start = w.time;
      if (cut) for (let i = 0; i < PLAZA.lights.length; i++) w.harmBoss(body(w, 'light', i)!, 1e4, {});
      until(w, () => a.act !== 'break', 14);
      return { healed: (a.zombie.health - low) / a.zombie.fullHealth, seconds: w.time - start, w, a };
    };
    const whole = run(false), short = run(true);
    expect(whole.healed).toBeGreaterThan(COMMERCIAL.heals * 0.9);
    expect(whole.seconds).toBeGreaterThan(ANCHOR_ACTS.break.hit);
    expect(short.healed).toBeLessThan(0.01);
    expect(short.seconds).toBeLessThan(3);
    // Not again in this part.
    const acts = until(whole.w, () => whole.a.anger > 0, 25);
    expect(types(acts)).not.toContain('adStarts');
  });

  it('drags a van over the plaza, which stays where it stops', () => {
    const w = meet(1), a = w.anchor!, was = a.vans.map((v) => ({ x: v.x, z: v.z }));
    awaits(w, 'van', 'hit', () => place(w, 4, 12));
    expect(a.lane).toBeTruthy();
    const i = a.vanAt;
    until(w, () => a.vans[i].wrecked && a.vans[i].slid < 0, 8);
    expect(a.vans[i].wrecked).toBe(true);
    expect(Math.hypot(a.vans[i].x - was[i].x, a.vans[i].z - was[i].z)).toBeGreaterThan(4);
    expect(w.colliders.some((c) => c.x === a.vans[i].x && c.z === a.vans[i].z)).toBe(true);
  });

  it('puts out the lights at 30%, jumps between the towers, and falls with one that is shot', () => {
    const w = meet(2), a = w.anchor!;
    until(w, () => a.dark >= 1, 10);
    expect(a.dark).toBe(1);
    awaits(w, 'perch', 'hit');
    expect(a.perched).toBe(true);
    const i = a.perchOn;
    expect(i).toBeGreaterThanOrEqual(0);
    w.harmBoss(body(w, 'tower', i)!, 1e4, {});
    const seen = until(w, () => a.towers[i].state === 'down', 5);
    expect(seen.some((e) => e.type === 'towerLands' && e.hit)).toBe(true);
    expect(a.act).toBe('stunned');
    expect(a.towers.filter((t) => t.state === 'up').length).toBe(3);
    expect(body(w, 'tower', i)).toBeNull();
    expect(a.takes).toBeGreaterThan(1);
  });

  it('gets a shock from a live wire he is lured over', () => {
    const w = meet(2), a = w.anchor!;
    const seen = until(w, () => a.act === 'shocked', 90, () => {
      w.player.health = 100;
      // On the far side of a wire from him.
      const o = [...a.wires].sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0], mid = { x: (o.x + o.tip.x) / 2, z: (o.z + o.tip.z) / 2 }, d = Math.hypot(mid.x - a.x, mid.z - a.z) || 1;
      place(w, mid.x + ((mid.x - a.x) / d) * 4, mid.z + ((mid.z - a.z) / d) * 4);
    });
    expect(seen.some((e) => e.type === 'wireShocks' && e.who === 'boss')).toBe(true);
    expect(WIRES.wide).toBeGreaterThan(0);
  });

  it('signs off: the level is won and saved at once, cards wait for the end of it, then the way to the park opens', () => {
    const w = meet(2), a = w.anchor!;
    until(w, () => !a.zombie.under && a.share <= ANCHOR.breaks[2] + 0.01, 40, () => { if (!a.zombie.under) hit(w, 150); });
    const last = until(w, () => !a.alive, 40, () => { if (!a.zombie.under) hit(w, 1500); });
    expect(types(last)).toContain('anchorDied');
    expect(w.won).toBe(true);
        const seen = until(w, () => a.deadFor > ANCHOR_DEATH.open + 0.1, 15, () => { if (a.phase === 'dying') expect(w.cardsWait).toBe(true); });
    expect(w.progression.pendingChoices).toBeGreaterThan(0);
    expect(seen.flatMap((e) => (e.type === 'anchorBeat' ? [e.beat] : []))).toEqual(['stands', 'tie', 'speaks', 'bursts', 'card', 'falls', 'down', 'gate']);
    expect(types(seen)).toContain('plazaOpens');
    expect(w.zombies.filter((z) => z.kind === 'newsgear')).toEqual([]);
    const { exit } = STAGE.plaza!;
    place(w, (exit.x0 + exit.x1) / 2, exit.z + 3);
    until(w, () => w.beaten, 12, () => ({ moveZ: -1 }));
    expect(w.beaten).toBe(true);
  });

  it('has jokes in its ticker, and none that says what comes next', () => {
    const lines = Object.values(NEWS).flat();
    expect(lines.length).toBeGreaterThan(30);
    expect(lines.filter((l) => /\b(incoming|look out|dodge|duck|watch out|about to|next attack)\b/i.test(l))).toEqual([]);
  });

  it('starts every part of the opening after the one before', () => { const v = Object.values(ANCHOR_SCENE).slice(0, 11); expect([...v].sort((a, b) => a - b)).toEqual(v); expect(headingOf(0, 1)).toBe(0); });

  it('can be beaten by somebody who heeds what it shows, and not by somebody who does not', () => {
    const good = [1, 2, 3, 4, 5].map((s) => bout(s, 'rifle', 1)).filter((b) => b.won).length, bad = [1, 2, 3, 4].map((s) => bout(s, 'rifle', 0)).filter((b) => b.won).length;
    expect(good).toBeGreaterThanOrEqual(2);
    expect(bad).toBe(0);
  }, 60000);
});
