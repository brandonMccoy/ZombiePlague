import * as THREE from 'three';
import type { Person } from '../assets/people';
import { lerp } from '../sim/math';
import { armTo, chestOf, head, spine } from './motion';
import { shake, surge } from './seizure';

const SIDES = [['L', 1], ['R', -1]] as const;
const hand = new THREE.Vector3(), pole = new THREE.Vector3(), turn = new THREE.Quaternion(), palm = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');

export interface Crawl {
  /** Where it is in its step, radians. */
  step: number;
  /** How far it reaches out: 1 as it crawls, less as it waits. */
  going: number;
  /** How far it has reared up to bite, 0 to 1. */
  bite: number;
  /** How much of it the current holds, 0 to 1. */
  seized: number;
  /** How far its limbs are flung out in the air, 0 to 1. */
  flung: number;
  time: number;
  seed: number;
}

/** The matron's young on hands and knees, each hand moving with the opposite knee. */
export function crawl(p: Person, { step, going, bite, seized, flung, time, seed }: Crawl): void {
  const { at, bones } = p, s = surge(time, seed), j = (n: number) => shake(time * 24, seed + n) * (0.45 + 0.55 * s) * seized, wave = Math.sin(step) * going;
  const thigh = at.thighL.y - at.calfL.y, knee = 0.045 + thigh, pitch = lerp(1.32, 0.62, bite) - 0.25 * s * seized;
  bones.hips.position.set(wave * 0.012 + j(1) * 0.02, knee + (at.hips.y - at.thighL.y) * 0.6 + Math.abs(Math.cos(step)) * 0.012 * going + Math.max(0, j(2)) * 0.05, -0.1 - bite * 0.02);
  p.turn('hips', turn.setFromEuler(e.set(pitch, wave * 0.16 + j(3) * 0.2, wave * 0.1)));
  spine(p, 0.12 - bite * 0.3 + (0.3 * s - 0.1) * seized + j(4) * 0.1, -wave * 0.2, j(5) * 0.2);
  // It looks up at whatever it is after.
  head(p, -1.02 + bite * 0.55 - 0.25 * s * seized + j(6) * 0.3, j(7) * 0.4, Math.sin(time * 3 + seed * 2) * 0.12 + j(8) * 0.3);
  for (const [S, m] of SIDES) {
    const back = -wave * m;
    p.turn(`thigh${S}`, turn.setFromEuler(e.set(-pitch + back * 0.5 + j(9 + m) * 0.3 - flung * 0.5, 0, m * (0.1 + flung * 0.7) + flung * Math.sin(time * 30 + seed) * 0.4)));
    p.turn(`calf${S}`, turn.setFromEuler(e.set(1.5 - back * 0.45 - flung * 0.8 + j(11 + m) * 0.3, 0, 0)));
    p.turn(`foot${S}`, turn.setFromEuler(e.set(0.75, 0, 0)));
  }
  p.root.updateMatrixWorld(true); chestOf(p);
  for (const [S, m] of SIDES) {
    const ahead = m * Math.sin(step) * going, up = Math.max(0, Math.cos(step) * m) * 0.05 * going, wild = Math.sin(time * 30 + seed + m) * 0.1 * flung;
    hand.set(m * 0.13, 0.012 + up, 0.17 + ahead * 0.07);
    hand.lerp(pole.set(m * 0.12, 0.44, 0.27), bite).lerp(pole.set(m * 0.34, 0.3 + wild, 0.1 + wild), flung);
    hand.x += j(13 + m) * 0.05; hand.y += Math.max(0, j(15 + m)) * 0.08; hand.z += j(17 + m) * 0.05;
    armTo(p, S, hand, pole.set(m * 0.7, 0.2, -0.7), palm.setFromEuler(e.set(-1.0 - bite * 0.5, m * 0.2, m * 0.9 * (1 - bite))), 0.15 + bite * 0.5);
  }
}
