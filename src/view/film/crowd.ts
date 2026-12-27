import * as THREE from 'three';
import { JOINTS, Person, looksOf } from '../../assets/people';
import { hasMoves, clip as recorded, Pose, legOf } from '../../assets/moves';
import { clamp, makeRng, type Rng } from '../../sim/math';
import { climbOver } from '../climbing';
import { armAt, armTo, chestOf, head, Legs, Ragdoll, spine } from '../motion';

/**
 * Hundreds of the dead at once, for the film between level 2 and 3. Every pose they can be in is worked out beforehand, the way the game
 * poses one zombie, and written to a picture the graphics card reads. After that a zombie costs a few numbers a frame.
 */

/** Poses a second, for whatever is not a walk that comes round again. */
const RATE = 20;
interface Kind { frames: number; seconds: number; /** Comes round again. */ loops: boolean; /** Metres covered by one round. */ travel?: number }
const SPEC = {
  climb: { frames: 44, seconds: 2.2, loops: false },
  scale: { frames: 28, seconds: 1.1, loops: true },
  walkA: { frames: 26, seconds: 1.6, loops: true }, walkB: { frames: 26, seconds: 1.6, loops: true },
  runA: { frames: 20, seconds: 0.7, loops: true }, runB: { frames: 20, seconds: 0.7, loops: true },
  clawA: { frames: 30, seconds: 1.5, loops: true }, clawB: { frames: 30, seconds: 1.5, loops: true },
  dieA: { frames: 56, seconds: 2.8, loops: false }, dieB: { frames: 56, seconds: 2.8, loops: false }, dieC: { frames: 56, seconds: 2.8, loops: false }, dieD: { frames: 56, seconds: 2.8, loops: false },
  drop: { frames: 44, seconds: 2.2, loops: false },
} satisfies Record<string, Kind>;
export type Act = keyof typeof SPEC;
export const DEATHS = ['dieA', 'dieB', 'dieC', 'dieD'] as const;
const START = {} as Record<Act, number>;
let ROWS = 0;
for (const [name, k] of Object.entries(SPEC)) { START[name as Act] = ROWS; ROWS += k.frames; }
const WIDE = JOINTS.length * 3;
export const secondsOf = (act: Act): number => SPEC[act].seconds;

const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
const bend = (x: number, y = 0, z = 0) => q.setFromEuler(e.set(x, y, z, 'YXZ'));

/** Up the outside of a building, hand over hand, facing the wall. The root is at the feet, 0.42 m from it. */
function scaleWall(p: Person, at: number): void {
  const w = at * Math.PI * 2;
  p.bones.hips.position.set(p.at.hips.x + Math.sin(w) * 0.05, p.at.hips.y + Math.sin(w * 2) * 0.04, p.at.hips.z);
  p.turn('hips', bend(-0.05, Math.sin(w) * 0.12, Math.sin(w) * 0.14));
  spine(p, 0.12, Math.sin(w) * -0.24, Math.sin(w) * -0.18);
  head(p, -0.55 + Math.sin(w * 2) * 0.1, Math.sin(w + 1) * 0.35, 0);
  for (const [S, m] of [['L', 1], ['R', -1]] as const) {
    const up = Math.sin(w) * m, away = Math.max(0, Math.cos(w) * m);
    p.turn(`thigh${S}`, bend(-0.75 - up * -0.5, 0, m * 0.45)); p.turn(`calf${S}`, bend(1.0 - up * 0.6)); p.turn(`foot${S}`, bend(0.35));
    chestOf(p);
    armTo(p, S, new THREE.Vector3(m * 0.26, p.at.head.y + 0.16 + up * 0.32, 0.36 - away * 0.16), new THREE.Vector3(m, -0.6, -0.3), new THREE.Quaternion().setFromEuler(e.set(-2.6, 0, 0, 'YXZ')), 0.9);
  }
}

/** Arms up and grabbing, over whatever the legs do. */
function reach(p: Person, at: number, wild: number, seed: number): void {
  const w = at * Math.PI * 2;
  for (const [S, m] of [['L', 1], ['R', -1]] as const) armAt(p, S, 1.25 + Math.sin(w + m * 1.1 + seed) * 0.35 * wild + (seed % 1) * 0.2, 0.14 + 0.1 * Math.sin(w * 2 + m), 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(w * wild + m * 2)), 0.35, 0.7);
}

function record(name: string, seed: number, into: Float32Array): void {
  const p = new Person(name, 1, seed), legs = new Legs(), pose = new Pose(), rng = makeRng(seed * 7 + 3), out = new THREE.Matrix4();
  const inverse = p.mesh.skeleton.boneInverses;
  let row = 0;
  const write = () => {
    p.root.updateMatrixWorld(true);
    JOINTS.forEach((j, i) => {
      const { elements: m } = out.multiplyMatrices(p.bones[j].matrixWorld, inverse[i]);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) into[(row * WIDE + i * 3 + r) * 4 + c] = m[c * 4 + r];
    });
    row++;
  };
  const home = () => { p.root.position.set(0, 0, 0); p.root.rotation.set(0, 0, 0); };
  const gait = (kind: 'walker' | 'runner', which: number, at: number, wild: number) => {
    home();
    if (hasMoves) pose.sample(`${kind}${which}`, at).apply(p);
    else legs.pose(p, { way: 0, face: 0, step: at, going: 1, stride: kind === 'runner' ? 2.2 : 1.2, ground: kind === 'runner' ? 0.42 : 0.64, lift: 0.15, crouch: 0.05, lean: 0.2, wide: 1, lame: 0, lameSide: 'L', sway: 1, bow: 0 });
    reach(p, at, wild, seed * 0.37);
  };
  const walks = [1 + seed % 14, 1 + (seed * 5 + 3) % 14], runs = [1 + seed % 7, 1 + (seed * 3 + 2) % 7];
  for (const [act, k] of Object.entries(SPEC) as [Act, Kind][]) {
    const n = k.frames;
    if (act.startsWith('die') || act === 'drop') {
      const i = act === 'drop' ? 0 : DEATHS.indexOf(act as (typeof DEATHS)[number]);
      gait(i % 2 ? 'runner' : 'walker', i % 2 ? runs[0] : walks[0], rng(), 1);
      // A round of that size throws a body back, or spins it.
      const push = [new THREE.Vector3(0.4, 1.6, -7.5), new THREE.Vector3(3.6, 1.0, -5), new THREE.Vector3(-3.8, 1.3, -4.2), new THREE.Vector3(-0.3, 0.2, -4.2)][i];
      const body = act === 'drop' ? new Ragdoll(p, new THREE.Vector3(0, 0.5, -1.8), 1.3, new THREE.Vector3(), () => -60, rng) : new Ragdoll(p, push, [1.35, 1.2, 1.25, 0.6][i], new THREE.Vector3(0, 0, i % 2 ? 3 : 1), () => 0, rng);
      for (let f = 0; f < n; f++) { write(); body.update(1 / RATE, 0); }
      continue;
    }
    for (let f = 0; f < n; f++) {
      const at = k.loops ? f / n : f / (n - 1);
      home();
      if (act === 'climb') climbOver(p.root, p, at, 1.02, 1.2);
      else if (act === 'scale') scaleWall(p, at);
      else if (act === 'walkA' || act === 'walkB') gait('walker', walks[act === 'walkA' ? 0 : 1], at, 1);
      else if (act === 'runA' || act === 'runB') gait('runner', runs[act === 'runA' ? 0 : 1], at, 1);
      else {
        // Pressed up against others, trampling on the spot and tearing at whoever is out of reach.
        const w = at * Math.PI * 2, far = act === 'clawA' ? 0 : 1.4;
        legs.pose(p, { way: 0, face: 0, step: at, going: 0.45, stride: 0.6, ground: 0.6, lift: 0.1, crouch: 0.05, lean: 0.35, wide: 1.2, lame: 0, lameSide: 'L', sway: 1.6, bow: 0 });
        spine(p, 0.38 + 0.12 * Math.sin(w + far), 0.35 * Math.sin(w), 0.12 * Math.cos(w)); head(p, -0.45, 0.3 * Math.sin(w * 2 + far), 0.25 * Math.sin(w + 2));
        reach(p, at, 1.8, seed * 0.37 + far);
      }
      write();
    }
  }
  p.dispose();
}

/** Metres a round of a gait covers, so that feet do not slide. */
function travels(name: string, seed: number): Record<'walkA' | 'walkB' | 'runA' | 'runB', number> {
  if (!hasMoves) return { walkA: 1.2, walkB: 1.2, runA: 2.2, runB: 2.2 };
  const p = new Person(name, 1, seed), leg = legOf(p); p.dispose();
  const of = (n: string) => recorded(n).travel * leg;
  return { walkA: of(`walker${1 + seed % 14}`), walkB: of(`walker${1 + (seed * 5 + 3) % 14}`), runA: of(`runner${1 + seed % 7}`), runB: of(`runner${1 + (seed * 3 + 2) % 7}`) };
}

/** A copy with about a quarter of the triangles, for whoever is far away. Points that nearly touch and move together become one. */
function rougher(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const at = g.getAttribute('position'), skinAt = g.getAttribute('skinIndex'), color = g.getAttribute('color'), uv = g.getAttribute('uv'), index = g.index!, keep = new Map<string, number>(), to = new Uint32Array(at.count);
  for (let i = 0; i < at.count; i++) {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((n) => Math.round(n / cell)).join() + `,${skinAt.getX(i)},${Math.round(color.getX(i) * 4)},${Math.round(uv.getX(i) * 5)},${Math.round(uv.getY(i) * 5)}`;
    const k = keep.get(key);
    if (k === undefined) { keep.set(key, i); to[i] = i; } else to[i] = k;
  }
  const out: number[] = [];
  for (let i = 0; i < index.count; i += 3) { const [a, b, c] = [to[index.getX(i)], to[index.getX(i + 1)], to[index.getX(i + 2)]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  const r = g.clone(); r.setIndex(out); r.setDrawRange(0, Infinity);
  return r;
}

const SKINNING = /* glsl */`
  attribute vec4 skinIndex, skinWeight, act, tone, hurt; uniform highp sampler2D poses;
  mat4 poseAt(float row) {
    vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0); int y = int(row + 0.5);
    for (int i = 0; i < 4; i++) { float w = skinWeight[i]; if (w <= 0.0) continue; int x = int(skinIndex[i] + 0.5) * 3; a += texelFetch(poses, ivec2(x, y), 0) * w; b += texelFetch(poses, ivec2(x + 1, y), 0) * w; c += texelFetch(poses, ivec2(x + 2, y), 0) * w; }
    return transpose(mat4(a, b, c, vec4(0.0, 0.0, 0.0, 1.0)));
  }
  mat4 posed() { return poseAt(act.x) * (1.0 - act.z) + poseAt(act.y) * act.z; }`;
/** Whatever was shot off shrinks to the joint it hung from: 1 the head, 2 the left arm, 3 the right arm. */
const CUT = /* glsl */`
  if (act.w > 0.5) { float gone = 0.0;
    for (int i = 0; i < 4; i++) { float j = skinIndex[i]; if (act.w < 1.5 ? j > 3.5 && j < 4.5 : act.w < 2.5 ? j > 6.5 && j < 9.5 : j > 11.5 && j < 14.5) gone += skinWeight[i]; }
    if (gone > 0.5) transformed = act.w < 1.5 ? neckAt : act.w < 2.5 ? foreAt : vec3(-foreAt.x, foreAt.yz); }`;

interface Bunch { mesh: THREE.InstancedMesh; act: THREE.InstancedBufferAttribute; tone: THREE.InstancedBufferAttribute; hurt: THREE.InstancedBufferAttribute; n: number; max: number }
interface Look { name: string; near: Bunch; far: Bunch; travel: ReturnType<typeof travels>; at: Person['at'] }

export interface Extra { x: number; y: number; z: number; heading: number; size: number; act: Act; /** Seconds into it. For gaits, rounds. */ at: number; look: number; seed: number; /** Gone: 1 the head, 2 the left arm, 3 the right arm. */ cut: number; hurtX: number; hurtY: number; hurtZ: number; hurt: number; /** Leaning, radians. */ tipX?: number }

/** Draws them. Fill it anew every frame: `begin`, `put` for each, `end`. */
export class Crowd {
  readonly root = new THREE.Group();
  readonly looks: Look[] = [];
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();

  constructor(near = 40, far = 420) {
    const names = [...looksOf('walker').slice(0, 6), ...looksOf('runner')];
    names.forEach((name, i) => {
      const data = new Float32Array(WIDE * ROWS * 4), seed = i * 3 + 1;
      record(name, seed, data);
      const half = new Uint16Array(data.length);
      for (let k = 0; k < data.length; k++) half[k] = THREE.DataUtils.toHalfFloat(clamp(data[k], -6e4, 6e4));
      const poses = new THREE.DataTexture(half, WIDE, ROWS, THREE.RGBAFormat, THREE.HalfFloatType);
      poses.needsUpdate = true;
      const model = new Person(name, 0.9, 1), { at, material } = model, whole = model.mesh.geometry, fine = whole.userData.fine as number | undefined;
      const g = whole.clone();
      if (fine) g.setIndex([...g.index!.array].slice(0, fine));
      g.setDrawRange(0, Infinity);
      const paint = this.paint(material, poses, at), shade = this.shade(poses, at);
      const bunch = (geometry: THREE.BufferGeometry, max: number): Bunch => {
        const own = geometry.clone(), extra = () => new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute, act = extra(), tone = extra(), hurt = extra();
        own.setAttribute('act', act); own.setAttribute('tone', tone); own.setAttribute('hurt', hurt);
        const mesh = new THREE.InstancedMesh(own, paint, max);
        mesh.customDepthMaterial = shade; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(mesh);
        return { mesh, act, tone, hurt, n: 0, max };
      };
      this.looks.push({ name, near: bunch(g, near), far: bunch(rougher(g, 0.045), far), travel: travels(name, seed), at });
    });
  }

  private paint(m: THREE.MeshStandardMaterial, poses: THREE.Texture, at: Person['at']): THREE.MeshStandardMaterial {
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      base.call(m, s, r);
      Object.assign(s.uniforms, { poses: { value: poses }, neckAt: { value: at.neck }, foreAt: { value: at.foreL } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${SKINNING}\nuniform vec3 neckAt, foreAt; flat varying vec4 vTone, vHurt;`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat4 body = posed(); objectNormal = mat3(body) * objectNormal; vTone = tone; vHurt = hurt;')
        .replace('#include <skinning_vertex>', `${CUT}\ntransformed = (body * vec4(transformed, 1.0)).xyz;`);
      // What sets one wearer apart from the next comes with each of them instead of with the material.
      s.fragmentShader = s.fragmentShader
        .replace('uniform float look, rot, seed, mess, swell;', 'uniform float look, rot, swell; flat varying vec4 vTone, vHurt;')
        .replace('uniform vec3 dye, mouth, hand;', 'uniform vec3 mouth, hand;\n#define seed vTone.x\n#define mess vTone.y\n#define dye vec3(vTone.zw, max(0.6, 2.9 - vTone.z - vTone.w))')
        .replace(/uniform vec4 wounds\[\d+\];/, '').replace(/for \(int i = 0; i < \d+; i\+\+\) \{\s*if \(wounds/, 'for (int i = 0; i < 1; i++) {\nif (wounds').replaceAll('wounds[i]', 'vHurt')
        // Seen by moonlight instead of a torch, dead skin has to be paler to look dead.
        .replace('#include <roughnessmap_fragment>', 'if (vColor.r < 0.125) diffuseColor.rgb = diffuseColor.rgb * vec3(1.9, 2.0, 2.05) + 0.006;\n#include <roughnessmap_fragment>').replace('float roughnessFactor = mix(clamp(relief.b', 'if (vColor.r < 0.125) diffuseColor.rgb = diffuseColor.rgb * vec3(1.9, 2.0, 2.05) + 0.006;\nfloat roughnessFactor = mix(clamp(relief.b');
    };
    m.customProgramCacheKey = () => 'crowd';
    return m;
  }

  private shade(poses: THREE.Texture, at: Person['at']): THREE.MeshDepthMaterial {
    const m = new THREE.MeshDepthMaterial();
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { poses: { value: poses }, neckAt: { value: at.neck }, foreAt: { value: at.foreL } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SKINNING}\nuniform vec3 neckAt, foreAt;`)
        .replace('#include <skinning_vertex>', `${CUT}\ntransformed = (posed() * vec4(transformed, 1.0)).xyz;`);
    };
    m.customProgramCacheKey = () => 'crowdshade';
    return m;
  }

  begin(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(this.ahead);
    for (const l of this.looks) l.near.n = l.far.n = 0;
  }

  put(o: Extra): void {
    const { looks, m, eye, ahead } = this, look = looks[o.look % looks.length], dx = o.x - eye.x, dy = o.y - eye.y, dz = o.z - eye.z, d = Math.hypot(dx, dy, dz);
    // Those behind the lens are still wanted for their shadows, but only from near by.
    if (dx * ahead.x + dy * ahead.y + dz * ahead.z < -8) return;
    const b = d < 13 && look.near.n < look.near.max ? look.near : look.far;
    if (b.n >= b.max) return;
    const { frames, loops, seconds }: Kind = SPEC[o.act], gait = o.act.startsWith('walk') || o.act.startsWith('run'), t = gait ? o.at * frames : (o.at / seconds) * (loops ? frames : frames - 1);
    const f = loops ? ((t % frames) + frames) % frames : clamp(t, 0, frames - 1), i = Math.floor(f), n = b.n++;
    b.act.setXYZW(n, START[o.act] + Math.min(i, frames - 1), START[o.act] + (loops ? (i + 1) % frames : Math.min(i + 1, frames - 1)), f - i, o.cut);
    const luck = (k: number) => { const s = Math.sin(o.seed * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
    b.tone.setXYZW(n, luck(3) * 40, 0.35 + luck(4) * 0.65, 0.74 + luck(1) * 0.56, 0.72 + luck(2) * 0.5);
    b.hurt.setXYZW(n, o.hurtX, o.hurtY, o.hurtZ, o.hurt);
    m.makeRotationFromEuler(e.set(o.tipX ?? 0, o.heading, 0, 'YXZ')).scale(v.setScalar(o.size)).setPosition(o.x, o.y, o.z);
    b.mesh.setMatrixAt(n, m);
  }

  end(): void {
    for (const l of this.looks) for (const b of [l.near, l.far]) {
      b.mesh.count = b.n; b.mesh.visible = b.n > 0;
      for (const a of [b.act, b.tone, b.hurt, b.mesh.instanceMatrix]) { a.clearUpdateRanges(); a.addUpdateRange(0, b.n * a.itemSize); a.needsUpdate = true; }
    }
  }
}

/** One of the dead in a scene, moved by a Horde. */
export interface Dead extends Extra {
  /** Seconds until it starts to climb over the wall. */
  wait: number;
  mode: 'wait' | 'climb' | 'go' | 'claw' | 'dead' | 'drop' | 'scale';
  speed: number;
  /** Which gait. */
  gait: 'walkA' | 'walkB' | 'runA' | 'runB';
  /** How near it comes to what it is after. */
  near: number;
  /** Seconds since it died. */
  dead: number;
  climbs: number;
}

export interface Prey { x: number; z: number }

/** Moves a crowd over the walls and at someone. */
export class Horde {
  readonly all: Dead[] = [];
  private readonly rng: Rng;
  private readonly cells = new Map<number, Dead[]>();
  constructor(seed: number, private readonly floor: (x: number, z: number) => number, private readonly blocked: (d: Dead) => void = () => {}) { this.rng = makeRng(seed); }

  add(x: number, z: number, heading: number, o: Partial<Dead> = {}): Dead {
    const { rng } = this, fast = rng() < 0.45, look = Math.floor(rng() * 1000);
    const d: Dead = {
      x, z, y: this.floor(x, z), heading, size: 0.94 + rng() * 0.12, look, seed: 1 + Math.floor(rng() * 5000), act: 'walkA', at: rng(), cut: 0, hurtX: 0, hurtY: 0, hurtZ: 0, hurt: 0,
      wait: 0, mode: 'go', speed: fast ? 3 + rng() * 1.6 : 1.2 + rng() * 0.7, gait: fast ? (rng() < 0.5 ? 'runA' : 'runB') : rng() < 0.5 ? 'walkA' : 'walkB', near: 1, dead: 0, climbs: 0.8 + rng() * 0.6, ...o,
    };
    if (d.mode === 'wait') d.y = -1000;
    this.all.push(d);
    return d;
  }

  /** `from` is the way the round flew. */
  kill(d: Dead, from: number, hard = 1): void {
    if (d.mode === 'dead') return;
    const { rng } = this, back = Math.cos(from - d.heading) < 0;
    // The recorded deaths throw a body backward, so it turns to face the gun.
    d.heading = from + Math.PI + (rng() - 0.5) * (back ? 0.8 : 0.5);
    d.mode = 'dead'; d.dead = 0; d.act = DEATHS[Math.floor(rng() * 4)]; d.at = 0; d.y = this.floor(d.x, d.z);
    d.hurtX = (rng() - 0.5) * 0.22; d.hurtY = 1.05 + rng() * 0.35; d.hurtZ = 0.12; d.hurt = 0.09 + rng() * 0.06;
    if (rng() < 0.55 * hard) { d.cut = 1 + Math.floor(rng() * 3); if (d.cut === 1) { d.hurtX = 0; d.hurtY = 1.5; d.hurtZ = 0; d.hurt = 0.1; } }
  }

  step(dt: number, prey: Prey): void {
    const { cells } = this;
    cells.clear();
    const key = (x: number, z: number) => Math.floor(x) * 4096 + Math.floor(z);
    for (const d of this.all) if (d.mode === 'go' || d.mode === 'claw') { const k = key(d.x, d.z), c = cells.get(k); if (c) c.push(d); else cells.set(k, [d]); }
    for (const d of this.all) {
      if (d.mode === 'wait') { d.wait -= dt; if (d.wait <= 0) { d.mode = 'climb'; d.at = -d.wait; d.act = 'climb'; d.y = this.floor(d.x, d.z); } continue; }
      if (d.mode === 'dead' || d.mode === 'drop') { d.dead += dt; d.at = d.dead; continue; }
      if (d.mode === 'scale') { d.at += dt * d.speed; d.act = 'scale'; continue; }
      if (d.mode === 'climb') { d.at += dt * d.climbs; if (d.at >= SPEC.climb.seconds) { d.mode = 'go'; d.act = d.gait; d.at = 0.1; } continue; }
      const dx = prey.x - d.x, dz = prey.z - d.z, away = Math.hypot(dx, dz) || 1, to = Math.atan2(dx, dz);
      let turn = to - d.heading; turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      d.heading += turn * (1 - Math.exp(-5 * dt));
      let mx = 0, mz = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get((Math.floor(d.x) + i) * 4096 + Math.floor(d.z) + j) ?? []) {
        if (o === d) continue;
        const ox = d.x - o.x, oz = d.z - o.z, l = Math.hypot(ox, oz) || 0.01;
        if (l < 0.62) { const k = (0.62 - l) / l; mx += ox * k; mz += oz * k; }
      }
      const go = away > d.near ? d.speed : 0;
      d.x += (dx / away) * go * dt + mx * Math.min(1, dt * 7); d.z += (dz / away) * go * dt + mz * Math.min(1, dt * 7);
      this.blocked(d);
      d.y = this.floor(d.x, d.z);
      if (go) { d.mode = 'go'; d.act = d.gait; d.at += (go * dt) / this.travel(d); } else { if (d.mode !== 'claw') { d.mode = 'claw'; d.act = d.seed % 2 ? 'clawA' : 'clawB'; d.at = this.rng() * 3; } d.at += dt; }
    }
  }

  crowd: Crowd | null = null;
  private travel(d: Dead): number { const looks = this.crowd!.looks; return looks[d.look % looks.length].travel[d.gait] * d.size; }
  draw(): void { for (const d of this.all) if (d.mode !== 'wait') this.crowd!.put(d); }
}
