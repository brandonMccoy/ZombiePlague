import type * as THREE from 'three';
import type { PlayerModel, WeaponModel } from '../../assets/characters';
import type { LevelDef } from '../../data/level';
import type { WeaponId } from '../../data/weapons';
import type { PlayerBody } from '../acting';
import type { Effects } from '../effects';
import type { Post } from '../post';

/** What the game lends to a film: its lights, its hero and whatever is standing in the street. */
export interface FilmStage {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; post: Post;
  torch: THREE.SpotLight; moon: THREE.DirectionalLight; beacon: THREE.PointLight; bounce: THREE.PointLight;
  lampLights: THREE.SpotLight[]; fireLights: THREE.PointLight[];
  effects: Effects; effectParts: THREE.Object3D[]; street: THREE.Object3D[];
  player: PlayerModel; hero?: PlayerBody; weapons: Record<WeaponId, WeaponModel>; weapon: WeaponId;
  level: LevelDef; lamps: { x: number; y: number; z: number; failing: boolean; cold?: boolean; color?: number; power?: number }[]; fires: { x: number; y: number; z: number; size?: number }[];
  /** Puts other ground under effects and bodies. `null` gives the street back. */
  floorIs(f: ((x: number, z: number) => number) | null): void;
}
export interface Film { draw(dt: number): void }
