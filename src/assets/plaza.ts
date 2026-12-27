import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAZA } from '../data/anchor';
import { NETWORK } from '../data/city';
import { rad } from '../sim/math';
import { plainPlaza, type PlazaModel } from '../view/anchorstage';
import { drawLogo, FONT, NAVY, RED } from './broadcast';
import { board, cityProp, letters, plane } from './city';
import { line } from './ads';
import { Kit, mergeModels } from './kit';
import { hasModel } from './models';

/** The plaza of the network at the end of level 6, out of the models of art/cityplaza.py. The boss fight moves its parts, see src/view/anchorstage.ts. */
const make = (name: string, tint?: number): THREE.Group => new Kit().model(name, 0, 0, 0, tint === undefined ? {} : { tint }).build();
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, turn = 0, lean = 0): T => { o.position.set(x, y, z); o.rotation.set(rad(lean), rad(turn), 0, 'YXZ'); return o; };
const G = 9.8;

/** The studio's window. It bursts toward the plaza as `k` goes from 0 to 1, and what is left lies there and sticks in the frame. */
function glazing(): { group: THREE.Group; set(k: number): void } {
  const { x0, x1, sill, top } = PLAZA.window, w = x1 - x0, h = top - sill, group = new THREE.Group();
  const clear = new THREE.MeshStandardMaterial({ color: 0x9cc0e0, transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const bits = new THREE.MeshStandardMaterial({ color: 0xbcd4e4, transparent: true, opacity: 0.5, roughness: 0.1, metalness: 0.3, side: THREE.DoubleSide });
  const whole = at(new THREE.Mesh(new THREE.PlaneGeometry(w, h), clear), 0, (top + sill) / 2, 0);
  // Teeth along the frame.
  const teeth: number[] = [], tooth = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => teeth.push(ax, ay, 0, bx, by, 0, cx, cy, 0);
  for (let x = x0; x < x1 - 0.1; x += 0.42) { const a = Math.sin(x * 9.1) * 0.5 + 0.5, b = Math.sin(x * 5.3 + 2) * 0.5 + 0.5; tooth(x, sill, x + 0.42, sill, x + 0.1 + a * 0.2, sill + 0.06 + a * 0.3); tooth(x, top, x + 0.42, top, x + 0.1 + b * 0.2, top - 0.08 - b * 0.42); }
  for (let y = sill; y < top - 0.2; y += 0.5) { const a = Math.sin(y * 7) * 0.5 + 0.5; tooth(x0, y, x0, y + 0.5, x0 + 0.08 + a * 0.3, y + 0.25); tooth(x1, y, x1, y + 0.5, x1 - 0.08 - a * 0.26, y + 0.2); }
  const rim = new THREE.BufferGeometry(); rim.setAttribute('position', new THREE.Float32BufferAttribute(teeth, 3)); rim.computeVertexNormals(); const left = new THREE.Mesh(rim, bits);
  const shard = new THREE.BufferGeometry(); shard.setAttribute('position', new THREE.Float32BufferAttribute([-0.16, -0.12, 0, 0.18, -0.06, 0, 0.02, 0.2, 0], 3)); shard.computeVertexNormals();
  const N = 130, flying = new THREE.InstancedMesh(shard, bits, N), dummy = new THREE.Object3D(); flying.frustumCulled = false;
  const r = (i: number, n: number) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
  group.add(whole, left, flying);
  return {
    group, set(k) {
      whole.visible = k <= 0; left.visible = flying.visible = k > 0;
      if (k <= 0) return;
      const t = k * 0.8;
      for (let i = 0; i < N; i++) {
        const y0 = sill + r(i, 2) * h, up = 0.5 + r(i, 3) * 2, out = 1.4 + r(i, 4) * 6, fall = (up + Math.sqrt(up * up + 2 * G * y0)) / G, s = Math.min(t, fall), down = t >= fall;
        dummy.position.set(x0 + r(i, 1) * w + (r(i, 5) - 0.5) * 2.4 * s, Math.max(0.03, y0 + up * s - (G * s * s) / 2), 0.1 + out * s);
        dummy.rotation.set(down ? -Math.PI / 2 : i + t * 9 * r(i, 6), down ? 0 : i * 2 + t * 7, down ? i * 1.7 : 0); dummy.scale.setScalar(0.4 + r(i, 7) * 0.9); dummy.updateMatrix(); flying.setMatrixAt(i, dummy.matrix);
      }
      flying.instanceMatrix.needsUpdate = true;
    },
  };
}

/** What is painted behind him: the city as it was, in the network's blue. */
const backdrop = () => plane('studioback', 9.9, 3.4, 0.85, (g, W, H, luck) => {
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#081038'); sky.addColorStop(1, '#2a56b4'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (const [dark, tall] of [['#10286a', 0.72], ['#0a1846', 0.5]] as const) for (let x = 0; x < W;) { const w = W * (0.02 + luck() * 0.045), h = H * tall * (0.35 + luck() * 0.65); g.fillStyle = dark; g.fillRect(x, H - h, w, h); g.fillStyle = 'rgba(190,215,255,.55)'; for (let y = H - h + 6; y < H; y += 9) for (let q = x + 4; q < x + w - 4; q += 7) if (luck() > 0.6) g.fillRect(q, y, 3, 4); x += w + 2; }
  g.fillStyle = RED; g.fillRect(0, H * 0.12, W, H * 0.02); g.fillRect(0, H * 0.34, W, H * 0.02); drawLogo(g, W * 0.08, H * 0.17, H * 0.14); drawLogo(g, W * 0.8, H * 0.17, H * 0.14);
}, 60);

export function makePlaza(): PlazaModel {
  if (!hasModel('studio1')) return plainPlaza();
  const { screen: s, strip, exit, way, window: win, lights, crane: foot } = PLAZA, group = new THREE.Group(), signs: THREE.Object3D[] = [], sign = (o: THREE.Object3D, x: number, y: number, z: number, turn = 0, lean = 0) => signs.push(at(o, x, y, z, turn, lean));
  group.add(new Kit().model('studio1').model('parkpillars1').model('plazacables1').build());
  const lean = Math.atan2(s.leans, s.h), screen = at(new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h)), s.x, s.y, 0.05 + s.leans / 2 + 0.02, 0, (lean * 180) / Math.PI), line2 = at(new THREE.Mesh(new THREE.PlaneGeometry(strip.w, strip.h)), 0, strip.y, 0.42);
  // The strip hangs in a box of its own, clear of the piers.
  group.add(screen, line2, new Kit().box(strip.w + 0.2, strip.h + 0.16, 0.3, 0, strip.y, 0.25, 0x14161a).build());
  sign(board('THE NEWS NEVER DIES', 6.6, 0.66, RED, '#ffffff', FONT, 1.3), -12, 4.15, 0.13); sign(board('ASK FOR OUR SURVIVOR', 6.2, 0.66, RED, '#ffffff', FONT, 1.3, ''), 9.8, 4.15, 0.13);
  sign(letters(NETWORK.name, 6.4, 0.9, '#ffffff', FONT, 1.7, 0.04, 800), -12, 7.7, 0.16);
  sign(plane('plazalogo', 2.6, 2.6, 1.5, (g, W, H) => { g.fillStyle = NAVY; g.fillRect(0, 0, W, H); g.fillStyle = RED; g.fillRect(0, H * 0.82, W, H * 0.18); drawLogo(g, W * 0.1, H * 0.28, H * 0.36); g.fillStyle = '#fff'; line(g, 'STUDIO A', W / 2, H * 0.94, W * 0.8, H * 0.1, FONT, 0.1, 700); }, 110), 9.7, 7.7, 0.16);
  sign(backdrop(), 0, 2.25, 0.45 - win.deep + 0.02 - 0.42); sign(board('ON AIR', 1.3, 0.36, '#d01818', '#ffffff', FONT, 1.6), -4.96, 3.1, -2.4, 90);
  const lit = mergeModels(signs); for (const m of lit.children) m.castShadow = false; group.add(lit);

  const glass = glazing(); group.add(glass.group);
  const bulbs = lights.map((l) => { const m = at(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.26, 14), new THREE.MeshBasicMaterial()), l.x, 2.33, l.z); group.add(m); return m.material; });

  const [, dh, dd] = PLAZA.desk.size, desk = make('newsdesk1'), deskBroken = make('newsdeskbroken1');
  desk.add(at(plane('desklogo', 1.7, 0.5, 1.2, (g, W, H) => { g.fillStyle = RED; g.fillRect(0, 0, W, H); drawLogo(g, W * 0.05, H * 0.2, H * 0.6); g.fillStyle = '#fff'; line(g, NETWORK.name, W * 0.42, H * 0.66, W * 0.54, H * 0.44, FONT, 0.02, 800, 'left'); }, 140), 0, dh * 0.49, dd / 2 - 0.02));

  const vans = PLAZA.vans.map(() => { const g = new THREE.Group(), whole = cityProp('newsvan', () => 0) ?? make('newsvan1'), burnt = make('newsvan1', 0x2c2624); burnt.visible = false; burnt.rotation.z = rad(1.5); burnt.position.y = -0.06; g.add(whole, burnt); return { g, whole, burnt }; });

  const faces = [0, 180].flatMap((turn) => [-0.68, 0, 0.68].flatMap((x) => [7.62, 8.12].map((y) => new THREE.PlaneGeometry(0.52, 0.34).rotateX(rad(14)).translate(x, y - 0.03, 0.3).rotateY(rad(turn)))));
  const lens = mergeGeometries(faces);
  const towers = PLAZA.towers.map(() => {
    const root = new THREE.Group(), whole = make('lighttower1'), stump = make('towerstump1'), lamp = new THREE.MeshBasicMaterial(); stump.visible = false; root.add(whole, new THREE.Mesh(lens, lamp));
    const lamps = (on: number) => { lamp.color.setHex(0xfff2d4).multiplyScalar(0.04 + on * 2.1); }; lamps(1);
    // It lies there in one piece, its foot torn out of the ground. The dent is the fight's.
    return { root, lamps, broken: () => { lamp.color.setHex(0x0a0a0a); } };
  });

  const crane = make('cranefoot1'), arm = make('cranearm1'), tally = new THREE.MeshBasicMaterial(); at(crane, foot.x, 0, foot.z); arm.position.y = 6; arm.rotation.order = 'YXZ';
  arm.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.1), tally), 0, -0.2, 6.9)); crane.add(arm); group.add(crane);

  const left = at(make('parkgate1'), exit.x0, 0, exit.z), right = at(make('parkgate1'), exit.x1, 0, exit.z, 180), shut = at(make('rollgate1'), (way.x0 + way.x1) / 2, 0, way.z); group.add(left, right, shut);
  return {
    group, screen, strip: line2, desk, deskBroken, vans: vans.map((v) => v.g), towers, setGlass: glass.set,
    wrecked: (i, k) => { vans[i].whole.visible = k <= 0; vans[i].burnt.visible = k > 0; },
    crane: { root: crane, aim: (x, z) => { arm.rotation.y = Math.atan2(x - foot.x, z - foot.z); }, on: (k) => tally.color.setRGB(0.1 + k * 2.6, 0.02 + k * 0.1, 0.02), broken: (b) => { arm.rotation.x = b * 0.9; } },
    light: (i, on) => bulbs[i].color.setHex(0xffe8b8).multiplyScalar(0.05 + on * 2),
    setGate: (k) => { left.rotation.y = k * 1.7; right.rotation.y = Math.PI - k * 1.7; }, setWay: (k) => { shut.position.x = (1 - k) * -13; shut.visible = k > 0; },
  };
}
