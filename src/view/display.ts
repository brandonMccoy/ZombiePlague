import type { Settings } from '../data/settings';

/** Chrome and Edge can hand Esc to the page in full screen. Others leave full screen on Esc. */
type Keyboard = { lock?(keys: string[]): Promise<void>; unlock?(): void };
const keyboard = (navigator as Navigator & { keyboard?: Keyboard }).keyboard;

/**
 * Full screen for a page. A page cannot tell a window from a maximised one, and a browser's full screen is already borderless,
 * so there are only two modes. Browsers allow it only right after a press, so a refused request waits for the next one.
 */
export class Display {
  /** Full screen was chosen, but the browser wants a key press or a click first. */
  waiting = false;
  readonly possible = document.fullscreenEnabled;

  /** `onLeave` runs when the player leaves full screen by the browser's own means, such as Esc or F11. */
  constructor(private readonly onLeave: () => void) {
    let leaving = false;
    addEventListener('pagehide', () => { leaving = true; });
    document.addEventListener('fullscreenchange', () => {
      if (this.full) { this.waiting = false; void keyboard?.lock?.(['Escape']).catch(() => {}); return; }
      keyboard?.unlock?.();
      if (!leaving && this.wanted) { this.wanted = false; this.onLeave(); }
    });
    // Touch and mouse count on release, keys on press.
    for (const type of ['keydown', 'pointerup']) addEventListener(type, () => { if (this.waiting) void this.enter(); });
  }

  private wanted = false;
  get full(): boolean { return document.fullscreenElement !== null; }

  apply(display: Settings['display']): void {
    this.wanted = display === 'fullscreen' && this.possible;
    if (!this.wanted) {
      this.waiting = false;
      if (this.full) void document.exitFullscreen().catch(() => {});
    } else if (!this.full) void this.enter();
  }

  private async enter(): Promise<void> {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      // Changed their mind while the browser was switching.
      if (!this.wanted) await document.exitFullscreen();
    } catch { this.waiting = this.wanted && !this.full; }
  }
}
