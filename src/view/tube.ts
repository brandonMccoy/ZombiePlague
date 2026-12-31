/**
 * The shape of the picture on the CRT. Points run from -1 to 1 across the window, y up. The edges of the picture bow outward, so its corners
 * lie furthest in. The same numbers bend the street (tv.ts), the glass (glass.ts), the words on the screen (curve.ts) and the mouse.
 */
export interface Point { x: number; y: number }

/** How far the corners are pulled in, as a share of half the width and of half the height. */
export const BOW = { x: 0.034, y: 0.056 };
/** Width of the frame around the glass, and radius of the glass's corners, as shares of the window's height. */
export const FRAME = 0.02, CORNER = 0.055;

/** Window to glass: 1 is the edge of the glass, and more lies on the frame. */
export const inset = (w: number, h: number): Point => ({ x: 1 / (1 - (2 * FRAME * h) / w), y: 1 / (1 - 2 * FRAME) });

/** Which point of the flat picture is seen at a point of the window. */
export function bend(p: Point, w: number, h: number): Point {
  const s = inset(w, h), x = p.x * s.x, y = p.y * s.y;
  return { x: x * (1 + BOW.x * y * y), y: y * (1 + BOW.y * x * x) };
}

/** Where in the window a point of the flat picture is seen. */
export function unbend(p: Point, w: number, h: number): Point {
  const s = inset(w, h);
  let { x, y } = p;
  for (let i = 0; i < 12; i++) [x, y] = [p.x / (1 + BOW.x * y * y), p.y / (1 + BOW.y * x * x)];
  return { x: x / s.x, y: y / s.y };
}

/** The same bend for shaders, from the window to the flat picture. */
export const BEND = /* glsl */`
  vec2 bend(vec2 p, vec2 inset) { p *= inset; return p * (1.0 + vec2(${BOW.x}, ${BOW.y}) * p.yx * p.yx); }`;

/** The CSS matrix that takes the box from 0, 0 to w, h to four corners: top left, top right, bottom right, bottom left. */
export function quad(w: number, h: number, [a, b, c, d]: readonly [Point, Point, Point, Point]): string {
  const x1 = b.x - c.x, y1 = b.y - c.y, x2 = d.x - c.x, y2 = d.y - c.y, sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y, det = x1 * y2 - x2 * y1;
  const g = (sx * y2 - x2 * sy) / det, k = (x1 * sy - sx * y1) / det;
  const m = [(b.x - a.x + g * b.x) / w, (b.y - a.y + g * b.y) / w, 0, g / w, (d.x - a.x + k * d.x) / h, (d.y - a.y + k * d.y) / h, 0, k / h, 0, 0, 1, 0, a.x, a.y, 0, 1];
  return `matrix3d(${m.map((v) => +v.toFixed(9)).join()})`;
}
