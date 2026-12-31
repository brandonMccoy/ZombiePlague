import * as THREE from 'three';
import { AILMENTS, ELEMENTS, ELEMENT_IDS } from '../data/elements';
import { secondsLeft, type Ailing } from '../sim/ailments';

/** Most bars drawn at once. A horde that is all burning and hurt stays well below it. */
const MOST = 512;
/** Sizes in points, of which the picture is always 900 high. */
const HEIGHT = 900, HEALTH = 7, AILMENT = 5, GAP = 1;
/** Buildup too slight to show. */
const SLIGHT = 0.02;
/** Those that are always on show are a boss's: their bars are thicker, and stay in the picture when a head rears up out of it. */
const THICK = 1.6, ROOM = 70;
/** Seconds that lost health stays on a boss's bar, and the share of the bar that then goes each second. */
const LINGERS = 0.5, DRAINS = 0.35;
const LOST_COLOR = new THREE.Color('#ffe2b0').convertLinearToSRGB();
const HEALTH_COLOR = new THREE.Color('#d8392e').convertLinearToSRGB();
const COLORS = Object.fromEntries(ELEMENT_IDS.map((id) => [id, new THREE.Color(ELEMENTS[id].color).convertLinearToSRGB()]));

/** Health and ailments above the enemies' heads. All of them are one draw call, on top of the finished picture. */
export class EnemyBars {
  on = true;
  /** Where the finished picture is, if not on the page. */
  out: THREE.WebGLRenderTarget | null = null;
  private count = 0;
  private readonly rects = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly fills = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly scene = new THREE.Scene();
  private readonly flat = new THREE.Camera();
  private readonly wide = { value: 1600 };
  /** Seconds each ailment began with, for its countdown. */
  private readonly began = new WeakMap<Ailing, Record<string, number>>();
  /** What a boss's bar still shows of the health it just lost. */
  private readonly lost = new WeakMap<Ailing, { share: number; health: number; since: number; at: number }>();
  private readonly at = new THREE.Vector3();

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly camera: THREE.PerspectiveCamera) {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.setAttribute('rect', this.rects);
    this.geometry.setAttribute('fill', this.fills);
    this.geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      uniforms: { wide: this.wide },
      vertexShader: `attribute vec4 rect, fill; uniform float wide; varying vec2 vAt; varying vec2 vSize; varying vec4 vFill;
        void main() { vSize = rect.zw; vAt = position.xy * vSize; vFill = fill;
          gl_Position = vec4((rect.xy + vAt) / vec2(wide, ${HEIGHT}.0) * 2.0 - 1.0, 0.0, 1.0); }`,
      // A dark edge keeps them readable on snow, fire and blood.
      fragmentShader: `varying vec2 vAt; varying vec2 vSize; varying vec4 vFill;
        void main() { vec2 rim = min(vAt, vSize - vAt); bool inside = min(rim.x, rim.y) > 1.0, full = vAt.x - 1.0 < (vSize.x - 2.0) * vFill.a;
          gl_FragColor = inside && full ? vec4(vFill.rgb, 0.95) : vec4(0.05, 0.04, 0.05, 0.72); }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    renderer.compile(this.scene, this.flat);
  }

  /** Call before the first `add` of a frame, once the camera is in place. */
  begin(): void {
    this.count = 0;
    this.wide.value = HEIGHT * this.camera.aspect;
    this.camera.updateMatrixWorld();
  }

  /**
   * One enemy, or one part of it with health of its own, such as a boss's head. The bars stand on the point (x, y, z), `width` points wide.
   * `health` is the share left. An enemy that is unhurt and free of ailments shows nothing, unless `always` is set, which is for bosses.
   */
  add(x: number, y: number, z: number, width: number, health: number, ailing: Ailing, always = false): void {
    if (!this.on) return;
    const at = this.at.set(x, y, z).project(this.camera);
    if (at.z > 1 || Math.abs(at.x) > 1.1 || (Math.abs(at.y) > 1.1 && !always)) return;
    let began = this.began.get(ailing), any = false;
    for (const id of ELEMENT_IDS) {
      const left = secondsLeft(ailing, id);
      if (left > 0) {
        if (!began) this.began.set(ailing, (began = {}));
        began[id] = Math.max(began[id] ?? 0, left);
      } else if (began) began[id] = 0;
      any ||= left > 0 || ailing.buildup[id] > SLIGHT;
    }
    if (!any && !always && health >= 0.999) return;
    const thick = always ? THICK : 1;
    let left = (at.x + 1) / 2 * this.wide.value - width / 2, up = (at.y + 1) / 2 * HEIGHT;
    if (always) {
      left = Math.max(12, Math.min(this.wide.value - width - 12, left));
      up = Math.max(12, Math.min(HEIGHT - ROOM, up));
    }
    this.bar(left, up, width, HEALTH * thick, HEALTH_COLOR, 1, health);
    if (always) this.loss(ailing, left, up, width, HEALTH * thick, health);
    up += HEALTH * thick + GAP;
    for (const id of ELEMENT_IDS) {
      const seconds = secondsLeft(ailing, id), buildup = ailing.buildup[id];
      if (seconds <= 0 && buildup <= SLIGHT) continue;
      // Building up it is thin and dim. Once it has set in it is thick and bright, and runs down.
      const active = seconds > 0, tall = (active ? HEALTH : AILMENT) * thick;
      this.bar(left, up, width, tall, COLORS[id], active ? 1 : 0.8, active ? seconds / (began?.[id] || AILMENTS[id].seconds) : buildup);
      up += tall + GAP;
    }
  }

  /** Health that a boss just lost stays pale for a moment, then drains, so that one hit can be told from the next. */
  private loss(ailing: Ailing, x: number, y: number, w: number, h: number, health: number): void {
    const now = performance.now() / 1000;
    let o = this.lost.get(ailing);
    if (!o) this.lost.set(ailing, (o = { share: health, health, since: now, at: now }));
    if (health < o.health - 0.004) o.since = now;
    if (now - o.since > LINGERS) o.share -= (now - o.at) * DRAINS;
    o.share = Math.max(o.share, health); o.health = health; o.at = now;
    const wide = w * (o.share - health);
    if (wide > 2) this.bar(x + w * health, y, wide, h, LOST_COLOR, 1, 1);
  }

  private bar(x: number, y: number, w: number, h: number, color: THREE.Color, bright: number, share: number): void {
    if (this.count >= MOST) return;
    // Something is left of whoever still lives.
    this.rects.setXYZW(this.count, x, y, w, h);
    this.fills.setXYZW(this.count++, color.r * bright, color.g * bright, color.b * bright, share <= 0 ? 0 : Math.max(0.04, Math.min(1, share)));
  }

  /** Call after the picture is finished. */
  draw(): void {
    if (!this.on || !this.count) return;
    this.geometry.instanceCount = this.count;
    for (const a of [this.rects, this.fills]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * 4); a.needsUpdate = true; }
    const { renderer } = this, clear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.out);
    renderer.render(this.scene, this.flat);
    renderer.autoClear = clear;
  }
}
