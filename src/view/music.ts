import type { ZombieId } from '../data/zombies';
import type { World } from '../sim/world';
import { unpack } from './gunfire';

/** Composed by art/music.py. `menu` is a piece of its own, and the others are layers of one. */
const files = import.meta.glob<string>('../assets/sounds/music/*.ogg', { query: '?inline', import: 'default', eager: true });

/** `play` follows the fight, `held` is a pause or a choice of cards, `quiet` is the end, `menu` is the main menu with its own piece, `off` is silence. */
export type Mood = 'play' | 'held' | 'quiet' | 'menu' | 'off';
export const LAYERS = ['calm', 'tension', 'fight'] as const;
export type Layer = (typeof LAYERS)[number];

/** The layers hold nothing above this rate can carry, and a lower rate takes less memory. */
const RATE = 32000;
/** Seconds: where the loop starts in the file, how long it is, one bar and one verse. See WRAP in art/music.py. */
const LEAD = 0.25, LOOP = 120, BAR = 2.5, VERSE = 40;

/** Loudness of each layer when it is fully in. */
const MIX: Record<Layer, number> = { calm: 0.34, tension: 0.36, fight: 0.44 };
const THEME_GAIN = 0.4;
/** Drums and guitars come in above `on` and leave below `off`, so they do not flicker. */
export const FIGHT = { on: 0.62, off: 0.4 };
/** Effects quieter than `from` leave the music alone, and at `full` it has lost `most` of its loudness. */
const DUCK = { from: 0.03, full: 0.16, most: 0.5 };
/** Seconds for the mood to follow a threat up, and back down. */
const RISE = 1.2, FALL = 6;

const WEIGHT: Record<ZombieId, number> = { walker: 1, runner: 1.4, brute: 3, bloater: 2, matron: 3, dog: 1.6, gator: 2.5, deer: 2, crawler: 0.5 };
/** Metres at which a zombie counts in full, and no longer at all. */
const CLOSE = 6, FAR = 22;

/** Seconds for the memory of a kill to fade, and the most kills it holds. */
const COOLS = 9, HOTTEST = 6;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** How much trouble the player is in, 0 to 1. Zombies that have not noticed do not count, and `heat` is as if that many more were close. */
export function threat({ zombies, player }: Pick<World, 'player' | 'zombies'>, heat = 0): number {
  let sum = heat;
  for (const z of zombies) {
    if (z.state !== 'idle') sum += WEIGHT[z.kind] * clamp01((FAR - Math.hypot(z.x - player.x, z.z - player.z)) / (FAR - CLOSE));
  }
  return 1 - Math.exp(-sum / 3.5);
}

/** Remembers the last kills and wounds, so a good shot who lets nothing get near still gets a fight. */
export class Heat {
  value = 0;
  private kills = 0;
  private health = 0;

  step(dt: number, kills: number, health: number): number {
    this.value *= Math.exp(-dt / COOLS);
    // A new game starts the count again.
    this.value += Math.max(0, kills - this.kills) + Math.max(0, this.health - health) / 15;
    this.kills = kills; this.health = health;
    return (this.value = Math.min(HOTTEST, this.value));
  }
}

/** Turns the threat into how much of each layer should be heard. */
export class Tide {
  level = 0;
  fighting = false;

  step(dt: number, danger: number): Record<Layer, number> {
    this.level += (danger - this.level) * (1 - Math.exp(-dt / (danger > this.level ? RISE : FALL)));
    this.fighting = this.level > (this.fighting ? FIGHT.off : FIGHT.on);
    return { calm: 1 - 0.5 * this.level, tension: clamp01((this.level - 0.12) / 0.3), fight: this.fighting ? 0.7 + 0.3 * clamp01((this.level - FIGHT.off) / 0.45) : 0 };
  }
}

/** Every layer runs all the time and in step. Only their loudness changes. */
export class Music {
  private readonly buffers = new Map<Layer, AudioBuffer>();
  private readonly gains = new Map<Layer, GainNode>();
  private readonly tide = new Tide();
  private readonly heat = new Heat();
  private ctx!: AudioContext;
  private duck!: GainNode;
  private hush!: GainNode;
  private muffle!: BiquadFilterNode;
  private ear!: AnalyserNode;
  private heard!: Float32Array<ArrayBuffer>;
  private began = 0;
  private drummed = false;

  private bed!: GainNode;
  private menu?: AudioBuffer;
  private theme: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  private decode(name: string): Promise<AudioBuffer> {
    return new OfflineAudioContext(2, 1, RATE).decodeAudioData(unpack(files[`../assets/sounds/music/${name}.ogg`]).buffer);
  }
  /** The menu comes first, so its music is loaded apart. */
  async loadMenu(): Promise<void> { this.menu = await this.decode('menu'); }
  async load(): Promise<void> { for (const name of LAYERS) this.buffers.set(name, await this.decode(name)); }

  /** `effects` is listened to, so the music can step back for it. */
  connect(ctx: AudioContext, out: AudioNode, effects: AudioNode): void {
    this.ctx = ctx;
    this.duck = ctx.createGain(); this.hush = ctx.createGain(); this.muffle = ctx.createBiquadFilter(); this.ear = ctx.createAnalyser();
    this.muffle.type = 'lowpass'; this.muffle.frequency.value = 16000; this.muffle.Q.value = 0.5;
    this.hush.gain.value = 0;
    this.ear.fftSize = 2048;
    this.heard = new Float32Array(this.ear.fftSize);
    effects.connect(this.ear);
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.muffle.connect(this.duck).connect(this.bed).connect(this.hush).connect(out);
    // The page is not drawn while it is hidden, so `update` cannot do this. It brings the music back.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.hush.gain.setTargetAtTime(0, ctx.currentTime, 0.15); });
  }

  private start(): void {
    this.began = this.ctx.currentTime + 0.05;
    // Any of the three verses, so two games in a row do not open alike.
    const verse = Math.floor(Math.random() * (LOOP / VERSE)) * VERSE;
    for (const name of LAYERS) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = this.buffers.get(name)!;
      src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + LOOP;
      gain.gain.value = 0;
      src.connect(gain).connect(this.muffle);
      src.start(this.began, LEAD + verse);
      this.gains.set(name, gain);
    }
  }

  /** The menu's piece starts from its beginning each time, and rings out when the game begins. */
  private playTheme(on: boolean): void {
    const now = this.ctx.currentTime;
    if (on && !this.theme && this.menu) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = this.menu;
      src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + LOOP;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(THEME_GAIN, now, 0.4);
      src.connect(gain).connect(this.hush);
      src.start(now, LEAD);
      this.theme = { src, gain };
    } else if (!on && this.theme) {
      this.theme.gain.gain.cancelScheduledValues(now);
      this.theme.gain.gain.setTargetAtTime(0, now, 0.6);
      this.theme.src.stop(now + 4);
      this.theme = null;
    }
  }

  update(world: World, mood: Mood, dt: number): void {
    const now = this.ctx.currentTime, own = mood !== 'menu' && mood !== 'off';
    this.playTheme(mood === 'menu');
    this.bed.gain.setTargetAtTime(own ? 1 : 0, now, own ? 0.8 : 0.3);
    this.hush.gain.setTargetAtTime(mood === 'held' ? 0.7 : mood === 'off' ? 0 : 1, now, 0.2);
    if (this.buffers.size < LAYERS.length) return;
    if (!this.gains.size) this.start();
    // While the street is frozen, so is the music's idea of it.
    const passed = mood === 'held' ? 0 : dt, heat = this.heat.step(passed, world.kills, world.player.health);
    const want = this.tide.step(passed, mood === 'play' && !world.player.dead ? threat(world, heat) : 0);
    this.gains.get('calm')!.gain.setTargetAtTime(want.calm * MIX.calm, now, 0.5);
    this.gains.get('tension')!.gain.setTargetAtTime(want.tension * MIX.tension, now, 0.5);
    const drums = this.gains.get('fight')!.gain;
    if (this.tide.fighting !== this.drummed) {
      this.drummed = this.tide.fighting;
      // In on the first beat of a bar, out as an echo.
      const bar = this.began + Math.ceil(Math.max(0, now - this.began) / BAR) * BAR;
      drums.cancelScheduledValues(now);
      drums.setTargetAtTime(want.fight * MIX.fight, this.drummed ? bar : now, this.drummed ? 0.01 : 1.2);
    }

    this.ear.getFloatTimeDomainData(this.heard);
    let power = 0;
    for (const v of this.heard) power += v * v;
    const loud = Math.sqrt(power / this.heard.length);
    const ducked = 1 - DUCK.most * clamp01((loud - DUCK.from) / (DUCK.full - DUCK.from));
    this.duck.gain.setTargetAtTime(ducked, now, ducked < this.duck.gain.value ? 0.03 : 0.4);
    // As if heard through a wall.
    this.muffle.frequency.setTargetAtTime(mood === 'held' ? 420 : 16000, now, mood === 'held' ? 0.08 : 0.15);
  }
}
