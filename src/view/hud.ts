import type { Device } from '../input/input';
import { WEAPONS, type WeaponDef } from '../data/weapons';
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

export type Screen = 'title' | 'playing' | 'paused' | 'levelup' | 'dead';

/** Health, ammo, XP and menus, drawn as HTML over the game. */
export class Hud {
  private slotsKey = '';
  private toastTimer = 0;
  private hurt = 0;

  update(world: World, dt: number): void {
    const { player: p, progression: xp } = world, w = world.weapon;
    width('health-fill', p.health / xp.stats.maxHealth);
    width('armor-fill', p.armor / xp.stats.maxArmor);
    $('armor').hidden = p.armor <= 0;
    text('health-text', String(Math.ceil(p.health)));
    width('xp-fill', xp.xp / xp.xpNeeded);
    text('level', `Level ${xp.level}`);
    text('xp-text', `${xp.xp} / ${xp.xpNeeded} XP`);
    text('kills', String(world.kills));
    // A gun loaded shell by shell can fire at any point, so its count stays on show.
    const { shells }: WeaponDef = WEAPONS[w.id], reloading = p.reloading > 0;
    text('mag', reloading && !shells ? '…' : String(w.mag));
    text('reserve', w.reserve === Infinity ? '∞' : String(w.reserve));
    width('reload-fill', !reloading ? 0 : shells ? (w.mag + world.reloadProgress) / world.magCapacity(w.id) : world.reloadProgress);
    $('mag').classList.toggle('low', (!reloading || !!shells) && w.mag <= world.magCapacity(w.id) * 0.25);

    const key = p.weapons.map((o) => o.id).join() + p.current;
    if (key !== this.slotsKey) {
      this.slotsKey = key;
      $('slots').replaceChildren(...p.weapons.map((o, i) => {
        const el = document.createElement('span');
        el.textContent = WEAPONS[o.id].name;
        el.className = i === p.current ? 'on' : '';
        return el;
      }));
    }

    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    const danger = p.health < xp.stats.maxHealth * 0.3 && !p.dead ? 0.35 : 0;
    changed('hurt', Math.max(this.hurt, danger).toFixed(2), (v) => { $('hurt').style.opacity = v; });
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) $('toast').classList.remove('on');
  }

  flashHurt(): void { this.hurt = 0.9; }

  toast(text: string): void {
    $('toast').textContent = text;
    $('toast').classList.add('on');
    this.toastTimer = 2.2;
  }

  show(screen: Screen, world: World): void {
    document.body.dataset.screen = screen;
    if (screen === 'dead') {
      const m = Math.floor(world.time / 60), s = String(Math.floor(world.time % 60)).padStart(2, '0');
      $('result').textContent = `You lasted ${m}:${s}, put down ${world.kills} ${world.kills === 1 ? 'zombie' : 'zombies'} and reached level ${world.progression.level}.`;
    }
  }

  prompts(device: Device, blocked: boolean, silent: boolean): void {
    changed('device', device, (v) => { document.body.dataset.device = v; });
    $('blocked').hidden = !blocked;
    $('silent').hidden = !silent;
  }

  crosshair(x: number, y: number): void {
    $('crosshair').style.transform = `translate(${((x + 1) / 2) * innerWidth}px, ${((1 - y) / 2) * innerHeight}px)`;
  }
}
