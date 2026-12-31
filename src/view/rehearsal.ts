import * as THREE from 'three';
import { livesIn, isBoss, PARTS } from '../data/gallery';
import { LEVELS, WAVES_ENTRY } from '../data/levels';
import { THROWABLE_ORDER } from '../data/throwables';
import { WEAPON_ORDER } from '../data/weapons';
import { DIRECTOR, type ZombieId } from '../data/zombies';
import { NO_INPUT, type PlayerInput, type World } from '../sim/world';

/**
 * The first time the graphics card is shown something new, the whole game waits while its driver builds a program for it, for as long as
 * two seconds. Bosses are full of things that come late: a chest that tears open, a window that bursts, a train through the ice.
 * So while a level loads, its boss is fought, fast and unseen, from the entrance until he lies still.
 */
const STEP = 1 / 60;
/** Seconds of the fight between two pictures: while a scene plays, and while they fight. */
const LOOKS = { scene: 0.2, fight: 0.5 };
/** Seconds it may take to meet him, to wear him down, and to watch what is left of him. */
const MEETS = 40, WEARS = 24, LONGEST = 70, RESTS = 11;

/** Everyone but its boss who can be met in a level. */
export function castOf({ level }: World): ZombieId[] {
  const entry = [WAVES_ENTRY, ...LEVELS].find((l) => l.def === level);
  if (!entry) return [];
  const placed = (kind: ZombieId) => level.zombies.some((z) => z.zombie === kind) || !!level.sends?.[kind];
  return (Object.keys(DIRECTOR.weights) as ZombieId[]).filter((kind) => !isBoss(kind) && !PARTS.includes(kind) && livesIn(entry, kind) && (placed(kind) || !level.without?.includes(kind)));
}

/**
 * Everyone who walks about in the level, and all that the player may carry, at its start. They stand there, burn, freeze and fall, and then
 * each weapon is fired and each throwable thrown. Stops where a picture is due, as fightThrough() does.
 */
export function* parade(w: World): Generator<number> {
  w.opening = null;
  const p = w.player, cast = castOf(w).map((kind, i) => w.addZombie(kind, p.x + ((i % 6) - 2.5) * 1.7, p.z - 3 - Math.floor(i / 6) * 1.8, 'idle'));
  const run = (seconds: number, input: Partial<PlayerInput> = {}) => { p.health = 1e5; for (let t = 0; t < seconds; t += STEP) w.step({ ...NO_INPUT, aimZ: -1, ...input }, STEP); return seconds; };
  for (const z of cast) z.under = false;
  yield run(STEP);
  cast.forEach((z, i) => w.damageZombie(z, 1, 0, 0, null, { [(['fire', 'ice', 'electric', 'acid'] as const)[i % 4]]: z.fullHealth * 0.5 }));
  yield run(0.2);
  for (const z of cast) if (w.zombies.includes(z)) w.damageZombie(z, 1e6, Math.PI, 4, 'shotgun');
  yield run(0.1);
  yield run(0.4);
  for (const id of WEAPON_ORDER) { w.giveWeapon(id); p.current = p.weapons.findIndex((o) => o.id === id); yield run(0.1); yield run(0.2, { fire: true }); }
  for (const id of THROWABLE_ORDER) {
    p.throwables[id] = 1; p.throwable = id;
    yield run(0.2, { aimThrow: true });
    yield run(0.1, { aimThrow: true, fire: true });
    yield run(0.6); yield run(0.6); yield run(0.8);
  }
}

/** The way into a level that starts with a scene of its own, such as the look up at the news. Stops where a picture is due. */
export function* arrive(w: World): Generator<number> {
  for (let since = 0; w.opening !== null;) {
    w.step(NO_INPUT, STEP); since += STEP;
    if (since >= LOOKS.scene) { yield since; since = 0; }
  }
}

/** Behind the plaza the view turns up to the lights beyond the park as the player walks out. */
function* leave(w: World): Generator<number> {
  const { plaza } = w.level, p = w.player;
  if (!plaza) return;
  for (let k = 0; k <= 1; k += 0.125) {
    p.x = (plaza.exit.x0 + plaza.exit.x1) / 2; p.z = plaza.exit.z + 3 - k * 11;
    let since = 0;
    for (; since < LOOKS.scene; since += STEP) w.step(NO_INPUT, STEP);
    yield since;
  }
}

/** Fights the boss of a world that was made for this. Stops wherever a picture is due, with the seconds since the last one. */
export function* fightThrough(w: World): Generator<number> {
  const p = w.player, { level } = w, seen = new Set<string>();
  const at = level.lot ?? level.roof ?? level.station ?? level.den ?? level.plaza ?? level.ring ?? level.rink ?? level.pier;
  let since = 0, met = 0, fought = 0;
  for (let t = 0; t < MEETS + LONGEST + 60; t += STEP) {
    const { foe } = w, input = { ...NO_INPUT };
    if (!foe) {
      if (t > MEETS) return;
      const x = (at?.x ?? p.x + 10) - p.x, z = (at?.z ?? w.span?.z ?? p.z) - p.z, d = Math.hypot(x, z) || 1;
      input.moveX = x / d; input.moveZ = z / d;
    } else { if (!met) since = 0; met += STEP; }
    p.health = 1e5;
    if (foe?.phase === 'fight' && foe.deadFor < 0) {
      // Bit by bit, so that every part of the fight comes.
      fought += STEP;
      for (const z of [...w.zombies]) w.harmBoss(z, fought > LONGEST ? 1e7 : z.fullHealth * (STEP / WEARS), {});
    }
    w.step(input, STEP);
    since += STEP;
    // Whatever happens for the first time may bring something new.
    const news = w.events.some((e) => { const name = `${e.type} ${'beat' in e ? e.beat : ''}`, fresh = !seen.has(name); seen.add(name); return fresh; });
    if (foe && foe.deadFor > RESTS) { yield* leave(w); return; }
    if (met && (news || since >= (foe?.phase === 'fight' && foe.deadFor < 0 ? LOOKS.fight : LOOKS.scene))) { yield since; since = 0; }
  }
}

const kept = new WeakSet<object>();
/** Keeps every program there is now, or the last thing that is drawn with one would take it along. */
export function keepPrograms({ info }: THREE.WebGLRenderer): void {
  for (const p of (info.programs ?? []) as unknown as { usedTimes: number }[]) if (!kept.has(p)) { kept.add(p); p.usedTimes++; }
}

type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
const materials = ({ material }: Drawn): THREE.Material[] => (material ? [material].flat() : []);

/** Milliseconds without a single program done, after which nobody waits for the rest any longer. The largest take a few seconds. */
export const PATIENCE = 20_000;

/** Finds what a scene has that was not there before, and has its programs built without waiting for them. */
export class Scout {
  private readonly asked = new Set<string>();
  private readonly shown = new Set<unknown>();
  private readonly known = new Set<THREE.Material>();
  /** Every picture that somebody or something wears, also what was hidden the whole time, such as an open belly. */
  private readonly pictures = new Set<THREE.Texture>();
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.Camera) {}

  /** Whether something new is in sight. */
  look(): boolean {
    const { renderer, scene, camera, asked, shown, known } = this, fresh: Drawn[] = [];
    // Not what is hidden: its moment comes later in the fight, or never, and programs nobody needs hold up the others.
    scene.traverseVisible((o: Drawn) => { for (const m of materials(o)) { const name = `${o.id} ${m.id} ${m.version}`; if (!asked.has(name)) { asked.add(name); fresh.push(o); } } });
    if (fresh.length) {
      // Only these, instead of everything in the scene. The lights are those of the scene.
      const list = { traverse: (each: (o: THREE.Object3D) => void) => fresh.forEach(each), traverseVisible: () => {} } as unknown as THREE.Object3D;
      renderer.compile(list, camera, scene);
      // Asking may have raised their versions.
      for (const o of fresh) for (const m of materials(o)) asked.add(`${o.id} ${m.id} ${m.version}`);
      keepPrograms(renderer);
    }
    scene.traverse((o: Drawn) => {
      for (const m of materials(o)) {
        if (known.has(m)) continue;
        known.add(m);
        for (const v of Object.values(m)) if (v instanceof THREE.Texture && !v.isRenderTargetTexture && v.image && !(v instanceof THREE.VideoTexture)) this.pictures.add(v);
      }
    });
    let news = false;
    const see = (thing: unknown) => { if (thing && !shown.has(thing)) { shown.add(thing); news = true; } };
    scene.traverseVisible((o: Drawn) => {
      for (const m of materials(o)) {
        for (const program of (renderer.properties.get(m) as { programs?: Map<string, unknown> }).programs?.keys() ?? []) see(program);
        for (const value of Object.values(m)) if (value instanceof THREE.Texture) see(value.source);
      }
    });
    return news;
  }

  /** Hands the graphics card all pictures that were met. */
  send(): void { for (const t of this.pictures) this.renderer.initTexture(t); }

  /** Waits until the driver has built all that came into sight. The rest may never be needed. Older drivers cannot say, and make the page wait at the first picture instead. */
  async ready(): Promise<void> {
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) return;
    let programs = [...(this.renderer.info.programs ?? [])] as unknown as { cacheKey: string; program?: unknown; isReady(): boolean; getUniforms(): unknown }[];
    const gl = this.renderer.getContext();
    for (let least = Infinity, since = performance.now(); ;) {
      // Asking for its uniforms ends the build. The browser keeps nothing for the next start of a program that was built and never used.
      // One that was thrown away meanwhile will never be done.
      programs = programs.filter((p) => { if (!p.program) return false; if (!p.isReady()) return true; p.getUniforms(); return false; });
      if (!programs.some((p) => this.shown.has(p.cacheKey))) return;
      // Should the driver never call one done, the first picture waits for it instead, which cannot go on for ever.
      if (programs.length < least) { least = programs.length; since = performance.now(); } else if (performance.now() - since > PATIENCE) return;
      gl.flush();
      await new Promise((done) => setTimeout(done, 20));
    }
  }
}
