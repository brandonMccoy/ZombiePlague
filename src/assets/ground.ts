import * as THREE from 'three';
import type { LevelDef, Rect } from '../data/level';
import type { Rng } from '../sim/math';
import { hasModels } from './models';
import { layerOf, makeSurface, tileSize, weathered, type Surface } from './surface';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PX = 20; // pixels per metre
const MARGIN = 12; // metres drawn past the playable area, so the fog has something to cover

export const makeGround = (level: LevelDef, rng: Rng): THREE.Object3D => (hasModels ? texturedGround(level, rng) : paintedGround(level, rng));

/** Tiling asphalt, paving and earth, with paint, blood and rubbish laid over the top. */
function texturedGround(level: LevelDef, rng: Rng): THREE.Mesh {
  const { x0, z0, x1, z1 } = level.bounds, left = x0 - MARGIN, top = z0 - MARGIN, w = x1 - x0 + MARGIN * 2, h = z1 - z0 + MARGIN * 2;
  const range = (a: number, b: number) => a + rng() * (b - a);
  const pieces: THREE.BufferGeometry[] = [];
  const lay = (r: Rect, y: number, surface: Surface, color: number) => {
    const g = new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2);
    const p = g.getAttribute('position'), uv = g.getAttribute('uv'), c = weathered(new THREE.Color(color)), rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / tileSize(surface), p.getZ(i) / tileSize(surface)); c.toArray(rgb, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(p.count).fill(layerOf(surface)), 1));
    pieces.push(g);
  };
  lay({ x0: left, z0: top, x1: left + w, z1: top + h }, 0, 'dirt', 0x5c564c);
  for (const r of level.lots) lay(r, 0.004, 'asphalt', 0x56585c);
  for (const r of level.parks) lay(r, 0.004, 'dirt', 0x66684a);
  for (const r of level.sidewalks) lay(r, 0.006, 'concrete', 0x85827a);
  for (const r of level.roads) lay(r, 0.008, 'asphalt', 0x4e5054);

  const c = document.createElement('canvas');
  c.width = w * PX; c.height = h * PX;
  const g = c.getContext('2d')!;
  g.scale(PX, PX);
  g.translate(-left, -top);
  g.lineCap = g.lineJoin = 'round';
  const inRect = (r: Rect) => [range(r.x0, r.x1), range(r.z0, r.z1)] as const;
  /** Many small faint dots, thickest in the middle, so nothing has a clean edge. */
  const splat = (x: number, z: number, r: number, color: string, alpha: number, n = 90) => {
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.28, d = r * rng() ** 1.5 * (rng() < 0.12 ? 1.9 : 1);
      g.globalAlpha = alpha * range(0.3, 1);
      g.beginPath(); g.ellipse(x + Math.cos(a) * d, z + Math.sin(a) * d, r * range(0.03, 0.26) * (1.3 - d / r / 2), r * range(0.03, 0.2), a, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  };
  /** A line of slabs, worn away in places. */
  const strip = (x: number, z: number, sx: number, sz: number, color: string) => {
    g.fillStyle = color;
    for (let i = 0; i < sx * sz * 60; i++) { g.globalAlpha = range(0.25, 0.7); g.fillRect(x + rng() * (sx - 0.12), z + rng() * (sz - 0.12), range(0.08, 0.3), range(0.08, 0.3)); }
    g.globalAlpha = 1;
  };
  const [main, cross] = level.roads;
  for (const r of level.sidewalks) {
    const flat = r.x1 - r.x0 > r.z1 - r.z0;
    g.strokeStyle = 'rgba(12,11,10,.75)'; g.lineWidth = 0.05;
    for (let x = r.x0; x < r.x1; x += 2) for (let z = r.z0; z < r.z1; z += 2) {
      if (rng() < 0.3) { g.fillStyle = `rgba(14,13,12,${range(0.1, 0.4)})`; g.fillRect(x, z, 2, 2); }
      g.strokeRect(x, z, 2, 2);
    }
    // Kerb stone, with a grimy joint behind it.
    for (const [a, b] of flat ? [[r.x0, cross.x0], [cross.x1, r.x1]] : [[r.z0, main.z0], [main.z1, r.z1]]) {
      const edge = flat ? (r.z0 < 0 ? r.z1 : r.z0) : (r.x0 < 0 ? r.x1 : r.x0), inward = (flat ? r.z0 : r.x0) < 0 ? -1 : 1;
      const bar = (from: number, wide: number, color: string) => {
        g.fillStyle = color;
        const at = Math.min(edge + from * inward, edge + (from + wide) * inward);
        if (flat) g.fillRect(a, at, b - a, wide); else g.fillRect(at, a, wide, b - a);
      };
      bar(0, 0.2, 'rgba(120,116,108,.8)'); bar(0.2, 0.12, 'rgba(8,8,8,.7)');
    }
  }
  // The slabs were drawn straight across the road, which lies on top of them.
  for (const r of level.roads) g.clearRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
  for (let x = main.x0; x < main.x1; x += 3.4) if (Math.abs(x + 1) > 9.5) strip(x, -0.08, 2, 0.2, '#8a6c30');
  for (let z = cross.z0; z < cross.z1; z += 3.4) if (Math.abs(z + 1) > 10.5) strip(-0.08, z, 0.2, 2, '#8a6c30');
  for (let z = main.z0 + 0.5; z < main.z1 - 0.4; z += 1.1) for (const x of [-8.6, 6.2]) strip(x, z, 2.4, 0.55, '#8e8c84');
  for (let x = cross.x0 + 0.5; x < cross.x1 - 0.4; x += 1.1) for (const z of [-9.6, 7.2]) strip(x, z, 0.55, 2.4, '#8e8c84');
  for (const r of level.lots) for (let x = r.x0 + 2.5; x < r.x1; x += 3.2) for (const z of [r.z0 + 2.5, r.z1 - 8.5]) strip(x, z, 0.16, 5, '#8e8c84');

  // Tyre marks, oil and old blood with drag trails.
  for (let i = 0; i < 16; i++) {
    const r = level.roads[i % 2];
    let [x, z] = inRect(r), a = i % 2 ? Math.PI / 2 : 0;
    g.strokeStyle = 'rgba(6,6,7,.38)'; g.lineWidth = 0.2;
    const bend = range(-0.12, 0.12);
    for (const side of [-0.75, 0.75]) {
      let px = x, pz = z, pa = a;
      g.beginPath(); g.moveTo(px - Math.sin(pa) * side, pz + Math.cos(pa) * side);
      for (let s = 0; s < 14; s++) { pa += bend; px += Math.cos(pa) * 0.6; pz += Math.sin(pa) * 0.6; g.lineTo(px - Math.sin(pa) * side, pz + Math.cos(pa) * side); }
      g.stroke();
    }
  }
  for (let i = 0; i < 60; i++) { const [x, z] = inRect(level.roads[i % 2]); splat(x, z, range(0.4, 1.3), '#060607', 0.2); }
  for (let i = 0; i < 64; i++) {
    const [x, z] = inRect([...level.roads, ...level.sidewalks][i % 6]), r = range(0.35, 1.2);
    splat(x, z, r, '#2e0705', 0.5, 130);
    splat(x, z, r * 0.5, '#1c0403', 0.6, 60);
    if (i % 3 === 0) {
      const a = rng() * 6.28, len = range(1.5, 5);
      for (let d = 0; d < len; d += 0.16) splat(x + Math.cos(a) * d + range(-0.08, 0.08), z + Math.sin(a) * d, 0.26, '#2e0705', 0.3, 8);
    }
  }
  // Leaves, paper and broken glass, blown against the kerbs.
  for (let i = 0; i < 1500; i++) {
    const [x, z] = inRect([...level.sidewalks, ...level.roads][i % 6]), kind = rng();
    g.save(); g.translate(x, z); g.rotate(rng() * 6.28);
    g.fillStyle = kind < 0.18 ? `rgba(150,144,128,${range(0.4, 0.9)})` : kind < 0.75 ? `rgba(${range(40, 80)},${range(28, 48)},16,.85)` : 'rgba(120,140,146,.6)';
    if (kind < 0.18) g.fillRect(0, 0, 0.21, 0.29); else g.fillRect(0, 0, range(0.04, 0.12), range(0.04, 0.1));
    g.restore();
  }
  // Manholes.
  for (const [x, z] of [[-41, 1.4], [-13, -2.2], [1.6, -27], [22, 1], [40, -1.6], [-1.8, 26]]) {
    g.fillStyle = 'rgba(20,20,21,.95)'; g.beginPath(); g.arc(x, z, 0.42, 0, 7); g.fill();
    g.strokeStyle = 'rgba(70,66,60,.9)'; g.lineWidth = 0.05; g.stroke();
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x - 0.28, z + k * 0.12); g.lineTo(x + 0.28, z + k * 0.12); g.stroke(); }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.flipY = false;
  const mesh = new THREE.Mesh(mergeGeometries(pieces), makeSurface(map, new THREE.Vector4(left, top, w, h)));
  mesh.receiveShadow = true;
  return mesh;
}

/** Without the Blender files: everything on one texture. */
function paintedGround(level: LevelDef, rng: Rng): THREE.Mesh {
  const { x0, z0, x1, z1 } = level.bounds;
  const left = x0 - MARGIN, top = z0 - MARGIN, w = x1 - x0 + MARGIN * 2, h = z1 - z0 + MARGIN * 2;
  const c = document.createElement('canvas');
  c.width = w * PX; c.height = h * PX;
  const g = c.getContext('2d')!;
  g.scale(PX, PX);
  g.translate(-left, -top);
  const range = (a: number, b: number) => a + rng() * (b - a);
  const fill = (r: Rect, color: string) => { g.fillStyle = color; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); };
  const inRect = (r: Rect) => [range(r.x0, r.x1), range(r.z0, r.z1)] as const;
  const speckle = (r: Rect, colors: string[], perMetre: number, size: number) => {
    const n = (r.x1 - r.x0) * (r.z1 - r.z0) * perMetre;
    for (let i = 0; i < n; i++) {
      const [x, z] = inRect(r), s = size * range(0.4, 1.4);
      g.fillStyle = colors[Math.floor(rng() * colors.length)];
      g.fillRect(x, z, s, s * range(0.5, 1.2));
    }
  };

  const all = { x0: left, z0: top, x1: left + w, z1: top + h };
  fill(all, '#5a554c');
  speckle(all, ['#4e4a42', '#67614f', '#48453f'], 3, 0.22);

  for (const r of level.parks) {
    fill(r, '#54602f');
    speckle(r, ['#46532a', '#62703a', '#6f6a3a', '#3e4a26'], 14, 0.2);
    g.strokeStyle = '#8a7b5a'; g.lineWidth = 2.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-27, r.z0 - 1); g.bezierCurveTo(-27, 22, -34, 24, -30, 32); g.bezierCurveTo(-26, 40, -16, 36, r.x1, 28); g.stroke();
  }
  for (const r of level.sidewalks) {
    fill(r, '#8d877b');
    for (let x = r.x0; x < r.x1; x += 2) for (let z = r.z0; z < r.z1; z += 2) {
      g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,240,210'},${range(0, 0.09)})`;
      g.fillRect(x, z, 2, 2);
      g.strokeStyle = 'rgba(40,36,30,.45)'; g.lineWidth = 0.05; g.strokeRect(x, z, 2, 2);
    }
  }
  for (const r of [...level.roads, ...level.lots]) {
    fill(r, '#46484b');
    speckle(r, ['#3f4144', '#505255', '#4a4b4d', '#3a3c3f'], 10, 0.16);
    for (let i = 0; i < 7; i++) { // repaired patches
      const [x, z] = inRect(r);
      g.fillStyle = 'rgba(28,29,31,.35)'; g.fillRect(x, z, range(1, 3.4), range(0.8, 2));
    }
  }

  // Lane paint: centre lines and crossings around the junction.
  const [main, cross] = level.roads;
  g.fillStyle = 'rgba(214,170,70,.8)';
  for (let x = main.x0; x < main.x1; x += 3.4) if (Math.abs(x + 1) > 9.5) g.fillRect(x, -0.09, 2, 0.18);
  for (let z = cross.z0; z < cross.z1; z += 3.4) if (Math.abs(z + 1) > 10.5) g.fillRect(-0.09, z, 0.18, 2);
  g.fillStyle = 'rgba(224,220,205,.72)';
  for (let z = main.z0 + 0.5; z < main.z1 - 0.4; z += 1.1) for (const x of [-8.6, 6.2]) g.fillRect(x, z, 2.4, 0.55);
  for (let x = cross.x0 + 0.5; x < cross.x1 - 0.4; x += 1.1) for (const z of [-9.6, 7.2]) g.fillRect(x, z, 0.55, 2.4);
  for (const r of level.lots) for (let x = r.x0 + 2.5; x < r.x1; x += 3.2) for (const z of [r.z0 + 2.5, r.z1 - 8.5]) g.fillRect(x, z, 0.1, 5);

  // Kerbs.
  g.fillStyle = '#b0a998';
  for (const r of level.sidewalks) {
    const flat = r.x1 - r.x0 > r.z1 - r.z0;
    for (const s of flat ? [[r.x0, cross.x0], [cross.x1, r.x1]] : [[r.z0, main.z0], [main.z1, r.z1]]) {
      if (flat) g.fillRect(s[0], r.z0 < 0 ? r.z1 - 0.22 : r.z0, s[1] - s[0], 0.22);
      else g.fillRect(r.x0 < 0 ? r.x1 - 0.22 : r.x0, s[0], 0.22, s[1] - s[0]);
    }
  }
  // Cracks.
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 90; i++) {
    let [x, z] = inRect(level.roads[i % level.roads.length]);
    let a = range(0, 6.28);
    g.strokeStyle = 'rgba(20,20,22,.6)'; g.lineWidth = range(0.03, 0.08);
    g.beginPath(); g.moveTo(x, z);
    for (let s = 0; s < 8; s++) { a += range(-0.7, 0.7); x += Math.cos(a) * 0.5; z += Math.sin(a) * 0.5; g.lineTo(x, z); }
    g.stroke();
  }
  // Oil, dried blood and drag marks.
  const blot = (x: number, z: number, r: number, color: string) => {
    g.fillStyle = color;
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(x + range(-r, r) * 0.7, z + range(-r, r) * 0.7, r * range(0.15, 0.6), 0, 7); g.fill(); }
  };
  for (let i = 0; i < 40; i++) { const [x, z] = inRect(level.roads[i % 2]); blot(x, z, range(0.5, 1.3), 'rgba(16,16,18,.22)'); }
  for (let i = 0; i < 34; i++) {
    const [x, z] = inRect([...level.roads, ...level.sidewalks][i % 6]);
    blot(x, z, range(0.4, 1.1), 'rgba(84,16,14,.32)');
    if (i % 3 === 0) { g.strokeStyle = 'rgba(84,16,14,.3)'; g.lineWidth = 0.45; g.beginPath(); g.moveTo(x, z); g.lineTo(x + range(-3, 3), z + range(-2, 2)); g.stroke(); }
  }
  // Loose paper.
  for (let i = 0; i < 260; i++) {
    const [x, z] = inRect(level.sidewalks[i % level.sidewalks.length]);
    g.save(); g.translate(x + range(-2, 2), z + range(-2, 2)); g.rotate(range(0, 3)); g.fillStyle = `rgba(222,214,192,${range(0.3, 0.75)})`; g.fillRect(0, 0, 0.22, 0.3); g.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(left + w / 2, 0, top + h / 2);
  mesh.receiveShadow = true;
  return mesh;
}
