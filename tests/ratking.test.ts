import { describe, expect, it } from 'vitest';
import { bossName, hasBoss } from '../src/data/level';
import { DEN } from '../src/data/ratden';
import { CLIMB, CURRENT, FLOOD, LOOSE, RATKING, RAT_ATTACKS, RAT_DEATH, RAT_SCENE, type RatAct } from '../src/data/ratking';
import { UNDERCITY } from '../src/data/undercity';
import { RatKing } from '../src/sim/ratking';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';
import { bout, EMPTY_CITY } from './ratfight';

const STEP = 1 / 60, at = UNDERCITY.den!;
function until(w: World, done: () => boolean, most = 30, each?: () => Partial<PlayerInput> | void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * 60 && !done(); i++) { w.step({ ...NO_INPUT, ...(each?.() ?? {}) }, STEP); all.push(...w.drainEvents()); }
  return all;
}
const place = (w: World, x: number, z: number) => { w.player.x = at.x + x; w.player.z = at.z + z; w.player.vx = w.player.vz = 0; };
const on = (w: World, slab: number) => place(w, DEN.slabs[slab].x, DEN.slabs[slab].z);
const strike = (w: World, damage: number, elemental = {}) => { const { zombie } = w.ratking!.main; const under = zombie.under; zombie.under = false; w['damageZombie'](zombie, damage, 0, 0, null, elemental); zombie.under = under; };
/** In one of the three parts of the fight, with a player who cannot be hurt unless asked. */
function meet(anger = 0, safe = true, seed = 3): World {
  const w = new World(EMPTY_CITY, seed, null, true);
  until(w, () => w.ratking?.phase === 'fight');
  w.player.invulnerable = Infinity;
  const r = w.ratking!;
  for (let a = 1; a <= anger; a++) { strike(w, 1e6); until(w, () => r.anger === a && !r.change, 25); expect(r.anger).toBe(a); }
  until(w, () => Math.abs(r.water - [DEN.water.wet, DEN.water.knee, DEN.water.waist][anger]) < 0.01, 6);
  if (!safe) w.player.invulnerable = 0;
  return w;
}
const awaits = (w: World, act: RatAct, part = 'windup', each?: () => Partial<PlayerInput> | void) => {
  const find = () => w.ratking!.bodies.find((b) => b.act === act && b.phase === part);
  const seen = until(w, () => !!find(), 90, () => { w.player.health = 100; return each?.(); });
  expect(find(), act).toBeTruthy();
  return { b: find()!, seen };
};
const slay = (w: World) => { strike(w, 1e6); };
const types = (all: GameEvent[]) => all.map((e) => e.type);

describe('the boss of the sewers', () => {
  it('belongs to level 5', () => { expect(hasBoss(UNDERCITY)).toBe(true); expect(bossName(UNDERCITY)).toBe('The Rat King'); });

  it('shuts the gate behind the player and saves a checkpoint, and can be started from there', () => {
    const w = new World(EMPTY_CITY);
    w.player.x = at.x - 19; w.player.z = at.z;
    const seen = until(w, () => !!w.ratking, 12, () => ({ moveX: 1 }));
    expect(types(seen)).toEqual(expect.arrayContaining(['denShuts', 'checkpoint']));
    expect(w.ratking).toBeTruthy();
    until(w, () => false, 14, () => ({ moveX: -1 }));
    expect(w.player.x).toBeGreaterThan(at.x - DEN.radius);
    const v = new World(EMPTY_CITY, 1, null, true);
    expect(Math.hypot(v.player.x - at.x, v.player.z - at.z)).toBeLessThan(DEN.radius);
    until(v, () => !!v.ratking, 4);
    expect(v.ratking).toBeTruthy();
  });

  it('starts as one rat and ends as a scream, while the player can only watch, and a dodge skips to the fight', () => {
    const w = new World(EMPTY_CITY, 1, null, true), stood = { x: w.player.x, z: w.player.z };
    until(w, () => !!w.ratking);
    const seen = until(w, () => !w.ratking!.holds, 20, () => ({ moveX: 1 })).flatMap((e) => (e.type === 'ratScene' ? [e.beat] : []));
    expect(seen).toEqual(['first', 'few', 'flood', 'pile', 'knot', 'rears', 'scream', 'whole']);
    expect(Math.hypot(w.player.x - stood.x, w.player.z - stood.z)).toBeLessThan(0.2);
    const v = new World(EMPTY_CITY, 1, null, true);
    until(v, () => (v.ratking?.time ?? 0) > 1.5);
    v.step({ ...NO_INPUT, dodge: true }, STEP);
    until(v, () => v.ratking!.phase === 'fight', 0.5);
    expect(v.ratking!.phase).toBe('fight');
    expect(v.ratking!.time).toBeLessThan(RAT_SCENE.ends + 0.1);
  });

  it('leaves no other zombie about on the wet floor', () => {
    const w = new World(UNDERCITY, 5, null, true);
    until(w, () => (w.ratking?.time ?? 0) > RAT_SCENE.ends + 5);
    expect(w.zombies.map((z) => z.kind)).toEqual(['ratking']);
  });

  it('is stunned when it rolls into a wall', () => {
    const w = meet(), { b } = awaits(w, 'roll');
    const seen = until(w, () => b.act === 'stunned', 6, () => place(w, b.x > at.x ? 9 : -9, 9));
    expect(types(seen)).toEqual(expect.arrayContaining(['ratWall', 'ratStunned']));
    expect(Math.hypot(b.x - at.x, b.z - at.z)).toBeGreaterThan(DEN.radius - RATKING.radius.whole - 0.3);
    const stood = { x: b.x, z: b.z };
    until(w, () => b.act !== 'stunned', 5);
    expect(Math.hypot(b.x - stood.x, b.z - stood.z)).toBeLessThan(0.01);
  });

  it('strikes all round with its tails, unless the player is out of reach or rolls', () => {
    const w = meet(0, false), { b } = awaits(w, 'whip', 'windup', () => place(w, w.ratking!.x - at.x + 3, w.ratking!.z - at.z));
    const { health } = w.player;
    w.player.armor = 0;
    until(w, () => b.phase === 'recover' || b.act !== 'whip', 3, () => { w.player.x = b.x - 3; w.player.z = b.z; });
    expect(w.player.health).toBeLessThan(health);
    const v = meet(0, false), o = awaits(v, 'whip', 'windup', () => place(v, v.ratking!.x - at.x + 3, v.ratking!.z - at.z)).b, before = v.player.health;
    until(v, () => o.phase === 'recover' || o.act !== 'whip', 3, () => { v.player.x = o.x + (o.x > at.x ? -7.5 : 7.5); v.player.z = o.z; });
    expect(v.player.health).toBe(before);
  });

  it('goes into one pipe and bursts out of another, which drips first', () => {
    const w = meet(), { b } = awaits(w, 'pipe', 'hit');
    expect(b.zombie.under).toBe(true); expect(w.ratking!.hidden).toBe(true);
    expect(b.out).not.toBe(b.pipe);
    const seen = until(w, () => b.phase === 'recover'), drip = seen.find((e) => e.type === 'ratDrips')!, out = DEN.pipes[b.out];
    expect(Math.hypot(drip.x - at.x - out.x, drip.z - at.z - out.z)).toBeLessThan(0.1);
    expect(types(seen)).toContain('ratBursts');
    expect(b.zombie.under).toBe(false);
  });

  it('falls from the ceiling where rubble fell, and stays put for the last moment', () => {
    const w = meet(), { b } = awaits(w, 'drop', 'hit');
    let last = { x: 0, z: 0 };
    const seen = until(w, () => b.phase === 'recover', 4, () => { if (b.lasts - b.time > RAT_ATTACKS.drop.settles - 0.03) last = { x: b.x, z: b.z }; });
    expect(seen.filter((e) => e.type === 'ratRubble').length).toBeGreaterThan(5);
    expect(Math.hypot(b.x - last.x, b.z - last.z)).toBeLessThan(0.3);
  });

  it('throws rats that show where they land', () => {
    const w = meet(), { b } = awaits(w, 'toss', 'hit', () => { const r = w.ratking!, k = -4 / Math.max(0.5, Math.hypot(r.x - at.x, r.z - at.z)); place(w, (r.x - at.x) * k, (r.z - at.z) * k); }), r = w.ratking!;
    expect(b).toBeTruthy(); expect(r.flying.length).toBe(RAT_ATTACKS.toss.many.dry); expect(r.rings.length).toBe(r.flying.length);
    const to = r.flying.map((f) => f.to), splats = until(w, () => !r.flying.length, 4).filter((e) => e.type === 'ratSplat');
    expect(splats.length).toBe(to.length);
    for (const s of splats) expect(Math.min(...to.map((t) => Math.hypot(t.x - s.x, t.z - s.z)))).toBeLessThan(0.01);
  });

  describe('the hole where the grate was', () => {
    const off = (w: World, o: { x: number; z: number } = w.player) => Math.hypot(o.x - at.x, o.z - at.z), edge = DEN.grate.r + 0.3;
    it('can be walked over while the grate is whole, and never after', () => {
      const whole = meet(0);
      place(whole, -4, 0); let least = 9;
      until(whole, () => false, 1.6, () => { least = Math.min(least, off(whole)); return { moveX: 1 }; });
      expect(least).toBeLessThan(DEN.grate.r);
      for (const anger of [1, 2]) {
        const w = meet(anger);
        for (let k = 0; k < 6; k++) {
          const a = k * 1.05 + 0.1; place(w, Math.cos(a) * 4, Math.sin(a) * 4);
          until(w, () => { if (!w.ratking!.holder) expect(off(w)).toBeGreaterThan(edge); return false; }, 1.5, () => ({ moveX: -Math.cos(a), moveZ: -Math.sin(a), dodge: k % 2 === 0 }));
        }
      }
    });
    it('throws the player and what lies there to its edge as it opens', () => {
      const w = meet(0), lies = w.addPickup({ item: 'armor' }, at.x + 0.5, at.z)!;
      strike(w, 1e6);
      until(w, () => !!w.hole, 12, () => { if (w.ratking!.anger === 0) { place(w, 1, 0.5); w.player.health = 100; } });
      expect(w.hole).toBeTruthy(); expect(off(w)).toBeGreaterThan(edge);
      const now = w.pickups.filter((o) => 'item' in o.kind && o.kind.item === 'armor' && off(w, o) < 5);
      expect(now.some((o) => o.id === lies.id)).toBe(false);
      for (const o of [...now, w.addPickup({ item: 'armor' }, at.x, at.z)!]) expect(off(w, o)).toBeGreaterThan(DEN.grate.r);
    });
    it('drags a held player round it', () => {
      const w = meet(1), r = w.ratking!, b = r.bodies[0];
      place(w, -5, 0); w.player.invulnerable = 0;
      Object.assign(b, { x: at.x + 6, z: at.z, act: 'grab', phase: 'hit', time: 0, tail: { x: w.player.x, z: w.player.z, long: 11, held: true } });
      r.tailBody = w.addZombie('rattail', w.player.x, w.player.z);
      until(w, () => { expect(off(w)).toBeGreaterThan(edge); return !r.holder; }, 12, () => { w.player.health = 100; });
      expect(r.holder).toBeNull(); expect(w.player.x).toBeGreaterThan(at.x);
    });
    it('is gone round by loose rats, and the ladder can be reached from every side', () => {
      const w = meet(1); w.zombies = w.zombies.filter((z) => z.kind !== 'rat');
      place(w, -5, 0); const rat = w.addZombie('rat', at.x + 4, at.z);
      until(w, () => { expect(off(w, rat)).toBeGreaterThan(DEN.grate.r); return Math.hypot(rat.x - w.player.x, rat.z - w.player.z) < 1.6; }, 8, () => { place(w, -5, 0); w.player.health = 100; });
      expect(Math.hypot(rat.x - w.player.x, rat.z - w.player.z)).toBeLessThan(1.6);
      const end = meet(2); slay(end); until(end, () => end.ratking!.open, 40);
      expect(end.hole).toBeTruthy(); expect(Math.hypot(DEN.ladder.x, DEN.ladder.z)).toBeGreaterThan(DEN.grate.r + 1.5);
      place(end, 0.3, 4); until(end, () => !!end.player.climb, 8, () => { const { x, z } = end.player; return Math.abs(x - at.x) < 3.4 && z > at.z - 1 ? { moveX: 1, moveZ: z < at.z + 2 ? -1 : 0 } : { moveX: Math.sign(at.x - x), moveZ: z > at.z - 4.6 ? -1 : 0 }; });
      expect(end.player.climb).toBeTruthy();
    });
  });

  describe('the grab', () => {
    /** On its tail. */
    function held(): World {
      const w = meet(0, false);
      awaits(w, 'grab', 'windup', () => { const r = w.ratking!, k = 13 / Math.max(0.1, Math.hypot(r.x - at.x, r.z - at.z)); if (r.bodies[0].act === 'move') place(w, -(r.x - at.x) * k, -(r.z - at.z) * k); });
      until(w, () => !!w.ratking!.holder, 4);
      expect(w.ratking!.holder).toBeTruthy();
      return w;
    }
    it('comes only from far away, and leaves time to shoot', () => {
      const w = held(), b = w.ratking!.holder!;
      expect(Math.hypot(w.player.x - b.x, w.player.z - b.z)).toBeGreaterThan(8);
      const { time } = w; w.player.health = 100;
      const seen = until(w, () => !w.ratking!.holder, 10, () => ({ moveX: 1 }));
      expect(w.time - time).toBeGreaterThan(2.5);
      expect(seen.some((e) => e.type === 'ratTail' && e.beat === 'bite')).toBe(true);
      expect(w.player.health).toBeLessThan(100);
    });
    it('is cut by shooting the tail, even with the pistol, which stuns it', () => {
      const w = held(), r = w.ratking!, b = r.holder!, { health } = r;
      const seen = until(w, () => !r.holder, 10, () => ({ aimX: b.x - w.player.x, aimZ: b.z - w.player.z, fire: true, aimAssist: true }));
      expect(seen.some((e) => e.type === 'ratTail' && e.beat === 'cut')).toBe(true);
      expect(b.act).toBe('stunned');
      expect(r.health).toBe(health);
      expect(w.zombies.some((z) => z.kind === 'rattail')).toBe(false);
    });
  });

  it('tears the grate open at two thirds, floods the room to the knees and becomes three that share one health', () => {
    const w = meet(1), r = w.ratking!;
    expect(r.bodies.map((b) => b.form)).toEqual(['mass', 'mass', 'mass']);
    expect(r.share).toBeCloseTo(RATKING.splits, 5);
    expect(r.water).toBeCloseTo(DEN.water.knee, 1);
    w['damageZombie'](r.bodies[2].zombie, 500, 0, 0, null);
    expect(new Set(r.bodies.map((b) => Math.round(b.zombie.health))).size).toBe(1);
    expect(r.health).toBeLessThan(RATKING.health * RATKING.splits - 400);
  });

  it('drops loose rats when it is hurt only while it is three, never too many, and hurting those does not hurt it', () => {
    const w = meet(1), r = w.ratking!, rats = () => w.zombies.filter((z) => z.kind === 'rat');
    for (let i = 0; i < 12; i++) strike(w, LOOSE.per);
    expect(rats().length).toBeGreaterThan(2); expect(rats().length).toBeLessThanOrEqual(LOOSE.most);
    until(w, () => rats().every((z) => z.state !== 'thrown'), 3);
    const { health } = r;
    w['damageZombie'](rats()[0], 1e6, 0, 0, null);
    expect(r.health).toBe(health);
    strike(w, 1e6);
    until(w, () => r.anger === 2 && !r.change, 20);
    expect(rats()).toEqual([]);
    strike(w, 500); until(w, () => false, 1);
    expect(rats()).toEqual([]);
  });

  it('slows whoever wades, never hurts them, and leaves the slabs dry', () => {
    const run = (anger: number, slab: boolean) => {
      const w = meet(anger);
      if (slab) on(w, 1); else place(w, 0, 6);
      w.player.vx = w.player.vz = 0;
      let top = 0;
      until(w, () => false, 0.35, () => { w.ratking!.bodies.forEach((b) => { b.x = at.x - 10; b.z = at.z + 5; b.pause = 9; b.act = anger === 2 ? 'dive' : 'move'; b.wants = null; }); top = Math.max(top, Math.hypot(w.player.vx, w.player.vz)); return { moveX: 1 }; });
      return top;
    };
    const dry = run(0, false), knee = run(1, false), waist = run(2, false), slab = run(2, true);
    expect(knee).toBeLessThan(dry * 0.85); expect(waist).toBeLessThan(knee * 0.85); expect(slab).toBeGreaterThan(dry * 0.95);
  });

  it('carries electricity to everybody who stands in the water, and to nobody on a slab', () => {
    const shock = (dry: boolean) => {
      const w = meet(1), r = w.ratking!, unit = w.objects.find((o) => o.wired)!;
      w.player.invulnerable = 0; w.player.armor = 0;
      until(w, () => false, 0.05);
      if (dry) on(w, 1); else place(w, 0, 6);
      const before = { boss: r.health, player: w.player.health };
      w['harmObject'](unit, {}, 1, 1e6);
      let ran = 0;
      for (let i = 0; i < 60 * CURRENT.pulses * CURRENT.every + 10; i++) { for (const b of r.bodies) { b.act = 'move'; b.pause = 9; b.wants = null; } if (dry) on(w, 1); else place(w, 0, 6); r['waits'].toss = 99; w.step(NO_INPUT, STEP); ran += w.drainEvents().filter((e) => e.type === 'currentRuns').length; }
      expect(ran).toBeGreaterThanOrEqual(CURRENT.pulses);
      return { boss: before.boss - r.health, player: before.player - w.player.health };
    };
    const wet = shock(false), dry = shock(true);
    expect(wet.boss).toBeGreaterThan(CURRENT.boss * CURRENT.pulses * 2.5);
    expect(wet.player).toBeGreaterThan(0); expect(dry.player).toBe(0);
  });

  it('swims unseen round the slabs in the last part, comes up and breaks them one by one, and is stunned there', () => {
    const w = meet(2), r = w.ratking!, { b, seen } = awaits(w, 'smash', 'windup', () => { on(w, w.ratking!.standing[0]); });
    expect(seen.length).toBeGreaterThan(0); expect(b.zombie.under).toBe(false);
    const { slab } = b;
    until(w, () => b.act === 'stunned', 3);
    expect(r.smashed[slab]).toBe(true); expect(r.standing.length).toBe(5);
    const from = w.time; until(w, () => b.act !== 'stunned', 6);
    expect(w.time - from).toBeGreaterThan(3); expect(b.act).toBe('dive'); expect(b.zombie.under).toBe(true);
  });

  it('never breaks the last slab', () => {
    const w = meet(2), r = w.ratking!;
    for (let i = 0; i < 5; i++) r.smashed[i] = true;
    awaits(w, 'smash', 'windup', () => on(w, 5));
    const seen = until(w, () => r.main.act === 'stunned', 3);
    expect(seen.find((e) => e.type === 'slabBreaks')).toMatchObject({ slab: 5, whole: true });
    expect(r.standing).toEqual([5]);
  });

  it('lets the player leap from slab to slab, but not over the gap of a broken one, nor dodge in deep water', () => {
    const w = meet(2), r = w.ratking!, to = (i: number, k: number) => ({ moveX: DEN.slabs[k].x - DEN.slabs[i].x, moveZ: DEN.slabs[k].z - DEN.slabs[i].z });
    const dodge = (move: Partial<PlayerInput>) => { const n = Math.hypot(move.moveX!, move.moveZ!); w.player.rollWait = 0; w.player.roll = null; w.step({ ...NO_INPUT, moveX: move.moveX! / n, moveZ: move.moveZ! / n, dodge: true }, STEP); };
    for (const b of r.bodies) b.pause = 99;
    on(w, 1); dodge(to(1, 2));
    expect(w.player.roll?.leap).toBeTruthy();
    until(w, () => !w.player.roll, 2);
    expect(Math.hypot(w.player.x - at.x - DEN.slabs[2].x, w.player.z - at.z - DEN.slabs[2].z)).toBeLessThan(2.2);
    expect(w.depthAt(w.player.x, w.player.z)).toBeLessThan(0.05);
    r.smashed[2] = true;
    on(w, 1); dodge(to(1, 3));
    expect(w.player.roll?.leap).toBeFalsy();
    until(w, () => !w.player.roll, 2);
    place(w, 0, 0); until(w, () => false, 0.1); dodge({ moveX: 1, moveZ: 0 });
    expect(w.player.roll).toBeFalsy();
  });

  it('dies in the middle: the level is won and saved at once, and every loose rat with it', () => {
    const w = meet(2), r = w.ratking!;
    w['addZombie']('rat', at.x + 3, at.z, 'chase');
    slay(w);
    expect(r.alive).toBe(false);
    expect(w.zombies.filter((z) => z.kind === 'rat')).toEqual([]);
    expect(w.drainEvents().some((e) => e.type === 'ratBeat' && e.beat === 'spins')).toBe(true);
    const seen = until(w, () => r.phase === 'dead', 20);
    expect(seen.flatMap((e) => (e.type === 'ratBeat' ? [e.beat] : []))).toEqual(['pulls', 'drains', 'sinks', 'gone']);
    expect(r.winds).toBeGreaterThanOrEqual(RAT_DEATH.ends);
    expect(Math.hypot(r.x - at.x, r.z - at.z)).toBeLessThan(0.6);
    expect(r.water).toBeLessThan(0.1);
  });

  it('is carried round the hole and into it by the whirlpool, wherever it was beaten', () => {
    for (const [x, z] of [[10, 2], [-6, 9], [1, 1]] as const) {
      const w = meet(2), r = w.ratking!; Object.assign(r.main, { x: at.x + x, z: at.z + z }); place(w, 0, 3.2);
      slay(w);
      let round = 0, last = Math.atan2(r.x - at.x, r.z - at.z), hop = 0, was = { x: r.x, z: r.z };
      until(w, () => r.winds >= RAT_DEATH.sinks, 10, () => {
        const a = Math.atan2(r.x - at.x, r.z - at.z), d = Math.hypot(r.x - at.x, r.z - at.z);
        if (d > 0.3) round += Math.atan2(Math.sin(a - last), Math.cos(a - last)); last = a;
        hop = Math.max(hop, Math.hypot(r.x - was.x, r.z - was.z)); was = { x: r.x, z: r.z };
      });
      expect(Math.abs(round)).toBeGreaterThan(Math.PI * 2.7); expect(Math.sign(round)).toBe(r.whirl!.way); expect(hop).toBeLessThan(0.35);
      expect(Math.hypot(r.x - at.x, r.z - at.z)).toBeLessThan(0.4); expect(r.spin).toBeGreaterThan(0.9); expect(r.water).toBeGreaterThan(0.7);
      expect(Math.hypot(w.player.x - at.x, w.player.z - at.z)).toBeGreaterThan(RAT_DEATH.keeps - 0.1);
    }
  });

  it('has water that rises from the hole outward, over seconds, and never jumps', () => {
    const w = meet(0), r = w.ratking!; strike(w, 1e6); until(w, () => !!r.flooding, 20);
    let near = r.level(3), far = r.level(14), step = 0, t = 0, apartMost = 0;
    until(w, () => !r.flooding, 12, () => { t += STEP; step = Math.max(step, r.level(3) - near, r.level(14) - far); near = r.level(3); far = r.level(14); apartMost = Math.max(apartMost, near - far); });
    expect(t).toBeGreaterThan(FLOOD.rises - 0.3); expect(step).toBeLessThan(0.01); expect(apartMost).toBeGreaterThan(0.15); expect(far).toBeCloseTo(DEN.water.knee, 1);
  });

  it('lets a ladder down after that, which is the way out: up it, out of sight, and the level is beaten', () => {
    const w = meet(2), r = w.ratking!;
    slay(w);
    until(w, () => r.open, 25, () => place(w, DEN.ladder.x, DEN.ladder.z + 0.4));
    expect(r.phase).toBe('dead'); expect(w.beaten).toBe(false);
    until(w, () => !!w.player.climb, 1);
    until(w, () => w.beaten, CLIMB.seconds + 2);
    expect(w.beaten).toBe(true); expect(w.player.climb!.up).toBeCloseTo(CLIMB.high, 1);
  });

  it('has nothing on the way of the ladder', () => {
    const w = meet(2); slay(w); until(w, () => w.ratking!.open, 25);
    place(w, -5, 0.6);
    until(w, () => !!w.player.climb, 6, () => { const dx = at.x + DEN.ladder.x - w.player.x, dz = at.z + DEN.ladder.z - w.player.z, n = Math.hypot(dx, dz); return { moveX: dx / n, moveZ: dz / n }; });
    expect(w.player.climb).toBeTruthy();
  });

  it('can be beaten by somebody who heeds what it shows, and not by somebody who does not', () => {
    const good = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => bout(s, 'smg', 0.98)), poor = [1, 2, 3].map((s) => bout(s, 'smg', 0.2));
    expect(good.filter((b) => b.won).length).toBeGreaterThanOrEqual(4);
    expect(poor.filter((b) => b.won).length).toBeLessThanOrEqual(1);
    expect(RatKing.t(meet(0).ratking!.main)).toBeLessThanOrEqual(1);
  }, 60000);
});
