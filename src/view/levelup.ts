import { ICONS, preloadIcons } from '../assets/icons';
import { OFFER, RARITIES, UPGRADES, type Upgrade } from '../data/upgrades';
import type { FrameInput } from '../input/input';
import type { World } from '../sim/world';

/** Seconds before a card can be chosen, so a shot fired at the last moment does not pick one. */
const GUARD = 0.45;

const make = (tag: string, className: string, text = '') => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};

/** The three cards shown over the frozen street. */
export class LevelUpScreen {
  private readonly holder = document.getElementById('cards')!;
  private cards: HTMLElement[] = [];
  private selected = 0;
  private clicked: number | null = null;
  private guard = 0;

  constructor(private readonly onMove: () => void) { preloadIcons(); }

  private drawn = false;
  /** Has the browser draw three cards once, too faint to be seen, while a level loads. The first time takes it a third of a second. */
  async drawOnce(): Promise<void> {
    if (this.drawn) return;
    this.drawn = true;
    const page = this.holder.parentElement!, frame = () => new Promise((done) => requestAnimationFrame(done));
    this.cards = UPGRADES.slice(0, 3).map((u, i) => this.card(u, 0, i));
    this.holder.replaceChildren(...this.cards);
    this.select(1);
    page.classList.add('faint');
    // Until the last card has been dealt.
    for (const until = performance.now() + 500; performance.now() < until;) await frame();
    page.classList.remove('faint');
    this.holder.replaceChildren();
    this.cards = [];
  }

  open(world: World): void {
    const { progression: xp } = world;
    document.getElementById('levelup-title')!.textContent = `Level ${xp.choiceLevel}`;
    this.cards = world.offer!.map((u, i) => this.card(u, u ? xp.stacks(u.id) : 0, i));
    this.holder.replaceChildren(...this.cards);
    this.clicked = null;
    this.guard = GUARD;
    this.select(1);
  }

  /** Returns the chosen card, or null while the player is still deciding. */
  update(dt: number, input: FrameInput): number | null {
    this.guard -= dt;
    const clicked = this.clicked;
    this.clicked = null;
    if (input.menuStep) {
      const next = Math.min(this.cards.length - 1, Math.max(0, this.selected + input.menuStep));
      if (next !== this.selected) { this.select(next); this.onMove(); }
    }
    if (this.guard > 0) return null;
    return clicked ?? input.menuPick ?? (input.confirm ? this.selected : null);
  }

  private select(index: number): void {
    this.selected = index;
    this.cards.forEach((c, i) => c.classList.toggle('on', i === index));
  }

  private card(upgrade: Upgrade | null, owned: number, index: number): HTMLElement {
    const { id, name, text } = upgrade ?? OFFER.filler;
    const rarity = RARITIES[upgrade?.rarity ?? 'common'];
    const el = make('button', 'card') as HTMLButtonElement;
    el.type = 'button';
    el.tabIndex = -1;
    el.dataset.id = id;
    el.style.setProperty('--rarity', rarity.color);
    el.style.setProperty('--order', String(index));
    const icon = make('img', 'icon') as HTMLImageElement;
    icon.src = ICONS[id];
    icon.alt = '';
    icon.draggable = false;
    const kind = !upgrade ? 'Supplies' : upgrade.boss ? 'Boss' : upgrade.kind === 'stat' ? 'Stat' : 'Performance';
    el.append(icon, make('span', 'kind', upgrade ? `${rarity.name} · ${kind}` : kind), make('b', 'name', name), make('span', 'effect', text));
    if (upgrade) {
      const pips = make('span', 'pips');
      for (let i = 0; i < upgrade.maxStacks; i++) pips.append(make('i', i < owned ? 'owned' : i === owned ? 'next' : ''));
      el.append(pips, make('span', 'count', `${owned} of ${upgrade.maxStacks} owned`));
    }
    // Moving, not just being under the pointer, so a resting mouse does not fight the controller.
    el.addEventListener('pointermove', (e) => {
      if (index !== this.selected && Math.abs(e.movementX) + Math.abs(e.movementY) > 0) { this.select(index); this.onMove(); }
    });
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.button === 0) this.clicked = index;
    });
    return el;
  }
}
