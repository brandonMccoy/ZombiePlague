import { describe, expect, it } from 'vitest';
import { WEAPON_ORDER } from '../src/data/weapons';
import { open } from '../src/assets/packs';
import { inStreet, recordings, SAMPLE_RATE } from '../src/view/gunfire';

const rms = (s: Float32Array, from: number, to: number) => {
  const part = s.subarray(Math.floor(from * SAMPLE_RATE), Math.floor(to * SAMPLE_RATE));
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
};

describe('gunshots', () => {
  for (const id of WEAPON_ORDER.filter((w) => w !== 'flamethrower' && w !== 'chainsaw')) {
    it(`${id} has several takes that hit at once, never overload, and fade to silence`, async () => {
      const takes = await Promise.all(recordings(id).map(open));
      expect(takes.length).toBeGreaterThanOrEqual(3);
      takes.forEach((file, take) => {
        // 44 bytes of header, then 16 bit samples.
        const dry = Float32Array.from(new Int16Array(file.buffer, 44), (v) => v / 32768);
        expect(dry.findIndex((v) => Math.abs(v) > 0.1) / SAMPLE_RATE).toBeLessThan(0.003);
        for (const ear of inStreet(dry, id, take)) {
          const peak = ear.reduce((m, v) => Math.max(m, Math.abs(v)), 0), end = ear.length / SAMPLE_RATE;
          expect(peak).toBeGreaterThan(0.7);
          expect(peak).toBeLessThan(1);
          expect(rms(ear, 0, 0.02)).toBeGreaterThan(rms(ear, 0.12, 0.2) * 3);
          expect(rms(ear, end - 0.02, end)).toBeLessThan(0.001);
        }
      });
    });
  }
});
