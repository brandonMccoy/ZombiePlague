import { describe, expect, it } from 'vitest';
import { bossName, hasBoss } from '../src/data/level';
import { MERCY_GAP } from '../src/data/mercygap';
import { CAN_FIRE, PUMPER_DEATH, PUMPER_DRINKS, PUMPER_SCENE, type PumperAct } from '../src/data/pumper';
import { PROPS } from '../src/data/props';
import { ZOMBIES } from '../src/data/zombies';
import { distanceTo } from '../src/sim/collision';
import { Pumper, detour } from '../src/sim/pumper';
import { angleDelta, headingOf } from '../src/sim/math';
import { NO_INPUT, World, type GameEvent } from '../src/sim/world';
import { bout, EMPTY_GAP } from './pumperfight';

const STEP = 1 / 60, at = MERCY_GAP.station!;
function until(w: World, done: () => boolean, most = 30, each?: () => void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * 60 && !done(); i++) { w.step(NO_INPUT, STEP); all.push(...w.drainEvents()); each?.(); }
  return all;
}
/** Right at the start of the fight, with a player who cannot be hurt unless asked. */
function meet(seed = 3, safe = false): World {
  const w = new World(EMPTY_GAP, seed, null, true);
  until(w, () => w.pumper?.phase === 'fight');
  if (safe) w.player.invulnerable = Infinity;
  return w;
}
const slay = (w: World) => { w.pumper!.zombie.under = false; w['damageZombie'](w.pumper!.zombie, 1e6, 0, 0, null); };
/** Runs until he is at this attack. */
function awaits(w: World, act: PumperAct, part = 'windup'): void { until(w, () => w.pumper!.act === act && w.pumper!.actPhase === part, 90, () => { w.player.health = 100; }); expect(w.pumper!.act).toBe(act); }

describe('the boss of the gas station', () => {
  it('belongs to level 4', () => { expect(hasBoss(MERCY_GAP)).toBe(true); expect(bossName(MERCY_GAP)).toBe(at.name); });

  it('shuts the gate behind the player and saves a checkpoint, and can be started from there', () => {
    const w = new World(EMPTY_GAP);
    w.player.x = 184; w.player.z = -208;
    const seen: GameEvent[] = [];
    for (let i = 0; i < 300 && !w.pumper; i++) { w.step({ ...NO_INPUT, moveX: 1 }, STEP); seen.push(...w.drainEvents()); }
    expect(seen.map((e) => e.type)).toEqual(expect.arrayContaining(['stationShuts', 'checkpoint']));
    expect(w.pumper).toBeTruthy();
    const v = new World(EMPTY_GAP, 1, null, true);
    expect(v.player.x).toBeGreaterThan(at.lot.x0);
    until(v, () => !!v.pumper, 4);
    expect(v.pumper).toBeTruthy();
  });

  it('kicks the doors open, runs to the working pump and lights the nozzle before the fight, and a dodge skips to it', () => {
    const w = new World(EMPTY_GAP, 1, null, true), stood = { x: w.player.x, z: w.player.z };
    const seen = until(w, () => w.pumper?.phase === 'fight').flatMap((e) => (e.type === 'pumperScene' ? [e.beat] : []));
    expect(seen).toEqual(['kick', 'open', 'nozzle', 'flare', 'light', 'scream']);
    expect(Math.hypot(w.pumper!.x - at.pump.x, w.pumper!.z - at.pump.z)).toBeLessThan(2);
    expect(Math.hypot(w.player.x - stood.x, w.player.z - stood.z)).toBeLessThan(0.1);
    expect(w.pumper!.doors).toBe(0);
    const v = new World(EMPTY_GAP, 1, null, true);
    until(v, () => (v.pumper?.time ?? 0) > 1.2);
    v.step({ ...NO_INPUT, dodge: true }, STEP);
    until(v, () => v.pumper!.phase === 'fight', 0.5);
    expect(v.pumper!.phase).toBe('fight');
  });

  it('leaves no other zombie about', () => {
    const w = new World(MERCY_GAP, 5, null, true);
    until(w, () => (w.pumper?.time ?? 0) > PUMPER_SCENE.ends + 5);
    expect(w.zombies.map((z) => z.kind)).toEqual(['pumper']);
  });

  it('fires a wide cone at the player from where he stands, in any direction, for 2 seconds, without a warning burst', () => {
    const ways = new Set<number>();
    for (const seed of [4, 5, 6]) {
      const w = meet(seed, true), p = w.pumper!;
      awaits(w, 'line');
      expect(p.fire).toBe(0);
      w.player.x = p.x + 3 * (p.x > at.x ? -1 : 1); w.player.z = p.z + (seed - 3) * 1.1 * (p.z > at.z + 7 ? -1 : 1);
      const stood = { x: p.x, z: p.z };
      expect(until(w, () => p.actPhase === 'hit', 4, () => { if (p.actPhase === 'windup') expect(p.fire).toBe(0); }).length).toBeGreaterThan(0);
      expect(Math.abs(angleDelta(p.way, headingOf(w.player.x - p.x, w.player.z - p.z)))).toBeLessThan(0.3);
      ways.add(Math.round(Math.abs((p.way / (Math.PI / 2)) % 1) * 100));
      const began = w.time, me = w.player;
      until(w, () => p.actPhase !== 'hit', 4, () => {
        if (p.actTime < 0.6) return;
        for (const [off, burnt] of [[0.25, true], [-0.25, true], [0.5, false], [-0.5, false]] as const) {
          const was = { x: me.x, z: me.z };
          me.x = p.x + Math.sin(p.way + off) * 6; me.z = p.z + Math.cos(p.way + off) * 6;
          expect(p.threatens(0.001), `${off}`).toBe(burnt);
          Object.assign(me, was);
        }
      });
      expect(w.time - began).toBeCloseTo(2, 1);
      expect(Math.hypot(p.x - stood.x, p.z - stood.z)).toBeLessThan(1);
    }
    expect([...ways].some((v) => v > 5 && v < 95)).toBe(true);
  });

  it('turns once all the way round with the fire, starting behind him, and a roll gets the player through', () => {
    const w = meet(3, true), p = w.pumper!, me = w.player;
    awaits(w, 'spin');
    expect(Math.abs(angleDelta(p.way, headingOf(me.x - p.x, me.z - p.z)))).toBeGreaterThan(2.8);
    until(w, () => p.actPhase === 'hit', 2);
    const first = p.way, burnt = new Set<number>();
    until(w, () => p.actPhase !== 'hit', 3, () => {
      const was = { x: me.x, z: me.z };
      for (let i = 0; i < 12; i++) { me.x = p.x + Math.sin(i * 0.5236) * 5; me.z = p.z + Math.cos(i * 0.5236) * 5; if (p.threatens(0.02)) burnt.add(i); }
      Object.assign(me, was);
    });
    expect(Math.abs(p.way - first)).toBeCloseTo(Math.PI * 2, 1);
    expect(burnt.size).toBe(12);
  });

  it('sweeps from the middle of the top or the bottom, from the middle of one side to the middle of the other, and spares the corners on his side and nothing on the other', () => {
    for (const seed of [2, 9]) {
      const w = meet(seed, true);
      awaits(w, 'sweep');
      const p = w.pumper!, top = p.z < at.z + 7, near = top ? at.lot.z0 + 0.5 : at.lot.z1 - 0.5, far = top ? at.lot.z1 - 0.5 : at.lot.z0 + 0.5;
      expect(Math.abs(p.x - at.x)).toBeLessThan(0.5);
      until(w, () => p.actPhase === 'hit', 4);
      const first = p.way;
      const burnt = new Set<number>(), spots = [-14, -10, -5, 0, 5, 10, 14], me = w.player;
      const saved = { x: me.x, z: me.z };
      until(w, () => p.actPhase !== 'hit', 4, () => {
        for (const dx of spots) { me.x = at.x + dx; me.z = far; if (p.flaming && p.threatens(0.001)) burnt.add(dx); }
        for (const s of [-1, 1]) { me.x = at.x + s * 14.4; me.z = near; expect(p.threatens(0.001), `corner ${s}`).toBe(false); }
        me.x = saved.x; me.z = saved.z;
      });
      for (const way of [first, p.way]) expect(p.z + Math.cos(way) * Math.abs((15) / Math.sin(way))).toBeCloseTo(at.z + 7, 0);
      expect(Math.sin(first) * Math.sin(p.way)).toBeLessThan(0);
      expect([...burnt].sort((a, b) => a - b)).toEqual(spots);
    }
  });

  it('only burns: armour does not count, and it sets the player alight', () => {
    const w = meet(4, true);
    awaits(w, 'line', 'hit');
    const p = w.pumper!, me = w.player;
    me.invulnerable = 0; me.armor = 100; me.health = 100;
    until(w, () => me.health < 60 || p.actPhase !== 'hit', 3, () => { me.x = p.x + Math.sin(p.way) * 4; me.z = p.z + Math.cos(p.way) * 4; });
    expect(me.health).toBeLessThan(100);
    expect(Object.keys(me.ailing.active).filter((id) => id !== 'fire')).toEqual([]);
  });

  it('throws gas cans, lights them where they land, and they leave a smaller, shorter fire than a drum', () => {
    const w = meet(4, true);
    awaits(w, 'toss');
    const seen = until(w, () => w.pumper!.act === 'move', 20), n = (t: GameEvent['type']) => seen.filter((e) => e.type === t).length;
    expect(n('pumperToss')).toBeGreaterThan(0);
    expect(n('canLands')).toBe(n('pumperToss'));
    expect(seen.filter((e) => e.type === 'detonated' && e.prop === 'gascan')).toHaveLength(n('canLands'));
    expect(w.patches.some((f) => f.kind === 'gascan')).toBe(true);
    const drum = PROPS.fueldrum.explodes.ground;
    expect(CAN_FIRE.radius).toBeLessThan(drum.radius);
    expect(CAN_FIRE.lasts).toBeLessThan(drum.lasts);
  });

  it('answers somebody at his feet with a short burst at where they stood', () => {
    const w = meet(4, true), p = w.pumper!, stay = () => { if (p.act === 'move') { w.player.x = p.x - 1.8; w.player.z = p.z; } };
    until(w, () => p.act === 'burst', 10, stay);
    expect(p.act).toBe('burst');
    until(w, () => p.actPhase === 'recover', 3, () => expect(p.reach).toBeLessThan(5));
  });

  it('drinks fuel at 70, 40 and 10% health, stands still for it, gets 20% back, and can be hurt and killed meanwhile', () => {
    const w = meet(4, true), p = w.pumper!, z = p.zombie, full = z.fullHealth;
    for (const [i, share] of PUMPER_DRINKS.at.entries()) {
      z.health = full * (share + 0.02);
      until(w, () => false, 1.5);
      expect(p.drinks).toBe(i);
      z.health = full * share;
      until(w, () => p.act === 'drink', 8);
      const stood = { x: p.x, z: p.z }, was = p.share, seen = until(w, () => p.act !== 'drink', 6);
      expect(p.share - was).toBeCloseTo(0.2, 2);
      expect(Math.hypot(p.x - stood.x, p.z - stood.z)).toBeLessThan(1);
      expect(seen.filter((e) => e.type === 'pumperGulp')).toHaveLength(4);
      expect(p.anger).toBe(Math.min(2, i + 1));
    }
    z.health = full * 0.05;
    until(w, () => p.act === 'drink', 3);
    expect(p.act).not.toBe('drink');
    const v = meet(5, true), q = v.pumper!;
    q.zombie.health *= 0.6;
    until(v, () => q.act === 'drink' && q.actPhase === 'hit', 6);
    const before = q.zombie.health;
    v['damageZombie'](q.zombie, 300, 0, 0, null);
    expect(q.zombie.health).toBeCloseTo(before - 300, -1);
    slay(v);
    expect(q.alive).toBe(false);
  });

  it('bears fire well and cold badly', () => {
    const { fire, ice } = ZOMBIES.pumper.affinity!;
    expect(fire).toBeLessThan(0.3);
    expect(ice).toBeGreaterThan(1.3);
  });

  it('beats those who are often too slow, and can be beaten by those who hardly ever are', () => {
    const wins = (wits: number) => [1, 2, 3, 4, 5].filter((s) => bout(s * 17, 'shotgun', wits).won).length;
    expect(wins(0.5)).toBeLessThan(2);
    expect(wins(0.97)).toBeGreaterThan(0);
  }, 120_000);
  it('is lost by someone who stands still', () => { const w = meet(); until(w, () => w.player.dead, 60); expect(w.player.dead).toBe(true); });

  it('finds a way round the pumps', () => {
    const from = { x: at.wreck.x - 4, z: at.wreck.z }, to = { x: at.pump.x + 3.5, z: at.pump.z }, w = new World(EMPTY_GAP);
    for (let i = 0; i < 2000 && Math.hypot(from.x - to.x, from.z - to.z) > 0.1; i++) {
      const s = detour(at, from, to), d = Math.hypot(s.x - from.x, s.z - from.z) || 1, go = Math.min(0.05, d);
      from.x += ((s.x - from.x) / d) * go; from.z += ((s.z - from.z) / d) * go;
      expect(w.colliders.every((c) => distanceTo(c, from.x, from.z) > 0.4)).toBe(true);
    }
    expect(Math.hypot(from.x - to.x, from.z - to.z)).toBeLessThan(0.2);
  });
});

describe('the end of him', () => {
  it.each([[14, 7], [7.4, 9.5], [6, 4], [0, 1], [-13, 12], [13, 13]])('walks the player from %f, %f to the other side of the lot before the pump goes up', (dx, dz) => {
    const w = meet(4, true), me = w.player;
    me.x = at.x + dx; me.z = at.z + dz;
    slay(w);
    let was = { x: me.x, z: me.z }, step = 0, there = Infinity;
    until(w, () => w.pumper!.open, 15, () => {
      step = Math.max(step, Math.hypot(me.x - was.x, me.z - was.z)); was = { x: me.x, z: me.z };
      there = Math.hypot(me.x - at.hole.x, me.z - at.hole.z);
    });
    expect(step).toBeLessThan(0.2);
    expect(there).toBeGreaterThan(8);
    expect(me.dead).toBe(false);
  });

  it('beats the level only once the player goes to the hole and jumps in', () => {
    const w = meet(4), me = w.player;
    slay(w);
    const seen = until(w, () => w.pumper!.phase === 'dead', 20), beats = seen.flatMap((e) => (e.type === 'pumperBeat' ? [e.beat] : []));
    expect(seen.some((e) => e.type === 'pumperDied')).toBe(true);
    expect(beats).toEqual(['pull', 'pull', 'pull', 'snap', 'lit', 'burns', 'pump', 'falls', 'falls', 'out']);
    until(w, () => false, 2);
    expect(w.beaten).toBe(false);
    expect(me.plunge).toBe(null);
    let jumped = 0, rim = 0;
    for (let i = 0; i < 900 && !w.beaten; i++) {
      const s = me.x < at.x - 1 ? { x: me.x + 1, z: me.z } : at.hole;
      w.step({ ...NO_INPUT, moveX: s.x - me.x, moveZ: s.z - me.z }, STEP);
      if (w.drainEvents().some((e) => e.type === 'playerJumps')) { jumped++; rim = Pumper.rim(at, me); }
    }
    expect(jumped).toBe(1);
    expect(rim).toBeGreaterThan(0);
    expect(w.beaten).toBe(true);
  });

  it('dies from every place he can stand, near a grave, with time for all of it', () => {
    for (const [dx, dz] of [[-14, 1], [14, 13], [6, 8], [-7, 5], [0, 13]]) {
      const w = meet(4, true), p = w.pumper!;
      p.x = at.x + dx; p.z = at.z + dz;
      slay(w);
      until(w, () => p.winds >= 0, 5);
      expect(Math.min(...at.graves.map((g) => Math.hypot(g.x - p.x, g.z - p.z))), `${dx}, ${dz}`).toBeLessThan(1);
      expect(Pumper.rim(at, p)).toBeGreaterThan(1);
      expect(p.deadFor).toBeLessThan(PUMPER_DEATH.stumble.most + 0.1);
    }
  });

});
