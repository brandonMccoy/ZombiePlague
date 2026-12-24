import type { ItemId, PickupKind } from '../data/pickups';
import { WEAPON_ORDER, type WeaponId } from '../data/weapons';
import type { GameEvent, World } from '../sim/world';
import { inStreet, recordings, SAMPLE_RATE } from './gunfire';
import { clips, dueSounds, PUMP_AT } from './handling';
import { Street, streetClips } from './street';

/** Loudness of each gun. The SMG sits lower because its shots pile up. */
const SHOT_GAIN: Record<WeaponId, number> = { pistol: 0.5, smg: 0.38, shotgun: 0.8, rifle: 0.62 };
/** Loudness of reloads, well under the shots. */
const HANDLING_GAIN: Record<WeaponId, number> = { pistol: 0.24, smg: 0.2, shotgun: 0.27, rifle: 0.25 };

type Effect = 'empty' | 'draw' | ItemId | 'hurt' | 'death' | 'level' | 'laststand' | 'heart' | 'move' | 'pick';
const EFFECT_GAIN: Record<Effect, number> = {
  empty: 0.22, draw: 0.16, medkit: 0.24, armor: 0.2, ammo: 0.24, hurt: 0.26, death: 0.32, level: 0.32, laststand: 0.4, heart: 0.5, move: 0.09, pick: 0.2,
};
/** Heard when a gun is picked up. */
const RACK: Record<WeaponId, string> = { pistol: 'pistol-slide', smg: 'smg-bolt', shotgun: 'shotgun-pump', rifle: 'rifle-bolt' };

/** Every sound is a recording. See gunfire.ts and handling.ts for guns, street.ts for zombies and whatever happens out in the street. */
export class Sound {
  private ctx: AudioContext | null = null;
  /** Everything meets here, under a limiter fast enough to leave the guns their punch. */
  private guns!: GainNode;
  private readonly takes: Record<WeaponId, AudioBuffer[]> = { pistol: [], smg: [], shotgun: [], rifle: [] };
  private lastTake = -1;
  private readonly handling = new Map<string, AudioBuffer>();
  private readonly heard = new Map<string, AudioBuffer[]>();
  private street: Street | null = null;
  private blowing = false;
  private grunt: AudioBufferSourceNode | null = null;
  private lastGrunt = -9;
  private progress = 1;
  private pump: AudioBufferSourceNode | null = null;
  private readonly turns = new Map<string, number>();

  constructor() { void this.loadGuns(); }

  private async loadGuns(): Promise<void> {
    // Decoding needs a context, and this kind works before the first click.
    const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
    for (const [kind, file] of streetClips()) {
      const buffer = await decoder.decodeAudioData(file.buffer);
      this.heard.set(kind, [...(this.heard.get(kind) ?? []), buffer]);
    }
    // The first click may already have come.
    this.wind();
    for (const [name, file] of clips()) this.handling.set(name, await decoder.decodeAudioData(file.buffer));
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
      this.guns = ctx.createGain();
      const ceiling = ctx.createDynamicsCompressor();
      ceiling.threshold.value = -5; ceiling.knee.value = 4; ceiling.ratio.value = 20; ceiling.attack.value = 0.001; ceiling.release.value = 0.09;
      this.guns.connect(ceiling).connect(ctx.destination);
      this.street = new Street(ctx, this.guns, this.heard);
      this.wind();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Loops without a seam, see art/effects.py. */
  private wind(): void {
    const ctx = this.ctx, buffer = this.heard.get('wind')?.[0];
    if (!ctx || !buffer || this.blowing) return;
    this.blowing = true;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer; src.loop = true; g.gain.value = 0.12;
    src.connect(g).connect(this.guns);
    src.start();
  }

  /** A sound at the player or in a menu. Things out in the street go through `Street`. */
  private play(kind: Effect, delay = 0): AudioBufferSourceNode | null {
    const takes = this.heard.get(kind);
    if (this.waiting || !takes) return null;
    // Any take but the last one.
    let take = Math.floor(Math.random() * takes.length);
    if (take === this.turns.get(kind)) take = (take + 1) % takes.length;
    this.turns.set(kind, take);
    const ctx = this.ctx!, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = takes[take];
    src.playbackRate.value = (kind === 'heart' ? 1.4 : 1) * (0.97 + Math.random() * 0.06);
    g.gain.value = EFFECT_GAIN[kind];
    src.connect(g).connect(this.guns);
    src.start(ctx.currentTime + delay);
    return src;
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
  swap(): void { this.pump?.stop(); this.pump = null; this.play('draw'); }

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

  click(): void { this.play('empty'); }
  /** Zombies, and whatever the bullets hit. Call every frame of play. */
  streets(world: World, events: readonly GameEvent[], dt: number): void { if (!this.waiting) this.street?.update(world, events, dt); }
  /** A new game began. */
  clear(): void { this.street?.clear(); }

  /** The blow itself comes from the street. */
  hurt(acid = false): void {
    // Acid hurts twice a second, too often to grunt each time.
    const now = this.ctx?.currentTime ?? 0;
    if (acid && now - this.lastGrunt < 1.4) return;
    this.lastGrunt = now;
    this.grunt = this.play('hurt', 0.04);
  }
  death(): void { this.grunt?.stop(); this.play('death'); this.play('laststand', 0.5); }
  lastStand(): void { this.play('laststand'); this.play('heart', 0.4); }

  pickup(kind: PickupKind): void {
    if ('item' in kind) this.play(kind.item);
    else { this.play('draw'); this.handle(RACK[kind.weapon], 0.14); }
  }

  levelUp(): void { this.play('level'); }
  cardMove(): void { this.play('move'); }
  cardPick(): void { this.play('pick'); }
}
