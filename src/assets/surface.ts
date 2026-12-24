import * as THREE from 'three';

/** Same order and sizes as LAYERS in art/textures.py. The number is how many metres one tile covers. */
const TILE = {
  plain: 1.5, asphalt: 5, concrete: 4, brick: 2, metal: 2, rust: 1.6, cloth: 0.5, leather: 0.6,
  skin: 0.5, gore: 0.4, wood: 1, glass: 2, rubber: 0.6, dirt: 3, gun: 0.5, leaf: 1.4,
};
export type Surface = keyof typeof TILE;
const ORDER = Object.keys(TILE) as Surface[];
export const layerOf = (surface: Surface) => ORDER.indexOf(surface);
export const tileSize = (surface: Surface) => TILE[surface];

const SIZE = 512, GRID = 4;
const skins = { value: null as THREE.DataArrayTexture | null }, reliefs = { value: null as THREE.DataArrayTexture | null };

export async function loadSurfaces(color: Uint8Array<ArrayBuffer>, relief: Uint8Array<ArrayBuffer>): Promise<void> {
  [skins.value, reliefs.value] = await Promise.all([sheet(color, THREE.SRGBColorSpace), sheet(relief, THREE.NoColorSpace)]);
}

/** Cuts a 4 x 4 sheet into the layers of one array texture. */
async function sheet(jpeg: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace): Promise<THREE.DataArrayTexture> {
  const image = await createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  c.width = c.height = SIZE * GRID;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  image.close();
  const each = SIZE * SIZE * 4, data = new Uint8Array(each * ORDER.length);
  ORDER.forEach((_, i) => data.set(g.getImageData((i % GRID) * SIZE, Math.floor(i / GRID) * SIZE, SIZE, SIZE).data, i * each));
  const t = new THREE.DataArrayTexture(data, SIZE, SIZE, ORDER.length);
  t.colorSpace = space;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * One material for the whole city. Each corner of a model says which layer of the sheets it wears (`layer`, plus 32 if it
 * lights itself), so walls, cars and zombies can share draw calls. With `decals`, it is wet ground with that picture on top.
 */
export function makeSurface(decals?: THREE.Texture, area?: THREE.Vector4): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  if (decals) m.defines = { ...m.defines, GROUND: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { skins, reliefs });
    if (decals) Object.assign(s.uniforms, { decals: { value: decals }, area: { value: area } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float layer;\nflat varying float vLayer;\nvarying vec2 vTile;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = layer; vTile = uv; vRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2DArray skins, reliefs;
        flat varying float vLayer; varying vec2 vTile; varying vec3 vRest;
        #ifdef GROUND
          uniform sampler2D decals; uniform vec4 area;
        #endif
        vec4 relief; float puddle = 0.0; float gore = 0.0; float sheet;
        // Slow noise, about -1 to 1, read from a small copy of the plain layer so that it has no grain.
        float drift(vec2 p) { return (textureLod(reliefs, vec3(p, 0.0), 3.0).b - 0.72) / 0.14; }
        // Shifts the tile by a different amount in each patch of ground, so the same crack never shows up in a row.
        vec4 scattered(sampler2DArray map, vec2 at, float which) {
          float n = 6.0 * textureLod(reliefs, vec3(vRest.xz * 0.043 + 0.31, 0.0), 4.0).b * 4.0, i = floor(n);
          vec2 a = fract(sin(i * vec2(12.99, 78.23)) * 437.58), b = fract(sin((i + 1.0) * vec2(12.99, 78.23)) * 437.58);
          vec2 dx = dFdx(at), dy = dFdy(at);
          return mix(textureGrad(map, vec3(at + a, which), dx, dy), textureGrad(map, vec3(at + b, which), dx, dy), smoothstep(0.25, 0.75, n - i));
        }`)
      .replace('#include <map_fragment>', `
        sheet = mod(floor(vLayer + 0.5), 32.0);
        #ifdef GROUND
          relief = scattered(reliefs, vTile, sheet);
          diffuseColor.rgb *= scattered(skins, vTile, sheet).rgb * 2.0;
        #else
          relief = texture(reliefs, vec3(vTile, sheet));
          diffuseColor.rgb *= texture(skins, vec3(vTile, sheet)).rgb * 2.0;
        #endif
        float stain = drift(vRest.xz * 0.09 + vRest.y * vec2(0.05, 0.13));
        diffuseColor.rgb *= 0.86 + 0.24 * stain;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef GROUND
          vec4 paint = texture2D(decals, (vRest.xz - area.xy) / area.zw);
          paint.a *= smoothstep(0.35, 0.75, relief.b + 0.12 * stain);
          diffuseColor.rgb = mix(diffuseColor.rgb, paint.rgb, paint.a);
          gore = step(paint.g * 3.0, paint.r) * paint.a;
          if (sheet < 2.5) {
            float low = drift(vRest.xz * 0.037) + 0.45 * drift(vRest.zx * 0.19);
            puddle = smoothstep(0.28, 0.5, low);
            diffuseColor.rgb *= mix(1.0, 0.42, smoothstep(-0.1, 0.5, low));
          }
        #endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(relief.b, 0.05, 1.0);
        #ifdef GROUND
          if (sheet < 2.5) roughnessFactor *= 0.72;
          roughnessFactor = mix(mix(roughnessFactor, 0.3, gore), 0.07, puddle);
        #endif`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sheet == 14.0 ? 0.55 : sheet == 4.0 ? 0.15 : 0.0;')
      .replace('#include <normal_fragment_maps>', `{
          vec3 bump = vec3(relief.xy * 2.0 - 1.0, 0.0);
          bump.xy *= 1.0 - puddle;
          bump.z = sqrt(max(0.05, 1.0 - dot(bump.xy, bump.xy)));
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          vec2 st0 = dFdx(vTile), st1 = dFdy(vTile);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
          vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
          float det = max(dot(T, T), dot(B, B));
          float k = det == 0.0 ? 0.0 : inversesqrt(det);
          normal = normalize(mat3(T * k, B * k, normal) * bump);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vLayer > 31.5) totalEmissiveRadiance += diffuseColor.rgb * 0.9;');
  };
  // Every surface material shares one of two programs.
  m.customProgramCacheKey = () => (decals ? 'ground' : 'surface');
  return m;
}

/** What a matron wears, and skin seen on a big body: blood settled in the lower legs, veins, stretch marks and pores. Metres are those of the model at rest. */
const FLESH = `
  if (sheet == 8.0) {
    // The torch would bleach pale skin to chalk.
    diffuseColor.rgb *= vec3(0.58, 0.43, 0.36);
    vec2 at = vec2(vRest.x + vRest.z * 0.6, vRest.y + vRest.z * 0.35);
    float patchy = drift(at * 0.31 + 0.4), grain = texture(skins, vec3(vTile * 2.7, 8.0)).g * 2.0 / 1.48;
    diffuseColor.rgb *= mix(1.0, grain, 0.45);
    // Cooler where little blood is left, warmer in patches.
    diffuseColor.rgb *= mix(vec3(0.93, 1.0, 1.02), vec3(1.1, 0.9, 0.87), smoothstep(-0.5, 0.7, patchy));
    float settled = smoothstep(0.62, 0.08, vRest.y + patchy * 0.12);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.42, 0.52), settled * 0.75);
    // Two branching lines, one finer than the other.
    float vein = 1.0 - smoothstep(0.02, 0.11, abs(drift(at * 0.42 + 0.17)));
    vein = max(vein, 0.7 * (1.0 - smoothstep(0.02, 0.13, abs(drift(at.yx * 0.77 + 0.53)))));
    vein *= smoothstep(-0.1, 0.5, drift(at * 0.23 + 0.71));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.7, 0.86), vein * 0.85);
    // Stretch marks run up the belly and hips.
    float zone = smoothstep(0.72, 0.84, vRest.y) * (1.0 - smoothstep(1.02, 1.2, vRest.y)) * smoothstep(0.08, 0.24, abs(vRest.x));
    float mark = smoothstep(0.35, 0.8, drift(vec2(vRest.x * 2.6 + vRest.z * 1.9, vRest.y * 0.24)));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.12, 1.12), mark * zone);
  } else if (sheet == 6.0) {
    // Filthy cloth, darker than it looks here because the torch bleaches it too. Blood is what is far redder than it is green.
    float bloody = smoothstep(1.6, 4.0, diffuseColor.r / max(diffuseColor.g, 0.001));
    vec2 at = vec2(vRest.x + vRest.z, vRest.y);
    float grime = smoothstep(-0.3, 0.8, drift(at * 0.27 + 0.6) + smoothstep(0.9, 0.45, vRest.y) * 0.5);
    diffuseColor.rgb *= mix(mix(vec3(0.34), vec3(0.18, 0.15, 0.11), grime), vec3(0.26, 0.07, 0.06) * (1.0 - 0.55 * grime), bloody);
    // Spatter, thickest down the front.
    float drops = smoothstep(0.45, 0.75, drift(at * 1.9 + 0.23)) * smoothstep(-0.1, 0.25, vRest.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.001, 0.001), drops * 0.85);
  } else if (sheet == 15.0) {
    // Strands, dark between them.
    float strand = drift(vec2(atan(vRest.x, vRest.z + 0.02) * 1.9, vRest.y * 0.11));
    diffuseColor.rgb *= mix(0.06, 0.34, smoothstep(-0.5, 0.8, strand));
  }`;

/** Skin and fat for one zombie. `sway` is how far its soft parts lag behind the bones, metres. */
export function makeFlesh(): { material: THREE.MeshStandardMaterial; sway: THREE.Vector3 } {
  const material = makeSurface(), sway = new THREE.Vector3(), surface = material.onBeforeCompile;
  material.onBeforeCompile = (s, renderer) => {
    surface.call(material, s, renderer);
    s.uniforms.sway = { value: sway };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 sway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float band = smoothstep(0.72, 0.88, position.y) * (1.0 - smoothstep(1.22, 1.5, position.y));
        transformed += sway * band * max(smoothstep(0.08, 0.42, position.z), 0.6 * smoothstep(-0.08, -0.26, position.z));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>${FLESH}`)
      // Matted hair and dirty cloth, which would shine grey in the torch.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (sheet == 15.0 || sheet == 6.0) { material.specularColor *= 0.12; material.specularColorBlended *= 0.12; material.specularF90 *= 0.12; }');
  };
  material.customProgramCacheKey = () => 'flesh';
  return { material, sway };
}

/** What wet and shiny things reflect: a black sky, a glow over the rooftops, and a few distant lamps. */
export function nightSky(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x05070c);
  const lamp = (x: number, y: number, z: number, size: number, color: number, power: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }));
    mesh.position.set(x, y, z);
    room.add(mesh);
  };
  lamp(-7, 5, -6, 1.1, 0xffa95a, 9); lamp(8, 4, 2, 0.9, 0xffa95a, 7); lamp(2, 9, 5, 2.4, 0x8fb0e8, 1.4); lamp(-4, 3, 9, 0.8, 0xffb870, 5);
  lamp(0, -1, -14, 9, 0x2a1c14, 1); lamp(14, 0, -4, 8, 0x141a26, 1);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  return texture;
}

const grey = new THREE.Color();
/** Fades a colour the way grade() does in art/lib.py. */
export function weathered(color: THREE.Color, wash = 0.42, dim = 0.8): THREE.Color {
  return color.lerp(grey.setScalar(color.r * 0.3 + color.g * 0.59 + color.b * 0.11), wash).multiplyScalar(dim);
}
