// Makes the pictures of level selection, one for each level and one for its boss, with the game's own models and light.
//   node tools/shoot.mjs tools/posters.js src/assets/posters 1280 720
// Poses differ each time, so take several of each boss with TAKES and look at them before using them.
// To make only some of them, change ONLY to a list of level ids.
const ONLY = null;
/** More than 1 takes that many of each boss, a moment apart and from both sides, to pick the best from. They get a number behind the name. */
const TAKES = 1;
const { view } = game, R = Math.PI / 180, SIZE = [960, 540];
const still = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, aimAssist: false, reload: false, cycleWeapon: 0, selectWeapon: null };
let step;

async function enter(id, atBoss) {
  await game.play(game.levels.find((l) => l.id === id), atBoss);
  const w = game.world;
  view.portrait = false; view.bars.on = false;
  // The page's own loop does not play along, and what lies around to be picked up would shine.
  step = Object.getPrototypeOf(w).step.bind(w); w.step = () => {};
  w.opening = null; w.pickups = [];
}
function run(seconds, input = {}, every = 4) {
  const w = game.world, n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    w.player.invulnerable = 1e9; w.player.health = 100;
    step({ ...still, ...input }, 1 / 60); view.handle(w.drainEvents());
    if (i % every === 0 || i === n - 1) tools.draw(every / 60);
  }
}
/** Like tools.from, but smaller, with deeper darks and darker corners. */
async function poster(name, x, y, z, yaw, pitch, distance, fov, bright = 1) {
  const save = window.savePicture;
  let picture;
  window.savePicture = (text) => { picture = JSON.parse(text).data; };
  try { await tools.from(name, x, y, z, yaw, pitch, distance, fov); } finally { window.savePicture = save; }
  const img = new Image(); img.src = picture; await img.decode();
  const c = document.createElement('canvas'), g = c.getContext('2d'); [c.width, c.height] = SIZE;
  g.imageSmoothingQuality = 'high'; g.filter = `brightness(${bright}) contrast(1.04) saturate(1.1)`; g.drawImage(img, 0, 0, ...SIZE); g.filter = 'none';
  const dark = g.createRadialGradient(480, 260, 250, 480, 270, 620); dark.addColorStop(0, 'rgba(6,4,8,0)'); dark.addColorStop(1, 'rgba(6,4,8,.75)');
  g.fillStyle = dark; g.fillRect(0, 0, ...SIZE);
  save(JSON.stringify({ name: `${name}.webp`, data: c.toDataURL('image/webp', 0.84) }));
}

/** Where the hero stands and looks: x, z, degrees. */
const PLACES = { 'way-out': [-24, 1, 90], garage: [227.1, -8.9, 270], forest: [0, 2, 180], town: [30, -162, 90], sewer: [30, -112, 90], city: [0, -8, 180], park: [0, 10, 180], zoo: [72, -84, 180], docks: [4, -30, 180] };
/** The dead before them: kind, metres ahead, metres to the side. */
const DEAD = [['walker', 5, -1.8], ['runner', 6.6, -0.1], ['walker', 7.8, -3.6], ['walker', 9, 2.2], ['walker', 10.5, -1.6], ['runner', 12, -5], ['walker', 13.5, 3.8], ['walker', 15, -3], ['walker', 17, 0.6], ['walker', 19, -5.5]];
const ZOO_DEAD = [['hyena', 5, -2], ['walker', 6.4, 0.6], ['hyena', 7.4, -4.2], ['rhino', 10.5, -1.6], ['walker', 9, 2.8], ['runner', 12.5, -5.6], ['walker', 13.5, 4], ['walker', 16, 1]];
const DOCK_DEAD = [['fishmonger', 5, -2], ['walker', 6.2, 0.4], ['crab', 4.4, 1.9], ['walker', 7.6, -4], ['diver', 9, -0.8], ['drowned', 9.4, 2.4], ['crab', 7, -1.4], ['walker', 12, -4.6], ['brute', 13, 3.4], ['walker', 15, 0.6]];
async function level(id) {
  await enter(id);
  const [x, z, f] = PLACES[id], s = [Math.sin(f * R), Math.cos(f * R)], r = [-s[1], s[0]], at = (a, b) => [x + s[0] * a + r[0] * b, z + s[1] * a + r[1] * b];
  tools.at(x, z, f); run(0.3); game.world.zombies = [];
  for (const [kind, a, b] of id === 'zoo' ? ZOO_DEAD : id === 'docks' ? DOCK_DEAD : DEAD) tools.zombie(kind, ...at(a, b), 'chase', f + 180);
  run(0.35, { aimX: s[0], aimZ: s[1] }, 1);
  // Up close the torch would turn the dead white.
  const { torch } = view, full = torch.intensity; torch.intensity = full * 0.4;
  const [cx, cz] = at(3, 0.2);
  await poster(id, cx, view.base(x, z) + 1.3, cz, f + 180 - 17, 1, 6, 46, 1.35);
  torch.intensity = full;
}

/** Of each boss: seconds into the fight, height looked at, metres away, lens, degrees to the side and up, light, metres looked at beside it. */
const BOSSES = {
  'way-out': [3.7, 2.4, 5.4, 44, -30, -7, 1.1], garage: [5.2, 2.7, 7, 44, -32, -5, 1.25], forest: [1, 3, 13, 52, 12, -3, 1.5], town: [5.2, 1.3, 3.2, 44, 38, -4, 0.95],
  sewer: [2.2, 1.9, 6.8, 46, -32, -6, 1.2], city: [5.2, 1.7, 3.9, 44, -32, -6, 1.15], park: [0.7, 1.45, 3.5, 46, -32, -6, 0.95], zoo: [1.2, 1.7, 6.4, 46, -34, -4, 1.1], docks: [1.2, 2.2, 6.6, 46, -30, -5, 0.9],
};
async function boss(id) {
  await enter(id, true);
  const w = game.world, p = w.player, foe = () => w.boss ?? w.hauler ?? w.attendant ?? w.pumper ?? w.ratking ?? w.anchor ?? w.ringmaster ?? w.bear ?? w.captain;
  for (let i = 0; i < 70 && foe()?.phase !== 'fight'; i++) { run(0.5, {}, 15); if (id === 'forest' && !foe() && i > 6) p.x += 3; /* Past the cars, which stand elsewhere each time. */ }
  w.pickups = [];
  const [after, y, distance, fov, side, up, bright] = BOSSES[id];
  for (let take = 0; take < TAKES; take++) {
    run(take ? 0.8 : after, id === 'forest' ? { aimX: -1 } : {});
    const f = foe(), z = f.zombie ?? f.main?.zombie ?? f.heads[1].zombie, x0 = f.x ?? z.x, z0 = f.z ?? z.z;
    const toward = id === 'forest' ? 90 : Math.atan2(p.x - x0, p.z - z0) / R;
    await poster(`${id}-boss${TAKES > 1 ? `-${take}` : ''}`, x0 + (id === 'forest' ? 6 : 0), view.base(x0, z0) + y, z0, toward + (take % 2 ? -side : side), up, distance, fov, bright);
  }
}

for (const { id } of game.levels) if (!ONLY || ONLY.includes(id)) { await level(id); await boss(id); }
return 'done';
