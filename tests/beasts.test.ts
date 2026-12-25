import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { ZOMBIES } from '../src/data/zombies';
import { NO_INPUT, World, type GameEvent, type PlayerInput, type Zombie } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
const STEP = 1 / 60;
/** Steps until `each` says stop. Returns everything that happened, with the time of each. */
function play(w: World, seconds: number, input: () => Partial<PlayerInput> = () => ({}), each: (now: number) => boolean | void = () => {}): { t: number; e: GameEvent }[] {
  const out: { t: number; e: GameEvent }[] = [];
  for (let t = STEP; t < seconds; t += STEP) {
    w.step({ ...NO_INPUT, ...input() }, STEP);
    out.push(...w.drainEvents().map((e) => ({ t, e })));
    if (each(t)) break;
  }
  return out;
}
/** A creek 8 m wide that runs from north to south, its middle at `at`. */
function creek(at: number, seed = 1): World {
  const w = new World(EMPTY, seed);
  w.wet = (x) => 4 - Math.abs(x - at);
  return w;
}
const aimAt = (w: World, z: Zombie) => ({ aimX: z.x - w.player.x, aimZ: z.z - w.player.z });

describe('alligator', () => {
  /** What a plain pistol needs, with the time it takes to see the animal and turn to it. */
  const REACTION = 0.75, SHOTS = Math.ceil(ZOMBIES.gator.health / 18), KILL = (SHOTS - 1) / 4.2;

  it('hides in water and nowhere else', () => {
    const w = creek(10);
    expect([w.addZombie('gator', 10, 0, 'idle').under, w.addZombie('gator', 0, 9, 'idle').under]).toEqual([true, false]);
  });

  it('cannot be hurt or aimed at under water', () => {
    const w = creek(10), z = w.addZombie('gator', 10, 0, 'idle');
    z.under = true;
    expect(w.sightLength()).toBeGreaterThan(20);
    play(w, 0.5, () => ({ aimX: 1, fire: true, aimAssist: true }));
    w['damageZombie'](z, 500, 0, 0, null);
    expect(z.health).toBe(ZOMBIES.gator.health);
  });

  it('swims at the player unseen, without leaving the water, and comes up in sight', () => {
    const w = creek(6), z = w.addZombie('gator', 7, 12, 'idle');
    let swam = 0, before = z.z;
    const log = play(w, 10, undefined, () => {
      if (z.under) { swam += Math.abs(z.z - before); before = z.z; expect(w.wet(z.x, z.z)).toBeGreaterThan(0.5); }
      return !z.under;
    });
    expect(swam).toBeGreaterThan(3);
    expect(log.some(({ e }) => e.type === 'surfaced')).toBe(true);
    expect(Math.hypot(z.x, z.z)).toBeGreaterThan(6);
  });

  it.each([['stands still', 0], ['walks straight at it', 1], ['walks away', -1]] as const)('leaves time to kill it with the pistol when the player %s', (_, way) => {
    for (let seed = 1; seed < 9; seed++) for (const at of [6, 10]) {
      const w = creek(at, seed), z = w.addZombie('gator', at, seed, 'idle');
      let up = 0;
      const log = play(w, 14, () => { const d = Math.hypot(z.x, z.z - w.player.z) || 1; return { moveX: ((z.x - w.player.x) / d) * way, moveZ: ((z.z - w.player.z) / d) * way }; }, (t) => { if (!up && !z.under) up = t; });
      const bite = log.find(({ e }) => e.type === 'playerHurt');
      if (way >= 0) expect(bite).toBeDefined();
      if (bite) expect(bite.t - up).toBeGreaterThan(KILL + REACTION);
    }
  });

  it('leaves the same time to a player it finds right on top of it', () => {
    for (const x of [0, 0.5, 2, 3.2]) {
      const w = creek(0), z = w.addZombie('gator', x, 0, 'idle');
      let up = 0;
      const bite = play(w, 12, undefined, (t) => { if (!up && !z.under) up = t; }).find(({ e }) => e.type === 'playerHurt');
      expect(bite!.t - up).toBeGreaterThan(KILL + REACTION);
    }
  });

  it('dies before it bites when shot with the pistol from the moment it is seen', () => {
    for (let seed = 1; seed < 9; seed++) {
      const w = creek(8, seed), z = w.addZombie('gator', 8, 0, 'idle');
      let up = 0;
      play(w, 12, () => (up && w.time > up + REACTION ? { ...aimAt(w, z), fire: true, aimAssist: true } : aimAt(w, z)), () => { if (!up && !z.under) up = w.time; return w.kills > 0; });
      expect([w.kills, w.player.health]).toEqual([1, 100]);
    }
  });

  it('comes up one at a time, so that a pistol can kill a pair before either bites', () => {
    for (let seed = 1; seed < 9; seed++) {
      const w = creek(0, seed), pair = [w.addZombie('gator', 0, 11, 'idle'), w.addZombie('gator', 0, -11, 'idle')], ups = [0, 0];
      play(w, 20, () => {
        const i = pair.findIndex((z, n) => z.health > 0 && ups[n] && w.time > ups[n] + REACTION);
        // Reloads between the two, as anyone would.
        return i < 0 ? { aimZ: 1, reload: w.kills > 0 } : { ...aimAt(w, pair[i]), fire: true, aimAssist: true };
      }, () => { pair.forEach((z, n) => { if (!ups[n] && !z.under) ups[n] = w.time; }); return w.kills > 1; });
      expect([w.kills, w.player.health]).toEqual([2, 100]);
    }
  });

  it('climbs out and hunts the player on land', () => {
    const w = creek(12), z = w.addZombie('gator', 9, 0, 'idle');
    let dry = false;
    play(w, 16, () => ({ moveX: w.player.x > -8 ? -0.35 : 0 }), () => { if (!z.under && w.wet(z.x, z.z) < -1) dry = true; });
    expect(dry).toBe(true);
    expect(w.player.health).toBeLessThan(100);
  });
});

describe('deer', () => {
  const def = ZOMBIES.deer, clear = def.radius + def.long + 0.42;

  it('charges from afar, and hits a player who stays put', () => {
    const w = new World(EMPTY), z = w.addZombie('deer', 9, 0), seen: string[] = [];
    const log = play(w, 2.6, undefined, () => { if (seen.at(-1) !== z.state) seen.push(z.state); });
    expect(seen.slice(0, 3)).toEqual(['windup', 'charge', 'recover']);
    expect(log.filter(({ e }) => e.type === 'playerHurt')).toHaveLength(1);
    expect(w.player.health).toBe(100 - def.charges.damage);
  });

  it('runs past a player who steps aside', () => {
    const w = new World(EMPTY), z = w.addZombie('deer', 9, 0);
    play(w, 3, () => ({ moveZ: z.state === 'charge' ? 1 : 0 }), () => z.state === 'recover');
    expect(z.state).toBe('recover');
    expect(w.player.health).toBe(100);
  });

  it('only stalks from the middle distance', () => {
    const w = new World(EMPTY), z = w.addZombie('deer', clear + def.charges.from - 0.3, 0);
    z.heading = -Math.PI / 2;
    const from = z.x, log = play(w, 1);
    expect(log.some(({ e }) => e.type === 'zombieSwing')).toBe(false);
    expect(from - z.x).toBeLessThan(def.charges.stalk * 1.13);
    expect(from - z.x).toBeGreaterThan(1);
  });

  it('rears up and strikes with its hooves when it is close', () => {
    const w = new World(EMPTY), z = w.addZombie('deer', clear + 1.2, 0), seen: string[] = [];
    z.heading = -Math.PI / 2;
    play(w, 2.4, undefined, () => { if (seen.at(-1) !== z.state) seen.push(z.state); });
    expect(seen).toContain('windup');
    expect(seen).not.toContain('charge');
    expect(w.player.health).toBe(100 - def.damage);
  });

  it('does not charge through a wall, and is stunned when it runs into one', () => {
    const wall = { ...LEVEL.buildings[0], x0: 3, x1: 4, z0: -9, z1: 9 }, w = new World({ ...EMPTY, buildings: [wall] }), z = w.addZombie('deer', 8, 0);
    play(w, 1);
    expect(z.charging).toBe(false);
    z.x = 9; z.z = 0; z.heading = -Math.PI / 2; z.state = 'charge'; z.timer = 2;
    play(w, 1, undefined, () => z.state !== 'charge');
    expect(z.state).toBe('recover');
    expect(z.timer).toBeGreaterThan(def.charges.recover);
    expect(z.x).toBeGreaterThan(4 + def.long);
  });

  it('does not charge from below the edge of the screen', () => {
    const w = new World(EMPTY);
    w.addZombie('deer', 0, 9);
    const log = play(w, 0.8);
    expect(log.some(({ e }) => e.type === 'zombieSwing')).toBe(false);
  });

  it('is shot anywhere along its body', () => {
    const w = new World(EMPTY), z = w.addZombie('deer', 8, 0.7, 'idle');
    z.heading = 0; z.timer = 9;
    play(w, 0.1, () => ({ aimX: 1, fire: true }));
    expect(z.health).toBeLessThan(def.health);
  });

  it('comes as reinforcement only where a level asks for it', () => {
    const w = new World({ ...EMPTY, sends: { deer: 1e9 } });
    expect(w['pickKind']()).toBe('deer');
    const plain = new World(EMPTY);
    for (let i = 0; i < 300; i++) expect(['deer', 'gator']).not.toContain(plain['pickKind']());
  });
});
