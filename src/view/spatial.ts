import type { Settings } from '../data/settings';

export type Output = Settings['output'];

/** Metres at which a sound has half its power. */
const HALF = 7;
/** The surround comes out louder than plain left and right. This makes them match. */
const SURROUND = 0.62;
/**
 * The browser places sounds with an average head, which few people hear front and behind through. So the difference is drawn larger than life:
 * decibels added in the bands ears read as ahead (around 3 kHz) and as behind (around 1 kHz), and taken from everything above for what is behind.
 */
const AHEAD = 7, BEHIND = 6, MUFFLED = -16;
/** Echoes off the street, seconds late and degrees from straight ahead. They are what moves a sound out of the head and into the street. */
const ECHOES = {
  ahead: [[0.011, -35, 0.5], [0.017, 40, 0.45], [0.029, -15, 0.32], [0.041, 25, 0.24]],
  behind: [[0.013, 145, 0.62], [0.021, -140, 0.58], [0.034, 165, 0.46], [0.047, -160, 0.38], [0.063, 135, 0.28]],
} as const;

/**
 * How a sound `dx` metres right of the player and `dz` metres down the screen reaches them. `hz` is where the treble ends.
 * Headphones put what is down the screen behind the player. `ahead` runs from 1 straight ahead to -1 straight behind, and `echo` is how much of the street is heard with it.
 */
export function heardFrom(dx: number, dz: number, output: Output = 'speakers'): { gain: number; pan: number; hz: number; ahead: number; echo: number } {
  const d = Math.hypot(dx, dz), ahead = output === 'headphones' && d > 0 ? -dz / d : 0, behind = Math.max(0, ahead * -1);
  return {
    gain: (output === 'headphones' && d > 0 ? SURROUND : 1) * (1 - 0.15 * behind) / (1 + (d / HALF) ** 2),
    pan: Math.max(-0.8, Math.min(0.8, dx / 13)),
    hz: (1500 + 14500 * Math.exp(-d / 12)) * (1 - 0.55 * behind),
    ahead,
    echo: 0.45 + 0.55 * Math.min(1, d / 14),
  };
}

const surround = (ctx: BaseAudioContext): PannerNode => {
  const node = ctx.createPanner();
  node.panningModel = 'HRTF';
  node.rolloffFactor = 0; // `heardFrom` already takes care of distance.
  return node;
};

/** The echoes ahead of and behind the player. All sounds share one set, since each echo costs as much as a sound. */
interface Echoes { ahead: GainNode; behind: GainNode }
const streets = new WeakMap<AudioNode, Echoes>();
function echoesInto(ctx: BaseAudioContext, out: AudioNode): Echoes {
  let echoes = streets.get(out);
  if (echoes) return echoes;
  echoes = { ahead: ctx.createGain(), behind: ctx.createGain() };
  for (const side of ['ahead', 'behind'] as const) {
    const walls = ctx.createBiquadFilter();
    walls.type = 'lowpass'; walls.frequency.value = side === 'ahead' ? 6500 : 2600;
    echoes[side].connect(walls);
    for (const [late, degrees, loud] of ECHOES[side]) {
      const delay = ctx.createDelay(0.1), gain = ctx.createGain(), from = surround(ctx), angle = degrees * Math.PI / 180;
      delay.delayTime.value = late; gain.gain.value = loud;
      from.positionX.value = Math.sin(angle); from.positionZ.value = -Math.cos(angle);
      walls.connect(delay).connect(gain).connect(from).connect(out);
    }
  }
  streets.set(out, echoes);
  return echoes;
}

/** What makes a sound on headphones come from ahead or behind. */
interface Shape { near: BiquadFilterNode; back: BiquadFilterNode; dull: BiquadFilterNode; ahead: GainNode; behind: GainNode }

/** One spot in the street. Whatever is connected to `input` is heard from there. */
export class Place {
  readonly input: BiquadFilterNode;
  private readonly far: GainNode;
  private readonly side: StereoPannerNode | null = null;
  private readonly around: PannerNode | null = null;
  private readonly shape: Shape | null = null;
  private x: number;
  private z: number;

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode, private readonly output: Output, dx: number, dz: number) {
    this.input = ctx.createBiquadFilter();
    this.input.type = 'lowpass';
    this.far = ctx.createGain();
    this.x = dx; this.z = dz;
    const heard = heardFrom(dx, dz, output), { gain, pan, hz } = heard;
    this.input.frequency.value = hz;
    this.far.gain.value = gain;
    this.input.connect(this.far);
    // What happens to the player has no direction.
    if (!dx && !dz) this.far.connect(out);
    else if (output === 'headphones') {
      this.around = surround(ctx);
      this.aim(dx, dz);
      const band = (type: BiquadFilterType, hz: number) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = 0.9; return f; };
      const shape = this.shape = { near: band('peaking', 3200), back: band('peaking', 1000), dull: band('highshelf', 2600), ahead: ctx.createGain(), behind: ctx.createGain() };
      for (const [param, value] of this.shaping(heard)) param.value = value;
      this.far.connect(shape.near).connect(shape.back).connect(shape.dull).connect(this.around).connect(out);
      const echoes = echoesInto(ctx, out);
      shape.dull.connect(shape.ahead).connect(echoes.ahead);
      shape.dull.connect(shape.behind).connect(echoes.behind);
    } else {
      this.side = ctx.createStereoPanner();
      this.side.pan.value = pan;
      this.far.connect(this.side).connect(out);
    }
  }

  /** Follows a sound that moves, or a player who does. */
  move(dx: number, dz: number): void {
    if (Math.hypot(dx - this.x, dz - this.z) < 0.1) return;
    this.x = dx; this.z = dz;
    const heard = heardFrom(dx, dz, this.output), { gain, pan, hz } = heard, now = this.ctx.currentTime;
    this.input.frequency.setTargetAtTime(hz, now, 0.03);
    this.far.gain.setTargetAtTime(gain, now, 0.03);
    for (const [param, value] of this.shaping(heard)) param.setTargetAtTime(value, now, 0.03);
    this.side?.pan.setTargetAtTime(pan, now, 0.03);
    this.aim(dx, dz);
  }

  private shaping({ ahead, echo }: { ahead: number; echo: number }): [AudioParam, number][] {
    if (!this.shape) return [];
    const { near, back, dull, ahead: front, behind } = this.shape, rear = Math.max(0, -ahead);
    return [[near.gain, AHEAD * Math.max(0, ahead)], [back.gain, BEHIND * rear], [dull.gain, MUFFLED * rear],
      [front.gain, echo * (1 + ahead) / 2], [behind.gain, echo * (1 - ahead) / 2]];
  }

  /** The browser's listener looks along -z with +x to the right, just as the camera does. */
  private aim(dx: number, dz: number): void {
    if (!this.around) return;
    const d = Math.hypot(dx, dz);
    this.around.positionX.value = d ? dx / d : 0;
    this.around.positionZ.value = d ? dz / d : -1;
  }
}
