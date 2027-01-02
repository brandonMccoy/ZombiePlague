import * as THREE from 'three';
import { hasThing, makeThing } from './things';

/** What the dead of the amusement park lift, throw, walk on and sell. All of it is built here and painted on small canvases. */
const SIZE = 256;
function painted(draw: (g: CanvasRenderingContext2D, r: () => number) => void, w = SIZE, h = SIZE): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  draw(c.getContext('2d')!, r);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
/** Spots of dirt, rust or blood. */
function spots(g: CanvasRenderingContext2D, r: () => number, n: number, colors: string[], big: number, w = SIZE, h = SIZE): void {
  for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(r() * colors.length)]; g.globalAlpha = 0.15 + r() * 0.5; g.beginPath(); g.ellipse(r() * w, r() * h, r() * big + 1, r() * big * 0.7 + 1, r() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}
const shadowed = <T extends THREE.Object3D>(o: T): T => { o.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
const lazy = <T>(make: () => T) => { let v: T | undefined; return () => (v ??= make()); };
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };

// ---- the barbell

/** Half its length, where the hands hold it, and how thick its globes are. */
export const BARBELL = { half: 0.84, grip: 0.36, globe: 0.225 } as const;
const iron = lazy(() => {
  const map = painted((g, r) => {
    g.fillStyle = '#23211f'; g.fillRect(0, 0, 512, 256); spots(g, r, 260, ['#4a2413', '#2e2a27', '#141312', '#5d3218'], 14, 512, 256);
    g.fillStyle = '#c9b98e'; g.font = 'bold 84px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const x of [128, 384]) g.fillText('1000', x, 128);
    spots(g, r, 90, ['#23211f', '#3a1f12'], 9, 512, 256); spots(g, r, 14, ['#4a0906', '#2c0503'], 22, 512, 256);
  }, 512, 256);
  return new THREE.MeshStandardMaterial({ map, metalness: 0.55, roughness: 0.52 });
});
const bare = lazy(() => new THREE.MeshStandardMaterial({ map: painted((g, r) => { g.fillStyle = '#6b655c'; g.fillRect(0, 0, 256, 256); spots(g, r, 160, ['#4a2a18', '#8a8378', '#2a2623'], 9); }), metalness: 0.8, roughness: 0.38 }));
/** Long along x, its middle at the origin. */
export function makeBarbell(): THREE.Group {
  if (hasThing('barbell')) return makeThing('barbell', ['bar']);
  const g = new THREE.Group(), { half, globe } = BARBELL;
  g.add(mesh(new THREE.CylinderGeometry(0.021, 0.021, half * 2 - globe, 10), bare(), 0, 0, 0, 0, 0, Math.PI / 2));
  for (const m of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(globe, 24, 16), iron(), m * (half - globe * 0.35), 0, 0, 0, m > 0 ? 0.3 : 0.9, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.07, 12), bare(), m * (half - globe * 1.35), 0, 0, 0, 0, (-m * Math.PI) / 2));
  }
  return shadowed(g);
}

// ---- the knife

const blade = lazy(() => new THREE.MeshStandardMaterial({ map: painted((g, r) => { const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, '#d9dde0'); l.addColorStop(0.5, '#8d9499'); l.addColorStop(1, '#c4c9cc'); g.fillStyle = l; g.fillRect(0, 0, 256, 256); spots(g, r, 16, ['#5a0a07', '#350504'], 26); }), metalness: 0.9, roughness: 0.22 }));
const wrap = lazy(() => new THREE.MeshStandardMaterial({ map: painted((g, r) => { g.fillStyle = '#4c0e10'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#1b0506'; for (let y = 0; y < 256; y += 26) g.fillRect(0, y, 256, 9); spots(g, r, 40, ['#120404', '#6b2320'], 10); }), roughness: 0.8 }));
const edge = lazy(() => {
  const s = new THREE.Shape(); s.moveTo(-0.018, 0); s.lineTo(-0.030, 0.10); s.lineTo(0, 0.215); s.lineTo(0.030, 0.10); s.lineTo(0.018, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 1 }); g.translate(0, 0, -0.001); g.rotateX(Math.PI / 2);
  const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8 + 0.5, uv.getY(i) * 4);
  return g;
});
/** Its point is along +z, and the hand holds it at the origin. */
export function makeKnife(): THREE.Group {
  if (hasThing('dagger')) return makeThing('dagger', ['knife']);
  const g = new THREE.Group();
  g.add(mesh(edge(), blade(), 0, 0, 0.05), mesh(new THREE.BoxGeometry(0.026, 0.017, 0.12), wrap(), 0, 0, -0.012), mesh(new THREE.BoxGeometry(0.066, 0.016, 0.012), bare(), 0, 0, 0.05), mesh(new THREE.SphereGeometry(0.014, 8, 6), bare(), 0, 0, -0.075));
  return shadowed(g);
}

// ---- balloons

export const BALLOON_COLORS = [0x9a1410, 0xb07a12, 0x1f5f8a, 0x3f7a22, 0x7a2468, 0xb0480e] as const;
const rubber = new Map<number, THREE.Material>();
const skinOf = (color: number) => {
  let m = rubber.get(color);
  if (!m) {
    // Thin rubber, and something green that swirls inside.
    const s = new THREE.MeshPhysicalMaterial({ color, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.2, transparent: true, opacity: 0.86, emissive: new THREE.Color(color).lerp(new THREE.Color(0x6a9a10), 0.45), emissiveIntensity: 0.22, side: THREE.FrontSide });
    rubber.set(color, (m = s));
  }
  return m;
};
const drop = lazy(() => {
  const pts: THREE.Vector2[] = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI, y = -Math.cos(a), r = Math.sin(a) * (y < 0 ? 1 - 0.16 * y * y : 1); pts.push(new THREE.Vector2(Math.max(0.0001, r * 0.30), y * (y < 0 ? 0.40 : 0.33))); }
  return new THREE.LatheGeometry(pts, 22);
});
/** Its middle is the origin. The string hangs from (0, -0.42, 0) and is not part of it. */
export function makeBalloon(color: number = BALLOON_COLORS[0]): THREE.Group {
  const g = new THREE.Group(), m = skinOf(color);
  g.add(mesh(drop(), m), mesh(new THREE.ConeGeometry(0.030, 0.04, 8), m, 0, -0.412, 0));
  g.children[0].castShadow = true;
  return g;
}
export const makeString = (points: number): THREE.Line => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3)); const l = new THREE.Line(g, cord()); l.frustumCulled = false; return l; };
const cord = lazy(() => new THREE.LineBasicMaterial({ color: 0xb8b0a0, transparent: true, opacity: 0.75 }));

// ---- the stilts

const wood = lazy(() => new THREE.MeshStandardMaterial({ map: painted((g, r) => {
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#a89e86' : '#7a1712'; g.fillRect(0, i * 32, 256, 32); }
  g.globalAlpha = 0.25; g.fillStyle = '#1c130b'; for (let i = 0; i < 90; i++) g.fillRect(r() * 256, 0, 1 + r() * 2, 256); g.globalAlpha = 1;
  spots(g, r, 70, ['#5a4228', '#3b2916', '#6b5232'], 13); spots(g, r, 14, ['#4a0906', '#2c0503'], 26);
}), roughness: 0.75 }));
const strap = lazy(() => new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.6 }));
/** Brandon's stilt goes up the outside of his leg, and he stands on the inner half of its plate. */
const aside = (g: THREE.Group): THREE.Group => { for (const o of g.children) o.position.x += 0.075; return g; };
/** One metre of stilt from the sole of his foot, at the origin, down to y = -1. Stretch it along y to the length it needs. */
export function makeStilt(): THREE.Group {
  if (hasThing('stilt')) return aside(makeThing('stilt', ['stub', 'pole']));
  const g = new THREE.Group(), pole = new THREE.CylinderGeometry(0.058, 0.040, 1, 10);
  g.add(mesh(pole, wood(), 0, -0.5, 0), mesh(new THREE.CylinderGeometry(0.085, 0.10, 0.035, 14), strap(), 0, -0.985, 0));
  return shadowed(g);
}
/** What straps it to the leg: a plate under the foot, and a rail up the calf with two belts. Moves with the foot. */
export function makeStirrup(): THREE.Group {
  if (hasThing('stilt')) { const g = aside(makeThing('stilt', ['stirrup'])); g.children[0].position.y -= 0.1; return g; }
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.13, 0.03, 0.32), wood(), 0, -0.10, 0.07), mesh(new THREE.BoxGeometry(0.03, 0.46, 0.05), wood(), 0.085, 0.12, 0));
  for (const y of [0.04, 0.28]) g.add(mesh(new THREE.TorusGeometry(0.078, 0.014, 6, 16), strap(), 0, y, 0, Math.PI / 2));
  return shadowed(g);
}
/** The end that is left when one snaps: splinters at the bottom, `long` metres. */
export function makeStump(long: number): THREE.Group {
  const g = new THREE.Group(), own = hasThing('stilt') ? makeThing('stilt', ['stub']) : null;
  if (own) own.scale.y = long / 0.2;
  g.add(own ?? mesh(new THREE.CylinderGeometry(0.058, 0.052, long, 8), wood(), 0, -long / 2, 0));
  for (let i = 0; i < 6; i++) { const a = i * 1.05; g.add(mesh(new THREE.ConeGeometry(0.014, 0.12 + 0.05 * (i % 3), 4), wood(), Math.cos(a) * 0.034, -long - 0.05, Math.sin(a) * 0.034, Math.PI + Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2)); }
  return shadowed(g);
}

// ---- for the mirror double

const glass = lazy(() => new THREE.MeshPhysicalMaterial({ color: 0xc8dbe4, metalness: 0.9, roughness: 0.06, envMapIntensity: 1.6, side: THREE.DoubleSide }));
/** A splinter of mirror, its point along -y. */
export function makeShard(long: number, wide: number): THREE.Mesh {
  const g = new THREE.BufferGeometry(), w = wide / 2, t = wide * 0.12;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w * 0.7, long * 0.1, 0, w * 0.1, -long, 0, 0, -long * 0.3, t, 0, -long * 0.3, -t], 3)); g.setIndex([0, 2, 3, 2, 1, 3, 1, 0, 3, 2, 0, 4, 1, 2, 4, 0, 1, 4]);
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  const m = new THREE.Mesh(flat, glass()); m.castShadow = true; return m;
}
