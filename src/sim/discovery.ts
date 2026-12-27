import { floorOf, type LevelDef } from '../data/level';

/** How far the player's light reaches on the map, in metres. A street is 19 m from wall to wall, so it shows whole from either side. Tunnels are 12 m wide, and their halls 28 m. */
export const LIGHT = { open: 20, tunnels: 16 } as const;
/** Metres between the spots that are remembered. */
const STEP = 1;

export interface Spot { x: number; z: number; floor: number }

/** What the player has seen of a level: a circle of light round every spot they stood on. It is never saved, so every start is in the dark. */
export class Discovery {
  readonly radius: number;
  /** In the order they were lit. Only ever grows. */
  readonly spots: Spot[] = [];
  private readonly cells = new Map<string, Spot[]>();

  constructor(private readonly level: LevelDef) { this.radius = level.sewer ? LIGHT.tunnels : LIGHT.open; }

  /** Lights up the ground round a spot. */
  light(x: number, z: number): void {
    const floor = floorOf(this.level, x);
    if (this.near(x, z, STEP).some((s) => s.floor === floor)) return;
    const spot = { x, z, floor }, key = this.key(x, z), cell = this.cells.get(key);
    this.spots.push(spot);
    if (cell) cell.push(spot); else this.cells.set(key, [spot]);
  }

  /** The floors of a building lie side by side, and light stays on its own. */
  seen(x: number, z: number): boolean {
    const floor = floorOf(this.level, x);
    return this.near(x, z, this.radius).some((s) => s.floor === floor);
  }

  private key(x: number, z: number): string { return `${Math.floor(x / this.radius)},${Math.floor(z / this.radius)}`; }

  private near(x: number, z: number, within: number): Spot[] {
    const out: Spot[] = [], r = this.radius;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const s of this.cells.get(this.key(x + i * r, z + j * r)) ?? []) if (Math.hypot(s.x - x, s.z - z) < within) out.push(s);
    }
    return out;
  }
}
