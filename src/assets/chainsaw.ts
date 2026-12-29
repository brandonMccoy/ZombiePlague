import * as THREE from 'three';
import { Kit } from './kit';
import { hasModel } from './models';

/** The chainsaw of the fish market, modelled by art/chainsaw.py. The chain runs round its bar in small links. The grip is at the origin and the bar points along +z. */
const BAR = { x: -0.062, y: 0.012, z0: 0.3, z1: 0.885, r0: 0.036, r1: 0.03 } as const, LINKS = 74;
const ROUND = BAR.z1 - BAR.z0, LAP = 2 * ROUND + Math.PI * (BAR.r0 + BAR.r1);
/** Where a link is, so many metres round the bar, and how it is turned: over the top to the tip, and back below. */
function linkAt(s: number, out: THREE.Matrix4): void {
  const { x, y, z0, z1, r0, r1 } = BAR, tip = Math.PI * r1; let at = ((s % LAP) + LAP) % LAP, py: number, pz: number, a: number;
  if (at < ROUND) { const k = at / ROUND; py = y + r0 + (r1 - r0) * k; pz = z0 + at; a = 0; }
  else if ((at -= ROUND) < tip) { a = at / r1; py = y + Math.cos(a) * r1; pz = z1 + Math.sin(a) * r1; }
  else if ((at -= tip) < ROUND) { const k = at / ROUND; py = y - r1 - (r0 - r1) * k; pz = z1 - at; a = Math.PI; }
  else { a = Math.PI + (at - ROUND) / r0; py = y + Math.cos(a) * r0; pz = z0 + Math.sin(a) * r0; }
  out.makeRotationX(a).setPosition(x, py, pz);
}

/** `run` moves the chain on by so many metres, and shakes the whole saw by `rev`, from 0 to 1. */
export interface Chainsaw { root: THREE.Group; run(metres: number, rev: number): void }
export const SAW_ENDS = { muzzle: 0.92, up: 0.012 } as const;
export function makeChainsaw(): Chainsaw {
  const root = new THREE.Group(), shaking = new THREE.Group(); root.add(shaking);
  shaking.add(hasModel('chainsaw') ? new Kit().model('chainsaw').build()
    : new Kit().box(0.15, 0.16, 0.22, 0, 0.04, 0.2, 0x8a2416).box(0.04, 0.17, 0.05, 0, 0, 0, 0x1b1c1f).box(0.01, 0.07, 0.6, BAR.x, BAR.y, 0.6, 0x86888c).box(0.2, 0.03, 0.03, 0, 0.222, 0.226, 0x1b1c1f).build());
  // A link with a tooth on every other one.
  const shape = (tooth: boolean) => { const s = new THREE.Shape(); s.moveTo(-0.008, -0.004); s.lineTo(0.008, -0.004); s.lineTo(0.008, 0.003); if (tooth) { s.lineTo(0.007, 0.0125); s.lineTo(-0.001, 0.0085); } s.lineTo(-0.008, 0.003); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: tooth ? 0.0095 : 0.006, bevelEnabled: false }).translate(0, 0, tooth ? -0.00475 : -0.003).rotateY(-Math.PI / 2); };
  const steel = new THREE.MeshStandardMaterial({ color: 0x8c8e90, roughness: 0.32, metalness: 0.9, envMapIntensity: 2 }), dark = new THREE.MeshStandardMaterial({ color: 0x3a3230, roughness: 0.5, metalness: 0.8 });
  const sets = [new THREE.InstancedMesh(shape(true), steel, LINKS / 2), new THREE.InstancedMesh(shape(false), dark, LINKS / 2)], m = new THREE.Matrix4(); let gone = 0;
  for (const o of sets) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; shaking.add(o); }
  const lay = () => { for (let i = 0; i < LINKS; i++) { linkAt(gone + (i / LINKS) * LAP, m); sets[i % 2].setMatrixAt(i >> 1, m); } for (const o of sets) o.instanceMatrix.needsUpdate = true; };
  lay();
  return {
    root,
    run(metres, rev) {
      // It goes round faster than anybody can see, so what shows is a steady crawl.
      if (metres) { gone = (gone + metres) % LAP; lay(); }
      const r = () => (Math.random() - 0.5) * 0.0042 * rev; shaking.position.set(r(), r(), r());
    },
  };
}
