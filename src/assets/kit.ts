import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { firstSheet, getModel, hasModels, seeThrough, tinted } from './models';
import { layerOf, makeSurface, SCAN, tileSize, weathered, type Surface } from './surface';

export type Paint = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
/** Textured when the Blender files are there. Without them, flat colours look best faceted. */
export const makePaint = (): Paint => (hasModels ? makeSurface() : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
/** Shared by everything that never flashes or fades. */
export const paint = makePaint();
/** Leaves, seen from both sides. */
export const leafy = makePaint();
leafy.side = THREE.DoubleSide;
/** Leaves of the forest and the wire of fences, seen through: the second picture says in blue where there is nothing. */
export const veil = makePaint();
veil.side = THREE.DoubleSide;
if (hasModels) {
  const base = veil.onBeforeCompile;
  veil.onBeforeCompile = (s, renderer) => {
    base.call(veil, s, renderer);
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (relief.b < (vLayer >= ' + (SCAN + firstSheet('town')).toFixed(1) + ' ? 0.4 : 0.5 - clamp(log2(max(length(du), length(dv)) * 1024.0) * 0.14, 0.0, 0.34))) discard; relief.b = 0.62;');
  };
  veil.customProgramCacheKey = () => 'veil';
}
export const glow = new THREE.MeshBasicMaterial({ vertexColors: true });

interface Pose { rx?: number; ry?: number; rz?: number; /** What it is made of. */ mat?: Surface }
interface Placement extends Pose { sx?: number; sy?: number; sz?: number; /** Colour for the model's tint surfaces. */ tint?: number }

/**
 * Builds low poly models from coloured boxes and cylinders, merged into one mesh
 * (plus one more for parts that glow in the dark).
 */
export class Kit {
  private solid: THREE.BufferGeometry[] = [];
  private lit: THREE.BufferGeometry[] = [];
  private leaves: THREE.BufferGeometry[] = [];
  private veils: THREE.BufferGeometry[] = [];

  private add(geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number, pose: Pose, lit: boolean): this {
    const g = geo;
    // Merging needs every shape to have an index.
    if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()]);
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.rx ?? 0, pose.ry ?? 0, pose.rz ?? 0)),
      new THREE.Vector3(1, 1, 1),
    ));
    if (hasModels) wrap(g, pose.mat ?? 'plain');
    else g.deleteAttribute('uv');
    const c = new THREE.Color(color), n = g.getAttribute('position').count, colors = new Float32Array(n * 3);
    if (hasModels && !lit) weathered(c);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    (lit ? this.lit : this.solid).push(g);
    return this;
  }

  /** Box centred on x, y, z. `taper` scales the top face. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, pose: Pose = {}, taper = 1): this {
    return this.add(taperedBox(w, h, d, taper), x, y, z, color, pose, false);
  }

  glowBox(w: number, h: number, d: number, x: number, y: number, z: number, color: number, pose: Pose = {}): this {
    return this.add(taperedBox(w, h, d, 1), x, y, z, color, pose, true);
  }

  /** Upright cylinder, or cone when the radii differ. */
  cyl(rTop: number, rBottom: number, h: number, x: number, y: number, z: number, color: number, pose: Pose = {}, sides = 8): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides), x, y, z, color, pose, false);
  }

  ball(r: number, x: number, y: number, z: number, color: number, detail = 0): this {
    return this.add(new THREE.IcosahedronGeometry(r, detail), x, y, z, color, {}, false);
  }

  /** Adds a Blender model. */
  model(name: string, x = 0, y = 0, z = 0, place: Placement = {}): this {
    const at = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(place.rx ?? 0, place.ry ?? 0, place.rz ?? 0)),
      new THREE.Vector3(place.sx ?? 1, place.sy ?? 1, place.sz ?? 1),
    );
    const tint = weathered(new THREE.Color(place.tint ?? 0xffffff));
    for (const part of getModel(name)) {
      (part.slot === 'glow' ? this.lit : part.slot === 'leaf' ? (seeThrough(part) ? this.veils : this.leaves) : this.solid).push(tinted(part, tint).applyMatrix4(at));
    }
    return this;
  }

  build(material: THREE.Material = paint): THREE.Group {
    const group = new THREE.Group();
    if (this.solid.length) {
      const mesh = new THREE.Mesh(mergeGeometries(this.solid), material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (this.leaves.length) group.add(new THREE.Mesh(mergeGeometries(this.leaves), leafy));
    if (this.veils.length) group.add(new THREE.Mesh(mergeGeometries(this.veils), veil));
    if (this.lit.length) group.add(new THREE.Mesh(mergeGeometries(this.lit), glow));
    return group;
  }
}

/** Lays a tiling texture on by looking at each corner along its main axis, like tile() in art/lib.py. */
function wrap(g: THREE.BufferGeometry, surface: Surface): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'), size = tileSize(surface);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    if (y > x && y > z) uv.setXY(i, p.getX(i) / size, p.getZ(i) / size);
    else uv.setXY(i, (x > z ? p.getZ(i) : p.getX(i)) / size, p.getY(i) / size);
  }
  g.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(p.count).fill(layerOf(surface)), 1));
}

function taperedBox(w: number, h: number, d: number, taper: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (taper !== 1) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * taper, p.getY(i), p.getZ(i) * taper);
    g.computeVertexNormals();
  }
  return g;
}

/** Bakes many placed models into one group, so scenery costs a draw call or two in total. */
export function mergeModels(models: THREE.Object3D[]): THREE.Group {
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const model of models) {
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const list = parts.get(o.material) ?? [];
      list.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld));
      parts.set(o.material, list);
    });
  }
  const group = new THREE.Group();
  for (const [material, list] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.castShadow = mesh.receiveShadow = material !== glow;
    if (material === veil || (material.transparent && material.depthWrite === false)) mesh.castShadow = false; // It would be as solid as a wall.
    group.add(mesh);
  }
  return group;
}

const textTextures = new Map<string, THREE.CanvasTexture>();

/** Text on a transparent plane, for shop signs and floating labels. */
export function textPlane(text: string, height: number, color: string, background?: string): THREE.Mesh {
  const key = `${text}|${color}|${background}`;
  let map = textTextures.get(key);
  if (!map) textTextures.set(key, (map = drawText(text, color, background)));
  const { width, height: h } = map.image as HTMLCanvasElement;
  return new THREE.Mesh(
    new THREE.PlaneGeometry((height * width) / h, height),
    new THREE.MeshBasicMaterial({ map, transparent: !background, depthWrite: !!background }),
  );
}

/** A shop's name in neon tubes on a dirty steel box. Its light spills on the wall and the pavement. */
export function shopSign(text: string, color: number, state: 'lit' | 'failing' | 'dead'): THREE.Group {
  const c = document.createElement('canvas'), measure = document.createElement('canvas').getContext('2d')!, font = '700 118px "Bahnschrift", "DIN Condensed", "Arial Narrow", Arial, sans-serif';
  measure.font = font;
  c.width = Math.ceil(measure.measureText(text).width + text.length * 14) + 110; c.height = 190;
  const g = c.getContext('2d')!, bright = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.12), hue = `#${bright.getHexString()}`;
  const draw = (tubes: boolean) => {
    g.globalAlpha = 1; g.fillStyle = tubes ? '#000' : '#4a4640'; g.fillRect(0, 0, c.width, c.height);
    if (!tubes) {
      // Soot, runs of rust from the bolts, and a rim.
      for (let i = 0; i < 260; i++) { g.globalAlpha = 0.1; g.fillStyle = i % 3 ? '#1a1714' : '#5c4029'; const w = 6 + ((i * 37) % 60); g.fillRect((i * 97) % c.width, (i * 53) % c.height, w * 0.35, w); }
      for (const x of [26, c.width - 26]) { const run = g.createLinearGradient(0, 24, 0, 170); run.addColorStop(0, 'rgba(110,55,20,.9)'); run.addColorStop(1, 'rgba(110,55,20,0)'); g.globalAlpha = 1; g.fillStyle = run; g.fillRect(x - 5, 24, 10, 146); }
      g.globalAlpha = 1; g.strokeStyle = '#15130f'; g.lineWidth = 12; g.strokeRect(6, 6, c.width - 12, c.height - 12);
    }
    g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.textAlign = 'left';
    let x = 60;
    for (const letter of text) {
      g.lineWidth = tubes ? 9 : 14; g.strokeStyle = tubes ? hue : '#8d887c';
      if (tubes) { g.shadowColor = hue; g.shadowBlur = 34; g.strokeText(letter, x, 101); g.strokeText(letter, x, 101); g.shadowBlur = 0; g.lineWidth = 3.5; g.strokeStyle = '#fff'; }
      g.strokeText(letter, x, 101);
      x += g.measureText(letter).width + 14;
    }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    return map;
  };
  const copy = (tubes: boolean) => { const map = draw(tubes), still = document.createElement('canvas'); still.width = c.width; still.height = c.height; still.getContext('2d')!.drawImage(c, 0, 0); map.image = still; return map; };
  const h = 1.25, w = (h * c.width) / c.height, group = new THREE.Group(), panel = new THREE.MeshStandardMaterial({ map: copy(false), roughness: 0.6 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.22), panel);
  box.castShadow = true;
  group.add(box);
  if (state === 'dead') return group;
  const tint = new THREE.Color(color);
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } as const;
  const neon = new THREE.MeshBasicMaterial({ map: copy(true), ...add }), halo = spill(color);
  const tubes = new THREE.Mesh(new THREE.PlaneGeometry(w, h), neon), wall = new THREE.Mesh(new THREE.PlaneGeometry(w * 2.1, 5), halo), path = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, 6.5).rotateX(-Math.PI / 2), halo);
  tubes.position.z = 0.16; wall.position.z = 0.13; path.position.set(0, -3.88, 2.7);
  // The faulty one buzzes on and off.
  tubes.onBeforeRender = () => {
    const t = performance.now() / 1000, on = state === 'lit' ? 1 : Math.sin(t * 1.3) + Math.sin(t * 3.7) > 0.9 ? (Math.sin(t * 61) > 0 ? 1 : 0.15) : 1;
    neon.color.setScalar(2.6 * on); halo.color.copy(tint).multiplyScalar(4 * on);
  };
  group.add(tubes, wall, path);
  return group;
}

/** Drawn once per text and kept, because making a texture mid fight costs a visible hitch. */
function drawText(text: string, color: string, background?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = '700 96px "Bahnschrift", "DIN Condensed", "Arial Narrow", Arial, sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 56;
  c.height = 128;
  if (background) { g.fillStyle = background; g.fillRect(0, 0, c.width, c.height); }
  g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, 70);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

let disc: THREE.Texture | undefined;
/** White circle that fades to nothing at its edge. */
/** Coloured light falling on whatever is behind it: it brightens what is there and leaves black things black. */
export function spill(color: number, power = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: softDisc(), color: new THREE.Color(color).multiplyScalar(power), premultipliedAlpha: true, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
  });
}

export function softDisc(): THREE.Texture {
  if (disc) return disc;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return (disc = new THREE.CanvasTexture(c));
}
