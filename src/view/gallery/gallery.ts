import { cast, guns, type Exhibit } from '../../data/gallery';
import { WAVES_ENTRY } from '../../data/levels';
import type { Save } from '../../data/save';
import type { ZombieId } from '../../data/zombies';
import { gather, gatherFor } from '../../assets/supplies';
import type { FrameInput } from '../../input/input';
import type { Zombie } from '../../sim/world';
import type { Sound } from '../audio';
import { Menu, type MenuItem } from '../menu';
import type { Mood } from '../music';
import type { SceneView } from '../scene';
import { Easel, PICTURES } from './art';
import { Jukebox } from './jukebox';
import { tracks, type Track } from './tracks';
import { Viewer } from './viewer';

type Page = 'home' | 'cast' | 'music' | 'art';
const TITLES: Record<Page, string> = { home: 'Gallery', cast: 'Characters', music: 'Music', art: 'Concept art' };
/** What the buttons do on each page. */
const NOTES: Record<Page, { pad: string; keys: string }> = {
  home: { pad: 'Press B to go back', keys: 'Press Esc to go back' },
  cast: { pad: 'Right stick turns, RT and LT zoom, B goes back', keys: 'Drag to turn, wheel to zoom, Esc goes back' },
  music: { pad: 'A plays or stops, left and right change the version, B goes back', keys: 'Click or Enter plays or stops, left and right change the version, Esc goes back' },
  art: { pad: 'A fills the screen, B goes back', keys: 'Click or Enter fills the screen, Esc goes back' },
};
/** Seconds a name has to stay chosen before its model is read, so that going through the list is quick. */
const RESTS = 0.35;
const BARS = 56;
const WORN: Record<string, string> = { town: 'First levels', sewer: 'Undercity', city: 'City center', park: 'Amusement park', zoo: 'Zoo', docks: 'Shipping docks' };
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

export interface GalleryKit {
  view: SceneView; sound: Sound;
  save(): Save;
  /** Opens everything, for trying things out. */
  all: boolean;
  /** One of the dead as the street makes them. */
  zombie(kind: ZombieId): Zombie;
}

/** Choices beside each other: animations, clothes, guns, versions of a piece. */
class Chips {
  private rows: HTMLElement[] = [];
  at = 0;
  constructor(private readonly root: HTMLElement, private readonly pick: (i: number) => void) {}
  fill(names: readonly string[], at = 0): void {
    this.rows = names.map((name, i) => {
      const el = document.createElement('button');
      el.type = 'button'; el.tabIndex = -1; el.className = 'chip'; el.textContent = name;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (e.button === 0 && i !== this.at) this.pick(i); });
      return el;
    });
    this.root.querySelector('.set')!.replaceChildren(...this.rows);
    this.root.hidden = names.length < 2;
    this.mark(at);
  }
  mark(at: number): void { this.at = at; this.rows.forEach((r, i) => r.classList.toggle('on', i === at)); }
  /** Goes round at both ends. */
  step(by: number): void { if (by && this.rows.length > 1) this.pick((this.at + by + this.rows.length) % this.rows.length); }
}

/** The gallery of the main menu: characters to look at from all sides, all the music, and concept art. */
export class Gallery {
  private page: Page = 'home';
  private readonly root = document.getElementById('menu-gallery')!;
  private readonly menu: Menu;
  private readonly viewer: Viewer;
  private readonly jukebox: Jukebox;
  private readonly easel: Easel;
  private readonly moves: Chips; private readonly looks: Chips;
  private readonly wave: CanvasRenderingContext2D; private readonly heard = new Float32Array(BARS);

  private people: Exhibit[] = [];
  /** Whom the list points at, seconds until they are fetched, and who stands there. */
  private want: Exhibit | null = null; private rests = 0; private here: Exhibit | null = null;
  private seed = 11; private look = 0;
  /** One thing is read at a time. */
  private queue: Promise<void> = Promise.resolve(); private busy = 0;
  private leaving = false; private closed = false;
  private songs: Track[] = []; private song: Track | null = null;
  private picture = 0; private whole = false;
  private drag: { x: number; y: number } | null = null; private overList = false;

  constructor(private readonly kit: GalleryKit) {
    const { root } = this, part = <T extends HTMLElement>(what: string) => root.querySelector<T>(what)!;
    this.menu = new Menu('menu-gallery', () => kit.sound.cardMove());
    this.viewer = new Viewer(kit.view);
    this.jukebox = new Jukebox(kit.sound);
    this.easel = new Easel(part<HTMLImageElement>('.easel img'));
    this.moves = new Chips(part('.moves'), (i) => { kit.sound.cardMove(); if (this.page === 'music') this.version(i); else this.act(i); });
    this.looks = new Chips(part('.looks'), (i) => { kit.sound.cardMove(); this.wear(i); });
    this.wave = part<HTMLCanvasElement>('.wave').getContext('2d')!;
    this.jukebox.ended = () => {
      const { song } = this;
      // An opening leads into its fight.
      if (song && song.versions[this.moves.at].name === 'Opening') this.version(this.moves.at + 1, true); else this.playing();
    };
    root.addEventListener('pointerdown', (e) => { if (e.button === 0 && this.page === 'cast' && e.target === root) { this.drag = { x: e.clientX, y: e.clientY }; root.setPointerCapture(e.pointerId); } });
    root.addEventListener('pointermove', (e) => {
      const { drag } = this;
      if (!drag) return;
      this.viewer.turn((drag.x - e.clientX) * 0.009, (e.clientY - drag.y) * 0.006);
      this.drag = { x: e.clientX, y: e.clientY };
    });
    for (const end of ['pointerup', 'pointercancel']) root.addEventListener(end, () => { this.drag = null; });
    part('.list').addEventListener('pointerenter', () => { this.overList = true; });
    part('.list').addEventListener('pointerleave', () => { this.overList = false; });
    part('.easel').addEventListener('pointerdown', (e) => { if (e.button === 0 && PICTURES.length) this.fill(!this.whole); });
  }

  /** What the game's own music does meanwhile. */
  get mood(): Mood { return this.jukebox.track ? 'off' : 'menu'; }

  open(): void { this.closed = this.leaving = false; this.home(0); }

  private item(label: string, press: () => void, more: Partial<MenuItem> = {}): MenuItem { return { label, press: () => { this.kit.sound.cardPick(); press(); }, ...more }; }
  private set(what: string, text: string): void { this.root.querySelector(what)!.textContent = text; }
  private turnTo(page: Page): void {
    this.page = page;
    this.root.dataset.page = page;
    this.set('h2', TITLES[page]);
    this.set('.note.pad', NOTES[page].pad); this.set('.note.keys', NOTES[page].keys);
    this.root.querySelector<HTMLElement>('.show')!.hidden = true;
    this.overList = false; this.drag = null;
  }

  private home(at: number): void {
    this.turnTo('home');
    this.menu.open([
      this.item('Characters', () => this.meet(), { hint: 'Everybody you have met, up close and from all sides.' }),
      this.item('Music', () => this.listen(), { hint: 'The music of every level, every boss and every film.' }),
      this.item('Concept art', () => this.stroll(), { hint: PICTURES.length ? 'How it all began.' : 'Nothing hangs here yet.', note: PICTURES.length ? String(PICTURES.length) : 'Soon' }),
      this.item('Back', () => { this.closed = true; }),
    ], at);
  }

  // ---- characters

  private meet(): void {
    const { all, save } = this.kit;
    this.people = cast(save(), all);
    this.turnTo('cast');
    this.here = this.want = null;
    this.viewer.enter();
    this.set('#gallery-loading', '');
    this.menu.open(this.people.map((who): MenuItem => (who.open
      ? this.item(who.name, () => this.another(), { seen: () => this.wants(who), note: who.group === 'boss' ? 'Boss' : '' })
      : { label: '???', note: 'Locked', off: true, press: () => {} })));
  }

  private wants(who: Exhibit): void { this.want = who; this.rests = this.here ? RESTS : 0; }

  /** Reads and shows whoever is wanted. `fresh` starts them over with what they stand like first. */
  private fetch(who: Exhibit, fresh = true): void {
    this.here = who;
    if (fresh) { this.look = 0; this.seed = 11; }
    this.busy++;
    this.viewer.shut();
    this.queue = this.queue.then(async () => {
      if (this.here !== who || this.page !== 'cast' || this.leaving) return;
      while (!this.viewer.isShut) await frame();
      this.set('#gallery-loading', 'Loading');
      const arms = guns(this.kit.save(), this.kit.all), crew = who.crews.length ? who.crews[this.look - 1]?.crew : who.home?.def.crew, id = who.id;
      const settle = await gatherFor(id, crew);
      if (this.here !== who || this.leaving) { settle(); return; }
      // The word shows before the page stands still for a moment.
      await frame(); await frame();
      this.viewer.clear();
      settle();
      const { moves } = this.viewer.show(who, { gun: arms[this.look]?.id ?? 'pistol', crew, seed: this.seed }, () => this.kit.zombie(id as ZombieId)), was = fresh ? 0 : Math.min(this.moves.at, moves.length - 1);
      this.set('.show h3', who.name);
      this.set('.show .about', who.group === 'player' ? 'You' : who.group === 'boss' ? `Boss of ${who.home?.name}` : who.home ? `First met in ${who.home.name}` : 'Found everywhere');
      this.moves.fill(moves, was);
      this.viewer.shown!.begin(was);
      this.looks.fill(who.group === 'player' ? arms.map((g) => g.name) : who.crews.length ? ['Street', ...who.crews.map((c) => WORN[c.crew] ?? c.level.name)] : [], this.look);
      this.root.querySelector<HTMLElement>('.show')!.hidden = false;
      this.set('#gallery-loading', '');
    }).catch((error) => { console.error(`${who.name} cannot be shown`, error); this.set('#gallery-loading', 'This one cannot be shown'); }).finally(() => { this.busy--; });
  }
  private act(i: number): void { this.moves.mark(i); this.viewer.shown?.begin(i); }
  private wear(i: number): void { if (!this.here || this.busy) return; this.look = i; this.looks.mark(i); this.fetch(this.here, false); }
  /** Somebody else of the same kind. */
  private another(): void {
    if (!this.here || this.busy || this.here !== this.want || this.here.group !== 'dead') return;
    this.seed += 7; this.fetch(this.here, false);
  }

  /** Back to the street behind the menu, once whatever is being read has arrived. */
  private part(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.root.querySelector<HTMLElement>('.show')!.hidden = true;
    this.viewer.shut();
    this.queue = this.queue.then(async () => {
      while (!this.viewer.isShut) await frame();
      const settle = await gather(WAVES_ENTRY.def);
      this.viewer.leave();
      settle();
    }).catch((error) => console.error('The street cannot be brought back', error)).finally(() => {
      this.set('#gallery-loading', '');
      this.leaving = false; this.here = this.want = null;
      this.home(0);
    });
  }

  // ---- music

  private listen(): void {
    this.songs = tracks(this.kit.save(), this.kit.all);
    this.turnTo('music');
    const aside: Record<Track['group'], string> = { menu: 'Menu', level: '', boss: 'Boss', film: 'Film' };
    this.menu.open(this.songs.map((t): MenuItem => (t.open ? { label: t.name, note: aside[t.group], press: () => this.pick(t) } : { label: '???', note: 'Locked', off: true, press: () => {} })),
      Math.max(0, this.songs.findIndex((t) => t.id === this.jukebox.track?.id)));
    this.playing();
  }
  private pick(t: Track): void {
    if (this.jukebox.track?.id === t.id) { this.jukebox.stop(); this.playing(); return; }
    this.song = t;
    this.moves.fill(t.versions.map((v) => v.name));
    this.version(0, true);
  }
  private version(i: number, start = false): void {
    if (!this.song || (!start && !this.jukebox.track)) return;
    this.moves.mark(i);
    void this.jukebox.play(this.song, i);
    this.playing();
  }
  /** Says what is on. */
  private playing(): void {
    if (this.page !== 'music') return;
    const { track, version } = this.jukebox;
    this.root.querySelector<HTMLElement>('.show')!.hidden = !track;
    if (!track) return;
    this.set('.show h3', track.name); this.set('.show .about', track.about);
    this.moves.fill(track.versions.map((v) => v.name), version); this.looks.fill([]);
  }
  private drawMusic(): void {
    const { jukebox, wave: g, heard } = this, { canvas: c } = g, { at, of } = jukebox.place, each = c.width / BARS;
    if (!jukebox.track) return;
    this.set('.clock', jukebox.waiting ? 'Loading' : `${clock(at)} / ${clock(of)}`);
    this.root.querySelector<HTMLElement>('.place i')!.style.width = `${of ? (at / of) * 100 : 0}%`;
    jukebox.bars(heard);
    g.clearRect(0, 0, c.width, c.height);
    heard.forEach((k, i) => {
      const high = Math.max(3, k * c.height);
      g.fillStyle = k > 0.62 ? '#ffbf47' : k > 0.35 ? '#e08a34' : '#8f4a2a';
      g.fillRect(i * each + each * 0.14, c.height - high, each * 0.72, high);
    });
  }

  // ---- concept art

  private stroll(): void {
    this.turnTo('art');
    this.root.classList.toggle('bare', !PICTURES.length);
    if (!PICTURES.length) { this.set('.note.pad', NOTES.home.pad); this.set('.note.keys', NOTES.home.keys); }
    this.fill(false);
    this.menu.open([
      ...PICTURES.map((p, i) => this.item(p.title, () => this.fill(true), { seen: () => this.hang(i) })),
      ...(PICTURES.length ? [] : [this.item('Back', () => this.home(2))]),
    ]);
  }
  private hang(i: number): void { this.picture = i; this.set('.easel figcaption', PICTURES[i].title); void this.easel.show(PICTURES[i]).catch((error) => console.error('This picture cannot be read', error)); }
  private fill(whole: boolean): void { this.whole = whole; this.root.classList.toggle('whole', whole); }

  /** True once the player goes back to the main menu. */
  update(dt: number, controls: FrameInput, device: 'gamepad' | 'keyboard'): boolean {
    const pad = device === 'gamepad', { aimX, aimZ, fire, aimThrow } = controls.player, looks = pad && this.page === 'cast' ? Math.hypot(aimX, aimZ) : 0;
    // The right stick is for looking, so it does not move through the list as it does in other menus.
    const input = looks > 0.25 ? { ...controls, menuRow: 0, menuStep: 0 } : controls;
    if (this.page === 'music') this.drawMusic();
    if (this.leaving) return false;
    if (controls.back) {
      this.kit.sound.cardMove();
      if (this.page === 'home') this.closed = true;
      else if (this.page === 'cast') { this.part(); return false; }
      else if (this.whole) this.fill(false);
      else { if (this.page === 'art') this.easel.clear(); this.home(this.page === 'music' ? 1 : 2); return false; }
    } else if (this.whole) {
      if (input.confirm) this.fill(false);
      const next = this.picture + (input.menuStep || input.menuRow);
      if (next !== this.picture && PICTURES[next]) { this.kit.sound.cardMove(); this.menu.go(next); }
    } else {
      this.menu.update(dt, input);
      if (this.page === 'cast') {
        this.moves.step(input.menuStep); this.looks.step(controls.floorStep);
        if (looks > 0.12) this.viewer.turn(aimX * dt * 2.8, aimZ * dt * 1.5);
        this.viewer.closer((pad ? Number(fire) - Number(aimThrow) : controls.zoom) * dt * 1.1 + (this.overList ? 0 : controls.zoomStep * 0.12));
        if (this.want && this.want !== this.here && (this.rests -= dt) <= 0) this.fetch(this.want);
      } else if (this.page === 'music' && this.jukebox.track) this.moves.step(input.menuStep);
    }
    if (!this.closed) return false;
    this.jukebox.stop();
    return true;
  }
}
