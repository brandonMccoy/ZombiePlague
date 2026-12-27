import { describe, expect, it, test } from 'vitest';
import { RAT_SCENE } from '../src/data/ratking';
import { DEN } from '../src/data/ratden';
import { WHIRL, whirl } from '../src/data/ratwhirl';
import { NO_INPUT, World } from '../src/sim/world';
import { RatKingBody } from '../src/view/ratking';
import type { MassPose, RatKingMoment, RatKingPose } from '../src/view/ratkinglook';
import { Street } from '../src/view/street';
import { EMPTY_CITY } from './ratfight';

const files = import.meta.glob('../src/assets/sounds/ratking/*.ogg'), [code] = Object.values(import.meta.glob<string>('../src/view/street.ts', { query: '?raw', import: 'default', eager: true }));
const there = new Set(Object.keys(files).map((f) => f.slice(f.lastIndexOf('/') + 1).replace(/\d+\.ogg$/, '')));

test('every sound of the Rat King is there, and none is left over', () => {
  const gains = code.slice(code.indexOf('const IMPACT_GAIN'));
  const named = new Set([...gains.slice(0, gains.indexOf('};')).matchAll(/'((?:ratking|player)-[a-z]+)'/g)].map((m) => m[1]));
  expect([...named].sort()).toEqual([...there].sort());
});

describe('the sounds of a fight', () => {
  /** An audio context that only counts. */
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = (): any => new Proxy({ connect: (n: unknown) => n, disconnect() {}, start() {}, stop() {}, addEventListener() {} } as any, { get: (o, k) => (k in o ? o[k] : (o[k] = param())), set: (o, k, v) => { o[k] = v; return true; } });
  const context = { currentTime: 0, sampleRate: 44100, createBufferSource: node, createGain: node, createPanner: node, createStereoPanner: node, createBiquadFilter: node, createDelay: node } as any;

  it('go with the opening, and a roll is heard for as long as it lasts', () => {
    const heard: string[] = [], takes = new Map([...there, 'rat-squeak'].map((k) => [k, [{ duration: 1 }]])) as any;
    const get = takes.get.bind(takes); takes.get = (k: string) => { if (there.has(k)) heard.push(k); return get(k); };
    const street = new Street(context, node(), takes, () => 'speakers' as any);
    const w = new World(EMPTY_CITY, 4, null, true);
    let rolled = 0, stopped = false;
    for (let i = 0; i < 60 * 60 && !stopped; i++) {
      w.player.health = 100;
      w.events.length = 0; w.step(NO_INPUT, 1 / 60); street.update(w, w.events, 1 / 60); context.currentTime += 1 / 60;
      const rolling = w.ratking?.bodies[0]?.act === 'roll' && w.ratking.bodies[0].phase === 'hit';
      if (rolling) rolled++; else stopped = rolled > 0;
      const loops = (street as any).loops as Map<string, unknown>;
      expect(loops.has('roll0')).toBe(rolling);
    }
    expect(rolled).toBeGreaterThan(10);
    for (const k of ['patter', 'stream', 'pour', 'knot', 'scream', 'roll']) expect(heard).toContain(`ratking-${k}`);
  });
});

describe('the body of the Rat King', () => {
  const at = (x: number, z: number, more: Partial<MassPose> = {}): MassPose => ({ x, z, heading: 0, speed: 0, act: 'move', phase: 'windup', t: 0, ...more });
  const king = (more: Partial<RatKingPose> = {}): RatKingPose => ({ stage: 'fight', age: 0, masses: [at(0, 0)], joins: 0, health: 1, hurt: 0, frozen: false, electric: false, burning: false, water: 0, pipe: { x: 0, z: -14 }, grate: { x: 0, z: 0 }, player: { x: 0, z: 8 }, ...more });
  const play = (body: RatKingBody, seconds: number, ask: (t: number) => RatKingPose) => { for (let t = 0; t < seconds; t += 1 / 30) body.pose(1 / 30, ask(t), t); };

  it('screams in the opening and stands in the middle after it', () => {
    const body = new RatKingBody(), said = new Set<RatKingMoment>();
    body.on = (what) => { said.add(what); };
    play(body, RAT_SCENE.ends, (age) => king({ stage: 'enter', age }));
    expect(said).toContain('scream');
    play(body, 1, () => king());
    const top = body.crown(0);
    expect(Math.hypot(top.x, top.z)).toBeLessThan(1.5);
    expect(top.y).toBeGreaterThan(2.4);
  });

  it('is three where the rules say so', () => {
    const body = new RatKingBody(), spots = [[-5, 0], [5, 0], [0, 6]];
    play(body, 2, () => king({ masses: spots.map(([x, z]) => at(x, z)), water: 0.45 }));
    spots.forEach(([x, z], i) => { const top = body.crown(i); expect(Math.hypot(top.x - x, top.z - z)).toBeLessThan(1.5); });
  });

  it('reaches the player it holds with its tail', () => {
    const body = new RatKingBody();
    play(body, 1, () => king({ masses: [at(0, 0, { act: 'grab', phase: 'hit', t: 0.5, tail: { x: 0, z: 8, held: true, torn: 0 } })] }));
    const tip = body.cable(1);
    expect(Math.hypot(tip.x, tip.z - 8)).toBeLessThan(1);
  });

  it('is swept round and down the hole, and only its tails and a few rats are left', () => {
    const body = new RatKingBody(), said = new Set<RatKingMoment>(), way = whirl({ x: 0, z: 0 }, { x: 11, z: 2 }, { x: -8, z: 0 });
    play(body, 1, () => king({ masses: [at(11, 2)], water: 0.85 }));
    body.on = (what, x, y, z) => { said.add(what); expect(Number.isFinite(x + y + z)).toBe(true); };
    const states = () => ((body as any).rats as { state: string }[]).map((r) => r.state), core = () => (body as any).masses[0].core.mesh.visible as boolean;
    play(body, WHIRL.gone + 2, (age) => { const o = way.at(age); return king({ stage: 'dying', age, health: 0, water: 0.85, spin: age < WHIRL.gone ? 1 : 0, masses: [at(o.x, o.z)], whirl: { way: way.way, turn: o.turn, sink: o.sink } }); });
    expect(said).toContain('last');
    expect(core()).toBe(false);
    expect(states().filter((s) => s === 'on' || s === 'free')).toEqual([]);
    expect(states().filter((s) => s === 'dead').length).toBeGreaterThan(2);
    play(body, 1, (age) => king({ stage: 'dead', age, health: 0 }));
    expect(core()).toBe(false);
  });
});

describe('the whirlpool', () => {
  it('carries it round at least once and a half, from anywhere, and ends over the hole', () => {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, r = [0, 4.4, 8.5, 12.1][k % 4], from = { x: Math.sin(a) * r, z: Math.cos(a) * r }, slab = DEN.slabs[k % 6], w = whirl({ x: 0, z: 0 }, from, slab), begins = w.at(0);
      expect(Math.hypot(begins.x - from.x, begins.z - from.z)).toBeLessThan(0.3);
      let round = 0, last = Math.atan2(begins.x, begins.z), near = 99, fastest = 0, was = begins;
      for (let t = 0; t < WHIRL.sinks; t += 1 / 60) {
        const o = w.at(t), now = Math.atan2(o.x, o.z);
        if (Math.hypot(o.x, o.z) > 0.5) round += Math.atan2(Math.sin(now - last), Math.cos(now - last));
        last = now; fastest = Math.max(fastest, Math.hypot(o.x - was.x, o.z - was.z) * 60); was = o;
        near = Math.min(near, Math.hypot(o.x - slab.x, o.z - slab.z));
      }
      expect(round * w.way, `from ${k}`).toBeGreaterThan(Math.PI * 3);
      expect(fastest).toBeLessThan(13);
      const end = w.at(WHIRL.gone);
      expect(Math.hypot(end.x, end.z)).toBeLessThan(0.2);
      expect(end.sink).toBe(1);
      // Unless it was beaten right beside the player, it stays clear of them.
      if (Math.hypot(from.x - slab.x, from.z - slab.z) > 5.5) expect(near, `from ${k}`).toBeGreaterThan(2.6);
    }
  });
});
