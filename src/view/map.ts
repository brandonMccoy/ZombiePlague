import { DEN } from '../data/ratden';
import { END } from '../data/bridge';
import { floorOf, type LevelDef, type Rect } from '../data/level';
import { PIER } from '../data/pier';
import { PLAYER } from '../data/player';
import type { FrameInput } from '../input/input';
import { DECK } from '../sim/collision';
import { RIVER } from '../data/docksgear';
import type { Discovery } from '../sim/discovery';
import { Outline, strip, type Loop } from '../sim/outline';
import type { World } from '../sim/world';

const TONE = { hollow: '#0c0a0c', ground: 'rgba(122, 110, 95, .34)', water: 'rgba(74, 128, 148, .45)', wall: '#e9dcc2', thing: '#978b79', ramp: 'rgba(233, 220, 194, .38)', me: '#ffbf47', goal: '#7fd07a' };
/** Metres by which corners are rounded off. */
const ROUND = 1;
/** Pixels of the mask for each metre. Its edges are soft, so it needs few. */
const FINE = 2;
/** Share of the light's radius that is fully lit. The rest fades out. */
const FULL = 0.9;
/** Metres across the minimap. */
const ACROSS = 100;
/** How many times larger than the minimap its plan is kept, and how many pixels of it make up one of the minimap's. */
const SPARE = 1.6, CRISP = 2;
/** Pixels for each metre on the large map, on a window 1080 pixels high. */
const ZOOM = { start: 9, least: 2.5, most: 26 };
/** Pixels a second the large map moves at full stick, and how many times larger it gets in a second. */
const PAN = 900, GROW = 3.2;

/** Metres. What is longer counts as a wall. */
const THING = 14;
/** Metres onto the bridge of a boss up to which the measured ground is used. */
const BRIDGE_CUT = 2;

type Pen = CanvasRenderingContext2D;
const clamp = (v: number, least: number, most: number) => Math.min(most, Math.max(least, v));
const pen = (canvas: HTMLCanvasElement) => canvas.getContext('2d')!;

/** Where the level is left, as far as the player can know. */
export function wayOut({ level, captain, ringmaster, bear, anchor, ratking, pumper, hauler, attendant, span }: World): { x: number; z: number } | null {
  const middle = (r: Rect) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
  // With these two the level ends by itself.
  if (ringmaster || bear) return null;
  if (captain) return captain.crossable ? { x: captain.pier.x + PIER.leave, z: captain.pier.z + (PIER.shore.z0 + PIER.shore.z1) / 2 } : null;
  if (anchor) return anchor.alive ? null : middle(anchor.plaza.leave);
  if (ratking) return ratking.open ? { x: ratking.den.x + DEN.ladder.x, z: ratking.den.z + DEN.ladder.z } : null;
  if (pumper) return pumper.alive ? null : level.station!.hole;
  if (hauler) return hauler.alive ? null : middle(hauler.lot.leave);
  if (attendant) return attendant.alive ? null : middle(attendant.roof.leave);
  if (span?.end != null) return { x: span.end + END.leave, z: span.z };
  return 'reach' in level.goal ? middle(level.goal.reach) : null;
}

/** Remembers in a picture where there has been light, so only new spots cost anything. */
class Mask {
  private canvas = document.createElement('canvas');
  private area: Rect | null = null;
  private done = 0;

  constructor(private readonly found: Discovery, private readonly level: LevelDef) {}

  /** Leaves only the discovered part of what `g` holds. `g` counts in metres. */
  cut(g: Pen): void {
    this.catchUp();
    if (!this.area) { g.clearRect(-1e5, -1e5, 2e5, 2e5); return; }
    const { x0, z0, x1, z1 } = this.area;
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(this.canvas, x0, z0, x1 - x0, z1 - z0);
    g.globalCompositeOperation = 'source-over';
  }

  private catchUp(): void {
    const { spots, radius: r } = this.found;
    for (; this.done < spots.length; this.done++) {
      const { x, z, floor } = spots[this.done];
      this.fit({ x0: x - r, z0: z - r, x1: x + r, z1: z + r });
      const g = pen(this.canvas), s = strip(this.level, floor), end = this.level.boss ? Infinity : s.x1, glow = g.createRadialGradient(x, z, r * FULL, x, z, r);
      glow.addColorStop(0, '#fff'); glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.setTransform(FINE, 0, 0, FINE, -this.area!.x0 * FINE, -this.area!.z0 * FINE);
      g.fillStyle = glow;
      const left = Math.max(s.x0, x - r);
      g.fillRect(left, z - r, Math.min(end, x + r) - left, r * 2);
    }
  }

  /** Makes room, with some to spare, and keeps what was there. */
  private fit(r: Rect): void {
    const a = this.area, spare = 40;
    if (a && r.x0 >= a.x0 && r.z0 >= a.z0 && r.x1 <= a.x1 && r.z1 <= a.z1) return;
    const next = { x0: Math.floor(r.x0) - spare, z0: Math.floor(r.z0) - spare, x1: Math.ceil(r.x1) + spare, z1: Math.ceil(r.z1) + spare };
    if (a) { next.x0 = Math.min(next.x0, a.x0); next.z0 = Math.min(next.z0, a.z0); next.x1 = Math.max(next.x1, a.x1); next.z1 = Math.max(next.z1, a.z1); }
    const canvas = document.createElement('canvas');
    canvas.width = (next.x1 - next.x0) * FINE; canvas.height = (next.z1 - next.z0) * FINE;
    if (a) pen(canvas).drawImage(this.canvas, (a.x0 - next.x0) * FINE, (a.z0 - next.z0) * FINE);
    this.canvas = canvas;
    this.area = next;
  }
}

/** A closed line with its corners rounded off. */
function trace(path: Path2D, points: Loop['points']): void {
  points.forEach((p, i) => {
    const a = points[(i || points.length) - 1], b = points[(i + 1) % points.length];
    const cut = (o: { x: number; z: number }) => { const d = Math.hypot(o.x - p.x, o.z - p.z) || 1, t = Math.min(ROUND, d / 2) / d; return [p.x + (o.x - p.x) * t, p.z + (o.z - p.z) * t] as const; };
    if (i) path.lineTo(...cut(a)); else path.moveTo(...cut(a));
    path.quadraticCurveTo(p.x, p.z, ...cut(b));
  });
  path.closePath();
}

/** The lines of one floor, ready to draw. `edge` goes round all the ground, `things` round what stands on it. */
interface Lines { version: number; ground: Path2D; edge: Path2D; things: Path2D }

function linesOf(outline: Outline, floor: number, level: LevelDef): Lines {
  const lines = { version: outline.version, ground: new Path2D(), edge: new Path2D(), things: new Path2D() };
  for (const { points, island } of outline.loops(floor)) {
    trace(lines.ground, points);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    // Cars and the like are no more than an obstacle. A block of houses is a wall.
    trace(island && Math.max(x1 - x0, z1 - z0) < THING ? lines.things : lines.edge, points);
  }
  if (level.boss) {
    // Its bridge goes on for as long as the fight. The rails begin where the measured ground is cut off.
    const { x, z } = level.boss, half = DECK - PLAYER.radius, far = 1e4;
    lines.ground.rect(x + BRIDGE_CUT, z - half, far, half * 2);
    for (const side of [z - half, z + half]) { lines.edge.moveTo(x + BRIDGE_CUT, side); lines.edge.lineTo(far, side); }
  }
  return lines;
}

/** Draws the ground and its edges, in metres. `pixel` is how many metres one pixel of the page is. */
function plan(g: Pen, world: World, outline: Outline, floor: number, lines: Lines, pixel: number, bold: number): void {
  const { level } = world, { storeys, woods, boss } = level;
  g.save();
  if (boss) {
    // Leaves out the line across the bridge where the measuring ends, and what lies beside it.
    const part = new Path2D(), far = 1e4;
    part.rect(-far, -far, far + boss.x + BRIDGE_CUT, far * 2);
    part.rect(boss.x + BRIDGE_CUT, boss.z - DECK, far, DECK * 2);
    g.clip(part);
    g.fillStyle = TONE.ground;
    g.save();
    const start = new Path2D(); start.rect(-far, -far, far + boss.x + BRIDGE_CUT, far * 2);
    g.clip(start); g.fill(lines.ground, 'evenodd');
    g.restore();
    g.fillRect(boss.x + BRIDGE_CUT, boss.z - DECK + PLAYER.radius, far, (DECK - PLAYER.radius) * 2);
  } else {
    if (level.docks) { g.fillStyle = TONE.water; for (const r of RIVER) g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); }
    g.fillStyle = TONE.ground;
    g.fill(lines.ground, 'evenodd');
  }
  g.lineJoin = g.lineCap = 'round';
  if (woods) {
    g.save();
    g.clip(lines.ground, 'evenodd');
    g.strokeStyle = TONE.water;
    for (const { points, r } of woods.creeks) {
      g.lineWidth = r * 2;
      g.beginPath();
      points.forEach((o, i) => (i ? g.lineTo(o.x, o.z) : g.moveTo(o.x, o.z)));
      g.stroke();
    }
    g.restore();
  }
  g.lineWidth = 1.2 * pixel * bold;
  g.strokeStyle = TONE.ramp;
  // Steps across a ramp.
  for (const r of storeys?.ramps ?? []) if (floorOf(level, r.x0) === floor) {
    g.beginPath();
    for (let z = r.z0 + 1.5; z < r.z1; z += 2) { g.moveTo(r.x0 + 1.2, z); g.lineTo(r.x1 - 1.2, z); }
    g.stroke();
  }
  g.lineWidth = 1.3 * pixel * bold;
  g.strokeStyle = TONE.thing;
  g.stroke(lines.things);
  for (const c of outline.loose) {
    g.beginPath();
    if (c.kind === 'circle') g.arc(c.x, c.z, c.r, 0, Math.PI * 2);
    else if (c.kind === 'box') {
      g.save();
      g.transform(c.cos, -c.sin, c.sin, c.cos, c.x, c.z);
      g.roundRect(-c.hx, -c.hz, c.hx * 2, c.hz * 2, Math.min(0.6, c.hx, c.hz));
      g.restore();
    }
    g.fillStyle = TONE.hollow;
    g.fill();
    g.stroke();
  }
  g.lineWidth = 2.2 * pixel * bold;
  g.strokeStyle = TONE.wall;
  g.stroke(lines.edge);
  g.restore();
}

/** The minimap in the corner, and the large map that stops the game. Both show only what has been discovered. */
export class MapView {
  private readonly small = document.getElementById('minimap') as HTMLCanvasElement;
  private readonly large = document.getElementById('bigmap') as HTMLCanvasElement;
  private readonly place = document.getElementById('map-place')!;
  private readonly floors = document.getElementById('menu-map')!;
  private readonly layer = document.createElement('canvas');
  /** The plan round the player for the minimap, finer than it is shown, and what it was drawn from. */
  private readonly sheet = { canvas: document.createElement('canvas'), x: 0, z: 0, of: '' };
  private mask!: Mask;
  private world!: World;
  private outline!: Outline;
  private lines = new Map<number, Lines>();
  private found!: Discovery;
  /** The middle of the large map, in metres, and its scale as `ZOOM` counts it. */
  private x = 0;
  private z = 0;
  private zoom = ZOOM.start;
  private floor = 0;
  /** Where the mouse was while it holds the map. */
  private grip: { x: number; y: number } | null = null;

  reset(world: World, found: Discovery): void {
    this.world = world;
    this.found = found;
    this.mask = new Mask(found, world.level);
    this.outline = new Outline(world.level, world.colliders);
    this.lines.clear();
    this.sheet.of = '';
    // Drawn now, while the level loads.
    this.outline.update(world.player.x, world.player.z);
    this.outline.loops(floorOf(world.level, world.player.x));
    this.zoom = ZOOM.start;
  }

  private size = { width: 0, height: 0 };
  private measure = 0;
  /** Draws the minimap, with the player in its middle. */
  mini(): void {
    // Asking for its size every frame would make the browser lay out the page each time.
    if (!this.size.width || --this.measure < 0) { this.size = this.small.getBoundingClientRect(); this.measure = 30; }
    const { player: p, level } = this.world, box = this.size;
    if (!box.width) return;
    this.outline.update(p.x, p.z);
    this.draw(this.small, box, p.x, p.z, box.width / ACROSS, floorOf(level, p.x), 0.8);
  }

  open(): void {
    this.grip = null;
    this.center();
  }

  private center(): void {
    const { player: p, level } = this.world;
    this.x = p.x; this.z = p.z; this.floor = floorOf(level, p.x);
  }

  /** Moves and draws the large map. Returns true once the player is done with it. */
  update(dt: number, input: FrameInput, pointer: { x: number; y: number }): boolean {
    if (input.map || input.back || input.pause) return true;
    const { level } = this.world, box = this.large.getBoundingClientRect(), unit = box.height / 1080;
    if (input.recenter) this.center();
    this.zoom = clamp(this.zoom * GROW ** (input.zoom * dt) * 1.2 ** input.zoomStep, ZOOM.least, ZOOM.most);
    const scale = this.zoom * unit, speed = (PAN * unit * dt) / scale;
    this.x += input.player.moveX * speed;
    this.z += input.player.moveZ * speed;
    if (input.grab && this.grip) {
      this.x -= ((pointer.x - this.grip.x) / 2) * box.width / scale;
      this.z += ((pointer.y - this.grip.y) / 2) * box.height / scale;
    }
    this.grip = input.grab ? { ...pointer } : null;

    const known = [...new Set(this.found.spots.map((s) => s.floor))].sort((a, b) => a - b);
    if (input.floorStep) {
      const next = known[known.indexOf(this.floor) + input.floorStep];
      if (next !== undefined) { this.x += (next - this.floor) * level.storeys!.pitch; this.floor = next; }
    }
    // Never so far that nothing discovered is left in the middle.
    const here = this.found.spots.filter((s) => s.floor === this.floor);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const s of here) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
    if (here.length) { this.x = clamp(this.x, x0, x1); this.z = clamp(this.z, z0, z1); }

    this.place.textContent = level.storeys?.decks[this.floor].name ?? '';
    this.floors.dataset.floors = known.length > 1 ? 'many' : 'one';
    this.draw(this.large, box, this.x, this.z, scale, this.floor, 1.25 * unit);
    return false;
  }

  /** Lays the kept plan under the minimap. It is drawn again only when something in it has changed, or once the player gets near its edge. */
  private lay(g: Pen, lines: Lines, floor: number, { x, z, w, h, s, sharp }: { x: number; z: number; w: number; h: number; s: number; sharp: number }): void {
    const { sheet, outline } = this, wide = Math.max(w, h) * SPARE * CRISP, half = wide / 2 / (s * CRISP), left = half - Math.max(w, h) / 2 / s;
    let of = `${lines.version} ${floor} ${s} ${wide}`;
    for (const c of outline.loose) of += ` ${c.x.toFixed(2)},${c.z.toFixed(2)}`;
    if (sheet.of !== of || Math.abs(sheet.x - x) > left || Math.abs(sheet.z - z) > left) {
      Object.assign(sheet, { of, x, z });
      const { canvas } = sheet, to = pen(canvas), fine = s * CRISP;
      canvas.width = canvas.height = Math.ceil(wide); // This wipes it as well.
      to.setTransform(fine, 0, 0, fine, wide / 2 - x * fine, wide / 2 - z * fine);
      plan(to, this.world, outline, floor, lines, sharp / s, 0.8);
    }
    const size = sheet.canvas.width / (s * CRISP);
    g.drawImage(sheet.canvas, sheet.x - half, sheet.z - half, size, size);
  }

  /** `scale` is pixels of the page for each metre, and `marks` the size of the signs on the map. */
  private draw(canvas: HTMLCanvasElement, box: { width: number; height: number }, x: number, z: number, scale: number, floor: number, marks: number): void {
    const sharp = devicePixelRatio, w = Math.round(box.width * sharp), h = Math.round(box.height * sharp), s = scale * sharp;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { layer, world } = this;
    if (layer.width !== w || layer.height !== h) { layer.width = w; layer.height = h; }
    const g = pen(layer);
    let lines = this.lines.get(floor);
    if (lines?.version !== this.outline.version) this.lines.set(floor, (lines = linesOf(this.outline, floor, world.level)));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(s, 0, 0, s, w / 2 - x * s, h / 2 - z * s);
    if (canvas === this.large) plan(g, world, this.outline, floor, lines!, sharp / s, 1.25);
    else this.lay(g, lines!, floor, { x, z, w, h, s, sharp });
    this.mask.cut(g);

    const out = pen(canvas), mark = marks * sharp, at = (o: { x: number; z: number }) => [w / 2 + (o.x - x) * s, h / 2 + (o.z - z) * s] as const;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.clearRect(0, 0, w, h);
    out.drawImage(layer, 0, 0);
    out.lineWidth = 2 * mark; out.strokeStyle = '#000'; out.lineJoin = 'round';
    const goal = wayOut(world);
    if (goal && floorOf(world.level, goal.x) === floor && this.found.seen(goal.x, goal.z)) {
      out.translate(...at(goal)); out.scale(mark, mark); out.lineWidth = 2;
      out.beginPath(); out.moveTo(0, -9); out.lineTo(9, 0); out.lineTo(0, 9); out.lineTo(-9, 0); out.closePath();
      out.fillStyle = TONE.goal; out.stroke(); out.fill();
      out.setTransform(1, 0, 0, 1, 0, 0);
    }
    const p = world.player;
    if (floorOf(world.level, p.x) !== floor) return;
    out.translate(...at(p)); out.rotate(Math.PI - p.heading); out.scale(mark, mark); out.lineWidth = 2;
    out.beginPath(); out.moveTo(0, -11); out.lineTo(8, 9); out.lineTo(0, 5); out.lineTo(-8, 9); out.closePath();
    out.fillStyle = TONE.me; out.stroke(); out.fill();
  }
}
