import * as THREE from 'three';
import type { Rect } from '../data/level';
import { RIVER_LEVEL } from '../data/docksgear';
import { clouds } from '../view/post';

/** The wide, dark river of the docks. One material for every piece of it, which knows what floats on it and what swims under it. */
const HULLS = 2, SHADES = 6;
const u = {
  cloud: { value: null as THREE.Texture | null }, time: { value: 0 }, /** Metres the water has run on by itself and past a boat that stays where it is. */ run: { value: 0 },
  /** x, z, and the way its bow points. */ hullAt: { value: Array.from({ length: HULLS }, () => new THREE.Vector4()) },
  /** Half its length and width, metres a second through the water, and 0 for none. */ hull: { value: Array.from({ length: HULLS }, () => new THREE.Vector4()) },
  /** x, z, and the way the nose points. */ shadeAt: { value: Array.from({ length: SHADES }, () => new THREE.Vector4()) },
  /** Metres under the surface, and how clearly it is seen from 0 to 1. */ shade: { value: Array.from({ length: SHADES }, () => new THREE.Vector2()) },
};
let surface: THREE.MeshStandardMaterial | undefined;
function material(): THREE.MeshStandardMaterial {
  if (surface) return surface;
  u.cloud.value = clouds();
  const m = surface = new THREE.MeshStandardMaterial({ roughness: 0.1, envMapIntensity: 1.5 }); m.name = 'dockriver';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vAt; uniform sampler2D cloud; uniform float time, run; uniform vec4 hullAt[${HULLS}], hull[${HULLS}], shadeAt[${SHADES}]; uniform vec2 shade[${SHADES}];
        vec2 slope = vec2(0.0); float foam = 0.0; vec3 lit = vec3(0.0);
        /** Long swells and what the wind makes of them. */
        float swell(vec2 p) {
          return sin(p.x * 0.42 + p.y * 0.16 + time * 0.9) * 0.22 + sin(p.x * 0.23 - p.y * 0.37 + time * 0.7) * 0.26
            + (texture2D(cloud, p * 0.034 + vec2(0.0, time * 0.008)).r - 0.5) * 1.1 + (texture2D(cloud, p * vec2(0.085, 0.13) + vec2(time * 0.017, 0.3)).g - 0.5) * 0.7
            + (texture2D(cloud, p * vec2(0.24, 0.36) + vec2(-time * 0.03, 0.7)).b - 0.5) * 0.3;
        }`)
      .replace('#include <map_fragment>', `
        vec2 w = vAt, p = w + vec2(run, 0.0); float e = 0.12, h = swell(p);
        slope = vec2(h - swell(p + vec2(e, 0.0)), h - swell(p + vec2(0.0, e))) / e * 0.34;
        slope += (texture2D(cloud, p * vec2(0.6, 0.85) + time * 0.05).rg - 0.5) * 0.3;
        float streak = texture2D(cloud, p * vec2(0.05, 0.31) + 0.17).g * 0.6 + texture2D(cloud, p * vec2(0.4, 0.9)).b * 0.45;
        vec3 ink = mix(vec3(0.0035, 0.0065, 0.0062), vec3(0.011, 0.017, 0.013), clamp(h * 0.6 + 0.5, 0.0, 1.0));
        foam = smoothstep(0.66, 0.86, streak) * 0.16;
        for (int i = 0; i < ${SHADES}; i++) {
          if (shade[i].y < 0.01) continue;
          vec2 v = w + slope * 0.35 - shadeAt[i].xy, way = vec2(sin(shadeAt[i].z), cos(shadeAt[i].z)); float along = dot(v, way), aside = abs(v.x * way.y - v.y * way.x); if (abs(along) > 6.0 || aside > 4.0) continue;
          // Thick in front of its middle, thin toward the flukes, with a fin to each side.
          float deep = max(shade[i].x, 0.0), soft = 0.12 + deep * 0.35, wide = 0.95 * sqrt(max(0.0, 1.0 - pow(abs(along - 0.5) / (along > 0.5 ? 3.0 : 4.1), 2.0))), fin = smoothstep(0.5, 0.0, abs(along - 1.1 + aside * 0.55)) * step(aside, 1.9), fluke = smoothstep(0.35, 0.0, abs(along + 3.35 + aside * 0.3)) * step(aside, 1.15);
          float body = max(smoothstep(soft, -soft * 0.4, aside - wide), max(fin, fluke) * 0.9) * shade[i].y;
          vec3 skin = mix(vec3(0.001, 0.0016, 0.002), vec3(0.085, 0.1, 0.1), smoothstep(0.28, 0.12, length(vec2((along - 2.2) * 0.45, aside - 0.55))));
          ink = mix(ink, skin, body * clamp(1.0 - deep * 0.25, 0.3, 0.95)); lit += vec3(0.05, 0.07, 0.085) * smoothstep(0.5, 0.0, abs(aside - wide - 0.12)) * step(abs(along), 3.8) * shade[i].y * 0.35;
          float trail = -along - 2.2; if (trail > 0.0) { float arm = aside - trail * 0.4 - 0.3; slope += vec2(way.y, -way.x) * exp(-arm * arm * 5.0) * exp(-trail * 0.4) * 0.5 * shade[i].y; }
          foam += smoothstep(0.35, -0.2, deep) * smoothstep(0.55, 0.0, abs(aside - wide - 0.15)) * step(abs(along), 4.0) * (0.35 + texture2D(cloud, w * 0.7 + time * 0.2).r * 0.8);
        }
        for (int i = 0; i < ${HULLS}; i++) {
          if (hull[i].w < 0.5) continue;
          vec2 v = w - hullAt[i].xy, way = vec2(sin(hullAt[i].z), cos(hullAt[i].z)); float along = dot(v, way), aside = abs(v.x * way.y - v.y * way.x), fast = clamp(hull[i].z / 5.0, 0.0, 1.6);
          float t = clamp((along / hull[i].x - 0.45) / 0.55, 0.0, 1.0), wide = hull[i].y * 0.86 * pow(1.0 - t * t, 0.8), gap = max(aside - wide, abs(along) - hull[i].x), rough_ = texture2D(cloud, vec2(along * 0.35 + run * 0.35 + time * 0.3, aside * 0.5) + 0.2).r * 0.7 + texture2D(cloud, p * 1.1 + time * 0.1).g * 0.5;
          foam += smoothstep(0.75, 0.0, gap) * (0.16 + 0.75 * fast) * smoothstep(0.35, 0.8, rough_);
          ink *= 1.0 - 0.6 * smoothstep(1.6, 0.0, gap);
          float back = hull[i].x * 0.8 - along; // From the bow wave on.
          if (back > 0.0 && back < 60.0) {
            float arm = aside - hull[i].y * 0.7 - back * 0.27, crest = exp(-arm * arm * (2.2 / (1.0 + back * 0.09))) * exp(-back * 0.045) * fast;
            slope += vec2(0.35, sign(v.x * way.y - v.y * way.x)) * crest * 0.55; foam += crest * smoothstep(0.45, 0.85, rough_) * 0.85;
            float wash = smoothstep(hull[i].y * 0.75 + back * 0.05, 0.0, aside) * smoothstep(hull[i].x * 1.75, hull[i].x * 1.9, back) * exp(-(back - hull[i].x * 1.8) * 0.06) * fast; foam += wash * smoothstep(0.38, 0.85, rough_);
          }
        }
        foam = clamp(foam, 0.0, 0.9);
        ink = mix(ink, vec3(0.24, 0.275, 0.27), foam); diffuseColor.rgb = ink;
        // Moonlight on every ripple that leans the right way.
        float lean = dot(slope, vec2(-0.5, 0.8)); lit += vec3(0.3, 0.4, 0.55) * (smoothstep(0.2, 0.42, lean) * 0.34 + smoothstep(0.02, 0.2, lean) * 0.03);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.1, 0.65, foam);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * normalize(vec3(slope.x, 1.0, slope.y)));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = mix(0.35, 1.0, clamp(foam * 1.3 + length(slope) * 0.6, 0.0, 1.0));');
  };
  return m;
}

/** Shows a hull of 22 by 6.6 m in the water. `fast` is metres a second through the water, or null for no boat. */
export function hullIn(i: number, x = 0, z = 0, heading = 0, fast: number | null = null, half = 10.6, wide = 3.2): void { u.hullAt.value[i].set(x, z, heading, 0); u.hull.value[i].set(half, wide, fast ?? 0, fast === null ? 0 : 1); }
/** Shows the shadow of a swimmer, `depth` metres of water over its back. `heading` in radians, 0 is +z. */
export function shadeIn(i: number, x = 0, z = 0, heading = 0, depth = 0, seen = 0): void { u.shadeAt.value[i].set(x, z, heading, 0); u.shade.value[i].set(depth, seen); }
export const MOST_SHADES = SHADES;
export function stillRiver(): void { for (let i = 0; i < HULLS; i++) hullIn(i); for (let i = 0; i < SHADES; i++) shadeIn(i); }

export interface River { root: THREE.Object3D; /** `flowX`: metres of water that have gone by, on top of the current. */ update(dt: number, time: number, flowX?: number): void }
export function makeRiver(rects: readonly Rect[], level: number = RIVER_LEVEL): River {
  const root = new THREE.Group();
  for (const r of rects) { const o = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, level, (r.z0 + r.z1) / 2), material()); o.receiveShadow = true; root.add(o); }
  return { root, update(_dt, time, flowX = 0) { u.time.value = time % 3600; u.run.value = flowX + (time % 3600) * 0.35; } };
}
