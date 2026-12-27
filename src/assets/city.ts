import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isCity, NETWORK, NEWS } from '../data/city';
import type { BuildingDef } from '../data/level';
import type { PropId } from '../data/props';
import { rad, type Rng } from '../sim/math';
import { ADS, adTime, drawAd, line, screenFace, screenGlow, type AdId, type Screen } from './ads';
import { drawBroadcast, drawDifficulties, drawLogo, FONT, NAVY, RED } from './broadcast';
import { Kit, mergeModels } from './kit';
import { hasModel } from './models';

/**
 * The great city's center in level 6: signs, screens and posters on the models of art/city.py, the skyscrapers above them, and the giant screen with the news.
 * The skyscrapers are only there while the camera looks up.
 */
type G = CanvasRenderingContext2D;
const SERIF = '"Bodoni MT", "Didot", "Palatino Linotype", Georgia, serif', SHOW = '"Rockwell Extra Bold", "Rockwell", "Bookman Old Style", Georgia, serif';
const ROUNDS: [AdId, AdId, AdId][] = [['perfume', 'phone', 'monogram'], ['watch', 'lipstick', 'champagne'], ['bag', 'ring', 'musical'], ['shades', 'watch', 'alert'], ['lipstick', 'perfume', 'stocks'], ['ring', 'champagne', 'phone'], ['musical', 'bag', 'shades'], ['phone', 'monogram', 'lipstick']];
const dice = (seed: string) => { let n = 7; for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0; return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32); };

const pictures = new Map<string, THREE.Material>();
/** A flat picture facing +z. `power` above 0 makes it shine. */
export function plane(key: string, w: number, h: number, power: number, draw: (g: G, w: number, h: number, luck: () => number) => void, dots = 90, clear = false): THREE.Mesh {
  let m = pictures.get(key);
  if (!m) {
    const c = document.createElement('canvas'); c.width = Math.round(w * dots); c.height = Math.round(h * dots); draw(c.getContext('2d')!, c.width, c.height, dice(key));
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    m = power ? new THREE.MeshBasicMaterial({ map, color: new THREE.Color(power, power, power), transparent: clear, depthWrite: !clear }) : new THREE.MeshStandardMaterial({ map, roughness: 0.7, transparent: clear, alphaTest: clear ? 0.4 : 0 });
    pictures.set(key, m);
  }
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}
/** Lettering that glows, with nothing behind it. */
export function letters(text: string, w: number, h: number, ink: string, font = SERIF, power = 1.9, air = 0.1, weight = 700): THREE.Mesh {
  return plane(`l|${text}|${w}|${ink}`, w, h, power, (g, W, H) => { g.fillStyle = ink; g.shadowColor = ink; g.shadowBlur = H * 0.08; line(g, text, W / 2, H * 0.78, W * 0.94, H * 0.8, font, air, weight); }, 90, true);
}
/** A shop's sign: a board with letters, lit from within. */
export function board(text: string, w: number, h: number, back: string, ink: string, font = FONT, power = 1.3, small = ''): THREE.Mesh {
  return plane(`b|${text}|${w}|${back}`, w, h, power, (g, W, H, luck) => {
    const shade = g.createLinearGradient(0, 0, 0, H); g.fillStyle = back; g.fillRect(0, 0, W, H); shade.addColorStop(0, 'rgba(255,255,255,.18)'); shade.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = shade; g.fillRect(0, 0, W, H);
    g.fillStyle = ink; line(g, text, W / 2, H * (small ? 0.62 : 0.76), W * 0.92, H * (small ? 0.58 : 0.72), font, 0.01, 800); if (small) line(g, small, W / 2, H * 0.89, W * 0.8, H * 0.2, FONT, 0.05, 600);
    grime(g, W, H, luck, 0.5);
  });
}
function grime(g: G, w: number, h: number, luck: () => number, much: number): void {
  for (let i = 0; i < 70 * much; i++) { const x = luck() * w, long = h * (0.1 + luck() * 0.7), run = g.createLinearGradient(0, 0, 0, long); run.addColorStop(0, 'rgba(20,16,12,.34)'); run.addColorStop(1, 'rgba(20,16,12,0)'); g.fillStyle = run; g.fillRect(x, 0, 1 + luck() * w * 0.012, long); }
}
/** A paper ad behind dirty glass: torn, wrinkled, and somebody bled on some of them. */
function poster(id: AdId, w: number, h: number, take = 0, power = 1.05): THREE.Mesh {
  return plane(`p|${id}|${take}|${w}`, w, h, power, (g, W, H, luck) => {
    drawAd(g, id, 0, 0, W, H);
    for (let i = 0; i < 5; i++) { const x = luck() * W, fold = g.createLinearGradient(x - 9, 0, x + 9, 0); fold.addColorStop(0, 'rgba(255,255,255,0)'); fold.addColorStop(0.45, 'rgba(255,255,255,.13)'); fold.addColorStop(0.55, 'rgba(0,0,0,.3)'); fold.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = fold; g.fillRect(x - 9, 0, 18, H); }
    // Paper gone from a corner or the edge, and the bare backing under it.
    for (let i = 0; i < 1 + take % 3; i++) {
      const cx = luck() > 0.5 ? W : 0, cy = luck() * H, r = W * (0.16 + luck() * 0.24); g.beginPath(); for (let a = 0; a < 6.28; a += 0.28) { const q = r * (0.6 + luck() * 0.6); g[a ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q * 1.5); } g.closePath(); g.fillStyle = '#e4ddcf'; g.fill(); g.save(); g.clip(); g.fillStyle = '#8d8678'; g.translate(cx > 0 ? 7 : -7, 5); g.fill(); g.restore();
    }
    if (take % 2) { // A hand that slid down.
      const x = W * (0.3 + luck() * 0.4), y = H * (0.3 + luck() * 0.25); g.fillStyle = 'rgba(96,6,4,.86)'; g.beginPath(); g.ellipse(x, y, W * 0.07, W * 0.08, 0, 0, 7); g.fill();
      for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.42, fx = x + Math.sin(a) * W * 0.13, fy = y - Math.cos(a) * W * 0.14; g.lineWidth = W * 0.032; g.lineCap = 'round'; g.strokeStyle = 'rgba(96,6,4,.86)'; g.beginPath(); g.moveTo(x + Math.sin(a) * W * 0.05, y - Math.cos(a) * W * 0.05); g.lineTo(fx, fy); g.stroke(); const run = g.createLinearGradient(0, y, 0, y + H * 0.4); run.addColorStop(0, 'rgba(96,6,4,.7)'); run.addColorStop(1, 'rgba(96,6,4,0)'); g.fillStyle = run; g.fillRect(x + (i - 2) * W * 0.035, y, W * 0.024, H * (0.15 + luck() * 0.28)); }
    }
    for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(80,5,4,.8)'; g.beginPath(); g.arc(luck() * W, H * (0.5 + luck() * 0.5), 1 + luck() ** 3 * W * 0.03, 0, 7); g.fill(); }
    grime(g, W, H, luck, 0.7);
  }, 110);
}

let chase: THREE.ShaderMaterial | undefined, dark: THREE.MeshStandardMaterial | undefined;
/** A row of light bulbs, `w` metres long, that run after each other. A few have burst. */
function bulbs(w: number, h = 0.16): THREE.Mesh {
  chase ??= new THREE.ShaderMaterial({
    uniforms: { now: adTime }, toneMapped: false, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float now; varying vec2 vUv;
      void main() { float n = floor(vUv.x), on = step(0.12, fract(sin(n * 12.9898) * 43758.5453)) * (0.35 + 0.65 * step(0.34, fract((n - floor(now * 7.0)) / 3.0))), r = length(vec2(fract(vUv.x) - 0.5, vUv.y - 0.5)); gl_FragColor = vec4(vec3(1.0, 0.72, 0.34) * (2.6 * smoothstep(0.34, 0.16, r) + 0.5 * smoothstep(0.5, 0.2, r)) * on, smoothstep(0.5, 0.3, r)); }`,
  });
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, n = Math.round(w / h); for (let i = 0; i < 4; i++) uv.setX(i, uv.getX(i) * n);
  return new THREE.Mesh(g, chase);
}
const casing = () => (dark ??= new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.55, metalness: 0.4 }));
function box(w: number, h: number, d: number): THREE.Mesh { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), casing()); }

/** Puts something on a building: metres from its middle on the ground, +z toward the street, turned by `turn` and leaning by `lean` degrees. */
type Put = (o: THREE.Object3D, x: number, y: number, z: number, turn?: number, lean?: number) => void;
interface Look { put: Put; screen(w: number, h: number, x: number, y: number, z: number, ads: [AdId, AdId, AdId], wear?: Screen['wear'], glow?: number): void; /** 1 or -1: the end of the front that is nearer to the camera, for streets that run up the screen. */ near: number; luck: () => number }

/** A screen that stands out from the wall like a flag, for streets that run up the screen. */
function blade({ put, near, luck }: Look, x: number, y: number, z: number, w: number, h: number, ads: [AdId, AdId, AdId], wear: Screen['wear'] = 'fine'): void {
  if (!near) return;
  const s: Screen = { ads, seed: luck(), wear };
  put(box(0.3, h + 0.2, w + 0.16), x, y, z + w / 2 + 0.15); put(screenFace(w, h, s), x + near * 0.17, y, z + w / 2 + 0.15, near * 90); put(screenFace(w, h, { ...s, seed: s.seed + 0.3 }), x - near * 0.17, y, z + w / 2 + 0.15, near * -90);
  put(screenGlow(9, 7, s, 2.2), x + near * 3, 0.14, z + 2.5, 0, -90);
}
/** A shop with the letters of its name over the door. */
const house = (name: AdId, ads: [AdId, AdId, AdId], ink: string, wear?: Screen['wear']) => (l: Look) => {
  const { brand, font, wide } = ADS[name];
  l.put(letters(brand, 7.6, 0.95, ink, font, 1.8, wide), 0, 4.2, 6.42); l.screen(13.1, 7.3, 0, 8.65, 6.33, ads, wear, 3.4); blade(l, 7 * (l.near || 1), 7.4, 6.2, 1.7, 5.2, [name, ads[1], ads[2]]);
};
const shop = (name: AdId, ink: string, state: Screen['wear'] = 'fine') => (l: Look) => {
  const { brand, font, wide } = ADS[name]; l.put(letters(brand, 7.4, 0.86, ink, font, 1.9, wide), 0, 3.83, 6.18); blade(l, 4.4 * (l.near || 1), 7.6, 6.1, 1.4, 4.6, ROUNDS[(brand.length * 3) % 8], state);
  l.put(screenGlow(9, 5, { ads: [name, name, name], seed: 0 }, 1.6), 0, 0.14, 8.4, 0, -90);
};
const office = (name: string, n: number) => (l: Look) => { l.put(letters(name, 7, 0.62, '#dfe8f4', FONT, 1.5, 0.16, 600), 0, 4.08, 6.24); blade(l, 8.4 * (l.near || 1), 7.8, 6.1, 1.8, 5.6, ROUNDS[n], n % 2 ? 'failing' : 'fine'); };
const hotel = (name: string, ink: string) => (l: Look) => {
  l.put(letters(name, 4.5, 0.44, ink, SERIF, 1.9, 0.14), 0, 3.57, 8.48);
  if (l.near) { l.put(box(0.26, 5.4, 1.1), l.near * 6.7, 8.2, 6.7); for (const s of [1, -1]) l.put(plane(`hotel|${ink}`, 1, 5.2, 1.7, (g, W, H) => { g.fillStyle = '#16090a'; g.fillRect(0, 0, W, H); g.fillStyle = ink; [...'HOTEL'].forEach((c, i) => line(g, c, W / 2, H * (0.17 + i * 0.185), W * 0.7, H * 0.17, SERIF, 0, 700)); g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(6, 6, W - 12, H - 12); }), l.near * 6.7 + s * 0.14, 8.2, 6.7, s * 90); }
  l.put(screenGlow(9, 7, { ads: ['champagne', 'champagne', 'champagne'], seed: 0 }, 2.2), 0, 0.14, 8.4, 0, -90);
};
const small = (name: string, back: string, ink: string, sub: string, a: number, b: number, wear: Screen['wear'], more?: (l: Look) => void) => (l: Look) => {
  l.put(board(name, 8.6, 1.3, back, ink, FONT, 1.25, sub), 0, 4.05, 6.14); l.screen(8.3, 2.95, 0, 6.54, 6.24, ROUNDS[a], wear, 2.6); l.screen(8.3, 2.95, 0, 9.76, 6.24, ROUNDS[b], 'fine', 1.6); blade(l, 4.2 * (l.near || 1), 6.4, 6.1, 1.2, 3.6, ROUNDS[(a + 3) % 8]); more?.(l);
};
const stage = (over: string, title: string, under: string, ads: [AdId, AdId, AdId], ink: string) => (l: Look) => {
  const front = (text: string, sub: string, w: number) => plane(`m|${text}|${w}`, w, 1.36, 1.5, (g, W, H, luck) => {
    const lit = g.createLinearGradient(0, 0, 0, H); lit.addColorStop(0, '#fff3d4'); lit.addColorStop(1, '#f2d9a2'); g.fillStyle = lit; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(80,60,30,.35)'; g.lineWidth = 2; for (const y of [0.34, 0.68]) { g.beginPath(); g.moveTo(0, H * y); g.lineTo(W, H * y); g.stroke(); }
    g.fillStyle = '#1a1210'; line(g, text, W / 2, H * 0.6, W * 0.92, H * 0.56, SHOW, 0, 800); g.fillStyle = '#a3131a'; line(g, sub, W / 2, H * 0.92, W * 0.86, H * 0.24, FONT, 0.03, 700); grime(g, W, H, luck, 0.4);
  });
  l.put(front(title, under, 4.36), 0, 4.05, 6.79); for (const s of [1, -1]) { l.put(front(s > 0 ? title : over, s > 0 ? over : under, 4.84), s * 4.6, 4.05, 6.29, s * 11.8); for (const y of [3.27, 4.86]) l.put(bulbs(4.84), s * 4.61, y, 6.35, s * 11.8); l.put(bulbs(4.2), s * 7.1, 4.86, 3.7, s * 90); }
  for (const y of [3.27, 4.86]) l.put(bulbs(4.4), 0, y, 6.86);
  l.screen(4.7, 4.9, 0, 8.05, 3.75, ads, 'fine', 0); for (const x of [-2.45, 2.45]) l.put(bulbs(5.1), x, 8.05, 3.8, 0, 0);
  l.put(letters(over, 8, 0.8, ink, SHOW, 1.8, 0.04), 0, 5.35, 6.4);
  for (const [i, x] of [-7.4, -5.35, 5.35, 7.4].entries()) l.put(poster((['musical', ads[1], ads[2], 'musical'] as AdId[])[i], 1.5, 2.1, i, 1.1), x, 1.7, 3.64);
  // Warm light from a hundred bulbs falls on the pavement below.
  l.put(screenGlow(17, 9, { ads: ['champagne', 'champagne', 'champagne'], seed: 0 }, 5), 0, 0.14, 5.8, 0, -90); l.put(screenGlow(15, 6, { ads: ['champagne', 'champagne', 'champagne'], seed: 0 }, 3), 0, 2, 3.58);
};
const site = (n: number) => (l: Look) => {
  l.put(plane(`site${n}`, 4.9, 1.9, 0, (g, W, H, luck) => { g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, W, H); g.fillStyle = '#16304a'; g.fillRect(0, H * 0.66, W, H * 0.34); line(g, 'LUXURY LOFTS', W / 2, H * 0.3, W * 0.8, H * 0.26, SERIF, 0.08, 700); g.fillStyle = '#5a5a58'; line(g, 'FROM 4.9 MILLION. BRAINS NOT INCLUDED.', W / 2, H * 0.52, W * 0.86, H * 0.12, FONT, 0.02, 600); g.fillStyle = '#fff'; line(g, 'ANOTHER TOWER BY NORTHBRIDGE', W / 2, H * 0.88, W * 0.84, H * 0.14, FONT, 0.05, 700); grime(g, W, H, luck, 1.4); }), n === 2 ? -4.9 : 2.3, 1.25, 6.12);
  l.put(poster((['shades', 'bag', 'perfume'] as AdId[])[n - 1], 1.1, 1.7, n, 0), n === 2 ? 3 : -7.6, 1.3, 6.12); l.put(poster('musical', 1.1, 1.7, n + 1, 0), n === 2 ? 4.2 : -6.4, 1.3, 6.12);
};

const LOOKS: Record<string, (l: Look) => void> = {
  flagship1: house('perfume', ['perfume', 'monogram', 'champagne'], '#ffdf9e'), flagship2: house('watch', ['watch', 'shades', 'phone'], '#e8eeff'), flagship3: house('bag', ['bag', 'monogram', 'lipstick'], '#fff0e0', 'failing'), flagship4: house('ring', ['ring', 'perfume', 'alert'], '#dcfff0'),
  boutique1: shop('shades', '#fff4dc'), boutique2: shop('lipstick', '#ff5a5a', 'failing'), boutique3: shop('phone', '#ffffff'), boutique4: shop('champagne', '#ffe2a0', 'cracked'),
  lobby1: office('NORTHBRIDGE CAPITAL', 4), lobby2: office('HALVORSEN & PIKE', 5), lobby3: office('MERIDIAN TOWER', 7), grandhotel1: hotel('THE BELVEDERE', '#ffd68a'), grandhotel2: hotel('THE ASTORIAN', '#ff6a5a'),
  corner1: small("GINO'S FAMOUS PIZZA", '#a5140e', '#fff2d0', 'THE ORIGINAL ORIGINAL. SINCE 2019', 0, 3, 'fine'), corner2: small('CITY GIFTS', '#f0c018', '#b5121a', 'T-SHIRTS  3 FOR 10   LUGGAGE   REGRETS', 6, 1, 'cracked'),
  corner3: small('VITALE PHARMACY', '#0c5a34', '#f4fff6', 'OPEN 24 HOURS', 2, 5, 'failing', (l) => l.put(plane('cross', 1.2, 1.2, 2, (g, W, H) => { g.fillStyle = '#28ff7a'; g.fillRect(W * 0.35, H * 0.06, W * 0.3, H * 0.88); g.fillRect(W * 0.06, H * 0.35, W * 0.88, H * 0.3); }, 60, true), 3.6, 2.6, 6.2)),
  corner4: small('FLASH CAMERA', '#14245c', '#ffe23a', 'ELECTRONICS   EVERYTHING MUST GO, SO MUST YOU', 7, 4, 'torn'),
  ledwall1: ({ screen }) => screen(11.7, 8.4, 0, 9.25, 6.3, ['musical', 'perfume', 'bag'], 'cracked', 4.2), ledwall2: ({ screen }) => { screen(5.8, 8.4, -2.95, 9.25, 6.3, ['lipstick', 'watch', 'ring'], 'fine', 3); screen(5.8, 8.4, 2.95, 9.25, 6.3, ['phone', 'champagne', 'bag'], 'failing', 3); },
  ledwall3: ({ screen }) => { screen(11.7, 4, 0, 11.45, 6.3, ['stocks', 'alert', 'monogram'], 'fine', 2); screen(5.8, 4.3, -2.95, 7.2, 6.3, ['ring', 'shades', 'perfume'], 'torn', 3); screen(5.8, 4.3, 2.95, 7.2, 6.3, ['watch', 'lipstick', 'phone'], 'fine', 3); },
  theater1: stage('THE ORPHEUM', 'BITE!', 'NOW IN ITS 9TH YEAR', ['musical', 'lipstick', 'champagne'], '#ff5a48'), theater2: stage('LYRIC HALL', 'THE PHANTOM LIMB', 'HELD OVER BY POPULAR DEMAND', ['shades', 'musical', 'watch'], '#7ab4ff'),
  theater3: stage('THE PALACE', 'DEAD ON OPENING NIGHT', '"IT GOT UNDER MY SKIN"', ['phone', 'ring', 'musical'], '#ffd070'), theater4: stage('MAJESTIC', 'THE LAST ENCORE', 'TONIGHT 8 PM   NO REFUNDS', ['perfume', 'bag', 'musical'], '#5affb0'),
  steelframe1: site(1), steelframe2: site(2), steelframe3: site(3),
  newstower1: ({ put, screen }) => {
    put(plane('networksign', 14, 1.12, 1.7, (g, W, H) => { g.fillStyle = RED; g.fillRect(0, 0, W, H); drawLogo(g, W * 0.12, H * 0.12, H * 0.76); g.fillStyle = '#fff'; line(g, NETWORK.name, W * 0.3, H * 0.8, W * 0.6, H * 0.82, FONT, 0.03, 800, 'left'); }, 60), 0, 4.05, 10.64);
    screen(16.8, 7.5, 0, 9.07, 10.32, ['alert', 'stocks', 'monogram'], 'failing', 4);
  },
};
/** Colour and strength of the light in front, for the lamps that light what moves. */
const SHINE: Record<string, [color: number, power: number]> = { flagship: [0xffd9a8, 1], boutique: [0xffe2c4, 0.8], corner: [0xffb4a0, 0.9], ledwall: [0xd8b4ff, 1.2], theater: [0xffc878, 1.6], grandhotel: [0xffcf8a, 1], lobby: [0xcfe0ff, 0.7], newstower: [0xff9a90, 1.3] };

/** What hangs on a building of the city, turned with it. Null for others. */
export function citySigns(def: BuildingDef, model: string): THREE.Object3D[] {
  const look = LOOKS[model];
  if (!look || !isCity(def.look)) return [];
  const parts: THREE.Object3D[] = [], turn = rad(def.facing ?? 0), luck = dice(`${def.x0}|${def.z0}`);
  const put: Put = (o, x, y, z, more = 0, lean = 0) => { const at = new THREE.Group(); at.add(o); o.position.set(x, y, z); o.rotation.set(rad(lean), rad(more), 0, 'YXZ'); at.rotation.y = turn; parts.push(at); };
  look({ put, luck, near: def.facing === 90 ? -1 : def.facing === -90 ? 1 : 0, screen(w, h, x, y, z, ads, wear = 'fine', glow = 2) {
    const s: Screen = { ads, seed: luck(), wear }; put(screenFace(w, h, s), x, y, z);
    if (glow) put(screenGlow(w * 1.5 + 3, 11, s, glow), x, 0.14, z + 4.6, 0, -90);
  } });
  const all = mergeModels(parts); for (const m of all.children) { m.castShadow = false; const lit = (m as THREE.Mesh).material === dark || (m as THREE.Mesh).material instanceof THREE.MeshStandardMaterial; m.receiveShadow = lit; }
  return all.children.slice();
}
export function cityLight(def: BuildingDef): { color: number; power: number; out: number } | null {
  const s = isCity(def.look) ? SHINE[def.look] : undefined;
  return s ? { color: s[0], power: s[1], out: def.look === 'theater' ? -0.6 : 2 } : null;
}

/** The posters, signs and lamps of the things in its streets. Null for others. */
export function cityProp(id: PropId, rng: Rng): THREE.Group | null {
  const make = DRESSED[id];
  if (!make || !hasModel(`${id}1`)) return null;
  const pick = rng(), name = hasModel(`${id}2`) && pick > 0.5 ? `${id}2` : `${id}1`;
  const g = new Kit().model(name).build(), put: Put = (o, x, y, z, turn = 0, lean = 0) => { o.position.set(x, y, z); o.rotation.set(rad(lean), rad(turn), 0, 'YXZ'); g.add(o); };
  make(put, Math.floor(pick * 97)); return g;
}
const PAPER: AdId[] = ['perfume', 'bag', 'watch', 'musical', 'shades', 'ring', 'champagne', 'lipstick'];
const lamp = (color: string, s: number, power: number) => plane(`lamp|${color}`, s, s, power, (g, W) => { const a = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); a.addColorStop(0, '#fff'); a.addColorStop(0.5, color); a.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = a; g.fillRect(0, 0, W, W); }, 160, true);
const pool = (w: number, d: number, power: number, ad: AdId) => screenGlow(w, d, { ads: [ad, ad, ad], seed: 0 }, power);
const DRESSED: Partial<Record<PropId, (put: Put, n: number) => void>> = {
  busstop(put, n) { const a = PAPER[n % 8], b = PAPER[(n + 3) % 8]; put(poster(a, 1.76, 1.98, n % 4), 0.92, 1.36, -0.57); put(poster(a, 1.76, 1.98, n % 4), 0.92, 1.36, -0.63, 180); put(poster(b, 1.2, 2.06, (n + 1) % 4), 1.93, 1.3, 0.065, 90); put(poster(b, 1.2, 2.06, (n + 1) % 4), 1.77, 1.3, 0.065, -90); put(board('M20   42 ST CROSSTOWN', 3.9, 0.22, '#12151c', '#f2f2ea', FONT, 1), 0, 2.56, 0.85); put(pool(4.6, 3.4, 2.4, a), 0.6, 0.15, 0.6, 0, -90); },
  adkiosk(put, n) { put(poster(PAPER[n % 8], 1.16, 2.3, n % 4, 1.2), 0, 1.4, 0.168); put(poster(PAPER[(n + 5) % 8], 1.16, 2.3, (n + 2) % 4, 1.2), 0, 1.4, -0.168, 180); put(pool(3, 2.6, 2.2, PAPER[n % 8]), 0, 0.15, 1.3, 0, -90); },
  newsstand(put) { put(board('NEWS   CANDY   LOTTO', 3.2, 0.31, '#f0c018', '#8a0e0e', FONT, 1.2), 0, 2.46, 1.09); put(pool(4, 2.6, 2, 'champagne'), 0, 0.15, 1.2, 0, -90); },
  subway(put) { put(plane('subway', 2.4, 0.5, 1.3, (g, W, H, luck) => { g.fillStyle = '#101214'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; line(g, 'SUBWAY', W * 0.3, H * 0.7, W * 0.5, H * 0.52, FONT, 0.02, 700); [['1', '#d8281c'], ['7', '#a02aa8'], ['Q', '#f0c018']].forEach(([t, c], i) => { g.fillStyle = c; g.beginPath(); g.arc(W * (0.66 + i * 0.12), H / 2, H * 0.3, 0, 7); g.fill(); g.fillStyle = '#fff'; line(g, t, W * (0.66 + i * 0.12), H * 0.66, H, H * 0.44, FONT, 0, 800); }); grime(g, W, H, luck, 0.5); }), 2.53, 2.52, 0, 90); for (const z of [-1.2, 1.2]) put(lamp('#ffd890', 0.7, 1.6), 2.44, 2.88, z + 0.2); put(pool(4, 4, 2.2, 'champagne'), 2.6, 0.15, 0, 0, -90); },
  trafficlight(put, n) { const c = n % 3; for (const [x, y, z] of [[2.9, 4.45, 0.3], [0, 2.5, 0.5]]) put(lamp(['#ff3020', '#ffb020', '#30ff80'][c], 0.42, 2.2), x, y + 0.16 + (2 - c) * 0.31, z); },
  floodlight(put) { for (const x of [-0.4, 0.4]) for (const y of [3.45, 4.0]) put(plane('flood', 0.54, 0.34, 2.6, (g, W, H) => { g.fillStyle = '#fff6e0'; g.fillRect(0, 0, W, H); g.strokeStyle = '#8a8070'; g.strokeRect(2, 2, W - 4, H - 4); }), x, y - 0.02, 0.205, 0, 12); put(pool(9, 9, 3, 'champagne'), 0, 0.15, 5, 0, -90); },
  ticketbooth(put) { put(board('TICKETS', 1.3, 0.38, '#7a0f16', '#ffe2a0', SHOW, 1.4), 0, 2.53, 1.08); put(bulbs(1.3, 0.1), 0, 2.76, 1.09); put(board('BACK IN 5 MINUTES', 0.8, 0.22, '#efe9d8', '#1a1a1a', FONT, 0.9), 0, 1.5, 0.97); put(pool(4, 3.4, 3, 'champagne'), 0, 0.15, 1.4, 0, -90); },
  quarantine(put) { put(plane('health', 2.9, 0.6, 0, (g, W, H, luck) => { g.fillStyle = '#d8a818'; g.fillRect(0, 0, W, H); g.fillStyle = '#151515'; line(g, 'QUARANTINE', W / 2, H * 0.6, W * 0.9, H * 0.56, FONT, 0.04, 800); line(g, 'CITY HEALTH. PLEASE BLEED IN LINE.', W / 2, H * 0.88, W * 0.86, H * 0.22, FONT, 0.02, 600); grime(g, W, H, luck, 1); }), 0.75, 2.2, 1.98); put(pool(5, 4, 1.4, 'phone'), 0, 0.15, 0.6, 0, -90); },
  hoarding(put, n) { for (const [i, x] of [-2.3, -1.1, 0.9, 2.1].entries()) put(poster(PAPER[(n + i * 3) % 8], 1.1, 1.7, (n + i) % 4, 0), x, 1.4, 0.04); },
  newsvan(put) { for (const s of [1, -1]) put(plane('vanside', 3.3, 0.66, 0, (g, W, H, luck) => { g.fillStyle = '#d6d8dc'; g.fillRect(0, 0, W, H); drawLogo(g, W * 0.04, H * 0.22, H * 0.56); g.fillStyle = '#12183a'; line(g, NETWORK.name, W * 0.3, H * 0.56, W * 0.66, H * 0.42, FONT, 0.02, 800, 'left'); g.fillStyle = RED; line(g, 'WE NEVER SLEEP. NOW NEITHER DO THEY.', W * 0.3, H * 0.84, W * 0.66, H * 0.2, FONT, 0, 600, 'left'); grime(g, W, H, luck, 0.9); }), -0.9, 1.74, s * 1.012, s > 0 ? 0 : 180); },
  riotvan(put) { for (const s of [1, -1]) put(plane('riotside', 1.9, 0.26, 0, (g, W, H, luck) => { g.fillStyle = '#d8dadc'; g.fillRect(0, 0, W, H); g.fillStyle = '#18202c'; line(g, 'POLICE', W / 2, H * 0.84, W * 0.8, H * 0.9, FONT, 0.12, 800); grime(g, W, H, luck, 1); }), -1.0, 1.05, s * 1.112, s > 0 ? 0 : 180); },
  screenfall(put) { const s: Screen = { ads: ['alert', 'perfume', 'stocks'], seed: 0.4, wear: 'torn' }; put(screenFace(8.4, 3.6, s), 0, 1.415, 0.33, 0, -38); put(screenGlow(14, 9, s, 3), 0, 0.15, 3, 0, -90); },
};

// ---- the skyscrapers

const HAZE = new THREE.Color(0x2a2036), GLOW = new THREE.Color(0xb0563a);
const TOWER = /* glsl */`
  varying vec3 at; varying vec3 side; varying vec2 cell; flat varying vec4 look; varying float far; uniform vec3 haze, low; uniform float now;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float seed = look.x, wide = look.y, lit = look.z, kind = look.w; vec2 pitch = vec2(wide, 3.5), g = cell / pitch, n = floor(g), f = fract(g), w = fwidth(g) * 0.7;
    vec2 edge = kind > 1.5 ? vec2(0.06, 0.2) : kind > 0.5 ? vec2(0.24, 0.22) : vec2(0.12, 0.34);
    vec2 inside = smoothstep(edge - w, edge + w, f) * smoothstep(edge - w, edge + w, 1.0 - f); float pane = inside.x * inside.y * step(abs(side.y), 0.5);
    float dice = hash(n + seed * 37.0), row = hash(vec2(n.y, seed * 11.0)), on = step(1.0 - lit * (row > 0.8 ? 1.9 : row < 0.25 ? 0.15 : 1.0), dice);
    float dim = 0.4 + 0.9 * hash(n * 1.3 + seed); if (hash(n + 7.7) > 0.985) dim *= step(0.0, sin(now * 9.0 + n.x) + sin(now * 3.1));
    vec3 warm = 0.8 * mix(vec3(1.0, 0.56, 0.24), vec3(0.72, 0.86, 1.0), step(0.72, hash(n * 0.7 + seed * 3.0)));
    float up = clamp(at.y / 130.0, 0.0, 1.0), face = 0.55 + 0.45 * abs(side.z);
    vec3 stone = mix(vec3(0.007, 0.007, 0.010), vec3(0.016, 0.012, 0.010), hash(vec2(seed, 2.0))) * face, glass = mix(vec3(0.003, 0.004, 0.008), vec3(0.012, 0.014, 0.026), up) * face;
    // The screens below throw their light up the walls.
    vec3 c = mix(stone, glass, pane) + mix(low, vec3(0.5, 0.2, 0.75), hash(vec2(seed, 6.0)) * 0.7) * (0.085 * exp(-(at.y - 14.0) / 13.0)) * (0.35 + pane * 0.9) * face * (0.6 + 0.4 * sin(now * 0.45 + seed * 20.0));
    c += warm * on * pane * dim * 0.75;
    // Some floors burn.
    float burns = step(0.8, hash(vec2(seed, 9.0))) * step(abs(n.y - floor(12.0 + 16.0 * hash(vec2(seed, 4.0)))), 1.5) * step(hash(vec2(floor(n.x / 3.0), seed)), 0.5), flick = 0.6 + 0.4 * sin(now * 7.0 + n.x * 2.3) * sin(now * 4.3 + n.x);
    c += vec3(1.0, 0.34, 0.07) * burns * flick * (0.35 + 1.6 * pane);
    float air = 1.0 - exp(-max(far - 40.0, 0.0) / 190.0); gl_FragColor = vec4(mix(c, haze + low * 0.05, air * (1.0 - up * 0.25)), 1.0);
  }`;
let towers: THREE.ShaderMaterial | undefined, sky: THREE.ShaderMaterial | undefined, above: THREE.Group | null = null, below: { group: THREE.Group; dome: THREE.Object3D; wheel: THREE.Object3D } | null = null;
function towerMaterial(): THREE.ShaderMaterial {
  return (towers ??= new THREE.ShaderMaterial({ uniforms: { now: adTime, haze: { value: HAZE }, low: { value: GLOW } }, fragmentShader: TOWER, vertexShader: 'attribute vec2 wall; attribute vec4 style; varying vec3 at; varying vec3 side; varying vec2 cell; flat varying vec4 look; varying float far; void main() { at = position; side = normal; cell = wall; look = style; vec4 p = modelViewMatrix * vec4(position, 1.0); far = -p.z; gl_Position = projectionMatrix * p; }' }));
}
/** One block of a tower, its walls measured in metres for the windows. */
function block(x: number, y0: number, z: number, w: number, h: number, d: number, style: [number, number, number, number]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z), p = g.attributes.position, n = g.attributes.normal, wall = new Float32Array(p.count * 2), s = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { wall[i * 2] = Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) - z + d / 2 : p.getX(i) - x + w / 2; wall[i * 2 + 1] = p.getY(i); s.set(style, i * 4); }
  g.setAttribute('wall', new THREE.BufferAttribute(wall, 2)); g.setAttribute('style', new THREE.BufferAttribute(s, 4)); g.deleteAttribute('uv'); return g;
}

let newsCanvas: HTMLCanvasElement | undefined, newsMap: THREE.CanvasTexture | undefined, news: 'off' | 'broadcast' | 'difficulties' = 'difficulties', since = 9, drawn = -1;
function newsScreen(): THREE.Group {
  newsCanvas ??= Object.assign(document.createElement('canvas'), { width: 1024, height: 576 });
  if (!newsMap) { newsMap = new THREE.CanvasTexture(newsCanvas); newsMap.colorSpace = THREE.SRGBColorSpace; newsMap.generateMipmaps = false; newsMap.minFilter = THREE.LinearFilter; }
  const g = new THREE.Group(), put = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(NEWS.x + x, NEWS.y + y, NEWS.z + z); g.add(o); };
  put(box(NEWS.w + 0.8, NEWS.h + 0.8, 0.5), 0, 0, -0.3);
  put(new THREE.Mesh(new THREE.PlaneGeometry(NEWS.w, NEWS.h), new THREE.MeshBasicMaterial({ map: newsMap, fog: false, color: new THREE.Color(1.1, 1.1, 1.1) })), 0, 0, 0);
  const strip = plane('newsstrip', 17, 1, 1.5, (c, W, H) => { c.fillStyle = NAVY; c.fillRect(0, 0, W, H); c.fillStyle = RED; c.fillRect(0, 0, W * 0.012, H); c.fillRect(W * 0.988, 0, W * 0.012, H); drawLogo(c, W * 0.16, H * 0.16, H * 0.68); c.fillStyle = '#fff'; line(c, NETWORK.name, W * 0.31, H * 0.76, W * 0.54, H * 0.72, FONT, 0.05, 800, 'left'); }, 50);
  put(strip, 0, -NEWS.h / 2 - 1.05, 0.06); return g;
}

/** Everything above the roofs of the square, seen from the manhole. Add it once. It draws itself without the fog of the streets. */
export function skyline(): THREE.Object3D {
  const g = new THREE.Group(), stone: THREE.BufferGeometry[] = [], lit: THREE.Object3D[] = [], luck = dice('skyline'), pick = <T>(a: readonly T[]) => a[Math.floor(luck() * a.length)];
  const face = (w: number, h: number, x: number, y: number, z: number, turn = 0, wear: Screen['wear'] = luck() > 0.8 ? 'failing' : luck() > 0.85 ? 'torn' : 'fine', ads = pick(ROUNDS)) => { const m = screenFace(w, h, { ads, seed: luck(), wear }), f = box(w + 0.5, h + 0.5, 0.4), at = new THREE.Group(); f.position.z = -0.24; at.add(m, f); at.position.set(x, y, z); at.rotation.y = rad(turn); lit.push(at); };
  /** Rises in up to four steps. */
  const tower = (x: number, z: number, w: number, d: number, h: number, base = 0) => {
    const steps = 1 + Math.floor(luck() * 3.4), style: [number, number, number, number] = [luck(), 1.5 + luck() * 2, 0.1 + luck() ** 2 * 0.42, Math.floor(luck() * 3)]; let y = base, k = 1;
    for (let i = 0; i < steps; i++) { const tall = (h - base) * (i === steps - 1 ? 1 : 0.34 + luck() * 0.24) * (i ? 0.7 : 1); stone.push(block(x, y, z, w * k, Math.min(tall, h - y), d * k, style)); y += tall; k *= 0.72 + luck() * 0.14; if (y >= h) break; }
    if (luck() > 0.6) stone.push(block(x, Math.min(y, h), z, 0.5, 10 + luck() * 16, 0.5, [0, 2, 0, 0]));
  };
  // Over the buildings on both sides of the square, wall after wall of light.
  for (const s of [-1, 1]) for (const [z, w, h] of [[4, 18, 60], [-14, 16, 84], [-32, 15, 70], [-50, 16, 96]]) {
    const x = s * 28.6; tower(x, z, 12.4, w, h, 14); for (let y = 16.5; y < Math.min(h - 12, 52);) { const tall = 3.5 + luck() * 8; if (luck() > 0.22) face(w * (0.62 + luck() * 0.3), tall, x - s * 6.6, y + tall / 2, z, -s * 90); if (luck() > 0.45) { const out = 1.4 + luck() * 1.4; face(out, tall, x - s * (6.4 + out / 2), y + tall / 2, z + w / 2 - 0.4); } y += tall + 1.2; }
  }
  // The tower with the news in the middle: screen above screen.
  stone.push(block(0, 14, -56, 17.6, 40, 20, [0.31, 2.2, 0.12, 2]), block(0, 54, -57, 12.4, 38, 15, [0.31, 2.2, 0.2, 2]), block(0, 92, -57, 7, 14, 8, [0.31, 2.2, 0.3, 2]), block(0, 106, -57, 0.6, 26, 0.6, [0, 2, 0, 0]));
  face(16, 5.4, 0, 28.6, -45.5, 0, 'fine', ['perfume', 'monogram', 'watch']); face(7.7, 13, -4.15, 39.2, -45.5, 0, 'fine', ['bag', 'lipstick', 'ring']); face(7.7, 13, 4.15, 39.2, -45.5, 0, 'fine', ['phone', 'champagne', 'shades']); face(11.6, 7, 0, 60, -49.3, 0, 'failing', ['musical', 'stocks', 'alert']);
  // Down the streets on both sides of it, and behind.
  for (const s of [-1, 1]) { for (const [x, z, w, d, h] of [[30, -72, 20, 20, 110], [34, -98, 24, 24, 78], [27, -124, 20, 20, 136], [40, -150, 26, 26, 120]]) { tower(s * x, z, w, d, h * (0.85 + luck() * 0.3)); const tall = 10 + luck() * 8; face(w * 0.62, tall, s * x, 17 + tall / 2 + luck() * 6, z + d / 2 + 0.5); if (luck() > 0.3) face(w * 0.5, 7, s * x, 42 + luck() * 8, z + d / 2 + 0.5); } }
  for (let i = 0; i < 34; i++) { const z = -150 - luck() * 260, x = (luck() - 0.5) * (150 + -z * 0.9); tower(x, z, 16 + luck() * 18, 16 + luck() * 14, 60 + luck() ** 1.6 * 170); }
  const rest = mergeModels(lit); for (const m of rest.children) m.castShadow = m.receiveShadow = false;
  const walls = new THREE.Mesh(mergeGeometries(stone), towerMaterial());
  sky ??= new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { now: adTime, haze: { value: HAZE }, low: { value: GLOW } }, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 haze, low; uniform float now;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
      void main() { vec3 n = normalize(d); float up = max(n.y, 0.0); vec2 p = n.xz / (up + 0.16) * 2.2 + now * 0.012; float c = soft(p) * 0.55 + soft(p * 2.1) * 0.28 + soft(p * 4.3) * 0.17;
        vec3 sky = mix(haze + low * 0.09, vec3(0.012, 0.014, 0.03), pow(up, 0.55)); gl_FragColor = vec4(sky + (low * 0.2 + haze * 0.5) * smoothstep(0.42, 0.85, c) * (1.0 - up * 0.7), 1.0); }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), sky); dome.renderOrder = -10; dome.position.z = -60;
  g.add(dome, walls, rest, newsScreen()); g.traverse((o) => { o.frustumCulled = false; }); g.visible = false; above = g;
  const park = fair(sky);
  // What all those screens throw on the square stays, since the player walks through it.
  const square = new THREE.Group(), pools: THREE.Object3D[] = [];
  for (const [x, z, w, d, power, ads] of [[0, -36, 40, 26, 2.2, ['alert', 'phone', 'watch']], [-12, -16, 26, 26, 3, ROUNDS[0]], [12, -10, 26, 26, 3, ROUNDS[2]], [-11, 5, 24, 22, 2.6, ROUNDS[5]], [12, 9, 24, 20, 2.6, ROUNDS[7]], [14, -30, 20, 24, 2.6, ROUNDS[1]], [16, -58, 14, 26, 2.4, ROUNDS[4]]] as [number, number, number, number, number, [AdId, AdId, AdId]][]) {
    const m = screenGlow(w, d, { ads, seed: luck() }, power); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.15, z); pools.push(m);
  }
  const light = mergeModels(pools); for (const m of light.children) m.castShadow = m.receiveShadow = false;
  square.add(g, park, light); return square;
}

// ---- the fair beyond the park

/** Middle of the great wheel's axle, its size, and the height of the ground around it. The path into the park points at it. */
const WHEEL = { x: 181, y: 25, z: -560, r: 20 };
/** The amusement park in the distance, still lit, over dark treetops. It is seen from the path behind the plaza. */
function fair(over: THREE.ShaderMaterial): THREE.Group {
  // The same sky, much darker, so that the wheel shines before it.
  const sky = over.clone(); sky.uniforms.now = adTime; sky.uniforms.haze.value = new THREE.Color(0x0b0913); sky.uniforms.low.value = GLOW.clone().multiplyScalar(0.3);
  const g = new THREE.Group(), luck = dice('fair'), bulbs: { at: number[]; color: number[]; beat: number[] } = { at: [], color: [], beat: [] };
  const colors = ['#ff4a3a', '#ffb43a', '#ffe9b0', '#38c8ff', '#ff5ad0', '#5aff9a'].map((c) => new THREE.Color(c));
  const bulb = (to: typeof bulbs, x: number, y: number, z: number, c: number, size = 1, beat = 0) => { to.at.push(x, y, z); to.color.push(...colors[c % 6].toArray()); to.beat.push(size, beat); };
  const shining = new THREE.ShaderMaterial({ uniforms: { now: adTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec3 tone; attribute vec2 beat; varying vec3 c; uniform float now; void main() { c = tone * (beat.y < 0.0 ? 1.0 : 0.35 + 0.65 * step(0.4, fract(beat.y - now * 0.5))); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = beat.x * 1900.0 / -p.z; }',
    fragmentShader: 'varying vec3 c; void main() { float d = length(gl_PointCoord - 0.5) * 2.0, a = pow(max(1.0 - d, 0.0), 2.0); gl_FragColor = vec4(c * a * 2.2 + a * a * a * 0.7, 1.0); }' });
  const points = (from: typeof bulbs) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(from.at, 3)); b.setAttribute('tone', new THREE.Float32BufferAttribute(from.color, 3)); b.setAttribute('beat', new THREE.Float32BufferAttribute(from.beat, 2)); return new THREE.Points(b, shining); };
  const steel: THREE.BufferGeometry[] = [], dark = new THREE.MeshBasicMaterial({ color: 0x07070c, fog: false }), rod = (to: THREE.BufferGeometry[], a: [number, number, number], b: [number, number, number], r: number) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), way = B.clone().sub(A), long = way.length(); to.push(new THREE.CylinderGeometry(r, r, long, 5).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate(...A.add(B).multiplyScalar(0.5).toArray())); };
  // The wheel: two rims, sixteen spokes with chasing bulbs, and a car at the end of each.
  const wheel = new THREE.Group(), frame: THREE.BufferGeometry[] = [], ring = { at: [], color: [], beat: [] } as typeof bulbs, R = WHEEL.r;
  for (const r of [R, R * 0.86]) frame.push(new THREE.TorusGeometry(r, 0.16, 5, 72));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); rod(frame, [0, 0, 0], [c * R, s * R, 0], 0.1); frame.push(new THREE.BoxGeometry(1.7, 1.9, 1.4).translate(c * (R + 0.4), s * (R + 0.4), 0));
    for (let k = 2; k < 13; k++) bulb(ring, (c * R * k) / 13, (s * R * k) / 13, 0.3, i % 2 ? 1 : 0, 0.55, k / 11);
    bulb(ring, c * (R + 0.4), s * (R + 0.4), 0.9, 2 + (i % 4), 1.3, -1);
  }
  for (let i = 0; i < 112; i++) { const a = (i / 112) * Math.PI * 2; bulb(ring, Math.cos(a) * R, Math.sin(a) * R, 0.3, i % 14 < 7 ? 4 : 3, 0.8, -1); if (i % 2) bulb(ring, Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, 0.3, 2, 0.55, i / 28); }
  for (let i = 0; i < 18; i++) bulb(ring, Math.cos(i) * 2 * ((i % 3) / 3), Math.sin(i) * 2 * ((i % 3) / 3), 0.5, 2, 1.1, -1);
  wheel.add(new THREE.Mesh(mergeGeometries(frame), dark), points(ring)); wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.z);
  for (const s of [-1, 1]) { rod(steel, [WHEEL.x, WHEEL.y, WHEEL.z - 1], [WHEEL.x + s * 10, 0, WHEEL.z - 1], 0.4); for (let k = 1; k < 12; k++) bulb(bulbs, WHEEL.x + (s * 10 * k) / 12, WHEEL.y * (1 - k / 12), WHEEL.z, 2, 0.5, -1); }
  // A wooden coaster, its hills drawn with bulbs.
  const rise = (t: number) => 5 + 15 * Math.pow(Math.abs(Math.sin(t * 6.2 + 0.6)), 1.5) * (1 - t * 0.55); let last: [number, number, number] | null = null;
  for (let i = 0; i <= 90; i++) { const t = i / 90, x = WHEEL.x + 32 + t * 92, y = rise(t), z = WHEEL.z + 12 - t * 20, p: [number, number, number] = [x, y, z]; if (last) rod(steel, last, p, 0.22); if (i % 2 === 0) rod(steel, [x, 0, z], p, 0.12); bulb(bulbs, x, y + 0.6, z, i % 3 ? 1 : 2, 0.62, i / 15); last = p; }
  // A drop tower, tents and stalls with strings of bulbs between them.
  rod(steel, [WHEEL.x - 46, 0, WHEEL.z], [WHEEL.x - 46, 38, WHEEL.z], 1); for (let y = 2; y < 38; y += 1.3) for (const s of [-1, 1]) bulb(bulbs, WHEEL.x - 46 + s * 1.1, y, WHEEL.z + 1, y > 34 ? 0 : 3, 0.65, y / 13); bulb(bulbs, WHEEL.x - 46, 39.5, WHEEL.z, 0, 3, 0);
  for (let i = 0; i < 9; i++) {
    const x = WHEEL.x - 88 + i * 17 + luck() * 6, z = WHEEL.z + 22 + luck() * 14, w = 4 + luck() * 4, h = 6 + luck() * 5; steel.push(new THREE.ConeGeometry(w, h * 0.6, 10).translate(x, h * 0.7, z), new THREE.CylinderGeometry(w * 0.94, w * 0.94, h * 0.42, 10).translate(x, h * 0.21, z));
    for (let k = 0; k < 9; k++) { const a = (k / 8) * Math.PI; bulb(bulbs, x + Math.cos(a) * w, h * 0.42, z + Math.sin(a) * w, i, 0.7, k / 9); } bulb(bulbs, x, h + 0.4, z, i + 1, 1.2, -1);
    for (let k = 1; k < 12; k++) bulb(bulbs, x + (k * 17) / 12, h * 0.9 - Math.sin((k / 12) * Math.PI) * 2.4, z + 2, k, 0.5, -1);
  }
  // The glow over it all, dark ground, and treetops, darker the closer they are.
  const shine = new THREE.Mesh(new THREE.PlaneGeometry(330, 110), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 u; void main() { vec2 d = (u - vec2(0.5, 0.28)) * vec2(2.0, 2.6); gl_FragColor = vec4(mix(vec3(0.30, 0.10, 0.16), vec3(0.36, 0.19, 0.07), u.y) * pow(max(1.0 - length(d), 0.0), 1.7) * 0.6, 1.0); }' })); shine.position.set(WHEEL.x, 24, WHEEL.z - 14);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 360).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x57524c })); ground.position.set(WHEEL.x, -0.05, -480); // Lit and in the mist like the park, whose own ground ends sooner.
  const wood = new THREE.Group();
  for (const [z, tall, tone, wide] of [[-530, 9, 0x0d0b14, 260], [-470, 8.5, 0x0a0a11, 220], [-410, 7.5, 0x07080d, 170], [-362, 7, 0x040508, 120]]) {
    const v: number[] = [], top = (x: number) => { const d = Math.abs(x) / wide; return tall * (0.5 + d * 1.1) * (0.72 + 0.16 * Math.sin(x * 0.31 + z) + 0.12 * Math.sin(x * 0.83 + z * 2)) + 0.5 * Math.sin(x * 2.9) * Math.sin(x * 1.7 + z) + luck() * 0.35; };
    let y = top(-wide); for (let x = -wide; x < wide; x += 0.5) { const n = top(x + 0.5); v.push(x, -5, 0, x + 0.5, -5, 0, x + 0.5, n, 0, x, -5, 0, x + 0.5, n, 0, x, y, 0); y = n; }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); const m = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ color: tone, fog: false })); m.position.set(WHEEL.x, 0, z); wood.add(m);
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 16), sky); dome.renderOrder = -10;
  g.add(dome, shine, ground, wood, new THREE.Mesh(mergeGeometries(steel), dark), wheel, points(bulbs)); g.traverse((o) => { o.frustumCulled = false; }); g.visible = false; below = { group: g, dome, wheel }; return g;
}

/** What the big screen shows, and for how many seconds it has. */
export function setNews(show: 'off' | 'broadcast' | 'difficulties', seconds: number): void { if (show !== news) drawn = -1; news = show; since = seconds; }

const eye = new THREE.Vector3();
/** Once a frame: runs the ads, and draws the news and the towers only while they can be seen. */
export function updateCity(time: number, camera: THREE.PerspectiveCamera): void {
  adTime.value = time;
  if (!above) return;
  const top = Math.asin(camera.getWorldDirection(eye).y) + rad(camera.fov / 2), seen = top > rad(-14);
  const north = camera.position.z < -200; above.visible = seen && !north;
  if (below) { below.group.visible = seen && north; below.dome.position.copy(camera.position); below.wheel.rotation.z = time * 0.09; }
  if (!seen || north || !newsCanvas || !newsMap || (drawn >= 0 && Math.abs(since - drawn) < 1 / 31)) return;
  const g = newsCanvas.getContext('2d')!; drawn = since;
  if (news === 'broadcast') drawBroadcast(g, since); else if (news === 'difficulties') drawDifficulties(g, since); else { g.fillStyle = '#020204'; g.fillRect(0, 0, 1024, 576); }
  newsMap.needsUpdate = true;
}
