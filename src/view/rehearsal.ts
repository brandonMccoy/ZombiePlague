import type { WebGLRenderer } from 'three';
import { NO_INPUT, type World } from '../sim/world';

/**
 * The first time the graphics card is shown something new, the whole game waits while its driver builds a program for it, for as long as
 * two seconds. Bosses are full of things that come late: a chest that tears open, a window that bursts, a train through the ice.
 * So while a level loads, its boss is fought once, fast and unseen, from the entrance until he lies still.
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
export function keepPrograms({ info }: WebGLRenderer): void {
  for (const p of (info.programs ?? []) as unknown as { usedTimes: number }[]) if (!kept.has(p)) { kept.add(p); p.usedTimes++; }
}
