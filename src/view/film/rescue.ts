import * as THREE from 'three';
import { hasHelicopter, Helicopter } from '../../assets/helicopter';
import { hasCrows } from '../../assets/crows';
import { hasPeople } from '../../assets/people';
import { BEATS, SHOTS, shotAt, type ShotId } from '../../data/rescue';
import { Crew } from './crew';
import { Crowd } from './crowd';
import { Lens } from './lens';
import { Hero, Rig } from './rig';
import { RoofSet } from './roof';
import { FlightSet } from './flight';
import type { Film, FilmStage } from './stage';

export const hasRescue = hasHelicopter && hasCrows && hasPeople;

/** What both halves of the film share. */
export interface Kit { on: FilmStage; rig: Rig; lens: Lens; heli: Helicopter; crew: Crew; hero: Hero; crowd: Crowd }
/** One place the film plays in. `cut` sets a shot up, and `step` moves it on: `s` is seconds since the cut, `t` seconds of the film. */
export interface FilmSet { enter(): void; leave(): void; cut(id: ShotId): void; step(s: number, dt: number, t: number): void; scene: THREE.Scene }

const FIRST_IN_SKY = SHOTS.findIndex((s) => s.id === 'away');

/** Plays the whole film. Whoever starts it says what time it is, so that picture and sound stay together. */
export class Rescue implements Film {
  private readonly kit: Kit;
  private readonly roof: RoofSet;
  private readonly flight: FlightSet;
  private set: FilmSet | null = null;
  private shot: ShotId | null = null;
  private at = 0;
  /** Seconds of the film, given by the sound. */
  clock: (() => number) | null = null;
  black = false;

  constructor(private readonly on: FilmStage) {
    const heli = new Helicopter();
    this.kit = { on, rig: new Rig(), lens: new Lens(), heli, crew: new Crew(heli), hero: new Hero(on), crowd: new Crowd() };
    this.roof = new RoofSet(this.kit);
    this.flight = new FlightSet(this.kit);
  }

  /** Sets every shot up in turn, so that its shaders can be asked for. */
  *looks(): Generator<{ scene: THREE.Scene; camera: THREE.Camera }> { for (const s of SHOTS) { this.to(s.from + 0.6); yield { scene: this.set!.scene, camera: this.kit.rig.camera }; } this.stop(); }

  /** Draws one picture of every shot's cast, so that nothing has to be made ready while it plays. */
  *rehearse(): Generator<void> { for (const s of SHOTS) { this.to(s.from + 0.6); this.show(); yield; } this.stop(); }

  /** Moves on to a moment. Going back or far ahead starts that shot over and runs it up to there. */
  to(t: number, dt = 1 / 60): void {
    const { id, from } = shotAt(t);
    if (id !== this.shot || t < this.at) {
      const next = SHOTS.findIndex((s) => s.id === id) < FIRST_IN_SKY ? this.roof : this.flight;
      if (next !== this.set) { this.set?.leave(); this.set = next; next.enter(); }
      this.shot = id; this.at = from; this.kit.lens.cut(); this.kit.rig.shake = 0;
      this.set.cut(id);
      this.set.step(0, 0, from);
    }
    // Bodies and smoke are moved on in small steps, whatever the pictures do.
    while (this.at < t - 1e-4) { const h = Math.min(Math.max(dt, 1 / 60), t - this.at, 1 / 30); this.at += h; this.set!.step(this.at - from, h, this.at); }
  }

  draw(dt: number): void {
    const t = this.clock ? this.clock() : this.at + dt;
    this.black = t >= BEATS.black;
    if (this.black || t < 0) { const { renderer, post } = this.on; renderer.setRenderTarget(post.out); renderer.clear(); return; }
    this.to(t); this.show();
  }

  show(): void {
    const { on: { post, renderer }, rig, lens } = this.kit, { domElement: c } = renderer;
    rig.aspect(c.width / c.height); rig.camera.updateProjectionMatrix();
    post.lens = lens; post.hurt = 0;
    post.render(this.set!.scene, rig.camera, this.at);
  }

  stop(): void { this.set?.leave(); this.set = null; this.shot = null; this.at = 0; this.on.post.lens = null; this.on.post.slow = 0; }
}
