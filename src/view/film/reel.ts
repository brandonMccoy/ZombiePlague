import { crowsReady, loadCrows } from '../../assets/crows';
import { bytesOf, heliReady, loadHelicopter } from '../../assets/helicopter';
import { BEATS } from '../../data/rescue';
import { hasRescue, Rescue } from './rescue';
import type { Film, FilmStage } from './stage';

export { hasRescue };

const effects = import.meta.glob<string>('../../assets/sounds/rescue/*.ogg', { query: '?inline', import: 'default', eager: true });
const scores = import.meta.glob<string>('../../assets/sounds/music/rescue-*.ogg', { query: '?inline', import: 'default', eager: true });

export interface Speakers { ctx: AudioContext; sfx: AudioNode; music: AudioNode }
interface Tape { sfx: AudioBuffer | null; music: AudioBuffer | null }

const decode = async (url: string | undefined): Promise<AudioBuffer | null> => (url ? new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytesOf(url).buffer).catch(() => null) : null);
const tapeOf = async (sfx: string, music: string): Promise<Tape> => {
  const [a, b] = await Promise.all([decode(effects[`../../assets/sounds/rescue/${sfx}.ogg`]), decode(scores[`../../assets/sounds/music/${music}.ogg`])]);
  return { sfx: a, music: b };
};
/** A minute and a half takes much memory once it is unpacked, so both are kept only between the start of level 2 and the end of the film. */
let film: Promise<Tape> | null = null, wakes: Promise<Tape> | null = null;

export const loadRescue = async (): Promise<void> => { if (hasRescue) await Promise.all([loadHelicopter(), loadCrows()]); };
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

/** Shows the film with its sound. `done` settles when the picture has gone black for good, however it got there. */
export class Reel implements Film {
  readonly done: Promise<void>;
  private finish!: () => void;
  private player: Player | null = null;
  private last = 0;
  private over = false;
  private readonly hush = () => { if (document.hidden) this.player?.stop(0.2); };
  private constructor(private readonly rescue: Rescue, private readonly shade: (black: number) => void) {
    this.done = new Promise((r) => { this.finish = r; });
    document.addEventListener('visibilitychange', this.hush);
  }

  static async open(on: FilmStage, audio: Speakers | null, shade: (black: number) => void): Promise<Reel> {
    const reel = new Reel(new Rescue(on), shade), tape = await (film ??= tapeOf('rescue-film', 'rescue-score'));
    // Its shapes go up to the graphics card now, while the page is black.
    for (const _ of reel.rescue.rehearse());
    reel.player = new Player(audio, tape);
    return reel;
  }

  draw(dt: number): void {
    const { player, rescue } = this;
    if (!player) return;
    let t = player.time;
    // The first picture, a page that was hidden, and a browser that woke its sound up: go on from where the picture was.
    if (!(t - this.last < 0.7)) { player.play(this.last); t = this.last; }
    if (this.over) return;
    this.last = Math.max(this.last, t, 0);
    if (this.last >= BEATS.black) { this.shade(1); this.end(); return; }
    rescue.to(this.last, dt); rescue.show();
    this.shade(1 - Math.min(1, this.last / 1.1));
  }

  skip(): void {
    if (this.over || !this.player) return;
    this.player.stop(0.25); this.shade(1); this.end();
  }

  private end(): void { this.over = true; document.removeEventListener('visibilitychange', this.hush); film = null; this.finish(); }
  /** Gives everything back. The end of the music may still ring. */
  close(): void { this.rescue.stop(); }
}

/** The one cast that stays, so that the programs its looks run on are kept. */
let rehearsed: Rescue | null = null;
/** Draws every shot once while the level loads. Otherwise the film would halt wherever something is seen for the first time. */
export async function rehearse(on: FilmStage): Promise<void> {
  film ??= tapeOf('rescue-film', 'rescue-score'); wakes ??= tapeOf('rescue-wakes', 'rescue-wakes');
  if (rehearsed) return;
  rehearsed = new Rescue(on);
  // Its pictures are on their way to the graphics card.
  await new Promise((r) => setTimeout(r, 300));
  for (const _ of rehearsed.rehearse()) await new Promise((r) => requestAnimationFrame(r));
}

/** The sound of coming to, and the seconds since. */
export async function comingTo(audio: Speakers | null): Promise<Player> { return new Player(audio, await (wakes ??= tapeOf('rescue-wakes', 'rescue-wakes'))); }
export type Waking = Player;
