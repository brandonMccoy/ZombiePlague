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
