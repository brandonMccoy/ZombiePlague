import * as THREE from 'three';
import { BEND, inset } from './tube';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** The picture as a worn VHS tape keeps it: soft, with colour that smears to the right, lines that do not quite meet, noise and dropouts. */
const TAPE = /* glsl */`
  varying vec2 vUv; uniform sampler2D map; uniform float time, held, worn;
  const float LINES = 480.0;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  vec3 toYiq(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312))); }
  vec3 toRgb(vec3 c) { return vec3(dot(c, vec3(1.0, 0.956, 0.621)), dot(c, vec3(1.0, -0.272, -0.647)), dot(c, vec3(1.0, -1.106, 1.703))); }
  vec3 seen(vec2 p) { return toYiq(texture2D(map, clamp(p, 0.0, 1.0)).rgb); }
  void main() {
    float row = floor(vUv.y * LINES), tick = mod(floor(time * 30.0), 997.0);
    // Now and then the tracking slips, and a band of noise climbs the picture. A paused tape shows one that stays.
    float turn = time / 13.0, slip = step(1.1 - 0.8 * worn, hash(vec2(floor(turn), 7.0))), at = fract(turn) * 13.0 / 1.7;
    float band = slip * step(at, 1.0) * exp(-pow((vUv.y - mix(-0.1, 1.1, at)) / 0.03, 2.0));
    band = max(band, held * exp(-pow((vUv.y - 0.13 - 0.01 * sin(time * 2.0)) / 0.035, 2.0)));
    // The lowest lines are where the player changes from one head to the other.
    float change = 1.0 - smoothstep(0.008 * worn, 0.022 * worn + 0.0001, vUv.y), rough = hash(vec2(row, tick)) - 0.5;
    float shift = (noise(vec2(row * 0.035, time * 1.7)) - 0.5) * 0.0013 + rough * 0.0005 + band * (rough * 0.02 + 0.006) + change * (0.025 + rough * 0.02);
    vec2 uv = vec2(vUv.x + shift * worn, vUv.y);
    float y = 0.0, sum = 0.0;
    for (int i = -3; i <= 3; i++) { float o = float(i), w = exp(-o * o * 0.22); y += seen(uv + vec2(o * 0.00052 * worn, 0.0)).x * w; sum += w; }
    y /= sum;
    // The player sharpens what the tape made soft, which leaves a faint edge beside everything bright.
    y += clamp((y - seen(uv - vec2(0.0032, 0.0)).x) * 0.28 * worn, -0.08, 0.1);
    vec2 tint = vec2(0.0); sum = 0.0;
    for (int i = -5; i <= 5; i++) { float w = 6.0 - abs(float(i)); tint += seen(uv + vec2(float(i) * 0.0016 - 0.0034, 1.5 / LINES) * worn).yz * w; sum += w; }
    tint /= sum;
    y += (noise(vec2(vUv.x * 260.0 + tick * 17.0, row + tick * 31.0)) - 0.5) * 0.05 * worn;
    // Colour noise grows with the light, so that the dead still stand out in the dark.
    tint += (vec2(noise(vec2(vUv.x * 34.0 + tick * 5.0, row * 0.22 + tick * 3.0)), noise(vec2(vUv.x * 30.0 - tick * 7.0, row * 0.2 + tick * 11.0))) - 0.5) * (0.007 + 0.03 * clamp(y, 0.0, 1.0)) * worn;
    // Specks of tape that lost their coating.
    float luck = hash(vec2(row * 1.7, tick + 300.0)), from = hash(vec2(row, tick + 91.0)), along = (vUv.x - from) / (0.02 + 0.1 * hash(vec2(tick, row)));
    if (luck > 1.0 - 0.0012 * worn && along > 0.0 && along < 1.0) y += 0.5 * worn * (1.0 - along);
    float snow = hash(vec2(floor(vUv.x * 300.0) + tick * 3.0, row + tick * 13.0));
    y = mix(y, snow * 0.85, max(band * step(0.55, hash(vec2(floor(vUv.x * 40.0), row + tick))) * 0.7, change * 0.55) * worn);
    tint *= 1.0 - max(band, change) * 0.8;
    // Black is never quite black on a tape.
    vec3 c = toRgb(vec3(y * mix(1.0, 0.93, worn) + 0.035 * worn, tint * (1.0 + 0.2 * worn) + vec2(0.008 * worn, 0.0)));
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

/** The picture on the curved face of a tube. Its lines, its shine and the frame lie on top of everything, see glass.ts. */
const TUBE = /* glsl */`
  varying vec2 vUv; uniform sampler2D map; uniform float time, part; uniform vec2 inset, px;
  ${BEND}
  vec3 light(vec2 q) { vec2 uv = vec2(q.x, q.y / part) * 0.5 + 0.5; return abs(uv.x - 0.5) > 0.5 || abs(uv.y - 0.5) > 0.5 ? vec3(0.0) : texture2D(map, uv).rgb; }
  void main() {
    vec2 q = bend((vUv * 2.0 - 1.0) * vec2(1.0, part), inset), edge = abs(q);
    vec3 c;
    if (max(edge.x, edge.y) > 1.0) {
      // The frame mirrors the edge of the picture, softly.
      vec2 back = mix(q, sign(q) * 2.0 - q, step(1.0, edge)); c = vec3(0.0);
      for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) c += light(back + vec2(i, j) * 0.02 - sign(q) * step(1.0, edge) * 0.02);
      c *= 1.1 / 25.0;
    } else {
      // The three beams meet in the middle, and miss each other a little toward the corners.
      vec2 miss = q * dot(q, q) * 0.00055;
      c = vec3(light(q + miss).r, light(q).g, light(q - miss).b);
      c = c * 0.6 + (light(q + vec2(px.x, 0.0)) + light(q - vec2(px.x, 0.0))) * 0.2;
      // Light spreads inside the glass.
      vec3 glow = vec3(0.0);
      for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; vec2 way = vec2(cos(a), sin(a)) * px; glow += light(q + way * 7.0) * 0.08 + light(q + way * 17.0) * 0.045; }
      c += glow * glow * 0.45;
      // The dark lines of glass.ts take a part of the light, which this gives back.
      c = c * 1.75 / (1.0 + 0.75 * c);
      c *= 1.0 + 0.012 * sin(q.y * 2.2 + time * 2.6);
    }
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

/** Plays the finished picture from a tape, on a tube, or both. With both off it costs nothing: the picture goes straight to the page. */
export class Television {
  vhs = false;
  crt = false;
  /** How worn the tape is: 1 was rented out for years, 0 is as good as new. It may change at any time. */
  worn = 1;
  /** The game is paused, and the tape with it. */
  held = false;
  private readonly picture = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private readonly taped = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private readonly tape = Television.pass(TAPE, { map: { value: this.picture.texture }, time: { value: 0 }, held: { value: 0 }, worn: { value: 0 } });
  private readonly tube = Television.pass(TUBE, { map: { value: null }, time: { value: 0 }, part: { value: 1 }, inset: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() } });
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.tape);
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(private readonly renderer: THREE.WebGLRenderer) { this.quad.frustumCulled = false; }

  private static pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  }

  /** Asks for the shaders, so that the driver builds them next to those of the scene. */
  ask(): void {
    for (const [pass, to] of [[this.tape, null], [this.tape, this.taped], [this.tube, null]] as const) {
      this.renderer.setRenderTarget(to);
      this.renderer.compile(new THREE.Mesh(this.quad.geometry, pass), this.flat);
    }
  }

  /** Where the finished picture is to be drawn. Nothing means the page itself. */
  get target(): THREE.WebGLRenderTarget | null { return this.vhs || this.crt ? this.picture : null; }

  /** Call once the picture is finished. */
  show(): void {
    if (!this.target) return;
    const { renderer, tape, tube } = this, { width, height } = renderer.domElement, time = (performance.now() / 1000) % 3600;
    if (this.vhs) {
      tape.uniforms.time.value = time; tape.uniforms.held.value = Number(this.held); tape.uniforms.worn.value = this.worn;
      this.draw(tape, this.crt ? this.taped : null);
    }
    if (!this.crt) return;
    const s = inset(innerWidth, innerHeight), u = tube.uniforms;
    // A film fills only a part of the window's height, but the tube is as high as the window.
    u.part.value = Math.min(1, (height / width) * (innerWidth / innerHeight));
    u.map.value = (this.vhs ? this.taped : this.picture).texture; u.time.value = time;
    u.inset.value.set(s.x, s.y); u.px.value.set(2 / width, 2 / height * u.part.value);
    this.draw(tube, null);
  }

  /** Makes room for the picture. Without a filter there is nothing to keep. */
  resize(): void {
    const { width, height } = this.renderer.domElement;
    for (const [t, used] of [[this.picture, this.vhs || this.crt], [this.taped, this.vhs && this.crt]] as const) t.setSize(used ? width : 4, used ? height : 4);
  }

  private draw(pass: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = pass;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad, this.flat);
  }
}
