import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { AGAPE, ARROW, Colossus, CROWN, headAt, NECKS, REST, SNOUT, type BossBone, type HeadModel, type Shard } from '../assets/boss';
import { ACTS, BOSS, DEATH, HEADS, type HeadAct, type HeadId, type HeadPhase } from '../data/boss';
import { clamp, lerp } from '../sim/math';
import { smooth } from './limb';
import { Grip, shake, surge } from './seizure';

export interface HeadPose {
  act: HeadAct; phase: HeadPhase;
  /** 0 to 1 within the phase. */
  t: number;
  /** Where it strikes, in the world. At rest, what it looks at. */
  aim: { x: number; z: number };
  frozen: boolean; electric: boolean; burning: boolean;
  /** 0 to 1, just after it was hit. */
  hurt: number;
  dead: boolean;
  /** Share of its health left. The less, the bloodier. */
  health?: number;
}
export interface BossPose {
  /** Between its front feet. It faces +x. */
  x: number; z: number; speed: number; charging: boolean;
  /** 0 to 1 for a full stride: the foot farther up on the screen lands at 0, the other at 0.5. */
  gait: number;
  /** Seconds since the last head died, or -1. */
  dead: number;
  heads: Record<HeadId, HeadPose>;
}

const V = THREE.Vector3;
const TAU = Math.PI * 2, DUTY = 0.62, SIDES = ['L', 'R'] as const;
const INDEX: Record<HeadId, 'x' | 'y' | 'z'> = { top: 'x', middle: 'y', bottom: 'z' };
const clip = (t: number) => clamp(t, 0, 1);
/** Quick at first, then settling. */
const out = (t: number) => 1 - (1 - clip(t)) ** 3;

/** How a head is held: its joint, measured from the front feet with +z ahead, its angles, and how far it opens. */
interface Hold { at: THREE.Vector3; yaw: number; pitch: number; roll: number; jaw: number; tongue: number; swell: number }
const hold = (): Hold => ({ at: new V(), yaw: 0, pitch: 0, roll: 0, jaw: 0, tongue: 0, swell: 0 });
interface HeadState { id: HeadId; model: HeadModel; want: Hold; now: Hold; grip: Grip; seed: number; /** Seconds since it burst, or -1. */ burst: number; ice: number; char: number; links: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] }
interface Flying { mesh: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3; size: number; still: boolean }

const flesh = new THREE.MeshStandardMaterial({ color: 0x2b0705, roughness: 0.42 });
const lumps = [0, 1, 2].map((n) => {
  const round = new THREE.IcosahedronGeometry(1, 3).deleteAttribute('normal').deleteAttribute('uv'), g = mergeVertices(round), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.4 * Math.abs(Math.sin(x * 3.1 + n * 2) * Math.cos(y * 4.3 + n) + 0.5 * Math.sin(z * 7 + n)); p.setXYZ(i, x * k * 1.25, y * k * 0.7, z * k); }
  g.computeVertexNormals();
  return g;
});

/**
 * Moves the boss. Its feet stay planted while the body heaves over them, each neck is solved from the body to wherever its head has to be,
 * and every head keeps to its own pose, so one can be frozen, seized or gone while the others go on.
 * `root` stays at the middle of the world, because pieces of a burst head stay where they fall.
 */
export class BossBody {
  readonly root = new THREE.Group();
  readonly model = new Colossus();
  private readonly heads = {} as Record<HeadId, HeadState>;
  private readonly pieces: Flying[] = [];
  private going = 0;
  private hurry = 0;
  /** Where the body leans while a head reaches out, eased. */
  private readonly heave = new V();
  private twist = 0;
  private jolt = 0;
  private readonly feet = { L: new V(), R: new V() };
  private readonly fallFrom = { L: new V(), R: new V() };
  private lying = false;

  constructor(private readonly rng: () => number = Math.random, /** Height of the ground under a spot. */ private readonly floor: (x: number, z: number) => number = () => 0) {
    this.root.add(this.model.root);
    this.model.root.rotation.y = Math.PI / 2;
    for (const b of Object.values(this.model.bones)) b.rotation.order = 'YXZ';
    HEADS.forEach((id, i) => {
      const model = this.model.heads[id], s: HeadState = { id, model, want: hold(), now: hold(), grip: new Grip(), seed: 3 + i * 7.7, burst: -1, ice: 0, char: 0, links: NECKS[id].map((p) => new V(...p)) as HeadState['links'] };
      s.now.at.set(...NECKS[id][3]);
      this.heads[id] = s;
    });
  }

  /** The gullet, where acid comes from. Once the head is gone, the torn end of its neck. */
  mouth(id: HeadId): THREE.Vector3 { const { burst, model } = this.heads[id]; return burst < 0 ? model.bones.head.localToWorld(new V(0, -0.45, 3.4)) : model.stump.localToWorld(ARROW[`${id}3`].clone().setLength(1.1)); }
  crown(id: HeadId): THREE.Vector3 { return this.model.heads[id].joint.localToWorld(new V(0, CROWN, 2.4)); }
  foot(side: 'top' | 'bottom'): THREE.Vector3 { return this.model.root.localToWorld(this.feet[side === 'top' ? 'L' : 'R'].clone()); }

  pose(dt: number, b: BossPose, time: number): void {
    const { root, bones } = this.model;
    root.position.set(b.x, this.floor(b.x, b.z), b.z);
    if (b.dead < 0) this.lying = false;
    this.going += (clip(Math.abs(b.speed) / 1.4) - this.going) * (1 - Math.exp(-5 * dt));
    this.hurry += ((b.charging ? 1 : clip((Math.abs(b.speed) - 3) / 8)) - this.hurry) * (1 - Math.exp(-6 * dt));
    this.jolt *= Math.exp(-6 * dt);
    const { going, hurry } = this;

    // Reaching heads drag the whole body forward and to their side.
    let ahead = 0, aside = 0, lift = 0;
    for (const id of HEADS) {
      const s = this.heads[id], h = b.heads[id];
      if (h.dead && s.burst < 0) this.burst(id);
      if (!h.frozen) this.think(s, h, b, time);
      const pull = h.dead || h.frozen ? 0 : 1, z = s.want.at.z - NECKS[id][3][2], x = s.want.at.x - NECKS[id][3][0];
      ahead += pull * clamp(z * 0.42, -1.1, 2.6); aside += pull * clamp(x * 0.22, -1.5, 1.5); lift += pull * clamp((s.want.at.y - NECKS[id][3][1]) * 0.12, -0.35, 0.5);
    }
    const ease = 1 - Math.exp(-9 * dt);
    this.heave.x += (aside - this.heave.x) * ease; this.heave.y += (lift - this.heave.y) * ease; this.heave.z += (clamp(ahead, -1.6, 2.8) - this.heave.z) * ease;
    this.twist += (clamp(aside * 0.06, -0.12, 0.12) - this.twist) * ease;

    // Every footfall sends the weight down, and the shoulders after it.
    const beat = b.gait * TAU, half = (b.gait * 2) % 1, sink = Math.exp(-half * 5) * Math.sin(half * Math.PI * 1.6 + 0.5), over = Math.cos(beat - 0.7);
    const breath = Math.sin(time * 1.15), hips = bones.hips, chest = bones.chest, spine = bones.spine;
    const y = breath * 0.05 - sink * going * lerp(0.3, 0.55, hurry) + Math.sin(half * Math.PI) * 0.16 * going - hurry * 0.25 + this.heave.y;
    const roll = over * going * lerp(0.055, 0.075, hurry), yaw = Math.sin(beat - 0.4) * going * 0.07;
    hips.position.copy(REST.hips); hips.position.y += y * 0.5; hips.position.x += Math.sin(beat) * 0.22 * going;
    hips.rotation.set(0, -yaw * 0.6, -roll * 0.4);
    spine.position.copy(REST.spine).sub(REST.hips); spine.position.y += breath * 0.03; spine.position.z += this.heave.z * 0.3;
    spine.rotation.set(-this.heave.y * 0.05, yaw * 0.9 + this.twist * 0.4, roll * 0.6);
    chest.position.copy(REST.chest).sub(REST.spine); chest.position.y += y * 0.7; chest.position.z += this.heave.z * 0.7; chest.position.x += this.heave.x;
    chest.rotation.set(sink * going * 0.035 - this.heave.y * 0.06 + hurry * 0.05 + this.jolt * 0.04 * Math.sin(time * 31), yaw * 0.7 + this.twist, roll);
    chest.scale.setScalar(1 + breath * 0.008);

    // Feet: down for most of the stride and pushed back under the body, then swung through the air.
    for (const S of SIDES) {
      const m = S === 'L' ? 1 : -1, p = (b.gait + (S === 'L' ? 0 : 0.5)) % 1, range = BOSS.stride * DUTY / 2, foot = this.feet[S], s = (p - DUTY) / (1 - DUTY);
      const down = p < DUTY, along = down ? lerp(range, -range, p / DUTY) : lerp(-range, range, smooth(0, 0.92, s)), raise = down ? 0 : Math.sin(clip(s * 1.02) * Math.PI) ** 0.8 * lerp(1.1, 1.7, hurry);
      foot.set(m * (6.4 + raise * 0.25), raise, 0.2 + along * 0.62);
      this.leg(S, foot, down ? 0 : lerp(0.75, -0.35, smooth(0.35, 1, s)) * Math.sin(clip(s) * Math.PI));
    }

    if (b.dead >= 0) this.die(b.dead, time);
    this.model.root.updateMatrixWorld(true);
    for (const id of HEADS) this.head(this.heads[id], b.heads[id], b, dt, time);
    this.fly(dt);
  }

  /** Decides where a head wants to be. */
  private think(s: HeadState, h: HeadPose, b: BossPose, time: number): void {
    const { want, seed } = s, rest = NECKS[s.id][3], home = NECKS[s.id][0], t = clip(h.t), slow = time * 0.7 + seed;
    // The target, from its front feet, x to its left.
    const ax = -(h.aim.z - b.z), az = h.aim.x - b.x, look = clamp(Math.atan2(ax - rest[0], Math.max(4, az - rest[2])), -0.42, 0.42);
    // At rest it sways, and the farther it runs the lower and straighter it is held.
    const sway = Math.sin(slow * 1.3) * 0.35, step = Math.sin(b.gait * TAU * 2 - 0.9 + seed * 0.1) * this.going;
    want.at.set(rest[0] + sway + Math.sin(b.gait * TAU - 0.6) * 0.25 * this.going, rest[1] - 0.15 + Math.sin(slow * 1.9) * 0.28 + step * 0.16 - this.hurry * 0.55, rest[2] + Math.sin(slow * 0.9) * 0.3 + this.hurry * 0.9);
    want.yaw = look * 0.8 + Math.sin(slow * 1.1) * 0.06; want.pitch = 0.16 + Math.sin(slow * 1.7) * 0.05 - this.hurry * 0.08; want.roll = Math.sin(slow * 0.8) * 0.07;
    want.jaw = 0.08 + 0.07 * Math.max(0, Math.sin(slow * 2.1)) + this.hurry * 0.4; want.tongue = Math.sin(slow * 1.6) * 0.1; want.swell = 0;
    if (h.act === 'rest') return;

    const yaw = Math.atan2(ax - home[0] * 0.55 - rest[0] * 0.45, Math.max(3, az - 2)) * 0.8, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const joint = (long: number, y: number, into: THREE.Vector3) => into.set(ax - sin * long, y, az - cos * long);
    const to = (k: number, at: THREE.Vector3, v: Partial<Omit<Hold, 'at'>>) => { want.at.lerp(at, k); for (const key of Object.keys(v) as (keyof typeof v)[]) want[key] = lerp(want[key], v[key]!, k); };
    const back = new V(lerp(rest[0], ax, 0.35), rest[1] + 2, rest[2] - 1.6), end = new V();
    switch (h.act) {
      case 'strike': {
        // Coils up and back with its mouth wide open, comes down on the lane like a falling tree, and tears at what it hit.
        const cocked = { yaw, pitch: -0.34, roll: 0, jaw: 0.85, tongue: 0.25 };
        joint(SNOUT - 0.35, 1.88, end);
        if (h.phase === 'windup') { const k = smooth(0, 0.7, t); to(k, back, cocked); want.at.y += Math.sin(t * 40) * 0.05 * k; want.jaw *= smooth(0.1, 0.8, t); }
        else if (h.phase === 'hit') { to(1, back, cocked); const k = t * t * (3 - 2 * t); want.at.lerp(end, k); want.at.y += Math.sin(k * Math.PI) * 0.9; want.pitch = lerp(-0.34, 0.13, k); want.jaw = t < 0.72 ? 0.95 : lerp(0.95, -0.04, (t - 0.72) / 0.28); }
        else { const hold = 1 - smooth(0.32, 1, t), tear = Math.sin(t * 34) * (1 - smooth(0, 0.42, t)); to(hold, end, { yaw: yaw + tear * 0.1, pitch: 0.13, roll: tear * 0.22, jaw: lerp(0.18, -0.04, hold), tongue: 0 }); want.at.y += Math.sin(smooth(0.3, 1, t) * Math.PI) * 0.8; }
        break;
      }
      case 'chomp': {
        const cocked = { yaw, pitch: -0.2, jaw: 0.9, tongue: 0.2 };
        back.set(lerp(rest[0], ax, 0.25), rest[1] + 0.7, rest[2] - 1.2); joint(SNOUT - 0.6, 1.84, end);
        if (h.phase === 'windup') to(smooth(0, 0.75, t), back, cocked);
        else if (h.phase === 'hit') { to(1, back, cocked); want.at.lerp(end, out(t)); want.at.y += Math.sin(t * Math.PI) * 0.7; want.pitch = lerp(-0.2, 0.1, t); want.jaw = t < 0.6 ? 0.9 : lerp(0.9, -0.05, (t - 0.6) / 0.4); }
        else { const k = 1 - smooth(0.25, 1, t); to(k, end, { yaw, pitch: 0.1, roll: Math.sin(t * 26) * 0.16 * (1 - t), jaw: -0.05 }); }
        break;
      }
      case 'flip': {
        // Slides its nose under the car, then throws its head up.
        joint(SNOUT - 0.5, 1.78, end);
        const flung = end.clone().add(new V(0, 4.1, 0.9)), low = { yaw, pitch: 0.06, roll: 0, jaw: 0.02 };
        if (h.phase === 'windup') { back.set(lerp(rest[0], ax, 0.5), rest[1] + 0.5, rest[2] - 0.8); to(smooth(0, 0.35, t), back, { yaw, pitch: 0.22, jaw: 0.1 }); const k = smooth(0.35, 0.88, t); to(k, end, low); want.pitch += Math.sin(smooth(0.8, 1, t) * Math.PI) * 0.05; }
        else if (h.phase === 'hit') { const k = out(t); to(1, end, low); want.at.lerp(flung, k); want.pitch = lerp(0.06, -0.95, k); want.jaw = 0.02 + smooth(0.5, 1, t) * 0.5; }
        else { const k = 1 - smooth(0.05, 1, t); to(k, flung, { yaw, pitch: -0.95, jaw: 0.5 }); }
        break;
      }
      case 'vomit': {
        // It retches: a swelling climbs the neck, the head is thrown back, and out it comes.
        const over = new V(lerp(rest[0], ax, 0.3), rest[1] + 0.75, rest[2] + 1.6);
        back.set(lerp(rest[0], ax, 0.15), rest[1] + 1.7, rest[2] - 1.3);
        if (h.phase === 'windup') { const k = smooth(0.1, 0.85, t); to(k, back, { yaw: yaw * 0.7, pitch: -0.5, jaw: 0.35, tongue: -0.2 }); want.at.y += Math.sin(t * 21) * 0.22 * k; want.pitch += Math.sin(t * 21 + 1) * 0.07 * k; want.swell = t; }
        else if (h.phase === 'hit') { const k = out(t * 3.2); to(1, back, { yaw: yaw * 0.7, pitch: -0.5, jaw: 0.35 }); want.at.lerp(over, k); want.pitch = lerp(-0.5, 0.2, k) + Math.sin(t * 60) * 0.03; want.jaw = lerp(0.35, 1.02, out(t * 6)); want.tongue = 0.3 + Math.sin(t * 50) * 0.06; want.swell = 1 - t * 0.4; want.yaw += Math.sin(t * 9) * 0.05; }
        else { const k = 1 - smooth(0.2, 1, t); to(k, over, { yaw: yaw * 0.7, pitch: 0.42, jaw: 0.6, tongue: 0.3 }); want.at.y += k * 0.35; want.swell = 0.6 * k; }
        break;
      }
    }
  }

  private head(s: HeadState, h: HeadPose, b: BossPose, dt: number, time: number): void {
    const { model, now, want, seed } = s, { joint, bones } = model, axis = INDEX[s.id], skin = this.model.look, seized = s.grip.update(dt, h.electric && !h.dead);
    s.ice += (Number(h.frozen && !h.dead) - s.ice) * (1 - Math.exp(-7 * dt)); s.char += (Number(h.burning && !h.dead) - s.char) * (1 - Math.exp(-3 * dt));
    if (h.dead) {
      s.burst += dt;
      this.limp(s, b, time);
      const k = 1 - Math.exp(-(s.burst < 0.6 ? 9 : 5) * dt);
      now.at.lerp(want.at, k); now.yaw += (want.yaw - now.yaw) * k; now.pitch += (want.pitch - now.pitch) * k; now.roll += (want.roll - now.roll) * k; now.swell = 0;
    } else if (!h.frozen) {
      // Blows follow their own curve closely, everything else eases.
      const k = 1 - Math.exp(-(h.act === 'rest' ? 5 : h.phase === 'hit' ? 60 : h.phase === 'windup' ? 14 : 20) * dt);
      now.at.lerp(want.at, k);
      for (const key of ['yaw', 'pitch', 'roll', 'jaw', 'tongue', 'swell'] as const) now[key] += (want[key] - now[key]) * k;
    }
    const fit = seized * (0.45 + 0.55 * surge(time, seed)), j = (n: number) => shake(time * 22, seed + n) * fit, flinch = h.frozen ? 0 : clip(h.hurt);
    const at = this.at.copy(now.at);
    at.x += j(1) * 0.55 + Math.sin(time * 47 + seed) * flinch * 0.1; at.y += j(2) * 0.4 + seized * 0.7 + flinch * 0.22; at.z += j(3) * 0.4 - flinch * 0.4;
    this.neck(s, at, now.swell, j);

    // The head is turned against the body, whatever its neck does.
    joint.parent!.getWorldQuaternion(this.q).invert().multiply(this.model.root.quaternion);
    joint.quaternion.copy(this.q).multiply(this.r.setFromEuler(this.e.set(now.pitch - flinch * 0.16 - seized * 0.35 + j(4) * 0.3, now.yaw + j(5) * 0.35, now.roll + j(6) * 0.45 + Math.sin(seed * 5) * 0.05, 'YXZ')));
    bones.nape.quaternion.copy(joint.quaternion).invert(); bones.nape.scale.setScalar(bones.nape.userData.size as number);
    bones.jaw.rotation.x = clamp(now.jaw - 0.02 + flinch * 0.2 + Math.max(0, j(7)) * 0.5 + seized * 0.18, -0.09, 1.15) - AGAPE;
    bones.tongue.rotation.set(now.tongue * 0.6 + Math.max(0, now.jaw - 0.3) * -0.25 + j(8) * 0.3, Math.sin(time * 1.4 + seed) * 0.12 * (1 - s.ice) + j(9) * 0.4, 0);

    const bleeding = h.dead ? 1 : clip(1 - (h.health ?? 1)) * 0.72, swell = now.swell, buzz = seized * (0.4 + 0.6 * Math.abs(shake(time * 30, seed + 40)));
    skin.ice[axis] = model.look.ice.x = s.ice; skin.burn[axis] = model.look.burn.x = s.char * (0.75 + 0.25 * shake(time * 6, seed)); skin.shock[axis] = model.look.shock.x = buzz;
    skin.acid[axis] = swell * 0.5; model.look.acid.x = h.dead ? 0 : smooth(0.5, 1, swell); skin.blood[axis] = Math.max(bleeding * 0.8, 0); model.look.blood.x = bleeding; model.stumpLook.blood.x = 0.35;
  }
  private readonly at = new V();
  private readonly q = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  /** Bends a neck so that it ends at `at`. It arches up from the body, and stretches when it has to. */
  private neck(s: HeadState, at: THREE.Vector3, swell: number, j: (n: number) => number): void {
    const { bones, root } = this.model, names = [1, 2, 3].map((n) => `${s.id}${n}` as BossBone), long = names.map((n) => ARROW[n].length()), k = s.links, dead = s.burst >= 0;
    // Everything here is measured from the front feet, in the body's own directions.
    const base = root.worldToLocal(bones.chest.localToWorld(k[0].copy(REST[names[0]]).sub(REST.chest)));
    const reach = at.distanceTo(base), all = long[0] + long[1] + long[2], stretch = Math.max(1, reach / (all * 0.965)), last = 1 + (stretch - 1) * 0.25, first = 1 + ((stretch - 1) * all - (last - 1) * long[2]) / (long[0] + long[1]), slack = clip(1 - reach / all), side = NECKS[s.id][1][0] - NECKS[s.id][0][0];
    const l1 = long[0] * first, l2 = long[1] * first, l3 = long[2] * last, high = dead ? 0.3 + slack * 0.8 : 0.7 + slack * 5;
    k[1].lerpVectors(base, at, 0.33); k[1].y += high; k[1].x += side * slack * (dead ? 3 : 0.9) + (dead ? Math.sin(s.seed) * slack * 3 : 0) + j(11) * 0.5; k[1].z += 0.5 - slack * 0.8;
    k[2].lerpVectors(base, at, 0.66); k[2].y += high * 0.95; k[2].x += side * slack * 1.2 + j(12) * 0.6;
    k[3].copy(at);
    for (let n = 0; n < 8; n++) {
      pin(k[2], k[3], l3); pin(k[1], k[2], l2); pin(k[1], base, l1); pin(k[2], k[1], l2);
      if (n === 7) pin(k[3], k[2], l3);
    }
    // Turns each bone from the way it lies at rest to the way it has to point.
    const parent = this.parent.copy(bones.chest.getWorldQuaternion(this.w)).premultiply(this.inv.copy(root.quaternion).invert());
    names.forEach((n, i) => {
      const bone = bones[n], turn = new THREE.Quaternion().setFromUnitVectors(this.a.copy(ARROW[n]).normalize(), this.b.subVectors(k[i + 1], k[i]).normalize());
      bone.quaternion.copy(parent).invert().multiply(turn);
      if (i) bone.position.copy(ARROW[names[i - 1]]).multiplyScalar(first);
      // A bulge that climbs the neck, one bone after another.
      const bulge = 1 + 0.2 * Math.max(0, 1 - Math.abs(swell * 3.6 - 0.8 - i) / 1.1) + (s.burst >= 0 ? 0 : 0.012 * Math.sin(s.seed + i));
      bone.userData.bulge = bulge;
      parent.copy(turn);
    });
    names.forEach((n, i) => { const own = bones[n].userData.bulge as number, before = i ? (bones[names[i - 1]].userData.bulge as number) : 1; bones[n].scale.setScalar(own / before); });
    const { joint } = s.model;
    joint.position.copy(ARROW[names[2]]).multiplyScalar(last);
    joint.scale.setScalar(1 / (bones[names[2]].userData.bulge as number));
    const end = bones[`${s.id}4`], { nape } = s.model.bones;
    end.position.copy(joint.position); nape.userData.size = bones[names[2]].userData.bulge as number;
    bones[names[0]].updateWorldMatrix(false, true);
  }
  private readonly parent = new THREE.Quaternion();
  private readonly w = new THREE.Quaternion();
  private readonly inv = new THREE.Quaternion();
  private readonly a = new V();
  private readonly b = new V();

  /** A neck without a head: it is thrown back, lashes about, then hangs and drags along, twitching. */
  private limp(s: HeadState, b: BossPose, time: number): void {
    const { want, seed, burst } = s, rest = NECKS[s.id][3], lash = Math.exp(-burst * 1.5), hang = smooth(0.7, 2.4, burst), twitch = Math.max(0, Math.sin(time * 0.9 + seed) * Math.sin(time * 2.3 + seed) - 0.5) * 2;
    want.at.set(rest[0] + Math.sin(burst * 13 + seed) * 2.1 * lash + Math.sin(b.gait * TAU - 1.1) * 0.6 * this.going + twitch * 0.25 * Math.sin(time * 19), lerp(rest[1] + 3.2 * lash + 0.9, 1.75 + twitch * 0.35, hang) + Math.cos(burst * 11) * 0.9 * lash, rest[2] - 1.7 * lash + hang * 1.7 + Math.sin(burst * 9) * 0.6 * lash);
    want.pitch = lerp(-0.7 * lash, -0.22, hang) + twitch * 0.3; want.yaw = Math.sin(burst * 13 + seed + 0.6) * 0.5 * lash + Math.sin(b.gait * TAU - 1.5) * 0.12 * this.going; want.roll = Math.sin(burst * 8) * 0.5 * lash; want.jaw = want.swell = want.tongue = 0;
  }

  /** Upper arm and forearm to a foot at `to`, elbow out and up. `droop` tips the foot nose down. */
  private leg(S: 'L' | 'R', to: THREE.Vector3, droop: number): void {
    const { bones, root } = this.model, m = S === 'L' ? 1 : -1, arm = `arm${S}` as const, fore = `fore${S}` as const, hand = `hand${S}` as const;
    bones.chest.updateWorldMatrix(true, false);
    const top = root.worldToLocal(bones.chest.localToWorld(new V().copy(REST[arm]).sub(REST.chest))), wrist = new V(to.x, to.y + REST[hand].y, to.z + REST[hand].z);
    const u = ARROW[arm].length(), l = ARROW[fore].length(), way = wrist.clone().sub(top), d = clamp(way.length(), 1.2, (u + l) * 1.25), stretch = Math.max(1, d / ((u + l) * 0.985));
    way.normalize();
    const open = Math.acos(clamp((u * u * stretch * stretch + d * d - l * l * stretch * stretch) / (2 * u * stretch * d), -1, 1)), pole = new V(m * 1.1, 0.95, -0.75), side = pole.sub(way.clone().multiplyScalar(pole.dot(way))).normalize();
    const elbow = top.clone().addScaledVector(way, Math.cos(open) * u * stretch).addScaledVector(side, Math.sin(open) * u * stretch);
    const parent = bones.chest.getWorldQuaternion(new THREE.Quaternion()).premultiply(root.quaternion.clone().invert());
    const first = new THREE.Quaternion().setFromUnitVectors(ARROW[arm].clone().normalize(), elbow.clone().sub(top).normalize()), second = new THREE.Quaternion().setFromUnitVectors(ARROW[fore].clone().normalize(), wrist.clone().sub(elbow).normalize());
    bones[arm].quaternion.copy(parent).invert().multiply(first);
    bones[fore].quaternion.copy(first).invert().multiply(second); bones[fore].position.copy(ARROW[arm]).multiplyScalar(stretch);
    bones[hand].quaternion.copy(second).invert().multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), droop)); bones[hand].position.copy(ARROW[fore]).multiplyScalar(stretch);
  }

  /** The end: it rears on its last strength, its legs give way, and it comes down flat. All of it lies where it fell. */
  private die(age: number, time: number): void {
    const { bones } = this.model, { falls, still } = DEATH, { chest, spine, hips } = bones;
    if (!this.lying) { this.lying = true; for (const S of SIDES) this.fallFrom[S].copy(this.feet[S]); }
    const live = 1 - smooth(falls, still, age), rear = smooth(0.1, 1.3, age) * (1 - smooth(falls - 0.75, falls, age)), reel = Math.sin(age * 2.5) * 0.5 * smooth(0, 0.6, age) * (1 - smooth(falls - 0.4, falls, age));
    // Falling speeds up, and the ground stops it at once. The mass goes on quivering.
    const f = clip((age - (falls - 0.85)) / 0.85), drop = f * f, after = Math.max(0, age - falls), bounce = age > falls ? Math.sin(Math.min(1, after / 0.5) * Math.PI) * 0.22 + Math.sin(after * 17) * 0.07 * Math.exp(-after * 3.2) : 0, sigh = Math.exp(-((after - 1.5) ** 2) * 2.5) * Number(after > 0) * 0.12;
    hips.position.y += -0.55 * drop + bounce * 0.4; hips.rotation.z += 0.03 * drop;
    spine.rotation.x -= rear * 0.1; spine.position.y += bounce * 0.3;
    chest.position.y += rear * 1.7 - 0.72 * drop + bounce + sigh; chest.position.x += reel * 1.4; chest.position.z += -rear * 0.7 + drop * 0.9;
    chest.rotation.x += -rear * 0.2 + drop * 0.06; chest.rotation.z += reel * 0.14 + drop * 0.07; chest.rotation.y += reel * 0.08;
    chest.scale.multiplyScalar(1 - 0.02 * smooth(falls, still, age));
    for (const S of SIDES) {
      const m = S === 'L' ? 1 : -1, foot = this.feet[S], slip = smooth(falls - 1.1, falls + 0.1, age), paw = Math.sin(age * 5 + m) * 0.8 * (1 - smooth(falls - 1.2, falls - 0.8, age)) * smooth(0.3, 0.8, age);
      // One forefoot paws the air as it rears. Both slide out from under it.
      foot.copy(this.fallFrom[S]); foot.y = lerp(foot.y, 0, smooth(0, 0.5, age)) + Math.max(0, paw) * rear * (m > 0 ? 1.5 : 0.7);
      foot.x = lerp(foot.x, m * 6.75, slip); foot.z = lerp(foot.z, m > 0 ? 2.5 : -0.9, slip);
      this.leg(S, foot, Math.max(0, paw) * rear * 0.5 + slip * 0.1);
    }
    for (const id of HEADS) {
      const s = this.heads[id], rest = NECKS[id][3], late = falls + { top: 0.12, middle: 0.28, bottom: 0.02 }[id], d = smooth(late - 0.6, late, age), flop = Math.sin(clip((age - late) / 0.35) * Math.PI) * 0.35 * Number(age > late);
      if (s.burst < 0.7 && age < 0.7) continue;
      s.want.at.set(rest[0] * (1 + 0.04 * d) + Math.sin(time * 6 + s.seed) * 1.1 * live * (1 - d), lerp(rest[1] + 1.9 + Math.sin(time * 5 + s.seed * 2) * 0.8, 1.4, d * d) + flop, rest[2] + lerp(-0.8, 2.6 + { top: 0.3, middle: 1.1, bottom: 0 }[id], d));
      s.want.pitch = lerp(-0.4, -0.12, d); s.want.yaw = { top: 0.22, middle: -0.12, bottom: -0.3 }[id] * d; s.want.roll = { top: 0.4, middle: -0.5, bottom: 0.7 }[id] * d;
    }
    this.jolt = age > falls && after < 0.2 ? 1 : this.jolt;
  }

  /** Blows a head apart: the skull comes to pieces, and only the torn end of the neck is left. */
  burst(id: HeadId): void {
    const s = this.heads[id];
    if (s.burst >= 0) return;
    s.burst = 0;
    const { skull, stump, bones, joint } = s.model;
    joint.updateWorldMatrix(true, true);
    const middle = joint.localToWorld(new V(0, -0.2, 2.6)), r = () => this.rng() * 2 - 1;
    for (const { mesh, bone, at } of this.model.shards(id)) this.throwPiece(mesh, bones[bone], at, middle, 0.35);
    for (let i = 0; i < 16; i++) {
      const lump = new THREE.Mesh(lumps[i % 3], flesh), size = 0.14 + this.rng() ** 2 * 0.42;
      lump.scale.setScalar(size); lump.castShadow = true;
      lump.position.copy(middle).add(new V(r(), r() * 0.6, r()));
      lump.rotation.set(r() * 3, r() * 3, r() * 3);
      this.root.add(lump);
      this.pieces.push({ mesh: lump, v: new V(r() * 6 + 1.5, 3 + this.rng() * 7, r() * 6), spin: new V(r() * 8, r() * 8, r() * 8), size: size * 0.6, still: false });
    }
    skull.visible = false; stump.visible = true;
    this.jolt = 1;
  }

  private throwPiece(mesh: Shard['mesh'], bone: THREE.Bone, at: THREE.Vector3, middle: THREE.Vector3, size: number): void {
    // It starts exactly where it was on the living head.
    const rest = bone.name === 'jaw' ? 1 : 0;
    bone.updateWorldMatrix(true, false);
    const inverse = new THREE.Matrix4().makeTranslation(at.x - this.restOf(bone).x, at.y - this.restOf(bone).y, at.z - this.restOf(bone).z);
    new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, inverse).decompose(mesh.position, mesh.quaternion, mesh.scale);
    this.root.add(mesh);
    const r = () => this.rng() * 2 - 1, v = mesh.position.clone().sub(middle).normalize().multiplyScalar(4.5 + this.rng() * 4.5);
    v.y = Math.abs(v.y) * 0.8 + 3 + this.rng() * 4 + rest;
    this.pieces.push({ mesh, v, spin: new V(r() * 5, r() * 5, r() * 5), size, still: false });
  }
  private restOf(bone: THREE.Bone): THREE.Vector3 { const jaw = Object.values(this.heads).some((s) => s.model.bones.jaw === bone); return headAt(jaw ? 'jaw' : 'head'); }

  private fly(dt: number): void {
    for (const p of this.pieces) {
      if (p.still) continue;
      const { mesh, v, spin } = p;
      v.y -= 15 * dt;
      mesh.position.addScaledVector(v, dt);
      const speed = spin.length();
      if (speed > 0.01) mesh.quaternion.premultiply(this.q.setFromAxisAngle(this.a.copy(spin).divideScalar(speed), speed * dt));
      const ground = this.floor(mesh.position.x, mesh.position.z) + p.size;
      if (mesh.position.y < ground && v.y < 0) {
        mesh.position.y = ground;
        v.set(v.x * 0.45, Math.abs(v.y) > 2 ? -v.y * 0.22 : 0, v.z * 0.45); spin.multiplyScalar(0.4);
        if (v.lengthSq() < 0.2) p.still = true;
      }
    }
  }

  dispose(): void { this.model.dispose(); }
}

/** Puts `p` a set distance from `from`, in the direction it already lies. */
function pin(p: THREE.Vector3, from: THREE.Vector3, long: number): void { const d = p.distanceTo(from) || 1; p.sub(from).multiplyScalar(long / d).add(from); }

/** Every pose at rest, for tests and pictures. */
export const calm = (x = 0, z = 0): BossPose => ({
  x, z, speed: 0, charging: false, gait: 0, dead: -1,
  heads: Object.fromEntries(HEADS.map((id, i) => [id, { act: 'rest', phase: 'windup', t: 0, aim: { x: x + 16, z: z + (i - 1) * 5.6 }, frozen: false, electric: false, burning: false, hurt: 0, dead: false }])) as unknown as BossPose['heads'],
});
/** Seconds of a phase, for pictures. */
export const phaseSeconds = (act: Exclude<HeadAct, 'rest'>, phase: HeadPhase): number => ACTS[act][phase];
