import { expect, it } from 'vitest';
import { Chase } from '../src/view/film/reel';

/** Plays pictures that take so many seconds each. Gives the longest leap and how far the picture is behind in the end. */
function play(times: number[]): { leap: number; behind: number } {
  const chase = new Chase();
  let sound = 0, shown = 0, leap = 0;
  for (const took of times) { sound += took; const to = chase.next(shown, sound, took); leap = Math.max(leap, to - shown); shown = to; }
  return { leap, behind: sound - shown };
}

it('catches up with the sound after a stutter without a leap', () => {
  const { leap, behind } = play([...Array(200).fill(1 / 170), 0.27, ...Array(170).fill(1 / 170)]);
  expect(leap).toBeLessThan(0.02);
  expect(behind).toBeCloseTo(0, 5);
});

it('keeps up at any frame rate', () => {
  for (const rate of [170, 60, 30, 12]) expect(play(Array(rate * 3).fill(1 / rate)).behind).toBeCloseTo(0, 5);
});
