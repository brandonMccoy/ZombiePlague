import { describe, expect, it, test } from 'vitest';
import { RAT_DEATH, RAT_SCENE } from '../src/data/ratking';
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

  it('dies through every beat, and never loses a number on the way', () => {
    const body = new RatKingBody(), said = new Set<RatKingMoment>();
    play(body, 1, () => king());
    body.on = (what, x, y, z) => { said.add(what); expect(Number.isFinite(x + y + z)).toBe(true); };
    play(body, RAT_DEATH.ends, (age) => king({ stage: 'dying', age, health: 0 }));
    play(body, 1, (age) => king({ stage: 'dead', age, health: 0 }));
    expect(said).toContain('last');
  });
});
