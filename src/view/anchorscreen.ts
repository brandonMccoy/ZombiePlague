import * as THREE from 'three';
import { ANCHOR_ACTS, WEATHER, type Weather } from '../data/anchor';
import { drawDifficulties, drawLogo, drawLowerThird } from '../assets/broadcast';
import { NETWORK } from '../data/city';
import type { Anchor } from '../sim/anchor';
import type { Ticker } from './ticker';

type G = CanvasRenderingContext2D;
/** Size of what is drawn, and of the live picture cut out of the game's own. */
const W = 768, H = 346, LIVE_W = 512, LIVE_H = 230;
/** Seconds between two live pictures, and two drawn ones. */
const FRAME = 1 / 15, DRAWN = 1 / 12;
const RED = '#b3121a', FONT = '"Arial Narrow", Arial, sans-serif';
export const WEATHER_LOOK: Record<Weather, { color: string; hex: number; title: string }> = {
  lightning: { color: '#ffe23c', hex: 0xffe23c, title: 'THUNDERSTORMS' }, hail: { color: '#8fe0ff', hex: 0x8fe0ff, title: 'HAIL' }, fire: { color: '#ff6a2a', hex: 0xff6a2a, title: 'HEAT WAVE' },
};

/** The sign of a kind of weather in a field of the size `s`, its middle at x and y. */
export function weatherSign(g: G, kind: Weather, x: number, y: number, s: number): void {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = g.strokeStyle = WEATHER_LOOK[kind].color; g.lineWidth = 0.07; g.lineCap = 'round';
  const cloud = () => { g.beginPath(); for (const [cx, cy, r] of [[-0.2, -0.1, 0.16], [0, -0.2, 0.2], [0.2, -0.1, 0.16], [0, -0.06, 0.16]]) { g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, 7); } g.fill(); };
  if (kind === 'fire') {
    g.beginPath(); g.arc(0, 0, 0.17, 0, 7); g.fill();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; g.beginPath(); g.moveTo(Math.cos(a) * 0.25, Math.sin(a) * 0.25); g.lineTo(Math.cos(a) * 0.38, Math.sin(a) * 0.38); g.stroke(); }
  } else {
    cloud();
    if (kind === 'lightning') { g.beginPath(); for (const [px, py] of [[0.05, 0.02], [-0.12, 0.24], [0, 0.24], [-0.06, 0.44], [0.16, 0.16], [0.03, 0.16]]) g.lineTo(px, py); g.fill(); }
    else for (const px of [-0.2, 0, 0.2]) { g.beginPath(); g.arc(px, 0.18 + Math.abs(px) * 0.3, 0.055, 0, 7); g.arc(px + 0.05, 0.36 - Math.abs(px) * 0.2, 0.055, 0, 7); g.fill(); }
  }
  g.restore();
}

const drawAd = Object.values(import.meta.glob<(g: G, id: string, x: number, y: number, w: number, h: number, t?: number) => void>('../assets/ads.ts', { eager: true, import: 'drawAd' }))[0];

/** What the giant screen over the studio shows: the fight live, the weather map, a commercial, static, and the card at the end. */
export class AnchorScreen {
  private readonly canvas = document.createElement('canvas'); private readonly g: G;
  private readonly drawn: THREE.CanvasTexture;
  private readonly live = new THREE.FramebufferTexture(LIVE_W, LIVE_H);
  private readonly stripCanvas = document.createElement('canvas'); private readonly stripMap: THREE.CanvasTexture;
  readonly face: THREE.ShaderMaterial;
  readonly strip: THREE.MeshBasicMaterial;
  private age = 1; private liveAge = 1; private takes = false; private mode = ''; private glitch = 0;

  constructor() {
    this.canvas.width = W; this.canvas.height = H; this.g = this.canvas.getContext('2d')!;
    this.stripCanvas.width = 1024; this.stripCanvas.height = 38;
    this.drawn = new THREE.CanvasTexture(this.canvas); this.stripMap = new THREE.CanvasTexture(this.stripCanvas);
    for (const t of [this.drawn, this.stripMap]) { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    this.live.minFilter = this.live.magFilter = THREE.LinearFilter;
    this.strip = new THREE.MeshBasicMaterial({ map: this.stripMap });
    // The live picture lies under what is drawn, which is clear wherever that should show.
    this.face = new THREE.ShaderMaterial({
      uniforms: { drawn: { value: this.drawn }, live: { value: this.live }, time: { value: 0 }, noise: { value: 0 }, power: { value: 1.25 }, linear: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D drawn, live; uniform float time, noise, power, linear;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 7.13) * 43758.5453); }
        void main() {
          vec2 uv = vUv;
          uv.x += noise * 0.05 * (hash(vec2(floor(uv.y * 40.0), 1.0)) - 0.5);
          vec4 top = texture2D(drawn, uv);
          vec3 l = texture2D(live, uv).rgb, c = mix(linear > 0.5 ? l * 2.6 : pow(l, vec3(2.2)) * 1.5, top.rgb, top.a);
          c = mix(c, vec3(hash(floor(vUv * vec2(240.0, 108.0))) * 0.3), noise);
          c *= 0.86 + 0.14 * sin(vUv.y * 700.0);
          gl_FragColor = vec4(c * power, 1.0);
        }`,
    });
  }

  /** The parts of the picture that are drawn, over the live one. */
  private draw(a: Anchor | null, time: number): void {
    const { g } = this, dead = a?.deadFor ?? -1;
    g.clearRect(0, 0, W, H);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const word = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') => { g.font = `bold ${size}px ${FONT}`; g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };
    const badge = (text: string) => { g.fillStyle = RED; g.fillRect(24, 20, 104, 38); word(text, 76, 48, 28, '#fff', 'center'); drawLogo(g, W - 24 - 40 * 2.2, 20, 40); };
    const third = (over: string, under: string) => drawLowerThird(g, over, under, W, H, 'LIVE', H * 0.66);
    if (this.mode === 'card') {
      const b = g.createLinearGradient(0, 0, 0, H); b.addColorStop(0, '#16307a'); b.addColorStop(1, '#070d26');
      g.fillStyle = b; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 7; i++) { g.fillStyle = ['#c8c8c8', '#c8c020', '#20c0c0', '#20b820', '#c020c0', '#c02020', '#2020c0'][i]; g.fillRect((i * W) / 7, H - 34, W / 7 + 1, 34); }
      word("WE'LL BE RIGHT BACK.", W / 2, H / 2 + 8, 60, '#fff', 'center'); word(NETWORK.name, W / 2, H / 2 + 58, 30, '#ffd23c', 'center');
    } else if (this.mode === 'ad') this.ad(a!.commercial, word);
    else if (this.mode === 'weather') this.map(a!, time, word);
    else if (this.mode === 'static') drawDifficulties(g, time % 40, W, H);
    else {
      badge('LIVE');
      if (dead >= 0) third('FAREWELL BROADCAST', 'A LAST WORD FROM OUR ANCHOR');
      else if (!a || a.scene >= 0) third('TOP STORIES', 'THE CITY IS FINE, SAYS CITY');
      else third('ANCHOR MEETS VIEWER', a.onAir ? 'ON AIR' : 'FROM OUR OWN PLAZA');
    }
    this.drawn.needsUpdate = true;
  }

  private map(a: Anchor, time: number, word: (s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign) => void): void {
    const { g } = this, w = a.weather, { across, deep } = WEATHER, x0 = 250, y0 = 30, dx = (W - x0 - 24) / across, dy = (H - y0 - 30) / deep;
    g.fillStyle = '#0e2350'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2d5c3a'; g.fillRect(x0, y0, dx * across, dy * deep);
    const kind = w?.kind ?? 'lightning', look = WEATHER_LOOK[kind], left = a.strikes ?? 0;
    for (let i = 0; i < across * deep; i++) {
      const x = x0 + (i % across) * dx, y = y0 + Math.floor(i / across) * dy;
      if (w?.squares[i]) { g.globalAlpha = 0.45 + 0.35 * Math.sin(time * 9); g.fillStyle = look.color; g.fillRect(x + 2, y + 2, dx - 4, dy - 4); g.globalAlpha = 1; weatherSign(g, kind, x + dx / 2, y + dy / 2, 70); }
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.strokeRect(x, y, dx, dy);
    }
    // Where the player is.
    const { lot } = a.plaza, p = a.aim; void p;
    const at = this.player; if (at) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x0 + ((at.x - lot.x0) / (lot.x1 - lot.x0)) * dx * across, y0 + ((at.z - lot.z0) / (lot.z1 - lot.z0)) * dy * deep, 9, 0, 7); g.fill(); g.strokeStyle = RED; g.lineWidth = 4; g.stroke(); }
    word('WEATHER', 24, 60, 42, '#fff'); word(look.title, 24, 92, 24, look.color); weatherSign(g, kind, 116, 186, 150);
    word(left > 0 ? `IN ${left.toFixed(1)} S` : 'NOW', 24, H - 34, 38, '#fff');
  }
  player: { x: number; z: number } | null = null;

  /** Two of them, one for his own hair spray and one for something the city no longer needs. */
  private ad(t: number, word: (s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign) => void): void {
    const { g } = this;
    if (t > ANCHOR_ACTS.break.hit * 0.55 && drawAd) { drawAd(g, 'perfume', 0, 0, W, H, t); return; }
    const b = g.createLinearGradient(0, 0, W, H); b.addColorStop(0, '#ff7ab8'); b.addColorStop(1, '#ffd23c');
    g.fillStyle = b; g.fillRect(0, 0, W, H);
    g.save(); g.translate(170, H / 2); g.globalAlpha = 0.25; g.fillStyle = '#fff';
    for (let i = 0; i < 12; i++) { g.rotate(0.5236); g.beginPath(); g.moveTo(0, 0); g.lineTo(420, -46); g.lineTo(420, 46); g.fill(); }
    g.restore();
    const can = 6 * Math.sin(t * 5);
    g.save(); g.translate(170 + can, 0); g.fillStyle = '#1c2d6a'; g.fillRect(-46, 96, 92, 200); g.fillStyle = '#dfe6ff'; g.fillRect(-30, 66, 60, 30); g.fillStyle = RED; g.fillRect(-14, 48, 28, 20);
    word('STAY', 0, 176, 36, '#fff', 'center'); word('PUT', 0, 214, 36, '#ffd23c', 'center'); g.restore();
    g.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < 26; i++) { const k = (t * 1.6 + i / 26) % 1; g.beginPath(); g.arc(200 + k * 130, 56 + Math.sin(i * 7) * 34 * k, 3 + k * 9, 0, 7); g.fill(); }
    word('STAY-PUT HAIR SPRAY', 330, 130, 35, '#1c2d6a'); word(t < 2.6 ? 'Survives rain.' : t < 4 ? 'Survives wind.' : 'Survives you.', 330, 190, 40, '#a3123c'); word('Side effects include everything.', 330, 300, 20, '#1c2d6a');
  }

  /** `ticker` runs along the strip under it. */
  update(dt: number, time: number, a: Anchor | null, ticker: Ticker): void {
    const card = !!a && a.deadFor >= 6.1, mode = card ? 'card' : a && a.commercial >= 0 ? 'ad' : a && a.alive && a.dark > 0.5 ? 'static' : a && a.alive && (a.weather || (a.act === 'forecast' && a.actPhase !== 'recover')) ? 'weather' : 'live';
    if (mode !== this.mode) { this.mode = mode; this.glitch = 0.35; this.age = 1; }
    this.glitch = Math.max(0, this.glitch - dt);
    const u = this.face.uniforms;
    u.time.value = time % 60;
    u.noise.value = Math.max(this.glitch * 2.4, mode === 'static' ? 0.3 + 0.5 * Math.max(0, Math.sin(time * 1.7) * Math.sin(time * 5.3)) : a && a.deadFor > 5.6 && !card ? 0.5 : 0);
    this.age += dt; this.liveAge += dt;
    this.takes = mode === 'live' && this.liveAge > FRAME;
    if (this.age < DRAWN) return;
    this.age = 0;
    this.draw(a, time);
    ticker.draw(this.stripCanvas.getContext('2d')!, this.stripCanvas.width, this.stripCanvas.height); this.stripMap.needsUpdate = true;
  }

  /** Whether it is time for the next live picture. */
  get due(): boolean { return this.takes; }
  private close: THREE.WebGLRenderTarget | null = null;
  /** Films the scene with a camera of its own, for a close view. The shadows are those of the game's own picture. */
  shoot(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.takes = false; this.liveAge = 0;
    this.close ??= new THREE.WebGLRenderTarget(LIVE_W, LIVE_H, { type: THREE.HalfFloatType });
    const { autoUpdate } = renderer.shadowMap, was = renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.close); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(was);
    renderer.shadowMap.autoUpdate = autoUpdate;
    this.face.uniforms.live.value = this.close.texture; this.face.uniforms.linear.value = 1;
  }

  /** Cuts the live picture out of the finished one, around `x`, `y` of the drawing buffer. Call it right after the game has been drawn. */
  take(renderer: THREE.WebGLRenderer, x: number, y: number): void {
    if (!this.takes) return;
    this.takes = false; this.liveAge = 0;
    const w = renderer.domElement.width, h = renderer.domElement.height;
    if (w < LIVE_W || h < LIVE_H) return;
    this.face.uniforms.live.value = this.live; this.face.uniforms.linear.value = 0;
    renderer.copyFramebufferToTexture(this.live, new THREE.Vector2(Math.round(Math.min(w - LIVE_W, Math.max(0, x - LIVE_W / 2))), Math.round(Math.min(h - LIVE_H, Math.max(0, y - LIVE_H / 2)))));
  }
}
