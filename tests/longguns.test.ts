import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HOLDS, type Hold } from '../src/view/holds';
import { BUTT, LOAD_AT, LongDrill, LOWERED, STAYS_UP } from '../src/view/longgun';
import { CARRIED, PUSHED_AT, ShotgunDrill } from '../src/view/shotgun';

const READY = new THREE.Vector3(-0.19, 1.37, 0.48), DT = 1 / 120;
const wait = (d: LongDrill | ShotgunDrill, seconds: number) => { for (let t = 0; t < seconds; t += DT) d.update(DT, null); };
const place = (d: LongDrill | ShotgunDrill) => { const gun = new THREE.Object3D(); d.place(gun, READY); gun.updateMatrix(); return gun; };
const left = (d: LongDrill | ShotgunDrill, id: 'rifle' | 'smg' | 'shotgun', gun: THREE.Object3D) => {
  const hold: Hold = { wrist: new THREE.Vector3(), turn: new THREE.Quaternion(), fingers: [] };
  if (!d.hand('L', gun.matrix, hold)) hold.wrist.copy(HOLDS[id].L.wrist).applyMatrix4(gun.matrix);
  return hold.wrist;
};

describe.each(['rifle', 'smg'] as const)('the %s', (id) => {
  it('points down until it fires, and goes down again a while after', () => {
    const d = new LongDrill(id); wait(d, 1);
    expect(d.drop).toBeCloseTo(LOWERED);
    d.shot(); expect(d.drop).toBeLessThan(0.08);
    wait(d, 0.1); expect(d.drop).toBeCloseTo(0);
    wait(d, STAYS_UP + 0.7); expect(d.drop).toBeCloseTo(LOWERED);
  });

  it('keeps the stock in the shoulder', () => {
    const d = new LongDrill(id), butt = () => BUTT[id].clone().applyMatrix4(place(d).matrix); wait(d, 1);
    const low = butt(); d.shot(); wait(d, 0.2);
    expect(butt().distanceTo(low)).toBeLessThan(0.02);
  });

  it('reloads without a jump and drops one magazine', () => {
    const d = new LongDrill(id); d.shot(); wait(d, 0.2);
    let was: THREE.Vector3 | null = null, fell = 0;
    for (let k = 0; k < 1; k += 1 / 200) {
      if (d.update(0.009, k)) { fell++; expect(k).toBeGreaterThanOrEqual(LOAD_AT.drops); }
      const now = left(d, id, place(d));
      if (was) expect(now.distanceTo(was)).toBeLessThan(0.05);
      was = now;
    }
    expect(fell).toBe(1);
  });
});

describe('the shotgun', () => {
  it('is carried low and level, and comes up to fire', () => {
    const d = new ShotgunDrill(); wait(d, 1);
    const low = place(d);
    expect(low.position.distanceTo(READY.clone().add(CARRIED))).toBeLessThan(1e-6); expect(low.rotation.x).toBeCloseTo(0);
    d.shot(); wait(d, 0.1);
    expect(place(d).position.distanceTo(READY)).toBeLessThan(1e-6);
  });

  it('takes shells from the belt once and then pushes in one after another', () => {
    const d = new ShotgunDrill(); d.shot(); wait(d, 0.2);
    const lowest = [9, 9, 9], shell = { foot: new THREE.Object3D(), spare: new THREE.Object3D() };
    for (let n = 0; n < 3; n++) for (let k = 0; k < 1; k += 0.02) {
      d.update(0.008, k); const gun = place(d); lowest[n] = Math.min(lowest[n], left(d, 'shotgun', gun).y);
      d.carry(shell, gun, new THREE.Matrix4());
      if (k > PUSHED_AT) expect(shell.spare.visible).toBe(false); else if (n) expect(shell.spare.visible).toBe(true);
    }
    expect(lowest[0]).toBeLessThan(1.1); expect(Math.min(lowest[1], lowest[2])).toBeGreaterThan(1.15);
    // Back on the pump.
    wait(d, 0.3); expect(d.busy).toBe(false);
  });
});
