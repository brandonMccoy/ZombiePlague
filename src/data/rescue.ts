/**
 * The film between the second level and the third: the dead take the roof of the garage, an army helicopter takes the player off it,
 * and crows bring it down in the field where the third level starts. Everything in src/view/film goes by these seconds,
 * and so do art/rescue_sounds.py and the score, so a change here means making those again.
 */
export const SHOTS = [
  // ---- despair
  { id: 'breath', from: 0 }, { id: 'hands', from: 4.6 }, { id: 'facade', from: 7.8 }, { id: 'pour', from: 12.2 }, { id: 'empty', from: 16 }, { id: 'closing', from: 19.2 },
  // ---- hope
  { id: 'tracers', from: 23 }, { id: 'reveal', from: 26 }, { id: 'gunner', from: 30.4 }, { id: 'mow', from: 33.6 }, { id: 'landing', from: 37.4 }, { id: 'run', from: 42.4 }, { id: 'takeoff', from: 47 },
  { id: 'away', from: 52.6 }, { id: 'cabin', from: 57.4 }, { id: 'distance', from: 63 },
  // ---- and despair again
  { id: 'crow', from: 68.4 }, { id: 'murder', from: 72.4 }, { id: 'dread', from: 75.6 }, { id: 'swarm', from: 78.4 }, { id: 'cockpit', from: 82.6 }, { id: 'spin', from: 85.6 }, { id: 'thrown', from: 89.4 }, { id: 'crash', from: 92.2 },
] as const;
export type ShotId = (typeof SHOTS)[number]['id'];

/** Moments inside the shots that sound and picture share. */
export const BEATS = {
  /** The first hand slaps onto the wall behind him, and he hears it. */
  slap: 3.1,
  /** His rifle runs dry. */
  click: 17.9,
  /** The first rounds from the helicopter land. */
  rounds: 23,
  /** Its searchlight comes over the wall. */
  light: 26.5,
  touchdown: 41.2,
  /** The crew chief has him by the arm. */
  grabbed: 46.4,
  liftoff: 47.6,
  /** The one that hung on to the wheel lets go. */
  dropped: 51.4,
  /** A crow lands in front of the lens. */
  perches: 66.6,
  caw: 71.6,
  /** The door gun opens up on them. */
  fires: 77,
  windshield: 83.6,
  engine: 86,
  tail: 87.6,
  /** The gunner goes out of the door. */
  falls: 90.8,
  /** It hits the ground, and then it blows up. */
  ground: 94, blast: 96.2,
  /** The picture is black from here on. */
  black: 97,
} as const;

/** Seconds of black, in which the third level is built. It lasts longer on a slow computer. */
export const DARK = 3.5;
/** The third level opens on the player beside the wreck. They can move once this has passed. */
export const WAKES = { opens: 1.2, stirs: 2.2, stands: 5.4, ends: 7 };

/** Where the helicopter came down in the field, and which way its nose points, in degrees. Tail and rotor lie apart from it. */
export const WRECK = { x: -5.6, z: -1.6, turn: 128, tail: { x: -9.6, z: 7.6, turn: 96 } };

/** How black the ground is around the wreck, 0 to 1: under hull and tail, and in the furrow between them. */
export function searedAt(x: number, z: number): number {
  const turn = (WRECK.turn * Math.PI) / 180, nose = { x: WRECK.x + Math.sin(turn) * 4.6, z: WRECK.z + Math.cos(turn) * 4.6 }, heel = { x: WRECK.x - Math.sin(turn) * 4.8, z: WRECK.z - Math.cos(turn) * 4.8 }, { tail } = WRECK;
  const from = (a: { x: number; z: number }, b: { x: number; z: number }) => { const dx = b.x - a.x, dz = b.z - a.z, k = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a.x - dx * k, z - a.z - dz * k); };
  const away = Math.min(from(nose, heel) - 1.9, from(heel, tail) - 0.7) + Math.sin(x * 2.3 + z * 1.1) * 0.3 + Math.sin(z * 2.9 - x) * 0.25;
  return Math.min(1, Math.max(0, 1 - away / 1.3));
}

export const shotAt = (t: number): { id: ShotId; from: number; to: number } => {
  let i = SHOTS.length - 1;
  while (i > 0 && SHOTS[i].from > t) i--;
  return { ...SHOTS[i], to: SHOTS[i + 1]?.from ?? BEATS.black };
};
