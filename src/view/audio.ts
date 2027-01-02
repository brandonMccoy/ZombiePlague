import { DEFAULTS, loudness, type Settings } from '../data/settings';
import type { ItemId, PickupKind } from '../data/pickups';
import { WEAPON_ORDER, type WeaponId } from '../data/weapons';
import type { GameEvent, World } from '../sim/world';
import { open } from '../assets/packs';
import { inStreet, recordings, SAMPLE_RATE } from './gunfire';
import { Music, type Mood } from './music';
import { clips, dueSounds, PUMP_AT } from './handling';
import { Place } from './spatial';
import { Street, streetClips } from './street';
import type { Footfall } from './stalk';

/** Loudness of each gun. The SMG sits lower because its shots pile up. */
const SHOT_GAIN: Record<WeaponId, number> = { pistol: 0.5, smg: 0.38, shotgun: 0.8, rifle: 0.62, minigun: 0.6, flamethrower: 0, chainsaw: 0 };
/** Loudness of reloads, well under the shots. */
const HANDLING_GAIN: Record<WeaponId, number> = { pistol: 0.24, smg: 0.2, shotgun: 0.27, rifle: 0.25, minigun: 0.25, flamethrower: 0.25, chainsaw: 0.3 };

type Effect = 'empty' | 'draw' | ItemId | 'ammo' | 'hurt' | 'death' | 'level' | 'laststand' | 'heart' | 'move' | 'pick';
const EFFECT_GAIN: Record<Effect, number> = {
  empty: 0.22, draw: 0.16, medkit: 0.24, armor: 0.2, ammo: 0.24, hurt: 0.26, death: 0.32, level: 0.32, laststand: 0.4, heart: 0.5, move: 0.09, pick: 0.2,
};
/** Heard when a gun is picked up. */
const RACK: Record<WeaponId, string> = { pistol: 'pistol-slide', smg: 'smg-bolt', shotgun: 'shotgun-pump', rifle: 'rifle-bolt', minigun: 'rifle-bolt', flamethrower: 'rifle-in', chainsaw: 'chainsaw-start' };
/** Loudness of the motor that turns the barrels, and of a minigun firing. */
const MOTOR_GAIN = 0.42, ROAR_GAIN = 0.62;
/** Loudness of the flamethrower as it burns, and as it catches. */
const JET_GAIN = 0.5, LIGHT_GAIN = 0.5;
/** Loudness of the chainsaw: turning over, revving in the air, and in something. */
const SAW_GAIN = { idle: 0.2, rev: 0.36, cut: 0.5 };

/** Folders of sounds that every level needs. */
const EVERYWHERE = ['street', 'brute', 'effects', 'bloater', 'matron', 'dog', 'beasts', 'throw', 'player', 'electric'];

/** The test of directions: where the zombie stands each time, and seconds from one groan to the next. */
const TEST = { gap: 1.5, spots: [{ name: 'In front', dx: 0, dz: -3 }, { name: 'Right', dx: 3, dz: 0 }, { name: 'Behind', dx: 0, dz: 3 }, { name: 'Left', dx: -3, dz: 0 }] };

/** Every sound is a recording. See gunfire.ts and handling.ts for guns, street.ts for zombies and whatever happens out in the street. */
export class Sound {
  private ctx: AudioContext | null = null;
  /** The levels from the settings menu. */
  private levels!: { master: GainNode; sfx: GainNode; music: GainNode };
  private settings: Settings = DEFAULTS;
  private testing: AudioBufferSourceNode[] = [];
  private testAt = -99;
  /** Every sound effect meets here, under a limiter fast enough to leave the guns their punch. */
  private guns!: GainNode;
  private readonly takes: Record<WeaponId, AudioBuffer[]> = { pistol: [], smg: [], shotgun: [], rifle: [], minigun: [], flamethrower: [], chainsaw: [] };
  private lastTake = -1;
  private readonly handling = new Map<string, AudioBuffer>();
  private readonly heard = new Map<string, AudioBuffer[]>();
  private street: Street | null = null;
  private readonly score = new Music();
  private blowing = false;
  private grunt: AudioBufferSourceNode | null = null;
  private lastGrunt = -9;
  private progress = 1;
  private pump: AudioBufferSourceNode | null = null;
  /** A minigun fires too fast to play shot by shot. This loop runs from its first round to its last. */
  private roar: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** A flamethrower burning, and when it last gave fuel. */
  private jet: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private jetAt = 0;
  /** The chainsaw's three loops, all running at once for as long as it is in hand. */
  private saw: Record<keyof typeof SAW_GAIN, { src: AudioBufferSourceNode; gain: GainNode }> | null = null;
  private motor: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private readonly turns = new Map<string, number>();

  constructor() { void this.loadGuns(); }

  private async loadGuns(): Promise<void> {
    await this.score.loadMenu();
    // Decoding needs a context, and this kind works before the first click.
    const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
    await this.gather([]);
    // The first click may already have come.
    this.wind();
    for (const [name, file] of clips()) this.handling.set(name, await decoder.decodeAudioData((await open(file)).buffer));
    for (const id of WEAPON_ORDER) {
      for (const [take, file] of recordings(id).entries()) {
        const ears = inStreet((await decoder.decodeAudioData((await open(file)).buffer)).getChannelData(0), id, take);
        const buffer = decoder.createBuffer(2, ears[0].length, SAMPLE_RATE);
        ears.forEach((ear, i) => buffer.getChannelData(i).set(ear));
        this.takes[id].push(buffer);
        // Let a frame through, so the title screen never stalls.
        await new Promise((done) => setTimeout(done));
      }
    }
    await this.score.load();
  }

  /** The folders of sounds that are ready. */
  private readonly here = new Set<string>();
  /** Reads the sounds that a level needs besides those of every street, and forgets those of the last one. */
  async gather(folders: readonly string[]): Promise<void> {
    const wanted = new Set([...EVERYWHERE, ...folders]), clips = streetClips(), decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
    for (const [kind, , folder] of clips) if (this.here.has(folder) && !wanted.has(folder)) this.heard.delete(kind);
    for (const folder of this.here) if (!wanted.has(folder)) this.here.delete(folder);
    await Promise.all([...wanted].filter((f) => !this.here.has(f)).map(async (folder) => {
      this.here.add(folder);
      try {
        const takes = await Promise.all(clips.filter(([, , f]) => f === folder).map(async ([kind, note]) => [kind, await decoder.decodeAudioData((await open(note)).buffer)] as const));
        for (const [kind, buffer] of takes) this.heard.set(kind, [...(this.heard.get(kind) ?? []), buffer]);
      } catch (error) { this.here.delete(folder); throw error; }
    }));
  }

  /** Browsers keep sound off until the first click or key press. */
  get waiting(): boolean { return this.ctx?.state !== 'running'; }

  /** Where the splash screen plays, behind the player's own levels. Null while the browser keeps sound off. */
  get outputs(): { ctx: AudioContext; sfx: AudioNode; music: AudioNode } | null {
    return this.ctx && !this.waiting ? { ctx: this.ctx, sfx: this.levels.sfx, music: this.levels.music } : null;
  }

  unlock(): void {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.guns = ctx.createGain();
      const ceiling = ctx.createDynamicsCompressor();
      ceiling.threshold.value = -5; ceiling.knee.value = 4; ceiling.ratio.value = 20; ceiling.attack.value = 0.001; ceiling.release.value = 0.09;
      this.levels = { master: ctx.createGain(), sfx: ctx.createGain(), music: ctx.createGain() };
      const { master, sfx, music } = this.levels;
      this.guns.connect(ceiling).connect(sfx).connect(master).connect(ctx.destination);
      music.connect(master);
      for (const key of ['master', 'sfx', 'music'] as const) this.levels[key].gain.value = loudness(this.settings[key]);
      // The browser fetches its model of a head when the first of these is made, and is silent until then.
      ctx.createPanner().panningModel = 'HRTF';
      this.street = new Street(ctx, this.guns, this.heard, () => this.settings.output);
      this.wind();
      this.score.connect(ctx, music, sfx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Call at the start and whenever a setting changes. */
  apply(settings: Settings): void {
    this.settings = { ...settings };
    if (!this.ctx) return;
    for (const key of ['master', 'sfx', 'music'] as const) this.levels[key].gain.setTargetAtTime(loudness(settings[key]), this.ctx.currentTime, 0.015);
  }

  /** One zombie groans from each side in turn, the same way every time so only the direction differs. */
  test(): void {
    this.endTest();
    const ctx = this.ctx, buffer = this.heard.get('alert')?.[0];
    if (!ctx || this.waiting || !buffer) return;
    this.testAt = ctx.currentTime;
    this.testing = TEST.spots.map(({ dx, dz }, i) => {
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = buffer; gain.gain.value = 0.5;
      src.connect(gain).connect(new Place(ctx, this.guns, this.settings.output, dx, dz).input);
      src.start(ctx.currentTime + i * TEST.gap, 0, TEST.gap - 0.1);
      return src;
    });
  }
  endTest(): void { for (const src of this.testing.splice(0)) src.stop(); this.testAt = -99; }
  /** Where the test zombie is right now, or nothing when no test runs. */
  get testSpot(): string { return TEST.spots[Math.floor(((this.ctx?.currentTime ?? 0) - this.testAt) / TEST.gap)]?.name ?? ''; }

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
  private play(kind: Effect, delay = 0, speed = 1): AudioBufferSourceNode | null {
    const takes = this.heard.get(kind);
    if (this.waiting || !takes) return null;
    // Any take but the last one.
    let take = Math.floor(Math.random() * takes.length);
    if (take === this.turns.get(kind)) take = (take + 1) % takes.length;
    this.turns.set(kind, take);
    const ctx = this.ctx!, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = takes[take];
    src.playbackRate.value = (kind === 'heart' ? 1.4 : 1) * speed * (0.97 + Math.random() * 0.06);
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

  swapThrowable(): void { this.play('move'); }

  private loop(name: string): { src: AudioBufferSourceNode; gain: GainNode } | null {
    const ctx = this.ctx!, buffer = this.handling.get(name);
    if (!buffer) return null;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer; src.loop = true; gain.gain.value = 0;
    src.connect(gain).connect(this.guns);
    src.start();
    return { src, gain };
  }

  /** `fireRate` is how much faster than normal the gun is firing. */
  shot(id: WeaponId, fireRate = 1): void {
    if (id === 'flamethrower') { this.burn(); return; }
    if (id !== 'minigun') { this.single(id, fireRate); return; }
    if (this.waiting) return;
    if (!this.roar && (this.roar = this.loop('minigun-fire'))) this.roar.gain.gain.setTargetAtTime(ROAR_GAIN, this.ctx!.currentTime, 0.008);
    if (this.roar) this.roar.src.playbackRate.value = Math.min(1.35, fireRate ** 0.5);
  }

  private burn(): void {
    if (this.waiting) return;
    const now = this.jetAt = this.ctx!.currentTime;
    if (this.jet || !(this.jet = this.loop('flamethrower-fire'))) return;
    this.jet.gain.gain.setTargetAtTime(JET_GAIN, now, 0.05);
    const whoosh = this.handling.get('flamethrower-light');
    if (!whoosh) return;
    const src = this.ctx!.createBufferSource(), gain = this.ctx!.createGain();
    src.buffer = whoosh; gain.gain.value = LIGHT_GAIN;
    src.connect(gain).connect(this.guns);
    src.start();
  }

  private single(id: WeaponId, fireRate = 1): void {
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

  /** Call every frame. Lets go of whatever stopped firing. One loop is the motor winding up, running and winding down, by pitch and loudness. */
  spin(level: number): void {
    if (this.waiting) return;
    const ctx = this.ctx!;
    // Longer than the gap between two rounds of fuel, even when frames are slow.
    if (this.jet && ctx.currentTime - this.jetAt > 0.15) {
      this.jet.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.09);
      this.jet.src.stop(ctx.currentTime + 0.6);
      this.jet = null;
    }
    if (this.roar && level < 1) {
      this.roar.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
      this.roar.src.stop(ctx.currentTime + 0.1);
      this.roar = null;
      // The last rounds, and the street answering them.
      this.single('minigun');
    }
    if (!this.motor) {
      if (!level || !(this.motor = this.loop('minigun-spin'))) return;
      this.motor.src.playbackRate.value = 0.2;
    }
    this.motor.src.playbackRate.setTargetAtTime(0.2 + 0.8 * level, ctx.currentTime, 0.03);
    this.motor.gain.gain.setTargetAtTime(MOTOR_GAIN * Math.min(1, level * 2.2), ctx.currentTime, 0.03);
    if (!level) { this.motor.src.stop(ctx.currentTime + 0.25); this.motor = null; }
  }

  /** Call every frame, with null while the chainsaw is not running. `rev` is 0 to 1. */
  chainsaw(now: { rev: number; bites: boolean } | null): void {
    if (this.waiting) return;
    const t = this.ctx!.currentTime;
    if (!now) {
      if (this.saw) for (const { src, gain } of Object.values(this.saw)) { gain.gain.setTargetAtTime(0, t, 0.05); src.stop(t + 0.4); }
      this.saw = null; return;
    }
    if (!this.saw) {
      const idle = this.loop('chainsaw-idle'), rev = this.loop('chainsaw-rev'), cut = this.loop('chainsaw-cut');
      if (!idle || !rev || !cut) return;
      this.saw = { idle, rev, cut };
    }
    const { idle, rev, cut } = this.saw, k = now.rev, bite = now.bites ? 1 : 0;
    // It labours in wood and bone, and screams in the air.
    idle.gain.gain.setTargetAtTime(SAW_GAIN.idle * (1 - k), t, 0.05); idle.src.playbackRate.setTargetAtTime(1 + k * 0.7, t, 0.04);
    rev.gain.gain.setTargetAtTime(SAW_GAIN.rev * k * (1 - bite * 0.65), t, 0.04); rev.src.playbackRate.setTargetAtTime(0.55 + k * 0.45 - bite * 0.12, t, 0.05);
    cut.gain.gain.setTargetAtTime(SAW_GAIN.cut * k * bite, t, bite ? 0.02 : 0.08); cut.src.playbackRate.setTargetAtTime(0.75 + k * 0.25, t, 0.05);
  }

  /** Call every frame, on every screen. */
  music(world: World, mood: Mood, dt: number): void { if (!this.waiting) this.score.update(world, mood, dt); }

  click(): void { this.play('empty'); }
  /** Zombies, and whatever the bullets hit. Call every frame of play. */
  streets(world: World, events: readonly GameEvent[], dt: number, steps: readonly Footfall[] = []): void { if (!this.waiting) { this.street?.update(world, events, dt); this.street?.treads(steps, dt); } }
  /** A new game began. */
  clear(): void { this.street?.clear(); }

  /** The blow itself comes from the street. */
  hurt(slow = false): void {
    // Acid and ailments hurt twice a second, too often to grunt each time.
    const now = this.ctx?.currentTime ?? 0;
    if (slow && now - this.lastGrunt < 1.4) return;
    this.lastGrunt = now;
    this.grunt = this.play('hurt', 0.04);
  }
  death(): void { this.grunt?.stop(); this.play('death'); this.play('laststand', 0.5); }
  /** Everything but the player slows down. */
  bulletTime(): void { this.play('laststand', 0, 0.6); this.play('heart', 0.25, 0.8); }
  lastStand(): void { this.play('laststand'); this.play('heart', 0.4); }

  pickup(kind: PickupKind): void {
    if ('item' in kind) this.play(kind.item);
    else if ('ammo' in kind) this.play('ammo');
    else if ('throwable' in kind) { this.play('draw'); this.play('ammo'); }
    else { this.play('draw'); this.handle(RACK[kind.weapon], 0.14); }
  }

  /** A wave begins. */
  wave(): void { this.play('laststand'); }
  levelUp(): void { this.play('level'); }
  cardMove(): void { this.play('move'); }
  cardPick(): void { this.play('pick'); }
}
