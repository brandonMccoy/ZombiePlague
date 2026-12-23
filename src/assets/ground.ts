import * as THREE from 'three';
import type { LevelDef, Rect } from '../data/level';
import type { Rng } from '../sim/math';

const PX = 20; // pixels per metre
const MARGIN = 12; // metres drawn past the playable area, so the fog has something to cover

/** Paints the whole street surface onto one texture: asphalt, paving, lines, cracks and stains. */
export function makeGround(level: LevelDef, rng: Rng): THREE.Mesh {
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
