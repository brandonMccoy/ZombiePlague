import type { Surface } from '../data/props';
import { ZOMBIES, type ZombieDef, type ZombieId } from '../data/zombies';
import type { GameEvent, World } from '../sim/world';
import { unpack } from './gunfire';
import { heardFrom, Horde, PITCH, VOICES, type Voice } from './horde';

/** Recordings cut by art/street.py, art/effects.py, art/bloater.py and art/matron.py. */
const files = import.meta.glob<string>('../assets/sounds/{street,effects,bloater,matron}/*.ogg', { query: '?inline', import: 'default', eager: true });

export type Impact = 'flesh' | 'gore' | 'fall' | 'metal' | 'pole' | 'wood' | 'brick' | 'ricochet' | 'glass' | 'swing' | 'shove' | 'explosion' | 'gurgle' | 'burst' | 'sizzle' | 'scorch' | 'gush' | 'tear';
const IMPACT_GAIN: Record<Impact, number> = {
  flesh: 0.34, gore: 0.26, fall: 0.3, metal: 0.26, pole: 0.22, wood: 0.34, brick: 0.34, ricochet: 0.16, glass: 0.14,
  swing: 0.12, shove: 0.35, explosion: 0.75,
  gurgle: 0.34, burst: 0.62, sizzle: 0.24, scorch: 0.2, gush: 0.6, tear: 0.42,
};

/** Kind and file of every take, such as `roam` for roam3.ogg. */
export const streetClips = (): [string, Uint8Array<ArrayBuffer>][] =>
  Object.entries(files).map(([path, packed]) => [path.slice(path.lastIndexOf('/') + 1).replace(/\d+\.ogg$/, ''), unpack(packed)]);

/** What a bullet striking this sounds like. Cars and shop fronts now and then lose some glass. */
export const HITS: Record<Surface, { impact: Impact; ricochet: number; glass: number }> = {
  brick: { impact: 'brick', ricochet: 0.12, glass: 0.04 },
  car: { impact: 'metal', ricochet: 0.12, glass: 0.12 },
  metal: { impact: 'metal', ricochet: 0.2, glass: 0 },
  pole: { impact: 'pole', ricochet: 0.35, glass: 0 },
  wood: { impact: 'wood', ricochet: 0, glass: 0 },
};

/** Metres a bullet covers per second, slow enough to tell the hit from the shot. */
const BULLET = 280;
/** Most hits of one sort from a single trigger pull. A shotgun has eight pellets. */
const MAX_HITS = 3;
/** Seconds until a dying zombie reaches the ground. */
const FALL = 0.27;
/** A push this strong tears the body open. The shotgun and explosions manage it. */
const TEARS = 4.5;

/** Crawlers have cries of their own. */
const CRAWLER_VOICES: Record<Voice, string> = {
  roam: 'crawler-chase', chase: 'crawler-chase', alert: 'crawler-chase', pain: 'crawler-chase', attack: 'crawler-attack', die: 'crawler-die',
};

interface Playing { source: AudioBufferSourceNode; gain: GainNode; length: number }

/** Plays the zombies and everything bullets hit, each from where it happens. */
export class Street {
  private readonly horde = new Horde();
  private readonly voices = new Map<number, Playing>();
  private readonly turns = new Map<string, number>();
  private lastRicochet = -9;
  private lastGlass = -9;

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly takes: ReadonlyMap<string, AudioBuffer[]>) {}

  /** Call once per frame of play, with what just happened. */
  update(world: World, events: readonly GameEvent[], dt: number): void {
    const ear = world.player, find = (id: number) => world.zombies.find((z) => z.id === id);
    let wounds = 0, blasts = 0;
    for (const e of events) {
      switch (e.type) {
        case 'shot': this.hits(e, ear); break;
        case 'zombieHit': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if (e.bullet && wounds < MAX_HITS) this.impact('flesh', dx, dz, Math.hypot(dx, dz) / BULLET + wounds++ * 0.014);
          const z = find(e.id);
          if (z && Math.random() < 0.55) this.voice(z.id, z.kind, 'pain', dx, dz);
          break;
        }
        case 'zombieDied': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if ((ZOMBIES[e.kind] as ZombieDef).bursts) break; // Heard as a burst.
          this.voice(e.id, e.kind, 'die', dx, dz);
          if (e.push > TEARS || Math.random() < 0.2) this.impact('gore', dx, dz, 0.03);
          if (e.kind === 'crawler') this.impact('flesh', dx, dz, 0.05, 1.3);
          else this.impact('fall', dx, dz, FALL, e.kind === 'brute' ? 0.8 : 1);
          break;
        }
        case 'zombieAlert':
        case 'zombieSwing': {
          const z = find(e.id);
          if (z && e.type === 'zombieSwing' && (ZOMBIES[z.kind] as ZombieDef).bursts) {
            this.voice(z.id, z.kind, 'attack', z.x - ear.x, z.z - ear.z);
            this.impact('gurgle', z.x - ear.x, z.z - ear.z, 0);
            break;
          }
          if (z) this.voice(z.id, z.kind, e.type === 'zombieAlert' ? 'alert' : 'attack', z.x - ear.x, z.z - ear.z);
          if (z && e.type === 'zombieSwing') this.impact('swing', z.x - ear.x, z.z - ear.z, ZOMBIES[z.kind].windup * 0.6);
          break;
        }
        // One kill can set off a chain, so the blasts follow each other.
        case 'explosion': if (blasts < 3) this.impact('explosion', e.x - ear.x, e.z - ear.z, blasts++ * 0.09); break;
        case 'burst': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          this.hush(e.id);
          this.impact('burst', dx, dz, 0);
          this.impact('gore', dx, dz, 0.05, 0.8);
          if (e.kind === 'matron') { this.impact('tear', dx, dz, 0); this.impact('gush', dx, dz, 0.04); }
          else this.impact('sizzle', dx, dz, 0.15);
          break;
        }
        case 'shove': this.impact('shove', 0, 0, 0); break;
        case 'playerHurt':
          if (e.acid) { this.impact('scorch', 0, 0, 0); break; }
          this.impact('flesh', 0, 0, 0, 0.85); this.impact('gore', 0, 0, 0.02, 1.15); break;
      }
    }
    const cry = this.horde.step(dt, world.zombies, ear), z = cry && find(cry.id);
    if (cry && z) this.voice(z.id, z.kind, cry.voice, z.x - ear.x, z.z - ear.z);
  }

  /** For a new game. */
  clear(): void {
    for (const id of [...this.voices.keys()]) this.hush(id);
    this.horde.clear();
  }

  private hits(shot: Extract<GameEvent, { type: 'shot' }>, ear: { x: number; z: number }): void {
    const now = this.ctx.currentTime;
    let count = 0;
    for (const ray of shot.rays) {
      if (!ray.surface || count >= MAX_HITS) continue;
      const dx = shot.x + Math.sin(ray.heading) * ray.length - ear.x, dz = shot.z + Math.cos(ray.heading) * ray.length - ear.z;
      const { impact, ricochet, glass } = HITS[ray.surface], delay = ray.length / BULLET + count++ * 0.014;
      this.impact(impact, dx, dz, delay);
      if (Math.random() < ricochet && now - this.lastRicochet > 0.7) { this.lastRicochet = now; this.impact('ricochet', dx, dz, delay + 0.01); }
      if (Math.random() < glass && now - this.lastGlass > 4) { this.lastGlass = now; this.impact('glass', dx, dz, delay + 0.02); }
    }
  }

  private impact(kind: Impact, dx: number, dz: number, delay: number, speed = 1): void {
    this.play(kind, IMPACT_GAIN[kind], speed * (0.92 + Math.random() * 0.16), dx, dz, delay);
  }

  private voice(id: number, kind: ZombieId, voice: Voice, dx: number, dz: number): void {
    const cut = this.horde.ask(id, voice);
    if (!cut) return;
    // Every zombie keeps its own pitch for life.
    const own = 0.93 + ((id * 0.618034) % 1) * 0.14;
    const playing = this.play(kind === 'crawler' ? CRAWLER_VOICES[voice] : voice, VOICES[voice].gain, PITCH[kind] * own * (0.98 + Math.random() * 0.04), dx, dz, 0);
    if (!playing) return;
    cut.forEach((other) => this.hush(other));
    this.horde.speak(id, voice, playing.length, cut);
    this.voices.set(id, playing);
    playing.source.addEventListener('ended', () => { if (this.voices.get(id) === playing) this.voices.delete(id); });
  }

  /** Fades a voice out fast, without a click. */
  private hush(id: number): void {
    const playing = this.voices.get(id), now = this.ctx.currentTime;
    if (!playing) return;
    playing.gain.gain.setTargetAtTime(0, now, 0.02);
    playing.source.stop(now + 0.12);
    this.voices.delete(id);
  }

  private play(kind: string, loudness: number, speed: number, dx: number, dz: number, delay: number): Playing | null {
    const takes = this.takes.get(kind);
    if (!takes?.length) return null;
    // Any take but the last one.
    let take = Math.floor(Math.random() * takes.length);
    if (take === this.turns.get(kind)) take = (take + 1) % takes.length;
    this.turns.set(kind, take);
    const { ctx } = this, heard = heardFrom(dx, dz);
    const source = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    source.buffer = takes[take];
    source.playbackRate.value = speed;
    dull.type = 'lowpass'; dull.frequency.value = heard.hz;
    gain.gain.value = loudness * heard.gain * (0.85 + Math.random() * 0.3);
    pan.pan.value = heard.pan;
    source.connect(dull).connect(gain).connect(pan).connect(this.out);
    source.start(ctx.currentTime + delay);
    return { source, gain, length: takes[take].duration / speed };
  }
}
