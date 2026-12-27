import * as THREE from 'three';
import { clouds } from '../post';

/** The night behind everything: a moon among torn clouds, a burning skyline, and the glow of its fires on the haze. */
const SHADER = /* glsl */`
  varying vec3 vWay;
  uniform sampler2D cloud; uniform vec3 moon; uniform float time, city, size, veil; uniform vec3 haze;
  float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cover(vec2 p) { return texture2D(cloud, p).r * 0.55 + texture2D(cloud, p * 2.3 + 0.3).g * 0.28 + texture2D(cloud, p * 5.1 + 0.7).b * 0.17; }
  void main() {
    vec3 way = normalize(vWay); float up = way.y, around = atan(way.x, way.z);
    vec3 c = mix(haze * 1.25, vec3(0.0045, 0.0075, 0.016), smoothstep(-0.02, 0.5, up));
    // The haze over the city glows with what burns beneath it.
    float hot = city * exp(-max(up, 0.0) * 11.0) * (0.35 + 0.9 * pow(texture2D(cloud, vec2(around * 0.16, 0.3)).r, 2.0));
    c += vec3(0.085, 0.032, 0.010) * hot;
    float near = max(dot(way, moon), 0.0), d = acos(min(near, 1.0)) / size;
    vec2 p = way.xz / (max(up, 0.0) + 0.16) * 0.09 + vec2(time * 0.0016, time * 0.0007);
    float thick = smoothstep(0.42, 0.75, cover(p)) * smoothstep(-0.01, 0.12, up) * veil, lit = smoothstep(0.40, 0.62, cover(p + moon.xz * 0.012));
    float star = step(0.9988, hash2(floor(way.xz / (abs(up) + 0.35) * 260.0))) * smoothstep(0.08, 0.4, up);
    c += vec3(0.10, 0.11, 0.13) * star * (1.0 - thick);
    vec3 disc = vec3(0.0);
    if (d < 1.06) {
      vec3 side = normalize(cross(vec3(0, 1, 0), moon)), top = cross(moon, side); vec2 f = vec2(dot(way, side), dot(way, top)) / size;
      float seas = smoothstep(0.38, 0.66, texture2D(cloud, f * 0.16 + 0.37).r * 0.7 + texture2D(cloud, f * 0.5 + 0.1).g * 0.3), pits = texture2D(cloud, f * 1.3).b;
      disc = vec3(0.62, 0.60, 0.54) * mix(1.0, 0.45, seas) * (0.8 + 0.35 * pits) * smoothstep(1.02, 0.97, d) * (1.0 - 0.25 * d * d);
    }
    c += disc * (1.0 - thick * 0.72);
    float halo = pow(near, 900.0) * 0.10 + pow(near, 90.0) * 0.040 + pow(near, 12.0) * 0.010;
    c += vec3(0.55, 0.62, 0.8) * halo;
    // Clouds are dark in the middle and silver where the moon is behind their edge.
    c = mix(c, vec3(0.006, 0.0075, 0.011) + vec3(0.10, 0.11, 0.135) * (1.0 - lit * 0.8) * (0.10 + pow(near, 6.0) * 0.55 + pow(near, 60.0) * 1.3) + vec3(0.03, 0.012, 0.004) * hot, thick * 0.86);
    if (city > 0.0) {
      // Three rows of roofs, each paler with the distance.
      for (int i = 2; i >= 0; i--) {
        float row = float(i), n = 150.0 - row * 34.0, x = around * n / 6.2831853 * 1.7 + row * 37.0, cell = floor(x), tall = (0.022 + 0.10 * pow(hash(cell + row * 71.0), 3.0) + 0.02 * hash(cell * 1.7)) * (0.62 + 0.24 * row);
        if (up < tall && up > -0.35) {
          float dim = 0.25 + 0.33 * row; vec3 wall = mix(vec3(0.004, 0.005, 0.007), haze + vec3(0.05, 0.02, 0.007) * hot, dim * 0.8);
          vec2 w = vec2(fract(x) * 9.0, up * 330.0 / (1.0 + row * 0.25)); float on = step(0.972, hash2(floor(w) + cell * 13.0)) * step(0.25, fract(w.x)) * step(0.35, fract(w.y)) * step(0.004, tall - up) * smoothstep(-0.035, 0.0, up);
          wall += vec3(0.42, 0.25, 0.10) * on * (0.65 - 0.2 * row);
          wall = mix(wall, haze * 0.7 + vec3(0.016, 0.0065, 0.003) * hot, smoothstep(0.02, -0.06, up));
          float fx = fract(x), lick = texture2D(cloud, vec2(fx * 0.35 + cell * 0.17, up * 3.0 - time * 0.11)).r, fire = step(0.93, hash(cell * 3.1 + row)) * smoothstep(0.5, 0.1, abs(fx - 0.5)); wall += vec3(1.3, 0.34, 0.05) * fire * smoothstep(0.016, 0.0, tall - up) * smoothstep(0.35, 0.75, lick);
          c = wall;
        }
        // Smoke stands over the worst of the fires.
        float plume = step(0.90, hash(floor(x / 5.0) * 7.7 + row)), lean = (up - 0.03) * 5.0;
        float m = fract(x / 5.0 - lean * 0.12) - 0.5, wide = 0.10 + up * 0.9;
        c = mix(c, vec3(0.012, 0.010, 0.010) + vec3(0.07, 0.022, 0.006) * exp(-up * 24.0), plume * smoothstep(wide, wide * 0.3, abs(m)) * smoothstep(0.42, 0.05, up) * smoothstep(0.0, 0.03, up) * (0.35 + 0.5 * texture2D(cloud, vec2(m * 1.1, up * 2.2 - time * 0.02) + row * 0.31).r) * city);
      }
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

export class NightDome {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vWay; void main() { vWay = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: SHADER, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
      uniforms: { cloud: { value: clouds(256) }, moon: { value: new THREE.Vector3(0, 0.3, 1).normalize() }, time: { value: 0 }, city: { value: 1 }, size: { value: 0.03 }, veil: { value: 1 }, haze: { value: new THREE.Color(0x0a0d14) } },
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  follow(camera: THREE.Camera, time: number): void { this.mesh.position.setFromMatrixPosition(camera.matrixWorld); this.mesh.material.uniforms.time.value = time; }
  set(o: { moon?: [number, number, number]; city?: number; size?: number; veil?: number }): void {
    const { uniforms: u } = this.mesh.material;
    if (o.moon) (u.moon.value as THREE.Vector3).set(...o.moon).normalize();
    for (const k of ['city', 'size', 'veil'] as const) if (o[k] !== undefined) u[k].value = o[k];
  }
}
