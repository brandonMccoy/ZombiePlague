import * as THREE from 'three';
import { SHIP } from '../data/docksgear';
import { Kit } from './kit';
import { hasModel } from './models';

/** The old fishing trawler, built in the early seventies. Made by art/dockground.py. Its origin is on the deck amidships, its bow points to +z, and it floats 2.2 m deep. */
export interface Trawler { root: THREE.Group; length: number; beam: number; /** The part of the rail that is out while the gangway lies there. */ gate: THREE.Object3D }
/** What is on the boat stands in its own metres: `a` to the bow and `b` to starboard. */
export const aboard = (o: THREE.Object3D, a: number, b: number, y = 0): void => { o.position.set(-b, y, a); };

const LAMP = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc078).multiplyScalar(3) }), RED = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a10).multiplyScalar(3) }), GREEN = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x30ff60).multiplyScalar(2.4) });
export function makeTrawler(): Trawler {
  const root = new THREE.Group(), ship = new THREE.Group(), { house: h, along, beam } = SHIP; ship.rotation.y = -Math.PI / 2; root.add(ship);
  if (hasModel('docktrawler1')) ship.add(new Kit().model('docktrawler1').build());
  else ship.add(new Kit().box(along, 2.4, beam, 0, -1.2, 0, 0x2a4a52).box(h.a1 - h.a0, 2.4, h.b1 - h.b0, (h.a0 + h.a1) / 2, 1.2, 0, 0x8a8678).build());
  const gate = (hasModel('deckgate1') ? new Kit().model('deckgate1') : new Kit().box(3.2, 0.8, 0.1, 0, 0.4, 0, 0x2a4a52)).build();
  gate.position.set(SHIP.gangway.a, 0, 0); ship.add(gate);
  const bulb = (m: THREE.Material, x: number, y: number, z: number, r = 0.09) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 7), m); o.position.set(x, y, z); ship.add(o); };
  bulb(LAMP, h.a1 + 0.42, 2.3, 0); bulb(LAMP, -3.6, 3.62, 1.5, 0.08); bulb(LAMP, -6.4, 7.66, 0, 0.07); bulb(RED, h.a1 + 0.3, 2.62, -1.8, 0.07); bulb(GREEN, h.a1 + 0.3, 2.62, 1.8, 0.07);
  return { root, length: along, beam, gate };
}
/** Where it lights its own deck: `a`, `b`, metres up. */
export const DECK_LAMPS: readonly { a: number; b: number; y: number; power: number }[] = [{ a: -4, b: 0, y: 3.4, power: 90 }, { a: 4.5, b: 0, y: 4.6, power: 60 }];
