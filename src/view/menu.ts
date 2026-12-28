import type { FrameInput } from '../input/input';

export interface MenuItem {
  label: string;
  /** Small text beside the label. */
  note?: string;
  /** Said below the list while this one is selected. */
  hint?: string;
  /** Shown, but cannot be chosen. */
  off?: boolean;
  /** Called when this one becomes the selected one. */
  seen?(): void;
  press(): void;
}

const make = (tag: string, className: string, text = ''): HTMLElement => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};

/** A list of choices for the controller, the keyboard and the mouse alike. */
export class Menu {
  private items: MenuItem[] = [];
  private rows: HTMLElement[] = [];
  private selected = 0;
  private clicked = -1;
  private guard = 0;

  /** Fills the `.list` and `.hint` inside the element with this id. */
  constructor(private readonly id: string, private readonly onMove: () => void) {}

  private part(name: string): HTMLElement { return document.querySelector<HTMLElement>(`#${this.id} .${name}`)!; }

  /** `guard` is how many seconds nothing can be chosen, so a press meant for the fight does not count. */
  open(items: MenuItem[], selected = 0, guard = 0): void {
    this.items = items;
    this.guard = guard;
    this.clicked = -1;
    this.rows = items.map((item, i) => {
      const el = make('button', 'item') as HTMLButtonElement;
      el.type = 'button';
      el.tabIndex = -1;
      el.classList.toggle('off', !!item.off);
      el.append(make('span', 'label', item.label));
      if (item.note) el.append(make('span', 'aside', item.note));
      // Moving, not just being under the pointer, so a resting mouse does not fight the controller.
      el.addEventListener('pointermove', (e) => {
        if (i !== this.selected && !item.off && Math.abs(e.movementX) + Math.abs(e.movementY) > 0) { this.select(i); this.onMove(); }
      });
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); // Keeps the focus off the button, or Enter would press it as well.
        if (e.button === 0) this.clicked = i;
      });
      return el;
    });
    this.part('list').replaceChildren(...this.rows);
    this.select(items[selected]?.off ? items.findIndex((item) => !item.off) : selected);
  }

  update(dt: number, input: FrameInput): void {
    this.guard -= dt;
    const clicked = this.clicked;
    this.clicked = -1;
    if (input.menuRow) {
      const n = this.items.length;
      let next = this.selected;
      do next = (next + input.menuRow + n) % n; while (this.items[next].off && next !== this.selected);
      if (next !== this.selected) { this.select(next); this.onMove(); }
    }
    if (this.guard > 0) return;
    const item = this.items[clicked >= 0 ? clicked : input.confirm ? this.selected : -1];
    if (item && !item.off) item.press();
  }

  /** Chooses another one from outside. */
  go(index: number): void { this.select(index); }

  private select(index: number): void {
    this.selected = index;
    this.rows.forEach((r, i) => r.classList.toggle('on', i === index));
    // For lists longer than the screen is high.
    this.rows[index]?.scrollIntoView?.({ block: 'nearest' });
    this.part('hint').textContent = this.items[index]?.hint ?? '';
    this.items[index]?.seen?.();
  }
}
