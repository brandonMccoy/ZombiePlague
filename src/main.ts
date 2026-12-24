import './style.css';
import { loadSettings, saveSettings } from './data/settings';
import { LEVEL } from './data/level';
import { loadDog } from './assets/dog';
import { loadModels } from './assets/models';
import { loadPeople } from './assets/people';
import { Input } from './input/input';
import { World } from './sim/world';
import { Sound } from './view/audio';
import { Display } from './view/display';
import { Hud, type Screen } from './view/hud';
import { LevelUpScreen } from './view/levelup';
import { PerfMonitor, ResolutionGovernor } from './view/perf';
import { SceneView } from './view/scene';
import { SettingsScreen } from './view/settings';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const input = new Input(canvas);
const hud = new Hud();
const sound = new Sound();
const settings = loadSettings();
sound.apply(settings);
let world = new World(LEVEL, Date.now());
await Promise.all([loadModels(), loadPeople(), loadDog()]);
document.body.removeAttribute('data-loading');
const view = new SceneView(canvas, world);
const perf = new PerfMonitor(view.renderer.getContext());
const governor = new ResolutionGovernor();
let screen: Screen = 'title';

const levelUp = new LevelUpScreen(() => sound.cardMove());

const go = (next: Screen) => { screen = next; hud.show(screen, world); };

const display = new Display(() => {
  settings.display = 'windowed';
  saveSettings(settings);
  settingsScreen.refresh();
  // Where Esc leaves full screen, the game never hears of it.
  if (screen === 'playing') go('paused');
});
/** The screen the settings were opened from. */
let settingsFrom: 'title' | 'paused' = 'title';
const settingsScreen = new SettingsScreen(settings, {
  change(key) {
    saveSettings(settings);
    if (key === 'display') display.apply(settings.display);
    else sound.apply(settings);
    sound.cardMove();
  },
  move: () => sound.cardMove(),
  test: () => sound.test(),
  testSpot: () => sound.testSpot,
  displayNote: () => !display.possible ? 'This page is not allowed to go full screen. Open the game in its own browser tab.'
    : display.waiting ? 'Your browser needs a key press or a click before it goes full screen.' : '',
});
function openSettings(): void {
  if (screen !== 'title' && screen !== 'paused') return;
  settingsFrom = screen;
  sound.unlock();
  settingsScreen.open();
  go('settings');
}
// On press, because the title moves when its note about sound goes away, and a click would then miss the button.
for (const button of document.querySelectorAll('.open-settings')) button.addEventListener('pointerdown', openSettings);
// Full screen from last time comes back with the first press, the soonest a browser allows.
if (settings.display === 'fullscreen') display.apply('fullscreen');

function restart(): void {
  world = new World(LEVEL, Date.now());
  view.reset(world);
  sound.clear();
  go('playing');
}

/** Freezes the street and shows the next three cards, if a level up is waiting. */
function offerCards(): boolean {
  if (!world.openOffer()) return false;
  levelUp.open(world);
  go('levelup');
  return true;
}

function react(dt: number): void {
  const events = world.drainEvents();
  view.handle(events);
  for (const e of events) {
    switch (e.type) {
      case 'shot': {
        sound.shot(e.weapon, world.progression.stats.fireRate);
        const heavy = e.weapon === 'shotgun';
        input.rumble(heavy ? 0.8 : e.weapon === 'minigun' ? 0.5 : e.weapon === 'flamethrower' ? 0.18 : 0.3, heavy ? 140 : 60);
        break;
      }
      case 'empty': hud.toast('Out of ammo'); sound.click(); break;
      case 'reloaded': sound.reloaded(e.weapon); break;
      case 'switch': sound.swap(); break;
      case 'pickup':
        sound.pickup(e.kind);
        if ('weapon' in e.kind) hud.toast(`${e.label} found`);
        break;
      case 'levelUp': sound.levelUp(); break;
      case 'explosion': input.rumble(0.7, 160); break;
      case 'thrown': input.rumble(0.25, 60); break;
      case 'swapThrowable': sound.swapThrowable(); break;
      case 'blast': input.rumble(e.kind === 'frag' ? 0.9 : 0.5, e.kind === 'frag' ? 260 : 160); break;
      case 'detonated': { const near = 1 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 24; if (near > 0) input.rumble(near, 280); break; }
      case 'lastStand': hud.toast('Last Stand'); sound.lastStand(); break;
      case 'burst': input.rumble(0.6, 200); break;
      case 'playerHurt': sound.hurt(!!e.slow); hud.flashHurt(); input.rumble(e.slow ? 0.4 : 0.9, e.slow ? 90 : 180); break;
      case 'playerDied': sound.death(); input.rumble(1, 500); break;
    }
  }
  sound.streets(world, events, dt);
}

// For trying things from the browser console with `npm run dev`. Left out of builds.
if (import.meta.env.DEV) Object.assign(window, { game: { view, world: () => world, play: () => go('playing') } });

let last = performance.now();
let deadFor = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = now - last, started = performance.now();
  const dt = Math.min(0.05, Math.max(0, elapsed / 1000)); // The first frame can be stamped before the page finished loading.
  last = now;

  const controls = input.poll(() => view.aimAt(input.pointer), () => view.spotAt(input.pointer));
  const { player, confirm, pause, togglePerf } = controls;
  if (screen === 'playing') {
    if (pause) go('paused');
    else {
      const steps = Math.max(1, Math.ceil(dt * 60));
      for (let i = 0; i < steps; i++) {
        world.step(player, dt / steps);
        // Button taps count once, not once per step.
        player.reload = false; player.cycleWeapon = 0; player.selectWeapon = null; player.cycleThrowable = false;
      }
      react(dt);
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
  } else if (screen === 'settings') {
    if (settingsScreen.update(dt, controls)) { sound.endTest(); go(settingsFrom); }
  } else if (controls.settings && (screen === 'title' || screen === 'paused')) {
    openSettings();
  } else if (screen === 'paused') {
    if (pause || confirm) go('playing');
  } else if (confirm) {
    sound.unlock();
    if (screen === 'dead') restart();
    else go('playing');
  }

  sound.spin(screen === 'playing' ? world.player.spin : 0);
  const still = screen === 'settings' ? settingsFrom : screen;
  sound.music(world, still === 'playing' ? 'play' : still === 'paused' || still === 'levelup' ? 'held' : 'quiet', dt);
  hud.update(world, dt);
  hud.prompts(input.device, input.gamepadBlocked, sound.waiting);
  hud.crosshair(input.pointer.x, input.pointer.y);
  view.render(screen === 'paused' || screen === 'levelup' || (screen === 'settings' && settingsFrom === 'paused') ? 0 : dt, input.device === 'gamepad');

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
