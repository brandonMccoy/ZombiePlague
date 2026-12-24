import { describe, expect, it } from 'vitest';
import { PROPS, type PropDef } from '../src/data/props';
import { buildColliders, firstHit } from '../src/sim/collision';
import { makeRng } from '../src/sim/math';
import { Horde, MAX_VOICES, VOICES, type Voice } from '../src/view/horde';
import { heardFrom } from '../src/view/spatial';
import { HITS, streetClips } from '../src/view/street';

const ear = { x: 0, z: 0 };
const crowd = (n: number, state = 'chase', at = 5) => Array.from({ length: n }, (_, id) => ({ id, x: at, z: 0, state }));
/** Groans in a minute. */
function minute(zombies: ReturnType<typeof crowd>) {
  const horde = new Horde(makeRng(3)), heard: { id: number; voice: string; at: number }[] = [];
  for (let i = 0; i < 3600; i++) {
    const cry = horde.step(1 / 60, zombies, ear);
    if (cry) heard.push({ ...cry, at: i / 60 });
  }
  return heard;
}

describe('zombie voices', () => {
  it('has several takes of every voice and impact', () => {
    const count = new Map<string, number>();
    for (const [kind] of streetClips()) count.set(kind, (count.get(kind) ?? 0) + 1);
    for (const voice of Object.keys(VOICES)) expect(count.get(voice), voice).toBeGreaterThanOrEqual(4);
    for (const { impact } of Object.values(HITS)) expect(count.get(impact), impact).toBeGreaterThanOrEqual(1);
    for (const kind of ['flesh', 'gore', 'fall', 'ricochet', 'glass', 'swing', 'shove', 'explosion', 'gurgle', 'burst', 'sizzle', 'scorch', 'empty', 'draw', 'medkit', 'armor', 'ammo', 'hurt', 'death', 'level', 'laststand', 'heart', 'move', 'pick', 'wind']) expect(count.get(kind), kind).toBeGreaterThanOrEqual(1);
  });

  it('leaves silence between the groans of one zombie', () => {
    const at = minute(crowd(1)).map((c) => c.at);
    expect(at.length).toBeGreaterThan(5);
    expect(at.length).toBeLessThan(16);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(3.9);
  });

  it('is busier in a crowd but not constant', () => {
    const few = minute(crowd(3)).length, many = minute(crowd(34)).length;
    expect(many).toBeGreaterThan(few);
    expect(many / 60).toBeLessThan(1.8);
  });

  it('tells roaming from chasing, and ignores distant zombies', () => {
    expect(minute(crowd(3, 'idle')).every((c) => c.voice === 'roam')).toBe(true);
    expect(minute(crowd(3)).every((c) => c.voice === 'chase')).toBe(true);
    expect(minute(crowd(3, 'idle', 40))).toEqual([]);
  });

  it('lets a death cut off the same zombie, but not the other way round', () => {
    const horde = new Horde();
    horde.speak(1, 'chase', 2, horde.ask(1, 'chase')!);
    expect(horde.ask(1, 'die')).toEqual([1]);
    horde.speak(1, 'die', 2, [1]);
    expect(horde.ask(1, 'attack')).toBeNull();
  });

  it('caps the voices and gives up the least important one', () => {
    const horde = new Horde();
    const say = (id: number, voice: Voice) => horde.speak(id, voice, 5, []);
    for (let id = 0; id < MAX_VOICES; id++) say(id, id === 2 ? 'roam' : 'attack');
    expect(horde.ask(90, 'roam')).toBeNull();
    expect(horde.ask(90, 'alert')).toEqual([2]);
  });

  it('does not let a whole crowd cry out at once', () => {
    const horde = new Horde();
    let heard = 0;
    for (let id = 0; id < 20; id++) {
      const cut = horde.ask(id, 'alert');
      if (cut) { heard++; horde.speak(id, 'alert', 2, cut); }
    }
    expect(heard).toBe(1);
  });

  it('places sounds by side and distance', () => {
    expect(heardFrom(6, 0).pan).toBeGreaterThan(0);
    expect(heardFrom(-6, 0).pan).toBeLessThan(0);
    expect(heardFrom(20, 0).gain).toBeLessThan(heardFrom(3, 0).gain / 3);
    expect(heardFrom(20, 0).hz).toBeLessThan(heardFrom(3, 0).hz);
  });
});

describe('bullet impacts', () => {
  const level = {
    bounds: { x0: -50, z0: -50, x1: 50, z1: 50 }, buildings: [{ x0: 10, z0: -5, x1: 20, z1: 5 }],
    props: [{ prop: 'sedan', x: 0, z: 10 }, { prop: 'crate', x: 0, z: -10 }, { prop: 'barrier', x: -10, z: 0 }],
  } as unknown as Parameters<typeof buildColliders>[0];
  const hit = (dx: number, dz: number) => firstHit(buildColliders(level), 0, 0, dx, dz, 30).surface;

  it('knows what was hit', () => {
    expect(hit(1, 0)).toBe('brick');
    expect(hit(0, 1)).toBe('car');
    expect(hit(0, -1)).toBe('wood');
    expect(hit(-1, 0), 'flies over the low barrier and runs out').toBeNull();
  });

  it('every tall prop has a surface', () => {
    for (const [id, def] of Object.entries(PROPS) as [string, PropDef][]) if (!def.low && def.solid !== false) expect(def.surface, id).toBeDefined();
  });
});
