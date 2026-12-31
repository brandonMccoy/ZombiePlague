import { quad, unbend, type Point } from './tube';

/** Words and numbers keep this far from the edge of the glass, which has round corners. */
const SAFE = 0.98;
/** Everything that lies on the picture. What fills the whole window stays flat, as its edges are under the frame. */
const PARTS = '#hud > section, #minimap, #toast, #ticker, #perf, #version, main > :not(#bigmap, .easel)';

/** Lays the words on the screen along the curve of the tube. Each part is tilted and pulled in as the picture is where it stands, and stays sharp. */
export class Curve {
  private on = false;
  private readonly parts = [...document.querySelectorAll<HTMLElement>(PARTS)];
  private readonly waiting = new Set<HTMLElement>();
  private readonly watch = new ResizeObserver((all) => { for (const { target } of all) this.fit(target as HTMLElement); });

  constructor() { addEventListener('resize', () => { if (this.on) for (const el of this.parts) this.fit(el); }); }

  show(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    for (const el of this.parts) {
      if (on) this.watch.observe(el);
      else { this.watch.unobserve(el); el.style.transform = el.style.transformOrigin = ''; }
    }
  }

  /** In a menu, one part that grows moves the others along. */
  private fit(el: HTMLElement): void {
    if (!this.waiting.size) queueMicrotask(() => this.lay());
    if (el.parentElement!.tagName === 'MAIN') for (const o of el.parentElement!.children) { if (this.parts.includes(o as HTMLElement)) this.waiting.add(o as HTMLElement); }
    else this.waiting.add(el);
  }

  private lay(): void {
    const all = [...this.waiting], w = innerWidth, h = innerHeight;
    this.waiting.clear();
    if (!this.on) return;
    for (const el of all) el.style.transform = 'none';
    const boxes = all.map((el) => el.getBoundingClientRect());
    all.forEach((el, i) => {
      const { left, top, right, bottom, width, height } = boxes[i];
      if (!width || !height) return;
      const at = (x: number, y: number): Point => { const p = unbend({ x: (x / w * 2 - 1) * SAFE, y: (1 - y / h * 2) * SAFE }, w, h); return { x: (p.x + 1) / 2 * w - left, y: (1 - p.y) / 2 * h - top }; };
      el.style.transformOrigin = '0 0';
      el.style.transform = quad(width, height, [at(left, top), at(right, top), at(right, bottom), at(left, bottom)]);
    });
  }
}
