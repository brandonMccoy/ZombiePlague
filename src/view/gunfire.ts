import type { WeaponId } from '../data/weapons';
import { makeRng } from '../sim/math';

/**
 * Real gunshots, cut to length by art/gunshots.py. They were recorded in the open, so the echo of the street is added here.
 * Vite packs the files into the page as text, because a page opened from disk may not fetch files.
 */
const files = import.meta.glob<string>('../assets/sounds/*.wav', { query: '?inline', import: 'default', eager: true });

export const SAMPLE_RATE = 44100;

/** How loud the buildings answer each gun, and seconds until the echo is gone. */
const STREET: Record<WeaponId, { gain: number; length: number }> = {
  pistol: { gain: 0.3, length: 1.5 },
  smg: { gain: 0.22, length: 1.2 },
  shotgun: { gain: 0.36, length: 2.2 },
  rifle: { gain: 0.34, length: 2.1 },
  // Heard once, as a burst ends.
  minigun: { gain: 0.36, length: 2 },
  // Its fire is a loop, see audio.ts, so there are no shots to answer.
  flamethrower: { gain: 0, length: 1 },
};

/** Turns a file Vite packed as text back into bytes. */
export const unpack = (packed: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(packed.slice(packed.indexOf(',') + 1)), (c) => c.charCodeAt(0));

/** Every recording of one gun, as WAV files. */
export function recordings(id: WeaponId): Uint8Array<ArrayBuffer>[] {
  return Object.keys(files).filter((path) => path.includes(`/${id}`)).sort().map((path) => unpack(files[path]));
}

const TAU = Math.PI * 2;
/** Share of the gap a one pole lowpass closes on each sample. */
const slide = (hz: number) => 1 - Math.exp((-TAU * hz) / SAMPLE_RATE);

/** Adds the street: slaps off the road and the fronts of buildings, then a wash that dulls as it fades. Gives left and right, peaking just under full scale. */
export function inStreet(dry: Float32Array, id: WeaponId, take: number): [Float32Array, Float32Array] {
  const rng = makeRng(take + 1), { gain, length } = STREET[id], size = Math.ceil((length + 0.1) * SAMPLE_RATE);
  const slaps = [
    { at: 0.0045, gain: 0.3, dull: 5000 }, { at: 0.031, gain: 0.55, dull: 2600 }, { at: 0.047, gain: 0.5, dull: 2200 },
    { at: 0.083, gain: 0.4, dull: 1600 }, { at: 0.127, gain: 0.32, dull: 1200 }, { at: 0.21, gain: 0.24, dull: 850 }, { at: 0.34, gain: 0.16, dull: 600 },
  ];
  const side = (ear: number): Float32Array => {
    const out = new Float32Array(size);
    out.set(dry.subarray(0, size));
    slaps.forEach((s, k) => {
      // Each wall is nearer one ear, and never quite where it was last time.
      const delay = Math.floor(s.at * (1 + (rng() - 0.5) * 0.16) * SAMPLE_RATE);
      const level = s.gain * gain * 1.9 * ((k + ear) % 2 ? 1 : 0.55), a = slide(s.dull);
      let one = 0, two = 0;
      for (let i = 0; i < dry.length && i + delay < size; i++) {
        one += (dry[i] - one) * a; two += (one - two) * a;
        out[i + delay] += two * level;
      }
    });
    let one = 0, two = 0, low = 0;
    const rate = 6.9 / length, flutter = rng() * TAU;
    for (let i = 0; i < size; i++) {
      const t = i / SAMPLE_RATE, a = slide(260 + 2600 * Math.exp((-t * 4.5) / length));
      one += (rng() * 2 - 1 - one) * a; two += (one - two) * a;
      low += (two - low) * slide(70);
      const build = 1 - Math.exp(-t / 0.028);
      out[i] += (two - low) * gain * 2.6 * build * Math.exp(-t * rate) * (1 + 0.25 * Math.sin(flutter + t * 23));
    }
    return out;
  };
  const ears: [Float32Array, Float32Array] = [side(0), side(1)];
  let peak = 0;
  for (const ear of ears) for (const v of ear) peak = Math.max(peak, Math.abs(v));
  const fade = Math.floor(0.03 * SAMPLE_RATE);
  for (const ear of ears) {
    for (let i = 0; i < size; i++) ear[i] *= 0.97 / peak;
    // Ease the last moments to nothing, so the end does not tick.
    for (let i = 0; i < fade; i++) ear[size - 1 - i] *= i / fade;
  }
  return ears;
}
