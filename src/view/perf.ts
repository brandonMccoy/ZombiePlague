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

/**
 * Lowers the drawing resolution when the graphics card cannot keep up, one step at a time.
 * A step that does not help is undone, because then something else is the limit.
 */
export class ResolutionGovernor {
  scale = 1;
  private readonly recent = new FrameStats();
  private wait = 1.5;
  private before = 0;
  private settled = false;

  /** Returns true when `scale` changed. */
  update(ms: number, dt: number): boolean {
    if (this.settled) return false;
    if ((this.wait -= dt) > 0) return false;
    this.recent.add(ms);
    if (this.recent.times.length < 60) return false;
    const average = this.recent.average;
    this.recent.clear();
    if (this.before && average > this.before * 0.93) {
      this.scale /= 0.8;
      this.settled = true;
      return true;
    }
    this.before = 0;
    // 60 fps is 16.7 ms. Leave some slack for uneven frames.
    if (average < 18.5 || this.scale < 0.55) return false;
    this.before = average;
    this.scale *= 0.8;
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
    this.drawGraph();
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
