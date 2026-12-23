import type * as THREE from 'three';
import type { BuildingDef } from '../data/level';
import type { ItemId } from '../data/pickups';
import type { PropId } from '../data/props';
import type { Rng } from '../sim/math';
import { Kit, textPlane } from './kit';

const TIRE = 0x1b1c1f, GLASS = 0x26343f, RUST = 0x6e4028;

function car(body: number, opts: { burnt?: boolean; length?: number; glass?: number } = {}): Kit {
  const k = new Kit(), L = opts.length ?? 4.3, glass = opts.burnt ? 0x121212 : opts.glass ?? GLASS;
  k.box(L, 0.5, 1.8, 0, 0.62, 0, body).box(L * 0.52, 0.5, 1.6, -0.15, 1.1, 0, glass, {}, 0.84).box(L * 0.4, 0.06, 1.34, -0.15, 1.38, 0, body);
  k.box(0.14, 0.22, 1.84, L / 2, 0.46, 0, 0x555a60).box(0.14, 0.22, 1.84, -L / 2, 0.46, 0, 0x555a60);
  for (const x of [-L * 0.31, L * 0.31]) for (const z of [-0.82, 0.82]) {
    k.cyl(0.36, 0.36, 0.24, x, 0.36, z, TIRE, { rx: Math.PI / 2 }, 10).cyl(0.17, 0.17, 0.26, x, 0.36, z, opts.burnt ? RUST : 0x8d9296, { rx: Math.PI / 2 });
  }
  return k;
}

export function makeProp(id: PropId, rng: Rng): THREE.Group {
  const k = new Kit();
  const pick = (list: number[]) => list[Math.floor(rng() * list.length)];
  switch (id) {
    case 'sedan':
      return car(pick([0x4a7a8c, 0x8c3b34, 0x9a9688, 0x4d6b4a, 0x5b5470])).box(0.7, 0.04, 0.9, 1.5, 0.89, 0.2, 0x3a2c26).build();
    case 'taxi':
      return car(0xd9a52b).box(0.3, 0.18, 0.7, -0.15, 1.5, 0, 0xf2ecd8).box(2, 0.12, 1.83, 0, 0.62, 0, 0x202020).build();
    case 'police':
      return car(0xe4e6ea, { length: 4.5 }).box(1.7, 0.48, 1.83, -0.1, 0.62, 0, 0x1d2430).box(0.26, 0.08, 1.2, -0.1, 1.44, 0, 0x222222)
        .glowBox(0.22, 0.14, 0.5, -0.1, 1.53, 0.32, 0xff3b30).glowBox(0.22, 0.14, 0.5, -0.1, 1.53, -0.32, 0x3f7dff).build();
    case 'burntcar':
      return car(0x3b2f2a, { burnt: true }).box(1.3, 0.05, 1.5, 1.35, 0.9, 0, RUST, { rz: 0.16 }).box(0.8, 0.2, 0.9, 1.4, 0.8, 0, 0x151515).build();
    case 'ambulance':
      k.box(3.9, 1.9, 2.2, -0.9, 1.45, 0, 0xe9e6de).box(1.7, 1.2, 2, 1.9, 1.05, 0, 0xe9e6de).box(0.5, 0.6, 1.8, 2.35, 1.6, 0, GLASS)
        .box(3.94, 0.26, 2.24, -0.9, 1.15, 0, 0xc63a30).box(0.9, 0.02, 0.28, -0.9, 2.41, 0, 0xc63a30).box(0.28, 0.02, 0.9, -0.9, 2.41, 0, 0xc63a30)
        .glowBox(0.3, 0.16, 0.6, 1, 2.48, 0.6, 0xff3b30).glowBox(0.3, 0.16, 0.6, 1, 2.48, -0.6, 0xff3b30);
      for (const x of [-1.8, 1.8]) for (const z of [-1, 1]) k.cyl(0.44, 0.44, 0.26, x, 0.44, z, TIRE, { rx: Math.PI / 2 }, 10);
      return k.build();
    case 'bus':
      k.box(10.5, 2.3, 2.6, 0, 1.75, 0, 0xb8762c).box(10, 0.75, 2.64, -0.1, 2.1, 0, GLASS).box(10.54, 0.2, 2.66, 0, 1.3, 0, 0x2a2a2a).box(10.2, 0.16, 2.3, 0, 2.96, 0, 0xc98a40);
      for (let x = -4.6; x < 5; x += 1.55) k.box(0.16, 0.8, 2.68, x, 2.1, 0, 0xb8762c);
      k.box(1.4, 0.1, 1.2, -2, 3.08, 0, 0x7a7a72).box(1.4, 0.1, 1.2, 2.4, 3.08, 0, 0x7a7a72);
      for (const x of [-3.4, 3.4]) for (const z of [-1.2, 1.2]) k.cyl(0.5, 0.5, 0.3, x, 0.5, z, TIRE, { rx: Math.PI / 2 }, 10);
      return k.build();
    case 'container': {
      const c = pick([0x8c3f2e, 0x2f6272, 0x5d6b3a]);
      k.box(6, 2.5, 2.4, 0, 1.3, 0, c);
      for (let x = -2.8; x <= 2.8; x += 0.4) k.box(0.14, 2.3, 2.5, x, 1.3, 0, c).box(0.14, 0.06, 2.3, x, 2.57, 0, c);
      return k.build();
    }
    case 'barrier':
      return k.box(2.4, 0.3, 0.6, 0, 0.15, 0, 0xa19c90).box(2.4, 0.6, 0.36, 0, 0.6, 0, 0xb3aea2, {}, 0.8)
        .box(0.5, 0.2, 0.37, -0.6, 0.62, 0, 0xd06a2a).box(0.5, 0.2, 0.37, 0.5, 0.62, 0, 0xd06a2a).build();
    case 'sandbags':
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - (r % 2); i++) {
        k.box(0.56, 0.24, 0.62 - r * 0.08, -0.88 + i * 0.59 + (r % 2) * 0.3, 0.13 + r * 0.23, 0, r % 2 ? 0x9a8a62 : 0xa99a70, { ry: (rng() - 0.5) * 0.16 }, 0.9);
      }
      return k.build();
    case 'dumpster':
      return k.box(2.2, 1.1, 1.3, 0, 0.72, 0, 0x3c6b4c, {}, 1.06).box(2.3, 0.08, 1.36, 0, 1.3, 0, 0x26302a, { rx: 0.05 }).box(2.3, 0.1, 1.38, 0, 1, 0, 0x315a40).build();
    case 'bench':
      return k.box(2, 0.08, 0.5, 0, 0.46, 0.04, 0x86603a).box(2, 0.4, 0.07, 0, 0.78, -0.22, 0x86603a, { rx: -0.15 })
        .box(0.1, 0.46, 0.5, -0.8, 0.23, 0, 0x33373b).box(0.1, 0.46, 0.5, 0.8, 0.23, 0, 0x33373b).build();
    case 'crate':
      return k.box(1.14, 1.14, 1.14, 0, 0.58, 0, 0x9a7444).box(1.2, 0.14, 1.2, 0, 0.08, 0, 0x74552f).box(1.2, 0.14, 1.2, 0, 1.08, 0, 0x74552f)
        .box(1.2, 1.1, 0.14, 0, 0.58, 0.54, 0x74552f, { rz: 0 }, 0.2).build();
    case 'lamp':
      return k.cyl(0.07, 0.11, 5, 0, 2.5, 0, 0x39424a).cyl(0.18, 0.22, 0.4, 0, 0.2, 0, 0x2c3339).box(0.1, 0.1, 1.5, 0, 4.95, 0.65, 0x39424a)
        .box(0.34, 0.14, 0.7, 0, 4.95, 1.4, 0x2c3339).glowBox(0.24, 0.05, 0.56, 0, 4.86, 1.4, 0xffe2a4).build();
    case 'hydrant':
      return k.cyl(0.16, 0.19, 0.6, 0, 0.3, 0, 0xb8342a).ball(0.17, 0, 0.64, 0, 0xb8342a, 1).box(0.5, 0.13, 0.13, 0, 0.44, 0, 0xc9b070).build();
    case 'tree': {
      k.cyl(0.14, 0.26, 2.4, 0, 1.2, 0, 0x4f3b2a);
      const g = pick([0x5b6b35, 0x7a6a30, 0x49602f]);
      k.ball(1.15, 0, 3, 0, g).ball(0.85, 0.75, 2.6, 0.3, g).ball(0.8, -0.7, 2.7, -0.2, g).ball(0.7, 0.1, 3.8, -0.1, g);
      return k.build();
    }
    case 'firebarrel':
      return k.cyl(0.38, 0.38, 0.95, 0, 0.48, 0, RUST, {}, 10).cyl(0.4, 0.4, 0.06, 0, 0.35, 0, 0x4a2a1a, {}, 10).cyl(0.4, 0.4, 0.06, 0, 0.68, 0, 0x4a2a1a, {}, 10)
        .glowBox(0.46, 0.06, 0.46, 0, 0.95, 0, 0xff9a3c).build();
    case 'fence':
      for (let x = -3; x <= 3; x += 0.5) k.box(0.06, 1.05, 0.06, x, 0.55, 0, 0x2f3a38);
      return k.box(6.1, 0.07, 0.08, 0, 1, 0, 0x2f3a38).box(6.1, 0.07, 0.08, 0, 0.25, 0, 0x2f3a38).build();
    case 'trash':
      for (let i = 0; i < 3; i++) k.ball(0.26 + rng() * 0.12, (rng() - 0.5) * 0.8, 0.22, (rng() - 0.5) * 0.7, pick([0x23262b, 0x2d3036, 0x4a4438]));
      return k.box(0.5, 0.36, 0.4, 0.4, 0.18, 0.3, 0x96794e, { ry: rng() * 3 }).build();
  }
}

/** Origin at the footprint centre. Its front, with door and sign, faces +z. */
export function makeBuilding(def: BuildingDef, rng: Rng, material: THREE.Material): THREE.Group {
  const w = def.x1 - def.x0, d = def.z1 - def.z0, h = def.h, k = new Kit(), front = d / 2, trim = def.trim ?? 0x4a4640;
  k.box(w, h, d, 0, h / 2, 0, def.color).box(w + 0.3, 0.4, d + 0.3, 0, h - 0.1, 0, 0x4c4a48);
  k.box(w - 0.5, 0.1, d - 0.5, 0, h + 0.1, 0, 0x45474a);
  // Rooftop clutter.
  for (let i = 0; i < Math.max(2, (w * d) / 70); i++) {
    const x = (rng() - 0.5) * (w - 3), z = (rng() - 0.5) * (d - 3);
    if (rng() < 0.6) k.box(1.5, 0.8, 1.2, x, h + 0.5, z, 0x8a8f92).cyl(0.4, 0.4, 0.08, x, h + 0.94, z, 0x33383c);
    else k.cyl(0.18, 0.18, 0.9, x, h + 0.5, z, 0x6c6f70);
  }
  k.box(w * 0.34, 0.03, 0.6, w * 0.1, h + 0.17, d * 0.2, 0x5a5448, { ry: 0.5 });

  const shop = def.sign !== undefined, tall = h > 6;
  if (shop) {
    k.box(w, 0.5, 0.3, 0, 3.3, front + 0.1, trim).box(1.5, 2.4, 0.16, 0, 1.2, front + 0.04, 0x2a2624);
    for (const s of [-1, 1]) {
      const x = s * (w / 4 + 0.4), ww = w / 2 - 2.2;
      k.box(ww + 0.3, 2.1, 0.12, x, 1.6, front + 0.02, 0x3a3733);
      if (rng() < 0.55) k.glowBox(ww, 1.8, 0.05, x, 1.6, front + 0.09, 0x5a4a2c);
      else k.box(ww, 1.8, 0.05, x, 1.6, front + 0.09, 0x1b2226);
      // Boarded up.
      for (let i = 0; i < 3; i++) k.box(ww * 0.95, 0.24, 0.07, x, 1.05 + i * 0.55, front + 0.15, 0x86663f, { rz: (rng() - 0.5) * 0.14 });
      k.box(ww + 0.4, 0.08, 1.1, x, 2.95, front + 0.5, trim, { rx: 0.35 });
    }
  }
  if (tall) {
    for (let y = 5; y < h - 1.4; y += 2.7) {
      const n = Math.floor(w / 2.4);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 2.4, r = rng();
        k.box(1.3, 1.6, 0.1, x, y + 0.5, front + 0.02, 0x3c3935);
        if (r < 0.13) k.glowBox(1.05, 1.35, 0.05, x, y + 0.5, front + 0.07, 0xb98a45);
        else k.box(1.05, 1.35, 0.05, x, y + 0.5, front + 0.07, r < 0.55 ? 0x1d272e : 0x141414);
        if (r > 0.85) k.box(1.4, 0.24, 0.08, x, y + 0.5, front + 0.12, 0x86663f, { rz: 0.4 });
        k.box(1.5, 0.12, 0.24, x, y - 0.36, front + 0.08, 0x6d675e);
      }
      for (const s of [-1, 1]) for (let z = -d / 2 + 2; z < d / 2 - 1; z += 3) k.box(0.08, 1.4, 1.1, (s * w) / 2, y + 0.5, z, 0x1b2329);
    }
  }
  const group = k.build(material);
  if (def.sign) {
    const sign = textPlane(def.sign, 1.15, '#fff3d6', `#${(def.trim ?? 0x444444).toString(16).padStart(6, '0')}`);
    sign.position.set(0, 4, front + 0.3);
    (sign.material as THREE.MeshBasicMaterial).color.setScalar(0.72);
    group.add(sign);
  }
  return group;
}

export function makeItem(id: ItemId): THREE.Group {
  const k = new Kit();
  if (id === 'medkit') {
    k.box(0.7, 0.42, 0.46, 0, 0, 0, 0xf2efe8)
      .glowBox(0.28, 0.1, 0.48, 0, 0, 0, 0xff4238).glowBox(0.1, 0.28, 0.48, 0, 0, 0, 0xff4238)
      .glowBox(0.4, 0.03, 0.13, 0, 0.215, 0, 0xff4238).glowBox(0.13, 0.03, 0.4, 0, 0.215, 0, 0xff4238);
  } else if (id === 'armor') {
    k.box(0.6, 0.62, 0.26, 0, 0, 0, 0x3d6ea8).box(0.16, 0.2, 0.26, 0.2, 0.38, 0, 0x2c507a).box(0.16, 0.2, 0.26, -0.2, 0.38, 0, 0x2c507a)
      .box(0.44, 0.3, 0.3, 0, 0, 0, 0x7fb1e6);
  } else {
    k.box(0.66, 0.38, 0.42, 0, 0, 0, 0x5b6a35).box(0.7, 0.08, 0.46, 0, 0.2, 0, 0x46522a);
    for (let i = -2; i <= 2; i++) k.cyl(0.035, 0.045, 0.26, i * 0.11, 0.34, 0, 0xe0b04a, {}, 6);
  }
  return k.build();
}
