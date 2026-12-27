import { NETWORK } from '../data/city';
import { NEWS, type NewsCue } from '../data/ticker';
import type { GameEvent, World } from '../sim/world';

/** Seconds a line about something that just happened is kept back at least after the one before it. */
const GAP = 3.2;
const SPEED = 0.085;

/** The strip of news under the picture and under the big screen. It only runs jokes, see src/data/ticker.ts. */
export class Ticker {
  /** The line now, the kicker in front of it, and how far it has run: 0 as it comes in at the right, 1 once it is gone. */
  line = ''; urgent = false; at = 1;
  private long = 1;
  private since = 9; private low = false;
  private next: NewsCue | null = null;
  private readonly told = new Map<NewsCue, number>();
  private strip: HTMLElement | null = null; private text: HTMLElement | null = null;

  reset(): void { this.line = ''; this.at = 1; this.since = 9; this.low = false; this.next = null; this.told.clear(); if (this.strip) this.strip.hidden = true; }

  private say(cue: NewsCue, urgent = false): void {
    const list = NEWS[cue], n = this.told.get(cue) ?? Math.floor(Math.random() * list.length);
    this.told.set(cue, n + 1);
    this.line = list[n % list.length]; this.urgent = urgent; this.at = 0; this.since = 0;
    this.long = 1 + this.line.length / 46;
    if (this.text) { this.text.textContent = this.line; this.strip!.classList.toggle('urgent', urgent); }
  }

  handle(e: GameEvent, world: World): void {
    const a = world.anchor;
    if (!a) return;
    const p = world.player;
    let cue: NewsCue | null = null;
    switch (e.type) {
      case 'anchorScene': if (e.beat === 'lands') cue = 'enters'; break;
      case 'playerHurt': if (e.damage > 9) cue = p.health < 35 && !this.low ? 'low' : 'hurt'; this.low = p.health < 35; break;
      case 'deskLands': if (Math.random() < 0.5) cue = 'thrown'; break;
      case 'deskBreaks': cue = Math.random() < 0.5 ? 'hiding' : 'desk'; break;
      case 'vanHits': cue = 'van'; break;
      case 'towerLands': cue = e.hit ? 'tower' : 'towerMissed'; break;
      case 'gearBreaks': if (e.gear === 'camera') cue = 'camera'; break;
      case 'adEnds': cue = e.cut ? 'adCut' : 'adOver'; break;
      case 'lightsOut': cue = 'dark'; break;
      case 'wireShocks': if (e.who === 'boss') cue = 'shocked'; break;
      case 'weatherHits': if (a.weather?.squares[a.squareAt(p)] && !p.roll) cue = e.kind === 'hail' ? 'hail' : e.kind === 'fire' ? 'burnt' : null; break;
      case 'anchorBeat': if (e.beat === 'card') { this.say('dead', true); return; } break;
    }
    if (cue) this.next = cue;
  }

  update(dt: number, world: World): void {
    const a = world.anchor;
    this.strip ??= document.getElementById('ticker'); this.text ??= document.getElementById('ticker-text');
    if (this.strip) this.strip.hidden = !a || a.scene >= 0 && a.scene < 1;
    if (!a) return;
    this.since += dt; this.at += (dt * SPEED) / this.long * 1.5;
    if (this.next && this.since > GAP) { this.say(this.next, true); this.next = null; }
    else if (this.at >= 1) this.say(!a.alive ? 'dead' : a.anger === 1 && Math.random() < 0.4 ? 'weather' : a.anger === 2 && Math.random() < 0.5 ? 'dark' : 'idle');
    // In from the right and out to the left.
    if (this.text && this.strip) { const wide = this.strip.clientWidth, own = this.text.offsetWidth; this.text.style.transform = `translateX(${(wide - this.at * (wide + own)).toFixed(1)}px)`; }
  }

  /** The same on the building. */
  draw(g: CanvasRenderingContext2D, w: number, h: number): void {
    g.fillStyle = this.urgent ? '#b3121a' : '#11131c'; g.fillRect(0, 0, w, h);
    g.font = `bold ${h * 0.72}px "Arial Narrow", Arial, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = this.urgent ? '#fff' : '#ffd23c';
    g.fillText(this.line, w - this.at * (w + g.measureText(this.line).width), h * 0.54);
    g.fillStyle = '#b3121a'; g.fillRect(0, 0, h * 2.4, h); g.fillStyle = '#fff'; g.fillText(NETWORK.short, h * 0.25, h * 0.54);
  }
}
