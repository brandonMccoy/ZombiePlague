import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEN, FRONT, PIPE, RADIUS } from '../data/ratden';
import { clamp, rad } from '../sim/math';
import { Kit, mergeModels, paint, spill } from './kit';
import { hasModel } from './models';
import { daylight, muck, sewage, Sheet, square } from './sewer';

/** The Rat King's chamber. Its models come from art/sewer.py, its sizes from src/data/ratden.ts, and what the level needs round it from src/assets/sewer.ts. */
export interface Den {
  group: THREE.Group;
  /** The sluice behind the player, from 0 out of sight to 1 shut. */
  gate(k: number): void;
  /** Height of the water, see DEN.water. While it rises, `flood` is where from, where to, and how far, 0 to 1: then it runs out from the hole. */
  water(height: number, flood?: { from: number; to: number; k: number } | null): void;
  /** The whirlpool over the hole: how strong, 0 to 1, how far it has turned, and which way, 1 or -1. */
  whirl(spin: number, turned: number, way: number): void;
  /** The grate in the middle, from 0 whole to 1 torn open. */
  tear(k: number): void;
  /** A slab goes to pieces, from 0 whole to 1 rubble. */
  smash(slab: number, k: number): void;
  /** A slab that was hit and held. */
  crack(slab: number): void;
  /** The way out, from 0 out of sight to 1 standing on the floor. */
  ladder(k: number): void;
  /** Everything as it was at the start. */
  reset(): void;
}

/** The sewage of the chamber: it runs out from the hole as it rises, and turns and sinks as a whirlpool. The same sums as floodAt() and sag() in src/data/ratden.ts. */
function tide(): { stuff: THREE.MeshStandardMaterial; flood: THREE.Vector4; whirl: THREE.Vector4 } {
  const stuff = sewage() as THREE.MeshStandardMaterial, base = stuff.onBeforeCompile, flood = new THREE.Vector4(0, 0, 1, 0), turn = new THREE.Vector4(0, 0, 1, 0);
  stuff.opacity = 1;
  stuff.onBeforeCompile = (s, renderer) => {
    base.call(stuff, s, renderer);
    // Heights from and to, how far between them. Then how strong the whirlpool is, how far it has turned, and which way.
    s.uniforms.rise = { value: flood }; s.uniforms.whirl = { value: turn };
    const float = (n: number) => n.toFixed(3);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform vec4 rise, whirl; varying vec2 vFrom; varying float vHigh, vFront;
      float sagAt(float d) { return whirl.x * (1.5 * exp(-d * d / 2.89) + 0.4 * exp(-d * d / 25.0)); }
      float edgeAt(float d) { return rise.z / ${float(FRONT.by)} * ${float(RADIUS + FRONT.long)} - d; }
      float highAt(float d) {
        float e = edgeAt(d), up = rise.z < 1.0 ? 1.0 - smoothstep(0.75, 1.0, rise.z) : 0.0;
        // A swell runs in front, and over the hole it wells up.
        return mix(rise.x, rise.y, smoothstep(0.0, ${float(FRONT.long)}, e) * (${float(FRONT.share)} + ${float(1 - FRONT.share)} * smoothstep(0.0, 1.0, rise.z)))
          + up * (0.16 * exp(-(e - 1.6) * (e - 1.6)) + 0.4 * exp(-d * d / 3.0) * smoothstep(0.0, 0.08, rise.z)) - sagAt(d);
      }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        { float d = length(position.xz), slope = (highAt(d + 0.1) - highAt(max(0.0, d - 0.1))) / 0.2; vec2 out2 = d > 0.01 ? position.xz / d : vec2(0.0); objectNormal = normalize(vec3(-out2.x * slope, 1.0, -out2.y * slope)); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float d = length(position.xz); transformed.y += highAt(d); vHigh = highAt(d) + sagAt(d); vFront = edgeAt(d); vFrom = position.xz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 rise, whirl; varying vec2 vFrom; varying float vHigh, vFront;')
      .replace('float scum = scumAt(flow * 0.9)', `float far = length(vFrom), tight = 14.0 * tanh(whirl.y / 14.0), wound = -whirl.z * (tight / (1.0 + far / 3.0) + 0.22 * whirl.y), ws = sin(wound), wc = cos(wound);
        // What drifts on it is wound up into a spiral. An angle here is atan(x, z), as headings are.
        if (whirl.y > 0.0) flow += vec2(vFrom.x * wc + vFrom.y * ws, vFrom.y * wc - vFrom.x * ws) * (1.0 + 0.06 * tight) - vFrom;
        float scum = scumAt(flow * 0.9)`)
      .replace('vec2 cell = floor(vAt * 2.2)', `if (whirl.x > 0.001) {
          float turnedTo = atan(vFrom.x, vFrom.y) - whirl.z * whirl.y * 0.8, twist = whirl.z * 2.4 * log(far + 0.6), grain = rough3(flow * 1.4);
          float arms = pow(0.5 + 0.5 * cos(5.0 * turnedTo + 2.0 * twist + 3.0 * grain), 5.0) * smoothstep(0.32, 0.6, rough3(flow * 3.1 + 4.0)) * smoothstep(8.5 * whirl.x + 0.5, 2.5 * whirl.x, far);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.27, 0.18), arms * 0.85 * whirl.x);
          diffuseColor.rgb *= 1.0 - 0.93 * whirl.x * smoothstep(2.7, 0.7, far);
        }
        if (rise.z < 1.0) {
          // Foam on the front, and where it wells up.
          float torn = rough3(vAt * 2.6 + now * 0.6), front = smoothstep(-0.1, 0.5, vFront + (torn - 0.5) * 1.6) * smoothstep(3.4, 0.6, vFront + (torn - 0.5) * 2.0);
          float boil = smoothstep(3.6, 1.0, far) * (1.0 - smoothstep(0.7, 1.0, rise.z));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.33, 0.22), clamp(front * 0.8 * smoothstep(0.38, 0.6, torn) + boil * smoothstep(0.45, 0.62, rough3(vAt * 3.0 - now * vec2(0.9, 1.3))) * 0.8, 0.0, 1.0));
        }
        // A film of it is seen through, and deep water is not.
        diffuseColor.a = 0.93 * clamp((vHigh - ${float(DEN.water.wet)}) / 0.16, 0.0, 1.0);
        vec2 cell = floor(vAt * 2.2)`);
  };
  return { stuff, flood, whirl: turn };
}

const HIGH = 4, NEAR = 1, MOON = 0x9fc0d8, BULB = 0xffb45a;
/** Degrees: the walls between these, on the camera's side, are low. */
const LOW_FROM = 194, LOW_TO = 347.6;
const isLow = (angle: number) => { const a = ((angle % 360) + 360) % 360; return a > LOW_FROM && a < LOW_TO; };
const at = (angle: number, r: number) => ({ x: Math.cos(rad(angle)) * r, z: -Math.sin(rad(angle)) * r });

/** Lamps on the wall and the shaft of light over the middle, for the pool of lights in scene.ts. Metres from the chamber's middle. */
export const DEN_LIGHTS = [
  ...[38, 82, 98, 142, 9, 166].filter((_, i) => i !== 2).map((angle, i) => ({ ...at(angle, RADIUS - 1.1), y: 3.7, failing: i === 1, color: BULB, power: 60 })),
  { x: 0, z: 0, y: 7.5, failing: false, color: MOON, power: 190 },
  // Street grates over the side the camera sees over the wall.
  ...[-8, 8].map((x) => ({ x, z: 8, y: 6.5, failing: false, color: MOON, power: 80 })),
];

export function makeDen(): Den {
  const group = new THREE.Group(), has = hasModel('denpipe1'), still: THREE.Object3D[] = [];
  const model = (name: string, x: number, y: number, z: number, turn: number, scale: { sx?: number; sy?: number; sz?: number } = {}) => { const o = new Kit().model(name, 0, 0, 0, scale).build(); o.position.set(x, y, z); o.rotation.y = rad(turn); return o; };
  const put = (name: string, x: number, z: number, turn: number, scale = {}) => { if (has) still.push(model(name, x, 0, z, turn, scale)); };

  // ---- floor, in squares that are pulled back to the edge of the grate
  const sheet = new Sheet(), brick = square('sewerfloorbrick'), filth: THREE.BufferGeometry[] = [], G = DEN.grate.r - 0.02, OUT = RADIUS + 0.12;
  const tone = (x: number, z: number): [number, number, number] => { const r = Math.hypot(x, z), n = Math.sin(x * 1.1 + Math.sin(z * 0.8) * 2) * 0.5 + Math.sin(z * 2.3 + x * 0.7) * 0.3, k = (0.3 + 0.3 * clamp((RADIUS - r) / 2.5, 0, 1)) * (0.8 + 0.25 * n); return [k, k * 0.86, k * 0.62]; };
  for (let i = -32; i < 32; i++) for (let j = -32; j < 32; j++) {
    const corners = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([a, b]) => { const x = a / 2, z = b / 2, r = Math.hypot(x, z), k = r < G ? (r < 0.01 ? 0 : G / r) : r > OUT && !(x < 0 && Math.abs(z) <= 4.5) ? OUT / r : 1; return { x: Math.max(-RADIUS, x * k), z: z * k, r: x < -RADIUS ? 99 : r }; });
    if (corners.every((c) => c.r <= G) || corners.every((c) => c.r >= OUT) && !(i < 0 && i >= -30 && Math.abs(j + 0.5) < 9)) continue;
    const u = ((((i / 2) % 2) + 2) % 2) / 2, v = ((((j / 2) % 2) + 2) % 2) / 2;
    const uv = corners.map((c): [number, number] => { const p = clamp(u + (c.x - i / 2) / 2, 0.004, 0.996), q = clamp(v + (c.z - j / 2) / 2, 0.004, 0.996); return brick ? [brick.u + brick.du * p, brick.v + brick.dv * q] : [p * 0.66, q * 0.66]; });
    sheet.quad(corners.map((c): [number, number, number] => [c.x, 0.002, c.z]), uv, tone, brick?.layer ?? 2);
    const g = new THREE.BufferGeometry(), order = [0, 1, 2, 0, 2, 3].map((n) => corners[n]), set = (name: string, list: number[], n: number) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n));
    set('position', order.flatMap((c) => [c.x, 0.012, c.z]), 3); set('normal', order.flatMap(() => [0, 1, 0]), 3);
    // Everything runs to the middle.
    set('lie', order.flatMap((c) => [clamp(c.r - RADIUS + 1.6, 0, 1), 0, 0, 0]), 4);
    filth.push(g);
  }
  group.add(sheet.mesh(paint));
  const slick = new THREE.Mesh(mergeGeometries(filth), muck()); slick.receiveShadow = true; slick.renderOrder = 0.5; group.add(slick);

  // ---- walls: pipes, five lengths between two of them, and the opening in the west
  const half = (Math.asin(2.4 / RADIUS) * 180) / Math.PI, mouth = (Math.asin(DEN.gate.z1 / RADIUS) * 180) / Math.PI;
  // Their stretch of wall is straight, so it stands back a little for its ends to meet the others.
  for (const p of DEN.pipes) { const { x, z } = at(p.angle, RADIUS * Math.cos(rad(half))); put(isLow(p.angle) ? 'denpipelow1' : 'denpipe1', x, z, p.turn); }
  const wall = (from: number, to: number, pieces: number) => {
    for (let i = 0; i < pieces; i++) {
      const wide = (to - from) / pieces, angle = from + wide * (i + 0.5), r = RADIUS * Math.cos(rad(wide / 2)), { x, z } = at(angle, r), sx = RADIUS * Math.sin(rad(wide / 2)) + 0.01;
      if (isLow(angle)) put('sewerlow1', x, z, angle - 90, { sx, sy: NEAR / 0.5 });
      else put(`sewerwall${1 + ((i * 3 + Math.round(from)) % 4)}`, x, z, angle - 90, { sx });
    }
  };
  for (const a of [30, 90, 210, 270, 330]) wall(a + half, a + 60 - half, 5);
  wall(150 + half, 180 - mouth, 1); wall(180 + mouth, 210 - half, 1);
  for (const a of [46, 74, 106, 134]) { const p = at(a, RADIUS); put('sewerrib1', p.x, p.z, a - 90); }
  // Where the walls step down, and beside the opening.
  { const p = at(LOW_TO, RADIUS), q = at(180 - mouth, RADIUS), s = at(180 + mouth, RADIUS); put('sewerpost1', p.x + 0.1, p.z, 0); put('sewerpost1', q.x, q.z - 0.1, 0); put('sewerpost1', s.x, s.z + 0.1, 0, { sy: 0.3 }); }
  // The tunnel is twelve metres wide, the opening eight.
  put('sewerwall2', -RADIUS, -5, -90); put('sewerlow1', -RADIUS, 5, -90);
  for (const a of [38, 82, 142, 9, 166]) { const p = at(a, RADIUS - 0.05); put('sewerlamp1', p.x, p.z, a - 90); }
  if (still.length) group.add(mergeModels(still));

  // ---- earth: level with the low walls on this side, as high as the vault on the other
  const soil = new THREE.MeshLambertMaterial({ color: 0x040302 }), EDGE = 45;
  const earth = (points: { x: number; z: number }[], y: number) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.z)))).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, soil); m.position.y = y; group.add(m);
  };
  const arc = (from: number, to: number) => Array.from({ length: 41 }, (_, i) => from + ((to - from) * i) / 40), R = RADIUS + 0.45, turnEast = at(LOW_TO, R);
  earth([...arc(LOW_TO - 360, 180 - mouth).map((a) => at(a, R)), { x: -RADIUS, z: DEN.gate.z0 }, { x: -RADIUS, z: -EDGE }, { x: EDGE, z: -EDGE }, { x: EDGE, z: turnEast.z }], HIGH);
  const near: { x: number; z: number }[] = [], gap = Math.sqrt(PIPE.r ** 2 - (PIPE.r - NEAR) ** 2), wideOf = (Math.asin(gap / R) * 180) / Math.PI;
  for (const a of arc(180 + mouth, LOW_TO)) {
    const p = DEN.pipes.find((q) => Math.abs(q.angle - a) < 30 && isLow(q.angle));
    if (!p || Math.abs(p.angle - a) > wideOf) near.push(at(a, R));
  }
  // The troughs of the cut pipes stay open.
  for (const p of [...DEN.pipes].filter((q) => isLow(q.angle))) {
    const c = Math.cos(rad(p.angle)), s = -Math.sin(rad(p.angle)), spot = (out: number, side: number) => ({ x: c * out + s * side, z: s * out - c * side });
    const cut = [spot(R - 0.1, gap), spot(RADIUS + PIPE.deep, gap), spot(RADIUS + PIPE.deep, -gap), spot(R - 0.1, -gap)], angleOf = (q: { x: number; z: number }) => (Math.atan2(-q.z, q.x) * 180) / Math.PI + 360;
    if (angleOf(cut[0]) > angleOf(cut[3])) cut.reverse();
    const i = near.findIndex((q) => angleOf(q) > p.angle); near.splice(i < 0 ? near.length : i, 0, ...cut);
  }
  earth([{ x: -RADIUS, z: DEN.gate.z1 }, ...near, { x: EDGE, z: turnEast.z }, { x: EDGE, z: EDGE }, { x: -22, z: EDGE }, { x: -22, z: 6 }, { x: -RADIUS, z: 6 }], NEAR - 0.04);

  // Where the one ends above the other.
  const step = new THREE.Mesh(new THREE.PlaneGeometry(EDGE - turnEast.x, HIGH).translate((EDGE + turnEast.x) / 2, HIGH / 2, turnEast.z), soil); group.add(step);
  // It slopes up from the tunnel, as the earth of sewer.ts does.
  const slope = new THREE.Shape([[-6, 0], [-6, 0.6], [-8.5, HIGH], [-EDGE, HIGH], [-EDGE, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const side = new THREE.Mesh(new THREE.ShapeGeometry(slope).rotateY(Math.PI / 2).translate(-22, 0, 0), new THREE.MeshLambertMaterial({ color: 0x040302, side: THREE.DoubleSide })); group.add(side);

  // ---- what changes
  const live = (name: string, x: number, z: number, turn: number, stand: () => Kit) => { const o = has ? model(name, x, 0, z, turn) : stand().build(); if (!has) { o.position.set(x, 0, z); o.rotation.y = rad(turn); } group.add(o); return o; };
  const plain = (w: number, h: number, d: number) => () => new Kit().box(w, h, d, 0, h / 2, 0, 0x6a6258);
  const sluice = live('dengate1', DEN.gate.x, 0, 90, plain(8, 4.2, 0.2));
  const whole = live('dengrate1', 0, 0, 0, plain(5, 0.04, 5)), torn = live('dengrate2', 0, 0, 0, plain(5, 0.02, 5));
  // Darkness in the shaft, thicker the deeper one looks.
  const gloom = new THREE.MeshBasicMaterial({ color: 0x020302, transparent: true, opacity: 0.42, depthWrite: false, fog: false }), deep = new THREE.Group(), end = new THREE.Mesh(new THREE.CircleGeometry(DEN.grate.r, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x010201, fog: false })); end.position.y = -2.2; deep.add(end);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(DEN.grate.r - 0.04, 40).rotateX(-Math.PI / 2), gloom); m.position.y = -0.12 - i * 0.14; m.renderOrder = 0.4 + (5 - i) * -0.01; deep.add(m); }
  group.add(deep);
  const slabs = DEN.slabs.map((s) => ({ s, up: live('denslab1', s.x, s.z, s.turn, plain(3.6, 1, 3)), down: live('denslab2', s.x, s.z, s.turn, plain(5, 0.3, 4.4)), broken: 0, cracked: false }));
  // Filth on the tops, which goes down with them.
  for (const { up } of slabs) {
    const g = new THREE.PlaneGeometry(3.6, 3).rotateX(-Math.PI / 2).translate(0, 1.012, 0), n = g.getAttribute('position').count;
    g.setAttribute('lie', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [-0.3, 0, 0, 0]).flat()), 4));
    const m = new THREE.Mesh(g, slick.material); m.receiveShadow = true; m.renderOrder = 0.6; up.add(m);
  }
  const rungs = live('denladder1', DEN.ladder.x, DEN.ladder.z, 0, plain(0.6, 12, 0.08));
  const beam = daylight(2.6, MOON, 0.16, false), pool = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 6.5), spill(MOON, 2.4)); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.06; pool.renderOrder = 2;
  const shine = new THREE.Group(); shine.add(beam, pool); shine.position.set(DEN.ladder.x, 0, DEN.ladder.z); group.add(shine);

  // ---- water, which also stands in the pipes
  const sheets = [new THREE.RingGeometry(0.01, RADIUS + 0.2, 72, 44).rotateX(-Math.PI / 2), ...DEN.pipes.map((p) => { const { x, z } = at(p.angle, RADIUS + PIPE.deep / 2); return new THREE.PlaneGeometry(PIPE.deep, PIPE.r * 2 - 0.1).rotateX(-Math.PI / 2).rotateY(rad(p.angle)).translate(x, 0, z); })];
  const flood = mergeGeometries(sheets), count = flood.getAttribute('position').count, drift = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { drift[i * 2] = 0.6; drift[i * 2 + 1] = 0.35; }
  flood.setAttribute('way', new THREE.BufferAttribute(drift, 2));
  const { stuff, flood: rise, whirl } = tide(), pond = new THREE.Mesh(flood, stuff); pond.receiveShadow = true; pond.renderOrder = 1; group.add(pond);

  const den: Den = {
    group,
    gate(k) { sluice.visible = k > 0; sluice.position.y = (1 - clamp(k, 0, 1)) * 9; },
    water(height, over = null) {
      if (over) rise.set(over.from, over.to, over.k, 0); else rise.set(height, height, 1, 0);
      pond.visible = height > DEN.water.wet + 0.005; slick.visible = height < 0.25;
    },
    whirl(spin, turned, way) { whirl.set(spin, turned, way, 0); },
    tear(k) {
      whole.visible = k < 0.4; torn.visible = !whole.visible; deep.visible = torn.visible;
      whole.position.y = whole.visible ? 0.3 * k * Math.abs(Math.sin(k * 40)) + k * 0.3 : 0; whole.rotation.z = whole.visible ? k * 0.12 * Math.sin(k * 31) : 0;
      torn.scale.y = 0.5 + 0.5 * clamp((k - 0.4) / 0.6, 0, 1);
    },
    smash(i, k) {
      const { up, down, s, cracked } = slabs[i], t = clamp(k, 0, 1); slabs[i].broken = t;
      up.visible = t < 0.75; down.visible = t > 0.15;
      up.position.y = -1.15 * t ** 1.4 / 0.75 ** 1.4 - (cracked ? 0.03 : 0); up.rotation.set(0.16 * Math.sin(t * 9 + i) * t, rad(s.turn), (cracked ? 0.022 : 0) + 0.2 * t);
      down.position.y = 0.45 * (Math.min(1, (t - 0.15) / 0.45) - 1);
    },
    crack(i) { slabs[i].cracked = true; if (slabs[i].broken === 0) den.smash(i, 0); },
    ladder(k) { rungs.visible = shine.visible = k > 0; rungs.position.y = (1 - clamp(k, 0, 1)) * 13; },
    reset() { den.gate(0); den.water(DEN.water.wet); den.whirl(0, 0, 1); den.tear(0); den.ladder(0); slabs.forEach((s, i) => { s.cracked = false; den.smash(i, 0); }); },
  };
  den.reset();
  return den;
}
