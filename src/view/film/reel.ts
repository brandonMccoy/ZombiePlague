import type * as THREE from 'three';
import { crowsReady } from '../../assets/crows';
import { heliReady } from '../../assets/helicopter';
import { ESCAPE_BEATS } from '../../data/escape';
import { BEATS } from '../../data/rescue';
import { canvasReady } from '../../assets/canvas';
import { Escape, hasEscape } from './escape/escape';
import { open } from '../../assets/packs';
import { Scout } from '../rehearsal';
import { hasRescue, Rescue } from './rescue';
import type { Film, FilmStage } from './stage';

export { hasEscape, hasRescue };

/** One film: it is told what time it is and draws that moment. */
export interface Movie { /** Makes one that was shown before ready to be shown again. Without this a new one is built for each showing. */ again?(): void; /** Sets every shot up in turn without drawing it. */ looks(): Iterable<{ scene: THREE.Scene; camera: THREE.Camera }>; rehearse(): Iterable<void>; to(t: number, dt?: number): void; show(): void; stop(): void }
export type Title = 'rescue' | 'escape';
/** `black` is when the picture goes for good. */
const TITLES: Record<Title, { black: number; sfx: string; score: string; make(on: FilmStage): Movie }> = {
  rescue: { black: BEATS.black, sfx: 'rescue/rescue-film', score: 'rescue-score', make: (on) => new Rescue(on) },
  escape: { black: ESCAPE_BEATS.black, sfx: 'escape/escape-film', score: 'tent-score', make: (on) => new Escape(on) },
};

const effects = import.meta.glob<string>(['../../assets/sounds/rescue/*.ogg', '../../assets/sounds/escape/escape-film.ogg'], { query: '?url&pack', import: 'default', eager: true });
const scores = import.meta.glob<string>(['../../assets/sounds/music/rescue-*.ogg', '../../assets/sounds/music/tent-score.ogg'], { query: '?url&pack', import: 'default', eager: true });

export interface Speakers { ctx: AudioContext; sfx: AudioNode; music: AudioNode }
interface Tape { sfx: AudioBuffer | null; music: AudioBuffer | null }

const decode = async (url: string | undefined): Promise<AudioBuffer | null> => (url ? new OfflineAudioContext(2, 1, 44100).decodeAudioData((await open(url)).buffer).catch(() => null) : null);
const tapeOf = async (sfx: string, music: string): Promise<Tape> => {
  const [a, b] = await Promise.all([decode(effects[`../../assets/sounds/${sfx}.ogg`]), decode(scores[`../../assets/sounds/music/${music}.ogg`])]);
  return { sfx: a, music: b };
};
/** A minute and a half takes much memory once it is unpacked, so both are kept only between the start of its level and the end of the film. */
let film: { title: Title; tape: Promise<Tape> } | null = null, wakes: Promise<Tape> | null = null;
const tapeFor = (title: Title): Promise<Tape> => { if (film?.title !== title) film = { title, tape: tapeOf(TITLES[title].sfx, TITLES[title].score) }; return film.tape; };

export const escapeReady = (): boolean => hasEscape && canvasReady();
export const rescueReady = (): boolean => hasRescue && heliReady() && crowsReady();

/** Effects and music are both mixed up to full level. Together they would distort, so each is turned down this far. */
const HEADROOM = 0.62;

/** Effects and music that run together, and the time by them. Without sound it goes by the clock of the page. */
class Player {
  private playing: AudioBufferSourceNode[] = [];
  private gain: GainNode[] = [];
  private zero = 0;
  constructor(private readonly out: Speakers | null, private readonly tape: Tape) {}
  private now(): number { return this.out?.ctx.state === 'running' ? this.out.ctx.currentTime : performance.now() / 1000; }
  private byAudio = false;
  get time(): number { return (this.byAudio === (this.out?.ctx.state === 'running') ? this.now() : NaN) - this.zero; }
  play(from: number): void {
    this.stop(0);
    this.byAudio = this.out?.ctx.state === 'running';
    const lead = 0.06;
    this.zero = this.now() + lead - from;
    if (!this.out || !this.byAudio) return;
    const { ctx } = this.out;
    for (const kind of ['sfx', 'music'] as const) {
      const buffer = this.tape[kind];
      if (!buffer || from >= buffer.duration) continue;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer; gain.gain.value = HEADROOM; source.connect(gain).connect(this.out[kind]);
      if (from > 0) { gain.gain.setValueAtTime(0, ctx.currentTime + lead); gain.gain.linearRampToValueAtTime(HEADROOM, ctx.currentTime + lead + 0.05); }
      source.start(ctx.currentTime + lead, from);
      this.playing.push(source); this.gain.push(gain);
    }
  }
  stop(seconds: number): void {
    const now = this.out?.ctx.currentTime ?? 0;
    for (const g of this.gain) { g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(0, now + seconds); }
    for (const s of this.playing) s.stop(now + seconds);
    this.playing = []; this.gain = [];
  }
}

/** The cast that stays, so that the programs its looks run on are kept. */
const rehearsed = new Map<Title, Movie>();

/**
 * After a stutter the picture is behind its sound. It then runs half as fast again until it has caught up, instead of leaping there, which
 * would leave out what happened meanwhile. `pace` is how long a picture usually takes, so that a slow computer keeps up as well.
 */
export class Chase {
  private pace = 1 / 60;
  /** The moment to show next: `from` is the one shown last, `to` where the sound is, `took` the seconds between the two pictures. */
  next(from: number, to: number, took: number): number {
    this.pace += (Math.min(took, this.pace * 2) - this.pace) * 0.15;
    return Math.max(from, Math.min(to, from + this.pace * 1.5));
  }
}

/** Shows the film with its sound. `done` settles when the picture has gone black for good, however it got there. */
export class Reel implements Film {
  readonly done: Promise<void>;
  private finish!: () => void;
  private player: Player | null = null;
  private last = 0;
  private readonly chase = new Chase();
  private shownAt = NaN;
  private over = false;
  private readonly hush = () => { if (document.hidden) this.player?.stop(0.2); };
  private constructor(private readonly movie: Movie, private readonly black: number, private readonly shade: (black: number) => void) {
    this.done = new Promise((r) => { this.finish = r; });
    document.addEventListener('visibilitychange', this.hush);
  }

  static async open(on: FilmStage, audio: Speakers | null, shade: (black: number) => void, title: Title = 'rescue'): Promise<Reel> {
    const old = rehearsed.get(title); old?.again?.();
    const reel = new Reel(old?.again ? old : TITLES[title].make(on), TITLES[title].black, shade), tape = await tapeFor(title);
    // Its shapes go up to the graphics card now, while the page is black.
    for (const _ of reel.movie.rehearse());
    reel.player = new Player(audio, tape);
    return reel;
  }

  draw(dt: number): void {
    const { player, movie } = this;
    if (!player) return;
    let t = player.time;
    // The first picture, a page that was hidden, and a browser that woke its sound up: go on from where the picture was.
    if (!(t - this.last < 0.7)) { player.play(this.last); t = this.last; }
    if (this.over) return;
    const now = performance.now() / 1000, took = now - this.shownAt;
    this.shownAt = now;
    this.last = took < 0.7 ? this.chase.next(this.last, t, took) : Math.max(this.last, t, 0);
    if (this.last >= this.black) { this.shade(1); this.end(); return; }
    movie.to(this.last, dt); movie.show();
    this.shade(1 - Math.min(1, this.last / 1.1));
  }

  skip(): void {
    if (this.over || !this.player) return;
    this.player.stop(0.25); this.shade(1); this.end();
  }

  private end(): void { this.over = true; document.removeEventListener('visibilitychange', this.hush); film = null; this.finish(); }
  /** Gives everything back. The end of the music may still ring. */
  close(): void { this.movie.stop(); }
}

/** Draws every shot once while the level loads. Otherwise the film would halt wherever something is seen for the first time. */
export async function rehearse(on: FilmStage, title: Title = 'rescue'): Promise<void> {
  void tapeFor(title); if (title === 'rescue') wakes ??= tapeOf('rescue/rescue-wakes', 'rescue-wakes');
  if (rehearsed.has(title)) return;
  const movie = TITLES[title].make(on); rehearsed.set(title, movie);
  // Its pictures are on their way to the graphics card.
  await new Promise((r) => setTimeout(r, 300));
  // First without pictures, so that the driver builds the shaders of all shots side by side, as it does for a boss.
  const { renderer, post } = on, scouts = new Map<THREE.Scene, Scout>(), breathe = () => new Promise((r) => setTimeout(r));
  for (const { scene, camera } of movie.looks()) {
    let scout = scouts.get(scene);
    if (!scout) scouts.set(scene, (scout = new Scout(renderer, scene, camera)));
    renderer.setRenderTarget(post.target); scout.look(); renderer.setRenderTarget(null);
    await breathe();
  }
  for (const scout of scouts.values()) await scout.ready();
  for (const _ of movie.rehearse()) await breathe();
}

/** The sound of coming to, and the seconds since. */
export async function comingTo(audio: Speakers | null): Promise<Player> { return new Player(audio, await (wakes ??= tapeOf('rescue/rescue-wakes', 'rescue-wakes'))); }
export type Waking = Player;
