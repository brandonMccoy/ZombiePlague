/**
 * The film that ends the seventh level: the burning big top comes down on the Ringmaster, the player leaves it in his cannon
 * and lands in the lion enclosure of the zoo next door. Everything in src/view/film/escape goes by these seconds,
 * and so do art/escape_sounds.py and the score, so a change here means making those again.
 */
export const ESCAPE_SHOTS = [
  // ---- the last bow
  { id: 'bow', from: 0 }, { id: 'snap', from: 5.4 }, { id: 'above', from: 8.6 }, { id: 'flee', from: 10.8 }, { id: 'blocked', from: 15.6 }, { id: 'cannon', from: 18 },
  // ---- the fuse
  { id: 'dive', from: 20.6 }, { id: 'ember', from: 23.4 }, { id: 'fuse', from: 26 }, { id: 'sag', from: 29.6 }, { id: 'goodnight', from: 33.4 }, { id: 'swallowed', from: 37 }, { id: 'last', from: 40 },
  // ---- the shot
  { id: 'shot', from: 42.4 }, { id: 'burst', from: 44.6 }, { id: 'collapse', from: 50.6 }, { id: 'fence', from: 57.2 }, { id: 'branches', from: 60.8 }, { id: 'ledge', from: 62.6 }, { id: 'pool', from: 64 },
  // ---- safe
  { id: 'crawl', from: 67 }, { id: 'laugh', from: 71.4 }, { id: 'clues', from: 77.4 }, { id: 'breath', from: 85.4 },
  // ---- not safe
  { id: 'lion', from: 91 }, { id: 'face', from: 97.2 }, { id: 'roar', from: 100.2 },
] as const;
export type EscapeShot = (typeof ESCAPE_SHOTS)[number]['id'];

/** Moments inside the shots that sound and picture share. */
export const ESCAPE_BEATS = {
  /** The hat comes off, and a breath later the stands go silent. */
  hatOff: 1.2, silence: 2.6,
  /** The main pole cracks, and the ropes let go one after the other. */
  crack: 5.9, ropes: [6.9, 7.4, 7.75, 8.0],
  /** Canvas hits the ground behind the player, three times, each nearer. */
  falls: [11.7, 13.1, 14.5],
  /** The way out goes up in flames in front of them. */
  shut: 16,
  /** They land in the barrel. */
  in: 22.6,
  /** An ember comes down on the fuse. */
  lights: 25.2,
  /** "Thank you. Good night." */
  thanks: 34, night: 35.3,
  /** The canvas has them both. */
  covers: 38.6,
  /** The spark goes into the barrel. Then nothing at all, and then this. */
  gone: 41.6, boom: 43.2,
  /** Out through the roof, in slow motion until `real`. */
  through: 45, real: 50,
  /** The top of the tent meets the ground, and the ring of dust runs out. */
  down: 54,
  /** Over the fence of the park. */
  over: 58.6,
  branch: [61, 61.5, 62.1], ledge: 63.1, splash: 64.6,
  /** Hands on the bank. Down on their back in the grass. The first laugh, and the last. */
  bank: 68.2, back: 72, laughs: 73.2, stops: 87,
  /** Something breathes. It opens its eyes. */
  breath: [86.6, 89], eyes: 89.4,
  /** The four steps that bring it into the light. */
  steps: [91.8, 93, 94.3, 95.6],
  roars: 100.5,
  /** The picture is black from here on. */
  black: 101.6,
} as const;

export const escapeShotAt = (t: number): { id: EscapeShot; from: number; to: number } => {
  let i = ESCAPE_SHOTS.length - 1;
  while (i > 0 && ESCAPE_SHOTS[i].from > t) i--;
  return { ...ESCAPE_SHOTS[i], to: ESCAPE_SHOTS[i + 1]?.from ?? ESCAPE_BEATS.black };
};
