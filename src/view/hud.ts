import type { Device } from '../input/input';
import { WEAPONS, hasRounds, type WeaponDef } from '../data/weapons';
import { THROWABLES, THROWABLE_ORDER } from '../data/throwables';
import { bossName } from '../data/level';
import { AILMENTS, ELEMENTS, ELEMENT_IDS } from '../data/elements';
import { secondsLeft } from '../sim/ailments';
import type { World } from '../sim/world';

const elements = new Map<string, HTMLElement>();
function $(id: string): HTMLElement {
  let el = elements.get(id);
  if (!el) elements.set(id, (el = document.getElementById(id)!));
  return el;
}

const written = new Map<string, string>();
/** Runs `write` only when the value differs from last time, so the browser has less to lay out. */
function changed(key: string, value: string, write: (value: string) => void): void {
  if (written.get(key) === value) return;
  written.set(key, value);
  write(value);
}
const text = (id: string, value: string) => changed(id, value, (v) => { $(id).textContent = v; });
const width = (id: string, share: number) => changed(id, `${(share * 100).toFixed(1)}%`, (v) => { $(id).style.width = v; });

export type Screen = 'film' | 'start' | 'splash' | 'loading' | 'menu' | 'levels' | 'playing' | 'map' | 'paused' | 'levelup' | 'dead' | 'waves' | 'name' | 'over' | 'settings' | 'gallery' | 'quit';

/** What the box at the top says: the wave, what is left of the boss, or how far it is to go. */
export function scoreOf(world: World): { main: string; more: string } {
  const { goal } = world.level, { wave, boss } = world;
  if (wave) {
    const left = world.zombies.length + wave.coming.reduce((sum, g) => sum + g.count, 0);
    return { main: wave.number ? `Wave ${wave.number}` : 'Get ready', more: wave.rest > 0 ? `next in ${Math.ceil(wave.rest)}` : `${left} left` };
  }
  if (boss && boss.deadFor < 0) return { main: bossName(world.level)!, more: `${boss.alive.length} ${boss.alive.length === 1 ? 'head' : 'heads'} left` };
  const one = world.hauler ?? world.attendant ?? world.pumper ?? world.ratking ?? world.anchor ?? world.ringmaster ?? world.bear ?? world.captain;
  if (one?.alive) return { main: bossName(world.level)!, more: `${Math.ceil(one.share * 100)}% left` };
  // Nobody has to walk out of the ring or off the ice: the level ends by itself.
  const more = world.ringmaster || world.bear ? '' : boss ? 'to the end of the bridge' : world.hauler ? 'to the alley in the west' : world.attendant ? 'to the stairs' : world.pumper ? 'to the hole' : world.ratking ? 'to the ladder' : world.anchor ? 'to the park' : world.captain ? 'to the gate' : 'name' in goal ? `to ${goal.name}` : '';
  return { main: `${Math.round(world.toGoal ?? 0)} m`, more };
}

/** Health, ammo, XP and menus, drawn as HTML over the game. */
export class Hud {
  private slotsKey = '';
  private throwKey = '';
  private toastTimer = 0;
  private hurt = 0;
  /** Seconds each ailment began with, for its countdown bar. */
  private readonly full = { fire: 1, ice: 1, acid: 1, electric: 1 };

  constructor() {
    for (const id of ELEMENT_IDS) {
      const row = document.createElement('div');
      row.id = `ailment-${id}`; row.className = 'ailment'; row.hidden = true;
      row.style.setProperty('--element', ELEMENTS[id].color);
      row.innerHTML = `<span id="ailment-${id}-name"></span><div class="bar"><i id="ailment-${id}-fill"></i></div><span id="ailment-${id}-time"></span>`;
      $('ailments').append(row);
    }
  }

  update(world: World, dt: number): void {
    const { player: p, progression: xp } = world, w = world.weapon;
    width('health-fill', p.health / xp.stats.maxHealth);
    width('armor-fill', p.armor / xp.stats.maxArmor);
    $('armor').hidden = p.armor <= 0;
    text('health-text', String(Math.ceil(p.health)));
    for (const id of ELEMENT_IDS) {
      const left = secondsLeft(p.ailing, id), buildup = p.ailing.buildup[id], row = $(`ailment-${id}`);
      row.hidden = left <= 0 && buildup < 0.01;
      if (row.hidden) { this.full[id] = 0; continue; }
      this.full[id] = left > 0 ? Math.max(this.full[id], left) : 0;
      row.classList.toggle('on', left > 0);
      text(`ailment-${id}-name`, left > 0 ? AILMENTS[id].name : ELEMENTS[id].name);
      width(`ailment-${id}-fill`, left > 0 ? left / this.full[id] : buildup);
      text(`ailment-${id}-time`, left > 0 ? `${left.toFixed(1)}s` : '');
    }
    width('xp-fill', xp.xp / xp.xpNeeded);
    text('level', `Level ${xp.level}`);
    text('xp-text', `${xp.xp} / ${xp.xpNeeded} XP`);
    const score = scoreOf(world);
    text('score-main', score.main);
    text('score-more', score.more);
    // A gun loaded shell by shell can fire at any point, so its count stays on show.
    const { shells }: WeaponDef = WEAPONS[w.id], reloading = p.reloading > 0;
    text('mag', reloading && !shells ? '…' : String(w.mag));
    text('reserve', w.reserve === Infinity ? '∞' : String(w.reserve));
    width('reload-fill', !reloading ? 0 : shells ? (w.mag + world.reloadProgress) / world.magCapacity(w.id) : world.reloadProgress);
    $('mag').classList.toggle('low', (!reloading || !!shells) && w.mag <= world.magCapacity(w.id) * 0.25);

    const key = p.weapons.map((o) => o.id + hasRounds(o)).join() + p.current;
    if (key !== this.slotsKey) {
      this.slotsKey = key;
      $('slots').replaceChildren(...p.weapons.map((o, i) => {
        const el = document.createElement('span');
        el.textContent = WEAPONS[o.id].name;
        el.className = i === p.current ? 'on' : hasRounds(o) ? '' : 'none';
        return el;
      }));
    }

    const pouch = THROWABLE_ORDER.map((id) => p.throwables[id]).join() + p.throwable;
    if (pouch !== this.throwKey) {
      this.throwKey = pouch;
      $('throwables').replaceChildren(...THROWABLE_ORDER.map((id) => {
        const el = document.createElement('span'), count = document.createElement('b');
        el.textContent = THROWABLES[id].name.replace(' grenade', '');
        count.textContent = String(p.throwables[id]);
        el.append(count);
        el.className = p.throwables[id] === 0 ? 'none' : id === p.throwable ? 'on' : '';
        el.style.setProperty('--kind', THROWABLES[id].color);
        return el;
      }));
    }

    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    const danger = p.health < xp.stats.maxHealth * 0.3 && !p.dead ? 0.35 : 0;
    changed('hurt', Math.max(this.hurt, danger).toFixed(2), (v) => { $('hurt').style.opacity = v; });
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) $('toast').classList.remove('on');
  }

  flashHurt(): void { this.hurt = 0.9; }

  toast(text: string, seconds = 2.2): void {
    $('toast').textContent = text;
    $('toast').classList.add('on');
    this.toastTimer = seconds;
  }

  /** Lays black over the picture, 0 to 1. */
  shade(black: number): void { changed('shade', black.toFixed(3), (v) => { $('shade').style.opacity = v; }); }

  /** An arrow at the edge of the screen toward what `name` stands for, while that is out of view. `at` is where it is on the screen. */
  pointer(name: string | null, at: { x: number; y: number }, metres: number): void {
    const inView = Math.abs(at.x) < 0.94 && Math.abs(at.y) < 0.9;
    $('pointer').hidden = !name || inView;
    if (!name || inView) return;
    // Shorter at the bottom and top, where the bars and the ammo are.
    const shrink = Math.min(0.88 / Math.max(Math.abs(at.x), 1e-6), 0.62 / Math.max(Math.abs(at.y), 1e-6));
    $('pointer').style.transform = `translate(${((at.x * shrink + 1) / 2) * innerWidth}px, ${((1 - at.y * shrink) / 2) * innerHeight}px) translate(-50%, -50%)`;
    $('pointer-arrow').style.transform = `rotate(${Math.atan2(at.x * innerWidth, at.y * innerHeight)}rad)`;
    text('pointer-name', `${name} ${Math.round(metres)} m`);
  }

  show(screen: Screen, world: World): void {
    document.body.dataset.screen = screen;
    if (screen === 'dead') {
      const m = Math.floor(world.time / 60), s = String(Math.floor(world.time % 60)).padStart(2, '0');
      document.querySelector('#menu-dead .result')!.textContent = `You lasted ${m}:${s}. You put down ${world.kills} ${world.kills === 1 ? 'zombie' : 'zombies'} and reached level ${world.progression.level}.`;
    }
  }

  /** `silent` is when the browser refused to play sound at the first press. */
  prompts(device: Device, blocked: boolean, silent: boolean): void {
    changed('device', device, (v) => { document.body.dataset.device = v; });
    $('blocked').hidden = !blocked;
    $('silent').hidden = !silent;
  }

  crosshair(x: number, y: number): void {
    $('crosshair').style.transform = `translate(${((x + 1) / 2) * innerWidth}px, ${((1 - y) / 2) * innerHeight}px)`;
  }
}
