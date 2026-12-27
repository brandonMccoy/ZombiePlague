import * as THREE from 'three';

/** Coloured lamps of a fairground by the hundred, in one draw call: they run after each other, flicker, or stay dark. */
export type Beat = 'steady' | 'chase' | 'flicker' | 'dead';
const MODES: readonly Beat[] = ['steady', 'chase', 'flicker', 'dead'];
export interface Bulb { x: number; y: number; z: number; color?: number; beat?: Beat; /** 0 to 1: its place in the row, so that light runs along it. */ phase?: number; /** It is on once the row's own `power` is above this. */ from?: number; size?: number }

const time = { value: 0 };
/** The usual colours, warm first. */
export const WARM = 0xffc070, CANDIES = [0xffc070, 0xff4a30, 0xffc070, 0x46c8ff, 0xffc070, 0x60e060] as const;

/** Bulbs with one switch. `on.value` runs from 0 to 1. */
export function bulbMaterial(on = { value: 1 }): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.bulbTime = time; s.uniforms.bulbOn = on;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 beat; uniform float bulbTime, bulbOn;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        float lit = 1.0;
        if (beat.y > 2.5) lit = 0.0;
        else if (beat.y > 1.5) lit = step(0.35, fract(sin(floor(bulbTime * 11.0) * 12.9 + beat.x * 78.2) * 43758.5)) * step(-0.4, sin(bulbTime * 1.3 + beat.x * 40.0));
        else if (beat.y > 0.5) lit = 0.16 + 0.84 * smoothstep(0.35, 0.5, fract(beat.x - bulbTime * 0.55));
        lit *= smoothstep(beat.z, beat.z + 0.05, bulbOn + 0.0001);
        vColor.rgb = mix(vColor.rgb * 0.05 + 0.012, vColor.rgb * 3.2, lit);`);
  };
  m.customProgramCacheKey = () => 'bulbs';
  m.onBeforeRender = () => { time.value = (performance.now() / 1000) % 3600; };
  return m;
}
/** What always shines. Shared, so that merged scenery takes one draw call. */
export const alight = bulbMaterial();

const shape = new THREE.OctahedronGeometry(1, 0);
export function bulbs(list: readonly Bulb[], material: THREE.Material = alight, size = 0.075): THREE.Mesh {
  const from = shape.getAttribute('position'), n = from.count, at = new Float32Array(list.length * n * 3), color = new Float32Array(at.length), beat = new Float32Array(at.length), c = new THREE.Color();
  list.forEach((b, k) => {
    const r = b.size ?? size; c.setHex(b.color ?? WARM);
    for (let i = 0; i < n; i++) {
      const o = (k * n + i) * 3;
      at[o] = b.x + from.getX(i) * r; at[o + 1] = b.y + from.getY(i) * r; at[o + 2] = b.z + from.getZ(i) * r;
      c.toArray(color, o); beat[o] = b.phase ?? 0; beat[o + 1] = MODES.indexOf(b.beat ?? 'steady'); beat[o + 2] = (b.from ?? 0) - 0.05;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('color', new THREE.BufferAttribute(color, 3)); g.setAttribute('beat', new THREE.BufferAttribute(beat, 3));
  g.setIndex([...Array(list.length * n).keys()]);
  return new THREE.Mesh(g, material);
}

type P = readonly [x: number, y: number, z: number];
/** Bulbs along a line of points, `apart` metres from each other. Some are broken. */
export function string(points: readonly P[], { apart = 0.4, colors = [WARM] as readonly number[], beat = 'chase' as Beat, from = 0, size, broken = 0.07, every = 6, sag = 0 }: { apart?: number; colors?: readonly number[]; beat?: Beat; from?: number; size?: number; broken?: number; every?: number; sag?: number } = {}): Bulb[] {
  const out: Bulb[] = []; let n = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1], far = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), many = Math.max(1, Math.round(far / apart));
    for (let k = 0; k < many; k++, n++) {
      const t = (k + 0.5) / many, luck = Math.abs(Math.sin(n * 127.1 + a[0] * 31.7 + a[2] * 11.3) * 43758.5) % 1;
      out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), z: a[2] + (b[2] - a[2]) * t, color: colors[n % colors.length], beat: luck < broken ? 'dead' : luck < broken * 1.6 ? 'flicker' : beat, phase: (n % every) / every, from, ...(size !== undefined && { size }) });
    }
  }
  return out;
}
/** A ring of points round the y axis, or upright in the plane of x and y. */
export const circle = (r: number, y: number, n = 32, flat = true): P[] => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI * 2; return flat ? [Math.sin(t) * r, y, Math.cos(t) * r] : [Math.cos(t) * r, y + Math.sin(t) * r, 0]; });
