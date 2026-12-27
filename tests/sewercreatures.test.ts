import { expect, test } from 'vitest';
import * as THREE from 'three';
import { TENTACLES, Glutton } from '../src/assets/glutton';
import { roachShape } from '../src/assets/roach';
import { ZOMBIES } from '../src/data/zombies';
import { GluttonBody } from '../src/view/glutton';
import { Roaches } from '../src/view/roaches';
import { streetClips } from '../src/view/street';
import type { Zombie } from '../src/sim/world';

const ailing = { buildup: { fire: 0, ice: 0, acid: 0, electric: 0 }, active: {} };
const zombie = (kind: 'glutton' | 'roaches', more: Partial<Zombie>) => ({ id: 3, kind, x: 4, z: 2, heading: 0, health: ZOMBIES[kind].health, state: 'chase', timer: 0, ailing, ...more }) as unknown as Zombie;

test('the tentacles of a glutton reach the spot they lash at', () => {
  const model = new Glutton(), gore: string[] = [], body = new GluttonBody(model, 3, (what) => gore.push(what));
  model.root.position.set(4, 0, 2);
  const z = zombie('glutton', { state: 'windup', timer: 1, gut: { open: false, x: 5, z: 7 } }), dt = 1 / 60;
  for (let i = 0; i < 60; i++) { z.timer -= dt; body.pose(dt, z, ZOMBIES.glutton, 0, i * dt); }
  expect(model.tentacles.every((t) => !t.mesh.visible)).toBe(true);
  z.gut!.open = true; z.state = 'chase';
  for (let i = 0; i < 60; i++) body.pose(dt, z, ZOMBIES.glutton, 0, 1 + i * dt);
  expect(gore).toContain('burst');
  z.state = 'windup'; z.timer = ZOMBIES.glutton.windup;
  for (; z.timer > 0; z.timer -= dt) body.pose(dt, z, ZOMBIES.glutton, 0, 3 - z.timer);
  model.root.updateMatrixWorld(true);
  const near = model.tentacles.map((t) => t.bones.at(-1)!.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(5, 0, 7)));
  expect(near).toHaveLength(TENTACLES);
  expect(Math.min(...near)).toBeLessThan(1);
  for (let age = 0; age < 6; age += dt) body.fall(age, 0);
  model.root.updateMatrixWorld(true);
  // Limp on the floor, all of them.
  for (const t of model.tentacles) expect(t.bones.at(-1)!.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(0.2);
});

test('a swarm thins out as it is shot, and is gone after a while', () => {
  const scene = new THREE.Scene(), swarm = new Roaches(scene, () => 0), mesh = scene.children[0] as THREE.InstancedMesh, z = zombie('roaches', {}), far = { x: 50, z: 0 };
  swarm.update(1 / 60, [z], far);
  const full = mesh.count;
  expect(full).toBeGreaterThan(40);
  z.health /= 2;
  swarm.update(1 / 60, [z], far);
  swarm.died(z.id);
  for (let i = 0; i < 60 * 15; i++) swarm.update(1 / 60, [], far);
  expect(mesh.count).toBe(0);
  expect(roachShape().getAttribute('position').count / 3).toBeLessThan(400);
});

test('every creature of the sewers has sounds of its own', () => {
  const kinds = new Set(streetClips().map(([kind]) => kind));
  for (const kind of ['ghoul-breath', 'ghoul-scream', 'ghoul-pain', 'ghoul-attack', 'ghoul-die', 'glutton-breath', 'glutton-split', 'glutton-writhe', 'glutton-rear', 'glutton-lash', 'glutton-pain', 'glutton-die',
    'rat-squeak', 'rat-chase', 'rat-attack', 'rat-pain', 'rat-die', 'roach-chitter', 'roach-hiss', 'roach-crunch', 'roach-die', 'roach-pour']) expect(kinds, kind).toContain(kind);
});
