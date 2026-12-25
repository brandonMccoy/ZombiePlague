import { NAME_LENGTH, TOP, cleanName, type Score } from '../data/scores';
import type { FrameInput } from '../input/input';

const make = (tag: string, className: string, text = ''): HTMLElement => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Fills the top ten inside the element with this id. `mine` is the place just taken. */
export function showScores(id: string, list: readonly Score[], mine: number | null = null): void {
  const rows = Array.from({ length: TOP }, (_, i) => {
    const s = list[i], row = make('li', !s ? 'free' : i === mine ? 'mine' : '');
    row.append(make('span', 'place', String(i + 1)), make('span', 'who', s?.name ?? '…'), make('span', 'wave', s ? `Wave ${s.wave}` : ''),
      make('span', 'more', s ? `${s.kills} killed` : ''), make('span', 'more', s ? clock(s.seconds) : ''));
    return row;
  });
  document.querySelector(`#${id} .scores`)!.replaceChildren(...rows);
}

const KEYS = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ0123', '456789'].map((row) => [...row]);
KEYS[3].push('Space', 'Delete', 'Done');
/** Columns the wide keys take. The first three rows are ten wide, and so is the last with these. */
const WIDE: Record<string, number> = { Space: 1, Delete: 1, Done: 2 };
/** Seconds before anything counts, so what was pressed in the fight does not end up in the name. */
const GUARD = 0.8;

/** Letters on screen to spell a name with the stick, the mouse or by just typing. */
export class NameScreen {
  private name = '';
  private row = 0;
  private column = 0;
  private guard = 0;
  private clicked: string | null = null;
  private readonly keys = new Map<string, HTMLElement>();

  constructor(private readonly sounds: { move(): void; pick(): void }) {
    document.getElementById('letters')!.append(...KEYS.flatMap((keys, row) => keys.map((key, column) => {
      const el = make('button', 'letter', key) as HTMLButtonElement;
      el.type = 'button';
      el.tabIndex = -1;
      el.style.gridColumn = `span ${WIDE[key] ?? 1}`;
      el.addEventListener('pointermove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 0 && (row !== this.row || column !== this.column)) this.select(row, column); });
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.button === 0) this.clicked = key; });
      this.keys.set(key, el);
      return el;
    })));
  }

  /** `name` is there to start with. Then Done is selected, so one press keeps it. */
  open(name: string, title: string): void {
    document.getElementById('name-title')!.textContent = title;
    this.guard = GUARD;
    this.clicked = null;
    this.name = name;
    if (name) this.select(3, KEYS[3].length - 1); else this.select(0, 0);
    this.show();
  }

  /** Returns the name once it is done. */
  update(dt: number, input: FrameInput): string | null {
    this.guard -= dt;
    const clicked = this.clicked;
    this.clicked = null;
    if (this.guard > 0) return null;
    if (clicked) return this.press(clicked);
    // Letters typed on a keyboard also steer menus, so what was typed goes first.
    if (input.typed.length) {
      for (const key of input.typed) if (this.press(key === 'Enter' ? 'Done' : key === 'Backspace' ? 'Delete' : key === ' ' ? 'Space' : key) !== null) return this.name.trim();
      return null;
    }
    if (input.pause) return this.press('Done');
    if (input.back) return this.press('Delete');
    if (input.menuRow) {
      const row = (this.row + input.menuRow + KEYS.length) % KEYS.length;
      this.select(row, Math.min(this.column, KEYS[row].length - 1));
      this.sounds.move();
    }
    if (input.menuStep) { this.select(this.row, (this.column + input.menuStep + KEYS[this.row].length) % KEYS[this.row].length); this.sounds.move(); }
    return input.confirm ? this.press(KEYS[this.row][this.column]) : null;
  }

  private press(key: string): string | null {
    if (key === 'Done') { this.sounds.pick(); return this.name.trim(); }
    const next = key === 'Delete' ? this.name.slice(0, -1) : cleanName(this.name + (key === 'Space' ? ' ' : key));
    if (next !== this.name) this.sounds.move();
    this.name = next;
    this.show();
    // Nothing more fits, so the next press may as well finish.
    if (this.name.length === NAME_LENGTH && key !== 'Delete') this.select(3, KEYS[3].length - 1);
    return null;
  }

  private show(): void {
    document.getElementById('name')!.replaceChildren(...Array.from({ length: NAME_LENGTH }, (_, i) => make('span', i === this.name.length ? 'next' : '', this.name[i] ?? '')));
  }

  private select(row: number, column: number): void {
    this.keys.get(KEYS[this.row][this.column])!.classList.remove('on');
    this.row = row; this.column = column;
    this.keys.get(KEYS[row][column])!.classList.add('on');
  }
}
