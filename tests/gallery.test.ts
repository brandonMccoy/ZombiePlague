// @ts-expect-error The game itself has no use for the types of Node.
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOSSES, cast, guns, isBoss, movesOf, PARTS, titleOf, visited } from '../src/data/gallery';
import { LEVELS } from '../src/data/levels';
import type { LevelDef } from '../src/data/level';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { hang } from '../src/view/gallery/art';
import { KEEPERS } from '../src/view/gallery/bosses';
import { OPENING, tracks } from '../src/view/gallery/tracks';

const fresh = { beaten: [], bosses: {} }, kinds = Object.keys(ZOMBIES) as ZombieId[];
const at = (id: string) => LEVELS.findIndex((l) => l.id === id);

describe('the characters of the gallery', () => {
  it('has the player and everybody of the game, each with a level of their own or found everywhere', () => {
    const people = cast(fresh, true);
    expect(people.map((p) => p.id).sort()).toEqual(['player', ...kinds.filter((k) => !PARTS.includes(k))].sort());
    expect(people.every((p) => p.open)).toBe(true);
    // Whoever has no level is one that the street sends everywhere.
    expect(people.filter((p) => !p.home).map((p) => p.id).sort()).toEqual(['bloater', 'brute', 'crawler', 'dog', 'matron', 'player', 'runner', 'walker']);
  });
  it('knows every boss, and each level has one', () => {
    for (const level of LEVELS) expect((Object.keys(BOSSES) as (keyof typeof BOSSES)[]).some((b) => level.def[BOSSES[b] as keyof LevelDef]), level.id).toBe(true);
    expect(Object.keys(KEEPERS).sort()).toEqual(Object.keys(BOSSES).sort());
  });
  it('gives everybody something to do that takes time', () => {
    for (const kind of kinds.filter((k) => !isBoss(k) && !PARTS.includes(k))) {
      const moves = movesOf(kind);
      expect(moves.length, kind).toBeGreaterThan(1);
      expect(new Set(moves.map((m) => m.name)).size, kind).toBe(moves.length);
      for (const m of moves) if (!m.dies) for (const s of m.steps) expect(s.seconds, `${kind} ${m.name}`).toBeGreaterThan(0);
    }
    for (const [id, boss] of Object.entries(KEEPERS)) for (const m of boss.moves) if (m.act) expect(boss.acts[m.act], `${id} ${m.act}`).toBeDefined();
  });
  it('opens with the levels the player gets into, and bosses once they are met', () => {
    const open = (save: Parameters<typeof cast>[0]) => cast(save).filter((p) => p.open).map((p) => p.id);
    expect(open(fresh)).toContain('walker');
    expect(open(fresh)).not.toContain('hauler');
    expect(open(fresh)).not.toContain('gator');
    expect(visited(fresh, LEVELS[0].id)).toBe(true);
    expect(visited(fresh, LEVELS[1].id)).toBe(false);
    const past = { beaten: LEVELS.slice(0, at('forest')).map((l) => l.id), bosses: {} };
    expect(open(past)).toEqual(expect.arrayContaining(['hauler', 'attendant', 'gator']));
    expect(open(past)).not.toContain('colossus');
    expect(guns(fresh).map((g) => g.id)).toContain('pistol');
    expect(guns(fresh).length).toBeLessThan(guns(fresh, true).length);
  });
});

describe('the music of the gallery', () => {
  const files = readdirSync('src/assets/sounds/music').filter((f: string) => f.endsWith('.ogg')).map((f: string) => f.slice(0, -4)) as string[];
  it('plays only what there is, and leaves nothing out but short stings', () => {
    const heard = new Set(tracks(fresh, true).flatMap((t) => t.versions.flatMap((v) => v.parts.map((p) => p.file))));
    for (const file of heard) if (file !== OPENING) expect(files).toContain(file);
    // Each of these is a moment within a fight: a head falls, somebody lands or lets go.
    const stings = files.filter((f) => !heard.has(f));
    expect(stings).toEqual(['anchor-back', 'anchor-card', 'anchor-head', 'attendant-slam', 'boss-head', 'captain-board', 'captain-head', 'hauler-launch', 'lion-leaps', 'polar-burst', 'polar-head', 'pumper-ignite', 'ratking-burst', 'ratking-head', 'ringmaster-boom', 'ringmaster-head', 'wheel-snaps']);
  });
  it('has a track for every level and every boss, with names of their own', () => {
    const all = tracks(fresh, true);
    for (const level of LEVELS) expect(all.some((t) => t.id === level.id && t.versions.length === 3), level.id).toBe(true);
    for (const boss of Object.keys(BOSSES)) if (boss !== 'elephant') expect(all.find((t) => t.id === boss)?.versions.length, boss).toBeGreaterThan(2);
    expect(new Set(all.map((t) => t.id)).size).toBe(all.length);
    for (const t of all) { expect(t.name).not.toBe(''); for (const v of t.versions) for (const p of v.parts) expect(p.loud, `${t.id} ${v.name}`).toBeGreaterThan(0); }
  });
  it('keeps later music locked', () => {
    const open = tracks(fresh).filter((t) => t.open).map((t) => t.id);
    expect(open).toEqual(['menu', LEVELS[0].id, 'opening']);
  });
});

describe('concept art', () => {
  it('hangs whatever lies in the folder, in the order of the names', () => {
    expect(hang({})).toEqual([]);
    expect(hang({ 'a/10 The end.png': 'x', 'a/2_first-sketch.JPG': 'y' }).map((p) => p.title)).toEqual(['First sketch', 'The end']);
    expect(titleOf('x/2024.png')).toBe('2024');
  });
  it('puts every picture into a pack of its own', async () => {
    // By a name that the type check does not follow, as that file needs the types of Node.
    const build = '../tools/packs', { packOf } = (await import(/* @vite-ignore */ build)) as { packOf(path: string): string };
    expect(packOf('concept-art/02 burning_woods-sketch.png')).toBe('art-02_burning_woods_sketch');
    expect(packOf('concept-art/02 burning_woods-sketch.png')).toMatch(/^[\w-]+$/);
  });
});
