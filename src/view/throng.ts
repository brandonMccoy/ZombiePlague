import * as THREE from 'three';
import { FACTS, folkReady, folksRead, JOINTS, putFacts, shapesOf, throngSkin, throngShade, type Folk, type Person } from '../assets/people';

/** People drawn together at most. Whoever comes on top of that draws himself. */
export const ROOM = 64;
/** They are not among the dead of any street. */
const LIVING: Folk[] = ['hero', 'soldiers'];
const JOINTED = JOINTS.length;

/** What the renderer looks for in a mesh that draws several pieces of its geometry with one order. */
interface Many {
  isBatchedMesh: true;
  _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number;
  _matricesTexture: THREE.Texture; _indirectTexture: THREE.Texture; _colorsTexture: null;
}
interface Piece { start: number; count: number }

/** A picture that is a list of numbers, a row for each person. */
function sheet(wide: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array(wide * ROOM * 4), wide, ROOM, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

/** All bodies from one file of people, which share their pictures. */
class Throng {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly many: Many;
  private readonly bones = sheet(JOINTED * 4);
  private readonly facts = sheet(FACTS);
  private readonly fine = new Map<string, Piece>();
  private readonly rough = new Map<string, Piece>();
  private readonly inside: { person: Person; ball: THREE.Sphere; away: number }[] = [];
  private readonly spare: THREE.Sphere[] = Array.from({ length: ROOM }, () => new THREE.Sphere());
  private readonly view = new THREE.Frustum();
  private readonly project = new THREE.Matrix4();

  constructor(readonly folk: Folk) {
    const shapes = shapesOf(folk);
    const geometry = this.join(shapes);
    const material = throngSkin(folk, this.bones, this.facts), shade = throngShade(this.bones);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = `throng ${folk}`;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = this.mesh.matrixAutoUpdate = false;
    this.mesh.customDepthMaterial = shade;
    this.many = Object.assign(this.mesh as unknown as Many, {
      isBatchedMesh: true as const, _multiDrawStarts: new Int32Array(ROOM), _multiDrawCounts: new Int32Array(ROOM), _multiDrawCount: 0,
      // The shaders find everyone's place by themselves, so these stay empty.
      _matricesTexture: new THREE.Texture(), _indirectTexture: new THREE.Texture(), _colorsTexture: null,
    });
    this.mesh.onBeforeRender = (_, __, camera) => this.choose(camera, this.fine);
    this.mesh.onBeforeShadow = (_, __, ___, shadowCamera) => this.choose(shadowCamera, this.rough);
  }

  /** One geometry of all shapes. Behind each lies its rough copy, which casts the shadow. */
  private join(shapes: { name: string; geometry: THREE.BufferGeometry }[]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), spare = (s: THREE.BufferGeometry) => (s.userData.spare as number | undefined) ?? 0, points = shapes.reduce((n, s) => n + s.geometry.getAttribute('position').count - spare(s.geometry), 0);
    for (const [name, like] of Object.entries(shapes[0].geometry.attributes) as [string, THREE.BufferAttribute][]) {
      const out = new (like.array.constructor as new (n: number) => THREE.TypedArray)(points * like.itemSize);
      let at = 0;
      for (const { geometry } of shapes) { const { array } = geometry.getAttribute(name) as THREE.BufferAttribute, used = array.subarray(spare(geometry) * like.itemSize); out.set(used, at); at += used.length; }
      g.setAttribute(name, new THREE.BufferAttribute(out, like.itemSize, like.normalized));
    }
    const index = new Uint32Array(shapes.reduce((n, s) => n + s.geometry.index!.count - (spare(s.geometry) && (s.geometry.userData.fine as number)), 0));
    let at = 0, first = 0;
    for (const { name, geometry } of shapes) {
      const fine = (geometry.userData.fine as number | undefined) ?? 0, skip = spare(geometry), low = (geometry.userData.low as number | undefined) ?? 0, array = geometry.index!.array.subarray(skip && fine), { length: count } = array;
      for (let i = 0; i < count; i++) index[at + i] = array[i] - skip + first;
      // With a copy made for crowds, the one for shadows comes first.
      this.fine.set(name, skip ? { start: at + low, count: count - low } : { start: at, count: fine || count });
      this.rough.set(name, skip ? { start: at, count: low } : { start: at + fine, count: count - fine });
      at += count; first += geometry.getAttribute('position').count - skip;
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    return g;
  }

  begin(): void { for (const { ball } of this.inside) this.spare.push(ball); this.inside.length = 0; }

  /** Takes someone in, unless it is full or does not know the shape. */
  take(person: Person, ball: THREE.Sphere, eye: THREE.Vector3): boolean {
    if (this.inside.length === ROOM || !this.fine.has(person.name)) return false;
    this.inside.push({ person, ball: this.spare.pop()!.copy(ball), away: ball.center.distanceToSquared(eye) });
    return true;
  }

  /** Writes down how everyone stands. */
  end(whole: boolean): void {
    const { inside } = this;
    this.mesh.visible = whole || inside.length > 0;
    if (!inside.length) return;
    // What is near hides what is behind it, which then costs less.
    inside.sort((a, b) => a.away - b.away);
    const bones = this.bones.image.data as Float32Array, facts = this.facts.image.data as Float32Array;
    inside.forEach(({ person }, row) => {
      let to = row * JOINTED * 16;
      for (const j of JOINTS) {
        const e = person.bones[j].matrixWorld.elements, { x, y, z } = person.at[j];
        for (let i = 0; i < 12; i++) bones[to + i] = e[i];
        // Turned about where the joint is in the standing body.
        for (let i = 0; i < 4; i++) bones[to + 12 + i] = e[12 + i] - e[i] * x - e[4 + i] * y - e[8 + i] * z;
        to += 16;
      }
      putFacts(person, facts, row * FACTS * 4);
    });
    this.bones.needsUpdate = this.facts.needsUpdate = true;
  }

  /** Picks those that `camera`, or a light, can see. Row and order in the list are the same, so whoever is left out stays in it with nothing to draw. */
  private choose(camera: THREE.Camera, pieces: Map<string, Piece>): void {
    const { inside, many, view } = this;
    view.setFromProjectionMatrix(this.project.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, (camera as THREE.PerspectiveCamera).reversedDepth);
    many._multiDrawCount = inside.length;
    inside.forEach(({ person, ball }, row) => {
      const { start, count } = pieces.get(person.name)!;
      many._multiDrawStarts[row] = start * 4;
      many._multiDrawCounts[row] = view.intersectsSphere(ball) ? count : 0;
    });
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.customDepthMaterial!.dispose();
    this.bones.dispose(); this.facts.dispose();
  }
}

/**
 * Draws all people of a street that came from the same file with a single order to the graphics card, and one more for each light that
 * throws their shadows. Alone, each of them takes three.
 */
export class Throngs {
  /** Draws every throng, even with nobody in it, which hands the card its bodies and pictures. */
  whole = false;
  private readonly all = new Map<Folk, Throng>();
  private readonly views: THREE.Frustum[] = [new THREE.Frustum()];
  private readonly project = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly ball = new THREE.Sphere();

  constructor(private readonly scene: THREE.Scene) {}

  /** Makes ready for the people that the level has. Call it when their files are read. */
  prepare(): void {
    for (const folk of folksRead()) {
      if (LIVING.includes(folk)) continue;
      const there = this.all.get(folk);
      if (folkReady(folk) === !!there) continue;
      if (there) { there.dispose(); this.all.delete(folk); continue; }
      if (!shapesOf(folk).length) continue;
      const throng = new Throng(folk);
      this.all.set(folk, throng);
      this.scene.add(throng.mesh);
    }
  }

  /** Gathers those of `people` that `camera` or the shadows of `lights` can see. Their world matrices must be up to date. */
  show(people: Iterable<Person>, camera: THREE.Camera, lights: readonly (THREE.DirectionalLight | THREE.SpotLight)[]): void {
    const { views, eye, ball } = this;
    views.length = 1;
    views[0].setFromProjectionMatrix(this.project.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, (camera as THREE.PerspectiveCamera).reversedDepth);
    for (const { shadow } of lights) views.push(shadow.getFrustum());
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const t of this.all.values()) t.begin();
    for (const person of people) {
      const throng = person.folk && this.all.get(person.folk);
      let alone = true;
      if (throng && !person.fingers && !Object.keys(person.worn).length) {
        ball.copy(person.mesh.boundingSphere!).applyMatrix4(person.mesh.matrixWorld);
        // Whoever is hidden or out of sight is drawn by nobody.
        alone = shown(person.root) && views.some((v) => v.intersectsSphere(ball)) && !throng.take(person, ball, eye);
      }
      person.mesh.layers.mask = alone ? 1 : 0;
    }
    for (const t of this.all.values()) t.end(this.whole);
  }
}

function shown(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
