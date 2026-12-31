import * as THREE from 'three';
import type { LevelDef, PropPlacement, Rect } from '../data/level';
import type { PropId } from '../data/props';
import { CREEK, creekAt, groundIn, insideWoods, RIVER, type Woods } from '../data/woods';
import { clamp, rad, type Rng } from '../sim/math';
import { clouds } from '../view/post';
import { wakes } from '../view/water';
import { asPlants } from '../view/plants';
import { SECTION } from '../data/bridge';
import { searedAt } from '../data/rescue';
import { bridgeEntrance } from './bridge';
import { wreckFires } from './helicopter';
import { textPlane } from './kit';
import { firstSheet, getModel, hasModel, variants } from './models';
import { LAST, makeSurface, sheets, slotOf } from './surface';

/**
 * Draws a level in the woods: its ground and water, the forest that fills whatever cannot be walked on, its fires, and the bridge.
 * The shapes come from art/forest.py. Everything that grows is drawn many times over from one shape, so a whole forest costs little memory.
 */

const OWN = new Set<PropId>(['pine', 'firetree', 'fallentree', 'brushfire', 'boulders', 'boulder', 'thicket', 'stump', 'log', 'fern', 'deadwood']);
/** Whether a prop is drawn here, along with the forest it stands in. */
export const woodland = (level: LevelDef, id: PropId): boolean => !!level.woods && hasModel('fir1') && OWN.has(id);

/** Metres of forest around the way. The camera never sees further in. */
const DEEP = 17;
/** Metres. Whatever grows within one tile is left out together when it is off screen. */
const TILE = 26;
/** Spots per metre on the map that the shaders read. */
const FINE = 2;
const MOST_WAKES = 6;

const uniforms = {
  /** Red: metres inside the way. Green: metres inside a creek. Blue: how much light the fires throw. Alpha: how badly it has burned. */
  land: { value: null as THREE.Texture | null }, landArea: { value: new THREE.Vector4() },
  field: { value: new THREE.Vector4() }, highway: { value: new THREE.Vector4() }, now: { value: 0 }, cloud: { value: null as THREE.Texture | null },
  hero: { value: new THREE.Vector3() }, first: { value: 0 },
  wakeAt: { value: Array.from({ length: MOST_WAKES }, () => new THREE.Vector4()) }, wakePower: { value: new Float32Array(MOST_WAKES) },
};
const LAND = /* glsl */`
  uniform sampler2D land, cloud; uniform vec4 landArea, field, highway; uniform float now;
  vec4 landAt(vec2 p) { vec4 l = texture2D(land, (p - landArea.xy) / landArea.zw); return vec4(l.r * 16.0 - 8.0, l.g * 8.0 - 4.0, l.ba); }
  float inRect(vec4 r, vec2 p) { return min(min(p.x - r.x, r.z - p.x), min(p.y - r.y, r.w - p.y)); }
  /** The broken white lines between three lanes, which fit together from one piece of the bridge to the next. */
  float lanes(vec2 p) { return step(abs(abs(p.y - (highway.y + highway.w) * 0.5) - 2.8), 0.065) * step(fract((p.x - highway.z) / 10.0 - 0.3), 0.4); }
  /** Metres inside of what can be walked on. The bridge goes on far beyond the map. */
  float wayAt(vec2 p) { return max(landAt(p).r, min(p.x - highway.z + 3.0, min(p.y - highway.y, highway.w - p.y))); }
  /** Light from every fire about, which flickers in patches. */
  vec3 fireLight(vec2 p, float glow) {
    float t = now * 2.1, f = 0.78 + 0.16 * sin(t * 3.7 + p.x * 0.35) + 0.12 * sin(t * 6.1 + p.y * 0.5) + 0.08 * sin(t * 11.3 + p.x * 0.8);
    return vec3(1.0, 0.33, 0.07) * glow * glow * f * 3.6;
  }`;

export interface Blaze { x: number; y: number; z: number; size: number; /** Its flames are drawn here. */ drawn: true }
export interface Forest { objects: THREE.Object3D[]; fires: Blaze[] }

/** Moves wind, water and flames. `x`, `z` is where the player is. */
export function stirWoods(time: number, x: number, z: number): void {
  uniforms.now.value = time % 3600;
  uniforms.hero.value.set(x, 0, z);
  followed?.mesh.position.set(Math.max(followed.from + 65, x), 1 - RIVER, z);
  for (let i = 0; i < MOST_WAKES; i++) {
    const w = wakes[i];
    uniforms.wakePower.value[i] = w?.strength ?? 0;
    if (w) uniforms.wakeAt.value[i].set(w.x, w.z, Math.sin(w.heading), Math.cos(w.heading));
  }
}

// ---- what the shaders read

/** Metres by which the fire has eaten further into the field here than there. */
const ragged = (x: number, z: number) => Math.sin(x * 0.55 + Math.sin(z * 0.4) * 1.3) * 0.9 + Math.sin(z * 0.62 - x * 0.2) * 0.8 + Math.sin(x * 1.7 + z * 1.4) * 0.4;

/** One place that burns. */
export interface Flame { x: number; y: number; z: number; w: number; h: number }

function drawLand(woods: Woods, area: Rect, flames: Flame[]): THREE.DataTexture {
  const w = Math.ceil((area.x1 - area.x0) * FINE), h = Math.ceil((area.z1 - area.z0) * FINE), data = new Uint8Array(w * h * 4), glow = new Float32Array(w * h);
  for (const f of flames) {
    const reach = 5 + f.h * 2.2, power = 0.07 * f.w * f.h, cx = (f.x - area.x0) * FINE, cz = (f.z - area.z0) * FINE, r = reach * FINE;
    for (let j = Math.max(0, Math.floor(cz - r)); j < Math.min(h, cz + r); j++) for (let i = Math.max(0, Math.floor(cx - r)); i < Math.min(w, cx + r); i++) {
      const d = Math.hypot(i - cx, j - cz) / r;
      if (d < 1) glow[j * w + i] += power * (1 - d) ** 2;
    }
  }
  const byte = (v: number) => clamp(Math.round(v * 255), 0, 255);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = area.x0 + (i + 0.5) / FINE, z = area.z0 + (j + 0.5) / FINE, k = j * w + i, f = woods.field;
    // The deck of the bridge counts as well, so that its towers never hide it.
    const deck = Math.min(x - woods.highway.x1 + 3, woods.highway.x1 + 60 - x, z - woods.highway.z0, woods.highway.z1 - z), inside = Math.max(insideWoods(woods, x, z), deck), light = 1 - Math.exp(-glow[k]);
    // The grass has burned from the edge inward, but not toward the trail.
    const edge = Math.min(x - f.x0, f.x1 - x, f.z1 - 1.6 - z) + ragged(x, z), charred = z > f.z0 - 3 && inside < 5 ? clamp(1 - (edge - 0.4) / 3.2, 0, 1) : 0;
    data[k * 4] = byte((inside + 8) / 16); data[k * 4 + 1] = byte((creekAt(woods, x, z) + 4) / 8);
    data[k * 4 + 2] = byte(light); data[k * 4 + 3] = byte(Math.max(charred, searedAt(x, z), clamp((light - 0.45) * 2, 0, 1)));
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The map of the forest, kept while that of the far bank is in its place. */
let near: { land: THREE.Texture; area: THREE.Vector4 } | null = null;
const forgetNear = (): void => { near?.land.dispose(); near = null; };
/** Gives the forest its own map back once the far bank is gone, so that it need not be built again. */
export function leaveBank(): void {
  if (!near) return;
  uniforms.land.value?.dispose();
  uniforms.land.value = near.land; uniforms.landArea.value.copy(near.area); near = null;
}

/** For trees outside a level of the forest: no fire, no water, and `open` metres of open ground around. `meadow` is where dry grass grows. */
export function landOf(area: Rect, fine: number, open: (x: number, z: number) => number, meadow?: Rect): void {
  const w = Math.ceil((area.x1 - area.x0) * fine), h = Math.ceil((area.z1 - area.z0) * fine), data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[(j * w + i) * 4] = clamp(Math.round((open(area.x0 + (i + 0.5) / fine, area.z0 + (j + 0.5) / fine) + 8) / 16 * 255), 0, 255);
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  uniforms.land.value?.dispose(); forgetNear();
  uniforms.land.value = t;
  uniforms.landArea.value.set(area.x0, area.z0, area.x1 - area.x0, area.z1 - area.z0);
  uniforms.field.value.set(...(meadow ? [meadow.x0, meadow.z0, meadow.x1, meadow.z1] as const : [1e5, 1e5, 1e5, 1e5] as const)); uniforms.highway.value.set(1e5, 1e5, 1e5 + 1, 1e5 + 1);
  uniforms.cloud.value = clouds(); uniforms.first.value = firstSheet('forest');
}

// ---- ground and water

/** Squares of ground wherever `wanted` says so, `size` metres each, in tiles. */
export function carpet(area: Rect, size: number, height: (x: number, z: number) => number, wanted: (x: number, z: number) => boolean, material: THREE.Material, flow?: (x: number, z: number) => [number, number]): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], n = Math.round(32 / size);
  for (let tz = area.z0; tz < area.z1; tz += 32) for (let tx = area.x0; tx < area.x1; tx += 32) {
    const at = new Map<number, number>(), p: number[] = [], nrm: number[] = [], way: number[] = [], index: number[] = [];
    const corner = (i: number, j: number) => {
      const key = j * (n + 1) + i;
      let k = at.get(key);
      if (k === undefined) {
        const x = tx + i * size, z = tz + j * size, e = size * 0.5, up = new THREE.Vector3(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
        at.set(key, k = p.length / 3);
        p.push(x, height(x, z), z); nrm.push(up.x, up.y, up.z);
        if (flow) way.push(...flow(x, z));
      }
      return k;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!wanted(tx + (i + 0.5) * size, tz + (j + 0.5) * size)) continue;
      const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1);
      index.push(a, c, b, b, c, d);
    }
    if (!index.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    if (flow) g.setAttribute('flow', new THREE.Float32BufferAttribute(way, 2));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    if (material === stuff?.soil) mesh.renderOrder = LAST.soil;
    out.push(mesh);
  }
  return out;
}

/** Tools for laying scans over each other, as in ground.ts. */
const LAYERS = () => /* glsl */`
  uniform sampler2DArray skins, reliefs, scans, scanReliefs; uniform float first; ${slotOf()}
  vec3 ink = vec3(0.0), rise = vec3(0.5, 0.5, 0.8);
  void put(vec3 c, vec3 bump, float turn, vec3 tint, float share) {
    float a = cos(turn), n = sin(turn); bump.xy = mat2(a, -n, n, a) * (bump.xy - 0.5) + 0.5;
    ink = mix(ink, c * tint, share); rise = mix(rise, bump, share);
  }
  /** Below 32 a surface of the city's, from 64 a picture of the forest's own. */
  void lay(int which, vec2 at, float size, float turn, vec3 tint, float share) {
    if (share <= 0.003) return;
    float a = cos(turn), n = sin(turn); vec2 uv = mat2(a, n, -n, a) * at / size;
    if (which >= 64) { vec3 q = vec3(uv, slotOf(first + float(which - 64))); put(texture(scans, q).rgb, texture(scanReliefs, q).rgb, turn, tint, share); }
    else { vec3 q = vec3(uv, float(which)), c = texture(skins, q).rgb * 2.0; if (which == 28) c = mix(vec3(dot(c, vec3(0.333))), c, 0.2); put(c, texture(reliefs, q).rgb, turn, tint, share); }
  }
  void spread(int which, vec2 at, float size, vec3 tint, float share, float pick) {
    float k = smoothstep(0.42, 0.58, pick);
    lay(which, at, size, 0.0, tint, share * step(k, 0.999)); lay(which, at + 7.3, size * 1.13, 2.1, tint, share * k);
  }`;

function soil(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sheets, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; float puddle = 0.0, damp = 0.0; vec3 lit = vec3(0.0);\n${LAND}\n${LAYERS()}`)
      .replace('#include <map_fragment>', `
        vec2 w = vAt.xz; vec4 l = landAt(w);
        vec3 far = texture2D(cloud, w * 0.011).rgb, mid = texture2D(cloud, w * 0.043 + 0.37).rgb, near = texture2D(cloud, w * 0.17 + 0.71).rgb, fine = texture2D(cloud, w * 0.61 + 0.13).rgb;
        float ragged = (mid.r - 0.5) * 3.2 + (near.g - 0.5) * 2.4 + (fine.b - 0.5) * 0.8, inside = l.r + ragged, meadow = smoothstep(-1.5, 1.5, inRect(field, w) + ragged * 0.6);
        // Under the trees: rotting leaves, with moss and twigs in patches.
        spread(19, w, 2.4, vec3(0.085, 0.052, 0.027), 1.0, mid.b);
        lay(65, w, 3.1, 0.6, vec3(0.17, 0.2, 0.09), smoothstep(0.44, 0.62, mid.g * 0.7 + near.b * 0.35));
        ink *= mix(1.0, 0.5, smoothstep(0.45, 0.75, near.r * 0.6 + far.g * 0.5));
        // The trail is trodden down to the soil, and leaves have blown over it.
        float trod = smoothstep(-0.6, 2.6, inside) * (1.0 - meadow);
        spread(13, w, 3.2, vec3(0.088, 0.064, 0.041), trod * 0.95, mid.r);
        lay(28, w, 3.0, 0.8, vec3(0.085, 0.062, 0.04), trod * smoothstep(0.42, 0.62, near.r * 0.6 + mid.b * 0.5));
        lay(19, w, 2.2, 1.9, vec3(0.1, 0.058, 0.028), trod * smoothstep(0.53, 0.62, near.g * 0.6 + fine.r * 0.3 + mid.r * 0.2) * 0.9);
        lay(65, w, 2.9, 2.6, vec3(0.09, 0.1, 0.045), trod * smoothstep(0.58, 0.72, mid.g * 0.5 + near.b * 0.45 + fine.g * 0.2) * 0.75);
        // Dry grass, pressed flat.
        spread(18, w, 3.0, vec3(0.14, 0.105, 0.048), meadow, mid.r);
        lay(65, w, 3.3, 0.3, vec3(0.19, 0.18, 0.08), meadow * smoothstep(0.4, 0.62, mid.b * 0.6 + near.r * 0.45) * 0.8);
        lay(13, w, 3.0, 1.1, vec3(0.13, 0.098, 0.062), meadow * smoothstep(0.55, 0.66, near.b * 0.55 + mid.g * 0.5));
        // What has burned, with embers still in it.
        float burnt = smoothstep(0.35, 0.62, l.a + ragged * 0.12);
        lay(64, w, 2.7, 0.0, vec3(0.13, 0.12, 0.115), burnt);
        float crumb = texture2D(cloud, w * 2.3 + 0.27).g, coal = burnt * smoothstep(0.68, 0.84, crumb * 0.5 + fine.g * 0.35 + near.r * 0.2) * smoothstep(0.2, 0.7, l.b);
        lit += vec3(1.0, 0.17, 0.018) * coal * (0.6 + 0.4 * sin(now * 2.3 + near.g * 40.0)) * 0.6;
        // Stones and wet mud along the water.
        float bank = smoothstep(-1.9, -0.3, l.g + ragged * 0.35);
        lay(28, w, 3.0, 0.2, vec3(0.062, 0.047, 0.032), bank);
        lay(66, w, 2.3, 0.5, vec3(0.2, 0.19, 0.165), smoothstep(-1.1, 0.0, l.g + ragged * 0.3));
        // The highway: worn asphalt between gravel shoulders, with three lanes one way.
        float road = inRect(highway, w), across = highway.w - highway.y;
        if (road > -3.0) {
          lay(27, w, 2.4, 0.3, vec3(0.12, 0.112, 0.1), smoothstep(-2.4, -1.2, road + (near.r - 0.5) * 1.6));
          float edge = smoothstep(-0.12, 0.02, road + (fine.r - 0.5) * 0.25);
          if (edge > 0.0) {
            vec3 under = ink, bump = rise;
            spread(31, w, 9.0, vec3(0.062, 0.061, 0.061), 1.0, mid.b);
            vec3 stones = texture(skins, vec3(w / 2.4, 1.0)).rgb * 2.0; ink *= mix(vec3(1.0), stones, 0.6);
            lay(30, w, 4.2, 0.9, vec3(0.055), smoothstep(0.5, 0.6, mid.r + (near.g - 0.5) * 0.25));
            float c = w.y - highway.y, worn = smoothstep(0.25, 0.55, near.b * 0.7 + mid.g * 0.5 + fine.r * 0.2 - 0.12);
            float yellow = step(abs(c - 0.75), 0.07), white = max(step(abs(across - c - 0.75), 0.07), lanes(w));
            ink = mix(ink, vec3(0.32, 0.31, 0.29) * (0.6 + stones * 0.4), white * worn * 0.85); ink = mix(ink, vec3(0.34, 0.2, 0.03) * (0.6 + stones * 0.4), yellow * worn * 0.85);
            ink *= 1.0 - 0.45 * smoothstep(0.52, 0.75, near.r * 0.5 + mid.b * 0.5);
            // Leaves have drifted in from the trees.
            lay(19, w, 2.2, 0.4, vec3(0.11, 0.066, 0.034), smoothstep(0.5, 0.62, near.g * 0.6 + fine.r * 0.25 + 0.3 * smoothstep(4.0, 0.0, road) - 0.05) * 0.9);
            ink = mix(under, ink, edge); rise = mix(bump, rise, edge);
          }
        }
        float low = far.g * 0.55 + mid.b * 0.45 + (near.r - 0.5) * 0.14 - dot(ink, vec3(0.5));
        puddle = smoothstep(0.62, 0.68, low) * (road > 0.0 ? 1.0 : trod * 0.85) * (1.0 - burnt) * (1.0 - meadow);
        damp = max(smoothstep(0.42, 0.62, low) * 0.8, bank) * (1.0 - burnt);
        ink *= mix(1.0, 0.5, damp) * mix(1.0, 0.55, puddle);
        ink *= diffuse; diffuseColor.rgb = ink; lit += ink * fireLight(w, l.b);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(max(rise.b * mix(1.0, 0.62, damp), roughness - 1.0), 0.14, 1.0), 0.04, puddle);')
      .replace('#include <normal_fragment_maps>', `{
          vec2 tip = (rise.xy * 2.0 - 1.0) * mix(1.8, 0.03, puddle); vec3 up = normalize(vNormal), n = normalize((vec4(up, 0.0) * viewMatrix).xyz);
          normal = normalize(mat3(viewMatrix) * normalize(n + vec3(tip.x, 0.0, tip.y)));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - max(puddle, damp * 0.08);');
  };
  m.customProgramCacheKey = () => 'soil';
  return m;
}

/** Dark, slow water with rings and wedges over whatever swims in it. `wild` makes it a river. */
function water(wild: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.1, envMapIntensity: 1.6 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sheets, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 flow; varying vec2 vFlow; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vFlow = flow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vFlow; varying vec3 vAt; vec3 lit = vec3(0.0); vec2 slope = vec2(0.0); float foam = 0.0;\n${LAND}\n${LAYERS()}
        uniform vec4 wakeAt[${MOST_WAKES}]; uniform float wakePower[${MOST_WAKES}];
        /** How far the surface is pushed up by what swims below it. */
        float pushed(vec2 p) {
          float sum = 0.0;
          for (int i = 0; i < ${MOST_WAKES}; i++) {
            float k = wakePower[i]; if (k <= 0.001) continue;
            vec2 v = p - wakeAt[i].xy, way = wakeAt[i].zw; float d = length(v); if (d > 9.0) continue;
            float behind = -dot(v, way), aside = abs(v.x * way.y - v.y * way.x), arm = aside - behind * 0.42 - 0.12;
            // Two arms trail behind it, with smaller waves between them. Rings alone show one that hardly moves.
            float fade = smoothstep(-0.4, 0.5, behind) * exp(-behind * 0.3), strong = smoothstep(0.12, 0.6, k);
            sum += strong * fade * (exp(-arm * arm * 16.0) * 1.3 + 0.45 * sin(behind * 5.5 + now * 5.0) * smoothstep(0.1, -0.5, arm) * exp(-aside * 1.2));
            sum += strong * 1.1 * exp(-dot(v - way * 0.25, v - way * 0.25) * 5.0);
            sum += k * 0.8 * sin(d * 9.0 - now * 7.0) * exp(-d * 1.15) * smoothstep(0.05, 0.5, d);
          }
          return sum;
        }`)
      .replace('#include <map_fragment>', `
        vec2 w = vAt.xz; vec4 l = landAt(w); vec2 way = normalize(vFlow + 1e-4), side = vec2(-way.y, way.x), q = vec2(dot(w, way), dot(w, side));
        float speed = ${wild ? '1.3' : '0.55'}, size = ${wild ? '0.62' : '1.0'};
        // Two looks at the same current take turns, so that it can run forever without being stretched.
        for (int i = 0; i < 2; i++) {
          float t = fract(now * 0.21 + float(i) * 0.5), k = 1.0 - abs(t * 2.0 - 1.0); vec2 p = (q - vec2(t * speed * 4.0, float(i) * 3.3)) * size;
          vec3 a = texture2D(cloud, p * vec2(0.23, 0.42)).rgb, b = texture2D(cloud, p * vec2(0.7, 1.15) + 0.4).rgb;
          slope += (way * (a.r + b.g - 1.0) + side * (a.g + b.b - 1.0)) * k * ${wild ? '0.55' : '0.3'};
          foam += smoothstep(0.62, 0.8, a.b * 0.6 + b.r * 0.55) * k;
        }
        float e = 0.05, h = pushed(w), depth = ${wild ? '9.0' : 'max(l.g, 0.0)'};
        slope += (vec2(h - pushed(w + vec2(e, 0.0)), h - pushed(w + vec2(0.0, e))) / e) * 0.17;
        // The stones show through where it is shallowest.
        lay(66, w + slope * 0.06, 2.3, 0.5, vec3(0.085, 0.095, 0.075), 1.0);
        ink = mix(vec3(0.0055, 0.0095, 0.009), ink, exp(-depth * 2.4) * 0.9);
        float shore = ${wild ? '0.0' : 'smoothstep(0.75, 0.1, l.g + (texture2D(cloud, q * 0.7).r - 0.5) * 1.1)'};
        foam = foam * ${wild ? '0.3 * smoothstep(1.0, 1.7, foam)' : 'shore * 0.4 * smoothstep(0.8, 1.5, foam)'} + smoothstep(0.35, 1.2, h) * 0.55;
        ink = mix(ink, vec3(0.3, 0.33, 0.34), clamp(foam, 0.0, 0.75));
        diffuseColor.rgb = ink; lit = ink * fireLight(w, l.b) + vec3(0.16, 0.22, 0.32) * max(h, 0.0) * 0.3;
        // Moonlight breaks on every ripple that leans the right way.
        lit += vec3(0.35, 0.45, 0.62) * (smoothstep(0.24, 0.5, dot(slope, vec2(-0.5, 0.75))) * 0.5 + smoothstep(0.05, 0.2, dot(slope, vec2(-0.5, 0.75))) * 0.045);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.09, 0.6, clamp(foam, 0.0, 1.0));')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * normalize(vec3(slope.x, 1.0, slope.y)));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = mix(0.35, 1.0, clamp(foam * 1.3 + length(slope) * 0.5, 0.0, 1.0));');
  };
  m.customProgramCacheKey = () => `water${wild}`;
  return m;
}

/** The road over the bridge. Everything on it is worked out from where in the world it is, so that no joint shows between two pieces. */
let road: THREE.MeshStandardMaterial | undefined;
export function deckRoad(): THREE.MeshStandardMaterial {
  if (road) return road;
  const m = road = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sheets, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 harm; varying vec3 vAt, vHarm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vHarm = harm;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt, vHarm; float puddle = 0.0, damp = 0.0, bare = 0.0; vec3 lit = vec3(0.0);\n${LAND}\n${LAYERS()}`)
      .replace('#include <map_fragment>', `
        vec2 w = vAt.xz; float middle = (highway.y + highway.w) * 0.5, c = w.y - middle, along = w.x - highway.z, side = 9.0 - abs(c);
        vec3 far = texture2D(cloud, w * 0.013).rgb, mid = texture2D(cloud, w * 0.047 + 0.37).rgb, near = texture2D(cloud, w * 0.19 + 0.71).rgb, fine = texture2D(cloud, w * 0.67 + 0.13).rgb;
        float inner = smoothstep(0.0, 9.0, min(vHarm.z, ${SECTION}.0 - vHarm.z)), burnt = vHarm.x * smoothstep(0.3, 0.75, inner * 0.9 + (mid.r - 0.5) * 0.9), torn = vHarm.y * smoothstep(0.25, 0.8, inner - (c + 9.0) * 0.12 + (near.g - 0.5) * 0.7);
        // Asphalt, laid in strips, with newer patches on it.
        spread(31, w, 9.0, vec3(0.066, 0.065, 0.065), 1.0, mid.b);
        vec3 stones = texture(skins, vec3(w / 2.4, 1.0)).rgb * 2.0; ink *= mix(vec3(1.0), stones, 0.6);
        vec2 cell = floor(vec2(along / 7.5, (c + 8.4) / 2.8)); float odd = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        ink *= mix(1.0, 0.72 + odd * 0.12, step(0.86, odd));
        lay(30, w, 4.2, 0.9, vec3(0.055), smoothstep(0.52, 0.62, mid.r + (near.g - 0.5) * 0.25 + torn * 0.3));
        // Tar runs in the seams between the slabs below, and where two strips meet.
        float seam = abs(fract(along / 7.5 + 0.5) - 0.5) * 7.5 + (fine.r - 0.5) * 0.05; ink *= mix(0.4, 1.0, smoothstep(0.02, 0.06, seam));
        // Tyres have polished two tracks in each lane, and left black marks where they locked.
        float lane = abs(abs(mod(c + 8.4, 5.6) - 2.8) - 0.85); ink *= mix(0.86, 1.0, smoothstep(0.1, 0.5, lane));
        float skid = smoothstep(0.6, 0.72, texture2D(cloud, vec2(along * 0.012, floor(c * 1.1 + 40.0) * 0.137)).g) * smoothstep(0.13, 0.05, abs(fract(c * 1.1) - 0.5 + sin(along * 0.11) * 0.18)); skid *= smoothstep(0.5, 0.62, texture2D(cloud, vec2(w.x * 0.021 + 0.3, floor(c * 0.36 + 9.0) * 0.23)).r) * smoothstep(0.25, 0.6, near.g + fine.r * 0.3); ink *= 1.0 - 0.6 * skid * (0.5 + fine.g);
        float worn = smoothstep(0.25, 0.55, near.b * 0.7 + mid.g * 0.5 + fine.r * 0.2 - 0.12) * (1.0 - burnt * 0.9);
        ink = mix(ink, vec3(0.32, 0.31, 0.29) * (0.6 + stones * 0.4), max(step(abs(c - 8.25), 0.07), lanes(w)) * worn * 0.85); ink = mix(ink, vec3(0.34, 0.2, 0.03) * (0.6 + stones * 0.4), step(abs(c + 8.25), 0.07) * worn * 0.85);
        // Grit, rust and leaves gather along the kerbs.
        lay(13, w, 3.2, 0.4, vec3(0.07, 0.055, 0.042), smoothstep(1.5, 0.1, side + (near.r - 0.5) * 1.8) * 0.85);
        lay(19, w, 2.2, 0.4, vec3(0.1, 0.06, 0.031), smoothstep(0.55, 0.66, near.g * 0.6 + fine.r * 0.25 + 0.14 * smoothstep(3.0, 0.0, side + (mid.g - 0.5) * 5.0) + 0.16 * smoothstep(40.0, 0.0, along) - 0.05 - 0.05 * smoothstep(40.0, 90.0, along)) * 0.9);
        // Old blood: pools, and trails where something was dragged off.
        float some = smoothstep(0.52, 0.62, texture2D(cloud, w * 0.017 + 0.6).b), pool = some * smoothstep(0.69, 0.74, texture2D(cloud, w * 0.09 + 0.9).b * 0.8 + fine.b * 0.2), trail = some * smoothstep(0.74, 0.86, texture2D(cloud, vec2(along * 0.05, c * 0.33 + sin(along * 0.31) * 0.22) + 0.17).r * 0.7 + fine.g * 0.3);
        float gore = max(pool, trail * 0.8) * (1.0 - burnt); ink = mix(ink, vec3(0.024, 0.0028, 0.0022), gore * 0.88);
        // Where the edge fell away, the concrete and its steel show.
        lay(17, w, 3.0, 0.3, vec3(0.105, 0.1, 0.092), torn);
        // Soot, with embers still in it.
        lay(64, w, 2.7, 0.0, vec3(0.05, 0.046, 0.044), burnt * 0.9);
        float crumb = texture2D(cloud, w * 2.3 + 0.27).g; lit += ink * vec3(1.0, 0.33, 0.07) * burnt * (0.85 + 0.15 * sin(now * 7.7 + w.x * 0.5) * sin(now * 4.9)) * (5.0 * exp(-(c + 9.0) * 0.42) + 1.6 * exp(-(9.0 - c) * 0.7));
        lit += vec3(1.0, 0.17, 0.018) * burnt * smoothstep(0.66, 0.82, crumb * 0.42 + fine.g * 0.2 + near.r * 0.36) * smoothstep(0.54, 0.7, mid.g * 0.6 + near.b * 0.42) * (0.6 + 0.4 * sin(now * 2.3 + near.g * 40.0)) * 0.55;
        // Steel teeth, so that the bridge can grow in the heat.
        float off = along - ${SECTION}.0 * floor(along / ${SECTION}.0 + 0.5), finger = step(0.5, fract(c * 4.0)); bare = step(abs(off), 0.27) * step(0.0, vHarm.z);
        // The gap runs around each finger: across its tip, and along its sides.
        float teeth = step(0.018, abs(off - mix(-0.13, 0.13, finger))) * max(step(0.13, abs(off)), step(0.07, 0.5 - abs(fract(c * 8.0) - 0.5) + 0.0)) * step(0.012, abs(abs(off) - 0.26));
        ink = mix(ink, vec3(0.07, 0.066, 0.062) * (0.5 + near.g) * mix(0.12, 1.0, teeth), bare); rise = mix(rise, vec3(0.5, 0.5, 0.42), bare);
        float low = far.g * 0.55 + mid.b * 0.45 + (near.r - 0.5) * 0.14 - dot(ink, vec3(0.5));
        puddle = max(smoothstep(0.62, 0.68, low) * (1.0 - bare), pool * 0.0); damp = max(smoothstep(0.42, 0.62, low) * 0.8, gore * 0.7);
        puddle *= 1.0 - burnt; damp *= 1.0 - burnt; ink *= mix(1.0, 0.5, damp * (1.0 - gore)) * mix(1.0, 0.55, puddle);
        diffuseColor.rgb = ink; lit += ink * fireLight(w, inRect(vec4(landArea.xy, landArea.xy + landArea.zw), w) > 0.0 ? landAt(w).b : 0.0);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(rise.b * mix(1.0, 0.62, damp), 0.14, 1.0), 0.04, puddle);')
      .replace('#include <normal_fragment_maps>', `{
          vec2 tip = (rise.xy * 2.0 - 1.0) * mix(1.8, 0.03, puddle);
          normal = normalize(mat3(viewMatrix) * normalize(vec3(tip.x, 1.0, tip.y)));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - max(puddle, damp * 0.08);');
  };
  m.customProgramCacheKey = () => 'deck';
  return m;
}

let followed: { mesh: THREE.Mesh; from: number } | undefined;
/** The river, as wide as the bridge gets long: one piece of it goes along below the player. */
function stream(river: Rect): THREE.Mesh {
  const g = new THREE.PlaneGeometry(130, 90).rotateX(-Math.PI / 2), flow = new Float32Array(g.getAttribute('position').count * 2);
  for (let i = 0; i < flow.length; i += 2) { flow[i] = 0.1; flow[i + 1] = 1; }
  g.setAttribute('flow', new THREE.BufferAttribute(flow, 2));
  const mesh = new THREE.Mesh(g, woodsStuff().river);
  mesh.receiveShadow = true; mesh.frustumCulled = false;
  followed = { mesh, from: river.x0 + 1 };
  return mesh;
}

/** Which way a creek runs at a spot. */
function current(woods: Woods, x: number, z: number): [number, number] {
  let best = Infinity, sx = 1, sz = 0;
  for (const { points } of woods.creeks) for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z, long = Math.hypot(dx, dz), t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (long * long), 0, 1), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (d < best) { best = d; sx = dx / long; sz = dz / long; }
  }
  return [sx, sz];
}

// ---- what grows

type Kind = 'wood' | 'leaf' | 'grass' | 'ember';
/** The scanned props' material, for shapes drawn many times over. Crowns thin out where they would hide the way. */
function bark(kind: Kind): THREE.MeshStandardMaterial {
  const m = makeSurface(), base = m.onBeforeCompile, leaf = kind === 'leaf' || kind === 'grass';
  if (leaf) m.side = THREE.DoubleSide;
  m.onBeforeCompile = (s, renderer) => {
    base.call(m, s, renderer);
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float now;')
      .replace('vAt = (modelMatrix * vec4(position, 1.0)).xyz; vOut = mat3(modelMatrix) * normal;', `
        vAt = (instanceMatrix * vec4(position, 1.0)).xyz; vOut = normal; vRest = vAt;
        ${leaf ? SWAY : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 hero; float thin = 0.0, fireGlow = 0.0;\n${LAND}
        float speck(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        {
          // Where on the ground would the eye end up if this were not in the way?
          vec3 look = vAt - cameraPosition; vec2 hit = vAt.xz + look.xz * (vAt.y / max(-look.y, 0.1));
          float over = smoothstep(-0.3, 1.0, wayAt(hit) + 14.0 * smoothstep(8.0, 11.0, vAt.y) * step(highway.z - 3.0, hit.x)), hides = smoothstep(4.6, 2.2, distance(hit, hero.xz + vec2(0.0, -0.7)));
          thin = max(over, hides) * smoothstep(${leaf ? '1.0, 2.4' : '1.7, 2.6'}, vAt.y) * step(0.5, -look.y);
          ${leaf ? '' : 'if (thin * 1.04 > speck(gl_FragCoord.xy)) discard;'}
        }
        ${leaf ? `{
          // The second picture of a leaf says in blue where it is see-through. From far away its edges blur, so ask for less.
          float blur = clamp(log2(max(length(du), length(dv)) * 1024.0) * 0.12, 0.0, 0.26);
          ${kind === 'grass' ? '// Blades are finer than a pixel, so each has a chance of being seen instead.\n          blur += 0.3 - 0.5 * speck(floor(vTile * 300.0));' : ''}
          if (relief.b < 0.5 - blur + thin * 0.2 || thin > speck(gl_FragCoord.xy)) discard;
          relief.b = 0.62;
        }` : ''}
        fireGlow = landAt(vAt.xz).b * exp(-max(vAt.y - 1.0, 0.0) * 0.16);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * fireLight(vAt.xz, fireGlow) * ${leaf ? '1.15' : '0.9'};
        ${kind === 'ember' ? `{
          // Cracks in the charred wood still burn.
          float crack = (drift(vAt.xz * 1.3) + drift(vAt.xy * vec2(1.6, 0.9) + 0.4)) * 0.35 + drift(vec2(vAt.x + vAt.y * 0.6, vAt.z - vAt.y) * 4.3 + 0.3) * 0.5, beat = 0.7 + 0.3 * sin(now * 2.6 + vAt.x * 3.0 + vAt.y * 2.0);
          totalEmissiveRadiance += (vec3(1.0, 0.16, 0.015) * smoothstep(0.1, 0.5, crack) + vec3(1.0, 0.5, 0.12) * smoothstep(0.45, 0.8, crack)) * beat * 1.5 * exp(-vAt.y * 0.24) * step(vColor.r, 0.2);
        }` : ''}`);
    if (leaf) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => `woods-${kind}`;
  return m;
}
const SWAY = /* glsl */`{
  float gust = sin(now * 0.9 + vAt.x * 0.13 + vAt.z * 0.09) * 0.6 + sin(now * 2.3 + vAt.x * 0.4) * 0.25, far = min(position.y * position.y * 0.0011 + position.y * 0.006, 0.3) + length(position.xz) * 0.012;
  transformed.x += gust * far; transformed.y += sin(now * 3.1 + vAt.x * 1.7 + vAt.z * 1.3) * length(position.xz) * 0.012;
}`;

/** Shadows with the same holes in them as the leaves. */
function leafShadow(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sheets, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float layer; flat varying float vLayer; varying vec2 vTile; uniform float now;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLayer = layer; vTile = uv; vec3 vAt = (instanceMatrix * vec4(position, 1.0)).xyz;\n${SWAY}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2DArray scanReliefs; flat varying float vLayer; varying vec2 vTile; ${slotOf()}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (textureLod(scanReliefs, vec3(vTile, slotOf(floor(vLayer + 0.5) - 64.0)), 1.0).b < 0.4) discard;');
  };
  return m;
}

// Made once, so that going from level to level compiles nothing twice.
type Stuff = { wood: THREE.Material; leaf: THREE.Material; grass: THREE.Material; ember: THREE.Material; shadow: THREE.Material; soil: THREE.Material; creek: THREE.Material; river: THREE.Material; flame: THREE.Material; smoke: THREE.Material };
let stuff: Stuff | undefined;
export const woodsStuff = (): Stuff => stuff ??= { wood: bark('wood'), leaf: bark('leaf'), grass: bark('grass'), ember: bark('ember'), shadow: leafShadow(), soil: soil(), creek: water(false), river: water(true), flame: flameMaterial(), smoke: smokeMaterial() };

/** Collects everything that stands about, then makes one mesh for each shape in each tile. */
export class Stand {
  private readonly lots = new Map<string, { m: THREE.Matrix4; tint: THREE.Color }[]>();
  constructor(private readonly ground: (x: number, z: number) => number) {}

  put(name: string, x: number, z: number, turn: number, scale: number | [number, number, number] = 1, tint = 0xffffff, lift = 0): void {
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale, key = `${name}|${Math.floor(x / TILE)}|${Math.floor(z / TILE)}`, list = this.lots.get(key) ?? [];
    list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z) + lift, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(...s)), tint: new THREE.Color(tint) });
    this.lots.set(key, list);
  }

  build(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const [key, list] of this.lots) {
      const name = key.split('|')[0];
      for (const { slot, geometry } of getModel(name)) {
        const leaf = slot === 'leaf', mesh = new THREE.InstancedMesh(geometry, leaf ? (name.startsWith('grass') ? stuff!.grass : stuff!.leaf) : /^(firetree|brushfire)/.test(name) ? stuff!.ember : stuff!.wood, list.length);
        list.forEach(({ m, tint }, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, tint); });
        mesh.receiveShadow = true;
        // What is lower than a boot throws no shadow worth its price.
        mesh.castShadow = !/^(grass|fern|bush|thicket|deadwood|rock)/.test(name);
        if (leaf) mesh.customDepthMaterial = stuff!.shadow;
        if (mesh.material === stuff!.grass) mesh.renderOrder = LAST.grass;
        mesh.computeBoundingSphere();
        out.push(asPlants(mesh));
      }
    }
    return out;
  }
}

// ---- fire

/** Steady flames that the graphics card moves by itself. Each is one upright card. */
function flameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { now: uniforms.now },
    vertexShader: /* glsl */`
      attribute vec4 place; attribute vec2 shape; varying vec2 vUv; varying float vSeed;
      void main() {
        vUv = uv; vSeed = shape.y;
        vec3 p = place.xyz, eye = normalize(cameraPosition - p), up = normalize(vec3(0.0, 1.0, 0.0) + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * 0.75), side = normalize(cross(up, eye));
        p += side * position.x * place.w + up * (position.y + 0.42) * shape.x;
        gl_Position = projectionMatrix * viewMatrix * vec4(p + eye * 0.25, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying float vSeed; uniform float now;
      float hash(vec3 p) { p = fract(p * 0.3183 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
        return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y), mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + 1.0), f.x), f.y), f.z);
      }
      void main() {
        float t = now * (0.9 + 0.35 * fract(vSeed * 7.3)) + vSeed * 40.0, y = vUv.y; vec2 q = vec2((vUv.x - 0.5) * 5.4 + vSeed * 19.0, y * 2.7 - t * 2.1);
        q.x += (noise(vec3(q * 0.9, t * 0.7)) - 0.5) * 1.5 * y;
        float n = noise(vec3(q, t * 0.8)) * 0.58 + noise(vec3(q * 2.2, t * 1.5)) * 0.28 + noise(vec3(q * 4.9, t * 2.3)) * 0.14;
        // Broad and dense at the foot, torn into tongues above. It breathes.
        float x = abs(vUv.x - 0.5) * 2.0, wide = mix(0.92, 0.32, smoothstep(0.05, 0.9, y)), tall = 0.72 + 0.2 * noise(vec3(vSeed * 50.0, t * 0.9, 0.0));
        float body = 1.0 - pow(x / wide, 2.0) - pow(y / tall, 1.7) * 0.9 - smoothstep(0.35, 0.0, y) * 0.9;
        float d = (body * 0.85 + (n - 0.5) * 3.2 - 0.12) * smoothstep(0.03, 0.2 + 0.2 * x * x, y - 0.1 * x * x) * smoothstep(1.0, 0.85, x) * smoothstep(1.0, 0.86, y);
        if (d < 0.01) discard;
        float h = min(d, 1.0) * (1.25 - y * 0.55);
        vec3 c = vec3(1.0, 0.13, 0.008) * smoothstep(0.0, 0.35, h) * 0.75 + vec3(1.0, 0.32, 0.025) * smoothstep(0.25, 0.95, h) * 1.0 + vec3(1.0, 0.55, 0.16) * smoothstep(0.8, 1.3, h) * 1.0;
        float a = smoothstep(0.0, 0.55, d) * 0.5;
        gl_FragColor = vec4(c * a * 0.8, a);
      }`,
    transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
}

/** Smoke that rises, spreads and drifts east for ever. `shape` is how high it gets, and where in its rise it starts. */
function smokeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { now: uniforms.now, cloud: uniforms.cloud },
    vertexShader: /* glsl */`
      attribute vec4 place; attribute vec2 shape; uniform float now; varying vec2 vUv, vSpin; varying float vAge, vSeed;
      void main() {
        vAge = fract(now * 0.13 + shape.y); vSeed = shape.y; vUv = uv; float a = shape.y * 40.0 + now * 0.12 * (shape.y - 0.5); vSpin = vec2(cos(a), sin(a));
        vec3 p = place.xyz + vec3(vAge * vAge * 3.2 + sin(shape.y * 31.0) * 0.7, 1.0 + vAge * shape.x, sin(shape.y * 57.0) * 0.6);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        p += (right * position.x + up * position.y) * place.w * (0.5 + vAge * 1.5);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D cloud; uniform float now; varying vec2 vUv, vSpin; varying float vAge, vSeed;
      void main() {
        vec2 q = vUv - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard;
        q = vec2(q.x * vSpin.x - q.y * vSpin.y, q.x * vSpin.y + q.y * vSpin.x);
        float n = texture2D(cloud, q * 0.22 + vSeed * 7.1).r * 0.6 + texture2D(cloud, q * 0.6 - vSeed * 3.3 + vAge * 0.05).g * 0.4;
        float a = smoothstep(0.0, 0.5, (1.0 - r * r) * 0.9 + (n - 0.62) * 1.7) * smoothstep(0.0, 0.18, vAge) * smoothstep(1.0, 0.45, vAge) * 0.3;
        // The fire shines on it from below.
        gl_FragColor = vec4((vec3(0.016, 0.015, 0.015) + vec3(0.2, 0.062, 0.014) * exp(-vAge * 5.0) * n) * a, a);
      }`,
    transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
}

export function burn(flames: Flame[], rng: Rng, material: THREE.Material): THREE.Mesh[] {
  const tiles = new Map<string, Flame[]>(), quad = new THREE.PlaneGeometry(1, 1);
  for (const f of flames) { const key = `${Math.floor(f.x / TILE)}|${Math.floor(f.z / TILE)}`; tiles.set(key, [...(tiles.get(key) ?? []), f]); }
  return [...tiles.values()].map((list) => {
    // Those behind first.
    list.sort((a, b) => a.z - b.z);
    const g = new THREE.InstancedBufferGeometry(), box = new THREE.Box3();
    g.index = quad.index; g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((f) => [f.x, f.y, f.z, f.w])), 4));
    g.setAttribute('shape', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((f) => [f.h, rng()])), 2));
    for (const f of list) box.expandByPoint(new THREE.Vector3(f.x, f.y, f.z));
    g.instanceCount = list.length;
    g.boundingSphere = box.expandByScalar(5).getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, material);
    mesh.renderOrder = material === stuff!.flame ? 2 : 3;
    return mesh;
  });
}

// ---- laying it all out

export function makeWoods(level: LevelDef, rng: Rng): Forest {
  const woods = level.woods!, range = (a: number, b: number) => a + rng() * (b - a), pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
  const stuff = woodsStuff();
  const { field, highway, river, bridge } = woods, { bounds } = level;
  const area = { x0: Math.floor(bounds.x0 - DEEP), z0: Math.floor(bounds.z0 - DEEP), x1: Math.ceil(Math.min(bounds.x1, river.x0 + 36) + DEEP), z1: Math.ceil(bounds.z1 + DEEP) };
  const inside = (x: number, z: number) => insideWoods(woods, x, z), creek = (x: number, z: number) => creekAt(woods, x, z), ground = (x: number, z: number) => groundIn(woods, x, z);
  const inRect = (r: Rect, x: number, z: number) => Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
  const stand = new Stand(ground), flames: Flame[] = [], fires: Blaze[] = [], some = (kind: string) => pick(variants(kind));
  const flame = (x: number, z: number, w: number, h: number, y = ground(x, z)) => flames.push({ x, y: y - 0.1, z, w, h });
  const blaze = (x: number, z: number, size: number, y = 0.6) => fires.push({ x, y, z, size, drawn: true });

  // ---- the level's own things
  const near = (x: number, z: number, gap: number) => level.props.some((p) => Math.hypot(p.x - x, p.z - z) < gap + (p.prop === 'fallentree' || p.prop === 'brushfire' ? 3 : p.prop === 'boulders' ? 1.5 : 0));
  /** Fire climbing a trunk, broad at the foot. */
  const blazing = (x: number, z: number, size: number) => { for (let i = 0; i < 15; i++) flame(x + range(-0.22, 0.22) * (i < 4 ? 2.4 : 1), z + 0.12 + range(-0.05, 0.2), range(0.7, 1.15) * (i < 4 ? 1.35 : 1), range(1.5, 2.6) * size, ground(x, z) + i * 0.36 * size); };
  const placed = (p: PropPlacement) => {
    const turn = rad(p.rot ?? 0), c = Math.cos(turn), s = Math.sin(turn), at = (x: number, z: number) => [p.x + x * c + z * s, p.z - x * s + z * c] as const;
    stand.put(some(p.prop), p.x, p.z, p.prop === 'pine' || p.prop === 'firetree' ? rng() * 6.3 : turn, 1);
    if (p.prop === 'firetree') { blazing(p.x, p.z, 1); blaze(p.x, p.z, 1.6, 1.6); }
    if (p.prop === 'brushfire') { for (let i = 0; i < 26; i++) { const x = range(-3.6, 3.6), [fx, fz] = at(x, range(-0.9, 1.1)); flame(fx, fz, range(1.1, 2.1), range(1.2, 2.7) * (1 - Math.abs(x) * 0.13), range(0.15, 0.7)); } for (const x of [-2.2, 2.2]) { const [fx, fz] = at(x, 0); blaze(fx, fz, 1.8, 0.9); } }
  };
  for (const p of level.props) if (woodland(level, p.prop)) placed(p);
  const wrecked = level.props.some((p) => p.prop === 'heliwreck');
  /** Where the crash burnt the grass away. */
  const fell = (x: number, z: number) => (wrecked ? searedAt(x, z) : 0);
  // Its own fires burn in the same tongues as the field.
  if (wrecked) for (const f of wreckFires()) for (let i = 0; i < 16; i++) { const far = rng() ** 0.7, a = rng() * 6.3; flame(f.x + Math.cos(a) * far * f.size * 0.45, f.z + Math.sin(a) * far * f.size * 0.4, range(0.5, 0.85) * (0.6 + f.size * 0.22), range(0.75, 1.1) * f.size * (1.1 - far * 0.7), f.y - 0.45); }

  // ---- the burning field
  const band = (r: number) => { // Its west, south and east sides, `r` metres in.
    const list: [number, number][] = [];
    for (let z = field.z0 + 1; z < field.z1 - r; z += 0.62) list.push([field.x0 + r, z], [field.x1 - r, z]);
    // The south burns further in, since the camera sees least on that side.
    for (let x = field.x0 + r; x < field.x1 - r; x += 0.62) list.push([x, field.z1 - r - 1.6]);
    return list;
  };
  for (const [r, w, h, keep] of [[1.5, 1.0, 1.0, 0.45], [0.7, 1.3, 1.9, 0.9], [-0.2, 1.5, 2.8, 0.9], [-1.4, 1.7, 3.0, 0.65], [-3.6, 1.5, 1.6, 0.25]]) for (const [x, z] of band(r)) {
    const lean = -ragged(x, z) * 0.6, fx = x + range(-0.45, 0.45) + (x < field.x0 + 3 ? lean : x > field.x1 - 3 ? -lean : 0), fz = z + range(-0.45, 0.45) - (z > field.z1 - 3.4 && Math.abs(x - (field.x0 + field.x1) / 2) < 8 ? lean : 0), patchy = Math.sin(x * 0.7 + z * 0.4) * 0.25 + Math.sin(x * 0.23 - z * 0.31) * 0.2;
    if (rng() > keep + patchy) continue;
    // Lower in the south, where they stand between the player and the camera.
    const k = range(0.6, 1.2) * (1 + patchy) * (z > field.z1 - 3.4 ? 0.72 : 1);
    flame(fx, fz, w * k, h * k);
  }
  for (let i = 0; i < 9; i++) { const u = (i + 0.5) / 9; blaze(field.x0 - 1, field.z0 + 1 + u * (field.z1 - field.z0), 2, 0.7); blaze(field.x1 + 1, field.z0 + 1 + u * (field.z1 - field.z0), 2, 0.7); if (i % 2) blaze(field.x0 + u * (field.x1 - field.x0), field.z1 + 1, 2, 0.7); }

  // ---- forest fires: patches where a few trees stand burning, some steps off the way
  const patches: { x: number; z: number; r: number }[] = [], open = (x: number, z: number) => river.x0 - 6 < x || inRect(highway, x, z) > -5 || creek(x, z) > -3;
  const wide = { x: area.x1 - area.x0, z: area.z1 - area.z0 };
  for (let i = 0; i < 9000; i++) {
    const x = area.x0 + rng() * wide.x, z = area.z0 + rng() * wide.z, d = inside(x, z), r = range(2.2, 3.6);
    if (d > -r - 0.6 || d < -9 || open(x, z) || inRect(field, x, z) > -9 || patches.some((p) => Math.hypot(p.x - x, p.z - z) < 21)) continue;
    // To the south of the way only its light would show, and its smoke would be in the way.
    if (inside(x, z - r - 2.5) > 0 && inside(x, z + r + 2.5) < 0) continue;
    patches.push({ x, z, r });
  }
  for (const { x, z, r } of patches) {
    const many = Math.round(r * 9);
    for (let i = 0; i < many; i++) { const a = rng() * 6.3, k = Math.sqrt(rng()) * r, fx = x + Math.cos(a) * k, fz = z + Math.sin(a) * k * 0.8, tall = range(0.9, 2.5) * (1.25 - k / r * 0.6); if (inside(fx, fz) < -0.5) flame(fx, fz, tall * range(0.65, 0.95), tall); }
    for (let i = 0; i < 2 + r; i++) {
      const a = i * 2.4 + rng(), k = r * range(0.35, 0.9), tx = x + Math.cos(a) * k, tz = z + Math.sin(a) * k;
      if (inside(tx, tz) > -1) continue;
      const size = range(0.8, 1.15);
      stand.put(some('firetree'), tx, tz, rng() * 6.3, size);
      blazing(tx, tz, size);
    }
    stand.put(some('brushfire'), x, z, rng() * 6.3, 0.62);
    blaze(x, z, 2.4, 1.5);
  }
  const burning = (x: number, z: number, gap: number) => patches.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + gap);

  // ---- the forest
  /** How tall something may be before the camera sees it in front of the way. */
  const room = (x: number, z: number) => { for (let d = 0.5; d < 11; d += 0.9) if (inside(x, z - d) > 0.6 || inside(x - 1.4, z - d) > 0.6 || inside(x + 1.4, z - d) > 0.6) return (d + 1.6) * 1.25; return 20; };
  const dry = (x: number, z: number, gap: number) => creek(x, z) < -gap && inRect(river, x, z) < -gap && inRect(highway, x, z) < -gap - 0.6;
  const wander = <T>(step: number, visit: (x: number, z: number, d: number) => T) => {
    for (let gx = area.x0; gx < area.x1; gx += step) for (let gz = area.z0; gz < area.z1; gz += step) {
      const x = gx + rng() * step, z = gz + rng() * step, d = inside(x, z);
      if (d > -DEEP) visit(x, z, d);
    }
  };
  const greens = [0xffffff, 0xe6ecd8, 0xd2dcc4, 0xf2e6c8, 0xc6d0bc], browned = [0xc89a5c, 0xa87a48, 0xb88c58];
  wander(2.5, (x, z, d) => {
    if (d > -1.1 || !dry(x, z, 1.4) || inRect(field, x, z) > -6.5 || burning(x, z, 0.4) || near(x, z, 1.6)) return;
    const h = room(x, z), scorched = burning(x, z, 3.2), tint = scorched ? pick([0x8a6438, 0x6a4c30]) : rng() < 0.06 ? pick(browned) : pick(greens), turn = rng() * 6.3;
    if (h > 9) { const name = rng() < 0.08 ? 'deadtree1' : pick(['fir1', 'fir2', 'fir3', 'fir1', 'fir2', 'pine1', 'pine2']); stand.put(name, x, z, turn, range(0.82, 1.12), tint); }
    else if (h > 5) { if (rng() < 0.12) stand.put('deadtree2', x, z, turn, range(0.8, 1.1)); else stand.put(pick(['sapling2', 'sapling2', 'fir2']), x, z, turn, 1, tint); }
    else if (h > 3 && d < -1.4 && rng() < 0.75) stand.put('sapling1', x, z, turn, range(0.7, 1.05), tint);
  });
  // Its edge is thick, so that nobody wonders whether they could get through.
  wander(1.25, (x, z, d) => {
    if (d > -0.35 || d < -7 || !dry(x, z, 0.7) || inRect(field, x, z) > -5.5 || burning(x, z, 0) || near(x, z, 1.2)) return;
    const edge = d > -2.6, luck = rng(), turn = rng() * 6.3, tint = rng() < 0.22 ? pick(browned) : pick(greens);
    if (edge ? luck < 0.42 : luck < 0.14) stand.put(some('bush'), x, z, turn, range(0.8, 1.35), tint);
    else if (luck < 0.72) stand.put(some('fern'), x, z, turn, range(0.8, 1.35), tint);
    else if (luck < 0.78 && edge) stand.put(some('boulder'), x, z, turn, range(0.45, 0.85));
    else if (luck < 0.82) stand.put(some('rock'), x, z, turn, range(0.8, 1.5));
    else if (luck < 0.86) stand.put(some('deadwood'), x, z, turn, range(0.8, 1.3));
    else if (luck < 0.875) stand.put(some('stump'), x, z, turn, range(0.8, 1.2));
    else if (luck < 0.89 && d < -2.4) stand.put(some('log'), x, z, turn, 1);
    else stand.put('grass3', x, z, turn, range(1, 1.6), tint);
  });
  // Low things may stand on the way itself, thickest beside the trees.
  wander(0.6, (x, z, d) => {
    const bushy = 2.6 + 1.4 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2);
    if (d < -1.5 || d > bushy || !dry(x, z, 0.4) || inRect(field, x, z) > -1 || rng() > 1.05 - (d / bushy) * 0.95) return;
    const luck = rng();
    if (luck < 0.86) stand.put(pick(['grass2', 'grass3', 'grass3']), x, z, rng() * 6.3, range(0.6, 1.2), pick([0xb8c49a, 0xd8d4a8, 0x9cac80, 0xe0cc98]));
    else if (luck < 0.94) stand.put(some('fern'), x, z, rng() * 6.3, range(0.35, 0.7), pick(greens));
    else if (luck < 0.97) stand.put(some('rock'), x, z, rng() * 6.3, range(0.25, 0.6));
    else stand.put(some('deadwood'), x, z, rng() * 6.3, range(0.5, 0.9));
  });
  // Stones and reeds where the banks are.
  wander(0.95, (x, z, d) => {
    const c = creek(x, z);
    if (inRect(highway, x, z) > -1 || c < -1.3 || c > 0.35 || x > river.x0) return;
    if (rng() < 0.22) stand.put(some('rock'), x, z, rng() * 6.3, d > -0.2 ? range(0.2, 0.5) : range(0.6, 1.5));
    else if (c < 0 && rng() < 0.45) stand.put('grass2', x, z, rng() * 6.3, range(0.9, 1.7), 0xc4d0a0);
  });
  // The field's grass, in waves of taller and shorter, burnt away toward the flames.
  for (let gx = field.x0 - 5; gx < field.x1 + 5; gx += 0.47) for (let gz = field.z0 - 3; gz < field.z1 + 5; gz += 0.47) {
    const x = gx + rng() * 0.47, z = gz + rng() * 0.47, in_ = inRect(field, x, z), burnt = Math.max(fell(x, z), clamp(1 - (Math.min(x - field.x0, field.x1 - x, field.z1 - 1.6 - z) + ragged(x, z) - 0.6) / 2.6, 0, 1)), wave = Math.sin(x * 0.42 + Math.sin(z * 0.3) * 1.6) + Math.sin(z * 0.5 - x * 0.17);
    if (in_ < 0 && z < field.z0 + 1 || near(x, z, 0.5) || rng() < 0.2 + burnt * 0.62 - wave * 0.09 || (fell(x, z) > 0.75 && rng() < 0.8)) continue;
    stand.put(pick(['grass1', 'grass1', 'grass2']), x, z, rng() * 6.3, range(0.85, 1.25) * (1 + wave * 0.16) * (1 - burnt * 0.68), burnt > 0.3 ? pick([0x2a2420, 0x3c2e22, 0x1c1816]) : pick([0xffffff, 0xf0e2b8, 0xdccf9c, 0xe8e0b0]));
  }

  // ---- highway and bridge
  const objects: THREE.Object3D[] = [bridgeEntrance(bridge.x, bridge.z)];
  const chain = { ...woods, highway: { x0: 0, x1: -1, z0: 0, z1: -1 } }; // The way without the road.
  for (let x = highway.x0 + 2; x < highway.x1 - 1; x += 4) for (const [z, out] of [[highway.z0 - 0.5, -1], [highway.z1 + 0.5, 1]]) {
    if ([-2, 0, 2].some((o) => insideWoods(chain, x + o, z + out) > -0.3)) continue;
    stand.put('guardrail1', x, z, out > 0 ? 0 : Math.PI, 1, 0xffffff, -ground(x, z));
  }
  for (let i = 0; i < 260; i++) { // Rubble along the river's bank.
    const x = river.x0 + range(-1, 7), z = range(river.z0, river.z1);
    if (inRect(highway, river.x0 - 1, z) < -1.5) stand.put(rng() < 0.4 ? some('boulder') : some('rock'), x, z, rng() * 6.3, range(0.6, 1.4));
  }
  objects.push(sign(bridge.x - 13, highway.z0 - 2.4));

  uniforms.land.value?.dispose(); forgetNear();
  uniforms.land.value = drawLand(woods, area, flames);
  uniforms.landArea.value.set(area.x0, area.z0, area.x1 - area.x0, area.z1 - area.z0);
  uniforms.field.value.set(field.x0, field.z0, field.x1, field.z1); uniforms.highway.value.set(highway.x0, highway.z0, highway.x1, highway.z1);
  uniforms.cloud.value = clouds(); uniforms.first.value = firstSheet('forest');

  objects.push(...carpet(area, 1, ground, (x, z) => inside(x, z) > -DEEP - 3 && !(inRect(highway, x, z) < 0 && x > river.x0 + 9), stuff.soil));
  objects.push(...carpet(area, 1, () => -CREEK.water, (x, z) => creek(x, z) > -1.2 && x < river.x0 + 1, stuff.creek, (x, z) => current(woods, x, z)));
  objects.push(stream(river));
  const smoke = fires.flatMap((f) => Array.from({ length: 6 }, (): Flame => ({ x: f.x, y: f.y, z: f.z, w: range(1.1, 1.8) * f.size * 0.8, h: range(6, 9) })));
  objects.push(...stand.build(), ...burn(flames, rng, stuff.flame), ...burn(smoke, rng, stuff.smoke));
  return { objects, fires };
}

/** The land at the far end of the bridge: the road runs on between trees, and part of the wood burns. It begins at `x`, and `z` is the middle of the road. */
export function farBank(x: number, z: number, rng: Rng): Forest {
  const stuff = woodsStuff(), range = (a: number, b: number) => a + rng() * (b - a), pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)], some = (kind: string) => pick(variants(kind));
  const none = { x0: -9e5, z0: -9e5, x1: -9e5, z1: -9e5 }, highway = { x0: x, z0: z - 9, x1: x + 110, z1: z + 9 }, area = { x0: Math.floor(x) - 6, z0: Math.floor(z) - 32, x1: Math.floor(x) + 90, z1: Math.floor(z) + 32 };
  const woods: Woods = { field: none, trail: [], creeks: [], river: { x0: x - 60, z0: z - 200, x1: x, z1: z + 200 }, highway, bridge: { x, z, turn: 90 } };
  const ground = (gx: number, gz: number) => groundIn(woods, gx, gz), stand = new Stand(ground), flames: Flame[] = [], fires: Blaze[] = [];
  const out = (gz: number) => Math.abs(gz - z) - 9, flame = (fx: number, fz: number, w: number, h: number, y = ground(fx, fz)) => flames.push({ x: fx, y: y - 0.1, z: fz, w, h });
  // Three trees and the brush below them burn, on the side that the camera sees.
  const patches = [[17, -16], [44, -14.5], [68, -17]].map(([px, pz]) => [x + px, z + pz]), burning = (gx: number, gz: number, gap: number) => patches.some(([px, pz]) => Math.hypot(px - gx, pz - gz) < gap);
  for (const [px, pz] of patches) {
    for (let i = 0; i < 26; i++) { const a = rng() * 6.3, k = Math.sqrt(rng()) * 3, tall = range(0.9, 2.4) * (1.25 - k * 0.2); flame(px + Math.cos(a) * k, pz + Math.sin(a) * k * 0.8, tall * range(0.65, 0.95), tall); }
    for (let i = 0; i < 4; i++) {
      const tx = px + Math.cos(i * 2.4) * range(1, 2.6), tz = pz + Math.sin(i * 2.4) * range(1, 2.4), size = range(0.8, 1.1);
      stand.put(some('firetree'), tx, tz, rng() * 6.3, size);
      for (let j = 0; j < 14; j++) flame(tx + range(-0.25, 0.25), tz + range(0, 0.3), range(0.7, 1.2), range(1.5, 2.6) * size, ground(tx, tz) + j * 0.36 * size);
    }
    stand.put(some('brushfire'), px, pz, rng() * 6.3, 0.62);
    fires.push({ x: px, y: 1.5, z: pz, size: 2.4, drawn: true });
  }
  const greens = [0xffffff, 0xe6ecd8, 0xd2dcc4, 0xc89a5c];
  const wander = (step: number, visit: (gx: number, gz: number, d: number) => void) => { for (let gx = x + 1; gx < area.x1; gx += step) for (let gz = area.z0; gz < area.z1; gz += step) { const wx = gx + rng() * step, wz = gz + rng() * step, d = out(wz); if (d > 0.7 && d < 20) visit(wx, wz, d); } };
  wander(2.5, (gx, gz, d) => {
    if (d < 2.6 || gx < x + 3 || burning(gx, gz, 3)) return;
    // To the south they must stay low enough to look over.
    const h = gz < z ? 20 : (d + 1.6) * 1.25, tint = pick(greens), turn = rng() * 6.3;
    if (h > 9) stand.put(pick(['fir1', 'fir2', 'fir3', 'pine1', 'deadtree1']), gx, gz, turn, range(0.8, 1.1), tint); else if (h > 5) stand.put('sapling2', gx, gz, turn, 1, tint); else stand.put('sapling1', gx, gz, turn, range(0.7, 1), tint);
  });
  wander(1.2, (gx, gz, d) => {
    if (burning(gx, gz, 2.4) || rng() < 0.25) return;
    const luck = rng(), turn = rng() * 6.3;
    if (luck < 0.25 && d > 1.4) stand.put(some('bush'), gx, gz, turn, range(0.7, 1.2), pick(greens)); else if (luck < 0.45) stand.put(some('fern'), gx, gz, turn, range(0.6, 1.2), pick(greens)); else if (luck < 0.52) stand.put(some('rock'), gx, gz, turn, range(0.6, 1.4)); else stand.put(pick(['grass2', 'grass3']), gx, gz, turn, range(0.8, 1.4), pick([0xb8c49a, 0xd8d4a8, 0x9cac80]));
  });
  for (let gx = x + 3; gx < area.x1; gx += 4) for (const side of [-1, 1]) stand.put('guardrail1', gx, z + side * 9.5, side > 0 ? 0 : Math.PI, 1, 0xffffff, -ground(gx, z + side * 9.5));
  // From here on the map that the shaders read shows this bank. The first one is far out of sight by now.
  if (near) uniforms.land.value?.dispose(); else if (uniforms.land.value) near = { land: uniforms.land.value, area: uniforms.landArea.value.clone() };
  uniforms.land.value = drawLand(woods, area, flames); uniforms.landArea.value.set(area.x0, area.z0, area.x1 - area.x0, area.z1 - area.z0);
  const strip = new THREE.PlaneGeometry(110, 18.4).rotateX(-Math.PI / 2), road = new THREE.Mesh(strip, deckRoad());
  strip.setAttribute('harm', new THREE.BufferAttribute(Float32Array.from({ length: 12 }, (_, i) => (i % 3 === 2 ? -1 : 0)), 3));
  road.position.set(x + 55, 0.012, z); road.receiveShadow = true;
  const smoke = fires.flatMap((f) => Array.from({ length: 6 }, (): Flame => ({ x: f.x, y: f.y, z: f.z, w: range(1.5, 2.6), h: range(6, 9) })));
  const soil = carpet(area, 1, ground, (gx, gz) => gx > x - 5 && out(gz) > -2, stuff.soil);
  return { objects: [...soil, road, ...stand.build(), ...burn(flames, rng, stuff.flame), ...burn(smoke, rng, stuff.smoke)], fires };
}

/** A green sign over two posts, turned to the camera. */
function sign(x: number, z: number): THREE.Group {
  const g = new THREE.Group(), words: [string, number, number][] = [['MERCER RIVER', 0.62, 3.55], ['BRIDGE', 0.62, 2.8]];
  const box = (w: number, h: number, d: number, bx: number, y: number, bz: number, color: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.6 })); m.position.set(bx, y, bz); m.castShadow = m.receiveShadow = true; g.add(m); };
  box(6, 2.1, 0.08, 0, 3.15, 0, 0x8a8f8a); box(5.86, 1.96, 0.1, 0, 3.15, 0.01, 0x0b3d22);
  for (const s of [-2.2, 2.2]) box(0.16, 4.2, 0.16, s, 2, -0.14, 0x5a5e5c);
  for (const [word, h, y] of words) { const t = textPlane(word, h, '#b9c2ba'); (t.material as THREE.MeshBasicMaterial).color.setScalar(0.32); t.position.set(0, y, 0.08); g.add(t); }
  g.position.set(x, 0, z); g.rotation.set(rad(-8), 0, 0);
  return g;
}
