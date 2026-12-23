import type { Device } from '../input/input';
import { WEAPONS } from '../data/weapons';
import type { World } from '../sim/world';

const $ = (id: string) => document.getElementById(id)!;

export type Screen = 'title' | 'playing' | 'paused' | 'dead';

/** Health, ammo, XP and menus, drawn as HTML over the game. */
export class Hud {
  private slotsKey = '';
  private toastTimer = 0;
  private hurt = 0;

  update(world: World, dt: number): void {
    const { player: p, progression: xp } = world, w = world.weapon;
    ($('health-fill') as HTMLElement).style.width = `${(p.health / xp.stats.maxHealth) * 100}%`;
    ($('armor-fill') as HTMLElement).style.width = `${(p.armor / xp.stats.maxArmor) * 100}%`;
    $('armor').hidden = p.armor <= 0;
    $('health-text').textContent = String(Math.ceil(p.health));
    ($('xp-fill') as HTMLElement).style.width = `${(xp.xp / xp.xpNeeded) * 100}%`;
    $('level').textContent = `Level ${xp.level}`;
    $('xp-text').textContent = `${xp.xp} / ${xp.xpNeeded} XP`;
    $('kills').textContent = String(world.kills);
    $('mag').textContent = p.reloading > 0 ? '…' : String(w.mag);
    $('reserve').textContent = w.reserve === Infinity ? '∞' : String(w.reserve);
    ($('reload-fill') as HTMLElement).style.width = p.reloading > 0 ? `${world.reloadProgress * 100}%` : '0';
    $('mag').classList.toggle('low', p.reloading === 0 && w.mag <= world.magCapacity(w.id) * 0.25);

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
    $('hurt').style.opacity = String(Math.max(this.hurt, danger));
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
    document.body.dataset.device = device;
    $('blocked').hidden = !blocked;
    $('silent').hidden = !silent;
  }

  crosshair(x: number, y: number): void {
    $('crosshair').style.transform = `translate(${((x + 1) / 2) * innerWidth}px, ${((1 - y) / 2) * innerHeight}px)`;
  }
}
