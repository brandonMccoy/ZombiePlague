import * as THREE from 'three';
import { within, type Rect } from '../data/level';
import { AIR_LIGHTS, airUniforms } from './post';

/** Pictures painted by art/fx.py. They are small, so they are in the repository. */
const files = import.meta.glob<string>('../assets/fx/*.webp', { query: '?inline', import: 'default', eager: true });

export function sheet(name: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(files[`../assets/fx/${name}.webp`]);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

export const LIT = /* glsl */`
  uniform vec4 lights[${AIR_LIGHTS}], tints[${AIR_LIGHTS}];
  uniform vec3 torchAt, torchWay, torchColor;
  /** How much light reaches a speck in the air. */
  vec3 lightAt(vec3 p) {
    vec3 lit = vec3(0.035, 0.05, 0.085), to = p - torchAt;
    float far = length(to);
    lit += torchColor * smoothstep(0.86, 0.97, dot(to / far, torchWay)) / (1.0 + far * far * 0.045) * 9.0;
    for (int k = 0; k < ${AIR_LIGHTS}; k++) {
      vec3 v = p - lights[k].xyz; float e = dot(v, v), fall = 1.0 / (0.6 + e);
      if (lights[k].w > 0.5) fall *= smoothstep(0.3, 0.8, -v.y / sqrt(e + 0.0001));
      lit += tints[k].rgb * tints[k].a * fall * 5.0;
    }
    return lit;
  }`;

/** Which sheet, how many cells across it is, and how it is lit. */
export type Look = 'blast' | 'puff' | 'bits' | 'blood' | 'fire';
const SHEET: Record<Look, number> = { blast: 0, puff: 1, bits: 2, blood: 3, fire: 4 };
// Fire has no sheet. It is made of moving noise, and its cells are moments of that noise, so any start and any span will do.
// Give it `along`: it is broad at its root and frays toward that end.
/** Cells of the bits sheet. */
export const CELL = { flash: 0, star: 4, glow: 6, streak: 7, burst: 8, drops: 12, mist: 14, wave: 15 } as const;

export interface Sprite {
  look: Look; x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  /** Metres, at birth and at death. */
  size: number; end?: number;
  /** Seconds. */
  life: number;
  color?: number;
  /** Light that a puff without heat has of its own, so that dust shows even where the street is dark. */
  pale?: number;
  alpha?: number;
  /** First cell, and for films the last. */
  cell?: number; last?: number;
  /** Brightness of whatever burns or glows. */
  heat?: number;
  /** Adds light and hides nothing. */
  glows?: boolean;
  turn?: number; spin?: number;
  drag?: number; gravity?: number;
  /** Lies along this direction instead of facing the camera flat. `wide` is its width over its length. */
  along?: { x: number; y: number; z: number }; wide?: number;
  /** Follows its own flight. */
  flies?: boolean;
  /** Seconds before it shows. */
  wait?: number;
  /** Stays at full strength until this share of its life. */
  hold?: number;
}
type Live = Required<Omit<Sprite, 'along' | 'look'>> & { /** Height of the ground below it. */ ground: number; sheet: number; age: number; ax: number; ay: number; az: number; tint: THREE.Color };

const MAX = 1400;

/** Every soft thing in the air, in one draw call: flame, smoke, blood spray, sparks and glows. */
export class Sprites {
  readonly mesh: THREE.Mesh;
  /** Light that reaches everything in the air alike, for scenes with a fire larger than any lamp. */
  readonly lift = { value: new THREE.Color(0, 0, 0) };
  /** Height of the ground that whatever is added next stands on. */
  ground = 0;
  private readonly live: Live[] = [];
  private readonly place = attribute(4);
  private readonly shape = attribute(4);
  private readonly tint = attribute(4);
  private readonly film = attribute(4);
  private readonly way = attribute(3);

  constructor(scene: THREE.Scene) {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    for (const [name, a] of Object.entries({ place: this.place, shape: this.shape, tint: this.tint, film: this.film, way: this.way })) g.setAttribute(name, a);
    g.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      uniforms: { ...airUniforms, lift: this.lift, blast: { value: sheet('blast') }, puff: { value: sheet('puff') }, bits: { value: sheet('bits') } },
      vertexShader: /* glsl */`
        attribute vec4 place, shape, tint, film; attribute vec3 way;
        varying vec2 vUv; varying vec4 vTint, vFilm; varying vec3 vLit; varying float vHigh; flat varying float vAlpha;
        ${LIT}
        uniform vec3 lift;
        void main() {
          vUv = uv; vTint = tint; vFilm = film; vAlpha = shape.w;
          vec3 p = place.xyz, side, up, eye = normalize(cameraPosition - p);
          float len = length(way);
          if (len > 0.0) { side = way / len; up = normalize(cross(eye, side)); }
          else {
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), top = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            float c = cos(shape.z), s = sin(shape.z);
            side = right * c + top * s; up = top * c - right * s;
          }
          p += side * position.x * shape.x + up * position.y * shape.y;
          vHigh = p.y - tint.w;
          vLit = lightAt(place.xyz) + lift;
          gl_Position = projectionMatrix * viewMatrix * vec4(p + eye * place.w, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D blast, puff, bits;
        varying vec2 vUv; varying vec4 vTint, vFilm; varying vec3 vLit; varying float vHigh; flat varying float vAlpha;
        float hash(vec3 p) { p = fract(p * 0.3183 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
          vec2 e = vec2(0.0, 1.0);
          return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y),
            mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + 1.0), f.x), f.y), f.z);
        }
        vec2 cellAt(float i, float n) { return (vec2(mod(i, n), n - 1.0 - floor(i / n)) + clamp(vUv, 0.004, 0.996)) / n; }
        vec3 film(sampler2D map, float n) { return mix(texture2D(map, cellAt(floor(vFilm.y), n)).rgb, texture2D(map, cellAt(floor(vFilm.y) + 1.0, n)).rgb, fract(vFilm.y)); }
        void main() {
          float a; vec3 c;
          if (vFilm.x > 3.5) {
            // Tongues drawn out along the way it burns, torn by finer curls, and running toward the tip.
            float t = vFilm.y; vec2 q = vec2(vUv.x * 2.2 - t * 1.6, (vUv.y - 0.5) * 4.6);
            float curl = noise(vec3(q * 1.1, t * 0.9 + 3.0)) - 0.5;
            q += curl * vec2(0.5, 1.5);
            float n = noise(vec3(q, t)) * 0.55 + noise(vec3(q * 2.3, t * 1.7)) * 0.3 + noise(vec3(q * 5.1, t * 2.6)) * 0.15;
            float across = abs(vUv.y - 0.5) * 2.0 / mix(0.95, 0.5, vUv.x), end = abs(vUv.x - 0.42) / 0.55;
            float body = 1.0 - across * across - end * end * end;
            float d = body * 0.85 + (n - 0.5) * 1.9 - 0.12 - (1.0 - vAlpha) * 0.9;
            // Nothing may show at the rim of the square.
            d *= smoothstep(0.0, 0.12, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
            if (d < 0.01) discard;
            float h = min(d, 1.0) * vFilm.z;
            c = vec3(1.0, 0.13, 0.008) * smoothstep(0.0, 0.35, h) * 1.1 + vec3(1.0, 0.36, 0.03) * smoothstep(0.15, 0.7, h) * 1.7 + vec3(1.0, 0.66, 0.24) * smoothstep(0.55, 1.15, h) * 2.2;
            a = smoothstep(0.0, 0.3, d);
            // Flame lets most of what is behind it through.
            gl_FragColor = vec4(c * a * 0.5, a * 0.5);
            return;
          }
          if (vFilm.x < 1.5) {
            vec3 t = vFilm.x < 0.5 ? film(blast, 6.0) : film(puff, 6.0);
            // It thins out from its edges in, and no hard rim is left glowing.
            a = smoothstep(0.0, 1.0, t.b) * smoothstep(1.0 - vAlpha, 1.55 - vAlpha, t.b + 0.45 - 0.5 * length(vUv - 0.5)) * min(1.0, vAlpha * 1.6);
            float h = t.r * 1.6 * max(vFilm.z, 0.0) * smoothstep(0.25, 0.95, t.b);
            // From deep red through orange to white, as burning petrol does.
            vec3 fire = vec3(1.0, 0.16, 0.012) * h * 2.4 + vec3(1.0, 0.4, 0.06) * h * h * h * 3.2;
            c = vTint.rgb * (vLit + max(-vFilm.z, 0.0)) * (0.12 + t.g * 1.05) + fire;
          } else if (vFilm.x < 2.5) {
            vec3 t = texture2D(bits, cellAt(vFilm.y, 4.0)).rgb;
            a = t.b * vAlpha;
            c = vTint.rgb * (t.r * t.r * 2.5 + t.r * 0.6) * vFilm.z;
          } else {
            vec2 at = cellAt(vFilm.y, 4.0);
            vec3 t = texture2D(bits, at).rgb;
            a = t.b * vAlpha;
            // Thick drops bulge, and catch the light on their upper edge.
            float slope = texture2D(bits, at + vec2(-0.0012, 0.0016)).g - t.g;
            c = vTint.rgb * vLit * (0.55 + 0.7 * t.g) + vLit * smoothstep(0.02, 0.16, slope) * 0.16;
          }
          if (vFilm.w < 0.5) a *= smoothstep(0.0, 0.3, vHigh);
          if (a < 0.003) discard;
          gl_FragColor = vec4(c * a, vFilm.w > 0.5 && vFilm.w < 1.5 ? 0.0 : a);
        }`,
      transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }

  clear(): void { this.live.length = 0; (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = 0; }

  add(s: Sprite): void {
    if (this.live.length >= MAX) this.live.shift();
    this.live.push({
      vx: 0, vy: 0, vz: 0, end: s.size, color: 0xffffff, pale: 0, alpha: 1, cell: 0, last: s.cell ?? 0, heat: 0, glows: false, turn: 0, spin: 0, drag: 0, gravity: 0, wide: 1, flies: false, wait: 0, hold: 0.5,
      ...s, y: s.y + this.ground, ground: this.ground, sheet: SHEET[s.look], age: -(s.wait ?? 0), ax: s.along?.x ?? 0, ay: s.along?.y ?? 0, az: s.along?.z ?? 0, tint: new THREE.Color(s.color ?? 0xffffff),
    });
  }

  move(from: Rect, dx: number): void { for (const s of this.live) if (within(from, s.x, s.z)) s.x += dx; }

  update(dt: number): void {
    let n = 0;
    const { live } = this;
    for (let i = 0; i < live.length; i++) {
      const s = live[i];
      s.age += dt;
      if (s.age >= s.life) continue;
      live[n++] = s;
      if (s.age < 0) continue;
      const slow = Math.exp(-s.drag * dt);
      s.vx *= slow; s.vy = s.vy * slow - s.gravity * dt; s.vz *= slow;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.turn += s.spin * dt;
      // Drops and sparks end where they land.
      if (s.gravity > 0 && s.y < s.ground + 0.02) { n--; continue; }
    }
    live.length = n;
    let k = 0;
    for (const s of live) {
      if (s.age < 0) continue;
      const t = s.age / s.life, size = s.size + (s.end - s.size) * (1 - (1 - t) ** 2.2), alpha = s.alpha * Math.min(1, (1 - t) / Math.max(0.001, 1 - s.hold));
      this.place.setXYZW(k, s.x, s.y, s.z, s.glows ? 0.15 : s.sheet === 4 ? 0.4 : 0); // Flames wrap round whatever burns.
      if (s.flies) {
        const speed = Math.hypot(s.vx, s.vy, s.vz) || 1, long = size * (1 + speed * 0.16);
        this.way.setXYZ(k, s.vx / speed, s.vy / speed, s.vz / speed);
        this.shape.setXYZW(k, long, size * s.wide, 0, alpha);
      } else {
        this.way.setXYZ(k, s.ax, s.ay, s.az);
        this.shape.setXYZW(k, size, size * s.wide, s.turn, alpha);
      }
      this.tint.setXYZW(k, s.tint.r, s.tint.g, s.tint.b, s.ground);
      this.film.setXYZW(k, s.sheet, s.cell + (s.last - s.cell) * t, s.pale ? -s.pale : s.heat * (s.sheet === 2 || s.sheet === 4 ? 1 - t * 0.6 : (1 - t) ** 2.2), s.glows ? 1 : s.sheet === 3 || s.ax || s.az ? 2 : 0);
      k++;
    }
    for (const a of [this.place, this.shape, this.tint, this.film, this.way]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = k;
  }
}

function attribute(size: number): THREE.InstancedBufferAttribute {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size);
  a.setUsage(THREE.DynamicDrawUsage);
  return a;
}

const STREAKS = 2200;
/** Most floors a level can have with a roof over them. */
const ROOFS = 6;

/** Thin rain, moved by the graphics card alone. */
export class Rain {
  private readonly uniforms = { ...airUniforms, time: { value: 0 }, middle: { value: new THREE.Vector3() }, roofs: { value: Array.from({ length: ROOFS }, () => new THREE.Vector4()) } };

  constructor(scene: THREE.Scene) {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1), seed = new Float32Array(STREAKS * 4);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = STREAKS;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */`
        attribute vec4 seed; uniform float time; uniform vec3 middle; uniform vec4 roofs[${ROOFS}]; varying vec2 vAt; varying vec3 vLit;
        ${LIT}
        void main() {
          vec3 box = vec3(46.0, 9.0, 36.0), wind = vec3(1.6, -13.0 - seed.w * 3.0, 0.7);
          vec3 p = vec3(seed.xyz * box) + wind * time;
          // Wraps round the player, so the same drops are always near.
          p.xz = mod(p.xz - middle.xz + box.xz * 0.5, box.xz) + middle.xz - box.xz * 0.5;
          p.y = mod(p.y, box.y) + middle.y;
          float dry = 0.0;
          for (int i = 0; i < ${ROOFS}; i++) if (p.x > roofs[i].x && p.x < roofs[i].z && p.z > roofs[i].y && p.z < roofs[i].w) dry = 1.0;
          vec3 way = normalize(wind), side = normalize(cross(cameraPosition - p, way));
          vLit = lightAt(p);
          vAt = position.xy + 0.5;
          p += way * position.y * (0.42 + seed.w * 0.25) + side * position.x * 0.013;
          gl_Position = dry > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying vec2 vAt; varying vec3 vLit; void main() { float a = sin(vAt.x * 3.14) * sin(vAt.y * 3.14) * 0.3; gl_FragColor = vec4(min(vLit, 2.5) * a * vec3(0.85, 0.95, 1.1), 0.0); }',
      transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    scene.add(mesh);
  }

  /** Keeps the rain off these floors. */
  shelter(roofs: readonly Rect[]): void {
    this.uniforms.roofs.value.forEach((v, i) => { const r = roofs[i]; if (r) v.set(r.x0, r.z0, r.x1, r.z1); else v.set(0, 0, 0, 0); });
  }

  update(time: number, x: number, y: number, z: number): void {
    this.uniforms.time.value = time % 1000;
    this.uniforms.middle.value.set(x, y, z);
  }
}
