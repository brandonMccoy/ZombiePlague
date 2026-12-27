import { describe, expect, it } from 'vitest';
import { WEAPON_ORDER, WEAPONS } from '../src/data/weapons';
import { open } from '../src/assets/packs';
import { clips, dueSounds, PUMP_AT, RELOADS } from '../src/view/handling';

/** Seconds of sound in a mono 16 bit WAV file. */
const lengths = new Map(await Promise.all(clips().map(async ([name, note]) => [name.replace(/\d$/, ''), ((await open(note)).length - 44) / 2 / 44100] as const)));

describe('reload sounds', () => {
  for (const id of WEAPON_ORDER) {
    it(`${id} plays every step once, in order, and is done when the gun is ready`, () => {
      const heard: string[] = [];
      let last = 1;
      for (let t = 0; t < WEAPONS[id].reloadTime; t += 1 / 60) {
        const now = t / WEAPONS[id].reloadTime;
        heard.push(...dueSounds(id, last, now));
        last = now;
      }
      expect(heard).toEqual(RELOADS[id].map(([, clip]) => clip));
      for (const [at, clip] of RELOADS[id]) expect(at * WEAPONS[id].reloadTime + lengths.get(clip)!).toBeLessThan(WEAPONS[id].reloadTime + 0.1);
      // Swapping guns halfway through drops the rest.
      expect(dueSounds(id, 0.3, 1)).toEqual([]);
    });
  }

  it('pumps the shotgun before it can fire again', () => {
    expect(PUMP_AT + lengths.get('shotgun-pump')!).toBeLessThan(1 / WEAPONS.shotgun.fireRate);
  });
});
