import * as THREE from 'three';
import { TRAIN } from '../data/zootrack';
import { Kit } from './kit';
import { hasModel } from './models';

/** The little train of the zoo, from the models of art/zooground.py. The dead driver still lies on the throttle. */
const CARS: readonly { model: string; long: number }[] = [{ model: 'zooengine1', long: 4.6 }, { model: 'zoocar1', long: 3.6 }, { model: 'zoocar2', long: 3.6 }, { model: 'zoocar3', long: 3.6 }];
const GAP = (TRAIN.long - CARS.reduce((sum, o) => sum + o.long, 0)) / (CARS.length - 1);

function body(i: number): THREE.Group {
  const { model, long } = CARS[i], k = new Kit();
  if (hasModel(model)) return k.model(model).build();
  k.box(long, 0.35, 1.5, 0, 0.6, 0, i ? 0x6a2a1c : 0x1f4a34, { mat: 'metal' });
  if (i) k.box(long, 0.08, 1.7, 0, 2.2, 0, 0xc9b27a, { mat: 'metal' }); else k.box(2.6, 1, 1, 0.8, 1.2, 0, 0x1f4a34, { mat: 'metal' }).box(1.4, 1.7, 1.5, -1.4, 1.6, 0, 0x7a1c18, { mat: 'metal' });
  return k.build();
}

export class ZooTrain {
  readonly root = new THREE.Group();
  /** The engine first. Each has its origin on top of the rails at its middle, and its nose at +x. */
  readonly cars: THREE.Object3D[];
  readonly lengths: number[] = CARS.map((o) => o.long);
  /** Metres from the nose of the engine back to the middle of each. */
  readonly back: number[] = CARS.map((o, i) => CARS.slice(0, i).reduce((sum, c) => sum + c.long + GAP, 0) + o.long / 2);
  private rolled = 0;

  constructor() {
    this.cars = CARS.map((_, i) => body(i));
    this.root.add(...this.cars);
  }

  /** Puts all of it on the track, its nose so many metres round. */
  place(at: (metres: number) => { x: number; y: number; z: number }, metres: number, ground = 0): void {
    this.cars.forEach((car, i) => {
      const mid = metres - this.back[i], half = this.lengths[i] * 0.36, a = at(mid + half), b = at(mid - half);
      car.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + ground, (a.z + b.z) / 2);
      car.rotation.set(0, -Math.atan2(a.z - b.z, a.x - b.x), Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)), 'YXZ');
    });
  }

  /**
   * Has this light shine from the front of the engine, `share` of its full strength. It is one of the street's: a light more than other levels
   * have would mean new shaders for everything.
   */
  headlight(light: THREE.SpotLight, share: number): void {
    const [engine] = this.cars;
    engine.updateWorldMatrix(true, false);
    engine.localToWorld(light.position.set(2.2, 1.5, 0)); engine.localToWorld(light.target.position.set(14, 0.2, 0));
    light.color.setHex(0xffd9a0); light.intensity = 260 * share; light.distance = 34; light.angle = 0.42;
  }

  /** It rocks as it runs. `speed` in metres a second. */
  update(dt: number, speed: number): void {
    this.rolled += speed * dt;
    this.cars.forEach((car, i) => { const o = car.children[0]; if (o) o.rotation.x = Math.sin(this.rolled * 0.9 + i * 1.7) * 0.012 * Math.min(1, speed / 8); });
  }
}
