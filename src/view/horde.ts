import type { ZombieId } from '../data/zombies';

/** `roam` is an idle zombie, `chase` one that is after the player. */
export type Voice = 'roam' | 'chase' | 'pain' | 'alert' | 'attack' | 'die';

/** `rank` decides who is cut off, `gap` is the least time between two of these from the whole crowd. */
export const VOICES: Record<Voice, { rank: number; gain: number; gap: number }> = {
  roam: { rank: 0, gain: 0.15, gap: 0 },
  chase: { rank: 1, gain: 0.18, gap: 0 },
  pain: { rank: 2, gain: 0.2, gap: 0.25 },
  alert: { rank: 3, gain: 0.28, gap: 0.4 },
  attack: { rank: 4, gain: 0.28, gap: 0.3 },
  die: { rank: 5, gain: 0.27, gap: 0.05 },
};

/** Playback speed, which also sets the pitch: runners are shrill and brutes deep. */
export const PITCH: Record<ZombieId, number> = { walker: 1, runner: 1.16, brute: 0.74, bloater: 0.82, matron: 1.1, crawler: 0.88, dog: 0.9, gator: 1, deer: 1, ghoul: 1, tarman: 0.62, cackler: 1, glutton: 1, rat: 1, roaches: 1, courier: 1.12, riot: 0.9, polar: 1, captain: 1, mascot: 0.8, jumper: 1, vendor: 0.92, strongman: 0.76, clowncar: 1, clown: 1.35, stilts: 0.95, knives: 1.05, balloons: 0.9, double: 1.1, folded: 1.15, colossus: 1, hauler: 1, attendant: 1, pumper: 1, ratking: 1, ratmass: 1, rattail: 1, anchor: 1, newsgear: 1, ringmaster: 0.8, elephant: 0.5, ringgear: 1, lion: 1, hyena: 1, chimp: 1, rhino: 1, python: 1, vulture: 1, penguin: 1, fishmonger: 0.86, drowned: 0.8, diver: 0.66, crab: 1 };

/** Zombies heard at once. More than this turns into a drone. */
export const MAX_VOICES = 6;
/** Farther zombies keep quiet unless something happens to them, metres. */
export const EARSHOT = 24;
/** Seconds a zombie rests after roaming or chasing noises, plus up to as much again. */
const REST = 4;

interface Speaker { id: number; x: number; z: number; state: string; /** Under water, where it makes no sound. */ under?: boolean }

/** Decides which zombies make a noise, so a crowd sounds like individuals. Knows nothing about audio. */
export class Horde {
  private time = 0;
  private quietUntil = 0;
  private readonly talking = new Map<number, { until: number; rank: number }>();
  private readonly rested = new Map<number, number>();
  private readonly last = new Map<Voice, number>();

  constructor(private readonly rng: () => number = Math.random) {}

  /** Moves time on. Sometimes returns a zombie that should groan now. */
  step(dt: number, zombies: readonly Speaker[], ear: { x: number; z: number }): { id: number; voice: 'roam' | 'chase' } | null {
    this.time += dt;
    for (const [id, t] of this.talking) if (t.until <= this.time) this.talking.delete(id);
    for (const [id, t] of this.rested) if (t <= this.time) this.rested.delete(id);
    if (this.time < this.quietUntil) return null;
    const near = zombies.filter((z) => !z.under && Math.hypot(z.x - ear.x, z.z - ear.z) < EARSHOT);
    const ready = near.filter((z) => (z.state === 'idle' || z.state === 'chase') && !this.rested.has(z.id) && !this.talking.has(z.id));
    if (!ready.length) return null;
    const z = ready[Math.floor(this.rng() * ready.length)];
    // Bigger crowds are busier, but never constant.
    this.quietUntil = this.time + Math.max(0.6, 2.6 / Math.sqrt(near.length)) * (0.7 + this.rng() * 0.8);
    this.rested.set(z.id, this.time + REST * (1 + this.rng()));
    return { id: z.id, voice: z.state === 'idle' ? 'roam' : 'chase' };
  }

  /** Asks to be heard. Null means stay quiet, otherwise the zombies to cut off first. */
  ask(id: number, voice: Voice): number[] | null {
    const { rank, gap } = VOICES[voice], own = this.talking.get(id);
    if (own && own.rank >= rank) return null;
    if (this.time - (this.last.get(voice) ?? -Infinity) < gap) return null;
    if (own) return [id];
    if (this.talking.size < MAX_VOICES) return [];
    const [weakest, held] = [...this.talking].reduce((a, b) => (b[1].rank < a[1].rank ? b : a));
    return held.rank < rank ? [weakest] : null;
  }

  /** Call after a granted `ask`, with the length of the sound. */
  speak(id: number, voice: Voice, seconds: number, cut: readonly number[]): void {
    for (const other of cut) this.talking.delete(other);
    this.talking.set(id, { until: this.time + seconds, rank: VOICES[voice].rank });
    this.last.set(voice, this.time);
  }

  /** For a new game, where zombie ids start over. */
  clear(): void {
    this.talking.clear(); this.rested.clear(); this.last.clear();
    this.quietUntil = this.time + 1;
  }
}
