import * as THREE from 'three';

/** What a real lens and shutter would do to the picture: whatever is out of focus goes soft, and whatever the camera sweeps past smears. */
const SHADER = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D map; uniform highp sampler2D depth; uniform mat4 unproject, before; uniform vec3 eye; uniform vec2 size; uniform float focus, open, shutter, turn;
  float away(vec2 uv) { float d = texture2D(depth, uv).r; if (d >= 1.0) return 5000.0; vec4 p = unproject * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return distance(eye, p.xyz / p.w); }
  /** How far a point spreads, as a share of the height of the picture. Never so far that it falls apart into dots. */
  float spread(float d) { return min(open * abs(d - focus) / d, 0.016); }
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    float d = texture2D(depth, vUv).r, here = away(vUv), own = spread(here), tall = size.x / size.y;
    vec4 p = unproject * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0), was = before * vec4(p.xyz / p.w, 1.0);
    vec2 moved = was.w > 0.0 ? (vUv - (was.xy / was.w * 0.5 + 0.5)) * shutter : vec2(0.0);
    moved *= min(1.0, 0.05 / max(length(moved), 1e-5));
    float start = grain(gl_FragCoord.xy + turn);
    vec4 sum = texture2D(map, vUv); float total = 1.0;
    float wetness = sum.a; sum.rgb = min(sum.rgb, 60.0);
    for (int i = 0; i < 48; i++) {
      float k = float(i) + start, r = sqrt(k / 48.0), a = k * 2.39996;
      // Things nearer than this spot may spread over it, so the search is always a little wide.
      float reach = max(own, open * 0.35);
      vec2 disc = vec2(cos(a) / tall, sin(a)) * r * min(reach, 0.016), uv = vUv + disc + moved * (fract(k * 0.618) - 0.5);
      float there = away(uv), theirs = spread(there);
      if (there > here) theirs = min(theirs, own);
      float w = smoothstep(r * min(reach, 0.016) - 0.0012, r * min(reach, 0.016) + 0.0006, theirs + 0.0006);
      vec3 c = min(texture2D(map, uv).rgb, 60.0);
      sum.rgb += c * w; total += w;
    }
    gl_FragColor = vec4(sum.rgb / total, wetness);
  }`;

/** Takes out what is left of the noise, only where the picture is soft anyway. */
const SETTLE = /* glsl */`
  varying vec2 vUv; uniform sampler2D map; uniform highp sampler2D depth; uniform mat4 unproject; uniform vec3 eye; uniform vec2 size; uniform float focus, open;
  float spread(vec2 uv) { float d = texture2D(depth, uv).r; if (d >= 1.0) return open; vec4 p = unproject * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); float a = distance(eye, p.xyz / p.w); return min(open * abs(a - focus) / a, 0.016); }
  void main() {
    float own = spread(vUv) * size.y; vec4 sum = texture2D(map, vUv); float total = 1.0, wet = sum.a, soft = smoothstep(0.8, 3.0, own);
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { if (x == 0 && y == 0) continue; vec4 c = texture2D(map, vUv + vec2(x, y) * clamp(own * 0.28, 1.0, 1.7) / size); float w = soft / (1.0 + 0.2 * float(x * x + y * y)); sum += c * w; total += w; }
    gl_FragColor = vec4(sum.rgb / total, wet);
  }`;

export class Lens {
  /** Metres to whatever is sharp. */
  focus = 6;
  /** How soft the far distance gets, as a share of the height of the picture. */
  open = 0.004;
  /** Share of the time between two pictures that the shutter is open. */
  shutter = 0.5;
  private readonly target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  private readonly clean = this.target.clone();
  private readonly last = new THREE.Matrix4();
  private fresh = true;
  readonly material = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: SHADER, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: Object.fromEntries((['map', 'depth', 'unproject', 'before', 'eye', 'size', 'focus', 'open', 'shutter', 'turn'] as const).map((k) => [k, { value: null as unknown }])),
  });

  private readonly settle = new THREE.ShaderMaterial({ vertexShader: this.material.vertexShader, fragmentShader: SETTLE, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { ...this.material.uniforms, map: { value: this.target.texture } } });

  /** After a cut there is nothing to smear. */
  cut(): void { this.fresh = true; }

  /** Used by Post between drawing the scene and developing it. */
  expose(scene: THREE.WebGLRenderTarget, camera: THREE.Camera, unproject: THREE.Matrix4, viewProjection: THREE.Matrix4, draw: (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => void): THREE.WebGLRenderTarget {
    const { target, material: { uniforms: u } } = this;
    if (target.width !== scene.width || target.height !== scene.height) { target.setSize(scene.width, scene.height); this.clean.setSize(scene.width, scene.height); }
    if (this.fresh) { this.last.copy(viewProjection); this.fresh = false; }
    u.map.value = scene.texture; u.depth.value = scene.depthTexture; u.unproject.value = unproject; u.before.value = this.last; u.eye.value = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    u.size.value = new THREE.Vector2(scene.width, scene.height); u.focus.value = this.focus; u.open.value = this.open; u.shutter.value = this.shutter; u.turn.value = Math.floor(performance.now() / 16) % 64 * 5.588;
    draw(this.material, target);
    draw(this.settle, this.clean);
    this.last.copy(viewProjection);
    return this.clean;
  }
}
