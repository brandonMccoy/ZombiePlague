import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WeaponId } from '../data/weapons';
import { GUN_ENDS, MAGAZINE, MAGAZINES } from './guns';

export type Fires = Exclude<WeaponId, 'flamethrower' | 'chainsaw'>;
export type Spent = Fires | 'link' | 'magazine' | 'rifleMagazine' | 'smgMagazine';

/** Larger than life, like the guns and a little more, or nobody would see them from up there. */
const SIZE = 1.6 / 1000;
const BRASS = 0xc89a48, DULL = 0xa88040, COPPER = 0xb8683a, SOOT = 0x15110c, BURNT = 0x5a4a58, HULL = 0x780e0b;

/** Rows of [millimetres along, radius, colour], from the middle of the base round the mouth and down the inside. */
type Row = readonly [number, number, number];
interface Shape { rows: Row[]; sides: number; radius: number; /** Colour and radius by the angle, from 0 to 1 round. */ paint?: (row: number, round: number, c: THREE.Color) => void; bend?: (row: number, round: number) => number }

/** A turned shape that lies along x, mouth forward, so large that its radius is 0.4, which is how scraps rest on the ground. */
function turned({ rows, sides, radius, paint, bend }: Shape): THREE.BufferGeometry {
  const mid = (rows[0][0] + Math.max(...rows.map((r) => r[0]))) / 2, k = 0.4 / radius, at: number[] = [], colors: number[] = [], index: number[] = [], c = new THREE.Color();
  // Every step has its own two rings, so edges stay sharp.
  for (let i = 0; i + 1 < rows.length; i++) for (const j of [i, i + 1]) for (let s = 0; s <= sides; s++) {
    const [x, r, color] = rows[j], round = (s % sides) / sides, a = round * Math.PI * 2, far = r * (bend?.(j, round) ?? 1);
    at.push((x - mid) * k, Math.cos(a) * far * k, Math.sin(a) * far * k);
    c.setHex(color); paint?.(j, round, c); colors.push(c.r, c.g, c.b);
  }
  for (let i = 0; i + 1 < rows.length; i++) for (let s = 0; s < sides; s++) {
    const a = i * 2 * (sides + 1) + s, b = a + sides + 1;
    index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** The base of a case: a primer with the dent of the firing pin, a rim, and the groove the extractor grabs. */
const base = (rim: number, groove: number, primer: number, body: number, brass: number): Row[] => [
  [0.9, 0, SOOT], [0.25, primer * 0.35, COPPER], [0.1, primer, COPPER], [0.35, primer * 1.08, SOOT], [0, primer * 1.2, brass], [0, rim * 0.95, brass], [0.3, rim, brass], [1.3, rim, brass], [1.5, groove, DULL], [2.6, groove, DULL], [3.6, body, brass],
];
const nine = (): Row[] => [...base(4.98, 4.4, 2.2, 4.95, BRASS), [18.6, 4.83, BRASS], [19.15, 4.78, DULL], [19.15, 4.5, SOOT], [6, 4.3, SOOT], [6, 0, SOOT]];
const long = (neck: number, brass: number): Row[] => [...base(6, 5.2, 2.65, 5.97, brass), [30, 5.83, brass], [39.6, 5.77, neck], [43.3, 4.38, neck], [50.8, 4.34, neck], [51.2, 4.28, DULL], [51.2, 3.95, SOOT], [40, 3.9, SOOT], [40, 0, SOOT]];

/** The link that held two rounds of a belt together: loops of blackened steel, two round one round and one round the next. */
function link(): THREE.BufferGeometry {
  const loop = (x: number, z: number, wide: number) => new THREE.CylinderGeometry(6.4, 6.4, wide, 10, 1, true, 0, Math.PI * 1.55).rotateZ(Math.PI / 2).translate(x, 0, z);
  const g = mergeGeometries([loop(-8, -6.6, 6), loop(8, -6.6, 6), loop(0, 6.6, 8.5), new THREE.PlaneGeometry(22, 5).rotateX(-Math.PI / 2).translate(0, -6.2, 0)])!;
  const k = 0.4 / 6.4;
  g.scale(k, k, k);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(0.045), 3));
  return g;
}

/** An empty magazine of the pistol, lying on its side along x with the foot behind. As large as the gun, 0.4 to half its width. */
const THIN = 0.01175;
function emptied(long = MAGAZINE.long, deep = 0.034): THREE.BufferGeometry {
  const part = (x: number, y: number, z: number, at: number, shade: number) => {
    const g = new THREE.BoxGeometry(x, y, z).translate(at, 0, 0);
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(shade), 3));
    return g;
  };
  // The follower shows at the open end.
  const tongue = part(0.004, 0.014, deep - 0.01, long / 2, 0.3);
  const g = mergeGeometries([part(long, THIN * 2, deep, 0, 0.05), part(0.008, 0.03, deep + 0.01, -long / 2, 0.02), tongue])!, k = 0.4 / THIN;
  return g.scale(k, k, k);
}

const metal = (over: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.9, envMapIntensity: 3, ...over });

/** What each gun leaves behind: its shape, its radius in metres, and how many may lie about. */
export const CASINGS: Record<Spent, { radius: number; most: number; make: () => { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] } }> = {
  pistol: { radius: 4.95 * SIZE, most: 60, make: () => ({ geometry: turned({ rows: nine(), sides: 16, radius: 4.95 }), material: metal() }) },
  // The same 9 mm round, but the grooves in the chamber of an MP5 burn dark lines along the front of the case.
  smg: { radius: 4.95 * SIZE, most: 170, make: () => {
    const rows = nine(); rows.splice(11, 0, [7.5, 4.92, BRASS], [8, 4.92, BRASS]);
    const soot = new THREE.Color(SOOT);
    return { geometry: turned({ rows, sides: 32, radius: 4.95, paint: (row, round, c) => { if (row >= 12 && row <= 13 && Math.round(round * 32) % 2) c.lerp(soot, 0.85); } }), material: metal() };
  } },
  // The neck keeps the colours of the heat it was softened with.
  rifle: { radius: 5.97 * SIZE, most: 90, make: () => ({ geometry: turned({ rows: long(BURNT, BRASS), sides: 16, radius: 5.97 }), material: metal() }) },
  minigun: { radius: 5.97 * SIZE, most: 260, make: () => ({ geometry: turned({ rows: long(DULL, DULL), sides: 12, radius: 5.97 }), material: metal({ roughness: 0.42 }) }) },
  magazine: { radius: THIN, most: 14, make: () => ({ geometry: emptied(), material: metal({ roughness: 0.4 }) }) },
  rifleMagazine: { radius: THIN, most: 10, make: () => ({ geometry: emptied(MAGAZINES.rifle.size[1], MAGAZINES.rifle.size[2]), material: metal({ roughness: 0.4 }) }) },
  smgMagazine: { radius: THIN, most: 10, make: () => ({ geometry: emptied(MAGAZINES.smg.size[1], MAGAZINES.smg.size[2]), material: metal({ roughness: 0.4 }) }) },
  link: { radius: 6.4 * SIZE, most: 260, make: () => ({ geometry: link(), material: metal({ side: THREE.DoubleSide, roughness: 0.5 }) }) },
  // Red plastic in a brass cup. The crimp that closed it stands open in six folds.
  shotgun: { radius: 10.3 * SIZE, most: 40, make: () => {
    const cup = turned({ rows: [...base(11.2, 10.2, 3.1, 10.45, BRASS), [15.6, 10.45, BRASS], [16, 10.2, DULL]], sides: 24, radius: 10.3 });
    const hull = turned({
      rows: [[16, 10.2, HULL], [40, 10.15, HULL], [61, 10.1, HULL], [66, 10.2, HULL], [70, 9.7, 0x6a0e0b], [69.6, 9.1, SOOT], [60, 9.3, SOOT], [20, 9.3, SOOT], [20, 0, SOOT]], sides: 24, radius: 10.3,
      bend: (row, round) => (row === 4 || row === 5 ? 1 + 0.07 * Math.cos(round * Math.PI * 12) : 1),
    });
    // Each was centred on its own middle.
    cup.translate((8 - 35) * (0.4 / 10.3), 0, 0); hull.translate((43 - 35) * (0.4 / 10.3), 0, 0);
    return { geometry: mergeGeometries([cup, hull], true)!, material: [metal(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0 })] };
  } },
};

/** Where cases leave each gun, from the grip: metres to the left, up and forward. The minigun drops them under its right side. */
export const PORTS: Record<Fires, THREE.Vector3> = {
  pistol: new THREE.Vector3(-0.02, GUN_ENDS.pistol.up, GUN_ENDS.pistol.muzzle - 0.13), shotgun: new THREE.Vector3(-0.022, GUN_ENDS.shotgun.up, GUN_ENDS.shotgun.muzzle - 0.54),
  smg: new THREE.Vector3(-0.022, GUN_ENDS.smg.up + 0.025, GUN_ENDS.smg.muzzle - 0.308), rifle: new THREE.Vector3(-0.025, GUN_ENDS.rifle.up + 0.007, GUN_ENDS.rifle.muzzle - 0.625),
  minigun: new THREE.Vector3(-0.06, GUN_ENDS.minigun.up - 0.06, GUN_ENDS.minigun.muzzle - 0.66),
};
