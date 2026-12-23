import type { WeaponId } from '../data/weapons';

/** Every sound is made on the fly from noise and oscillators, so there are no audio files. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;

  /** Browsers keep sound off until the first click or key press. */
  get waiting(): boolean { return this.ctx?.state !== 'running'; }

  unlock(): void {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.out = ctx.createGain();
      this.out.gain.value = 0.5;
      const limiter = ctx.createDynamicsCompressor();
      this.out.connect(limiter).connect(ctx.destination);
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

  shot(id: WeaponId): void {
    const [freq, gain, len, thump] = { pistol: [3600, 0.5, 0.16, 190], smg: [4400, 0.32, 0.1, 230], shotgun: [2200, 0.95, 0.38, 110], rifle: [3000, 0.6, 0.24, 140] }[id];
    this.burst(freq, gain, len);
    this.tone(thump, 45, gain * 0.7, len * 0.8, 'sine');
  }

  reload(): void { this.burst(2600, 0.2, 0.05, 'highpass'); this.burst(1800, 0.25, 0.06, 'highpass', 0.35); }
  click(): void { this.burst(3000, 0.2, 0.04, 'highpass'); }
  flesh(): void { this.burst(700, 0.22, 0.09); }
  swing(): void { this.burst(900, 0.16, 0.2, 'bandpass'); }
  hurt(): void { this.tone(190, 80, 0.4, 0.25, 'sawtooth', 0, 700); this.burst(500, 0.4, 0.15); }
  groan(volume = 1): void {
    const f = 62 + Math.random() * 46;
    this.tone(f * 1.25, f * 0.7, 0.2 * volume, 0.9 + Math.random() * 0.5, 'sawtooth', 0, 420 + Math.random() * 300);
  }
  fall(): void { this.burst(260, 0.4, 0.25); this.groan(0.7); }
  pickup(): void { this.tone(520, 540, 0.12, 0.09); this.tone(780, 800, 0.12, 0.14, 'square', 0.08); }
  levelUp(): void { [392, 494, 587, 784].forEach((f, i) => this.tone(f, f, 0.16, 0.35, 'triangle', i * 0.09)); }
  cardMove(): void { this.tone(620, 600, 0.07, 0.05, 'triangle'); }
  cardPick(): void { [523, 784, 1047].forEach((f, i) => this.tone(f, f, 0.14, 0.22, 'triangle', i * 0.06)); }
  explosion(): void { this.burst(900, 0.9, 0.5); this.tone(110, 32, 0.7, 0.45, 'sine'); }
  shove(): void { this.burst(420, 0.35, 0.22, 'bandpass'); }
  death(): void { this.tone(220, 40, 0.4, 1.6, 'sawtooth', 0, 500); }
}
