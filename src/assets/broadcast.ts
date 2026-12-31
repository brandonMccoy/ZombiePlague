import { NETWORK } from '../data/city';
import { COASTS } from '../data/coasts';
import { line } from './ads';
import { openImage } from './packs';

/** The news on the big screen in the city center: the anchor, pictures from all over the world, a map, and headlines that run along the bottom. Everything is made up. */
type G = CanvasRenderingContext2D;
const files = import.meta.glob<string>('./models/news/*.webp', { query: '?url&pack', import: 'default', eager: true });
const photos = new Map<string, ImageBitmap>();
/** Reads the pictures. Without them there is a stand-in for the anchor and snow for the rest. */
export async function loadNews(): Promise<void> {
  await Promise.all(Object.entries(files).map(async ([path, data]) => { photos.set(path.replace(/^.*\/|\.webp$/g, ''), await openImage(data)); }));
}

export const RED = '#c1121f', NAVY = '#0a1130', FONT = '"Bahnschrift", "Arial Narrow", Arial, sans-serif';

/** What runs along the bottom, in this order. The third and fourth are on while the camera looks. */
export const HEADLINES: readonly string[] = [
  'STAY INDOORS, UNLESS INDOORS IS BITING YOU',
  'RENT IN CITY CENTER STILL UP 12%',
  'EXPERTS: DO NOT HUG INFECTED RELATIVES, EVEN AT HOLIDAYS',
  'MAN BITTEN ON SUBWAY SAYS IT WAS "A NORMAL TUESDAY"',
  'ZOMBIES DESCRIBED AS "GOOD LISTENERS"',
  'GYM MEMBERS STILL UNABLE TO CANCEL',
  'BRAIN PRICES HIT RECORD HIGH',
  'SURVIVORS ASKED TO FILL OUT SHORT SURVEY',
];

/** The sign of the network: a red block with its number, the name beside it if `name`. Returns how wide it is. */
export function drawLogo(g: G, x: number, y: number, h: number, name = false): number {
  g.save(); g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.fillRect(x, y, h * 1.05, h); g.fillStyle = RED; g.fillRect(x + h * 1.05, y, h * 1.05, h);
  g.fillStyle = NAVY; line(g, 'PN', x + h * 0.525, y + h * 0.77, h * 0.86, h * 0.8, FONT, 0, 800); g.fillStyle = '#fff'; line(g, '24', x + h * 1.575, y + h * 0.77, h * 0.86, h * 0.8, FONT, 0, 800);
  if (name) line(g, NETWORK.name, x + h * 2.35, y + h * 0.75, h * 9, h * 0.7, FONT, 0.02, 700, 'left');
  g.restore(); return h * (name ? 8 : 2.1);
}

/** The headline over the lower third of a picture of w by h. */
export function drawLowerThird(g: G, headline: string, sub: string, w: number, h: number, tag = 'BREAKING NEWS', y = h * 0.7): void {
  g.save(); g.fillStyle = RED; g.fillRect(0, y - h * 0.062, w * 0.27, h * 0.064); g.fillStyle = '#fff'; line(g, tag, w * 0.135, y - h * 0.014, w * 0.23, h * 0.05, FONT, 0.04, 700);
  g.fillStyle = 'rgba(244,245,248,.97)'; g.fillRect(0, y, w, h * 0.125); g.fillStyle = NAVY; line(g, headline, w * 0.03, y + h * 0.097, w * 0.94, h * 0.1, FONT, -0.005, 800, 'left');
  g.fillStyle = 'rgba(10,17,48,.95)'; g.fillRect(0, y + h * 0.125, w, h * 0.06); g.fillStyle = '#ffd84a'; line(g, sub, w * 0.03, y + h * 0.17, w * 0.8, h * 0.043, FONT, 0.02, 600, 'left'); g.restore();
}

let snow: { c: OffscreenCanvas; g: OffscreenCanvasRenderingContext2D; data: ImageData } | undefined;
/** Gray squares, `cells` in a row. One small picture that is blown up, as thousands of squares one by one take far too long. */
function noise(g: G, w: number, h: number, k: number, cells = 90): void {
  const s = w / cells, rows = Math.ceil(h / s);
  if (snow?.c.width !== cells || snow.c.height !== rows) {
    const c = new OffscreenCanvas(cells, rows), ink = c.getContext('2d', { willReadFrequently: true })!;
    snow = { c, g: ink, data: ink.createImageData(cells, rows) };
  }
  const { data } = snow.data;
  for (let i = 0; i < data.length; i += 4) { const v = Math.random() * 190; data[i] = data[i + 1] = v; data[i + 2] = v * 1.05; data[i + 3] = k * 255; }
  snow.g.putImageData(snow.data, 0, 0);
  g.save(); g.imageSmoothingEnabled = false; g.drawImage(snow.c, 0, 0, cells, rows, 0, 0, cells * s, rows * s); g.restore();
}

/** Bars of color and an apology, `t` seconds after the picture broke off. */
export function drawDifficulties(g: G, t: number, w = g.canvas.width, h = g.canvas.height): void {
  g.save();
  if (t < 0.45) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.9); g.fillStyle = '#fff'; g.fillRect(0, h * ((t * 5) % 1), w, h * 0.04); g.restore(); return; }
  const bars = ['#c9c9c9', '#c8c21c', '#18bdbd', '#16b51e', '#c21cc0', '#c01a18', '#1a20be'];
  bars.forEach((c, i) => { g.fillStyle = c; g.fillRect((i * w) / 7, 0, w / 7 + 1, h * 0.72); g.fillStyle = bars[6 - i]; if (i % 2) g.fillStyle = '#111'; g.fillRect((i * w) / 7, h * 0.72, w / 7 + 1, h * 0.09); });
  g.fillStyle = '#0c0d14'; g.fillRect(0, h * 0.81, w, h * 0.19);
  g.fillStyle = NAVY; g.fillRect(w * 0.09, h * 0.21, w * 0.82, h * 0.44); g.strokeStyle = '#fff'; g.lineWidth = h * 0.008; g.strokeRect(w * 0.1, h * 0.227, w * 0.8, h * 0.406);
  g.fillStyle = '#fff'; line(g, 'TECHNICAL DIFFICULTIES', w / 2, h * 0.42, w * 0.74, h * 0.15, FONT, 0.01, 800);
  g.fillStyle = '#ffd84a'; line(g, 'PLEASE STAND BY. OUR TECHNICIAN HAS BEEN EATEN.', w / 2, h * 0.545, w * 0.7, h * 0.07, FONT, 0.02, 600);
  g.fillStyle = '#fff'; drawLogo(g, w * 0.03, h * 0.86, h * 0.085, true);
  // The picture rolls now and then.
  const roll = (t * 0.23) % 1; g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, roll * h * 1.3 - h * 0.2, w, h * 0.12);
  if (Math.sin(t * 2.3) + Math.sin(t * 5.1) > 1.5) { const y = Math.random() * h * 0.8, d = h * 0.08; g.drawImage(g.canvas, 0, y, w, d, w * 0.03, y, w, d); }
  g.restore();
}

const PLACES = ['LONDON', 'TOKYO', 'PARIS', 'SYDNEY'];
/** Where it began, and when the red gets there. */
const SEEDS: readonly (readonly [lon: number, lat: number])[] = [[-74, 41], [-0.1, 51], [139, 36], [-46, -23], [77, 28], [151, -33], [28, -26], [37, 55], [116, 40], [-99, 19], [-118, 34], [31, 30], [3, 6], [106, -6], [-88, 42], [104, 1], [13, 52], [-123, 49], [174, -37], [90, 62], [-3, 17], [55, 25]];
let land: Path2D | undefined;
/** The world going red, `k` 0 to 1. */
function world(g: G, w: number, h: number, k: number, t: number): void {
  const s = w / 360, X = (lon: number) => (lon + 180) * s, Y = (lat: number) => h * 0.44 - (lat - 18) * s * 1.18;
  const back = g.createLinearGradient(0, 0, 0, h); back.addColorStop(0, '#0b1a44'); back.addColorStop(1, '#050a1e'); g.fillStyle = back; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(110,150,255,.16)'; g.lineWidth = 1.5; for (let i = 1; i < 12; i++) { g.beginPath(); g.moveTo((i * w) / 12, 0); g.lineTo((i * w) / 12, h); g.moveTo(0, (i * h) / 7); g.lineTo(w, (i * h) / 7); g.stroke(); }
  if (!land) { land = new Path2D(); for (const c of COASTS) { for (let i = 0; i < c.length; i += 2) land[i ? 'lineTo' : 'moveTo'](X(c[i]), Y(c[i + 1])); land.closePath(); } }
  g.fillStyle = '#3f5688'; g.fill(land); g.save(); g.clip(land);
  SEEDS.forEach(([lon, lat], i) => { const r = Math.max(0, k * 1.35 - (i % 11) * 0.06) * w * 0.24; if (r <= 0) return; const a = g.createRadialGradient(X(lon), Y(lat), 0, X(lon), Y(lat), r); a.addColorStop(0, '#ff2a18'); a.addColorStop(0.75, '#d3140f'); a.addColorStop(1, 'rgba(160,10,10,0)'); g.fillStyle = a; g.fillRect(X(lon) - r, Y(lat) - r, r * 2, r * 2); });
  g.restore(); g.strokeStyle = 'rgba(190,210,255,.55)'; g.lineWidth = 1.6; g.stroke(land);
  SEEDS.slice(0, 12).forEach(([lon, lat], i) => { const r = ((t * 0.8 + i * 0.37) % 1) * h * 0.05; g.strokeStyle = `rgba(255,255,255,${1 - r / (h * 0.05)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(X(lon), Y(lat), r, 0, 7); g.stroke(); });
}

/** A man in a suit, for as long as there is no photograph of him. */
function standIn(g: G, x: number, y: number, s: number): void {
  g.fillStyle = '#1a2450'; g.beginPath(); g.moveTo(x - s * 0.42, y); g.quadraticCurveTo(x - s * 0.4, y - s * 0.38, x - s * 0.1, y - s * 0.44); g.lineTo(x + s * 0.1, y - s * 0.44); g.quadraticCurveTo(x + s * 0.4, y - s * 0.38, x + s * 0.42, y); g.fill();
  g.fillStyle = '#e8e8ec'; g.beginPath(); g.moveTo(x - s * 0.1, y - s * 0.44); g.lineTo(x + s * 0.1, y - s * 0.44); g.lineTo(x, y - s * 0.1); g.fill(); g.fillStyle = '#8a1420'; g.beginPath(); g.moveTo(x - s * 0.03, y - s * 0.4); g.lineTo(x + s * 0.03, y - s * 0.4); g.lineTo(x + s * 0.04, y - s * 0.1); g.lineTo(x - s * 0.04, y - s * 0.1); g.fill();
  g.fillStyle = '#c99a7c'; g.beginPath(); g.ellipse(x, y - s * 0.6, s * 0.13, s * 0.175, 0, 0, 7); g.fill(); g.fillStyle = '#b9bcc2'; g.beginPath(); g.ellipse(x, y - s * 0.71, s * 0.14, s * 0.09, 0, Math.PI, 0); g.fill();
}

/** Seconds the anchor speaks before the map comes on, and how long both take. */
const SPEAKS = 6.6, ROUND = 12;
/** The broadcast, `t` seconds after it began. */
export function drawBroadcast(g: G, t: number, w = g.canvas.width, h = g.canvas.height): void {
  const at = t % ROUND, map = at > SPEAKS, foot = h * 0.89;
  g.save();
  if (map) {
    const k = Math.min(1, (at - SPEAKS) / 3); world(g, w, h, k, t);
    g.fillStyle = 'rgba(8,12,34,.86)'; g.fillRect(w * 0.03, h * 0.12, w * 0.3, h * 0.15); g.fillStyle = '#ff5a4a'; line(g, 'INFECTED', w * 0.045, h * 0.165, w * 0.2, h * 0.036, FONT, 0.06, 700, 'left'); g.fillStyle = '#fff'; line(g, Math.floor(8.1e9 * (0.35 + 0.65 * k) - 3 - Math.random() * 900 * (1 - k)).toLocaleString('en-US'), w * 0.045, h * 0.245, w * 0.27, h * 0.075, FONT, 0, 800, 'left');
    drawLowerThird(g, k < 0.55 ? 'OUTBREAK REACHES EVERY CONTINENT' : 'WORLD ENDS, WEEKEND PLANS AFFECTED', 'HEALTH OFFICIALS: "WE ARE ALSO DEAD"', w, h, 'GLOBAL OUTBREAK');
  } else {
    const back = g.createLinearGradient(0, 0, w, h); back.addColorStop(0, '#13275e'); back.addColorStop(0.6, '#0a1536'); back.addColorStop(1, '#3a0a18'); g.fillStyle = back; g.fillRect(0, 0, w, h);
    // Lights of the studio, out of focus.
    for (let i = 0; i < 16; i++) { const x = ((i * 0.173 + t * 0.006) % 1.1) * w - w * 0.05, y = h * (0.06 + ((i * 0.37) % 0.6)), r = h * (0.03 + (i % 4) * 0.018); g.fillStyle = `rgba(${i % 3 ? '120,160,255' : '255,120,110'},.13)`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    // The picture from outside, in its frame.
    const fx = w * 0.45, fy = h * 0.1, fw = w * 0.52, fh = h * 0.5, n = Math.floor(t / 2.2), into = (t / 2.2) % 1, shots = [...photos.keys()].filter((k) => k.startsWith('street')), shot = photos.get(shots[n % shots.length]);
    g.save(); g.beginPath(); g.rect(fx, fy, fw, fh); g.clip(); g.fillStyle = '#10131a'; g.fillRect(fx, fy, fw, fh);
    if (shot) { const z = 1.06 + into * 0.08, sway = Math.sin(t * 3.1) * 3, sw = fw * z, sh = Math.max(fh * z, (sw * shot.height) / shot.width); g.drawImage(shot, fx - (sw - fw) / 2 + sway, fy - (sh - fh) / 2 + Math.sin(t * 4.3) * 2, sw, sh); } else noise(g, w, h, 0.5, 60);
    if (into < 0.06) { g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(fx, fy, fw, fh); } g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = h * 0.009; g.strokeRect(fx, fy, fw, fh);
    g.fillStyle = RED; g.fillRect(fx + w * 0.012, fy + h * 0.024, w * 0.075, h * 0.05); g.fillStyle = '#fff'; line(g, 'LIVE', fx + w * 0.0495, fy + h * 0.063, w * 0.06, h * 0.042, FONT, 0.05, 800);
    g.fillStyle = 'rgba(8,12,34,.85)'; g.fillRect(fx + w * 0.087, fy + h * 0.024, w * 0.13, h * 0.05); g.fillStyle = '#fff'; line(g, PLACES[n % PLACES.length], fx + w * 0.152, fy + h * 0.063, w * 0.11, h * 0.042, FONT, 0.05, 700);
    // He nods while he speaks, and blinks.
    const speaks = Math.sin(t * 11) + Math.sin(t * 17.3) * 0.7, blinks = t % 3.4 < 0.13, look = photos.get(blinks ? 'anchor-blink' : speaks > 0.6 ? 'anchor-open' : speaks > -0.2 ? 'anchor-half' : 'anchor-shut') ?? photos.get('anchor-shut'), nod = Math.sin(t * 2.6) * h * 0.004;
    const ax = w * 0.222, size = h * 0.86; if (look) { g.save(); g.beginPath(); g.rect(0, 0, w * 0.4455, h); g.clip(); g.drawImage(look, ax - size / 2, h * 0.095 + nod, size, size); g.restore(); } else standIn(g, ax, h * 0.72 + nod, h * 0.78);
    drawLowerThird(g, at < 3.6 ? 'THE DEAD NOW OUTNUMBER THE LIVING' : 'AUTHORITIES URGE CALM, THEN SCREAM', 'MORE AFTER THE BREAK, IF THERE IS AN AFTER', w, h);
  }
  // Between the two a flash of the network's red.
  const wipe = Math.abs(at - SPEAKS) < 0.18 ? 1 - Math.abs(at - SPEAKS) / 0.18 : 0; if (wipe) { g.fillStyle = `rgba(193,18,31,${wipe})`; g.fillRect(0, 0, w, h); }
  // The headlines, and the sign of the network with a clock that stopped.
  g.fillStyle = '#f4f5f8'; g.fillRect(0, foot, w, h - foot); g.fillStyle = RED; g.fillRect(0, foot, w, h * 0.006);
  g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `700 ${h * 0.068}px ${FONT}`; g.fillStyle = NAVY;
  let x = w * 0.2 - t * w * 0.185; const y = (foot + h) / 2 + h * 0.006, gap = w * 0.06;
  for (let i = 0; x < w; i++) { const text = HEADLINES[i % HEADLINES.length], wide = g.measureText(text).width; if (x + wide > 0) { g.fillStyle = NAVY; g.fillText(text, x, y); g.fillStyle = RED; g.fillRect(x + wide + gap * 0.42, y - h * 0.012, h * 0.022, h * 0.022); } x += wide + gap; }
  drawLogo(g, w * 0.03, h * 0.025, h * 0.062, true); g.fillStyle = '#fff'; line(g, '11:58 PM', w * 0.97, h * 0.075, w * 0.12, h * 0.05, FONT, 0.02, 700, 'right');
  g.restore();
}
