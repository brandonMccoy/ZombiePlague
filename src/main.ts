import './style.css';
import { LEVEL } from './data/level';
import { loadModels } from './assets/models';
import { Input } from './input/input';
import { World } from './sim/world';
import { Sound } from './view/audio';
import { Hud, type Screen } from './view/hud';
import { LevelUpScreen } from './view/levelup';
import { PerfMonitor, ResolutionGovernor } from './view/perf';
import { SceneView } from './view/scene';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const input = new Input(canvas);
const hud = new Hud();
const sound = new Sound();
let world = new World(LEVEL, Date.now());
await loadModels();
document.body.removeAttribute('data-loading');
const view = new SceneView(canvas, world);
const perf = new PerfMonitor(view.renderer.getContext());
const governor = new ResolutionGovernor();
let screen: Screen = 'title';

const levelUp = new LevelUpScreen(() => sound.cardMove());

const go = (next: Screen) => { screen = next; hud.show(screen, world); };

function restart(): void {
  world = new World(LEVEL, Date.now());
  view.reset(world);
  go('playing');
}

/** Freezes the street and shows the next three cards, if a level up is waiting. */
function offerCards(): boolean {
  if (!world.openOffer()) return false;
  levelUp.open(world);
  go('levelup');
  return true;
}

function react(): void {
  const events = world.drainEvents();
  view.handle(events);
  let flesh = false;
  for (const e of events) {
    switch (e.type) {
      case 'shot': {
        sound.shot(e.weapon, world.progression.stats.fireRate);
        const heavy = e.weapon === 'shotgun';
        input.rumble(heavy ? 0.8 : 0.3, heavy ? 140 : 60);
        break;
      }
      case 'zombieHit': flesh = true; break;
      case 'zombieDied': sound.fall(); break;
      case 'zombieAlert': sound.groan(); break;
      case 'zombieSwing': sound.swing(); break;
      case 'empty': hud.toast('Out of ammo'); sound.click(); break;
      case 'reloaded': sound.reloaded(e.weapon); break;
      case 'switch': sound.swap(); break;
      case 'pickup':
        sound.pickup();
        if ('weapon' in e.kind) hud.toast(`${e.label} found`);
        break;
      case 'levelUp': sound.levelUp(); break;
      case 'explosion': sound.explosion(); input.rumble(0.7, 160); break;
      case 'shove': sound.shove(); break;
      case 'lastStand': hud.toast('Last Stand'); sound.levelUp(); break;
      case 'playerHurt': sound.hurt(); hud.flashHurt(); input.rumble(0.9, 180); break;
      case 'playerDied': sound.death(); input.rumble(1, 500); break;
    }
  }
  if (flesh) sound.flesh();
}

// For trying things from the browser console with `npm run dev`. Left out of builds.
if (import.meta.env.DEV) Object.assign(window, { game: { view, world: () => world, play: () => go('playing') } });

let last = performance.now();
let deadFor = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = now - last, started = performance.now();
  const dt = Math.min(0.05, elapsed / 1000);
  last = now;

  const controls = input.poll(() => view.aimAt(input.pointer));
  const { player, confirm, pause, togglePerf } = controls;
  if (screen === 'playing') {
    if (pause) go('paused');
    else {
      const steps = Math.max(1, Math.ceil(dt * 60));
      for (let i = 0; i < steps; i++) {
        world.step(player, dt / steps);
        // Button taps count once, not once per step.
        player.reload = false; player.cycleWeapon = 0; player.selectWeapon = null;
      }
      react();
      sound.reload(world.weapon.id, world.reloadProgress);
      if (world.player.dead) {
        deadFor += dt;
        // Leave time to see the fall, and to let go of the trigger.
        if (deadFor > 1.3) go('dead');
      } else {
        deadFor = 0;
        offerCards();
      }
    }
  } else if (screen === 'levelup') {
    const card = levelUp.update(dt, controls);
    if (card !== null) {
      world.chooseCard(card);
      sound.cardPick();
      if (!offerCards()) go('playing');
    }
  } else if (screen === 'paused') {
    if (pause || confirm) go('playing');
  } else if (confirm) {
    sound.unlock();
    if (screen === 'dead') restart();
    else go('playing');
  }

  hud.update(world, dt);
  hud.prompts(input.device, input.gamepadBlocked, sound.waiting);
  hud.crosshair(input.pointer.x, input.pointer.y);
  view.render(screen === 'paused' || screen === 'levelup' ? 0 : dt, input.device === 'gamepad');

  if (togglePerf) perf.toggle();
  // A longer gap means the tab was in the background, not that the game was slow.
  if (elapsed > 0 && elapsed < 400) {
    perf.update(elapsed, performance.now() - started, canvas.width, canvas.height);
    if (screen === 'playing' && governor.update(elapsed, elapsed / 1000)) view.setQuality(governor.scale);
  }
}

for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.unlock());
addEventListener('resize', () => view.resize());
addEventListener('blur', () => { if (screen === 'playing') go('paused'); });
go('title');
requestAnimationFrame(frame);

// Handle for browser tests and for poking at the game from the console.
Object.assign(window, { zombiePlague: { get world() { return world; }, get screen() { return screen; }, input, view } });
