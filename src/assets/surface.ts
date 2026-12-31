import * as THREE from 'three';

/** Same order as LAYERS in art/surfaces.py. The number is how many metres one tile covers. */
const TILE = {
  plain: 1.5, asphalt: 2.4, concrete: 3, brick: 2.2, metal: 2, rust: 1.6, cloth: 0.5, leather: 0.6,
  skin: 0.5, gore: 0.4, wood: 1, glass: 2, rubber: 0.6, dirt: 3, gun: 0.5, leaf: 1.4,
  paving: 3.6, broken: 3, grass: 3, leaves: 2.2, oldbrick: 2.6, palebrick: 2.4, plaster: 3.2, shutter: 2.4,
  corrugated: 2.4, paintmetal: 2.4, planks: 1.8, gravel: 2.4, mud: 3, bark: 1.4, cracks: 4.2, tarmac: 9,
};
export type Surface = keyof typeof TILE;
const ORDER = Object.keys(TILE) as Surface[];
export const layerOf = (surface: Surface) => ORDER.indexOf(surface);
export const tileSize = (surface: Surface) => TILE[surface];

const SIZE = 1024;
type Sheet = { value: THREE.DataArrayTexture | null };
/** Height of one floor, in levels that have many. Mud and rust climb each car from the floor it stands on. */
export const storey = { value: 0 };

/** Colours and reliefs of every surface, and of the scanned props, which count from SCAN up. */
export const sheets: { skins: Sheet; reliefs: Sheet; scans: Sheet; scanReliefs: Sheet; /** Where each scanned picture is in the sheets that are loaded. Models keep one number for a picture, whatever else is loaded. */ slots: { value: Float32Array } } = { skins: { value: null }, reliefs: { value: null }, scans: { value: null }, scanReliefs: { value: null }, slots: { value: new Float32Array(1) } };
/** For shaders that read the scans: `slotOf(n)` is the layer of the scanned picture `n`, counted from 0. */
export const slotOf = (): string => `uniform float slots[${sheets.slots.value.length}]; float slotOf(float n) { return slots[int(n + 0.5)]; }`;
export const SCAN = 64;
/**
 * What is drawn last of all that is solid: blades of grass, then the soil and the street, which they and everything else hide so much of. The
 * graphics card then need not work out what is hidden.
 */
export const LAST = { grass: 0.1, soil: 0.2, ground: 0.3 };
/** Panes that show a room behind them, worked out in the shader: broken, glazed, or with a lamp left on inside. */
export const ROOM = { open: 61, glazed: 62, lit: 63 };
const { skins, reliefs } = sheets;

/** Takes the pictures art/surfaces.py made, by name. */
export async function loadSurfaces(picture: (name: string) => Promise<Uint8Array<ArrayBuffer>>): Promise<void> {
  const names = ORDER.map((name, i) => `${String(i).padStart(2, '0')}-${name}`);
  [skins.value, reliefs.value] = await Promise.all([
    stack(names.map(picture), SIZE, THREE.SRGBColorSpace), stack(names.map((n) => picture(`${n}-r`)), SIZE, THREE.NoColorSpace),
  ]);
}

/** The scanned pictures that are loaded, in the order of the sheets. */
let held: number[] = [];
/**
 * Gets the scanned pictures with these numbers ready, and forgets the others. The answer puts them in place, which has to happen in one go
 * with the change of the level. Those that are here already are not read again.
 */
export async function loadScans(wanted: number[], picture: (n: number, relief: boolean) => Promise<Uint8Array<ArrayBuffer>>): Promise<() => void> {
  if (wanted.length === held.length && wanted.every((n) => held.includes(n))) return () => {};
  const { scans, scanReliefs, slots } = sheets, each = SIZE * SIZE * 4;
  const sheet = (old: THREE.DataArrayTexture | null, relief: boolean) => stack(wanted.map((n) => {
    const at = held.indexOf(n);
    return at < 0 || !old ? picture(n, relief) : (old.image.data as Uint8Array).subarray(at * each, (at + 1) * each);
  }), SIZE, relief ? THREE.NoColorSpace : THREE.SRGBColorSpace);
  const [faces, bumps] = await Promise.all([sheet(scans.value, false), sheet(scanReliefs.value, true)]);
  return () => {
    scans.value?.dispose(); scanReliefs.value?.dispose();
    scans.value = faces; scanReliefs.value = bumps; held = wanted;
    wanted.forEach((n, i) => { slots.value[n] = i; });
  };
}

/** Makes one array texture out of many pictures, each a file still being read or the pixels of one that was unpacked before. */
export async function stack(files: (Promise<Uint8Array<ArrayBuffer>> | Uint8Array)[], size: number, space: THREE.ColorSpace): Promise<THREE.DataArrayTexture> {
  const each = size * size * 4, data = new Uint8Array(each * files.length), c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true })!;
  await Promise.all(files.map(async (f, i) => {
    if (f instanceof Uint8Array) { data.set(f, i * each); return; }
    const image = await createImageBitmap(new Blob([await f], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
    g.drawImage(image, 0, 0, size, size);
    image.close();
    data.set(g.getImageData(0, 0, size, size).data, i * each);
  }));
  const t = new THREE.DataArrayTexture(data, size, size, files.length);
  t.colorSpace = space;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * One material for the whole city. Each corner of a model says which layer of the sheets it wears (`layer`, plus 32 if it
 * lights itself), so walls, cars and zombies can share draw calls.
 */
export function makeSurface(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sheets, { storey });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float layer;\nflat varying float vLayer;\nvarying vec2 vTile;\nvarying vec3 vRest, vOut, vAt; varying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = layer; vTile = uv; vRest = position; vUp = normal.y; vAt = (modelMatrix * vec4(position, 1.0)).xyz; vOut = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2DArray skins, reliefs, scans, scanReliefs; ${slotOf()}
        flat varying float vLayer; varying vec2 vTile; varying vec3 vRest, vOut, vAt; vec3 inner = vec3(0.0);
        varying float vUp; uniform float storey; float vHigh; vec4 relief; float sheet, filth = 0.0;
        // Slow noise, about -1 to 1, read from a small copy of the plain layer so that it has no grain.
        float drift(vec2 p) { return (textureLod(reliefs, vec3(p, 0.0), 4.0).b - 0.72) / 0.14; }
        float dice(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
        vec3 skin(float which, vec2 at, float lod) { return textureLod(skins, vec3(at, which), lod).rgb; }
        // The room behind a pane: a box the eye looks into, with shelves in the shops and rubbish on the floor.
        vec3 room(float kind) {
          vec3 n = normalize(vOut), side = normalize(cross(vec3(0.0, 1.0, 0.0), n)), look = normalize(vAt - cameraPosition);
          bool shop = vAt.y < 3.3;
          float s = dot(vAt, side), wide = shop ? 6.4 : 4.8, deep = shop ? 4.2 : 3.0, base = shop ? 0.12 : 4.6 + 2.7 * floor((vAt.y - 4.6) / 2.7);
          float cell = floor(s / wide), luck = dice(vec2(cell, base + floor(dot(vAt, n)))), x = s - cell * wide, y = vAt.y - base, tall = 2.75;
          vec3 d = vec3(dot(look, side), look.y, max(-dot(look, n), 0.02));
          d.xy += step(abs(d.xy), vec2(1e-4)) * 1e-4;
          float tx = ((d.x > 0.0 ? wide : 0.0) - x) / d.x, ty = ((d.y > 0.0 ? tall : 0.0) - y) / d.y, tz = deep / d.z, t = min(tx, min(ty, tz));
          vec3 q = vec3(x, y, 0.0) + d * t, up = t == ty ? vec3(0.0, -sign(d.y), 0.0) : t == tx ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, 0.0, -1.0), c;
          float lod = clamp(log2(max(length(fwidth(vAt)) * 700.0, 1.0)), 0.0, 7.0);
          if (t == ty) {
            c = d.y > 0.0 ? vec3(0.16) : skin(17.0, vec2(s - x + q.x, q.z) / 2.6, lod) * 0.75;
            if (d.y < 0.0) {
              // Papers, boxes and plaster all over the floor.
              vec2 f = vec2(q.x, q.z) * 2.6, id = floor(f); float r = dice(id + cell * 7.0), a = r * 6.28;
              vec2 o = mat2(cos(a), sin(a), -sin(a), cos(a)) * (fract(f) - 0.5);
              if (r > 0.45 && abs(o.x) < 0.3 && abs(o.y) < 0.2) c = mix(vec3(0.42, 0.39, 0.32), vec3(0.2, 0.13, 0.08), step(0.75, r));
              c = mix(c, skin(19.0, q.xz / 2.0, lod), smoothstep(0.0, 0.6, drift(q.xz * 0.2 + luck)) * 0.7);
            }
          } else {
            vec2 w = t == tx ? vec2(q.z, q.y) : q.xy;
            c = skin(22.0, (w + luck * 3.0) / 2.8, lod) * mix(vec3(0.8, 0.86, 0.75), vec3(0.95, 0.8, 0.65), step(0.5, luck));
            c *= 0.55 + 0.45 * smoothstep(0.0, 0.8, w.y);
          }
          // Shelving, or a table or bed upstairs: the first face the eye meets.
          vec3 lo = shop ? vec3(0.5 + luck, 0.0, 0.85) : vec3(0.6 + luck * 1.6, 0.0, 0.5), hi = lo + (shop ? vec3(wide - 2.2, 1.25, 0.5) : vec3(1.5, 0.72, 0.8));
          vec3 from = vec3(x, y, 0.0), a = (lo - from) / d, b = (hi - from) / d, near = min(a, b), far = max(a, b);
          float hit = max(near.x, max(near.y, near.z));
          if (hit > 0.0 && hit < min(far.x, min(far.y, far.z)) && hit < t) {
            t = hit; q = from + d * t;
            up = hit == near.y ? vec3(0.0, 1.0, 0.0) : hit == near.x ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, 0.0, -1.0);
            c = skin(26.0, (up.z < 0.0 ? q.xy : q.xz) / 1.8, lod) * 0.5;
            if (shop && up.z < 0.0) {
              float row = floor(q.y / 0.4), high = fract(q.y / 0.4) * 0.4, size = 0.11 + 0.1 * dice(vec2(row, cell)), spot = floor(q.x / size), r = dice(vec2(spot, row + cell));
              c = high < 0.03 ? vec3(0.3, 0.29, 0.27) : vec3(0.035);
              // Little is left on the shelves.
              if (r > 0.6 && high > 0.03 && high < 0.09 + fract(r * 13.0) * 0.2 && abs(fract(q.x / size) - 0.5) < 0.25 + 0.2 * fract(r * 7.0))
                c = mix(vec3(0.2, 0.09, 0.06), mix(vec3(0.09, 0.13, 0.15), vec3(0.3, 0.27, 0.2), step(0.35, fract(r * 17.0))), step(0.25, fract(r * 31.0))) * (0.5 + 0.7 * fract(r * 53.0));
            }
          }
          // Corners are dark, and the street's light fades with depth.
          float nook = smoothstep(0.0, 0.5, min(q.x, wide - q.x)) * 0.4 + 0.6;
          c *= nook;
          vec3 bulb = vec3(wide * (0.3 + 0.4 * luck), shop ? 2.3 : 1.5, deep * 0.5) - q;
          float on = kind > 62.5 ? 1.0 : shop && luck > 0.45 ? 0.55 : 0.0, fall = max(dot(normalize(bulb), up), 0.12) / (0.35 + dot(bulb, bulb));
          inner = c * (vec3(0.022, 0.031, 0.046) + on * fall * (kind > 62.5 ? vec3(2.6, 1.2, 0.4) : fract(luck * 9.0) > 0.5 ? vec3(0.62, 0.8, 0.6) : vec3(1.1, 0.62, 0.28)));
          c *= exp(-q.z * (shop ? 0.5 : 0.9)) * (0.25 + 0.75 * step(up.y, 0.5) + 0.35 * step(0.5, up.y));
          if (kind > 61.5) {
            // Years of dirt on the glass, thickest at the bottom.
            filth = clamp(smoothstep(-0.5, 0.9, drift(vec2(s, vAt.y) * 0.31)) * 0.6 + smoothstep(0.9, 0.1, y - (shop ? 0.5 : 0.4)) * 0.4, 0.0, 0.85);
            inner *= 1.0 - filth * 0.6; c = mix(c, vec3(0.05, 0.048, 0.04), filth);
          }
          return c;
        }`)
      .replace('#include <map_fragment>', `
        vHigh = storey > 0.0 ? vAt.y - floor((vAt.y - 0.1) / storey) * storey : vAt.y;
        vec2 du = dFdx(vTile), dv = dFdy(vTile);
        if (vLayer > 60.5 && vLayer < 63.5) {
          sheet = 60.0; relief = vec4(0.5, 0.5, 0.95, 1.0); diffuseColor.rgb *= room(vLayer);
        } else if (vLayer > 63.5) {
          sheet = floor(vLayer + 0.5);
          float slot = slotOf(sheet - 64.0);
          relief = textureGrad(scanReliefs, vec3(vTile, slot), du, dv);
          diffuseColor.rgb *= textureGrad(scans, vec3(vTile, slot), du, dv).rgb;
        } else {
          sheet = mod(floor(vLayer + 0.5), 32.0);
          relief = textureGrad(reliefs, vec3(vTile, sheet), du, dv);
          diffuseColor.rgb *= textureGrad(skins, vec3(vTile, sheet), du, dv).rgb * 2.0;
        }
        if (sheet == 4.0) {
          // Car paint: rich where it is clean, with dust on top, runs down the sides, mud along the sills, and rust eating in.
          vec3 coat = vColor.rgb; float l = dot(coat, vec3(0.3, 0.59, 0.11)), grain = dot(diffuseColor.rgb / max(vColor.rgb, vec3(0.004)), vec3(0.33));
          coat = max(vec3(0.0), mix(vec3(l), coat, 1.02)) * mix(1.35, 1.9, clamp(grain, 0.0, 1.0));
          vec2 side = abs(vUp) > 0.62 ? vRest.xz : vec2(vRest.x + vRest.z, vRest.y);
          float broad = drift(vRest.xz * 0.23 + 0.31), fine = drift(side * vec2(0.9, 0.8) + 0.37), runs = drift(vec2(side.x * 2.1, side.y * 0.07));
          float dust = smoothstep(0.3, 1.0, vUp) * smoothstep(-0.5, 0.45, broad + fine * 0.6 + (grain - 0.9) * 0.4) * 0.6;
          float mud = smoothstep(0.78, 0.2, vHigh + fine * 0.3 + broad * 0.12);
          float run = (1.0 - smoothstep(0.3, 0.8, abs(vUp))) * smoothstep(-0.05, 0.45, runs) * 0.55;
          // Things that float to be picked up are kept clean.
          float still = step(abs(vAt.y - vRest.y), 0.25);
          filth = clamp(max(max(dust, run), mud * 0.9), 0.0, 1.0) * still;
          diffuseColor.rgb = mix(coat, mix(vec3(0.07, 0.056, 0.04), vec3(0.15, 0.135, 0.11), dust) * (0.7 + 0.4 * grain), filth);
          // Sun has bleached the top. Rust starts in chips, spreads along the sills and arches, and is darkest where it is oldest.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * 1.25 + 0.012, smoothstep(0.4, 1.0, vUp) * smoothstep(-0.3, 0.7, broad + fine * 0.5) * 0.45);
          float crumb = drift(side * 2.7 + 0.77) * 0.5 + drift(side * 7.3 + 0.13) * 0.3 + drift(side * 19.0 + 0.41) * 0.2;
          float eaten = crumb + fine * 0.55 + broad * 0.15 + smoothstep(1.05, 0.35, vHigh) * 0.16;
          float bite = smoothstep(0.4, 0.43, eaten) * still, old = smoothstep(0.43, 0.62, eaten), chip = smoothstep(0.375, 0.4, eaten) * still * (1.0 - bite);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.17), chip * 0.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.17, 0.062, 0.022), vec3(0.04, 0.018, 0.012), old) * (0.6 + 0.8 * smoothstep(-0.5, 0.5, drift(side * 13.0))), bite);
          // Rust weeps down the sides from every patch.
          float weep = (1.0 - smoothstep(0.3, 0.8, abs(vUp))) * smoothstep(0.24, 0.42, drift(vec2(side.x * 2.7 + 0.77, side.y * 0.5 + 0.3)) * 0.6 + drift(vec2(side.x * 9.0, side.y * 0.3)) * 0.4) * still * (1.0 - bite);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.036, 0.016), weep * 0.55);
          filth = max(filth, bite);
        } else if (sheet == 6.0 && vHigh > 2.2) {
          // Awnings: faded, sooty towards the wall, with green runs where water stands.
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), soot = drift(vRest.xz * vec2(0.35, 0.6) + 0.2), runs = drift(vec2(vRest.x * 1.9, vRest.z * 0.12));
          diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 0.62) * mix(0.62, 0.2, smoothstep(-0.35, 0.5, soot + runs * 0.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.04, 0.022), smoothstep(0.15, 0.6, runs) * 0.6);
        } else if (sheet == 11.0) filth = smoothstep(-0.4, 1.1, drift(vRest.xz * 0.5 + vRest.y * 0.3)) * 0.5;
        float stain = drift(vRest.xz * 0.09 + vRest.y * vec2(0.05, 0.13));
        diffuseColor.rgb *= 0.86 + 0.24 * stain;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sheet == 60.0 ? (vLayer > 61.5 ? mix(0.05, 0.7, filth) : 1.0) : sheet == 4.0 ? mix(0.2, 0.85, filth) : sheet == 11.0 ? mix(0.06, 0.6, filth) : clamp(relief.b, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sheet == 14.0 ? 0.55 : 0.0;')
      .replace('#include <normal_fragment_maps>', `{
          vec3 bump = vec3(relief.xy * 2.0 - 1.0, 0.0);
          // Pressed steel is smooth. Rain stands on it in beads.
          if (sheet == 4.0) { bump.xy *= mix(0.25, 0.9, filth); bump.xy += (texture(reliefs, vec3(vTile * 3.1, 21.0)).xy * 2.0 - 1.0) * 0.16 * (1.0 - filth) * smoothstep(0.2, 0.9, vUp); }
          bump.z = sqrt(max(0.05, 1.0 - dot(bump.xy, bump.xy)));
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          vec2 st0 = dFdx(vTile), st1 = dFdy(vTile);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
          vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
          float det = max(dot(T, T), dot(B, B));
          float k = det == 0.0 ? 0.0 : inversesqrt(det);
          normal = normalize(mat3(T * k, B * k, normal) * bump);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += inner; if (vLayer > 31.5 && vLayer < 60.5) totalEmissiveRadiance += diffuseColor.rgb * 0.9;');
  };
  // Every surface material shares one program.
  m.customProgramCacheKey = () => 'surface';
  return m;
}

/** What a matron wears, and skin seen on a big body: blood settled in the lower legs, veins, stretch marks and pores. Metres are those of the model at rest. */
const FLESH = `
  if (sheet == 8.0) {
    // The torch would bleach pale skin to chalk.
    // Drained of blood like the rest of the dead, with sores that have gone black.
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 1.0, 0.84), 0.5) * vec3(0.46, 0.4, 0.34);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.2, 0.2), smoothstep(0.3, 0.42, drift(vec2(vRest.x + vRest.z * 0.7, vRest.y) * 1.7 + 0.27) * 0.6 + drift(vec2(vRest.x - vRest.z, vRest.y) * 5.1) * 0.4) * 0.8);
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
    vec2 at = vec2(vRest.x + vRest.z, vRest.y);
    float ragged = drift(at * 1.3 + 0.11) * 0.5 + drift(at * 3.7 + 0.7) * 0.35 + drift(at * 9.0) * 0.2, ratio = diffuseColor.r / max(diffuseColor.g, 0.001);
    float bloody = smoothstep(1.3, 3.4, ratio + ragged * 1.6), heart = smoothstep(2.0, 6.0, ratio + ragged * 2.4), weave = clamp(relief.b * 1.3 - 0.2, 0.3, 1.0);
    float grime = smoothstep(-0.3, 0.8, drift(at * 0.27 + 0.6) + smoothstep(0.9, 0.45, vRest.y) * 0.5);
    // Sweat and worse, in yellow tide lines, and runs down to the hem.
    float tide = drift(at * 0.62 + 0.35), runs = smoothstep(0.1, 0.6, drift(vec2(at.x * 2.3, at.y * 0.16 + 0.4)));
    float thread = texture(skins, vec3(vTile * 0.5, 6.0)).g * 2.4, crease = 0.45 + 0.55 * smoothstep(-0.5, 0.45, drift(vec2(at.x * 1.7 + at.y * 0.3, at.y * 0.35 + 0.8)) + drift(at * 2.9) * 0.35);
    vec3 cloth = diffuseColor.rgb * mix(vec3(0.15), vec3(0.06, 0.05, 0.035), grime) * weave * (0.4 + thread) * crease;
    cloth *= mix(vec3(1.0), vec3(0.66, 0.56, 0.4), smoothstep(-0.4, 0.6, tide + ragged * 0.6)) * (1.0 - 0.5 * runs);
    // Soaked through and dried brown, nearly black where it was thickest.
    diffuseColor.rgb = mix(cloth, mix(vec3(0.0115, 0.0032, 0.0022), vec3(0.0045, 0.0011, 0.0009), heart) * (0.4 + thread) * (0.4 + 0.6 * crease), bloody * 0.93);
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
