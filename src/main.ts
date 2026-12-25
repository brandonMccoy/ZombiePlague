import './style.css';
import { loadSettings, saveSettings } from './data/settings';
import { LEVELS, MENU_SCENE } from './data/levels';
import { continued, levelAfter, loadSave, newGame, replayed, storeSave, won, type Session } from './data/save';
import { loadDog } from './assets/dog';
import { loadModels } from './assets/models';
import { loadPeople } from './assets/people';
import { Input } from './input/input';
import { World } from './sim/world';
import { Sound } from './view/audio';
import { Display } from './view/display';
import { Hud, type Screen } from './view/hud';
import { LevelUpScreen } from './view/levelup';
import { Menu, type MenuItem } from './view/menu';
import { PerfMonitor, ResolutionGovernor } from './view/perf';
import { SceneView } from './view/scene';
import { SettingsScreen } from './view/settings';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const input = new Input(canvas);
const hud = new Hud();
const sound = new Sound();
const settings = loadSettings();
sound.apply(settings);
let save = loadSave();
let session: Session = newGame();
/** The street behind the menu. It never moves on, and the hero in it carries what was saved. */
function menuWorld(): World {
  const w = new World(LEVELS[0].def, Date.now(), save.run?.carried), p = w.player, { x, z, facing, dead } = MENU_SCENE;
  p.x = x; p.z = z; p.heading = facing * Math.PI / 180;
  const turn = p.heading + 0.56, sin = Math.sin(turn), cos = Math.cos(turn); // Seen from the menu's camera.
  w.zombies = [];
  for (const [kind, behind, side] of dead) w.addZombie(kind, x - sin * behind + cos * side, z - cos * behind - sin * side, 'idle').heading = turn;
  return w;
}
let world = menuWorld();
document.getElementById('version')!.textContent = `v${__VERSION__} beta`;
for (const list of document.querySelectorAll('#menu-start dl')) document.getElementById('menu-paused')!.append(list.cloneNode(true));
await Promise.all([loadModels(), loadPeople(), loadDog()]);
document.body.removeAttribute('data-loading');
const view = new SceneView(canvas, world);
const perf = new PerfMonitor(view.renderer.getContext());
const governor = new ResolutionGovernor();
let screen: Screen = 'start';
/** Seconds since the player died. */
let deadFor = 0;

const levelUp = new LevelUpScreen(() => sound.cardMove());

const go = (next: Screen) => {
  screen = next;
  view.portrait = screen === 'start' || screen === 'splash' || screen === 'menu' || screen === 'levels' || screen === 'quit' || (screen === 'settings' && settingsFrom === 'menu');
  hud.show(screen, world);
};

const display = new Display(() => {
  settings.display = 'windowed';
  saveSettings(settings);
  settingsScreen.refresh();
  // Where Esc leaves full screen, the game never hears of it.
  if (screen === 'playing') pause();
});
/** The screen the settings were opened from. */
let settingsFrom: 'menu' | 'paused' = 'menu';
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
  if (screen !== 'menu' && screen !== 'paused') return;
  settingsFrom = screen;
  sound.unlock();
  settingsScreen.open();
  go('settings');
}
// Full screen from last time comes back with the first press, the soonest a browser allows.
if (settings.display === 'fullscreen') display.apply('fullscreen');

// ---- menus

const menus = Object.fromEntries((['main', 'levels', 'paused', 'dead', 'beaten'] as const).map((id) => [id, new Menu(`menu-${id}`, () => sound.cardMove())])) as Record<'main' | 'levels' | 'paused' | 'dead' | 'beaten', Menu>;
/** Choosing something makes a sound. */
const item = (label: string, press: () => void, more: Partial<MenuItem> = {}): MenuItem => ({ label, press: () => { sound.cardPick(); press(); }, ...more });

/** Puts a fresh street in place. */
function stage(next: World): void {
  world = next;
  view.reset(world);
  sound.clear();
  deadFor = 0;
}

function play(next: Session): void {
  session = next;
  stage(new World(session.level.def, Date.now(), session.carried));
  go('playing');
  const { goal } = world.level;
  hud.toast('kills' in goal ? `Put down ${goal.kills} zombies` : `Reach ${goal.name}`);
}

function fillMain(selected?: number): void {
  const next = continued(save);
  menus.main.open([
    item('Start new game', () => play(newGame()), { hint: save.run ? 'Starts over with a pistol. Your saved game stays until you beat a level.' : 'One pistol, and a city full of the dead.' }),
    item('Continue game', () => { const at = continued(save); if (at) play(at); }, {
      off: !next, note: next?.level.name ?? 'No saved game', hint: levelAfter(next?.beaten ?? []) ? 'Goes on from the last level you beat.' : 'You have beaten every level there is so far. Play the last one again with your gear.',
    }),
    item('Level selection', openLevels, { hint: 'Play a level you have beaten again.' }),
    item('Settings', openSettings, { hint: 'Sound and video.' }),
    item('Quit', quit, { hint: 'Closes this tab.' }),
  ], selected ?? (next ? 1 : 0));
}

function openMain(selected?: number): void { fillMain(selected); go('menu'); }

function leaveGame(): void { stage(menuWorld()); openMain(); }

/** For trying a level out: index.html#all-levels opens every one of them. */
const allLevels = location.hash === '#all-levels';

function openLevels(): void {
  menus.levels.open([
    ...LEVELS.map((level, i) => {
      const beaten = save.beaten.includes(level.id);
      return item(`${i + 1}. ${level.name}`, () => play(replayed(save, level)), { off: !beaten && !allLevels, note: beaten ? 'Beaten' : allLevels ? 'Open for testing' : 'Locked', hint: 'Starts with your saved gear. A replay does not change your saved game.' });
    }),
    item('Back', () => openMain(2), { hint: save.beaten.length ? '' : 'Beat a level to unlock it here.' }),
  ]);
  go('levels');
}

function pause(): void {
  menus.paused.open([
    item('Resume', () => go('playing')),
    item('Settings', openSettings),
    item('Main menu', leaveGame, { hint: 'Ends this level. What you did in it is not saved.' }),
  ]);
  go('paused');
}

function die(): void {
  menus.dead.open([
    item('Try again', () => play(session), { hint: 'Starts this level over.' }),
    item('Main menu', leaveGame),
  ], 0, 0.4);
  go('dead');
}

function win(): void {
  save = won(save, session, world.carry());
  const kept = storeSave(save), next = session.replay ? null : levelAfter(save.run!.beaten);
  const saved = !kept ? 'This browser refuses to save. Your progress lasts until you close the tab.' : session.replay ? '' : 'Your game is saved.';
  menus.beaten.open([
    ...(next ? [item('Next level', () => play(continued(save)!), { note: next.name, hint: saved })] : [item('Play again', () => play(session.replay ? session : continued(save)!), { hint: saved })]),
    item('Main menu', leaveGame, { hint: saved }),
  ], 0, 0.6);
  sound.levelUp();
  go('beaten');
}

/** A browser closes a tab for a page only if nothing else was opened in it before. The goodbye screen is for when it will not. */
function quit(): void { go('quit'); window.close(); }

// ---- the opening

// Loaded this way so the game also builds without it.
const splashes = import.meta.glob<{ playSplash(host: { renderer: SceneView['renderer']; audio: Sound['outputs'] }): { done: Promise<void>; skip(): void } }>('./view/splash.ts', { eager: true });
let splash: { done: Promise<void>; skip(): void } | null = null;
let starting = false, refused = false;

/** The first press. Browsers keep sound off until then, and some do not count a controller. */
async function start(): Promise<void> {
  if (starting) return;
  starting = true;
  sound.unlock();
  for (let i = 0; i < 12 && sound.waiting; i++) await new Promise((done) => setTimeout(done, 50));
  if (sound.waiting && !refused) { refused = true; starting = false; return; }
  fillMain();
  go('splash');
  try {
    splash = Object.values(splashes)[0]?.playSplash({ renderer: view.renderer, audio: sound.outputs }) ?? null;
    await splash?.done;
  } catch (error) { console.error('The splash screen failed', error); }
  splash = null;
  go('menu');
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
if (import.meta.env.DEV) Object.assign(window, { game: { view, world: () => world, levels: LEVELS, play: (level = LEVELS[0]) => play({ ...newGame(), level }) } });

let last = performance.now();
let lateFrames = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = now - last, started = performance.now();
  const dt = Math.min(0.05, Math.max(0, elapsed / 1000)); // The first frame can be stamped before the page finished loading.
  last = now;

  const controls = input.poll(() => view.aimAt(input.pointer), () => view.spotAt(input.pointer));
  const { player, confirm, togglePerf } = controls;
  if (screen === 'playing') {
    if (controls.pause) pause();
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
        if (deadFor > 1.3) die();
      } else {
        deadFor = 0;
        if (!offerCards() && world.beaten) win();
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
  } else if (controls.settings && (screen === 'menu' || screen === 'paused')) {
    openSettings();
  } else if (screen === 'start') {
    if (confirm) void start();
  } else if (screen === 'splash') {
    if (confirm || controls.back) splash?.skip();
  } else if (screen === 'quit') {
    if (confirm || controls.back) openMain();
  } else if (screen === 'paused') {
    if (controls.pause || controls.back) go('playing');
    else menus.paused.update(dt, controls);
  } else if (screen === 'levels' && controls.back) {
    openMain(2);
  } else {
    menus[screen === 'menu' ? 'main' : screen].update(dt, controls);
  }

  sound.spin(screen === 'playing' ? world.player.spin : 0);
  const still = screen === 'settings' ? settingsFrom : screen;
  sound.music(world, still === 'playing' ? 'play' : still === 'paused' || still === 'levelup' ? 'held'
    : still === 'menu' || still === 'levels' ? 'menu' : still === 'dead' || still === 'beaten' ? 'quiet' : 'off', dt);
  hud.update(world, dt);
  hud.prompts(input.device, input.gamepadBlocked, refused && screen === 'start' && sound.waiting);
  hud.crosshair(input.pointer.x, input.pointer.y);
  const frozen = screen === 'paused' || screen === 'levelup' || (screen === 'settings' && settingsFrom === 'paused');
  // The splash film covers the street, so a few pictures a second are enough to have the menu ready beneath it.
  if (screen !== 'splash') view.render(frozen ? 0 : dt, input.device === 'gamepad' && screen === 'playing');
  else if (++lateFrames % 6 === 0) view.render(dt * 6, false);

  if (togglePerf) perf.toggle();
  // A longer gap means the tab was in the background, not that the game was slow.
  if (elapsed > 0 && elapsed < 400) {
    perf.update(elapsed, performance.now() - started, canvas.width, canvas.height);
    if (screen === 'playing' && governor.update(elapsed, elapsed / 1000)) view.setQuality(governor.scale);
  }
}

for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.unlock());
addEventListener('resize', () => view.resize());
addEventListener('blur', () => { if (screen === 'playing') pause(); });
go('start');
requestAnimationFrame(frame);

// Handle for browser tests and for poking at the game from the console.
Object.assign(window, { zombiePlague: { get world() { return world; }, get screen() { return screen; }, input, view, levels: LEVELS, play: (level = LEVELS[0]) => play({ ...newGame(), level }) } });
