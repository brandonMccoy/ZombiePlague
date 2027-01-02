import { describe, expect, it } from 'vitest';
import { LEVELS, WAVES_ENTRY } from '../src/data/levels';
import { MERCY_GAP } from '../src/data/mercygap';
import { ZOMBIES, type ZombieDef } from '../src/data/zombies';
import { NO_INPUT, World, type GameEvent, type PlayerInput, type Zombie } from '../src/sim/world';
import { Street } from '../src/view/street';
import { heardFrom } from '../src/view/spatial';

const DEF: ZombieDef = ZOMBIES.cackler, RUN = DEF.charges!, STEP = 1 / 60, EMPTY = { ...MERCY_GAP, zombies: [], spawns: [], props: [], items: [] };
/** Alone with her on the highway. */
function meet(gap: number): { w: World; z: Zombie; events: GameEvent[]; run(seconds: number, input?: Partial<PlayerInput>): void } {
  const w = new World(EMPTY), z = w.addZombie('cackler', w.player.x + gap, w.player.z), events: GameEvent[] = [];
  z.state = 'idle';
  return { w, z, events, run(seconds, input = {}) { for (let t = 0; t < seconds - 1e-6; t += STEP) { w.player.health = 100; w.step({ ...NO_INPUT, ...input }, STEP); events.push(...w.drainEvents()); } } };
}
const count = (events: GameEvent[], type: GameEvent['type']) => events.filter((e) => e.type === type).length;

describe('the laughing woman', () => {
  it('waits in Mercy Gap three times, and nowhere else', () => {
    expect(MERCY_GAP.zombies.filter((z) => z.zombie === 'cackler')).toHaveLength(3);
    for (const { def } of [WAVES_ENTRY, ...LEVELS]) if (def !== MERCY_GAP) expect([...def.zombies.map((z) => z.zombie), ...Object.keys(def.sends ?? {})]).not.toContain('cackler');
  });

  it('can be heard long before she notices anyone', () => {
    expect(DEF.senseRadius).toBeLessThan(MERCY_GAP.wake! / 2);
    const { z, run } = meet(DEF.senseRadius + 1.5);
    run(4);
    expect(z.state).toBe('idle');
  });

  it('does not mind gunfire, until it hits her', () => {
    const { w, z, run } = meet(DEF.senseRadius + 2);
    run(2, { fire: true, aimX: 0, aimZ: 1 });
    expect(z.state).toBe('idle');
    w.damageZombie(z, 5, 0, 0, null);
    expect(z.state).not.toBe('idle');
  });

  it('warns whoever comes near, flies at them, and comes again', () => {
    const { w, z, events, run } = meet(DEF.senseRadius - 0.5);
    let least = 100;
    for (let i = 0; i < 60 * 7; i++) { run(STEP); least = Math.min(least, w.player.health); }
    expect(count(events, 'zombieAlert')).toBe(1);
    expect(count(events, 'zombieCharge')).toBeGreaterThan(1);
    expect(least).toBeLessThan(100);
    const first = meet(DEF.senseRadius - 0.5);
    while (!count(first.events, 'zombieSwing')) first.run(STEP);
    first.run(RUN.windup * 0.8);
    expect(count(first.events, 'zombieCharge')).toBe(0);
    expect(z.health).toBe(z.fullHealth);
  });

  it('misses whoever steps aside, and flies some way past', () => {
    const { w, z, events, run } = meet(DEF.senseRadius - 0.5);
    while (!count(events, 'zombieCharge')) run(STEP);
    let least = 100;
    const { x } = w.player;
    for (let i = 0; i < 90 && z.state === 'charge'; i++) { run(STEP, { moveZ: 1 }); least = Math.min(least, w.player.health); }
    expect(least).toBe(100);
    run(0.5, { moveZ: 1 });
    expect(z.x).toBeLessThan(x - 2);
  });

  it('dies like anyone else', () => {
    const { w, z, events, run } = meet(8);
    w.damageZombie(z, 1e6, 0, 0, null); run(0.1);
    expect([w.zombies.includes(z), count(events, 'zombieDied')]).toEqual([false, 1]);
  });
});

describe('her voice', () => {
  const there = new Set(Object.keys(import.meta.glob('../src/assets/sounds/cackler/*.ogg')).map((f) => f.slice(f.lastIndexOf('/') + 1).replace(/\d+\.ogg$/, '')));
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = (): any => new Proxy({ connect: (n: unknown) => n, disconnect() {}, start() {}, stop() {}, addEventListener() {} } as any, { get: (o, k) => (k in o ? o[k] : (o[k] = param())), set: (o, k, v) => { o[k] = v; return true; } });
  /** What is heard of her, and how loud it arrives, when she waits `gap` metres away. */
  function listen(gap: number, seconds: number): { kind: string; loud: number; dx: number }[] {
    const ctx = { currentTime: 0, sampleRate: 44100, createBufferSource: node, createGain: node, createPanner: node, createStereoPanner: node, createBiquadFilter: node, createDelay: node } as any;
    const street = new Street(ctx, node(), new Map([...there].map((k) => [k, [{ duration: 3 }]])) as any, () => 'speakers' as any), heard: { kind: string; loud: number; dx: number }[] = [];
    const play = (street as any).play.bind(street);
    (street as any).play = (kind: string, loudness: number, speed: number, dx: number, dz: number, delay: number) => { if (there.has(kind)) heard.push({ kind, loud: loudness * heardFrom(dx, dz).gain, dx }); return play(kind, loudness, speed, dx, dz, delay); };
    const { w } = meet(gap);
    for (let t = 0; t < seconds; t += STEP) { w.player.health = 100; w.step(NO_INPUT, STEP); street.update(w, w.drainEvents(), STEP); ctx.currentTime += STEP; }
    return heard;
  }

  it('has every sound it needs', () => { expect([...there].sort()).toEqual(['cackler-die', 'cackler-giggle', 'cackler-hurt', 'cackler-laugh', 'cackler-shriek']); });

  it('laughs again and again while she waits, from where she is, louder the nearer she is', () => {
    const far = listen(28, 20), near = listen(12, 20);
    for (const all of [far, near]) { expect(all.length).toBeGreaterThan(2); expect(all.every((h) => h.kind === 'cackler-laugh' && h.dx > 10)).toBe(true); }
    expect(near[0].loud).toBeGreaterThan(far[0].loud * 1.5);
    expect(listen(40, 10)).toEqual([]);
  });

  it('stops laughing when she sees someone, and shrieks as she comes', () => {
    const heard = listen(DEF.senseRadius - 0.5, 2).map((h) => h.kind);
    expect(heard[0]).toBe('cackler-shriek');
    expect(heard).not.toContain('cackler-laugh');
  });
});
