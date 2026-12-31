import * as THREE from 'three';
import { hasCanvas } from '../../../assets/canvas';
import { hasPeople } from '../../../assets/people';
import { ESCAPE_BEATS, ESCAPE_SHOTS, escapeShotAt, type EscapeShot } from '../../../data/escape';
import { layLand } from '../../../assets/zoo';
import { Lens } from '../lens';
import { Hero, Rig } from '../rig';
import type { FilmStage } from '../stage';
import type { Movie } from '../reel';
import { TentSet } from './tent';
import { ZooSet } from './zoo';

export const hasEscape = hasCanvas && hasPeople;

/** What both places of the film share. */
export interface EscapeKit { on: FilmStage; rig: Rig; lens: Lens; hero: Hero }
/** `cut` sets a shot up, and `step` moves it on: `s` is seconds since the cut, `t` seconds of the film. */
export interface EscapeSet { scene: THREE.Scene; enter(): void; leave(): void; cut(id: EscapeShot): void; step(s: number, dt: number, t: number): void }

const FIRST_IN_ZOO = ESCAPE_SHOTS.findIndex((s) => s.id === 'branches');

/** The film after the Ringmaster's death. Whoever starts it says what time it is, so that picture and sound stay together. */
export class Escape implements Movie {
  readonly black = ESCAPE_BEATS.black;
  private readonly kit: EscapeKit;
  private readonly tent: TentSet; private readonly zoo: ZooSet;
  private set: EscapeSet | null = null;
  private shot: EscapeShot | null = null;
  private at = 0;
  private was = { color: 0, light: 0 };

  constructor(private readonly on: FilmStage) {
    this.kit = { on, rig: new Rig(), lens: new Lens(), hero: new Hero(on) };
    this.again(); this.tent = new TentSet(this.kit); this.zoo = new ZooSet(this.kit);
  }

  again(): void { const { moon, scene } = this.on; this.was = { color: moon.color.getHex(), light: scene.environmentIntensity }; layLand(); }

  /** Sets every shot up in turn, so that its shaders can be asked for. */
  *looks(): Generator<{ scene: THREE.Scene; camera: THREE.Camera }> { for (const s of ESCAPE_SHOTS) { this.to(s.from + 0.6); yield { scene: this.set!.scene, camera: this.kit.rig.camera }; } this.stop(); }

  /** Draws one picture of every shot's cast, so that nothing has to be made ready while it plays. */
  *rehearse(): Generator<void> { for (const s of ESCAPE_SHOTS) { this.to(s.from + 0.6); this.show(); yield; } this.stop(); }

  /** Moves on to a moment. Going back or far ahead starts that shot over and runs it up to there. */
  to(t: number, dt = 1 / 60): void {
    const { id, from } = escapeShotAt(t);
    if (id !== this.shot || t < this.at) {
      const next = ESCAPE_SHOTS.findIndex((s) => s.id === id) < FIRST_IN_ZOO ? this.tent : this.zoo;
      if (next !== this.set) { this.set?.leave(); this.set = next; next.enter(); }
      this.shot = id; this.at = from; this.kit.lens.cut(); this.kit.rig.shake = 0;
      next.cut(id); next.step(0, 0, from);
    }
    while (this.at < t - 1e-4) { const h = Math.min(Math.max(dt, 1 / 60), t - this.at, 1 / 30); this.at += h; this.set!.step(this.at - from, h, this.at); }
  }

  show(): void {
    const { on: { post, renderer }, rig, lens } = this.kit, { domElement: c } = renderer;
    rig.aspect(c.width / c.height); rig.camera.updateProjectionMatrix();
    post.lens = lens; post.hurt = 0;
    post.render(this.set!.scene, rig.camera, this.at);
  }

  stop(): void {
    this.set?.leave(); this.set = null; this.shot = null; this.at = 0; const { on } = this; on.post.lens = null; on.post.slow = 0;
    on.moon.color.setHex(this.was.color); on.scene.environmentIntensity = this.was.light;
  }
}
