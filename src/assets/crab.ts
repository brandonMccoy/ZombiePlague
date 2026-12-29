import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The river crab, built here. All of it is one mesh, so that a swarm costs little: the shader walks its legs and works its claws. It faces +z and its feet are at 0. */
export interface CrabMoves { /** Turns of its walk. */ walk: { value: number }; /** How far its legs swing, 0 to 1. */ going: { value: number }; /** How far its claws are open and up, 0 to 1. */ claws: { value: number }; /** How far its legs are folded in, 0 to 1. */ curl: { value: number }; /** How brightly it flashes when hit. */ hurt: { value: number } }

const SHELL = 0x5a3320, DARK = 0x2a1c18, PALE = 0x9a8468, ROT = 0x55602e, GORE = 0x5a0f0b, TIP = 0x1a1210;
const c1 = new THREE.Color(), c2 = new THREE.Color();
/** `part` is 0 for the body, 1 for a leg from its hip, 2 for a claw from its shoulder, 3 for the finger of a claw that moves. */
function piece(g: THREE.BufferGeometry, color: number, part = 0, pivot = new THREE.Vector3(), share = 0, spots = 0.25, other = DARK): THREE.BufferGeometry {
  g.deleteAttribute('uv'); g.computeVertexNormals(); const o = g.index ? g.toNonIndexed() : g;
  const n = o.getAttribute('position').count, at = o.getAttribute('position'), col = new Float32Array(n * 3), own = new Float32Array(n * 4), beat = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.sin(at.getX(i) * 61 + at.getZ(i) * 47) * Math.sin(at.getY(i) * 83 + at.getX(i) * 29) * 0.5 + 0.5; c1.set(color).lerp(c2.set(other), k * spots).multiplyScalar(0.8 + 0.4 * Math.abs(Math.sin(at.getX(i) * 911 + at.getY(i) * 577 + at.getZ(i) * 733))); col.set([c1.r, c1.g, c1.b], i * 3);
    own.set([pivot.x, pivot.y, pivot.z, part], i * 4); beat[i] = share;
  }
  o.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.setAttribute('aPivot', new THREE.BufferAttribute(own, 4)); o.setAttribute('aBeat', new THREE.BufferAttribute(beat, 1));
  return o;
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A limb between two places, thicker in the middle than at its joints. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides = 6): THREE.BufferGeometry {
  const long = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, long, sides, 3), at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) { const t = at.getY(i) / long + 0.5, k = 1 + Math.sin(t * Math.PI) * 0.28; at.setX(i, at.getX(i) * k * 0.72); at.setZ(i, at.getZ(i) * k); }
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), b.clone().sub(a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

function build(seed: number): THREE.BufferGeometry {
  let s = seed * 9301 + 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, all: THREE.BufferGeometry[] = [];
  // The shell: wide, flat, humped, with saw teeth along its front edge, and rot eating into it.
  const top = new THREE.SphereGeometry(1, 30, 14), at = top.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    let x = at.getX(i), y = at.getY(i), z = at.getZ(i); const a = Math.atan2(x, z), rim = 1 - Math.abs(y), tooth = Math.abs(a) < 1.75 ? Math.max(0, Math.sin(a * 17)) * 0.10 * rim ** 6 : 0, lump = 0.05 * Math.sin(x * 7 + seed) * Math.sin(z * 8) * Math.max(0, y);
    const wide = 1 + tooth - (z < 0 ? 0.16 * -z : 0) + lump; at.setXYZ(i, x * 0.225 * wide, (y > 0 ? y * 0.085 * (1 + lump * 3) : y * 0.06) + 0.155, z * 0.155 * wide);
  }
  all.push(piece(top, SHELL, 0, undefined, 0, 0.85, seed % 2 ? ROT : DARK));
  for (let i = 0; i < 9; i++) { const a = rnd() * 6.3, d = 0.3 + rnd() * 0.5, x = Math.sin(a) * d, z = Math.cos(a) * d, r = 0.008 + rnd() * 0.013; all.push(piece(new THREE.CylinderGeometry(r * 0.5, r, r * 1.1, 6).translate(x * 0.225, 0.155 + 0.085 * Math.sqrt(1 - d * d) + r * 0.3, z * 0.155), PALE, 0, undefined, 0, 0.5)); }
  // A hole in it, and what is in there.
  const hx = (rnd() - 0.5) * 0.18, hz = -0.03 - rnd() * 0.05; all.push(piece(new THREE.SphereGeometry(0.036, 9, 6).scale(1.2, 0.5, 1).translate(hx, 0.226, hz), GORE, 0, undefined, 0, 0.7, TIP));
  // The mouth, and eyes on stalks.
  all.push(piece(new THREE.BoxGeometry(0.08, 0.045, 0.03).translate(0, 0.138, 0.142), PALE, 0, undefined, 0, 0.6, GORE));
  for (const m of [-1, 1]) { all.push(piece(limb(v(m * 0.045, 0.165, 0.135), v(m * 0.058, 0.212, 0.158), 0.009, 0.007), DARK)); all.push(piece(new THREE.SphereGeometry(0.0145, 8, 6).translate(m * 0.059, 0.218, 0.161), 0xc9c4a0, 0, undefined, 0, 0)); }
  for (const m of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = 0.45 + i * 0.52, hip = v(m * Math.sin(a) * 0.19, 0.135, Math.cos(a) * 0.115), out = v(m * Math.sin(a), 0, Math.cos(a) * 0.95), long = 0.92 + 0.12 * Math.sin(i * 1.4), knee = hip.clone().addScaledVector(out, 0.135 * long).setY(0.235), shin = hip.clone().addScaledVector(out, 0.235 * long).setY(0.12), toe = hip.clone().addScaledVector(out, 0.285 * long).setY(0.002), beat = ((i % 2) * 0.5 + (m > 0 ? 0 : 0.5) + i * 0.06) % 1;
      all.push(piece(limb(hip, knee, 0.021, 0.018), SHELL, 1, hip, beat), piece(limb(knee, shin, 0.017, 0.013), SHELL, 1, hip, beat), piece(limb(shin, toe, 0.012, 0.002), TIP, 1, hip, beat));
    }
    // One claw is far bigger than the other.
    const big = m === (seed % 2 ? 1 : -1) ? 1.35 : 0.95, sh = v(m * 0.135, 0.145, 0.095), el = v(m * 0.235, 0.185, 0.165), wr = v(m * 0.205, 0.17, 0.25), hand = v(m * 0.13, 0.165, 0.25 + 0.115 * big), way = hand.clone().sub(wr).normalize(), side = v(way.z, 0, -way.x);
    all.push(piece(limb(sh, el, 0.024, 0.028), SHELL, 2, sh, m), piece(limb(el, wr, 0.028, 0.03), SHELL, 2, sh, m), piece(new THREE.SphereGeometry(1, 12, 8).scale(0.043 * big, 0.034 * big, 0.068 * big).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), way)).translate(wr.x + way.x * 0.05 * big, wr.y, wr.z + way.z * 0.05 * big), SHELL, 2, sh, m, 0.6, GORE));
    for (const [q, part] of [[1, 2], [-1, 3]] as const) {
      const from = wr.clone().addScaledVector(way, 0.095 * big).addScaledVector(side, q * 0.022 * big), mid = from.clone().addScaledVector(way, 0.05 * big).addScaledVector(side, q * 0.016 * big), tip = from.clone().addScaledVector(way, 0.105 * big).addScaledVector(side, -q * 0.016 * big);
      all.push(piece(limb(from, mid, 0.017 * big, 0.013 * big), PALE, part, sh, m, 0.5, GORE), piece(limb(mid, tip, 0.013 * big, 0.002), TIP, part, sh, m));
    }
  }
  return mergeGeometries(all)!;
}
const shapes: THREE.BufferGeometry[] = [];

export class Crab {
  readonly root = new THREE.Group();
  readonly turned = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  readonly moves: CrabMoves = { walk: { value: 0 }, going: { value: 0 }, claws: { value: 0 }, curl: { value: 0 }, hurt: { value: 0 } };
  constructor(rng: () => number) {
    const i = Math.floor(rng() * 4), { moves } = this; shapes[i] ??= build(i + 1);
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05, envMapIntensity: 1.4 });
    this.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uWalk: moves.walk, uGoing: moves.going, uClaws: moves.claws, uCurl: moves.curl, uHurt: moves.hurt });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aPivot; attribute float aBeat; uniform float uWalk, uGoing, uClaws, uCurl;
        vec3 about(vec3 p, vec3 axis, float a) { return p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1. - cos(a)); }
        vec3 crab(vec3 p) {
          vec3 out3 = normalize(vec3(aPivot.x, 0., aPivot.z) + vec3(1e-5)), side = vec3(out3.z, 0., -out3.x);
          if (aPivot.w == 1.) { float t = fract(uWalk + aBeat), swing = t < .6 ? .5 - t / .6 : (t - .6) / .4 - .5, up = t < .6 ? 0. : sin((t - .6) / .4 * 3.1416);
            p = about(p, side, -uGoing * (up * .55 + swing * .22) + uCurl * 1.5); return about(p, vec3(0., 1., 0.), uGoing * swing * .62); }
          p = about(p, vec3(1., 0., 0.), -uClaws * .75 + uCurl * .7); return about(p, vec3(0., 1., 0.), aBeat * uClaws * .45);
        }`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; if (aPivot.w > 0.) objectNormal = crab(normal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = position; if (aPivot.w > 0.) { vec3 q = position - aPivot.xyz; if (aPivot.w == 3.) q.x += aBeat * uClaws * .028 * smoothstep(.17, .28, q.z); transformed = aPivot.xyz + crab(q); }');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHurt;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.9, .5, .35) * uHurt;');
    };
    this.material.customProgramCacheKey = () => 'crab';
    const mesh = new THREE.Mesh(shapes[i], this.material); mesh.castShadow = mesh.receiveShadow = true; this.turned.add(mesh); this.root.add(this.turned);
  }
}
