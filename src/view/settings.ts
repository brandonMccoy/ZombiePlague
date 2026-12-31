import { level, STEP, type Settings } from '../data/settings';
import type { FrameInput } from '../input/input';

type Volume = 'master' | 'sfx' | 'music' | 'wear';
interface Choice { value: string; name: string; hint: string }
interface Row { el: HTMLElement; hint: () => string; step?: (by: number) => void; press?: () => void; show?: () => void; shown?: () => boolean }

/** Seconds left or right is held before a level starts to run, and between its steps then. */
const HOLD = 0.35, RUN = 0.045;

const make = (tag: string, className: string, text = ''): HTMLElement => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};

export interface SettingsHooks {
  /** A setting has a new value. */
  change(key: keyof Settings): void;
  move(): void;
  /** Starts the test of directions, and says which one is playing. */
  test(): void;
  testSpot(): string;
  /** Something to say about full screen, or nothing. */
  displayNote(): string;
}

/** The settings menu, over the title or the paused street. Changes take hold at once. */
export class SettingsScreen {
  private readonly holder = document.getElementById('settings-rows')!;
  private readonly hintLine = document.getElementById('settings-hint')!;
  private readonly rows: Row[] = [];
  private selected = 0;
  private held = 0;
  private heldFor = 0;
  private closing = false;

  constructor(private readonly settings: Settings, private readonly hooks: SettingsHooks) {
    this.heading('Sound');
    this.volume('master', 'Master', 'Everything you hear.');
    this.volume('sfx', 'Effects', 'Guns, zombies and the street.');
    this.volume('music', 'Music', 'It builds as the dead close in, and steps back for the guns.');
    this.choice('output', 'Listening on', [
      { value: 'speakers', name: 'Speakers', hint: 'Sounds come from the left and right.' },
      { value: 'headphones', name: 'Headphones', hint: 'Sounds surround you. The top of the screen is in front of you, the bottom is behind you. Turn off surround in your headset’s own app, or the two will mix.' },
    ]);
    this.testRow();
    this.heading('Video');
    this.choice('display', 'Display', [
      { value: 'windowed', name: 'Windowed', hint: 'The game stays inside the browser window.' },
      { value: 'fullscreen', name: 'Full screen', hint: 'The game fills the screen without a border, and you can still switch to other windows.' },
    ]);
    this.choice('bars', 'Enemy bars', [
      { value: 'on', name: 'On', hint: 'Hurt enemies show their health, and the fire, ice, acid or electricity building up on them.' },
      { value: 'off', name: 'Off', hint: 'Nothing is shown above enemies.' },
    ]);
    this.choice('diagnostics', 'Diagnostics', [
      { value: 'on', name: 'On', hint: 'The frame rate, the resolution and your graphics card are shown under the minimap.' },
      { value: 'off', name: 'Off', hint: 'Only the minimap is shown in the corner.' },
    ]);
    this.choice('vhs', 'VHS tape', [
      { value: 'on', name: 'On', hint: 'The game plays like a worn video tape: soft, with smeared colours, noise and a band that rolls by now and then.' },
      { value: 'off', name: 'Off', hint: 'The picture is clean.' },
    ]);
    this.volume('wear', 'VHS strength', 'How worn the tape is. The picture behind this menu changes as you move it.', () => this.settings.vhs === 'on');
    this.choice('crt', 'CRT television', [
      { value: 'on', name: 'On', hint: 'You look at the curved glass of an old tube television, with its lines, round corners and frame.' },
      { value: 'off', name: 'Off', hint: 'The picture is flat and fills the window.' },
    ]);
    this.backRow();
  }

  open(): void {
    this.closing = false;
    this.held = 0;
    this.refresh();
    this.select(0);
  }

  /** Shows the values again after something else changed them. */
  refresh(): void { for (const row of this.rows) { row.show?.(); if (row.shown) row.el.hidden = !row.shown(); } }

  /** Returns true once the player is done here. */
  update(dt: number, input: FrameInput): boolean {
    if (this.closing || input.back) return true;
    const row = this.rows[this.selected];
    if (input.menuRow) {
      // Some rows only show while they matter.
      let next = this.selected + input.menuRow;
      while (this.rows[next]?.el.hidden) next += Math.sign(input.menuRow);
      next = Math.min(this.rows.length - 1, Math.max(0, next));
      if (next !== this.selected) { this.select(next); this.hooks.move(); }
      this.held = 0;
    } else {
      if (input.menuStep) { row.step?.(input.menuStep); this.held = input.menuStep; this.heldFor = 0; }
      if (input.menuHeld !== this.held) this.held = 0;
      // Only levels run on. A choice between two would flicker.
      if (this.held && row.el.classList.contains('volume')) {
        this.heldFor += dt;
        for (; this.heldFor > HOLD + RUN; this.heldFor -= RUN) row.step?.(this.held);
      }
      if (input.confirm) row.press?.();
    }
    this.write(this.testSpot, this.hooks.testSpot() || 'Play');
    this.write(this.hintLine, this.rows[this.selected].hint());
    return this.closing;
  }

  private write(el: HTMLElement, text: string): void { if (el.textContent !== text) el.textContent = text; }

  private select(index: number): void {
    this.selected = index;
    this.rows.forEach((r, i) => r.el.classList.toggle('on', i === index));
    document.getElementById('menu-settings')!.classList.toggle('clear', !!this.rows[index].shown);
  }

  private heading(text: string): void { this.holder.append(make('h3', '', text)); }

  private add(className: string, label: string, control: HTMLElement[], row: Omit<Row, 'el'>): HTMLElement {
    const el = make('div', `setting ${className}`), index = this.rows.length;
    el.append(make('span', 'label', label), ...control);
    this.holder.append(el);
    this.rows.push({ el, ...row });
    // Moving, not just being under the pointer, so a resting mouse does not fight the controller.
    el.addEventListener('pointermove', (e) => {
      if (index !== this.selected && !e.buttons && Math.abs(e.movementX) + Math.abs(e.movementY) > 0) { this.select(index); this.hooks.move(); }
    });
    el.addEventListener('pointerdown', () => this.select(index));
    return el;
  }

  private set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (this.settings[key] === value) return;
    this.settings[key] = value;
    this.refresh();
    this.hooks.change(key);
  }

  private volume(key: Volume, label: string, hint: string, shown?: () => boolean): void {
    const track = make('div', 'track'), fill = make('i', ''), number = make('span', 'number');
    track.append(fill);
    this.add('volume', label, [track, number], {
      hint: () => hint, shown,
      step: (by) => this.set(key, level(this.settings[key] + by * STEP)),
      show: () => { const share = `${Math.round(this.settings[key] * 100)}%`; fill.style.width = share; number.textContent = share; },
    });
    const drag = (e: PointerEvent) => {
      const box = track.getBoundingClientRect();
      this.set(key, level((e.clientX - box.left) / box.width));
    };
    track.addEventListener('pointerdown', (e) => { if (e.button === 0) { track.setPointerCapture(e.pointerId); drag(e); } });
    track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture(e.pointerId)) drag(e); });
  }

  private choice(key: 'output' | 'display' | 'bars' | 'diagnostics' | 'vhs' | 'crt', label: string, choices: Choice[]): void {
    const pick = (value: string) => this.set(key, value as never);
    const at = () => choices.findIndex((c) => c.value === this.settings[key]);
    const options = make('div', 'options');
    const buttons = choices.map((c) => {
      const el = make('span', 'option', c.name);
      el.addEventListener('pointerdown', (e) => { if (e.button === 0) pick(c.value); });
      return el;
    });
    options.append(...buttons);
    this.add('choice', label, [options], {
      hint: () => (key === 'display' && this.hooks.displayNote()) || choices[at()].hint,
      step: (by) => pick(choices[Math.min(choices.length - 1, Math.max(0, at() + by))].value),
      press: () => pick(choices[(at() + 1) % choices.length].value),
      show: () => buttons.forEach((b, i) => b.classList.toggle('on', i === at())),
    });
  }

  private readonly testSpot = make('span', 'option', 'Play');
  private testRow(): void {
    const press = () => this.hooks.test();
    const row = this.add('action', 'Test sound', [this.testSpot], {
      hint: () => this.settings.output === 'headphones' ? 'A zombie groans in front of you, then right, behind and left.' : 'A zombie groans in front of you, then right, behind and left. On speakers, front and behind sound alike.',
      press,
    });
    row.addEventListener('pointerdown', (e) => { if (e.button === 0) press(); });
  }

  private backRow(): void {
    const press = () => { this.closing = true; };
    this.add('action back', 'Back', [], { hint: () => '', press }).addEventListener('pointerdown', (e) => { if (e.button === 0) press(); });
  }
}
