/** What drew the frame, in words a player would recognise. */
export function graphicsCard(gl: WebGLRenderingContext | WebGL2RenderingContext): { name: string; software: boolean } {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  // Chrome on Windows reports "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x2504) Direct3D11 ..., D3D11)".
  const angle = /^ANGLE \([^,]*, (.*), [^,]*\)$/.exec(raw);
  const name = (angle ? angle[1] : raw).replace(/ \(0x.*$| Direct3D.*$/i, '');
  return { name, software: /swiftshader|basic render|llvmpipe|software/i.test(raw) };
}

const SAMPLES = 180;

/** Rolling frame times. */
export class FrameStats {
  readonly times: number[] = [];

  add(ms: number): void {
    this.times.push(ms);
    if (this.times.length > SAMPLES) this.times.shift();
  }

  clear(): void { this.times.length = 0; }
  get average(): number { return this.times.reduce((a, b) => a + b, 0) / Math.max(1, this.times.length); }
  get slowest(): number { return Math.max(0, ...this.times); }
}

/** 60 fps is 16.7 ms. The rest is slack for uneven frames. */
const TOO_SLOW = 18.5;
/** Frames in one measurement, and how many of its slowest do not count: a hitch says nothing about the resolution. */
const FRAMES = 60, HITCHES = 6;
const STEP = 0.8, MOST_STEPS = 3;

/**
 * Lowers the drawing resolution when the graphics card cannot keep up, one step at a time, and raises it again when it can.
 * A step down that does not help is undone, because then something else is the limit. A step up that makes the game slow is undone too.
 * Either one is tried again later, each time after a longer pause.
 */
export class ResolutionGovernor {
  private steps = 0;
  private readonly recent = new FrameStats();
  private clock = 0;
  /** Seconds before it measures again. */
  private wait = 0;
  /** The step being tried out, and the frame time before it. */
  private trial: 'down' | 'up' | null = null;
  private before = 0;
  private raised = false;
  /** The last measurement was slow too. */
  private slowBefore = false;
  private downFrom = 0;
  private upFrom = 0;
  private downPause = 0;
  private upPause = 0;

  constructor() { this.start(); }

  /** The part of the full resolution to draw at, each way. */
  get scale(): number { return STEP ** this.steps; }

  /** A level begins. Its first seconds are uneven while the graphics card gets its pictures, so they do not count. */
  start(): void {
    this.recent.clear();
    this.trial = null;
    this.raised = this.slowBefore = false;
    this.wait = 3;
    this.downFrom = this.upFrom = this.clock;
    this.downPause = 30;
    this.upPause = 10;
  }

  /** Returns true when `scale` changed. */
  update(ms: number, dt: number): boolean {
    this.clock += dt;
    if ((this.wait -= dt) > 0) return false;
    this.recent.add(ms);
    if (this.recent.times.length < FRAMES) return false;
    const usual = this.recent.times.sort((a, b) => a - b).slice(0, FRAMES - HITCHES).reduce((a, b) => a + b, 0) / (FRAMES - HITCHES);
    this.recent.clear();
    const { trial, slowBefore } = this, slow = usual >= TOO_SLOW;
    this.trial = null;
    this.slowBefore = slow;
    if (trial === 'down') {
      if (usual > this.before * 0.93) {
        this.downFrom = this.clock + this.downPause;
        this.downPause *= 2;
        return this.move(-1);
      }
      this.upFrom = this.clock + this.upPause;
    }
    if (trial === 'up' && slow) {
      this.upFrom = this.clock + this.upPause;
      this.upPause *= 2;
      return this.move(1);
    }
    if (slow) {
      // A slow stretch can begin in the middle of a measurement, which is then no good to compare the next one with.
      if (!slowBefore || this.steps >= MOST_STEPS || this.clock < this.downFrom) return false;
      // It was raised in a quiet moment, so the next quiet moment has to last longer.
      if (this.raised) this.upPause *= 2;
      this.raised = false;
      this.trial = 'down';
      this.before = usual;
      return this.move(1);
    }
    if (!this.steps || this.clock < this.upFrom) return false;
    this.trial = 'up';
    this.raised = true;
    return this.move(-1);
  }

  private move(steps: number): true {
    this.steps += steps;
    this.wait = 0.4;
    return true;
  }
}

/** The diagnostics under the minimap: frames per second, frame time, a graph, and what the game is running on. */
export class PerfMonitor {
  private readonly stats = new FrameStats();
  private readonly root = document.getElementById('perf')!;
  private readonly fps = document.getElementById('perf-fps')!;
  private readonly detail = document.getElementById('perf-detail')!;
  private readonly graph = (document.getElementById('perf-graph') as HTMLCanvasElement).getContext('2d')!;
  private readonly card: { name: string; software: boolean };
  private work = 0;
  private untilText = 0;
  private untilGraph = 0;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.card = graphicsCard(gl);
    document.getElementById('perf-software')!.hidden = !this.card.software;
  }

  show(on: boolean): void { this.root.hidden = !on; }

  /** `frameMs` is the time since the last frame, `workMs` the part spent running game code. */
  update(frameMs: number, workMs: number, width: number, height: number): void {
    this.stats.add(frameMs);
    this.work += (workMs - this.work) * 0.1;
    if (this.root.hidden) return;
    // Ten times a second is as good to look at, and takes less of what it measures.
    if ((this.untilGraph -= frameMs) <= 0) { this.untilGraph = 100; this.drawGraph(); }
    if ((this.untilText -= frameMs) > 0) return;
    this.untilText = 250;
    const average = this.stats.average;
    this.fps.textContent = String(Math.round(1000 / average));
    this.root.dataset.speed = average < 18.5 ? 'good' : average < 30 ? 'fair' : 'poor';
    this.detail.textContent = [
      `${average.toFixed(1)} ms average, ${this.stats.slowest.toFixed(0)} ms slowest`,
      `${this.work.toFixed(1)} ms game code`,
      `${width} x ${height}`,
      this.card.name,
    ].join('\n');
  }

  private drawGraph(): void {
    const g = this.graph, { width: w, height: h } = g.canvas, bar = w / SAMPLES;
    const y = (ms: number) => h - Math.min(1, ms / 50) * h;
    g.clearRect(0, 0, w, h);
    this.stats.times.forEach((ms, i) => {
      g.fillStyle = ms < 18.5 ? '#7fd07a' : ms < 34 ? '#ffbf47' : '#ff5a4e';
      g.fillRect(i * bar, y(ms), bar, h);
    });
    g.fillStyle = 'rgba(246,234,210,.7)';
    g.fillRect(0, y(1000 / 60), w, 1);
  }
}
