import * as THREE from 'three';

/** Lights the damp air can catch: lamps first, then fires, then whatever flashes. */
export const AIR_LIGHTS = 10;
export interface AirLight { x: number; y: number; z: number; color: THREE.Color; power: number; /** Lamps shine down in a cone, the rest all round. */ cone: boolean }

/** Lights that fall on smoke, blood and rain. The mist reads the same ones. */
export const airUniforms = {
  lights: { value: Array.from({ length: AIR_LIGHTS }, () => new THREE.Vector4()) },
  tints: { value: Array.from({ length: AIR_LIGHTS }, () => new THREE.Vector4()) },
  torchAt: { value: new THREE.Vector3() }, torchWay: { value: new THREE.Vector3() }, torchColor: { value: new THREE.Color() },
};

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const COMMON = /* glsl */`
  varying vec2 vUv;
  uniform highp sampler2D depth;
  uniform mat4 unproject, viewProjection;
  uniform vec3 eye;
  uniform float time, ground;
  vec3 worldAt(vec2 uv, float d) { vec4 p = unproject * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** Red, green and blue: light scattered by the air on its way to the camera. Alpha: how open each spot is to the sky. */
const AIR = /* glsl */`
  ${COMMON}
  uniform highp sampler2DShadow torchMap;
  uniform mat4 torchMatrix;
  uniform vec3 torchAt, torchWay, torchColor;
  uniform vec4 lights[${AIR_LIGHTS}], tints[${AIR_LIGHTS}];
  uniform sampler2D cloud;
  uniform vec2 size;
  uniform float scale;

  float openness(vec3 p, vec3 n, float turn) {
    float shut = 0.0;
    // A near ring for creases and contact, a far one for the gloom beside walls and under cars.
    for (int i = 0; i < 12; i++) {
      float far = i < 5 ? 0.28 : 1.25, k = (float(i) + turn) * 2.39996, z = (float(i) + 0.5) / 12.0, s = sqrt(1.0 - z * z);
      vec3 way = vec3(cos(k) * s, sin(k) * s, z), up = abs(n.y) < 0.99 ? vec3(0, 1, 0) : vec3(1, 0, 0), t = normalize(cross(up, n));
      vec3 q = p + n * 0.02 + (t * way.x + cross(n, t) * way.y + n * way.z) * far * (0.25 + 0.75 * fract(float(i) * 0.618 + turn));
      vec4 c = viewProjection * vec4(q, 1.0);
      vec2 uv = c.xy / c.w * 0.5 + 0.5;
      vec3 there = worldAt(uv, texture2D(depth, uv).r);
      float ahead = distance(eye, q) - distance(eye, there);
      shut += step(0.012, ahead) * smoothstep(far * 2.4, far * 0.6, ahead);
    }
    return 1.0 - shut / 12.0;
  }

  void main() {
    float d = texture2D(depth, vUv).r, turn = grain(gl_FragCoord.xy);
    vec3 p = worldAt(vUv, d);
    vec2 px = 1.0 / size;
    // The nearer neighbour on each side keeps edges from bending the surface.
    vec3 l = worldAt(vUv - vec2(px.x, 0), texture2D(depth, vUv - vec2(px.x, 0)).r), r = worldAt(vUv + vec2(px.x, 0), texture2D(depth, vUv + vec2(px.x, 0)).r);
    vec3 b = worldAt(vUv - vec2(0, px.y), texture2D(depth, vUv - vec2(0, px.y)).r), t = worldAt(vUv + vec2(0, px.y), texture2D(depth, vUv + vec2(0, px.y)).r);
    vec3 dx = distance(l, p) < distance(r, p) ? p - l : r - p, dy = distance(b, p) < distance(t, p) ? p - b : t - p;
    vec3 n = normalize(cross(dx, dy));
    float open = d < 1.0 ? openness(p, n, turn) : 1.0;

    // Only the first metres above the street hold any mist worth lighting.
    vec3 way = normalize(p - eye);
    float full = distance(p, eye), start = max(0.0, (6.2 + ground - eye.y) / min(way.y, -0.05)), span = max(0.0, min(full, start + 24.0) - start);
    vec3 sum = vec3(0.0);
    const int STEPS = 14;
    float len = span / float(STEPS);
    for (int i = 0; i < STEPS; i++) {
      vec3 q = eye + way * (start + (float(i) + turn) * len);
      float mist = 0.35 + 1.1 * texture2D(cloud, q.xz * 0.045 + vec2(time * 0.012, q.y * 0.05)).r * texture2D(cloud, q.xz * 0.13 - vec2(time * 0.02, q.y * 0.11 + time * 0.008)).r * 2.6;
      mist *= exp(-max(q.y - ground, 0.0) * 0.33);
      vec3 lit = vec3(0.0004, 0.00055, 0.0008);
      vec3 to = q - torchAt; float far = length(to), on = dot(to / far, torchWay);
      if (on > 0.8) {
        vec4 s = torchMatrix * vec4(q, 1.0); s.xyz /= s.w;
        float beam = smoothstep(0.865, 0.985, on) / (1.0 + far * far * 0.045) * smoothstep(0.2, 1.4, far);
        lit += torchColor * 0.1 * beam * (far > 1.5 ? texture(torchMap, vec3(s.xy, s.z - 0.002)) : 1.0);
      }
      for (int k = 0; k < ${AIR_LIGHTS}; k++) {
        if (tints[k].a <= 0.0) continue;
        vec3 v = q - lights[k].xyz; float e = dot(v, v), fall = 1.0 / (0.35 + e);
        if (lights[k].w > 0.5) fall *= smoothstep(0.42, 0.93, -v.y / sqrt(e + 0.0001));
        lit += tints[k].rgb * tints[k].a * 0.34 * fall;
      }
      sum += lit * mist * len;
    }
    gl_FragColor = vec4(sum * scale, open);
  }`;

/** Averages the 4 x 4 pattern of noise away, without mixing near things with far ones. */
const SMOOTH = /* glsl */`
  ${COMMON}
  uniform sampler2D map; uniform vec2 size;
  float away(vec2 uv) { return distance(eye, worldAt(uv, texture2D(depth, uv).r)); }
  void main() {
    float here = away(vUv), total = 0.0; vec4 sum = vec4(0.0);
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      vec2 uv = vUv + (vec2(x, y) + 0.5) / size;
      float w = 1.0 / (0.04 + abs(away(uv) - here));
      sum += texture2D(map, uv) * w; total += w;
    }
    gl_FragColor = sum / total;
  }`;

/** What wet ground reflects, found by following the bounced view across the picture. The ground leaves its wetness in alpha. */
const MIRROR = /* glsl */`
  ${COMMON}
  uniform sampler2D map; uniform sampler2D cloud;
  void main() {
    float d = texture2D(depth, vUv).r, wet = 1.0 - clamp(texture2D(map, vUv).a, 0.0, 1.0);
    gl_FragColor = vec4(0.0);
    if (wet < 0.02 || d >= 1.0) return;
    vec3 p = worldAt(vUv, d), way = normalize(p - eye);
    vec2 ripple = (texture2D(cloud, p.xz * 0.6 + time * 0.03).rg + texture2D(cloud, p.zx * 0.9 - time * 0.04).gr - 1.0) * 0.05;
    vec3 n = normalize(vec3(ripple.x, 1.0, ripple.y)), r = reflect(way, n);
    float stride = 0.16, at = stride * (0.3 + grain(gl_FragCoord.xy));
    for (int i = 0; i < 22; i++) {
      vec3 q = p + r * at; vec4 c = viewProjection * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
      vec3 there = worldAt(uv, texture2D(depth, uv).r);
      float behind = distance(eye, q) - distance(eye, there);
      if (behind > 0.0 && behind < 0.5 + at * 0.35 && there.y > (ground > 0.2 ? p.y : 0.0) + 0.06) {
        float edge = smoothstep(0.0, 0.06, uv.x) * smoothstep(1.0, 0.94, uv.x) * smoothstep(1.0, 0.92, uv.y);
        gl_FragColor = vec4(min(texture2D(map, uv).rgb, 3.0) * edge * smoothstep(9.0, 4.0, at), 1.0);
        return;
      }
      stride *= 1.13; at += stride;
    }
  }`;

const DOWN = /* glsl */`
  varying vec2 vUv; uniform sampler2D map; uniform vec2 px; uniform float first;
  vec3 tap(vec2 o) { return max(min(texture2D(map, vUv + o * px).rgb, 40.0), 0.0); }
  /** One bright speck must not flicker across half the screen. */
  vec3 calm(vec3 c) { return c / (1.0 + first * max(c.r, max(c.g, c.b)) * 0.35); }
  void main() {
    vec3 c = calm(tap(vec2(0))) * 0.25 + (calm(tap(vec2(-1, -1))) + calm(tap(vec2(1, -1))) + calm(tap(vec2(-1, 1))) + calm(tap(vec2(1, 1)))) * 0.125
      + (calm(tap(vec2(-2, 0))) + calm(tap(vec2(2, 0))) + calm(tap(vec2(0, -2))) + calm(tap(vec2(0, 2)))) * 0.0625;
    if (first > 0.5) { float b = max(c.r, max(c.g, c.b)); c *= smoothstep(0.25, 1.6, b); }
    gl_FragColor = vec4(c, 1.0);
  }`;
const UP = /* glsl */`
  varying vec2 vUv; uniform sampler2D map, below; uniform vec2 px; uniform float spread;
  void main() {
    vec3 c = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(below, vUv + vec2(x, y) * px).rgb * float((2 - abs(x)) * (2 - abs(y)));
    gl_FragColor = vec4(texture2D(map, vUv).rgb + c / 16.0 * spread, 1.0);
  }`;

/** Develops the picture: air, reflections, lens glow, film curve, colour grade, vignette and grain. */
const DEVELOP = /* glsl */`
  ${COMMON}
  uniform sampler2D map, air, mirror, bloom, was, spots; uniform vec2 size; uniform vec4 ramp; uniform vec2 rows; uniform float exposure, hurt, slow, beyond, cut;
  // The film curve three.js calls AgX, with a little more punch.
  vec3 curve(vec3 x) { vec3 a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + 0.4298 * a + 0.1191 * x - 0.00232; }
  vec3 film(vec3 c) {
    const mat3 into = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
    const mat3 back = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
    c = into * max(c, 1e-6);
    c = curve(clamp((log2(c) + 12.47393) / 16.5, 0.0, 1.0));
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = pow(max(c, 0.0), vec3(1.42)); c = l + (c - l) * 1.22;
    return max(back * c, 0.0);
  }
  vec3 light(vec2 uv) { return max(texture2D(map, uv).rgb, 0.0); }
  // One picture of the two floors a ramp joins, cut across it: the upper floor north of the cut, the lower one south of it, in shadow
  // where the upper one begins. Here is what this view shows and there the other one, both measured from the middle of the ramp.
  vec3 join(vec3 c, vec3 other, vec3 here, vec3 there) {
    vec3 at = eye - vec3(ramp.x, 0.0, ramp.y);
    // Only this view shows who and what is on the ramp.
    if (abs(here.x) < ramp.z && abs(here.z) < ramp.w && distance(at, here) < distance(at, there) + 0.12) return c;
    bool up = beyond > 0.0;
    float south = (up ? there.z : here.z) - cut;
    vec3 seen = (up ? c : other) * smoothstep(-1.0, 2.2, south) + (up ? other : c) * smoothstep(1.0, -1.8, south);
    // The street and the ramp are the same in both but for the lamps that reach them.
    vec3 alike = mix(up ? c : other, up ? other : c, smoothstep(1.0, -1.0, south));
    return mix(alike, seen, smoothstep(0.12, 0.5, distance(here, there)));
  }
  void main() {
    vec2 off = vUv - 0.5, px = 1.0 / size; float rim = dot(off, off);
    // Lenses split colours slightly toward the corners.
    vec2 split = off * rim * 0.006;
    vec3 c = vec3(light(vUv - split).r, light(vUv).g, light(vUv + split).b);
    // Brings back the edge that smoothing takes away.
    vec3 around = (light(vUv + vec2(px.x, 0)) + light(vUv - vec2(px.x, 0)) + light(vUv + vec2(0, px.y)) + light(vUv - vec2(0, px.y))) * 0.25;
    c = max(c + clamp((c - around) * 0.35, -c * 0.4, c * 0.35 + 0.01), 0.0);
    vec4 mist = texture2D(air, vUv), seen = vec4(0.0);
    // Water is never quite still, so what it mirrors is soft.
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) seen += texture2D(mirror, vUv + vec2(x, y) * px * 2.0) / 9.0;
    float wet = 1.0 - clamp(texture2D(map, vUv).a, 0.0, 1.0);
    c += seen.rgb * wet * 0.42;
    // Strong light reaches into corners that skylight does not.
    float open = mix(pow(mist.a, 1.7), 1.0, smoothstep(0.15, 1.6, dot(c, vec3(0.333))) * 0.75);
    c = c * open * exp(-mist.rgb * 0.25) + mist.rgb;
    c += texture2D(bloom, vUv).rgb * 0.085;
    c = film(c * exposure);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Cold shadows, warm highlights.
    c = mix(c, c * vec3(0.93, 1.0, 1.05), (1.0 - smoothstep(0.0, 0.35, l)) * 0.7);
    c = mix(c, c * vec3(1.05, 1.0, 0.92), smoothstep(0.3, 0.9, l) * 0.6);
    c *= 1.0 - smoothstep(0.1, 0.62, rim) * 0.62;
    c = mix(c, vec3(l) * vec3(0.62, 0.05, 0.03) + vec3(0.03, 0.0, 0.0), hurt * smoothstep(0.06, 0.5, rim) * 0.8);
    // Slow motion drains the colour and leaves the middle bright.
    c = mix(c, mix(vec3(l), c, 0.35) * vec3(0.8, 0.98, 1.2) * (1.08 - smoothstep(0.04, 0.5, rim) * 0.55), slow * 0.8);
    float noise = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c += noise * (0.022 * (1.0 - l) + 0.006);
    // Already in display space: AgX ends there once raised back to linear and encoded.
    c = clamp(c, 0.0, 1.0);
    if (beyond != 0.0 && vUv.y > rows.x && vUv.y < rows.y) c = join(c, texture2D(was, vUv).rgb, worldAt(vUv, texture2D(depth, vUv).r) - vec3(ramp.x, 0.0, ramp.y), texture2D(spots, vUv).xyz);
    gl_FragColor = vec4(c, 1.0);
  }`;

/** Where each spot of the picture is, measured from the middle of the ramp. */
const SPOTS = /* glsl */`
  ${COMMON}
  uniform vec4 ramp;
  void main() { gl_FragColor = vec4(worldAt(vUv, texture2D(depth, vUv).r) - vec3(ramp.x, 0.0, ramp.y), 1.0); }`;

/** The two floors a ramp joins, seen at once. The floor the player is on is drawn last, over a picture of the other. */
export interface Join {
  /** 1 when the other floor is the upper one, -1 when it is the lower one. */
  beyond: number;
  /** Middle of the ramp on this floor, and half its size inside its walls. */
  x: number; z: number; w: number; d: number;
  /** Where the lower floor gives way to the upper one, metres south of the middle. */
  cut: number;
  /** Which rows of the picture show the other floor, from 0 at the bottom to 1 at the top. */
  from: number; to: number;
}
const LEVELS = 6;

/** Draws the scene in high dynamic range and develops it into the picture on screen. */
export class Post {
  /** 0 to 1, how badly the picture reacts to a wound. */
  hurt = 0;
  /** 0 to 1, how much of slow motion shows. */
  slow = 0;
  exposure = 2.7;
  /** Height of the floor in view, where the mist lies. */
  ground = 0;
  /** Where the finished picture goes, if not straight onto the page. */
  out: THREE.WebGLRenderTarget | null = null;
  /** Softens and smears the scene before it is developed, in films. */
  lens: { expose(scene: THREE.WebGLRenderTarget, camera: THREE.Camera, unproject: THREE.Matrix4, viewProjection: THREE.Matrix4, draw: (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => void): THREE.WebGLRenderTarget } | null = null;
  readonly lights: AirLight[] = Array.from({ length: AIR_LIGHTS }, () => ({ x: 0, y: 0, z: 0, color: new THREE.Color(), power: 0, cone: false }));
  private readonly scene: THREE.WebGLRenderTarget;
  private readonly rough: THREE.WebGLRenderTarget;
  private readonly air: THREE.WebGLRenderTarget;
  /** The other floor of a ramp, and where each spot of it is. */
  private readonly was = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private readonly spots = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly mirror: THREE.WebGLRenderTarget;
  private readonly down: THREE.WebGLRenderTarget[] = [];
  private readonly up: THREE.WebGLRenderTarget[] = [];
  private readonly shared = {
    depth: { value: null as THREE.Texture | null }, unproject: { value: new THREE.Matrix4() }, viewProjection: { value: new THREE.Matrix4() },
    eye: { value: new THREE.Vector3() }, ground: { value: 0 }, time: { value: 0 }, cloud: { value: clouds() },
  };
  private readonly passes: Record<'air' | 'smooth' | 'mirror' | 'down' | 'up' | 'develop' | 'spots', THREE.ShaderMaterial>;
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly torch: THREE.SpotLight) {
    const target = (depth = false, samples = 0) => {
      const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      if (depth) { t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); }
      return t;
    };
    this.scene = target(true, 4);
    this.rough = target(); this.air = target(); this.mirror = target();
    for (let i = 0; i < LEVELS; i++) { this.down.push(target()); this.up.push(target()); }
    this.shared.depth.value = this.scene.depthTexture;
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { ...this.shared, ...uniforms }, depthTest: false, depthWrite: false, toneMapped: false });
    const u = <T>(value: T) => ({ value }), tex = () => u<THREE.Texture | null>(null);
    this.passes = {
      air: pass(AIR, {
        torchMap: tex(), torchMatrix: u(torch.shadow.matrix), ...airUniforms, size: u(new THREE.Vector2()), scale: u(1),
      }),
      smooth: pass(SMOOTH, { map: tex(), size: u(new THREE.Vector2()) }),
      mirror: pass(MIRROR, { map: tex() }),
      down: pass(DOWN, { map: tex(), px: u(new THREE.Vector2()), first: u(0) }),
      up: pass(UP, { map: tex(), below: tex(), px: u(new THREE.Vector2()), spread: u(1) }),
      develop: pass(DEVELOP, { map: tex(), air: tex(), mirror: tex(), bloom: tex(), size: u(new THREE.Vector2()), exposure: u(1), hurt: u(0), slow: u(0), was: tex(), spots: tex(), ramp: u(new THREE.Vector4()), beyond: u(0), rows: u(new THREE.Vector2()), cut: u(0) }),
      spots: pass(SPOTS, { ramp: u(new THREE.Vector4()) }),
    };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.passes.air);
    this.quad.frustumCulled = false;
  }

  /** Size of the picture in real pixels. */
  resize(w: number, h: number): void {
    const half = [Math.ceil(w / 2), Math.ceil(h / 2)] as const;
    this.scene.setSize(w, h);
    for (const t of [this.rough, this.air, this.mirror]) t.setSize(...half);
    for (let i = 0; i < LEVELS; i++) for (const list of [this.down, this.up]) list[i].setSize(Math.max(2, half[0] >> i), Math.max(2, half[1] >> i));
  }

  /** What to compile materials against, so none is compiled again on the first frame. */
  get target(): THREE.WebGLRenderTarget { return this.scene; }

  private draw(pass: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, set: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(set)) pass.uniforms[name].value = value;
    this.quad.material = pass;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad, this.flat);
  }

  /** Asks for the shaders of every pass, so that the driver builds them next to those of the scene. */
  ask(): void {
    const all = Object.values(this.passes).map((pass) => new THREE.Mesh(this.quad.geometry, pass));
    this.renderer.setRenderTarget(this.air);
    for (const o of all) this.renderer.compile(o, this.flat);
    // The last one is also drawn onto the page itself, which takes a shader of its own.
    this.renderer.setRenderTarget(null);
    this.renderer.compile(all.find((o) => o.material === this.passes.develop)!, this.flat);
  }

  /** Gets ready to draw a ramp's other floor, which would otherwise hold up the first step onto one. */
  warmUp(): void {
    const { develop, spots } = this.passes;
    this.draw(develop, this.was, { beyond: 0 });
    this.draw(spots, this.spots, {});
  }

  /** `aside` keeps the picture of a ramp's other floor for the next one, instead of showing it. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number, join?: Join, aside = false): void {
    const { renderer, shared, passes, torch } = this;
    const a = passes.air.uniforms;
    airUniforms.torchAt.value.copy(torch.position);
    airUniforms.torchWay.value.copy(torch.target.position).sub(torch.position).normalize();
    airUniforms.torchColor.value.copy(torch.color).multiplyScalar(torch.intensity * 0.00095);
    this.lights.forEach((l, i) => { a.lights.value[i].set(l.x, l.y, l.z, Number(l.cone)); a.tints.value[i].set(l.color.r, l.color.g, l.color.b, l.power); });
    if (aside) for (const t of [this.was, this.spots]) t.setSize(this.scene.width, this.scene.height);
    // Only the rows that will be seen are drawn. The rest keep the last picture, whose glow is close enough.
    for (const t of [this.scene, this.rough, this.was, this.spots]) {
      t.scissorTest = aside;
      if (aside) t.scissor.set(0, Math.floor(join!.from * t.height), t.width, Math.ceil((join!.to - join!.from) * t.height));
    }
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    shared.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    shared.unproject.value.copy(shared.viewProjection.value).invert();
    shared.eye.value.setFromMatrixPosition(camera.matrixWorld);
    shared.time.value = time;
    shared.ground.value = this.ground;

    const seen = this.lens?.expose(this.scene, camera, shared.unproject.value, shared.viewProjection.value, (m, to) => this.draw(m, to, {})) ?? this.scene;

    const half = a.size.value.set(this.air.width, this.air.height);
    // The shadow matrix maps straight to the map's own coordinates.
    this.draw(passes.air, this.rough, { torchMap: torch.shadow.map?.depthTexture ?? null });
    this.draw(passes.smooth, this.air, { map: this.rough.texture, size: half });
    this.draw(passes.mirror, this.mirror, { map: seen.texture });

    let from = seen;
    this.down.forEach((to, i) => {
      passes.down.uniforms.px.value.set(1 / from.width, 1 / from.height);
      this.draw(passes.down, to, { map: from.texture, first: Number(i === 0) });
      from = to;
    });
    for (let i = LEVELS - 2; i >= 0; i--) {
      passes.up.uniforms.px.value.set(1 / from.width, 1 / from.height);
      this.draw(passes.up, this.up[i], { map: this.down[i].texture, below: from.texture, spread: 1.15 });
      from = this.up[i];
    }
    passes.develop.uniforms.size.value.set(this.scene.width, this.scene.height);
    if (join) for (const p of [passes.develop, passes.spots]) p.uniforms.ramp.value.set(join.x, join.z, join.w, join.d);
    if (aside) this.draw(passes.spots, this.spots, {});
    const both = join && !aside;
    if (both) passes.develop.uniforms.rows.value.set(join.from, join.to);
    this.draw(passes.develop, aside ? this.was : this.out, { map: seen.texture, air: this.air.texture, mirror: this.mirror.texture, bloom: from.texture, exposure: this.exposure, hurt: this.hurt, slow: this.slow, was: both ? this.was.texture : null, spots: both ? this.spots.texture : null, beyond: both ? join.beyond : 0, cut: join?.cut ?? 0 });
  }
}

/** Soft tiling noise in two channels. */
export function clouds(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (const channel of [0, 1, 2]) {
    const sum = new Float32Array(size * size);
    for (let cells = 4, gain = 1; cells <= 64; cells *= 2, gain *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, rnd), at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const x = (i / size) * cells, y = (j / size) * cells, X = Math.floor(x), Y = Math.floor(y), s = (t: number) => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y);
        sum[j * size + i] += gain * ((at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v);
      }
    }
    const lo = Math.min(...sum), hi = Math.max(...sum);
    sum.forEach((v, i) => { data[i * 4 + channel] = (255 * (v - lo)) / (hi - lo); data[i * 4 + 3] = 255; });
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
