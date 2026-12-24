import { WEAPON_ORDER, type WeaponId } from '../data/weapons';
import type { GameEvent, World } from '../sim/world';
import { inStreet, recordings, SAMPLE_RATE } from './gunfire';
import { clips, dueSounds, PUMP_AT } from './handling';
import { Street, streetClips } from './street';

/** Loudness of each gun. The SMG sits lower because its shots pile up. */
const SHOT_GAIN: Record<WeaponId, number> = { pistol: 0.5, smg: 0.38, shotgun: 0.8, rifle: 0.62 };
/** Loudness of reloads, well under the shots. */
const HANDLING_GAIN: Record<WeaponId, number> = { pistol: 0.24, smg: 0.2, shotgun: 0.27, rifle: 0.25 };

/** Guns, zombies and impacts are recordings, see gunfire.ts, handling.ts and street.ts. Every other sound is made on the fly from noise and oscillators. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  /** Guns skip the main limiter, which would flatten their punch. */
  private guns!: GainNode;
  private readonly takes: Record<WeaponId, AudioBuffer[]> = { pistol: [], smg: [], shotgun: [], rifle: [] };
  private lastTake = -1;
  private readonly handling = new Map<string, AudioBuffer>();
  private readonly heard = new Map<string, AudioBuffer[]>();
  private street: Street | null = null;
  private progress = 1;
  private pump: AudioBufferSourceNode | null = null;
  private readonly turns = new Map<string, number>();

  constructor() { void this.loadGuns(); }

  private async loadGuns(): Promise<void> {
    // Decoding needs a context, and this kind works before the first click.
    const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
    for (const [name, file] of clips()) this.handling.set(name, await decoder.decodeAudioData(file.buffer));
    for (const [kind, file] of streetClips()) {
      const buffer = await decoder.decodeAudioData(file.buffer);
      this.heard.set(kind, [...(this.heard.get(kind) ?? []), buffer]);
    }
    for (const id of WEAPON_ORDER) {
      for (const [take, file] of recordings(id).entries()) {
        const ears = inStreet((await decoder.decodeAudioData(file.buffer)).getChannelData(0), id, take);
        const buffer = decoder.createBuffer(2, ears[0].length, SAMPLE_RATE);
        ears.forEach((ear, i) => buffer.getChannelData(i).set(ear));
        this.takes[id].push(buffer);
        // Let a frame through, so the title screen never stalls.
        await new Promise((done) => setTimeout(done));
      }
    }
  }

  /** Browsers keep sound off until the first click or key press. */
  get waiting(): boolean { return this.ctx?.state !== 'running'; }

  unlock(): void {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.out = ctx.createGain();
      this.out.gain.value = 0.5;
      const limiter = ctx.createDynamicsCompressor();
      this.out.connect(limiter).connect(ctx.destination);
      this.guns = ctx.createGain();
      const ceiling = ctx.createDynamicsCompressor();
      ceiling.threshold.value = -5; ceiling.knee.value = 4; ceiling.ratio.value = 20; ceiling.attack.value = 0.001; ceiling.release.value = 0.09;
      this.guns.connect(ceiling).connect(ctx.destination);
      this.street = new Street(ctx, this.guns, this.heard);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.wind();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private env(gain: number, length: number, delay = 0): [GainNode, number] {
    const ctx = this.ctx!, g = ctx.createGain(), t = ctx.currentTime + delay;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    g.connect(this.out);
    return [g, t];
  }

  private burst(freq: number, gain: number, length: number, type: BiquadFilterType = 'lowpass', delay = 0): void {
    if (this.waiting) return;
    const ctx = this.ctx!, [g, t] = this.env(gain, length, delay);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    src.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), t + length);
    src.connect(f).connect(g);
    src.start(t, Math.random()); src.stop(t + length);
  }

  private tone(from: number, to: number, gain: number, length: number, type: OscillatorType = 'square', delay = 0, lowpass = 0): void {
    if (this.waiting) return;
    const ctx = this.ctx!, [g, t] = this.env(gain, length, delay), o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    if (lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = lowpass; f.Q.value = 6;
      o.connect(f).connect(g);
    } else o.connect(g);
    o.start(t); o.stop(t + length);
  }

  private wind(): void {
    const ctx = this.ctx!, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = 1.4; g.gain.value = 0.07;
    lfo.frequency.value = 0.09; depth.gain.value = 130;
    lfo.connect(depth).connect(f.frequency);
    src.connect(f).connect(g).connect(this.out);
    src.start(); lfo.start();
  }

  /** Plays one hand on the gun: a magazine, a shell, a slide. Clips numbered from 1 take turns. */
  private handle(name: string, delay = 0): AudioBufferSourceNode | null {
    const turn = (this.turns.get(name) ?? 0) + 1, next = this.handling.has(name + (turn + 1)) ? turn : 0;
    const buffer = this.handling.get(name) ?? this.handling.get(name + turn);
    this.turns.set(name, next);
    if (this.waiting || !buffer) return null;
    const ctx = this.ctx!, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    g.gain.value = HANDLING_GAIN[name.split('-')[0] as WeaponId];
    src.connect(g).connect(this.guns);
    src.start(ctx.currentTime + delay);
    return src;
  }

  /** Call every frame. `progress` runs from 0 to 1 over a reload and is 1 otherwise, so a pause or a weapon swap also stops the sound. */
  reload(id: WeaponId, progress: number): void {
    for (const name of dueSounds(id, this.progress, progress)) this.handle(name);
    this.progress = progress;
  }

  /** A shotgun is pumped once its last shell is in. */
  reloaded(id: WeaponId): void { if (id === 'shotgun') this.pump = this.handle('shotgun-pump', 0.12); }

  /** The gun in hand changed, so its pump will not be heard. */
  swap(): void { this.pump?.stop(); this.pump = null; this.click(); }

  /** `fireRate` is how much faster than normal the gun is firing. */
  shot(id: WeaponId, fireRate = 1): void {
    const takes = this.takes[id];
    if (this.waiting || !takes.length) return;
    // Any take but the last one, at a slightly different speed.
    let take = Math.floor(Math.random() * takes.length);
    if (take === this.lastTake) take = (take + 1) % takes.length;
    this.lastTake = take;
    const ctx = this.ctx!, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = takes[take];
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    g.gain.value = SHOT_GAIN[id] * (0.93 + Math.random() * 0.07);
    src.connect(g).connect(this.guns);
    src.start();
    this.pump?.stop();
    this.pump = id === 'shotgun' ? this.handle('shotgun-pump', PUMP_AT / fireRate) : null;
  }

  click(): void { this.burst(3000, 0.2, 0.04, 'highpass'); }
  /** Zombies, and whatever the bullets hit. Call every frame of play. */
  streets(world: World, events: readonly GameEvent[], dt: number): void { if (!this.waiting) this.street?.update(world, events, dt); }
  /** A new game began. */
  clear(): void { this.street?.clear(); }

  swing(): void { this.burst(900, 0.09, 0.2, 'bandpass'); }
  /** The blow itself comes from the street. This is the thud felt by the player. */
  hurt(): void { this.tone(95, 45, 0.5, 0.2, 'sine'); this.burst(500, 0.3, 0.15); }
  pickup(): void { this.tone(520, 540, 0.12, 0.09); this.tone(780, 800, 0.12, 0.14, 'square', 0.08); }
  levelUp(): void { [392, 494, 587, 784].forEach((f, i) => this.tone(f, f, 0.16, 0.35, 'triangle', i * 0.09)); }
  cardMove(): void { this.tone(620, 600, 0.07, 0.05, 'triangle'); }
  cardPick(): void { [523, 784, 1047].forEach((f, i) => this.tone(f, f, 0.14, 0.22, 'triangle', i * 0.06)); }
  explosion(): void { this.burst(900, 0.9, 0.5); this.tone(110, 32, 0.7, 0.45, 'sine'); }
  shove(): void { this.burst(420, 0.35, 0.22, 'bandpass'); }
  death(): void { this.tone(220, 40, 0.4, 1.6, 'sawtooth', 0, 500); }
}
