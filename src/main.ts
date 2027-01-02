import { LINES } from './data/park';
import './style.css';
import title from './assets/title.webp?inline';
import { loadSettings, saveSettings } from './data/settings';
import { LEVELS, MENU_SCENE, menuDead, WAVES_ENTRY } from './data/levels';
import { bossName, floorOf, hasBoss, type LevelDef } from './data/level';
import { DARK, WAKES, WRECK } from './data/rescue';
import { loadRecords, NO_RECORD, storeRecords, withResult } from './data/records';
import { loadScores, placeOf, storeScores, withScore, type Score } from './data/scores';
import { bossStart, continued, fromTheStart, levelAfter, loadSave, lost, newGame, onward, reached, replayed, storeSave, tally, waveGame, won, type Session } from './data/save';
import { WEAPONS } from './data/weapons';
import { gather, loadBasics, needsOf } from './assets/supplies';
import { Input } from './input/input';
import { Discovery } from './sim/discovery';
import { World } from './sim/world';
import { Sound } from './view/audio';
import { Display } from './view/display';
import { Gallery } from './view/gallery/gallery';
import { Hud, type Screen } from './view/hud';
import { comingTo, escapeReady, Reel, rehearse, rescueReady, type Title, type Waking } from './view/film/reel';
import { LevelUpScreen } from './view/levelup';
import { Dossier, timeOf } from './view/dossier';
import { flowTo } from './view/loading';
import { MapView } from './view/map';
import { Menu, type MenuItem } from './view/menu';
import { PerfMonitor, ResolutionGovernor } from './view/perf';
import { SceneView } from './view/scene';
import { NameScreen, clock, showScores } from './view/scores';
import { SettingsScreen } from './view/settings';
import { Curve } from './view/curve';
import { Glass } from './view/glass';
import { bend, unbend, type Point } from './view/tube';

// Set here, so the build holds the picture once for the menus and the splash film.
for (const img of document.querySelectorAll<HTMLImageElement>('.title img')) img.src = title;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const input = new Input(canvas);
const hud = new Hud();
const sound = new Sound();
const settings = loadSettings();
sound.apply(settings);
// The loading screen is on the television already.
const glass = new Glass(), curve = new Curve();
function television(): void {
  const crt = settings.crt === 'on';
  glass.show(crt); curve.show(crt);
  document.body.classList.toggle('crt', crt);
  document.body.classList.toggle('vhs', settings.vhs === 'on' && settings.wear > 0);
  // The words wear out with the picture.
  const { wear } = settings, set = (id: string, name: string, value: string) => document.getElementById(id)!.setAttribute(name, value);
  set('tape-red', 'stdDeviation', `${2.1 * wear} ${0.27 * wear}`); set('tape-lag', 'dx', String(2.4 * wear)); set('tape-rest', 'stdDeviation', `${wear} ${0.27 * wear}`);
}
television();
/** On the curved glass, the street under the mouse is not where it would be on a flat one. */
const under = (p: Point): Point => (settings.crt === 'on' ? bend(p, innerWidth, innerHeight) : p);
let save = loadSave();
let records = loadRecords();
const scores = loadScores();
let session: Session = newGame();
/** The street behind the menu. It never moves on, and the hero in it carries what was saved. */
function menuWorld(): World {
  const w = new World(WAVES_ENTRY.def, Date.now(), save.run?.carried), p = w.player, { x, z, facing } = MENU_SCENE;
  p.x = x; p.z = z; p.heading = facing * Math.PI / 180;
  w.zombies = [];
  for (const o of menuDead()) w.addZombie(o.kind, o.x, o.z, 'idle').heading = o.heading;
  return w;
}
let world = menuWorld();
let found = new Discovery(world.level);
const map = new MapView();
map.reset(world, found);
document.getElementById('version')!.textContent = `v${__VERSION__} beta${__TRIAL__ && `, ${__TRIAL__}`}`;
// How far along each step is, and about how long it takes, both as measured in Chrome.
/** A pack is missing, so there is nothing to go on with. */
const broken = (error: unknown): void => { console.error('The game cannot go on', error); document.getElementById('broken')!.hidden = false; };
addEventListener('unhandledrejection', (e) => { if (document.body.hasAttribute('data-loading')) broken(e.reason); });
await flowTo(0.38, 700);
const [settle] = await Promise.all([gather(world.level), loadBasics()]);
settle();
await flowTo(0.58, 700);
const view = new SceneView(canvas, world);
await view.warmUp(async (share) => {
  if (share < 1) void flowTo(0.58 + 0.3 * share, 400);
  else await flowTo(0.97, 1300);
});
await flowTo(1, 250);
await new Promise((done) => setTimeout(done, 350));
input.poll(() => ({ x: 0, z: 1 })); // Forgets what was pressed too early.
document.body.removeAttribute('data-loading');
view.bars.on = settings.bars === 'on';
view.watchOn(settings.vhs === 'on' && settings.wear > 0, settings.crt === 'on', settings.wear);
const perf = new PerfMonitor(view.renderer.getContext());
perf.show(settings.diagnostics === 'on');
const governor = new ResolutionGovernor();
let screen: Screen = 'start';
/** Seconds since the player died. */
let deadFor = 0;

const levelUp = new LevelUpScreen(() => sound.cardMove());
const nameScreen = new NameScreen({ move: () => sound.cardMove(), pick: () => sound.cardPick() });

const go = (next: Screen) => {
  screen = next;
  view.portrait = screen === 'start' || screen === 'splash' || screen === 'menu' || screen === 'levels' || screen === 'waves' || screen === 'gallery' || screen === 'quit' || (screen === 'settings' && settingsFrom === 'menu');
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
    else if (key === 'bars') view.bars.on = settings.bars === 'on';
    else if (key === 'diagnostics') perf.show(settings.diagnostics === 'on');
    else if (key === 'vhs' || key === 'wear' || key === 'crt') { television(); view.watchOn(settings.vhs === 'on' && settings.wear > 0, settings.crt === 'on', settings.wear); }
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

const menus = Object.fromEntries((['main', 'levels', 'paused', 'dead', 'waves', 'over'] as const).map((id) => [id, new Menu(`menu-${id}`, () => sound.cardMove())])) as Record<'main' | 'levels' | 'paused' | 'dead' | 'waves' | 'over', Menu>;
/** Choosing something makes a sound. */
const item = (label: string, press: () => void, more: Partial<MenuItem> = {}): MenuItem => ({ label, press: () => { sound.cardPick(); press(); }, ...more });

/** Puts a fresh street in place. */
function stage(next: World): void {
  world = next;
  found = new Discovery(world.level);
  map.reset(world, found);
  view.reset(world);
  governor.start();
  sound.clear();
  deadFor = 0;
  flight = null;
}

function play(next: Session): void {
  session = next;
  stage(new World(session.level.def, Date.now(), session.carried, session.atBoss));
  go('playing');
  const { goal } = world.level;
  if (world.opening !== null) hud.toast('Dodge to skip');
  else if ('name' in goal && !session.atBoss) hud.toast(`Reach ${goal.name}`);
}

/** Another street takes a few seconds to read and to build, and the page stands still meanwhile. So it says so first. */
function load(level: LevelDef, then: () => void | Promise<void>): void {
  if (level === world.level) { void then(); return; }
  go('loading');
  // The first of these still comes before the word is on the screen.
  // A window that is covered gets no more frames, but should go on loading.
  const shown = new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))), covered = new Promise((done) => setTimeout(done, 500));
  void Promise.race([shown, covered]).then(() => bring(level)).then(() => { void then(); }, broken);
}
/** Reads what a level needs that is not here yet, and puts it in place of what the last one needed. */
async function bring(level: LevelDef): Promise<void> {
  const [settle] = await Promise.all([gather(level), sound.gather(needsOf(level).sounds)]);
  settle();
}
const rehearsedBosses = new Set<LevelDef>();
/** Fights the boss once behind the word on the screen, or his scenes would halt wherever something is seen for the first time. */
async function rehearseBoss(level: LevelDef): Promise<void> {
  if (!hasBoss(level) || rehearsedBosses.has(level)) return;
  rehearsedBosses.add(level);
  if (screen !== 'film') go('loading');
  try { await view.rehearse((atBoss) => new World(level, 1, null, atBoss)); } catch (error) { console.error('The boss could not be rehearsed', error); }
}
/** The film that ends this level, if there is one and all that plays in it is here. */
const filmOf = (): Title | null => (world.level.roof && rescueReady() ? 'rescue' : world.level.finale === 'escape' && escapeReady() ? 'escape' : null);
/** The roof and the big top lead into a film, which is drawn once behind the word on the screen. */
const begin = (next: Session) => load(next.level.def, async () => {
  await rehearseBoss(next.level.def);
  play(next);
  // A rehearsal has shown everyone who lives there.
  if (!hasBoss(next.level.def) && view.strangers()) { go('loading'); await view.warmUp(async () => {}); go('playing'); }
  const title = filmOf();
  if (!title) return;
  go('loading');
  view.film = { draw() {} };
  const mine = world;
  void rehearse(view.lend(), title).catch((error) => console.error('The film cannot be shown', error)).then(() => { view.film = null; if (world === mine) go('playing'); });
});

function fillMain(selected?: number): void {
  const next = continued(save), boss = next?.atBoss ? bossName(next.level.def) : null;
  menus.main.open([
    item('Start new game', () => begin(newGame()), { hint: save.run ? 'Starts over with a pistol. Your saved game stays until you beat a level.' : 'One pistol, and a city full of the dead.' }),
    item('Continue game', () => { const at = continued(save); if (at) begin(at); }, {
      off: !next, note: boss ?? next?.level.name ?? 'No saved game', hint: boss ? `Goes on from the boss of ${next!.level.name}.` : levelAfter(next?.beaten ?? []) ? 'Goes on from the last level you beat.' : 'You have beaten every level there is so far. Play the last one again with your gear.',
    }),
    item('Zombie Waves', openWaves, { hint: 'Endless waves, each worse than the last. See how far you get.' }),
    item('Level selection', openLevels, { hint: 'Play a level you have beaten again, or go straight to its boss.' }),
    item('Gallery', openGallery, { hint: 'Characters, music and concept art.' }),
    item('Settings', openSettings, { hint: 'Sound and video.' }),
    item('Quit', quit, { hint: 'Closes this tab.' }),
  ], selected ?? (next ? 1 : 0));
}

function openMain(selected?: number): void { fillMain(selected); go('menu'); }

function leaveGame(): void { load(WAVES_ENTRY.def, () => { stage(menuWorld()); openMain(); }); }

/** For trying a level out: index.html#all-levels opens every one of them. */
const allLevels = location.hash === '#all-levels';

const dossier = new Dossier();

const gallery = new Gallery({ view, sound, all: allLevels, save: () => save, zombie: (kind) => { const z = world.addZombie(kind, 0, 0, 'idle'); world.zombies.pop(); return z; } });
function openGallery(): void { gallery.open(); go('gallery'); }

function openLevels(): void {
  dossier.hide();
  menus.levels.open([
    ...LEVELS.flatMap((level, i) => {
      const beaten = save.beaten.includes(level.id), at = save.bosses[level.id], boss = bossName(level.def), best = records[level.id] ?? NO_RECORD, open = beaten || !!at || allLevels;
      const seen = () => dossier.show(level.id, level.name, [{ label: 'Fastest time', value: timeOf(best.time) }, { label: 'Most zombies killed', value: best.kills === null ? null : String(best.kills) }]);
      // A level the saved game has only got to the boss of can be started over as part of that game.
      const whole = !beaten && at && !at.replay ? item(`${i + 1}. ${level.name}`, () => begin(fromTheStart(save, bossStart(save, level))), { seen, note: 'Boss reached', hint: 'Starts the level over, with the gear you brought into it.' }) : item(`${i + 1}. ${level.name}`, () => begin(replayed(save, level)), { seen, off: !beaten && !allLevels, note: beaten ? 'Beaten' : allLevels ? 'Open for testing' : 'Locked', hint: 'Starts with your saved gear. A replay does not change your saved game.' });
      if (!boss) return [whole];
      return [whole, item(open ? `Boss: ${boss}` : 'Boss fight', () => begin(bossStart(save, level)), {
        seen: () => dossier.show(`${level.id}-boss`, boss, [{ label: 'Fastest time', value: timeOf(best.boss) }]),
        off: !open, note: open ? level.name : 'Locked', hint: at ? 'Starts right before the boss, with what you had when you got there.' : 'Starts right before the boss, with your saved gear.',
      })];
    }),
    item('Back', () => openMain(3), { hint: save.beaten.length ? '' : 'Beat a level to unlock it here.' }),
  ]);
  go('levels');
}

function openWaves(): void {
  showScores('menu-waves', scores.list);
  menus.waves.open([
    item('Start', () => begin(waveGame()), { hint: 'You start with a pistol. Look for more guns in the street.' }),
    item('Back', () => openMain(2)),
  ]);
  go('waves');
}

function pause(): void {
  menus.paused.open([
    item('Resume', () => go('playing')),
    item('Settings', openSettings),
    world.wave ? item('End this run', endWaves, { hint: 'The wave you reached still counts for the top ten.' })
      : item('Main menu', () => { countLoss(); leaveGame(); }, { hint: world.won ? 'You have beaten this level, and it is saved.' : world.reachedBoss ? 'Ends this fight. You can start at the boss again.' : 'Ends this level. What you did in it is not saved.' }),
  ]);
  go('paused');
}

/** The run that just ended, while its player enters a name. */
let ended: Score = { name: '', wave: 0, kills: 0, seconds: 0 };

/** A run of the endless mode is over. One good enough for the top ten asks for a name first. */
function endWaves(): void {
  ended = { name: '', wave: world.wave?.number ?? 0, kills: world.kills, seconds: Math.floor(world.time) };
  const place = placeOf(scores.list, ended);
  if (place === null) { showResult(null, ''); return; }
  nameScreen.open(scores.name, `Wave ${ended.wave}, number ${place + 1}`);
  go('name');
}

function enterScore(name: string): void {
  const place = placeOf(scores.list, ended);
  scores.name = name;
  scores.list = withScore(scores.list, { ...ended, name: name || 'NO NAME' });
  showResult(place, storeScores(scores) ? '' : 'This browser refuses to save. The list lasts until you close the tab.');
}

function showResult(place: number | null, hint: string): void {
  document.querySelector('#menu-over h2')!.textContent = ended.wave ? `You reached wave ${ended.wave}` : 'It had not even begun';
  document.querySelector('#menu-over .result')!.textContent = `You put down ${ended.kills} ${ended.kills === 1 ? 'zombie' : 'zombies'} in ${clock(ended.seconds)}.`;
  showScores('menu-over', scores.list, place);
  menus.over.open([item('Play again', () => begin(waveGame()), { hint }), item('Main menu', leaveGame, { hint })], 0, 0.4);
  go('over');
}

function die(): void {
  if (world.wave) { endWaves(); return; }
  countLoss();
  menus.dead.open([
    ...(world.reachedBoss && save.bosses[session.level.id] ? [
      item('Fight the boss again', () => begin(bossStart(save, session.level)), { hint: 'Starts right before the boss, with what you had when you got there.' }),
      item('Start the level over', () => begin(fromTheStart(save, session))),
    ] : [item('Try again', () => begin(session), { hint: 'Starts this level over.' })]),
    item('Main menu', leaveGame),
  ], 0, 0.4);
  go('dead');
}

/** From here the player can start again. A start at the boss is a checkpoint already. */
function checkpoint(again: boolean): void {
  if (session.atBoss) return;
  save = reached(save, session, world.carry(), result());
  const kept = storeSave(save);
  if (!again) hud.toast(kept ? 'Checkpoint saved' : 'Checkpoint');
}

/** What this go at the level has come to. */
const result = () => ({ seconds: world.runTime, kills: world.kills });

/** The time of a lost fight goes on counting for the level, however often it takes. */
function countLoss(): void {
  if (world.won || !world.reachedBoss) return;
  save = lost(save, session, result());
  storeSave(save);
}

/** Puts the beaten level, all that was found in it and its records away. Only the first call for a street does it all. */
let kept: { world: World; stored: boolean; best: boolean } | null = null;
function keepWin(): { stored: boolean; best: boolean } {
  if (kept?.world !== world) {
    const { id } = session.level, before = records[id] ?? NO_RECORD, fought = hasBoss(world.level);
    records = withResult(records, id, tally(session, result()), fought ? world.fightTime : undefined);
    kept = { world, stored: storeRecords(records), best: fought && records[id].boss !== before.boss };
  }
  // What was picked up since comes along too.
  save = won(save, session, world.carry());
  kept.stored = storeSave(save) && kept.stored;
  return kept;
}

/** From here on the level is beaten, whether or not they walk out of it. */
function bossDead(): void {
  const { stored, best } = keepWin();
  hud.toast(`${bossName(world.level)} is dead. ${best ? `Best time yet: ${clock(world.fightTime)}. ` : ''}${!stored ? 'This browser refuses to save.' : session.replay ? '' : 'Game saved.'}`, 3.5);
}

// ---- the films: from the roof into the woods, and out of the big top

/** Seconds until the dead come over the walls, once the attendant lies still. There is time to pick up what he left. */
const GRACE = 5;
let flight: number | null = null, reel: Reel | null = null, waking: { player: Waking; skipped: boolean } | null = null;
const rest = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));

/** The horde, the helicopter, the crows and the crash. Then the next level begins beside the wreck. */
async function fly(title: Title): Promise<void> {
  flight = null;
  keepWin();
  const next = onward(save, session, world.carry());
  go('film');
  for (let i = 1; i <= 10; i++) { hud.shade(i / 10); await rest(0.05); }
  try {
    document.body.classList.add('wide'); view.frameFor(true);
    reel = await Reel.open(view.lend(), sound.outputs, (k) => hud.shade(k), title);
    view.film = reel;
    hud.toast('Dodge to skip');
    await reel.done;
  } catch (error) { console.error('The film failed', error); }
  const dark = performance.now();
  hud.shade(1);
  view.film = { draw() {} };
  reel?.close(); reel = null;
  document.body.classList.remove('wide'); view.frameFor(false);
  if (!next?.level.def.woods || next.atBoss) {
    view.film = null; hud.shade(0);
    if (next) begin(next); else leaveGame();
    return;
  }
  // Built in the dark, while the music dies away.
  try { await bring(next.level.def); } catch (error) { broken(error); return; }
  await rehearseBoss(next.level.def);
  session = next;
  stage(new World(next.level.def, Date.now(), next.carried, false));
  const { player } = world, { start } = world.level;
  player.felled = { t: 0.5, heading: Math.atan2(start.x - WRECK.x, start.z - WRECK.z) };
  view.film = null; view.waking = 0;
  const tape = await comingTo(sound.outputs);
  // The first pictures of a level take their time.
  for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done));
  await rest(Math.max(0, DARK - (performance.now() - dark) / 1000));
  tape.play(0);
  waking = { player: tape, skipped: false };
}

/** Coming to: the eyes open twice, then they get up and the view rises. Nothing else moves until then. */
function wake(skip: boolean): void {
  const { player: tape } = waking!, t = skip ? WAKES.ends : Number.isNaN(tape.time) ? WAKES.ends : Math.max(0, tape.time), over = (a: number, b: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  view.waking = t;
  hud.shade(1 - over(0.2, WAKES.opens) * 0.75 * (1 - over(1.35, 1.65)) - over(1.75, WAKES.stirs + 0.5));
  world.player.felled!.t = 0.5 + 0.5 * over(WAKES.stirs, WAKES.stands);
  if (t < WAKES.ends) return;
  if (skip) tape.stop(0.4);
  world.player.felled = null; view.waking = null; waking = null;
  hud.shade(0);
  go('playing');
  if ('name' in world.level.goal) hud.toast(`Reach ${world.level.goal.name}`);
}

/** Straight into the next level. After the last one there is only the main menu. */
function moveOn(): void {
  keepWin();
  const next = onward(save, session, world.carry());
  if (next) begin(next); else leaveGame();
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
        input.rumble(heavy ? 0.8 : e.weapon === 'minigun' ? 0.5 : e.weapon === 'flamethrower' || e.weapon === 'chainsaw' ? 0.18 : 0.3, heavy ? 140 : 60);
        break;
      }
      // Coming down again needs no announcement.
      case 'floor': if (e.dx > 0) hud.toast(world.level.storeys!.decks[floorOf(world.level, world.player.x)].name); break;
      case 'empty': hud.toast('Out of ammo'); sound.click(); break;
      case 'reloaded': sound.reloaded(e.weapon); break;
      case 'switch': sound.swap(); break;
      case 'discard': hud.toast(`${WEAPONS[e.weapon].name} is empty`); sound.click(); break;
      case 'pickup':
        sound.pickup(e.kind);
        if ('weapon' in e.kind) hud.toast(`${e.label} found`);
        break;
      case 'wave':
        hud.toast(`Wave ${e.wave}`);
        sound.wave();
        input.rumble(0.5, 300);
        break;
      case 'waveCleared': hud.toast(`Wave ${e.wave} cleared`); break;
      case 'checkpoint': checkpoint(e.again); break;
      case 'levelUp': sound.levelUp(); break;
      case 'explosion': input.rumble(0.7, 160); break;
      case 'thrown': input.rumble(0.25, 60); break;
      case 'dodge': input.rumble(0.3, 110); break;
      case 'playerFelled': input.rumble(1, 420); break;
      case 'hugs': hud.toast('Dodge to break free'); input.rumble(0.7, 300); break;
      case 'coils': hud.toast(input.device === 'gamepad' ? 'Shake the left stick to break free' : 'Press different directions to break free'); input.rumble(0.8, 350); break;
      case 'shakenOff': input.rumble(0.3, 120); break;
      case 'fenceZaps': if (Math.hypot(e.x - world.player.x, e.z - world.player.z) < 1) input.rumble(1, 200); break;
      case 'trainWhistles': case 'rhinoCrash': case 'wallBreaks': { const near = 1 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 22; if (near > 0) input.rumble(near * 0.7, e.type === 'trainWhistles' ? 500 : 220); break; }
      case 'shieldHit': input.rumble(0.12, 40); break;
      case 'jumperLands': { const near = 1 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 9; if (near > 0) input.rumble(near * 0.6, 160); break; }
      case 'cartBlows': input.rumble(0.8, 240); break;
      case 'bowled': input.rumble(0.7, 130); break;
      case 'bulletTime': sound.bulletTime(); input.rumble(0.5, 220); break;
      case 'swapThrowable': sound.swapThrowable(); break;
      case 'blast': input.rumble(e.kind === 'frag' ? 0.9 : 0.5, e.kind === 'frag' ? 260 : 160); break;
      case 'detonated': { const near = 1 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 24; if (near > 0) input.rumble(near, 280); break; }
      case 'afflicted': if (e.who === 'player' && e.element === 'electric') input.rumble(1, 900); break;
      case 'lastStand': hud.toast('Last Stand'); sound.lastStand(); break;
      case 'burst': input.rumble(0.6, 200); break;
      case 'nestDestroyed': input.rumble(0.6, 220); break;
      case 'gutLash': { const near = 1 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 6; if (near > 0) input.rumble(near * 0.6, 120); break; }
      case 'playerHurt': sound.hurt(!!e.slow); hud.flashHurt(); input.rumble(e.slow ? 0.4 : 0.9, e.slow ? 90 : 180); break;
      case 'parkSays': hud.toast(`“${LINES[e.line]}”`, 6.5); break;
      case 'lampsOn': input.rumble(0.15, 60); break;
      case 'prize': hud.toast('Winner! Take your prize'); break;
      case 'trainHits': case 'wheelHits': input.rumble(1, 350); break;
      case 'wheelBreaks': input.rumble(0.6, 700); break;
      case 'wheelRolls': hud.toast('Run!'); input.rumble(0.9, 500); break;
      case 'wheelFalls': input.rumble(1, 700); break;
      case 'bossRoar': if (e.why === 'enter') hud.toast(world.level.boss!.name); input.rumble(0.8, 600); break;
      case 'bossStep': input.rumble(0.15 + e.force * 0.35, 90); break;
      case 'bossHit': if (e.act === 'strike') input.rumble(0.8, 160); break;
      case 'headBurst': input.rumble(1, 420); break;
      case 'bossDied': bossDead(); break;
      case 'bossFell': case 'haulerLands': case 'haulerFell': input.rumble(1, 700); break;
      case 'haulerRoar': if (e.why === 'enter') hud.toast(bossName(world.level)!); input.rumble(0.7, 500); break;
      case 'haulerStep': input.rumble(0.08 + e.force * 0.3, 70); break;
      case 'haulerHit': if (e.act === 'reel' || e.act === 'charge') input.rumble(0.9, 260); break;
      case 'limbTorn': input.rumble(0.4, 140); break;
      case 'burstLaunch': input.rumble(1, 320); break;
      case 'haulerDied': bossDead(); break;
      case 'lotOpens': hud.toast('The way out is open'); break;
      case 'attendantScene':
        if (e.beat === 'bite') hud.toast('Dodge to skip');
        if (e.beat === 'grow' || e.beat === 'whole') input.rumble(e.beat === 'whole' ? 0.9 : 0.4, 220);
        break;
      case 'attendantRoar': if (e.why === 'enter') hud.toast(bossName(world.level)!); input.rumble(0.8, 600); break;
      case 'attendantStep': input.rumble(0.1 + e.force * 0.3, 70); break;
      case 'attendantHit': if (e.act === 'slam' || e.act === 'reel' || e.act === 'roll') input.rumble(0.8, 240); break;
      case 'attendantLands': input.rumble(1, 450); break;
      case 'attendantRolls': input.rumble(e.bounce ? 0.6 : 0.2, e.bounce ? 160 : 60); break;
      case 'carLands': input.rumble(0.7, 220); break;
      case 'attendantDied': bossDead(); break;
      case 'attendantFell': input.rumble(1, 700); break;
      case 'pumperScene':
        if (e.beat === 'kick') { hud.toast('Dodge to skip'); input.rumble(0.4, 140); }
        if (e.beat === 'open') input.rumble(0.8, 260);
        break;
      case 'pumperRoar': if (e.why === 'enter') hud.toast(bossName(world.level)!); input.rumble(0.7, 500); break;
      case 'pumperFire': input.rumble(e.act === 'shot' ? 0.2 : 0.5, e.act === 'shot' ? 80 : e.seconds * 700); break;
      case 'pumperDied': bossDead(); break;
      case 'pumperBeat':
        if (e.beat === 'pull') input.rumble(0.3, 120);
        if (e.beat === 'pump') input.rumble(1, 900);
        break;
      case 'denShuts': input.rumble(0.8, 260); break;
      case 'ratScene':
        if (e.beat === 'first') hud.toast('Dodge to skip');
        if (e.beat === 'flood') input.rumble(0.3, 700);
        if (e.beat === 'rears') input.rumble(0.6, 300);
        break;
      case 'ratRoar': if (e.why === 'enter') hud.toast(bossName(world.level)!); input.rumble(0.8, 600); break;
      case 'ratWall': case 'ratLands': input.rumble(0.8, 260); break;
      case 'ratBursts': input.rumble(0.6, 200); break;
      case 'ratHit': if (e.act === 'whip') input.rumble(0.4, 160); break;
      case 'ratTail':
        if (e.beat === 'holds') { hud.toast('Shoot the tail'); input.rumble(0.7, 220); }
        if (e.beat === 'cut') input.rumble(0.5, 160);
        break;
      case 'ratTears': input.rumble(1, 500); break;
      case 'ratSlams': input.rumble(0.3, 80); break;
      case 'slabBreaks': input.rumble(1, 380); break;
      case 'currentRuns': input.rumble(0.35, 90); break;
      case 'ratDied': bossDead(); break;
      case 'ladderDown': hud.toast('The way out is open'); input.rumble(0.4, 160); break;
      case 'plazaShuts': input.rumble(0.5, 220); break;
      case 'anchorScene':
        if (e.beat === 'stops') hud.toast('Dodge to skip');
        if (e.beat === 'glass') input.rumble(0.8, 260);
        if (e.beat === 'lands') input.rumble(0.9, 300);
        if (e.beat === 'scream') { hud.toast(bossName(world.level)!); input.rumble(0.8, 600); }
        break;
      case 'anchorSlams': case 'deskLands': input.rumble(0.7, 200); break;
      case 'deskBreaks': input.rumble(0.4, 160); break;
      case 'vanHits': input.rumble(1, 320); break;
      case 'weatherHits': input.rumble(e.kind === 'lightning' ? 0.9 : 0.3, 300); break;
      case 'towerLands': input.rumble(1, 500); break;
      case 'lightsOut': input.rumble(0.8, 400); break;
      case 'wireShocks': input.rumble(e.who === 'player' ? 1 : 0.3, 400); break;
      case 'anchorDied': bossDead(); break;
      case 'anchorBeat': if (e.beat === 'bursts') input.rumble(1, 420); break;
      case 'plazaOpens': hud.toast('The way out is open'); break;
      case 'rinkShuts': input.rumble(0.4, 220); break;
      case 'captainScene':
        if (e.beat === 'rams') input.rumble(1, 500);
        if (e.beat === 'still') hud.toast('Dodge to skip');
        if (e.beat === 'anchor' || e.beat === 'hand' || e.beat === 'stands') input.rumble(0.9, 300);
        if (e.beat === 'roars') hud.toast(bossName(world.level)!);
        break;
      case 'flukeSlams': case 'crateLands': case 'captainLands': case 'captainCrashes': case 'deckTears': case 'anchorPunches': input.rumble(0.8, 260); break;
      case 'deckShakes': input.rumble(0.35, e.seconds * 1000); break;
      case 'deckBreaks': case 'boatLies': input.rumble(1, 700); break;
      case 'hornBlows': input.rumble(0.7, 900); break;
      case 'captainDied': bossDead(); break;
      case 'captainBeat': if (e.beat === 'tips' || e.beat === 'takes') input.rumble(0.8, 500); else if (e.beat === 'lands') input.rumble(1, 700); break;
      case 'pierOpens': hud.toast('The way to the gate is open'); break;
      case 'bearScene':
        if (e.beat === 'stalks') hud.toast('Dodge to skip');
        if (e.beat === 'paw' || e.beat === 'slams') input.rumble(1, 260);
        if (e.beat === 'bursts') hud.toast(bossName(world.level)!);
        break;
      case 'bearBursts': case 'bearLands': case 'bearCrashes': case 'floeBreaks': input.rumble(0.9, 300); break;
      case 'bearHit': if (e.act === 'slam' || e.act === 'smash' || e.act === 'ram') input.rumble(0.8, 260); break;
      case 'bergBreaks': case 'floeCracks': input.rumble(0.5, 180); break;
      case 'crashBeat': if (e.beat === 'meets' || e.beat === 'breaks') input.rumble(1, 600); else if (e.beat === 'sags') input.rumble(0.8, 400); break;
      case 'bearDied': bossDead(); break;
      case 'bearBeat': if (e.beat === 'bursts') input.rumble(1, 900); break;
      case 'ringShuts': input.rumble(0.5, 220); break;
      case 'ringScene':
        if (e.beat === 'spot') hud.toast('Dodge to skip');
        if (e.beat === 'lights') { hud.toast(bossName(world.level)!); input.rumble(0.8, 600); }
        break;
      case 'cannonFires': case 'cannonBackfires': case 'ringLands': input.rumble(0.9, 260); break;
      case 'boxBursts': case 'rocketBursts': input.rumble(0.4, 140); break;
      case 'elephantHits': if (e.act === 'stomp' || e.act === 'halt') input.rumble(0.9, 300); break;
      case 'poleFalls': case 'elephantDown': input.rumble(1, 500); break;
      case 'canvasLands': input.rumble(0.7, 260); break;
      case 'ringDied': bossDead(); break;
      case 'roofOpens': if (rescueReady()) flight = GRACE; else hud.toast('The stairs are open'); break;
      case 'playerDied': sound.death(); input.rumble(1, 500); break;
    }
  }
  sound.streets(world, events, dt, view.footfalls.splice(0));
}

// For trying things from the browser console with `npm run dev`. Left out of builds.
if (import.meta.env.DEV) Object.assign(window, { game: { view, world: () => world, levels: LEVELS, play: async (level = LEVELS[0]) => { await bring(level.def); play({ ...newGame(), level }); } } });

/** What the arrow at the edge of the screen shows the way to in the endless mode: the last few zombies of a wave, or else the nearest gun. */
function wanted(): { name: string; x: number; z: number; away: number } | null {
  const { wave, zombies, player: p } = world;
  if (!wave) return null;
  const away = (o: { x: number; z: number }) => Math.hypot(o.x - p.x, o.z - p.z);
  if (!wave.rest && !wave.coming.length && zombies.length && zombies.length <= 3) {
    const { x, z } = zombies.reduce((a, b) => (away(b) < away(a) ? b : a));
    return { name: 'Zombie', x, z, away: away({ x, z }) };
  }
  // Which one it is stays a surprise.
  const guns = world.pickups.filter((o) => 'weapon' in o.kind).sort((a, b) => away(a) - away(b));
  return guns.length ? { name: 'Gun', x: guns[0].x, z: guns[0].z, away: away(guns[0]) } : null;
}

let last = performance.now();
let lateFrames = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = now - last, started = performance.now();
  const dt = Math.min(0.05, Math.max(0, elapsed / 1000)); // The first frame can be stamped before the page finished loading.
  last = now;

  const controls = input.poll(() => view.aimAt(under(input.pointer)), () => view.spotAt(under(input.pointer)));
  const { player, confirm } = controls;
  if (screen === 'playing') {
    if (controls.pause) pause();
    else if (controls.map && !world.player.dead) { map.open(); go('map'); }
    else {
      const steps = Math.max(1, Math.ceil(dt * 60));
      const opening = world.opening !== null;
      for (let i = 0; i < steps; i++) {
        world.step(player, dt / steps);
        // Button taps count once, not once per step.
        player.reload = false; player.cycleWeapon = 0; player.selectWeapon = null; player.cycleThrowable = player.dodge = false;
      }
      if (opening && world.opening === null && 'name' in world.level.goal) hud.toast(`Reach ${world.level.goal.name}`);
      document.body.classList.toggle('watching', world.opening !== null);
      react(dt);
      found.light(world.player.x, world.player.z);
      sound.reload(world.weapon.id, world.reloadProgress);
      if (world.player.dead) {
        deadFor += dt;
        // Leave time to see the fall, and to let go of the trigger.
        if (deadFor > 1.3) die();
      } else {
        deadFor = 0;
        // Cards wait until a boss has come in, or lies still.
        const watching = world.cardsWait || (!!world.player.plunge && !world.beaten);
        if (flight !== null) flight -= dt;
        if (!watching && !offerCards() && (world.beaten || (flight !== null && flight <= 0))) { const title = filmOf(); if (title) void fly(title); else moveOn(); }
      }
    }
  } else if (screen === 'map') {
    if (map.update(dt, controls, input.pointer)) go('playing');
  } else if (screen === 'levelup') {
    const card = levelUp.update(dt, controls);
    if (card !== null) {
      world.chooseCard(card);
      sound.cardPick();
      if (!offerCards()) go('playing');
    }
  } else if (screen === 'loading') {
    // Nothing to do but wait.
  } else if (screen === 'film') {
    const skip = confirm || controls.back || player.dodge;
    if (waking) wake(skip); else if (skip) reel?.skip();
  } else if (screen === 'settings') {
    if (settingsScreen.update(dt, controls)) { sound.endTest(); go(settingsFrom); }
  } else if (controls.settings && (screen === 'menu' || screen === 'paused')) {
    openSettings();
  } else if (screen === 'start') {
    if (controls.any) void start();
  } else if (screen === 'splash') {
    if (confirm || controls.back) splash?.skip();
  } else if (screen === 'quit') {
    if (confirm || controls.back) openMain();
  } else if (screen === 'paused') {
    if (controls.pause || controls.back) go('playing');
    else menus.paused.update(dt, controls);
  } else if (screen === 'levels' && controls.back) {
    openMain(3);
  } else if (screen === 'gallery') {
    if (gallery.update(dt, controls, input.device)) openMain(4);
  } else if (screen === 'waves' && controls.back) {
    openMain(2);
  } else if (screen === 'name') {
    const name = nameScreen.update(dt, controls);
    if (name !== null) enterScore(name);
  } else {
    menus[screen === 'menu' ? 'main' : screen].update(dt, controls);
  }

  sound.spin(screen === 'playing' ? world.player.spin : 0);
  sound.chainsaw(screen === 'playing' && world.weapon.id === 'chainsaw' && !world.player.dead && !world.player.reloading ? view.saw : null);
  const still = screen === 'settings' ? settingsFrom : screen;
  sound.music(world, still === 'playing' ? 'play' : still === 'paused' || still === 'levelup' || still === 'map' ? 'held'
    : still === 'menu' || still === 'levels' || still === 'waves' ? 'menu' : still === 'gallery' ? gallery.mood : still === 'dead' || still === 'name' || still === 'over' ? 'quiet' : 'off', dt);
  hud.update(world, dt);
  if (screen === 'playing') map.mini();
  hud.prompts(input.device, input.gamepadBlocked, refused && screen === 'start' && sound.waiting);
  hud.crosshair(input.pointer.x, input.pointer.y);
  const mark = screen === 'playing' ? wanted() : null;
  const seen = mark ? view.onScreen(mark.x, mark.z) : { x: 0, y: 0 };
  hud.pointer(mark?.name ?? null, settings.crt === 'on' ? unbend(seen, innerWidth, innerHeight) : seen, mark?.away ?? 0);
  const frozen = screen === 'paused' || screen === 'map' || screen === 'levelup' || ((screen === 'name' || screen === 'over') && !world.player.dead) || (screen === 'settings' && settingsFrom === 'paused');
  // In the settings the tape runs on, to show what it looks like in play.
  view.tv.held = frozen && screen !== 'settings';
  // The first screen and the splash film cover the street, so a few pictures a second are enough to have the menu ready beneath it.
  // While a level loads, the word on the screen covers everything.
  if (screen === 'loading') { /* Nothing to draw. */ } else if (screen !== 'splash' && screen !== 'start') view.render(frozen ? 0 : dt, input.device === 'gamepad' && screen === 'playing');
  else if (++lateFrames % 6 === 0) view.render(dt * 6, false);

  // A longer gap means the tab was in the background, not that the game was slow.
  if (elapsed > 0 && elapsed < 400) {
    perf.update(elapsed, performance.now() - started, canvas.width, canvas.height);
    if (screen === 'playing' && !view.climbing && governor.update(elapsed, elapsed / 1000)) view.setQuality(governor.scale);
  }
}

for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.unlock());
addEventListener('resize', () => view.resize());
addEventListener('blur', () => { if (screen === 'playing') pause(); });
go('start');
requestAnimationFrame(frame);

// Handle for browser tests and for poking at the game from the console.
Object.assign(window, { zombiePlague: { get world() { return world; }, get screen() { return screen; }, input, view, levels: LEVELS, waves: async () => { await bring(WAVES_ENTRY.def); play(waveGame()); }, begin: (level = LEVELS[0], beaten: string[] = []) => begin({ ...newGame(), level, beaten }), play: async (level = LEVELS[0], atBoss = false) => { await bring(level.def); await rehearseBoss(level.def); play({ ...newGame(), level, atBoss }); } } });
