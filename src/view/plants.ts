import * as THREE from 'three';

/** Metres along one side of a patch, which is drawn or left out as a whole. */
const PATCH = 13;
/** Metres that wind may carry a leaf out of its patch. */
const SWAY = 0.6;

/** Pictures the graphics card may be behind. A list that one of them still uses must be left alone, or the game stops until the card is done. */
const BEHIND = 8;

/** A list the graphics card has, or had, of the copies to draw. */
interface Load { at: THREE.InstancedBufferAttribute; tint: THREE.InstancedBufferAttribute; used: number }
/** One kind of plant in one patch: the copies from `start` in its herd's list. */
interface Lot { herd: Herd; start: number; count: number; ball: THREE.Sphere; seen: boolean; away: number }
interface Patch { ball: THREE.Sphere; lots: Lot[]; seen: boolean }
/** All copies of one shape in a level. The mesh holds only those in sight. */
interface Herd { mesh: THREE.InstancedMesh; at: Float32Array; tint: Float32Array; lots: Lot[]; stale: boolean; loads: Load[]; now?: Load }

/**
 * Draws all plants of one shape with a single order to the graphics card, instead of one for each tile of the level.
 * Before each picture it fills in the patches that the camera or a light with shadows can see, the nearest first.
 */
export class Plants {
  /** Draws every kind, even one of which nothing is in sight, so that the graphics card gets to know them all. */
  whole = false;
  private readonly herds: Herd[] = [];
  private readonly patches: Patch[] = [];
  private readonly views = [new THREE.Frustum()];
  private readonly project = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private pictures = 0;

  /** Takes the place of `meshes`, which all hang from the same parent and have not been moved themselves. */
  constructor(meshes: THREE.InstancedMesh[]) {
    const parent = meshes[0].parent!, kinds = new Map<string, THREE.InstancedMesh[]>(), patches = new Map<string, Patch>();
    parent.updateWorldMatrix(true, false);
    for (const m of meshes) {
      const key = [m.geometry.id, (m.material as THREE.Material).id, m.castShadow, m.receiveShadow, m.customDepthMaterial?.id].join();
      kinds.set(key, [...(kinds.get(key) ?? []), m]);
      m.removeFromParent();
    }
    const stretch = parent.matrixWorld.getMaxScaleOnAxis(), one = new THREE.Matrix4(), spot = new THREE.Vector3(), middle = new THREE.Vector3();
    for (const list of kinds.values()) {
      const like = list[0], total = list.reduce((n, m) => n + m.count, 0), mesh = new THREE.InstancedMesh(like.geometry, like.material, 1);
      const tint = new Float32Array(total * 3).fill(1), herd: Herd = { mesh, at: new Float32Array(total * 16), tint, lots: [], stale: true, loads: [] };
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
      mesh.castShadow = like.castShadow; mesh.receiveShadow = like.receiveShadow; mesh.renderOrder = like.renderOrder; mesh.customDepthMaterial = like.customDepthMaterial;
      mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.count = 0; mesh.visible = false;
      const places = new Map<string, [THREE.InstancedMesh, number][]>();
      for (const m of list) for (let i = 0; i < m.count; i++) {
        const a = m.instanceMatrix.array, key = `${Math.floor(a[i * 16 + 12] / PATCH)},${Math.floor(a[i * 16 + 14] / PATCH)}`, there = places.get(key);
        if (there) there.push([m, i]); else places.set(key, [[m, i]]);
      }
      if (!like.geometry.boundingSphere) like.geometry.computeBoundingSphere();
      const shape = like.geometry.boundingSphere!;
      let n = 0;
      for (const [key, copies] of places) {
        const balls = copies.map(([m, i]) => {
          m.getMatrixAt(i, one);
          one.toArray(herd.at, n * 16);
          if (m.instanceColor) for (let k = 0; k < 3; k++) tint[n * 3 + k] = m.instanceColor.array[i * 3 + k];
          n++;
          return new THREE.Sphere(spot.copy(shape.center).applyMatrix4(one).applyMatrix4(parent.matrixWorld).clone(), shape.radius * one.getMaxScaleOnAxis() * stretch);
        });
        const lot: Lot = { herd, start: n - copies.length, count: copies.length, ball: around(balls, middle), seen: false, away: 0 };
        lot.ball.radius += SWAY;
        herd.lots.push(lot);
        const patch = patches.get(key);
        if (patch) patch.lots.push(lot); else patches.set(key, { ball: new THREE.Sphere(), lots: [lot], seen: false });
      }
      this.herds.push(herd);
      parent.add(mesh);
    }
    for (const p of patches.values()) { p.ball.copy(around(p.lots.map((l) => l.ball), middle)); this.patches.push(p); }
  }

  /** Whether it is still part of `scene`. */
  within(scene: THREE.Object3D): boolean {
    let o: THREE.Object3D | null = this.herds[0].mesh;
    while (o && o !== scene) o = o.parent;
    return !!o;
  }

  /** Brings in what `camera` and the shadows of `lights` need. Their world matrices must be up to date. */
  show(camera: THREE.Camera, lights: readonly (THREE.DirectionalLight | THREE.SpotLight)[]): void {
    const { views, project, eye } = this;
    this.pictures++;
    views.length = 1;
    views[0].setFromProjectionMatrix(project.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), THREE.WebGLCoordinateSystem, camera instanceof THREE.PerspectiveCamera && camera.reversedDepth);
    for (const { shadow } of lights) views.push(shadow.getFrustum());
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const p of this.patches) {
      const seen = views.some((v) => v.intersectsSphere(p.ball));
      if (!seen && !p.seen) continue;
      p.seen = seen;
      for (const l of p.lots) {
        // Without a shadow, only the camera counts.
        const now = seen && (views[0].intersectsSphere(l.ball) || (l.herd.mesh.castShadow && views.some((v) => v.intersectsSphere(l.ball))));
        if (now !== l.seen) { l.seen = now; l.herd.stale = true; }
      }
    }
    for (const h of this.herds) {
      if (h.stale) this.fill(h);
      if (this.whole && !h.mesh.visible) h.mesh.visible = h.stale = true;
    }
  }

  private fill(h: Herd): void {
    const { mesh } = h, seen = h.lots.filter((l) => l.seen), total = seen.reduce((n, l) => n + l.count, 0);
    h.stale = false;
    mesh.count = total;
    mesh.visible = total > 0;
    if (!total) return;
    for (const l of seen) l.away = l.ball.center.distanceToSquared(this.eye);
    // What is near hides what is behind it, which then costs less.
    seen.sort((a, b) => a.away - b.away);
    const { at, tint } = this.load(h, total);
    let n = 0;
    for (const { start, count } of seen) {
      (at.array as Float32Array).set(h.at.subarray(start * 16, (start + count) * 16), n * 16);
      (tint.array as Float32Array).set(h.tint.subarray(start * 3, (start + count) * 3), n * 3);
      n += count;
    }
    for (const a of [at, tint]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    mesh.instanceMatrix = at;
    mesh.instanceColor = tint;
  }

  /** A list with room for `n` that no picture under way is using. */
  private load(h: Herd, n: number): Load {
    if (h.now) h.now.used = this.pictures;
    let load = h.loads.find((l) => l !== h.now && this.pictures - l.used > BEHIND && l.at.count >= n);
    if (!load) {
      const room = Math.min(h.at.length / 16, Math.ceil(n * 1.5 / 64) * 64);
      load = { at: new THREE.InstancedBufferAttribute(new Float32Array(room * 16), 16), tint: new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3), used: 0 };
      // Those that have become too small are of no more use.
      h.loads = [...h.loads.filter((l) => l === h.now || l.at.count >= n || this.pictures - l.used <= BEHIND), load];
    }
    return (h.now = load);
  }

  dispose(): void { for (const { mesh } of this.herds) mesh.dispose(); }
}

function around(balls: THREE.Sphere[], middle: THREE.Vector3): THREE.Sphere {
  const box = new THREE.Box3().setFromPoints(balls.map((b) => b.center));
  box.getCenter(middle);
  return new THREE.Sphere(middle.clone(), Math.max(...balls.map((b) => b.center.distanceTo(middle) + b.radius)));
}

/** Marks a mesh of plants, which stands still for as long as its level is there. */
export const asPlants = <T extends THREE.InstancedMesh>(mesh: T): T => { mesh.userData.plants = true; return mesh; };

/** Joins all plants below `root` that have not been joined yet. */
export function joinPlants(root: THREE.Object3D): Plants[] {
  const homes = new Map<THREE.Object3D, THREE.InstancedMesh[]>();
  root.traverse((o) => { if (o instanceof THREE.InstancedMesh && o.userData.plants && o.count) homes.set(o.parent!, [...(homes.get(o.parent!) ?? []), o]); });
  return [...homes.values()].map((meshes) => new Plants(meshes));
}
