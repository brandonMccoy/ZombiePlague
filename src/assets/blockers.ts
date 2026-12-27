import * as THREE from 'three';
import type { PropId } from '../data/props';
import type { Rng } from '../sim/math';
import { Kit } from './kit';


/**
 * What closes a street. The scanned ones come from art/blockers.py. Those here are put together from vehicles and
 * barriers that the game already has, so they add nothing to the size of the page.
 */
type Make = (id: PropId) => THREE.Object3D;
/** Turned first by `ry`, then laid over on its side (`rx`) or tipped nose up (`rz`) along its own length. */
interface Lie { ry?: number; rx?: number; rz?: number; y?: number }
const D = Math.PI / 180;

function set(group: THREE.Group, o: THREE.Object3D, x: number, z: number, { ry = 0, rx = 0, rz = 0, y = 0 }: Lie = {}): void {
  o.position.set(x, y, z);
  o.rotation.set(rx * D, ry * D, rz * D, 'YXZ');
  group.add(o);
}

const LAYOUTS: Partial<Record<PropId, ((g: THREE.Group, make: Make, rng: Rng) => void)[]>> = {
  roadblock: [(g, make) => {
    set(g, make('police'), -2.55, -0.75, { ry: 14 });
    set(g, make('police'), 2.5, -0.55, { ry: 168 });
    [[-3.75, 1.75, 4], [-1.2, 1.95, -5], [1.3, 1.8, 3], [3.8, 1.9, -7]].forEach(([x, z, ry]) => set(g, make('sawhorse'), x, z, { ry }));
    // One was knocked over in the rush.
    set(g, make('sawhorse'), 0.1, -1.9, { ry: 20, rx: 86, y: 0.32 });
  }],
  pileup: [
    (g, make) => {
      set(g, make('sedan'), -3.0, 0.9, { ry: 12 });
      set(g, make('taxi'), 0.4, -1.1, { ry: -28 });
      set(g, make('sedan'), 3.2, 0.8, { ry: 62 });
      set(g, make('burntcar'), -3.1, -1.35, { ry: -9 });
      // Driven up over the others, and one on its side.
      set(g, make('sedan'), 0.35, 0.75, { ry: 8, rz: 15, y: 0.72 });
      set(g, make('sedan'), 3.4, -1.55, { ry: -4, rx: 90, y: 0.93 });
    },
    (g, make) => {
      set(g, make('sedan'), -3.4, -0.4, { ry: 74 });
      set(g, make('burntcar'), -1.0, 1.0, { ry: -14 });
      set(g, make('sedan'), -0.5, -1.4, { ry: 6, rx: 180, y: 1.42 });
      set(g, make('taxi'), 2.9, 1.2, { ry: 172 });
      set(g, make('sedan'), 3.1, -1.1, { ry: 20 });
      set(g, make('sedan'), 1.5, 0.1, { ry: -80, rz: 12, y: 0.95 });
    },
  ],
  // Everybody wanted to be first through the light.
  taxijam: [(g, make) => {
    set(g, make('taxi'), -3.3, 1.35, { ry: 16 }); set(g, make('taxi'), 1.5, 1.5, { ry: -9 }); set(g, make('taxi'), -1.2, -0.55, { ry: 172 }); set(g, make('sedan'), 3.2, -0.6, { ry: 24 });
    set(g, make('taxi'), -3.6, -1.7, { ry: -6 }); set(g, make('burntcar'), 1.2, -1.8, { ry: 5 });
    set(g, make('taxi'), 0.6, 0.3, { ry: 74, rz: 13, y: 0.86 }); set(g, make('taxi'), 4.0, 1.3, { ry: 98 });
  }],
  // On its side with its roof toward the camera.
  buswreck: [(g, make) => { for (const part of [make('bus'), underneath()]) set(g, part, 0, -1.5, { rx: 90, y: 1.33 }); }],
};

/** What a bus never shows while it stands on its wheels: frame, axles, shaft, tank and exhaust. */
function underneath(): THREE.Group {
  const k = new Kit(), rust = { mat: 'rust' } as const, y = 0.42;
  for (const z of [-0.5, 0.5]) k.box(9.8, 0.2, 0.12, 0, y, z, 0x6a5444, rust);
  for (let x = -4.6; x < 4.8; x += 1.15) k.box(0.1, 0.12, 2.3, x, y + 0.04, 0, 0x5a4a40, rust);
  for (const x of [-3.4, 3.4]) k.cyl(0.09, 0.09, 2.2, x, y - 0.06, 0, 0x4a3c34, { rx: Math.PI / 2, ...rust }).ball(0.24, x, y - 0.06, 0.1, 0x3c332d, 1);
  k.cyl(0.06, 0.06, 5.2, 0.6, y - 0.08, 0.1, 0x5c4c42, { rz: Math.PI / 2, ...rust });
  k.box(1.5, 0.34, 0.6, 0.9, y - 0.05, -0.85, 0x34302c, { mat: 'metal' }).box(1.3, 0.4, 0.9, -4.1, y - 0.02, 0, 0x2b2622, { mat: 'metal' });
  k.cyl(0.05, 0.05, 4.4, -2, y - 0.1, 0.78, 0x6b4a34, { rz: Math.PI / 2, ...rust }).cyl(0.15, 0.15, 0.9, -1.2, y - 0.1, 0.78, 0x59402f, { rz: Math.PI / 2, ...rust }, 10);
  return k.build();
}

/** A blocker made of other props, or nothing when `id` is not one. */
export function composed(id: PropId, rng: Rng, make: Make): THREE.Group | null {
  const looks = LAYOUTS[id];
  if (!looks) return null;
  const g = new THREE.Group();
  g.userData.pieces = true;
  looks[Math.floor(rng() * looks.length)](g, make, rng);
  return g;
}

/** Rough shapes for the ones that need art/blockers.py, for a copy of the game without its models. */
export function plainBlocker(id: PropId, rng: Rng): THREE.Group {
  const k = new Kit(), any = (by: number) => (rng() - 0.5) * by;
  const heap = (w: number, d: number, h: number, n: number, size: number, colors: number[]) => {
    for (let i = 0; i < n; i++) {
      const x = any(w - size), z = any(d - size), top = h * Math.max(0.15, 1 - (2 * z / d) ** 2) * (1 - 0.35 * (2 * x / w) ** 2), s = size * (0.6 + rng() * 0.6);
      k.box(s, Math.max(0.3, top), s * 0.8, x, top / 2, z, colors[i % colors.length], { ry: rng() * 3, rz: any(0.4) });
    }
  };
  switch (id) {
    case 'sawhorse':
      for (const x of [-0.95, 0.95]) for (const s of [-1, 1]) k.box(0.09, 1.05, 0.05, x, 0.5, s * 0.16, 0xc9c4b4, { rx: -s * 0.3 });
      k.box(2.4, 0.24, 0.05, 0, 0.92, 0, 0x2f55a0);
      break;
    case 'trashfire': heap(10, 4, 1.7, 46, 1, [0x23262b, 0x2d3036, 0x3a2c22, 0x15130f]); k.glowBox(7, 0.1, 1, 0, 0.9, 1.2, 0xff7a22); break;
    case 'bodypile': heap(10, 4.5, 1.7, 60, 0.9, [0x5a4a40, 0x3c4350, 0x6a5a48, 0x45201c]); break;
    case 'rubble': heap(10, 6, 2.6, 60, 1.4, [0x8c8576, 0x7a4a3c, 0x6f6a60]); break;
    case 'rubblesmall': heap(5, 4, 1.7, 26, 1, [0x8c8576, 0x7a4a3c, 0x6f6a60]); break;
    case 'barricade': heap(5, 1.8, 2, 20, 0.9, [0x86603a, 0x6e4e30, 0x5a5a55]); break;
    case 'wirewall':
      for (const x of [-3.75, -1.25, 1.25, 3.75]) k.box(2.4, 0.95, 0.6, x, 0.48, 0, 0xa19c90, {}, 0.8);
      k.box(9.8, 0.5, 0.5, 0, 1.25, 0, 0x55595c);
      break;
    case 'pine': case 'firetree':
      k.cyl(0.12, 0.32, 4, 0, 2, 0, id === 'pine' ? 0x4f3b2a : 0x1c1512);
      if (id === 'pine') for (let i = 0; i < 4; i++) k.cyl(0.05, 2.2 - i * 0.45, 2.4, 0, 4.2 + i * 1.5, 0, 0x2f4430); else k.glowBox(0.3, 1.6, 0.3, 0, 1.4, 0.2, 0xff7a22);
      break;
    case 'fallentree': k.cyl(0.4, 0.62, 9, 0, 0.75, 0, 0x4f3b2a, { rz: Math.PI / 2 }); heap(9, 1.6, 1.3, 14, 0.7, [0x3a4a2c, 0x4f3b2a]); break;
    case 'brushfire': heap(8, 3, 1.4, 34, 0.9, [0x1c1512, 0x2c2018]); k.glowBox(6, 0.1, 1, 0, 0.8, 0.9, 0xff7a22); break;
    case 'boulders': heap(5, 3.5, 2, 12, 1.9, [0x6f7068, 0x5c5e58]); break;
    case 'boulder': k.ball(0.95, 0, 0.6, 0, 0x6f7068, 1); break;
    case 'thicket': heap(5, 2.2, 1.7, 30, 0.8, [0x3a4a2c, 0x2f3d26]); break;
    case 'stump': k.cyl(0.42, 0.5, 0.6, 0, 0.3, 0, 0x5c4632); break;
    case 'log': k.cyl(0.3, 0.36, 4, 0, 0.34, 0, 0x4f3b2a, { rz: Math.PI / 2 }); break;
    case 'fern': for (let i = 0; i < 5; i++) k.box(0.9, 0.03, 0.2, 0, 0.3, 0, 0x46602f, { ry: i * 1.26, rz: 0.4 }); break;
    case 'deadwood': for (let i = 0; i < 4; i++) k.box(1.3, 0.07, 0.07, any(0.3), 0.08, any(0.5), 0x5c4a38, { ry: any(1.2) }); break;
  }
  return k.build();
}

