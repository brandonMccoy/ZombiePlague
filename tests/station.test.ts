import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { groundPit } from '../src/assets/ground';
import { makeCan, makeNozzle, makeStation } from '../src/assets/station';
import { HOLE, ISLAND, MANHOLE, overHole, PIT, PUMP, WRECK } from '../src/data/station';

// Signs are painted on a canvas, which only a browser has.
vi.mock('../src/assets/town', () => ({ board: () => new THREE.Object3D() }));

describe('the gas station', () => {
  it('has a hole that takes in the pump and the manhole, and stays clear of the wreck and the store', () => {
    for (const p of [PUMP, MANHOLE]) expect(overHole(p.x, p.z)).toBeLessThan(0.9);
    expect(overHole(WRECK.x + ISLAND.w / 2, WRECK.z)).toBeGreaterThan(2);
    for (const p of HOLE) { expect(overHole(p.x, p.z)).toBeCloseTo(1); expect(p.z).toBeGreaterThan(3); expect(p.x).toBeLessThan(12); }
  });
  it('opens its doors outward, blows up, and goes back to the start', () => {
    const s = makeStation(), box = () => new THREE.Box3().setFromObject(s.group);
    s.group.position.set(204, 0, -215); s.setDoors(1); s.rattle(0.5); s.rattle(0); s.takeNozzle(true);
    expect(box().max.x).toBeLessThan(204 + 16);
    s.blow(1);
    expect(groundPit.value.toArray()).toEqual([204 + PIT.x, -215 + PIT.z, PIT.rx, PIT.rz]);
    s.blow(0); s.takeNozzle(false); s.setDoors(0);
    expect(groundPit.value.z).toBe(0);
  });
  it('has things that fit a hand', () => {
    const long = new THREE.Box3().setFromObject(makeNozzle()).getSize(new THREE.Vector3());
    expect(long.z).toBeGreaterThan(0.2); expect(long.z).toBeLessThan(0.4);
    expect(new THREE.Box3().setFromObject(makeCan('handle')).min.y).toBeLessThan(-0.3);
    expect(Math.abs(new THREE.Box3().setFromObject(makeCan()).getCenter(new THREE.Vector3()).y)).toBeLessThan(0.05);
  });
});
