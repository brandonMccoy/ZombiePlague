import * as THREE from 'three';
import { ISLAND, MANHOLE, PIT, PUMP, SOCKET, ragged, WRECK } from '../data/station';
import { clamp, rad } from '../sim/math';
import { groundPit, groundTime } from './ground';
import { Kit, makePaint } from './kit';
import { hasModel, hasModels } from './models';
import { board } from './town';

/** The gas station at the end of level 4. Its models come from art/station.py and art/pumps.py, and plain shapes stand in without them. */

export interface Station {
  /** Stands with its origin in the middle of the store front, on the ground. */
  group: THREE.Group;
  /** 0 shut to 1 flung wide, toward the pumps. */
  setDoors(open: number): void;
  /** A kick from inside, 0 to 1. The doors give a little and spring back. */
  rattle(k: number): void;
  /** Whether he has torn the nozzle and its hose off the pump. */
  takeNozzle(taken: boolean): void;
  /** 0 to 1: the pump goes up, the ground gives way, and the hole stays. 0 puts it all back. */
  blow(t: number): void;
}

const OPEN = rad(105);
const has = () => hasModel('gaspump1'), model = (name: string, ry = 0) => new Kit().model(name, 0, 0, 0, { ry }).build();
const put = (group: THREE.Group, o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y, z); group.add(o); return o; };

/** Rubber of the hose. */
export function hoseMaterial(): THREE.Material { return new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: 0.55 }); }
/** Grip at the origin, spout along +z. */
export const makeNozzle = (): THREE.Group => (has() ? model('nozzle1') : new Kit().box(0.05, 0.05, 0.2, 0, 0, 0, 0x7a1f16).box(0.02, 0.02, 0.08, 0, 0.03, 0.15, 0x9aa0a4).build());
/** Origin in its middle, or in the middle of its handle for a hand to hold. */
export function makeCan(origin: 'middle' | 'handle' = 'middle'): THREE.Group {
  const can = has() ? model('gascan1') : new Kit().box(0.3, 0.28, 0.17, 0, -0.2, 0, 0x9a2a1c).box(0.17, 0.03, 0.03, 0, 0, 0, 0x17181a).build();
  if (origin === 'handle') return can;
  const group = new THREE.Group();
  can.position.y = 0.17; group.add(can);
  return group;
}

/** Paint that shines by itself with its own colours, for places that no lamp reaches. */
function selfLit(name: string, r: number, g: number, b: number) {
  const m = makePaint();
  if (hasModels) {
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (s, renderer) => {
      base.call(m, s, renderer);
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(${r.toFixed(2)}, ${g.toFixed(2)}, ${b.toFixed(2)});`);
    };
    m.customProgramCacheKey = () => name;
  }
  return m;
}

function leaf(): THREE.Group {
  const g = has() ? model('storedoor1') : new Kit().box(0.09, 2.38, 0.05, 0.05, 1.22, 0, 0x8d8f8c).box(0.09, 2.38, 0.05, 1.24, 1.22, 0, 0x8d8f8c).box(1.1, 0.1, 0.05, 0.65, 2.36, 0, 0x8d8f8c).box(1.1, 0.26, 0.05, 0.65, 0.16, 0, 0x8d8f8c).build();
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 2.04), new THREE.MeshStandardMaterial({ color: 0x9fc0b8, transparent: true, opacity: 0.2, roughness: 0.08, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  pane.position.set(0.645, 1.31, 0); g.add(pane);
  return g;
}

/** Black water with scum on it, in patches that drift apart. */
function murk(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color: 0x141a10, roughness: 0.18, metalness: 0.2 });
  m.onBeforeCompile = (s) => {
    s.uniforms.now = groundTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt; uniform float now;\nfloat wave(vec2 p) { return sin(p.x * 2.1 + sin(p.y * 3.3 + p.x) * 1.4) * sin(p.y * 4.7 + sin(p.x * 1.7) * 1.8); }')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 flow = vAt + vec2(now * 0.12, 0.0); float scum = smoothstep(-0.7, 1.3, wave(flow) + 0.5 * wave(flow * 2.7 + 4.0) + 0.25 * wave(flow * 6.1)), glint = smoothstep(0.82, 1.0, wave(flow * 3.4 + now * 0.3));
        totalEmissiveRadiance += mix(vec3(0.004, 0.008, 0.005), vec3(0.017, 0.023, 0.009), scum) + glint * vec3(0.03, 0.04, 0.03);`);
  };
  return m;
}

function store(): THREE.Group {
  const g = has() && hasModel('station1') ? model('station1') : new Kit().box(13.6, 3.6, 8, -8.1, 1.8, 0, 0xc8bea4).box(13.6, 3.6, 8, 8.1, 1.8, 0, 0xc8bea4).box(2.6, 1.1, 8, 0, 3.05, 0, 0x9a2a1c).box(2.6, 2.5, 0.2, 0, 1.25, 1, 0x6a5a40).build();
  if (hasModel('stationshop1')) g.add(new Kit().model('stationshop1').build(selfLit('shop', 0.5, 0.4, 0.26)));
  if (hasModel('stationshop1')) g.add(new Kit().box(6.7, 0.02, 3, 0, 0.045, 2.46, 0x5e574a, { mat: 'concrete' }).build(selfLit('shop', 0.5, 0.4, 0.26)));
  // Its front stands on the line that everything is measured from.
  for (const c of g.children) c.position.z -= 4;
  put(g, board('KETTLE CREEK FUEL', { w: 8.6, h: 0.92, back: 0xa82418, ink: 0xf4ead0, bright: 1.25 }), 0, 3.24, 0.5).rotation.x = -0.18;
  put(g, board('ICE  BAIT  BEER', { w: 3.2, h: 0.5, back: 0xd8d2b8, ink: 0x1c3a5a, bright: 0.9 }), -7.2, 3.2, 0.44).rotation.x = -0.18;
  put(g, board('COLD DRINKS', { w: 3, h: 0.5, back: 0x1c3a5a, ink: 0xe8e4d4, bright: 0.9 }), 7.4, 3.2, 0.44).rotation.x = -0.18;
  return g;
}

/** Piece of the street or the pump that is thrown up and falls into the hole or beside it. */
interface Shard { mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; high: number; spin: THREE.Vector3 }

export function makeStation(): Station {
  const group = new THREE.Group(), real = has();
  group.add(store());
  const doors = [leaf(), leaf()];
  put(group, doors[0], -1.3, 0, 0); put(group, doors[1], 1.3, 0, 0);
  // The right leaf is the left one turned round its hinge, and both turn outward from there.
  let open = 0, kick = 0;
  const swing = () => { const a = open * OPEN + kick * 0.16; doors[0].rotation.y = -a; doors[1].rotation.y = Math.PI + a; };
  swing();

  const island = () => (real ? model('pumpisland1') : new Kit().box(ISLAND.w, ISLAND.h, ISLAND.d, 0, ISLAND.h / 2, 0, 0x8a867c).build());
  const body = (dead: boolean) => (real ? model(dead ? 'gaspump2' : 'gaspump1') : new Kit().box(0.9, 1.7, 0.55, 0, 1, 0, dead ? 0x3c2520 : 0x9a2a1c).build());
  put(group, island(), WRECK.x, 0, WRECK.z);
  const wreck = put(group, body(true), WRECK.x + 0.1, 0.02, WRECK.z); wreck.rotation.set(-0.05, 0.22, -0.2);

  // All of this goes when the pump does.
  const whole = new THREE.Group(); group.add(whole);
  put(whole, island(), PUMP.x, 0, PUMP.z); put(whole, body(false), PUMP.x, 0, PUMP.z);
  if (hasModel('manhole')) put(whole, model('manhole'), MANHOLE.x, 0.005, MANHOLE.z);
  const hanging = real ? model('pumphose1') : new Kit().box(0.06, 0.3, 0.06, SOCKET.x - PUMP.x, 0.6, 0.4, 0x14110f).build();
  put(whole, hanging, PUMP.x, 0, PUMP.z);

  const pit = new THREE.Group(); put(group, pit, PIT.x, 0, PIT.z); pit.visible = false;
  if (hasModel('sewerhole1')) pit.add(new Kit().model('sewerhole1').build(selfLit('sewer', 0.3, 0.32, 0.22)));
  else pit.add(new Kit().box(PIT.rx * 2, 0.1, PIT.rz * 2, 0, PIT.bottom, 0, 0x1a1c18).build());
  const water = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 1.7).rotateX(-Math.PI / 2), murk());
  put(pit, water, 0, PIT.bottom - 0.14, -2.05);

  const shards: Shard[] = [], luck = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
  const chunk = (i: number) => { const s = 0.18 + luck(i) * 0.34; return new Kit().box(s * 1.5, s * 0.45, s, 0, 0, 0, i % 3 ? 0x3a3936 : 0x77736a, { mat: 'concrete' }, 0.8).build(); };
  const throwOut = (mesh: THREE.Object3D, x: number, y: number, z: number, to: THREE.Vector3, high: number, spin: THREE.Vector3) => { mesh.visible = false; group.add(mesh); shards.push({ mesh, from: new THREE.Vector3(x, y, z), to, high, spin }); };
  throwOut(body(true), PUMP.x, 0.2, PUMP.z, new THREE.Vector3(PIT.x - 0.9, PIT.bottom + 0.35, PIT.z - 1.9), 3.4, new THREE.Vector3(1.35, 2.2, 5));
  if (hasModel('manhole')) throwOut(model('manhole'), MANHOLE.x, 0.05, MANHOLE.z, new THREE.Vector3(12.6, 0.06, 4.1), 5.2, new THREE.Vector3(Math.PI * 4, 1, 0));
  for (let i = 0; i < 18; i++) {
    const a = luck(i + 40) * 6.28, far = i % 3 === 0 ? 0.55 : 1.18 + luck(i + 70) * 0.5, inside = far < 1;
    throwOut(chunk(i), PIT.x + Math.cos(a) * 0.8, 0, PIT.z + Math.sin(a) * 0.6, new THREE.Vector3(PIT.x + Math.cos(a) * PIT.rx * far * ragged(a), inside ? PIT.bottom + 0.1 : 0.05, PIT.z + Math.sin(a) * PIT.rz * far * ragged(a) - (inside ? 2 : 0)), 1.2 + luck(i + 9) * 2.6, new THREE.Vector3(inside ? 5 : Math.PI * 2, luck(i) * 9, inside ? 3 : Math.PI * 2));
  }

  // Everything comes to rest on something: the street, a ledge of the sewer or the bed of its water.
  const reach = new THREE.Box3();
  for (const s of shards) {
    s.mesh.position.set(0, 0, 0); s.mesh.rotation.set(s.spin.x, s.spin.y, s.spin.z); s.mesh.updateMatrixWorld(true);
    const low = reach.setFromObject(s.mesh).min.y, deep = s.to.y < -1, wet = deep && Math.abs(s.to.z - PIT.z + 2.05) < 0.85;
    s.to.y = (deep ? PIT.bottom - (wet ? 0.35 : 0.02) : 0) - low;
  }

  const at = new THREE.Vector3();
  const blow = (t: number) => {
    const gone = t > 0;
    whole.visible = !gone; pit.visible = gone;
    // The ground gives way from the middle, a little after the bang.
    const wide = gone ? clamp(0.35 + t / 0.45, 0, 1) : 0;
    group.updateWorldMatrix(true, false);
    at.set(PIT.x, 0, PIT.z).applyMatrix4(group.matrixWorld);
    groundPit.value.set(at.x, at.z, PIT.rx * wide, PIT.rz * wide);
    for (const s of shards) {
      s.mesh.visible = gone;
      const deep = s.to.y < -1, k = clamp(t / (deep ? 0.95 : 0.8), 0, 1);
      s.mesh.position.lerpVectors(s.from, s.to, k); s.mesh.position.y = s.from.y + (s.to.y - s.from.y) * k * k + s.high * 4 * k * (1 - k);
      s.mesh.rotation.set(s.spin.x * k, s.spin.y * k, s.spin.z * k);
    }
  };
  blow(0);
  return {
    group,
    setDoors(k) { open = clamp(k, 0, 1); swing(); },
    rattle(k) { kick = clamp(k, 0, 1); swing(); },
    takeNozzle(taken) { hanging.visible = !taken; },
    blow,
  };
}
