import { describe, expect, it } from 'vitest';
import { CAPTAIN, CAPTAIN_ATTACKS, CAPTAIN_DEATH, CAPTAIN_SCENE, FUEL, LEAST, SHELLS, type CaptainAct } from '../src/data/captain';
import { bossName, hasBoss } from '../src/data/level';
import { CRATES, DECKS, JUMP, LAST, PIECES, PIER } from '../src/data/pier';
import { PLAYER } from '../src/data/player';
import { into, middle, outside } from '../src/data/rink';
import { ahead, apart } from '../src/sim/ringmaster';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';
import { bout, STAGE, wet } from './captainfight';

const STEP = 1 / 60;
type Hold = () => Partial<PlayerInput> | void;
function until(w: World, done: () => boolean, most = 30, each?: Hold): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * 60 && !done(); i++) { w.step({ ...NO_INPUT, ...(each?.() ?? {}) }, STEP); all.push(...w.drainEvents()); }
  return all;
}
const place = (w: World, x: number, z: number) => { w.player.x = x; w.player.z = z; w.player.vx = w.player.vz = 0; };
const types = (all: GameEvent[]) => all.map((e) => e.type);
const hit = (w: World, damage: number) => w.harmBoss(w.captain!.zombie, damage, {});
const hurt = (all: GameEvent[]) => all.some((e) => e.type === 'playerHurt');
const safe = (w: World) => { w.player.health = 100; w.player.invulnerable = Infinity; };
/** In one of the four parts, with a player who cannot be hurt unless asked. */
function meet(anger = 0, seed = 3): World {
  const w = new World(STAGE, seed, null, true);
  until(w, () => w.captain?.phase === 'fight', 20, () => safe(w));
  const c = w.captain!;
  if (anger > 0) until(w, () => c.anger === anger && c.act === 'move' && (anger < 2 || c.broken) && (anger < 3 || c.loose), 90, () => { safe(w); if (c.anger < anger) hit(w, 400); });
  expect(c.anger).toBe(anger);
  return w;
}
const awaits = (w: World, act: CaptainAct, part = 'windup', each?: Hold) => {
  const c = w.captain!, seen = until(w, () => c.act === act && c.actPhase === part, 120, () => { safe(w); return each?.(); });
  expect(c.act, act).toBe(act);
  return seen;
};

describe('the pier of the Captain', () => {
  it('breaks into pieces that lie on it and do not touch, and each can be reached by jumping', () => {
    for (const [i, s] of PIECES.entries()) {
      for (const [x, z] of s) { expect(Math.min(...DECKS.map((d) => outside(d, x, z))), `${i}`).toBeLessThan(0.01); for (const [k, o] of PIECES.entries()) if (k !== i) expect(outside(o, x, z), `${i} ${k}`).toBeGreaterThan(1); }
      const m = middle(s), gaps = PIECES.flatMap((o, k) => (k === i ? [] : [apart(into(o, m.x, m.z, JUMP.inside), into(s, ...((q) => [q.x, q.z] as const)(middle(o)), 0.3))]));
      expect(Math.min(...gaps), `${i}`).toBeLessThan(JUMP.far);
    }
  });
  it('has its containers and its fuel on the deck, and the crane reaches from the shore to the last piece', () => {
    for (const c of CRATES) if (!c.shuts) { const o = c.falls ?? c; expect(Math.min(...DECKS.map((d) => outside(d, o.x, o.z)))).toBeLessThan(-0.5); }
    for (const o of FUEL) expect(Math.min(...DECKS.map((d) => outside(d, o.x, o.z)))).toBeLessThan(-1);
    expect(outside(PIECES[LAST], PIER.crane.falls.x, PIER.crane.falls.z)).toBeLessThan(0);
    expect(PIER.crane.x).toBeGreaterThan(PIER.yard.x0);
  });
});

describe('the boss of the docks', () => {
  it('is a boss like any other', () => { expect(hasBoss(STAGE)).toBe(true); expect(bossName(STAGE)).toBe('The Captain'); });

  it('saves a checkpoint, rams the ramp, kills the orca and leaves the player on the pier', () => {
    const w = new World(STAGE, 1, null, true), all = until(w, () => w.captain?.phase === 'fight', 20, () => ({ moveX: 1 })), c = w.captain!;
    expect(types(all).filter((t) => t === 'checkpoint')).toHaveLength(1);
    expect(all.flatMap((e) => (e.type === 'captainScene' ? [e.beat] : []))).toEqual(['rams', 'thrown', 'lands', 'lunges', 'anchor', 'still', 'tight', 'hand', 'stands', 'frees', 'shuts', 'roars', 'free']);
    expect(hurt(all)).toBe(false);
    expect(c.orca.state).toBe('gone');
    expect(wet(w)).toBeLessThan(0);
    expect(c.crates.filter((o) => CRATES[o.i].shuts).every((o) => o.state === 'lies')).toBe(true);
    expect(w.zombies).toEqual([c.zombie]);
  });
  it('can be cut short once the player is on the pier', () => {
    const w = new World(STAGE, 1, null, true);
    until(w, () => !!w.captain && w.captain.time > CAPTAIN_SCENE.lands + 0.2, 10);
    let s = 0; until(w, () => { s++; return w.captain!.phase === 'fight'; }, 20, () => ({ dodge: true }));
    expect(s / 60).toBeLessThan(5);
  });

  it('leaves his anchor in the deck after a slam, and that is when he takes the most', () => {
    const w = meet(), c = w.captain!; awaits(w, 'slam', 'recover', () => { const o = ahead(c, c.heading, 4); place(w, o.x, o.z); });
    expect(c.stuck).toBe(true);
    const open = c.takes(100); until(w, () => c.act === 'move', 5, () => safe(w));
    expect(open).toBeGreaterThan(c.takes(100) * 1.3);
  });
  it('misses somebody who walks out of the slam, and hits whoever stays', () => {
    for (const goes of [true, false]) {
      const w = meet(0, 5), c = w.captain!; awaits(w, 'slam', 'windup', () => { const o = ahead(c, c.heading, 4); place(w, o.x, o.z); });
      w.player.invulnerable = 0; w.player.health = 100;
      const all = until(w, () => c.actPhase !== 'windup', 3, () => { if (goes) { const o = ahead(c, c.heading + Math.PI, 5), q = c.own(o); place(w, c.at(q).x, Math.max(-7, Math.min(7, o.z))); w.player.invulnerable = 0; } });
      expect(hurt(all), `${goes}`).toBe(!goes);
    }
  });
  it('pulls whoever he hooks to him, and lets go of one who rolls', () => {
    const w = meet(0, 8), c = w.captain!;
    const far = () => { const b = c.own(c); place(w, c.pier.x + (b.x > -30 ? b.x - 11 : b.x + 11), c.z); };
    for (let i = 0; i < 6 && !c.reels; i++) { awaits(w, 'pull', 'windup', far); w.player.invulnerable = 0; until(w, () => c.reels || c.act !== 'pull', 4, () => { w.player.health = 100; w.player.invulnerable = 0; }); }
    expect(c.reels).toBe(true);
    const d = apart(c, w.player); until(w, () => !c.reels || apart(c, w.player) < d - 2, 2);
    expect(apart(c, w.player)).toBeLessThan(d - 1);
  });
  it('never stands still for good, wherever the player hides', () => {
    for (const anger of [0, 1]) {
      const w = meet(anger, 2), c = w.captain!; let same = 0, most = 0, was = '';
      until(w, () => false, 45, () => { safe(w); const now = c.act + c.actPhase; same = now === was && c.act !== 'move' ? same + STEP : 0; was = now; most = Math.max(most, same); });
      expect(most, `${anger}`).toBeLessThan(7);
    }
  });

  it('turns the stacks into cover, and there is always a way through', () => {
    const w = meet(), c = w.captain!; let falls = 0;
    until(w, () => falls >= 3, 80, () => { safe(w); if (c.act === 'move') place(w, c.pier.x + [-8, -21, -32, -41][Math.floor(w.time / 4) % 4], 2.5); falls = c.crates.filter((o) => !CRATES[o.i].shuts && CRATES[o.i].top && o.state !== 'stacked').length; });
    expect(falls).toBeGreaterThanOrEqual(3);
  });
  it('drags the boat in, which splits the pier and leaks fuel that burns when he drags his anchor through it', () => {
    const w = meet(1), c = w.captain!;
    expect(c.boat.state).toBe('lies'); expect(c.shut).toBe(true); expect(c.pools).toHaveLength(FUEL.length);
    const all = until(w, () => c.fires.length > 0, 60, () => { safe(w); if (c.act === 'move') { const q = c.own(c); place(w, c.pier.x + (q.x > -34 ? q.x - 9 : q.x + 9), c.z); } }); expect(types(all)).toContain('captainWindup');
    expect(c.fires.length).toBeGreaterThan(0);
    expect(c.ablaze({ x: c.fires[0].x, z: c.fires[0].z }) || c.fires[0].age < 0.25).toBe(true);
  });
  it('breaks the pier, the river puts the fire out, and he tears at it from below but leaves enough of it', () => {
    const w = meet(2), c = w.captain!;
    expect(c.broken).toBe(true); expect(c.fires).toHaveLength(0); expect(c.boat.state).toBe('sinks');
    const all = until(w, () => c.standing.length <= LEAST, 150, () => safe(w));
    expect(types(all)).toContain('anchorPunches'); expect(types(all)).toContain('deckTears');
    until(w, () => false, 25, () => safe(w));
    expect(c.standing.length).toBe(LEAST); expect(c.torn[LAST]).toBe(false);
  });
  it('climbs back up onto the last piece, blows out the lights, and is faster without his nets', () => {
    const w = meet(3), c = w.captain!;
    expect(c.standing).toEqual([LAST]); expect(c.dark).toBe(true); expect(c.loose).toBe(true); expect(c.bared).toBe(SHELLS.many);
    until(w, () => c.fog > 0.6, 10, () => safe(w)); expect(c.fog).toBeGreaterThan(0.6);
    expect(c.pieceAt(w.player)).toBe(LAST);
  });
  it('never lets the player into the river, however they walk and roll', () => {
    for (const anger of [0, 1, 2, 3]) {
      const w = meet(anger, 11 + anger), luck = w.rng; let most = -9, way = 0;
      until(w, () => false, 14, () => { safe(w); if (luck() < 0.04) way = luck() * Math.PI * 2; if (!w.player.roll) most = Math.max(most, wet(w)); return { moveX: Math.sin(way), moveZ: Math.cos(way), dodge: luck() < 0.04 }; });
      expect(most, `${anger}`).toBeLessThan(0);
    }
  });
  it('does not lose more health than a part has before the next one begins', () => {
    const w = meet(), c = w.captain!; for (let i = 0; i < 60; i++) hit(w, 900);
    expect(c.share).toBeCloseTo(CAPTAIN.parts[0], 3); expect(c.alive).toBe(true);
  });

  it('is torn apart by the orcas, then the crane falls and the player walks ashore over it', () => {
    const w = meet(3), c = w.captain!;
    until(w, () => !c.alive, 90, () => { safe(w); hit(w, 900); });
    expect(c.alive).toBe(false); expect(w.won).toBe(true); expect(w.beaten).toBe(false);
    until(w, () => c.deadFor > CAPTAIN_DEATH.quiet - 0.1, 12); expect(w.cardsWait).toBe(true);
    const all = until(w, () => c.crossable, 8); expect(all.flatMap((e) => (e.type === 'captainBeat' ? [e.beat] : []))).toEqual(['quiet', 'groans', 'falls', 'lands']);
    until(w, () => w.beaten, 40, () => { const q = c.own(w.player), { crane } = PIER; const to = q.x < crane.falls.x - 0.3 || Math.abs(q.z) < 7 && q.x < -47 ? { x: crane.falls.x, z: crane.falls.z } : { x: 30, z: q.x > 13 ? q.z : crane.falls.z + ((crane.z - crane.falls.z) * (q.x + 1.5 - crane.falls.x)) / (crane.x - crane.falls.x) }; const dx = to.x - q.x, dz = to.z - q.z, d = q.x > crane.falls.x - 0.3 && q.x < 13 ? 1.5 : 1; return { moveX: q.x > crane.falls.x - 0.3 && q.x < 13 ? d / Math.hypot(d, dz) : dx / Math.hypot(dx, dz), moveZ: q.x > crane.falls.x - 0.3 && q.x < 13 ? dz / Math.hypot(d, dz) : dz / Math.hypot(dx, dz) }; });
    expect(w.beaten).toBe(true);
  });

  it('is won by somebody who heeds the warnings', () => {
    const o = bout(1, 'rifle', 0.9);
    expect(o.won, JSON.stringify(o)).toBe(true);
    expect(o.seconds).toBeGreaterThan(120); expect(o.most).toBeLessThan(0);
    expect(PLAYER.radius).toBeLessThan(CAPTAIN_ATTACKS.slam.radius);
  }, 60000);
});
