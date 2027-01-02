import * as THREE from 'three';
import { BIG_TOP, CAROUSEL, DOLLS, GALLERY, LAP, SWINGS, trackAt, WHEEL, type TrackPoint } from '../data/park';
import { PARK } from '../data/fairground';
import { makeRng } from '../sim/math';
import { bulbMaterial, bulbs, CANDIES, circle, string, WARM, type Bulb } from './bulbs';
import { board, letters } from './city';
import { Kit, mergeModels } from './kit';
import { hasModel } from './models';
import { makeBalloon } from './parkgear';
import { hasThing, makeThingCar } from './things';

/** The rides of the amusement park, put together from the models of art/fairrides.py. src/view/fairview.ts moves them. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), tau = Math.PI * 2;
const SIGN = '"Rockwell Extra Bold", "Rockwell", "Bookman Old Style", Georgia, serif';
const model = (name: string) => (hasModel(name) ? new Kit().model(name) : new Kit().box(0.6, 0.6, 0.6, 0, 0.3, 0, 0x7a1c18)).build();
const holder = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };

/** Many of one model that move by themselves. `put` sets one of them. */
function herd(name: string, n: number): THREE.InstancedMesh {
  const mesh = model(name).children[0] as THREE.Mesh, all = new THREE.InstancedMesh(mesh.geometry, mesh.material as THREE.Material, n);
  all.castShadow = all.receiveShadow = true; all.frustumCulled = false;
  return all;
}

/** Shoulders of the seated dead, metres from their hips. From the output of crowd() in art/bigtop.py. */
export const SHOULDERS: readonly THREE.Vector3[] = [V(0.024, 0.449, 0.072), V(-0.04, 0.453, -0.022), V(0, 0.436, 0.118), V(0.047, 0.45, 0.032), V(-0.024, 0.448, 0.093), V(0.016, 0.464, 0.013)];
/** One of the dead on a seat, facing `turn`, with their arms thrown up by `arms` radians. */
function seat(k: Kit, i: number, at: THREE.Vector3, turn: number, arms: number): void {
  const n = (i % SHOULDERS.length) + 1; if (!hasModel(`spectator${n}`)) return;
  const s = SHOULDERS[n - 1], q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), up = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -arms));
  const e = new THREE.Euler().setFromQuaternion(up), to = s.clone().applyQuaternion(q).sub(s.clone().applyQuaternion(up)).add(at);
  k.model(`spectator${n}`, at.x, at.y, at.z, { ry: turn }).model(`spectator${n}arms`, to.x, to.y, to.z, { rx: e.x, ry: e.y, rz: e.z });
}

export function makeFairGate() {
  const on = { value: 0 }, material = bulbMaterial(on), list: Bulb[] = [], top = (x: number) => 6.6 - (x / 5.1) ** 2 * 1.1, arch = (h: number) => Array.from({ length: 15 }, (_, i) => { const x = -5.1 + (i / 14) * 10.2; return [x, top(x) + h, 0.7] as const; });
  // From the ground up, row by row: the piers, their crowns, the arch, and the name last.
  for (const s of [-1, 1]) {
    const turns = (y0: number, y1: number, from: number) => string(Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * tau * 1.5; return [s * (6.2 + Math.cos(t) * 1.22), y0 + ((y1 - y0) * i) / 24, Math.sin(t) * 0.88] as const; }), { apart: 0.3, colors: CANDIES, from });
    list.push(...turns(0.3, 2.9, 0.08), ...turns(3.1, 5.8, 0.25), ...string(Array.from({ length: 17 }, (_, i) => [s * 6.2 + Math.cos((i / 16) * tau) * 1.6, 5.9, Math.sin((i / 16) * tau) * 1.28] as const), { apart: 0.25, from: 0.42 }));
    list.push(...string([[s * 7.4, 3.2, 0.66], [s * 9.9, 3.2, 0.66]], { apart: 0.25, from: 0.42 }), ...string([[s * 6.2, 7.9, 0.1], [s * 7.6, 6.0, 0.75]], { apart: 0.28, colors: [0xff4a30, WARM], from: 0.58 }));
  }
  list.push(...string(arch(-0.02), { apart: 0.24, from: 0.58 }), ...string(arch(1.28), { apart: 0.24, colors: CANDIES, from: 0.75 }));
  const text = 'HAPPYLAND', names = [...text].map((c, i) => {
    const x = (i - (text.length - 1) / 2) * 1.04, tilt = -Math.atan(((2 * x) / 5.1 ** 2) * 1.1), shine = letters(c, 1.05, 1.1, '#ffe2a0', SIGN, 2.4), dim = letters(c, 1.05, 1.1, '#6a5030', SIGN, 0.16);
    for (const o of [shine, dim]) { o.position.set(x, top(x) + 0.63, 0.67); o.rotation.z = tilt; }
    // One letter has been dead for a long time.
    return { shine, dim, broken: i === 4 };
  });
  const group = holder(model('fairgate1'), bulbs(list, material, 0.07), ...names.flatMap((o) => [o.shine, o.dim]));
  return { group, rows(k: number) { on.value = k; names.forEach((o, i) => { const lit = !o.broken && k > 0.86 + (i / text.length) * 0.1; o.shine.visible = lit; o.dim.visible = !lit; }); } };
}

export function makeCarousel() {
  const on = { value: 1 }, floor = model('carouselfloor1'), list = [...string(circle(5.86, 3.95), { apart: 0.36, colors: CANDIES }), ...string(circle(5.86, 3.4), { apart: 0.36 }), ...string(circle(1.42, 3.4, 16), { apart: 0.3 })];
  for (let i = 0; i < 16; i += 2) { const t = (i / 16) * tau; list.push(...string([[Math.sin(t) * 0.7, 4.85, Math.cos(t) * 0.7], [Math.sin(t) * 5.7, 3.72, Math.cos(t) * 5.7]], { apart: 0.42 })); }
  const horses = [1, 2, 3, 4].map((n) => herd(`horse${n}`, 4)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), one = V(1, 1, 1), turning = holder(floor, bulbs(list, bulbMaterial(on), 0.06), ...horses);
  const turn = (angle: number) => {
    turning.rotation.y = angle;
    for (let i = 0; i < 16; i++) {
      const outer = i < 8, t = ((i % 8) + 0.5) * (tau / 8) + (outer ? 0 : 0.2), r = outer ? CAROUSEL.seat : 3.1;
      m.compose(V(Math.sin(t) * r, 1.72 + Math.sin(angle * 5 + i * 2.1) * 0.24, Math.cos(t) * r), q.setFromAxisAngle(up, t), one);
      horses[i % 4].setMatrixAt(i >> 2, m);
    }
    for (const h of horses) h.instanceMatrix.needsUpdate = true;
  };
  turn(0);
  return { group: holder(turning), turn, power(k: number) { on.value = k; } };
}

export function makeSwing() {
  const head = holder(model('swinghead1'), bulbs([...string(circle(3.56, -0.06, 32), { apart: 0.3, colors: CANDIES }), ...string(circle(3.56, -0.36, 32), { apart: 0.3 })], undefined, 0.06)), chairs = [1, 2, 3].map((n) => herd(`swingchair${n}`, 4)), high = 6.4;
  head.position.y = high; head.add(...chairs);
  const m = new THREE.Matrix4(), part = new THREE.Matrix4();
  const pose = (angle: number, speed: number) => {
    head.rotation.y = angle;
    const k = Math.min(1, Math.abs(speed) / SWINGS.spin), lean = Math.asin((SWINGS.outer - 0.1 - 3.4) / 5.4) * k ** 1.15;
    for (let i = 0; i < 12; i++) {
      m.makeRotationY((i / 12) * tau).multiply(part.makeTranslation(0, 0, 3.4)).multiply(part.makeRotationX(-lean - Math.sin(angle * 3 + i * 1.7) * 0.03)).multiply(part.makeRotationY(Math.PI / 2));
      chairs[i % 3].setMatrixAt(Math.floor(i / 3), m);
    }
    for (const c of chairs) c.instanceMatrix.needsUpdate = true;
  };
  pose(0, 0);
  const list = [0, 1, 2].flatMap((s) => string(Array.from({ length: 13 }, (_, i) => { const t = (i / 12) * tau * 0.8 + (s * tau) / 3, y = 0.7 + i * 0.45, r = 1.02 - y * 0.065; return [Math.sin(t) * r, y, Math.cos(t) * r] as const; }), { apart: 0.3 }));
  return { group: holder(model('swingmast1'), head, bulbs(list, undefined, 0.055)), pose };
}

export function makeBumperFloor() {
  const k = { value: 0 }, w = 8, d = 5.5, time = { value: 0 };
  const sparks = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 - 0.6, d * 2 - 0.6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { k, time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 at; void main() { at = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float k, time; varying vec2 at;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float beat = floor(time * 14.0), v = 0.0;
        for (int i = 0; i < 3; i++) { vec2 p = at * (0.55 + float(i) * 0.4) + hash(vec2(beat, float(i))) * 40.0; v += 0.014 / (abs(noise(p) + 0.45 * noise(p * 3.1) - 0.72) + 0.012); }
        gl_FragColor = vec4(vec3(0.35, 0.65, 1.0) * (v * v * 1.5 + 0.12) * k, 1.0);
      }`,
  }));
  sparks.position.y = 0.11; sparks.visible = false; sparks.onBeforeRender = () => { time.value = (performance.now() / 1000) % 900; };
  const edge = bulbMaterial(k), list = string([[-w, 0.42, -d], [w, 0.42, -d], [w, 0.42, d], [-w, 0.42, d], [-w, 0.42, -d]], { apart: 0.5, colors: [0x5ab4ff], broken: 0.1 });
  return { group: holder(model('bumperfloor1'), sparks, bulbs(list, edge, 0.07)), spark(v: number) { k.value = v; sparks.visible = v > 0; } };
}

/** Top of the rails above the line of the track. */
const RAIL = 0.16;
/** A bar between two points, `w` wide and `h` high. */
function bar(k: Kit, a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, color: number, mat: 'rust' | 'paintmetal' | 'wood' | 'metal'): void {
  const d = b.clone().sub(a), far = d.length(); d.normalize();
  const side = Math.abs(d.y) > 0.99 ? V(1, 0, 0) : V(0, 1, 0).cross(d).normalize(), e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, d.clone().cross(side), d)), c = a.clone().add(b).multiplyScalar(0.5);
  k.box(w, h, far, c.x, c.y, c.z, color, { rx: e.x, ry: e.y, rz: e.z, mat });
}
export function makeCoasterTrack() {
  const group = new THREE.Group(), step = LAP.metres / Math.round(LAP.metres / 0.9), n = Math.round(LAP.metres / step), CHUNK = 60, lamps: Bulb[] = [];
  const cut = Array.from({ length: n + 1 }, (_, i) => { const p = trackAt(i * step), d = V(p.dx, p.dy, p.dz).normalize(), side = V(0, 1, 0).cross(d).normalize(); return { p: V(p.x, p.y, p.z), side, up: d.clone().cross(side) }; });
  for (let s = 0; s < n; s += CHUNK) {
    const k = new Kit();
    for (let i = s; i < Math.min(n, s + CHUNK); i++) {
      const a = cut[i], b = cut[i + 1], on = (o: typeof a, x: number, y: number) => o.p.clone().addScaledVector(o.side, x).addScaledVector(o.up, y), high = a.p.y > 0.6;
      for (const x of [-0.56, 0.56]) bar(k, on(a, x, RAIL - 0.05), on(b, x, RAIL - 0.05), 0.09, 0.1, 0x8a5a48, 'rust');
      bar(k, on(a, -0.85, 0.035), on(a, 0.85, 0.035), high ? 0.1 : 0.22, 0.07, high ? 0x7a2a22 : 0x4a3a2c, high ? 'paintmetal' : 'wood');
      if (high) bar(k, on(a, 0, -0.32), on(b, 0, -0.32), 0.26, 0.26, 0x8a2a20, 'paintmetal');
      if (high && i % 2) for (const x of [-0.6, 0.6]) bar(k, on(a, x, 0.02), on(a, 0, -0.3), 0.07, 0.07, 0x7a2a22, 'paintmetal');
      if (a.p.y > 1.2 && i % 5 === 2) {
        // Two legs that spread toward the ground, braced to each other.
        const foot = 0.5 + a.p.y * 0.12, top = a.p.y - 0.4, leg = (x: number, y: number) => V(a.p.x, y, a.p.z).addScaledVector(a.side, x * (0.35 + (foot - 0.35) * (1 - y / top)));
        for (const x of [-1, 1]) bar(k, leg(x, 0), leg(x, top), 0.2, 0.2, 0xa89c88, 'paintmetal');
        for (let y = 2.6; y < top - 0.8; y += 2.6) { bar(k, leg(-1, y), leg(1, y), 0.09, 0.09, 0xa89c88, 'paintmetal'); bar(k, leg(-1, y), leg(1, Math.max(0.2, y - 2.6)), 0.05, 0.05, 0x8a7c68, 'rust'); }
      }
      if (high && i % 2 === 0) lamps.push(...[-0.9, 0.9].map((x) => { const at = on(a, x, 0.06); return { x: at.x, y: at.y, z: at.z, color: CANDIES[(i >> 1) % CANDIES.length], beat: i % 26 === 4 ? 'dead' as const : 'chase' as const, phase: (i % 12) / 12 }; }));
    }
    group.add(k.build());
  }
  group.add(bulbs(lamps, undefined, 0.07));
  return { group };
}

export function makeTrain(cars: number) {
  const eyes = new THREE.MeshBasicMaterial({ color: 0xffd8a0 }), beam = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), at = V(0, 0, 0), next = V(0, 0, 0), up = V(0, 1, 0), basis = new THREE.Matrix4();
  const list = Array.from({ length: cars }, (_, i) => {
    const k = new Kit(), name = i ? `traincar${1 + (i % 2)}` : 'trainnose1'; if (hasModel(name)) k.model(name); else k.box(2.7, 0.8, 1.4, 0, 0.6, 0, 0x7a1c18);
    // Whoever got on is still riding, arms in the air.
    for (const [j, x] of [-0.95, 0.15].entries()) for (const z of [-0.32, 0.32]) if ((i * 5 + j * 3 + (z > 0 ? 1 : 0)) % 4 !== 1) seat(k, i * 4 + j * 2 + (z > 0 ? 1 : 0), V(x - 0.02, 0.66, z), Math.PI / 2, 1.6 + ((i + j) % 3) * 0.35);
    return k.build();
  });
  for (const z of [-0.3, 0.3]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), eyes), cone = new THREE.Mesh(new THREE.ConeGeometry(1.1, 7, 16, 1, true).rotateZ(Math.PI / 2).translate(3.5, 0, 0), beam); eye.position.set(1.9, 0.82, z); cone.position.copy(eye.position); cone.rotation.z = -0.06; list[0].add(eye, cone); }
  return {
    group: holder(...list),
    place(track: (metres: number) => TrackPoint, metres: number) {
      list.forEach((o, i) => { const p = track(metres - 1.5 - i * 3); at.set(p.dx, p.dy, p.dz).normalize(); next.crossVectors(at, up).normalize(); basis.makeBasis(at, next.clone().cross(at), next); o.quaternion.setFromRotationMatrix(basis); o.position.set(p.x, p.y, p.z).addScaledVector(V(0, 0, 0).crossVectors(next, at), RAIL); });
    },
    lamp(k: number) { eyes.color.setHex(0xffd8a0).multiplyScalar(0.1 + k * 3); beam.opacity = 0.1 * k; },
  };
}

/** Middle of the wheel above the ground while it hangs in its stand. */
export const HUB = 14.2;
export function makeFerris() {
  const spin = new THREE.Group(), axle = model('ferrisaxle1'), cabins = [1, 2, 3, 4].map((n) => herd(`gondola${n}`, 4)), r = 9.9, m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = V(0, 0, 1), one = V(1, 1, 1);
  const list: Bulb[] = []; for (const side of [-1.85, 1.85]) { list.push(...string(circle(WHEEL.radius, 0, 48, false).map(([x, y]) => [x, y, side] as const), { apart: 0.6, colors: CANDIES })); for (let i = 0; i < 16; i += 2) { const t = (i / 16) * tau; list.push(...string([[Math.cos(t) * 1.4, Math.sin(t) * 1.4, side * 0.75], [Math.cos(t) * 11.6, Math.sin(t) * 11.6, side]], { apart: 0.85, colors: [i % 4 ? 0xff4a30 : WARM] })); } }
  spin.add(model('ferriswheel1'), axle, bulbs(list, undefined, 0.1));
  const wheel = holder(spin, ...cabins);
  const roll = (angle: number) => {
    spin.rotation.z = -angle;
    // Its axle only shows what it tore along once it is out of the stand.
    axle.visible = wheel.position.y < HUB - 1.5;
    for (let i = 0; i < 16; i++) { const t = ((i + 0.5) / 16) * tau - angle; m.compose(V(Math.cos(t) * r, Math.sin(t) * r, 0), q.setFromAxisAngle(z, Math.sin(angle * 4 + i * 1.3) * (axle.visible ? 0.4 : 0.05)), one); cabins[i % 4].setMatrixAt(i >> 2, m); }
    for (const c of cabins) c.instanceMatrix.needsUpdate = true;
  };
  roll(0);
  return {
    stand: model('ferrisstand1'), wheel, roll,
    /** What lies round it once it is down. */
    broken(): THREE.Object3D {
      const k = new Kit(), put = (name: string, x: number, y: number, dz: number, turn: { rx?: number; ry?: number; rz?: number }) => { if (hasModel(name)) k.model(name, x, y, dz, turn); };
      put('gondola1', -9, 1.05, 5.4, { rz: 1.5, ry: 0.6 }); put('gondola3', 4.6, 1.05, 6.2, { rz: -1.45, ry: 2.2 }); put('gondola2', 11.4, 0.9, -3, { rx: 1.5, ry: 0.4 }); put('gondola4', -4, 0.3, 8.2, { rx: Math.PI - 0.15 });
      return k.build();
    },
  };
}

export function makeStriker() {
  const on = { value: 0 }, puck = model('strikerpuck1'), bell = model('strikerbell1'), scale = bulbs(Array.from({ length: 24 }, (_, i) => ({ x: i % 2 ? 0.45 : -0.45, y: 0.6 + (i >> 1) * 0.42, z: -0.4, color: i > 19 ? 0xff4a30 : WARM, from: (i >> 1) / 12 })), bulbMaterial(on), 0.055);
  bell.position.set(0, 5.62, -0.36); puck.position.set(0, 0.55, -0.43);
  return { group: holder(puck, bell, scale), puck(k: number) { puck.position.y = 0.55 + k * 4.85; bell.rotation.z = k > 0.95 ? 0.35 : bell.rotation.z * 0.9; on.value = Math.max(0.09, k); } };
}

export function makeGallery() {
  const list = Array.from({ length: GALLERY.targets }, () => { const o = model('galleryduck1'); o.scale.setScalar(1.35); return o; }), won = bulbMaterial(), sign = board('WINNER!', 3.4, 0.9, '#7a0f16', '#ffe070', SIGN, 2.2), z = -0.68;
  sign.position.set(0, 3.95, 0.35); const frame = bulbs(string([[-1.7, 3.5, 0.35], [1.7, 3.5, 0.35], [1.7, 4.4, 0.35], [-1.7, 4.4, 0.35], [-1.7, 3.5, 0.35]], { apart: 0.2, colors: CANDIES, broken: 0 }), won, 0.06), prize = holder(sign, frame);
  prize.visible = false;
  return {
    group: holder(...list, prize),
    targets(all: readonly { x: number; up: boolean | number }[]) { list.forEach((o, i) => { const t = all[i], up = t ? Number(t.up) : 0, now = o.userData.up ?? up, k = (o.userData.up = now + (up - now) * 0.35); o.visible = !!t; if (t) { o.position.set(t.x, GALLERY.y, z); o.rotation.x = -(1 - k) * 1.5; } }); },
    prize(shown: boolean) { prize.visible = shown; },
  };
}

const doll = (size: number): THREE.Group => { const o = model('doll1'); o.scale.setScalar(size); return o; };
export function makeDolls() {
  const row = Array.from({ length: DOLLS.row }, (_, i) => { const o = doll(1.15); o.position.set((i - (DOLLS.row - 1) / 2) * 0.86, 0.7, 0.68); o.rotation.y = Math.sin(i * 7) * 0.12; return o; }), back: THREE.Object3D[] = [];
  for (const [y, z, off] of [[1.15, -0.1, 0.4], [1.6, -0.8, 0]] as const) for (let i = 0; i < 6; i++) { const o = doll(1); o.position.set((i - 2.5) * 0.84 + off * 0.5, y, z); o.rotation.y = Math.sin(i * 5 + y) * 0.2; back.push(o); }
  return { group: holder(...row, mergeModels(back)), missing(i: number) { row.forEach((o, k) => { o.visible = k !== i; }); } };
}
/** The one that got up. */
export const makeClownDoll = (): THREE.Object3D => doll(1.15);

/** 0 a skeleton, 1 a ghoul in a sheet, 2 a jack in the box. They jump out of the wall behind them. */
export function makeHauntFigure(kind: number) {
  const o = model(`hauntfigure${(kind % 3) + 1}`), g = holder(o);
  o.visible = false;
  return { group: g, pop(k: number) { o.visible = k > 0.02; o.position.set(0, 0, -0.9 + k * 1.1); o.rotation.x = (1 - k) * -0.5 + Math.sin(k * 9) * 0.12; o.scale.setScalar(0.7 + k * 0.35); } };
}

/** Its nose is at +x and its door on the side of +z. `heading` of the game turns +z, so whoever places it turns it a quarter more. */
export function makeClownCar() {
  const own = hasThing('clowncar') ? makeThingCar() : null, whole = model('clowncar1'), wreck = model('clowncarwreck1'), hinge = holder(model('clowncardoor1')), strings = new Kit(), body = own?.body ?? holder(whole, hinge), balloons = [[-1.2, 2.35, 0.1, 0], [-1.42, 2.75, -0.2, 1], [-1.05, 2.95, 0.3, 2]].map(([x, y, z, c]) => { const b = makeBalloon([0x9a1410, 0xb07a12, 0x1f5f8a][c]); b.position.set(x, y, z); bar(strings, V(x, y - 0.42, z), V(-1.02, 0.7, 0), 0.008, 0.008, 0xb0a890, 'metal'); return b; });
  hinge.position.set(0.24, 0, 0.66); wreck.visible = false; body.add(...balloons, strings.build());
  return {
    group: own?.group ?? holder(body, wreck), roll: own?.roll ?? (() => {}),
    door: own?.door ?? ((k: number) => { hinge.rotation.y = k * 1.9; }),
    shake(k: number) { const t = performance.now() / 1000; body.rotation.set(Math.sin(t * 31) * 0.05 * k, 0, Math.sin(t * 23) * 0.035 * k); body.position.y = Math.abs(Math.sin(t * 19)) * 0.06 * k; },
    wrecked: own?.wrecked ?? ((b: boolean) => { body.visible = !b; wreck.visible = b; }),
  };
}

/** The whole park at night from high above, for the film of the fall: dark roofs, and every row of lamps as points. Its gate is at (0, 0). */
export function makeParkLights(): THREE.Group {
  const at: number[] = [], tint: number[] = [], c = new THREE.Color(), rng = makeRng(99), roofs = new Kit(), dot = (x: number, y: number, z: number, color: number, power = 1) => { at.push(x, y, z); c.setHex(color).multiplyScalar(power * (0.6 + rng() * 0.8)).toArray(tint, tint.length); };
  const line = (x0: number, z0: number, x1: number, z1: number, y: number, colors: readonly number[], apart = 1.1) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / apart)); for (let i = 0; i <= n; i++) if (rng() > 0.12) dot(x0 + ((x1 - x0) * i) / n, y, z0 + ((z1 - z0) * i) / n, colors[i % colors.length]); };
  for (const b of PARK.buildings) {
    // Nothing may stand in the canvas of the big top as it comes down.
    if (Math.hypot(Math.max(b.x0 - BIG_TOP.x, 0, BIG_TOP.x - b.x1), Math.max(b.z0 - BIG_TOP.z, 0, BIG_TOP.z - b.z1)) < 34) continue;
    roofs.box(b.x1 - b.x0, b.h, b.z1 - b.z0, (b.x0 + b.x1) / 2, b.h / 2, (b.z0 + b.z1) / 2, 0x3a3038);
    if (!b.look || b.look === 'boardwall') continue;
    const y = Math.min(b.h, 6), warm = b.look === 'hauntfront' ? [0x70ff50, 0xb050ff] : (b.paint ?? 0) % 2 ? CANDIES : [WARM], f = b.facing ?? 0;
    if (f === 0 || f === 180) line(b.x0, f ? b.z0 : b.z1, b.x1, f ? b.z0 : b.z1, y, warm); else line(f > 0 ? b.x1 : b.x0, b.z0, f > 0 ? b.x1 : b.x0, b.z1, y, warm);
  }
  for (const p of PARK.props) if (/bulbpole|gamebooth|foodstand|kiosk|smalltent|popcorn|gallery/.test(p.prop)) for (let i = 0; i < 5; i++) dot(p.x + (rng() - 0.5) * 3, 3 + rng() * 1.8, p.z + (rng() - 0.5) * 2, CANDIES[i], 1.2);
  // Lamps on poles that lead to the big top.
  for (let z = -160; z > -196; z -= 6) for (const x of [108.4, 123.6]) { roofs.box(0.12, 4.6, 0.12, x, 2.3, z, 0x3a4a40); for (let i = 0; i < 3; i++) dot(x + (i - 1) * 0.35, 4.7, z, CANDIES[i], 2.4); if (z > -190) for (let i = 1; i < 8; i++) dot(x, 4.6 - 0.9 * 4 * (i / 8) * (1 - i / 8), z - (i / 8) * 6, CANDIES[i % 6]); }
  for (const [o, r, y] of [[CAROUSEL, 5.8, 3.9], [SWINGS, 3.6, 6.2]] as const) for (let i = 0; i < 44; i++) dot(o.x + Math.sin((i / 44) * tau) * r, y, o.z + Math.cos((i / 44) * tau) * r, CANDIES[i % 6], 1.5);
  for (let m = 0; m < LAP.metres; m += 1.6) { const p = trackAt(m); if (p.y > 0.5) dot(p.x, p.y + 0.2, p.z, CANDIES[Math.round(m / 1.6) % 6]); }
  // The big wheel lies where it fell, and half of it still burns.
  for (let i = 0; i < 60; i++) { const t = (i / 60) * tau; if (rng() > 0.45) dot(WHEEL.falls + Math.cos(t) * 12, 1.4, WHEEL.z - 6 + Math.sin(t) * 12, CANDIES[i % 6], 0.8); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  const round = document.createElement('canvas'); round.width = round.height = 32; const ink = round.getContext('2d')!, soft = ink.createRadialGradient(16, 16, 0, 16, 16, 16); soft.addColorStop(0, '#fff'); soft.addColorStop(0.35, 'rgba(255,255,255,.75)'); soft.addColorStop(1, 'rgba(255,255,255,0)'); ink.fillStyle = soft; ink.fillRect(0, 0, 32, 32);
  const points = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.1, map: new THREE.CanvasTexture(round), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(2, 2, 2) }));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 1 })); ground.position.set(60, -0.06, -120);
  points.frustumCulled = false;
  return holder(ground, roofs.build(), points);
}
