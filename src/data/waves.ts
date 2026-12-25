import { DIRECTOR, ZOMBIES, type ZombieDef, type ZombieId } from './zombies';
import type { WeaponId } from './weapons';

/** The endless mode: wave after wave in one street, each worse than the one before. */
export const WAVES = {
  /** Seconds before the first wave, and between two waves. */
  first: 5,
  rest: 8,
  /** The wave in which each kind first comes. After that it is in every wave. */
  joins: { walker: 1, runner: 2, brute: 3, bloater: 4, dog: 5, matron: 6 } as Partial<Record<ZombieId, number>>,
  /** Share of a wave each kind makes up, and how much that grows with every wave after its first. Walkers are the rest. */
  shares: {
    runner: { base: 0.22, perWave: 0.01, most: 0.34 },
    brute: { base: 0.07, perWave: 0.005, most: 0.13 },
    bloater: { base: 0.08, perWave: 0.004, most: 0.12 },
    dog: { base: 0.14, perWave: 0.004, most: 0.18 },
    matron: { base: 0.05, perWave: 0.004, most: 0.09 },
  } as Partial<Record<ZombieId, { base: number; perWave: number; most: number }>>,
  /** Each wave puts the next of these somewhere in the street, and the player is not told which. After the last they come round again, for the ammo. */
  guns: ['shotgun', 'smg', 'rifle', 'flamethrower', 'minigun'] as WeaponId[],
  /** Metres a new gun keeps from the player, from other guns, and from walls and wrecks. */
  gunPlace: { away: 25, apart: 12, room: 0.9 },
  /** Used up items and throwables that come back with each wave. */
  restock: { items: 2, throwables: 2 },
  /** Zombies still far away, or caught somewhere, after this many seconds without a death come in from nearer by, so nobody has to go looking for the last one. */
  recallAfter: 15,
} as const;

/** How many zombies a wave has. */
export const waveSize = (wave: number): number => Math.min(150, 10 + 6 * (wave - 1));
/** How many may be about at once. */
export const waveCrowd = (wave: number): number => Math.min(DIRECTOR.maxAlive, 7 + 4 * wave);
/** Seconds from one arrival to the next. */
export const waveInterval = (wave: number): number => Math.max(0.25, 1.3 * 0.88 ** (wave - 1));

/** What a zombie's health, damage and speed are multiplied by. Once the street is as full as it can get, this is what keeps it getting harder. */
export function waveStrength(wave: number): { health: number; damage: number; speed: number } {
  const past = Math.max(0, wave - 4);
  return { health: 1 + 0.12 * past + 0.01 * past ** 2, damage: 1 + 0.1 * past, speed: Math.min(1.45, 1 + 0.03 * past) };
}

export const waveGun = (wave: number): WeaponId => WAVES.guns[(wave - 1) % WAVES.guns.length];
/** The kind that comes for the first time, or null. */
export const newcomer = (wave: number): ZombieId | null => (Object.keys(WAVES.joins) as ZombieId[]).find((id) => WAVES.joins[id] === wave) ?? null;

/** Everyone in a wave, in the order they come. Each entry arrives together: a pack of dogs, or one of anything else. */
export function planWave(wave: number, rng: () => number): { kind: ZombieId; count: number }[] {
  const size = waveSize(wave), groups: { kind: ZombieId; count: number }[] = [];
  for (const [kind, { base, perWave, most }] of Object.entries(WAVES.shares) as [ZombieId, { base: number; perWave: number; most: number }][]) {
    const since = wave - WAVES.joins[kind]!, { pack = 1 }: ZombieDef = ZOMBIES[kind];
    if (since < 0) continue;
    const n = Math.max(1, Math.round((size * Math.min(most, base + perWave * since)) / pack));
    for (let i = 0; i < n; i++) groups.push({ kind, count: pack });
  }
  const walkers = size - groups.reduce((sum, g) => sum + g.count, 0);
  for (let i = 0; i < walkers; i++) groups.push({ kind: 'walker', count: 1 });
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [groups[i], groups[j]] = [groups[j], groups[i]];
  }
  return groups;
}
