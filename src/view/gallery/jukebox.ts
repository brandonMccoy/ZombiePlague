import { open } from '../../assets/packs';
import type { Sound } from '../audio';
import { SHELF } from '../music';
import { OPENING, type Part, type Track } from './tracks';

const splash = import.meta.glob<string>('../../assets/sounds/splash/music.ogg', { query: '?url&pack', import: 'default', eager: true });
const { LEAD, RATE } = SHELF;
/** The files of all music, by the names that tracks.ts uses. */
export const MUSIC: Record<string, string> = Object.fromEntries([
  ...Object.entries(SHELF.files).map(([path, note]) => [path.replace(/^.*\/|\.ogg$/g, ''), note]), ...Object.values(splash).map((note) => [OPENING, note]),
]);

interface Voice { src: AudioBufferSourceNode; gain: GainNode }

/** Plays the music of the gallery, layer by layer like the game does, so that going from one version of a piece to another never loses the beat. */
export class Jukebox {
  track: Track | null = null;
  version = 0;
  /** What was asked for is still being read. */
  waiting = false;
  /** Called when a piece that plays once is over. */
  ended: () => void = () => {};
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private readonly voices = new Map<string, Voice>();
  private began = 0;
  private lasts = 0;
  private job = 0;
  private bus: { ctx: AudioContext; out: GainNode; ear: AnalyserNode } | null = null;

  constructor(private readonly sound: Sound) {}

  private line() {
    const o = this.sound.outputs;
    if (!o) return null;
    if (this.bus?.ctx === o.ctx) return this.bus;
    const out = o.ctx.createGain(), ear = o.ctx.createAnalyser();
    ear.fftSize = 2048; ear.smoothingTimeConstant = 0.82; ear.minDecibels = -92; ear.maxDecibels = -22;
    out.connect(o.music); out.connect(ear);
    return (this.bus = { ctx: o.ctx, out, ear });
  }

  private read(file: string): Promise<AudioBuffer> {
    let job = this.buffers.get(file);
    if (!job) this.buffers.set(file, (job = open(MUSIC[file]).then((bytes) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes.buffer))));
    return job;
  }

  async play(track: Track, version = 0): Promise<void> {
    const line = this.line(), parts = track.versions[version].parts, job = ++this.job;
    if (!line) return;
    // Another piece starts from its beginning. Another version of the same one goes on from where it is, if both go round.
    const same = this.track === track && this.voices.size > 0 && parts.every((p) => p.loop) && track.versions[this.version].parts.every((p) => p.loop);
    if (this.track !== track) this.buffers.clear();
    this.track = track; this.version = version; this.waiting = true;
    if (!same) this.hush(0.12);
    let buffers: AudioBuffer[];
    try { buffers = await Promise.all(parts.map((p) => this.read(p.file))); }
    catch (error) { if (job === this.job) { this.buffers.clear(); this.stop(); } console.error('This music cannot be read', error); return; }
    if (job !== this.job) return;
    this.waiting = false;
    const now = line.ctx.currentTime;
    if (!same) this.began = now + 0.06;
    for (const [file, voice] of this.voices) if (!parts.some((p) => p.file === file)) { this.fade(voice, 0.35); this.voices.delete(file); }
    parts.forEach((p, i) => this.sing(p, buffers[i], same, line));
    const { loop } = parts[0];
    this.lasts = loop ?? buffers[0].duration;
    if (!loop) this.voices.get(parts[0].file)!.src.onended = () => { if (job === this.job) { this.stop(); this.ended(); } };
  }

  private sing({ file, loud, loop }: Part, buffer: AudioBuffer, same: boolean, { ctx, out }: NonNullable<Jukebox['bus']>): void {
    const now = ctx.currentTime, on = this.voices.get(file);
    if (on) { on.gain.gain.setTargetAtTime(loud, now, 0.3); return; }
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    src.connect(gain).connect(out);
    if (loop) { src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + loop; }
    gain.gain.value = same ? 0 : loud;
    if (same) gain.gain.setTargetAtTime(loud, now, 0.3);
    const at = same ? now + 0.03 : this.began;
    if (loop) src.start(at, LEAD + Math.max(0, at - this.began) % loop); else src.start(at);
    this.voices.set(file, { src, gain });
  }

  private fade({ src, gain }: Voice, seconds: number): void {
    const now = this.bus!.ctx.currentTime;
    src.onended = null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, seconds);
    src.stop(now + seconds * 7);
  }
  private hush(seconds: number): void { for (const v of this.voices.values()) this.fade(v, seconds); this.voices.clear(); }

  stop(): void { this.job++; this.waiting = false; this.track = null; this.hush(0.25); this.buffers.clear(); }

  /** Seconds into the piece, and how long it is. */
  get place(): { at: number; of: number } {
    if (!this.voices.size || !this.bus) return { at: 0, of: 0 };
    const at = Math.max(0, this.bus.ctx.currentTime - this.began);
    return { at: this.track?.versions[this.version].parts[0].loop ? at % this.lasts : Math.min(at, this.lasts), of: this.lasts };
  }

  /** How loud it is from the lowest notes to the highest, each 0 to 1. */
  bars(out: Float32Array): void {
    if (!this.bus) { out.fill(0); return; }
    const { ear, ctx } = this.bus, bins = (this.heard ??= new Uint8Array(ear.frequencyBinCount)), each = ctx.sampleRate / 2 / bins.length;
    ear.getByteFrequencyData(bins);
    // Every bar is the same step in pitch.
    for (let i = 0, low = 40; i < out.length; i++) {
      const high = 40 * (12000 / 40) ** ((i + 1) / out.length), a = Math.floor(low / each), b = Math.max(a + 1, Math.ceil(high / each));
      let most = 0;
      for (let k = a; k < b && k < bins.length; k++) most = Math.max(most, bins[k]);
      out[i] = most / 255; low = high;
    }
  }
  private heard?: Uint8Array<ArrayBuffer>;
}
