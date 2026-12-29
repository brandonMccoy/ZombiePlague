import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HOLDS, type Hold } from '../src/view/holds';
import { DRAW_SECONDS, flip, PistolDrill, RELOAD_AT } from '../src/view/pistol';

const READY = new THREE.Vector3(-0.015, 1.52, 0.665), DT = 1 / 120;
const settle = (d: PistolDrill) => { for (let t = 0; t < 1; t += DT) d.update(DT, null, false); };
const place = (d: PistolDrill) => { const gun = new THREE.Object3D(); d.place(gun, READY); gun.updateMatrix(); return gun; };

describe('the pistol', () => {
  it('comes out of the holster and ends at straight arms', () => {
    const d = new PistolDrill(); d.draw();
    expect(place(d).position.y).toBeLessThan(1.1);
    d.update(DRAW_SECONDS + 0.01, null, false);
    expect(place(d).position.distanceTo(READY)).toBeLessThan(1e-6);
    expect(d.busy).toBe(false);
  });

  it('is nearly up when a shot falls in the middle of the draw', () => {
    const d = new PistolDrill(); d.draw(); d.shot();
    expect(place(d).position.distanceTo(READY)).toBeLessThan(0.08);
  });

  it('moves without a jump in a draw and in a reload', () => {
    for (const reload of [false, true]) {
      const d = new PistolDrill(), hold: Hold = { wrist: new THREE.Vector3(), turn: new THREE.Quaternion(), fingers: [] };
      let gun: THREE.Vector3 | null = null, left: THREE.Vector3 | null = null;
      settle(d); if (!reload) d.draw();
      for (let k = 0; k < 1; k += 1 / 200) {
        d.update(reload ? 0 : DRAW_SECONDS / 200, reload ? k : null, true);
        const g = place(d);
        if (!d.hand('L', g.matrix, hold)) hold.wrist.copy(HOLDS.pistol.L.wrist).applyMatrix4(g.matrix);
        if (gun) expect(g.position.distanceTo(gun)).toBeLessThan(0.02);
        if (left) expect(hold.wrist.distanceTo(left)).toBeLessThan(0.05);
        gun = g.position.clone(); left = hold.wrist.clone();
      }
    }
  });

  it('drops one magazine in each reload', () => {
    const d = new PistolDrill(); settle(d);
    for (let n = 0; n < 2; n++) {
      let fell = 0;
      for (let k = 0; k < 1; k += 0.01) if (d.update(DT, k, true)) { fell++; expect(k).toBeGreaterThanOrEqual(RELOAD_AT.drops); }
      expect(fell).toBe(1);
      settle(d);
    }
  });

  it('drops none when the reload ends before that, and goes back to straight arms', () => {
    const d = new PistolDrill(); settle(d);
    let fell = false;
    for (let k = 0; k < 0.1; k += 0.01) fell = d.update(DT, k, true) || fell;
    for (let t = 0; t < 0.5; t += DT) fell = d.update(DT, null, true) || fell;
    expect(fell).toBe(false); expect(d.busy).toBe(false);
  });

  it('keeps the slide of an empty gun open until the magazine is in', () => {
    const d = new PistolDrill(); settle(d);
    d.update(DT, 0.01, true); d.update(DT, 0.6, true);
    expect(d.slide(0, 0.045)).toBe(0.045);
    d.update(DT, 0.9, true);
    expect(d.slide(0, 0.045)).toBe(0);
  });

  it('flips up at a shot and is back before the next one', () => {
    expect(flip(0.05)).toBeGreaterThan(0.9);
    expect(flip(0.2)).toBe(0);
  });
});
