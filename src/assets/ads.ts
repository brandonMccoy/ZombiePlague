import * as THREE from 'three';
import { openImage } from './packs';

/**
 * What the LED screens and posters of the city center advertise. Every brand is made up. art/ads.py photographs the products, and the lettering is added here.
 * All screens share one material: each corner of a panel says which ads it runs through, so many panels cost one draw call.
 */
const files = import.meta.glob<string>('./models/ads/*.webp', { query: '?url&pack', import: 'default', eager: true });

interface Ad { brand: string; line: string; /** The picture fades to this. */ back: string; ink: string; font: string; /** Space between letters, in letters. */ wide: number; /** Light it throws on the street. */ glow: [number, number, number] }
const SERIF = '"Bodoni MT", "Didot", "Palatino Linotype", Georgia, serif', ROMAN = '"Castellar", "Trajan Pro", Constantia, Georgia, serif', SANS = '"Bahnschrift", "Futura", "Century Gothic", Arial, sans-serif', ITALIC = 'italic "Palatino Linotype", Georgia, serif';
export const ADS = {
  perfume: { brand: 'VÉRANE', line: "NUIT D'OR  —  LE PARFUM", back: '#070300', ink: '#f0d3a0', font: SERIF, wide: 0.22, glow: [1, 0.55, 0.2] },
  watch: { brand: 'AUREL & FILS', line: 'TIME IS THE LAST LUXURY', back: '#01030a', ink: '#e6e9f0', font: ROMAN, wide: 0.1, glow: [0.35, 0.55, 1] },
  bag: { brand: 'VALTIERI', line: 'MILANO', back: '#080103', ink: '#f4e4d6', font: SERIF, wide: 0.16, glow: [1, 0.22, 0.3] },
  ring: { brand: 'Halcyon & Roe', line: 'FOREVER, WHATEVER HAPPENS', back: '#010806', ink: '#e8f4ec', font: SERIF, wide: 0.02, glow: [0.2, 1, 0.65] },
  lipstick: { brand: 'MARCHETTE', line: 'ROUGE  Nº 9', back: '#1a0002', ink: '#ffe9e2', font: SANS, wide: 0.3, glow: [1, 0.08, 0.1] },
  shades: { brand: 'ORSINI', line: 'LOOK EXPENSIVE', back: '#5a350d', ink: '#1c0e04', font: SANS, wide: 0.42, glow: [1, 0.68, 0.3] },
  champagne: { brand: 'Delmare', line: 'CHAMPAGNE  ·  BRUT 1968', back: '#040302', ink: '#ecd9a6', font: ITALIC, wide: 0, glow: [1, 0.8, 0.42] },
  phone: { brand: 'lumen one', line: 'BATTERY LIFE: LONGER THAN YOURS', back: '#010207', ink: '#ffffff', font: SANS, wide: 0.04, glow: [0.75, 0.35, 1] },
  monogram: { brand: 'VALTIERI', line: 'THE AUTUMN HOUSE', back: '#2c1a0c', ink: '#d9b676', font: SERIF, wide: 0.16, glow: [1, 0.6, 0.25] },
  musical: { brand: 'BITE!', line: 'THE MUSICAL  ·  NOW IN ITS 9TH YEAR', back: '#2a0312', ink: '#ffd35a', font: SANS, wide: 0.02, glow: [1, 0.3, 0.5] },
  stocks: { brand: 'EVERYTHING IS DOWN', line: '', back: '#010603', ink: '#ff4436', font: SANS, wide: 0, glow: [0.9, 0.3, 0.22] },
  alert: { brand: 'EMERGENCY ALERT', line: 'STAY INDOORS  ·  DO NOT APPROACH THE INFECTED', back: '#a80a08', ink: '#ffffff', font: SANS, wide: 0.02, glow: [1, 0.1, 0.06] },
} satisfies Record<string, Ad>;
export type AdId = keyof typeof ADS;
const IDS = Object.keys(ADS) as AdId[];

const photos = new Map<string, ImageBitmap>();
/** Reads the photographs. Without them the ads are lettering only. */
export async function loadAds(): Promise<void> {
  await Promise.all(Object.entries(files).map(async ([path, data]) => {
    const name = path.replace(/^.*\/|\.webp$/g, '');
    if (!photos.has(name)) photos.set(name, await openImage(data));
  }));
}

type G = CanvasRenderingContext2D;
/** One line of text that fits `wide`, with air between its letters. */
export function line(g: G, text: string, x: number, y: number, wide: number, tall: number, font: string, air = 0, weight = 400, align: CanvasTextAlign = 'center'): number {
  const style = font.startsWith('italic ') ? 'italic ' : '', family = font.replace(/^italic /, '');
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `${style}${weight} 100px ${family}`; g.letterSpacing = `${air * 100}px`;
  const w = g.measureText(text).width - air * 100, size = Math.min(tall, (wide / w) * 100), real = (w * size) / 100;
  g.font = `${style}${weight} ${size}px ${family}`; g.letterSpacing = `${air * size}px`;
  g.fillText(text, align === 'center' ? x - real / 2 : align === 'right' ? x - real : x, y);
  g.letterSpacing = '0px';
  return size;
}

let veil: OffscreenCanvas | undefined;
/** The photograph with its edges faded away. */
function photo(g: G, name: string, x: number, y: number, size: number, fade = 0.2): void {
  const p = photos.get(name);
  if (!p) return;
  veil ??= new OffscreenCanvas(640, 640);
  const v = veil.getContext('2d')!; v.globalCompositeOperation = 'copy'; v.drawImage(p, 0, 0, 640, 640); v.globalCompositeOperation = 'destination-in';
  for (const [a, b, c, d] of [[0, 0, 640, 0], [0, 0, 0, 640]]) { const m = v.createLinearGradient(a, b, c, d); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(fade, '#000'); m.addColorStop(1 - fade, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); v.fillStyle = m; v.fillRect(0, 0, 640, 640); }
  g.drawImage(veil, x, y, size, size);
}

/** Draws an ad to fill a frame of any shape. `t` in seconds drifts the picture a little, for screens drawn anew each frame. */
export function drawAd(g: G, id: AdId, x: number, y: number, w: number, h: number, t = 0): void {
  const ad: Ad = ADS[id], ratio = w / h, cx = x + w / 2, cy = y + h / 2, breathe = 1 + 0.03 * Math.sin(t * 0.5);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = ad.back; g.fillRect(x, y, w, h);
  if (id === 'monogram') {
    const s = Math.min(w, h) / (ratio > 3 ? 3 : 7); g.fillStyle = '#7a5428';
    for (let j = -1; j < h / s + 1; j++) for (let i = -1; i < w / s + 1; i++) {
      const a = x + (i + (j % 2 ? 0.5 : 0)) * s, b = y + j * s;
      if ((i + j) % 2) line(g, 'V', a, b + s * 0.25, s, s * 0.62, SERIF); else { g.beginPath(); for (let k = 0; k < 4; k++) g.ellipse(a + Math.cos(k * 1.571) * s * 0.13, b + Math.sin(k * 1.571) * s * 0.13, s * 0.13, s * 0.055, k * 1.571, 0, 7); g.fill(); }
    }
    const m = g.createLinearGradient(0, cy - h * 0.3, 0, cy + h * 0.3); m.addColorStop(0, 'rgba(30,16,6,0)'); m.addColorStop(0.3, 'rgba(30,16,6,.94)'); m.addColorStop(0.7, 'rgba(30,16,6,.94)'); m.addColorStop(1, 'rgba(30,16,6,0)'); g.fillStyle = m; g.fillRect(x, cy - h * 0.3, w, h * 0.6);
    g.fillStyle = ad.ink; const size = line(g, ad.brand, cx, cy + h * 0.03, w * 0.82, h * 0.34, ad.font, ad.wide); line(g, ad.line, cx, cy + h * 0.03 + size * 0.62, w * 0.5, size * 0.26, SANS, 0.3);
  } else if (id === 'musical') {
    for (let i = 0; i < 24; i++) { const m = g.createLinearGradient(x + (i / 24) * w, 0, x + ((i + 1) / 24) * w, 0); m.addColorStop(0, '#2a0310'); m.addColorStop(0.5, '#8a0d2a'); m.addColorStop(1, '#22020c'); g.fillStyle = m; g.fillRect(x + (i / 24) * w, y, w / 24 + 1, h); }
    const m = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.5); m.addColorStop(0, 'rgba(255,210,120,.55)'); m.addColorStop(1, 'rgba(20,0,8,.55)'); g.fillStyle = m; g.fillRect(x, y, w, h);
    // A row of teeth above and below.
    g.fillStyle = '#fff3dc'; const n = Math.max(5, Math.round(9 * Math.min(1.6, ratio))), tw = w / n;
    for (const up of [1, -1]) for (let i = 0; i < n; i++) { const long = h * (ratio > 3 ? 0.13 : 0.16) * (i % 4 === 1 ? 1.35 : 1), at = up > 0 ? y : y + h; g.beginPath(); g.moveTo(x + i * tw, at); g.lineTo(x + (i + 1) * tw, at); g.lineTo(x + (i + 0.5) * tw, at + up * long); g.fill(); }
    g.fillStyle = '#c0102a'; line(g, ad.brand, cx + w * 0.012, cy + h * 0.112, w * 0.8, h * 0.42, SANS, 0, 700); g.fillStyle = ad.ink; line(g, ad.brand, cx, cy + h * 0.1, w * 0.8, h * 0.42, SANS, 0, 700); line(g, ad.line, cx, cy + h * 0.24, w * 0.84, h * 0.07, SANS, 0.06, 700);
  } else if (id === 'stocks') {
    const rows = ratio > 3 ? 2 : Math.round(7 / Math.max(0.6, Math.min(ratio, 1.2))), names = ['VLT', 'ORS', 'AFL', 'HLR', 'LMN', 'DLM', 'MRC', 'VRN', 'PN24', 'CITY', 'BANK', 'OIL', 'BEANS', 'AMMO'], cols = ratio > 3 ? 4 : ratio > 1.5 ? 2 : 1, rh = (h * 0.76) / rows;
    g.fillStyle = '#ff3a2c'; line(g, ad.brand, cx, y + h * 0.15, w * 0.88, h * 0.12, SANS, 0, 700);
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { const n = names[(c * rows + r) % names.length], up = n === 'AMMO' || n === 'BEANS', v = Math.abs(Math.sin(c * 7.1 + r * 3.7)) * 60 + 38, a = x + (c + 0.06) * (w / cols), b = y + h * 0.2 + (r + 0.75) * rh; g.fillStyle = '#e6ece6'; line(g, n, a, b, w / cols * 0.4, rh * 0.62, SANS, 0, 700, 'left'); g.fillStyle = up ? '#3cff6a' : '#ff3a2c'; line(g, `${up ? '▲ +' : '▼ -'}${up ? (v * 9).toFixed(0) : Math.min(99.9, v).toFixed(1)}%`, a + (w / cols) * 0.88, b, w / cols * 0.45, rh * 0.62, SANS, 0, 700, 'right'); }
  } else if (id === 'alert') {
    g.fillStyle = '#140202'; const band = h * 0.11, s = band * 1.2;
    for (const at of [y, y + h - band]) for (let i = -2; i < w / s + 2; i += 2) { g.fillStyle = '#ffc400'; g.beginPath(); g.moveTo(x + i * s, at + band); g.lineTo(x + (i + 1) * s, at + band); g.lineTo(x + (i + 2) * s, at); g.lineTo(x + (i + 1) * s, at); g.fill(); }
    const big = ratio < 0.9; g.fillStyle = ad.ink;
    if (big) { g.beginPath(); g.moveTo(cx, y + h * 0.2); g.lineTo(cx + w * 0.26, y + h * 0.44); g.lineTo(cx - w * 0.26, y + h * 0.44); g.fill(); g.fillStyle = '#a80a08'; line(g, '!', cx, y + h * 0.425, w * 0.2, h * 0.2, SANS, 0, 700); g.fillStyle = '#fff'; ['EMERGENCY', 'ALERT'].forEach((s2, i) => line(g, s2, cx, y + h * (0.56 + i * 0.1), w * 0.86, h * 0.1, SANS, 0.02, 700)); ['STAY INDOORS', 'DO NOT APPROACH', 'THE INFECTED'].forEach((s2, i) => line(g, s2, cx, y + h * (0.73 + i * 0.055), w * 0.7, h * 0.045, SANS, 0.04, 700)); }
    else { line(g, ad.brand, cx, cy + h * 0.06, w * 0.88, h * 0.34, SANS, 0.02, 700); line(g, ad.line, cx, cy + h * 0.25, w * 0.88, h * 0.12, SANS, 0.03, 700); }
  } else if (ratio < 0.8) {
    const s = w * 1.32 * breathe; photo(g, id, cx - s / 2, y + h * 0.4 - s / 2, s);
    g.fillStyle = ad.ink; const size = line(g, ad.brand, cx, y + h * 0.845, w * 0.84, h * 0.12, ad.font, ad.wide); line(g, ad.line, cx, y + h * 0.845 + Math.max(size * 0.75, h * 0.045), w * 0.8, h * 0.026, SANS, 0.2);
  } else if (ratio < 1.5) {
    const s = Math.max(w, h) * breathe; photo(g, id, cx - s / 2, y + h * 0.44 - s / 2, s, 0.12);
    const m = g.createLinearGradient(0, y + h * 0.62, 0, y + h); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, ad.back); g.fillStyle = m; g.fillRect(x, y + h * 0.6, w, h * 0.4);
    g.fillStyle = ad.ink; line(g, ad.brand, cx, y + h * 0.88, w * 0.8, h * 0.15, ad.font, ad.wide); line(g, ad.line, cx, y + h * 0.95, w * 0.7, h * 0.036, SANS, 0.2);
  } else {
    const s = h * (ratio > 3 ? 1.7 : 1.12) * breathe, at = x + Math.min(w * 0.27, h * 0.75); photo(g, id, at - s / 2, y + h * 0.5 - s / 2, s, 0.16);
    const from = at + h * (ratio > 3 ? 0.75 : 0.42), room = x + w - from; g.fillStyle = ad.ink;
    const size = line(g, ad.brand, from + room * 0.47, cy + h * 0.06, room * 0.84, h * 0.42, ad.font, ad.wide); line(g, ad.line, from + room * 0.47, cy + h * 0.06 + Math.max(size * 0.62, h * 0.12), room * 0.74, h * 0.075, SANS, 0.18);
  }
  g.restore();
}

// ---- the screens

/** Shapes the ads are drawn for, across to up. A panel takes the nearest. */
const SHAPES = [0.5, 1, 2, 4.4], SIZE = 512;
let sheet: THREE.DataArrayTexture | undefined;
function pictures(): THREE.DataArrayTexture {
  if (sheet) return sheet;
  const data = new Uint8Array(SIZE * SIZE * 4 * IDS.length * SHAPES.length), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = c.height = SIZE;
  IDS.forEach((id, i) => SHAPES.forEach((shape, j) => {
    // Squeezed into a square, and pulled out again on the panel.
    const w = SIZE * Math.sqrt(shape), h = SIZE / Math.sqrt(shape); g.setTransform(SIZE / w, 0, 0, SIZE / h, 0, 0); drawAd(g, id, 0, 0, w, h); g.setTransform(1, 0, 0, 1, 0, 0);
    data.set(g.getImageData(0, 0, SIZE, SIZE).data, (i * SHAPES.length + j) * SIZE * SIZE * 4);
  }));
  sheet = new THREE.DataArrayTexture(data, SIZE, SIZE, IDS.length * SHAPES.length);
  sheet.colorSpace = THREE.SRGBColorSpace; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.magFilter = THREE.LinearFilter; sheet.generateMipmaps = true; sheet.anisotropy = 8; sheet.needsUpdate = true;
  return sheet;
}

export const adTime = { value: 0 };
const LASTS = 7;
/** Which ad is on, the next one, and how far it has come in. The same for a panel and the light it throws. */
const CLOCK = /* glsl */`
  uniform float now;
  vec3 onAir(vec4 run) { float t = now / ${LASTS.toFixed(1)} + run.w, k = mod(floor(t), 3.0); return vec3(k, mod(k + 1.0, 3.0), smoothstep(0.9, 1.0, fract(t))); }
  float pick(vec4 run, float k) { return k < 0.5 ? run.x : k < 1.5 ? run.y : run.z; }
  float fault(float state, float seed) { float t = now + seed * 40.0; return state > 0.5 && state < 1.5 && sin(t * 1.3) + sin(t * 3.7) > 0.85 ? (sin(t * 57.0) > 0.0 ? 1.0 : 0.18) : 1.0; }`;
const HEAD = /* glsl */`
  attribute vec4 run; attribute vec3 kind; varying vec2 vUv; flat varying vec4 vRun; flat varying vec3 vKind;
  void main() { vUv = uv; vRun = run; vKind = kind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Kinds of panel: whole, one that keeps failing, one that something hit, and one with rows gone dark. */
export type Wear = 'fine' | 'failing' | 'cracked' | 'torn';
const WEARS: Wear[] = ['fine', 'failing', 'cracked', 'torn'];

let disc: THREE.DataTexture | undefined;
/** White that fades to nothing at the edge of a circle. */
function softDisc(): THREE.DataTexture {
  if (disc) return disc;
  const n = 64, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const r = Math.hypot((i % n) - 31.5, Math.floor(i / n) - 31.5) / 31.5, v = 255 * Math.max(0, 1 - r) ** 1.6; data.fill(v, i * 4, i * 4 + 4); }
  disc = new THREE.DataTexture(data, n, n); disc.magFilter = disc.minFilter = THREE.LinearFilter; disc.needsUpdate = true;
  return disc;
}

let led: THREE.ShaderMaterial | undefined, pool: THREE.ShaderMaterial | undefined;
function ledMaterial(): THREE.ShaderMaterial {
  return (led ??= new THREE.ShaderMaterial({
    uniforms: { ads: { value: pictures() }, now: adTime }, toneMapped: false, vertexShader: HEAD,
    fragmentShader: /* glsl */`
      precision highp sampler2DArray; uniform sampler2DArray ads; varying vec2 vUv; flat varying vec4 vRun; flat varying vec3 vKind; ${CLOCK}
      vec2 hash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      void main() {
        vec2 size = vKind.yz, at = vUv * size, uv = vUv; float state = floor(vKind.x / 10.0), shape = mod(vKind.x, 10.0), seed = vRun.w, dark = 1.0;
        // Built from square modules, half a metre wide.
        vec2 module = floor(at / 0.5), dice = hash(module + seed * 91.0);
        if (state > 0.5) {
          float tear = step(0.93, hash(vec2(floor(at.y * 5.0), floor(now * 9.0) + seed)).x) * step(0.4, sin(now * 0.9 + seed * 9.0));
          uv.x = fract(uv.x + tear * 0.13);
        }
        if (state > 1.5) {
          if (dice.x > 0.9) uv += (dice - 0.5) * 0.3;
          if (dice.y > (state > 2.5 ? 0.62 : 0.88)) dark = step(0.985, hash(module + floor(now * 7.0)).x) * 0.5;
        }
        uv = (fract(uv) - 0.5) * (1.0 - 0.02 * sin(now * 0.4 + seed * 20.0)) + 0.5;
        vec3 clock = onAir(vRun);
        // The next one comes in module by module.
        float come = step(0.02 + hash(module * 1.7 + 3.0).x * 0.5 + vUv.x * 0.45, clock.z), id = pick(vRun, come > 0.5 ? clock.y : clock.x);
        vec3 c = texture(ads, vec3(uv.x, 1.0 - uv.y, id * ${SHAPES.length.toFixed(1)} + shape)).rgb;
        float sheen = exp(-pow((vUv.x + vUv.y * 0.35 - fract(now / 9.0 + seed) * 2.6 + 0.6) * 7.0, 2.0)); c += c * sheen * 0.5;
        // Diodes, 2 cm apart, seen only from close by.
        vec2 dot2 = abs(fract(at / 0.022) - 0.5), wide = fwidth(at / 0.022); float fine = smoothstep(0.7, 0.25, max(wide.x, wide.y));
        c *= mix(1.0, 1.7 * smoothstep(0.52, 0.2, length(dot2)), fine);
        vec2 joint = min(fract(at / 0.5), 1.0 - fract(at / 0.5)) * 0.5; c *= 0.82 + 0.18 * smoothstep(0.0, 0.012 + fwidth(at.x), min(joint.x, joint.y));
        c = c * 1.7 + vec3(0.006, 0.007, 0.01);
        if (state > 1.5) {
          // Cracks run out from where it was hit.
          vec2 hit = size * (0.25 + 0.5 * hash(vec2(seed, 5.0))), d = at - hit; float a = atan(d.y, d.x), r = length(d), web = 1.0;
          for (int i = 0; i < 9; i++) { float q = float(i) * 0.698 + hash(vec2(float(i), seed)).x * 0.6, bend = 0.16 * sin(r * 3.1 + float(i) * 2.0); web = min(web, abs(sin((a - q - bend) * 0.5)) * r * 2.0 + r * 0.012); }
          web = min(web, abs(r - 0.32 - 0.05 * sin(a * 5.0))); c = mix(vec3(0.0), c, smoothstep(0.012, 0.03, web)); c += vec3(0.6, 0.8, 1.0) * smoothstep(0.2, 0.0, r) * 0.25;
        }
        gl_FragColor = vec4(c * dark * fault(state, seed), 1.0);
      }`,
  }));
}
/** Light from a panel on the ground or the wall: it brightens what is there and leaves black things black, like spill() in kit.ts. */
function poolMaterial(): THREE.ShaderMaterial {
  return (pool ??= new THREE.ShaderMaterial({
    uniforms: { now: adTime, soft: { value: softDisc() }, glows: { value: IDS.map((id) => new THREE.Vector3(...ADS[id].glow)) } }, toneMapped: false, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: HEAD,
    fragmentShader: /* glsl */`
      uniform sampler2D soft; uniform vec3 glows[${IDS.length}]; varying vec2 vUv; flat varying vec4 vRun; flat varying vec3 vKind; ${CLOCK}
      void main() { vec3 clock = onAir(vRun), a = glows[int(pick(vRun, clock.x))], b = glows[int(pick(vRun, clock.y))]; vec4 s = texture2D(soft, vUv); gl_FragColor = vec4(mix(a, b, clock.z) * vKind.y * fault(floor(vKind.x / 10.0), vRun.w) * s.r, 0.0); }`,
  }));
}

function panel(w: number, h: number, run: [number, number, number, number], kind: [number, number, number], material: THREE.Material): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, h), fill = (v: number[]) => new THREE.BufferAttribute(new Float32Array(Array.from({ length: 4 }, () => v).flat()), v.length);
  g.setAttribute('run', fill(run)); g.setAttribute('kind', fill(kind));
  return new THREE.Mesh(g, material);
}

export interface Screen { ads: [AdId, AdId, AdId]; /** 0 to 1: where in their round they are. */ seed: number; wear?: Wear }
/** The lit face of a screen, facing +z. */
export function screenFace(w: number, h: number, { ads, seed, wear = 'fine' }: Screen): THREE.Mesh {
  const shape = SHAPES.reduce((best, s, i) => (Math.abs(Math.log(s / (w / h))) < Math.abs(Math.log(SHAPES[best] / (w / h))) ? i : best), 0), [a, b, c] = ads.map((id) => IDS.indexOf(id));
  return panel(w, h, [a, b, c, seed * 3], [WEARS.indexOf(wear) * 10 + shape, w, h], ledMaterial());
}
/** The light it throws, as a flat patch facing +z. Turn it onto the ground or a wall. */
export function screenGlow(w: number, h: number, { ads, seed, wear = 'fine' }: Screen, power = 3): THREE.Mesh {
  const [a, b, c] = ads.map((id) => IDS.indexOf(id));
  return panel(w, h, [a, b, c, seed * 3], [WEARS.indexOf(wear) * 10, power, 0], poolMaterial());
}
