import * as THREE from 'three';
import { BIGTOP } from '../data/ringmaster';
import { makeRng } from '../sim/math';
import type { BigTopModel } from '../view/ringlook';
import { bulbMaterial, bulbs, CANDIES, circle, string, WARM, type Bulb } from './bulbs';
import { Kit, makePaint } from './kit';
import { hasModel } from './models';
import { SHOULDERS } from './rides';

/** The big top of the amusement park, put together from art/bigtop.py. The middle of the ring is the origin, and its way in is at +z. */
const tau = Math.PI * 2, { radius, curb, way, curtain, boxes: SPOTS } = BIGTOP;
const model = (name: string, material?: THREE.Material) => (hasModel(name) ? new Kit().model(name) : new Kit().box(0.5, 1, 0.5, 0, 0.5, 0, 0x5a1a18)).build(material);
const named = (name: string, ...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.name = name; g.add(...o); return g; };

// ---- the stands, and who sits in them

/** Rows of a slice of the stands, by degrees from the way in. On the camera's side they are low, or they would hide the ring. */
const rowsAt = (deg: number, full: boolean) => (deg < 11 || deg > 167 ? 0 : full ? 7 : deg < 50 ? 1 : deg < 60 ? 2 : deg < 70 ? 4 : deg < 80 ? 5 : 7);
const mood = { time: { value: 0 }, mood: { value: 0 }, hush: { value: 0 } };
/** The surface of everything else, on bodies that rock, jump and throw up their arms. One for bodies and one for arms. */
function crowdPaint(arms: boolean): THREE.Material {
  const m = makePaint(), base = m.onBeforeCompile;
  m.onBeforeCompile = (s, renderer) => {
    base.call(m, s, renderer); Object.assign(s.uniforms, { cTime: mood.time, cMood: mood.mood, cHush: mood.hush });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 joint; uniform float cTime, cMood, cHush; mat3 cTurn; float cUp, cLean;
        void cSit() {
          float own = fract(joint.w * 7.13), awake = 1.0 - cHush, up = max(cMood, 0.0) * smoothstep(-0.1, 0.25, cMood * 1.2 - own), boo = max(-cMood, 0.0) * smoothstep(-0.1, 0.25, -cMood * 1.2 - own);
          float t = cTime * (5.5 + own * 2.5) + joint.w * 6.283, idle = sin(cTime * (0.5 + own * 0.6) + joint.w * 40.0);
          cUp = awake * (up * abs(sin(t)) * 0.16 + boo * 0.03 * sin(t * 2.0));
          cLean = awake * (idle * 0.05 + up * 0.1 * sin(t * 0.5) + boo * (0.22 + 0.08 * sin(t))) + cHush * 0.06;
          float a = ${arms ? 'awake * (idle * 0.04 + up * (2.35 + 0.4 * sin(t * 1.0)) + boo * (1.35 + 0.45 * sin(t * 1.7)))' : '0.0'} - cLean;
          float c = cos(-a), s = sin(-a); cTurn = mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
        }
        vec3 cBow(vec3 p) { float c = cos(cLean), s = sin(cLean), k = smoothstep(-0.05, 0.25, p.y); vec3 q = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); return mix(p, q, k) + vec3(0.0, cUp, 0.0); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\ncSit(); ${arms ? 'objectNormal = cTurn * objectNormal;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${arms ? 'transformed = cBow(joint.xyz) + cTurn * (transformed - joint.xyz);' : 'transformed = cBow(transformed);'}`);
  };
  m.customProgramCacheKey = () => `crowd${arms}`;
  return m;
}
let paints: [THREE.Material, THREE.Material] | undefined;
function seated(full: boolean): THREE.InstancedMesh[] {
  const kinds = SHOULDERS.length, rng = makeRng(4711), seats: { m: THREE.Matrix4; w: number; shade: number }[][] = Array.from({ length: kinds }, () => []), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 36; i++) {
    const a = ((i + 0.5) / 36) * tau, deg = Math.abs(((a * 360) / tau + 180) % 360 - 180), rows = rowsAt(deg, full);
    for (let k = 0; k < rows; k++) {
      const r = 16.62 + k * 1.25, n = Math.floor((r * tau) / 36 / 0.74);
      for (let j = 0; j < n; j++) {
        // Nobody sits where the camera looks over them.
        if (rng() > (full ? 0.42 : 0.5) || (!full && deg < 34)) continue;
        const t = a + ((j + 0.5) / n - 0.5) * (tau / 36) + (rng() - 0.5) * 0.008, scale = 0.94 + rng() * 0.12;
        seats[Math.floor(rng() * kinds)].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(t) * r, 0.64 + k * 0.62, Math.cos(t) * r), turn.setFromAxisAngle(up, t + Math.PI + (rng() - 0.5) * 0.3), new THREE.Vector3(scale, scale, scale)), w: rng(), shade: 0.55 + rng() * 0.5 });
      }
    }
  }
  paints ??= [crowdPaint(false), crowdPaint(true)];
  return seats.flatMap((list, i) => ['', 'arms'].flatMap((part, k) => {
    const name = `spectator${i + 1}${part}`; if (!hasModel(name) || !list.length) return [];
    const g = (new Kit().model(name).build().children[0] as THREE.Mesh).geometry, all = new THREE.InstancedMesh(g, paints![k], list.length), joint = new Float32Array(list.length * 4), c = new THREE.Color();
    list.forEach((o, n) => { all.setMatrixAt(n, o.m); all.setColorAt(n, c.setScalar(o.shade)); joint.set([...SHOULDERS[i].toArray(), o.w], n * 4); });
    g.setAttribute('joint', new THREE.InstancedBufferAttribute(joint, 4)); all.receiveShadow = true; all.frustumCulled = false; all.name = 'crowd';
    return [all];
  }));
}

// ---- things of the show

/** The barrel looks along +z, and a negative turn about x raises it. */
export function makeCannon(): BigTopModel['cannon'] & { soot(k: number): void } {
  const own = makePaint(), tube = model('cannonbarrel1', own), barrel = named('barrel', tube), group = named('cannon', model('cannoncarriage1', own), barrel), mark = (y: number, z: number) => { const o = new THREE.Object3D(); o.position.set(0, y, z); tube.add(o); return o; };
  barrel.position.y = BIGTOP.cannon.pivot;
  return { group, barrel, muzzle: mark(0, BIGTOP.cannon.muzzle), fuseFoot: mark(0.5, -0.9), fuseTip: mark(0.88, -1.22), kick(k) { tube.position.z = -0.55 * k; group.rotation.x = -0.03 * k; }, soot(k) { own.color.setScalar(1 - 0.72 * k); } };
}
/** A tent pole of any height, its foot at the origin. */
export const makePole = (height: number): THREE.Object3D => new Kit().model('tentpole1', 0, 0, 0, { sy: height / 11 }).build();

function makeBox(): BigTopModel['boxes'][number] {
  const own = makePaint(), shell = model('magicbox1', own), leaves = [-1, 1].map((s) => { const g = named('door', model('magicdoor1', own)); g.position.set(s * 0.74, 0, 0.79); g.scale.x = -s; return g; }), stars = bulbs(string([[-0.82, 0.2, 0.84], [-0.82, 2.5, 0.84], [0.82, 2.5, 0.84], [0.82, 0.2, 0.84]], { apart: 0.24, colors: CANDIES, broken: 0 }), undefined, 0.045), group = named('box', shell, ...leaves, stars);
  let open = 0, gone = 0;
  const set = () => {
    leaves.forEach((o, i) => { const s = i ? 1 : -1; o.rotation.set(gone * -1.45, s * (open * 1.9 + gone * 0.7), 0); o.position.set(s * (0.74 + gone * 0.7), gone * 0.06, 0.79 + gone * 1.1); });
    shell.scale.set(1 + gone * 0.22, 1 - gone * 0.72, 1 + gone * 0.22); stars.visible = gone <= 0; own.color.setScalar(1 - 0.6 * gone);
  };
  return { group, doors(k) { open = k; set(); }, burst(k) { gone = k; set(); } };
}
/** Stands on its rim with its axle along z. What is called `wheel` turns. */
export function makeHoop(): THREE.Object3D { const m = model('hoop1'), wheel = named('wheel', m); m.position.y = -1.41; wheel.position.y = 1.35; return named('hoop', wheel); }

/** Everything that stands in the tent. `full` closes the round of stands and walls on the camera's side as well, for the film. */
export function makeBigTop({ full = false }: { full?: boolean } = {}): BigTopModel & { crowd(time: number, mood: number, hush?: number): void } {
  const group = new THREE.Group(), on = { value: 1 }, lamps: Bulb[] = [], quarter = Array.from({ length: 4 }, () => new Kit()), cloth = Array.from({ length: 4 }, () => new Kit());
  const degrees = (a: number) => Math.abs((((a * 360) / tau + 540) % 360) - 180);
  group.add(model('ringfloor1'), model('ringcurb1'));
  // The slices are modelled round +x, and an angle here is counted from +z toward +x.
  for (let i = 0; i < 36; i++) { const a = ((i + 0.5) / 36) * tau, rows = rowsAt(degrees(a), full); if (rows && hasModel('stand1')) quarter[i / 9 | 0].model(`stand${rows}`, 0, 0, 0, { ry: a - Math.PI / 2 }); }
  for (let i = 0; i < 48; i++) {
    const a = ((i + 0.5) / 48) * tau, deg = degrees(a); if (deg < 7.5 || !hasModel('tentred1')) continue;
    const low = !full && deg < 63; cloth[i / 12 | 0].model(`tent${i % 2 ? 'red' : 'cream'}${low ? 'low1' : (i * 7) % 3 + 1}`, 0, 0, 0, { ry: a - Math.PI / 2 });
  }
  group.add(...quarter.map((k) => k.build()), named('wall', ...cloth.map((k) => k.build())), named('main', model('mainpole1')));
  // Two halves of velvet that are drawn to the sides.
  const halves = [1, -1].map((s) => { const g = named('curtain', model('curtainhalf1')); g.rotation.y = s > 0 ? 0 : Math.PI; g.position.z = -radius - 1.2; return g; }), door = named('curtain', model('curtainframe1')); door.position.z = -radius - 1.2;
  // A low cage that comes up out of the ground behind whoever has walked in.
  const bars = new Kit(); for (let i = 0; i <= 13; i++) { const x = (i / 13 - 0.5) * way * 2; bars.cyl(0.03, 0.03, 1.5, x, 0.75, 0, 0x4a4438, { mat: 'rust' }, 6).ball(0.055, x, 1.53, 0, 0xb08a3c, 1); }
  for (const y of [0.12, 1.35]) bars.box(way * 2, 0.07, 0.07, 0, y, 0, y < 1 ? 0x7a1a16 : 0xb08a3c, { mat: 'metal' });
  const gate = named('way', bars.build()); gate.position.z = radius + curb[1] / 2;
  group.add(...halves, door, gate, ...SPOTS.map((o) => { const t = model('trapdoor1'); t.position.set(o.x, 0.02, o.z); return t; }));

  // Bulbs on the kerb, on the front of the stands, up the main pole, and on strings from there to the wall.
  const arc = (r: number, y: number, from: number, to: number) => Array.from({ length: 25 }, (_, i) => { const a = ((from + ((to - from) * i) / 24) * tau) / 360; return [Math.sin(a) * r, y, Math.cos(a) * r] as const; });
  for (const s of [1, -1]) {
    lamps.push(...string(arc(radius + curb[1] + 0.03, curb[0] - 0.1, s * 11, s * 166), { apart: 0.5, colors: CANDIES }), ...string(arc(23.6, 5.6, s * (full ? 14 : 84), s * 166), { apart: 0.55 }), ...string([[s * 3.3, 0.4, -radius - 0.76], [s * 3.3, 4.9, -radius - 0.76], [0, 4.9, -radius - 0.76]], { apart: 0.3, colors: CANDIES }), ...string([[s * 4.1, 6.22, -radius - 0.8], [0, 6.22, -radius - 0.8]], { apart: 0.3 }));
  }
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * tau; if (!full && degrees(a) < 76) continue; lamps.push(...string([[Math.sin(a) * 0.4, 11, Math.cos(a) * 0.4], [Math.sin(a) * 26.4, 6.1, Math.cos(a) * 26.4]], { apart: 0.8, colors: [CANDIES[i % CANDIES.length], WARM], sag: 1.2, beat: 'steady', broken: 0.2 })); }
  lamps.push(...string(circle(0.45, 3.2, 12), { apart: 0.2 }));
  group.add(bulbs(lamps, bulbMaterial(on), 0.07), ...seated(full));

  const top = {
    group,
    setWay(k: number) { gate.visible = k > 0.01; gate.position.y = (k - 1) * 1.6; },
    setCurtain(k: number) { halves.forEach((o, i) => { const s = i ? -1 : 1, w = 1 - 0.8 * k; o.scale.x = w; o.position.x = s * (curtain + 0.1) * (1 - w); }); },
    poles: BIGTOP.poles.map(() => named('pole', model('tentpole1'))), canvases: BIGTOP.poles.map((_, i) => named('canvas', model(`fallencanvas${i + 1}`))),
    crowd(time: number, m: number, hush = 0) { mood.time.value = time; mood.mood.value = m; mood.hush.value = hush; },
    lights(k: number) { on.value = k; },
    cannon: makeCannon(), boxes: SPOTS.map(makeBox), hoop: makeHoop,
  };
  top.setWay(0); top.setCurtain(0);
  return top;
}
/** The models come with those of the park, so there is nothing to wait for. */
export const loadBigTop = async (): Promise<void> => {};
