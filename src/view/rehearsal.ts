import * as THREE from 'three';
import { NO_INPUT, type World } from '../sim/world';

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
    if (foe && foe.deadFor > RESTS) return;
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

/** Finds what a scene has that was not there before, and has its programs built without waiting for them. */
export class Scout {
  private readonly asked = new Set<string>();
  private readonly shown = new Set<unknown>();
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.Camera) {}

  /** Whether something new is in sight. */
  look(): boolean {
    const { renderer, scene, camera, asked, shown } = this, fresh: Drawn[] = [];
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

  /** Waits until the driver has built all that came into sight. The rest may never be needed. Older drivers cannot say, and make the page wait at the first picture instead. */
  async ready(): Promise<void> {
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) return;
    let programs = [...(this.renderer.info.programs ?? [])] as unknown as { cacheKey: string; isReady(): boolean; getUniforms(): unknown }[];
    for (;;) {
      // Asking for its uniforms ends the build. The browser keeps nothing for the next start of a program that was built and never used.
      programs = programs.filter((p) => { if (!p.isReady()) return true; p.getUniforms(); return false; });
      if (!programs.some((p) => this.shown.has(p.cacheKey))) return;
      await new Promise((done) => setTimeout(done, 20));
    }
  }
}
