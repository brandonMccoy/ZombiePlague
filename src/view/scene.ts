import * as THREE from 'three';
import { makeZombie, makePlayer, prepareZombies, makeWeapon, type PlayerModel, type WeaponModel, type ZombieModel } from '../assets/characters';
import { makeGround } from '../assets/ground';
import { glow, makePaint, mergeModels, softDisc, textPlane, type Paint } from '../assets/kit';
import { hasModels } from '../assets/models';
import { nightSky } from '../assets/surface';
import { makeBuilding, makeItem, makeProp } from '../assets/props';
import type { BuildingDef } from '../data/level';
import { ITEMS } from '../data/pickups';
import { WEAPONS, WEAPON_ORDER, type WeaponDef, type WeaponId } from '../data/weapons';
import { BROOD, ZOMBIES, type ZombieDef } from '../data/zombies';
import { angleDelta, clamp, lerp, makeRng, rad } from '../sim/math';
import type { GameEvent, Pickup, World, Zombie } from '../sim/world';
import { Acid } from './acid';
import { Effects } from './effects';

/** The 3/4 view. Change these to reframe the whole game. */
export const CAMERA = { pitch: 54, fov: 34, distance: 27, lookAhead: 2.4 };
const GUN_HEIGHT = 1.28;
const CORPSE_SECONDS = 9;
/** Crawlers die by the dozen, so they lie there for less long. */
const CRAWLER_CORPSE_SECONDS = 5;
const CRAWLER_HEIGHT = 0.25;
/** Drawn larger than life, or they are lost at this distance. */
const CRAWLER_SCALE = 1.2;
/** Puts the knees of the standing model on the ground, metres. */
const CRAWLING = -0.14;
/** Every light is paid for on every pixel, so only the nearest fires get one. */
const FIRE_LIGHTS = 2;
const LAMP_LIGHTS = 4;
const NIGHT = 0x06080d;
/** Metres. */
const SCENERY_BLOCK = 20;
/** Upper limit on pixels drawn, about 1440p. Bigger windows are scaled up from it. */
const MAX_PIXELS = 2560 * 1440;

const TORCH = 210;

interface Spot { x: number; z: number }
interface ZombieView { model: ZombieModel; stride: number; flash: number; lastX: number; lastZ: number; thrown: boolean; /** How fast its fat is swinging. */ swing: THREE.Vector3 }
interface Corpse { model: ZombieModel; crawler: boolean; age: number; vx: number; vz: number; spin: number }

/** Draws a World. It reads the simulation and never changes it. */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  /** Share of full resolution to draw at, 1 = sharpest. */
  private quality = 1;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 120);
  private readonly focus = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly moon = new THREE.DirectionalLight(0x9db8e8, 1.15);
  private readonly torch = new THREE.SpotLight(0xfff0d6, TORCH, 32, 0.52, 0.55, 1.35);
  private readonly fires: { x: number; z: number }[] = [];
  private readonly fireLights: THREE.PointLight[] = [];
  /** Where each street lamp hangs, and which of them are failing. */
  private readonly lamps: (Spot & { failing: boolean })[] = [];
  private readonly lampLights: THREE.SpotLight[] = [];
  private readonly patrolCars: Spot[] = [];
  /** Torchlight thrown back off the ground, so the player never vanishes into the dark. */
  private readonly bounce = new THREE.PointLight(0xffe6c4, 7, 5.5, 1.4);
  private readonly beacon = new THREE.PointLight(0xff2010, 0, 15, 1.3);
  private readonly buildings: { def: BuildingDef; material: Paint; group: THREE.Group }[] = [];
  private readonly player: PlayerModel;
  private readonly weapons = {} as Record<WeaponId, WeaponModel>;
  private readonly laser: THREE.Mesh;
  private readonly dynamic = new THREE.Group();
  private readonly zombies = new Map<number, ZombieView>();
  private readonly pickups = new Map<number, THREE.Group>();
  private corpses: Corpse[] = [];
  private readonly effects: Effects;
  private readonly acid: Acid;
  private readonly rng = makeRng(77);
  private shake = 0;
  private kick = 0;
  private stride = 0;
  private legTurn = 0;
  private deadFor = 0;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, private world: World) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.5;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const haze = new THREE.Color(NIGHT);
    this.scene.background = haze;
    this.scene.fog = new THREE.Fog(haze, 27, 58);
    this.scene.add(new THREE.HemisphereLight(0x5f7bb0, 0x1c1713, hasModels ? 1.1 : 0.9), this.beacon, this.bounce);
    if (hasModels) {
      this.scene.environment = nightSky(this.renderer);
      this.scene.environmentIntensity = 0.55;
    }
    // Things caught in the torch throw long shadows. Its own bearer is too near to count.
    this.torch.castShadow = true;
    this.torch.shadow.mapSize.set(1024, 1024);
    this.torch.shadow.camera.near = 1.5;
    this.torch.shadow.bias = -0.002;
    this.torch.shadow.normalBias = 0.03;
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const s = this.moon.shadow.camera;
    s.left = -26; s.right = 26; s.top = 24; s.bottom = -24; s.near = 1; s.far = 80;
    this.moon.shadow.bias = -0.0008;
    this.moon.shadow.normalBias = 0.04;
    this.scene.add(this.moon, this.moon.target, this.torch, this.torch.target);

    this.buildStreet();
    this.player = makePlayer();
    this.scene.add(this.player.root, this.dynamic);
    for (const id of WEAPON_ORDER) {
      this.weapons[id] = makeWeapon(id);
      this.player.hand.add(this.weapons[id].root);
    }
    this.laser = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.03, 1).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.scene.add(this.laser);
    this.effects = new Effects(this.scene);
    this.acid = new Acid(this.scene);
    prepareZombies(this.rng);
    this.resize();
    this.reset(world);
    this.warmUp();
  }

  private buildStreet(): void {
    const { level } = this.world, rng = makeRng(5);
    this.scene.add(makeGround(level, rng));
    for (const def of level.buildings) {
      const material = makePaint();
      const group = makeBuilding(def, rng, material);
      group.position.set((def.x0 + def.x1) / 2, 0, (def.z0 + def.z1) / 2);
      this.scene.add(group);
      this.buildings.push({ def, material, group });
    }
    const haze = lampHaze();
    const scenery: THREE.Object3D[] = [];
    for (const p of level.props) {
      const model = makeProp(p.prop, rng);
      model.position.set(p.x, 0, p.z);
      // Lamps always lean over the road they stand beside.
      const lampTurn = Math.abs(p.x) < 9 ? (p.x < 0 ? 90 : -90) : p.z < 0 ? 0 : 180;
      model.rotation.y = rad(p.prop === 'lamp' ? lampTurn : p.rot ?? 0);
      scenery.push(model);
      if (p.prop === 'lamp') {
        const x = p.x + Math.sin(rad(lampTurn)) * 1.4, z = p.z + Math.cos(rad(lampTurn)) * 1.4, cone = haze.clone();
        cone.position.set(x, 4.9, z);
        this.scene.add(cone);
        this.lamps.push({ x, z, failing: this.lamps.length % 4 === 1 });
      }
      if (p.prop === 'firebarrel') {
        this.fires.push({ x: p.x, z: p.z });
      }
      if (p.prop === 'police') this.patrolCars.push({ x: p.x, z: p.z });
    }
    // One merged group per block of street, so whole blocks off screen are skipped.
    const blocks = new Map<string, THREE.Object3D[]>();
    for (const model of scenery) {
      const key = `${Math.floor(model.position.x / SCENERY_BLOCK)},${Math.floor(model.position.z / SCENERY_BLOCK)}`;
      blocks.set(key, [...(blocks.get(key) ?? []), model]);
    }
    for (const models of blocks.values()) this.scene.add(mergeModels(models));
    for (let i = 0; i < FIRE_LIGHTS; i++) {
      const light = new THREE.PointLight(0xff8a3a, 0, 11, 1.6);
      this.fireLights.push(light);
      this.scene.add(light);
    }
    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const light = new THREE.SpotLight(0xffb066, 0, 12, 1.05, 0.9, 1.2);
      this.lampLights.push(light);
      this.scene.add(light, light.target);
    }
    // The street never changes, so skip recomputing its matrices.
    this.scene.updateMatrixWorld();
    for (const o of this.scene.children) if (o instanceof THREE.Group) o.traverse((c) => { c.matrixAutoUpdate = false; });
  }

  /** Compiles every material before play, including see-through walls, so none does it mid fight. */
  private warmUp(): void {
    const { material } = this.buildings[0];
    // Matrons have a shader to themselves. This one's material is never disposed of, because the last one to go takes the shader with it.
    const matron = makeZombie('matron', this.rng);
    this.scene.add(matron.root);
    this.renderer.compile(this.scene, this.camera);
    material.transparent = true;
    this.renderer.compile(this.scene, this.camera);
    material.transparent = false;
    material.needsUpdate = true;
    this.scene.remove(matron.root);
  }

  /** Points the view at a fresh World after a restart. */
  reset(world: World): void {
    this.world = world;
    this.dynamic.clear();
    this.zombies.clear();
    this.pickups.clear();
    this.corpses = [];
    this.effects.clear();
    this.acid.clear();
    this.deadFor = this.shake = this.kick = 0;
    this.player.root.rotation.set(0, 0, 0);
    this.focus.set(world.player.x, 0, world.player.z);
  }

  resize(): void {
    const w = innerWidth, h = innerHeight;
    const ratio = Math.min(devicePixelRatio, 1.75, Math.sqrt(MAX_PIXELS / (w * h)));
    this.renderer.setPixelRatio(ratio * this.quality);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setQuality(quality: number): void {
    this.quality = quality;
    this.resize();
  }

  /** Direction from the player to the pointer, measured at gun height. */
  aimAt(pointer: { x: number; y: number }): { x: number; z: number } {
    this.raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), this.camera);
    const { origin, direction } = this.raycaster.ray;
    // Crawlers are far below the gun, so pointing right at one would miss to the side of it.
    const low = (CRAWLER_HEIGHT - origin.y) / Math.min(direction.y, -0.01), lx = origin.x + direction.x * low, lz = origin.z + direction.z * low;
    if (this.world.zombies.some((z) => z.kind === 'crawler' && Math.hypot(z.x - lx, z.z - lz) < 0.6)) {
      return { x: lx - this.world.player.x, z: lz - this.world.player.z };
    }
    // The camera is level until its first frame, and a level ray never meets the ground.
    const t = (GUN_HEIGHT - origin.y) / Math.min(direction.y, -0.01);
    return { x: origin.x + direction.x * t - this.world.player.x, z: origin.z + direction.z * t - this.world.player.z };
  }

  handle(events: GameEvent[]): void {
    const { player } = this.world;
    for (const e of events) {
      switch (e.type) {
        case 'shot': {
          const muzzle = this.weapons[e.weapon].hold + this.weapons[e.weapon].muzzle;
          const mx = e.x + Math.sin(e.heading) * muzzle, mz = e.z + Math.cos(e.heading) * muzzle;
          for (const r of e.rays) {
            const ex = e.x + Math.sin(r.heading) * r.length, ez = e.z + Math.cos(r.heading) * r.length;
            if (r.length > muzzle) this.effects.tracer(mx, mz, ex, ez, GUN_HEIGHT, r.stoppedBy === 'crawler' ? CRAWLER_HEIGHT : GUN_HEIGHT);
            if (r.surface) this.effects.spray(ex, GUN_HEIGHT, ez, r.heading + Math.PI, 5, 0xd8c49a, 3.5);
          }
          this.effects.muzzle(mx, GUN_HEIGHT, mz);
          this.kick = 1;
          this.shake = Math.max(this.shake, WEAPONS[e.weapon].kick * 0.32);
          break;
        }
        case 'zombieHit': {
          const view = this.zombies.get(e.id);
          // The hit sends a ripple through whatever is soft.
          if (view) { view.flash = 1; view.swing.z = Math.max(-1.2, view.swing.z - 0.7); }
          this.effects.spray(e.x, e.kind === 'crawler' ? CRAWLER_HEIGHT : 1.2, e.z, e.heading, 5, 0x4a0a08, 4);
          break;
        }
        case 'zombieDied': {
          const crawler = e.kind === 'crawler';
          if (!crawler) this.effects.label(`+${e.xp} XP`, e.x, 2.1, e.z, '#ffd84a');
          // Nothing is left to fall over. The burst that follows does the rest.
          if ((ZOMBIES[e.kind] as ZombieDef).bursts) break;
          const view = this.zombies.get(e.id);
          if (view) {
            this.zombies.delete(e.id);
            view.model.material.emissive.setScalar(0);
            this.corpses.push({ model: view.model, crawler, age: 0, vx: Math.sin(e.heading) * e.push * 0.7, vz: Math.cos(e.heading) * e.push * 0.7, spin: (this.rng() - 0.5) * 2 });
          }
          this.effects.spray(e.x, crawler ? CRAWLER_HEIGHT : 1, e.z, e.heading, 14, 0x4a0a08, 5);
          this.effects.stain(e.x + Math.sin(e.heading) * 0.5, e.z + Math.cos(e.heading) * 0.5, ZOMBIES[e.kind].radius * (2.2 + this.rng()));
          break;
        }
        case 'burst': {
          const view = this.zombies.get(e.id);
          if (view) { this.discard(view.model); this.zombies.delete(e.id); }
          if (e.kind === 'matron') {
            this.effects.gush(e.x, e.z, e.radius);
            this.shake = Math.max(this.shake, 0.5);
            break;
          }
          this.effects.ring(e.x, e.z, e.radius, 0x3c4a1c);
          this.effects.spray(e.x, 1.1, e.z, 0, 60, 0x46581a, 7, Math.PI, 1.2);
          this.effects.spray(e.x, 1.1, e.z, 0, 34, 0x360806, 6, Math.PI, 1.4);
          this.effects.spray(e.x, 1.1, e.z, 0, 18, 0x28300f, 5, Math.PI, 1.9);
          for (let i = 0; i < 2; i++) this.effects.stain(e.x + (this.rng() - 0.5) * 3.4, e.z + (this.rng() - 0.5) * 3.4, 0.7 + this.rng() * 0.6);
          this.shake = Math.max(this.shake, 0.45);
          break;
        }
        case 'pickup':
          this.effects.label(e.label, player.x, 2.4, player.z, '#ffffff');
          this.effects.spray(player.x, 1, player.z, 0, 10, 0xffe9a0, 3, Math.PI);
          break;
        case 'levelUp':
          this.effects.spray(player.x, 1.4, player.z, 0, 30, 0xffd84a, 6, Math.PI);
          break;
        case 'explosion':
          this.effects.ring(e.x, e.z, e.radius, 0xff8a2c);
          this.effects.spray(e.x, 0.8, e.z, 0, 26, 0xffb040, 8, Math.PI);
          this.shake = Math.max(this.shake, 0.35);
          break;
        case 'shove': this.effects.ring(e.x, e.z, e.radius, 0x8cc4ff); break;
        case 'burn':
          for (let i = 0; i < 4; i++) this.effects.ember(e.x, 0.8 + i * 0.3, e.z);
          break;
        case 'lastStand':
          this.effects.ring(player.x, player.z, 4, 0xffd84a);
          break;
        case 'playerHurt':
          this.shake = Math.max(this.shake, e.acid ? 0.15 : 0.4);
          if (e.acid) this.effects.spray(player.x, 0.2, player.z, 0, 6, 0x5a6c1c, 2, Math.PI);
          else this.effects.spray(player.x, 1.2, player.z, 0, 8, 0x5a0e0a, 3, Math.PI);
          break;
        case 'playerDied':
          this.effects.stain(player.x, player.z, 1.5);
          break;
      }
    }
  }

  /** `showLaser` draws the aiming line, which replaces the mouse crosshair on a controller. */
  render(dt: number, showLaser: boolean): void {
    this.time += dt;
    this.updatePlayer(dt, showLaser);
    this.updateZombies(dt);
    this.updateCorpses(dt);
    this.updatePickups();
    this.effects.update(dt, this.camera);
    this.acid.update(this.world.puddles, this.time, dt, (x, z) => this.effects.bubble(x, z));
    this.lightFires();
    this.lightStreet();
    for (const p of this.fires) {
      if (this.rng() < dt * 9 && Math.abs(p.x - this.focus.x) < 20) this.effects.ember(p.x, 1, p.z);
    }
    this.updateCamera(dt);
    this.fadeBuildings(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Moves the few real lights to whatever is nearest, and dims each before it has to jump. */
  private lightStreet(): void {
    const { x, z } = this.focus, away = (f: Spot) => Math.hypot(f.x - x, f.z - z);
    const lamps = [...this.lamps].sort((a, b) => away(a) - away(b));
    this.lampLights.forEach((light, i) => {
      const l = lamps[i];
      if (!l) return;
      const t = this.time * 9 + l.x, stutter = l.failing && Math.sin(t) + Math.sin(t * 2.7) + Math.sin(t * 0.31) > 1.1 ? 0.12 : 1;
      light.position.set(l.x, 4.8, l.z);
      light.target.position.set(l.x, 0, l.z);
      light.intensity = 62 * stutter * clamp((32 - away(l)) / 8, 0, 1);
    });
    const car = [...this.patrolCars].sort((a, b) => away(a) - away(b))[0];
    if (car) {
      const beat = (this.time * 1.7) % 1;
      this.beacon.color.setHex(beat < 0.5 ? 0xff1a10 : 0x1e4cff);
      this.beacon.position.set(car.x, 2.3, car.z);
      this.beacon.intensity = Math.abs(Math.sin(beat * Math.PI * 4)) * 42 * clamp((32 - away(car)) / 8, 0, 1);
    }
  }

  private lightFires(): void {
    const { x, z } = this.focus, away = (f: Spot) => Math.hypot(f.x - x, f.z - z);
    const nearest = [...this.fires].sort((a, b) => away(a) - away(b));
    this.fireLights.forEach((light, i) => {
      const f = nearest[i];
      // Dim with distance, so a light has faded out before it moves to another fire.
      const strength = clamp((30 - away(f)) / 8, 0, 1);
      light.position.set(f.x, 1.7, f.z);
      light.intensity = strength * (26 + Math.sin(this.time * 13 + f.x) * 5 + Math.sin(this.time * 31 + f.z) * 5);
    });
  }

  private tilt = 0;

  private updatePlayer(dt: number, showLaser: boolean): void {
    const p = this.world.player, m = this.player;
    m.root.position.set(p.x, 0, p.z);
    m.root.rotation.y = p.heading;
    const speed = Math.hypot(p.vx, p.vz), top = this.world.progression.stats.moveSpeed;
    // The body faces the aim while the legs step the way the player walks, forward or backward.
    let walk = speed > 0.3 ? angleDelta(p.heading, Math.atan2(p.vx, p.vz)) : 0, way = 1;
    if (Math.abs(walk) > Math.PI / 2 + 0.1) { walk = angleDelta(Math.PI, walk); way = -1; }
    this.legTurn += (walk - this.legTurn) * (1 - Math.exp(-14 * dt));
    m.legL.rotation.order = m.legR.rotation.order = 'YXZ';
    m.legL.rotation.y = m.legR.rotation.y = this.legTurn;
    this.stride += speed * dt * 2.3 * way;
    const swing = Math.sin(this.stride) * (hasModels ? 0.55 : 0.75) * Math.min(1, speed / top);
    m.legL.rotation.x = swing; m.legR.rotation.x = -swing;
    m.torso.position.y = m.hip + Math.abs(Math.cos(this.stride)) * 0.05 * Math.min(1, speed / top);
    this.kick = Math.max(0, this.kick - dt * 9);
    const reloading = p.reloading > 0 ? Math.sin(this.world.reloadProgress * Math.PI) : 0;
    const gun = this.world.weapon.id, shouldered = hasModels && (gun === 'rifle' || gun === 'shotgun');
    m.hand.position.set(shouldered ? -0.07 : 0, hasModels ? GUN_HEIGHT + 0.03 - m.hip : 0.42, this.weapons[gun].hold - this.kick * 0.09);
    // Loading shell by shell, the gun stays tilted while the left hand goes back and forth.
    const { shells }: WeaponDef = WEAPONS[gun], tilt = shells ? Number(p.reloading > 0) : reloading;
    this.tilt += (tilt - this.tilt) * (shells ? 1 - Math.exp(-16 * dt) : 1);
    m.hand.rotation.set(-this.kick * 0.12 + this.tilt * 0.7, 0, this.tilt * 0.5);
    if (m.body) {
      m.hold(gun, reloading);
      const moving = Math.min(1, speed / top);
      m.body.shinL.rotation.x = kneeBend(this.stride * way, moving); m.body.shinR.rotation.x = kneeBend(this.stride * way + Math.PI, moving);
      m.head.rotation.x = 0.12;
    } else m.armL.rotation.x = -1.45 + reloading * 0.5 + Math.sin(this.time * 14) * 0.12 * reloading;
    for (const id of WEAPON_ORDER) this.weapons[id].root.visible = id === this.world.weapon.id;

    this.deadFor = p.dead ? this.deadFor + dt : 0;
    m.root.rotation.x = p.dead ? -(Math.min(1, this.deadFor * 2.4) ** 2) * (Math.PI / 2) : 0;
    if (p.dead) m.root.position.y = Math.min(1, this.deadFor * 2.4) * 0.22;

    const sx = Math.sin(p.heading), sz = Math.cos(p.heading);
    // Hiding a light would recompile every material, so it is dimmed instead.
    this.torch.intensity = p.dead ? 0 : TORCH;
    this.torch.position.set(p.x + sx * 0.4, 1.9, p.z + sz * 0.4);
    this.torch.target.position.set(p.x + sx * 9, 0.4, p.z + sz * 9);
    this.bounce.position.set(p.x + sx * 0.7, 2.5, p.z + sz * 0.7 + 0.5);
    this.laser.visible = showLaser && !p.dead;
    this.laser.position.set(p.x + sx * 0.9, GUN_HEIGHT, p.z + sz * 0.9);
    this.laser.rotation.y = p.heading;
    this.laser.scale.z = Math.max(0.1, this.world.sightLength() - 0.9);
  }

  private updateZombies(dt: number): void {
    const alive = new Set<number>();
    for (const z of this.world.zombies) {
      alive.add(z.id);
      let view = this.zombies.get(z.id);
      if (!view) {
        view = { model: makeZombie(z.kind, this.rng), stride: this.rng() * 6, flash: 0, lastX: z.x, lastZ: z.z, thrown: false, swing: new THREE.Vector3() };
        this.zombies.set(z.id, view);
        this.dynamic.add(view.model.root);
      }
      this.poseZombie(z, view, dt);
    }
    for (const [id, view] of this.zombies) {
      if (alive.has(id)) continue;
      this.discard(view.model);
      this.zombies.delete(id);
    }
  }

  private poseZombie(z: Zombie, view: ZombieView, dt: number): void {
    const { model: m } = view, def: ZombieDef = ZOMBIES[z.kind], t = this.time + z.id;
    m.root.position.set(z.x, 0, z.z);
    m.root.rotation.y = z.heading;
    view.stride += Math.min(0.2, Math.hypot(z.x - view.lastX, z.z - view.lastZ)) * (z.kind === 'matron' ? 3.8 : 2.6);
    view.lastX = z.x; view.lastZ = z.z;
    if (z.kind === 'crawler') { this.poseCrawler(z, view); this.flashHit(view, dt); return; }
    const swing = Math.sin(view.stride) * (z.kind === 'runner' ? 0.68 : z.kind === 'walker' ? 0.4 : 0.3) * (z.state === 'chase' ? 1 : 0.15);
    m.legL.rotation.x = swing; m.legR.rotation.x = -swing;

    // Arms hang while idle, reach out in a chase, rise and slam down in an attack.
    let reach = z.state === 'idle' ? -0.15 : z.kind === 'matron' ? -0.65 : -1.3, lean = z.state === 'idle' ? 0.12 : 0.24;
    if (z.state === 'windup') {
      const k = 1 - clamp(z.timer / def.windup, 0, 1);
      reach = lerp(-1.3, -2.7, k); lean = lerp(0.24, -0.22, k);
    } else if (z.state === 'recover') {
      const k = clamp(z.timer / def.recover, 0, 1);
      reach = lerp(-1.3, -0.7, k); lean = lerp(0.24, 0.55, k);
    }
    const ease = 1 - Math.exp(-18 * dt);
    m.armL.rotation.x += (reach + Math.sin(t * 2.1) * 0.14 - m.armL.rotation.x) * ease;
    m.armR.rotation.x += (reach + Math.sin(t * 2.6 + 1) * 0.14 - m.armR.rotation.x) * ease;
    m.torso.rotation.x += (lean - m.torso.rotation.x) * ease;
    m.torso.rotation.z = Math.sin(t * 1.7) * 0.07;
    m.head.rotation.z = Math.sin(t * 1.3) * 0.22;
    if (m.body) {
      // No two shamble alike: one arm trails, one leg drags.
      const odd = (z.id * 7) % 5 / 5, chase = z.state !== 'idle', swinging = z.state === 'windup' || z.state === 'recover';
      m.body.shinL.rotation.x = kneeBend(view.stride, chase ? 1 : 0.2); m.body.shinR.rotation.x = kneeBend(view.stride + Math.PI, chase ? 0.35 + odd : 0.2);
      m.body.foreL.rotation.x = swinging ? -0.25 : (chase ? -0.6 : -0.3) - odd * 0.6;
      m.body.foreR.rotation.x = swinging ? -0.25 : (chase ? -1.1 : -0.45) + odd * 0.6;
      if (chase && !swinging) m.armR.rotation.x += (0.15 + odd * 0.8) * ease;
      m.armL.rotation.z = 0.1; m.armR.rotation.z = -0.1 - odd * 0.12;
      m.head.rotation.x = chase ? -0.12 : 0.35;
      m.head.rotation.z = (odd - 0.4) * 0.7;
      m.torso.rotation.z = (0.4 - odd) * 0.22;
      m.root.rotation.z = Math.sin(view.stride) * 0.05;
    }
    this.flashHit(view, dt);
    if (!def.bursts) return;
    if (m.body) {
      // Arms rest on the belly instead of inside it.
      m.armL.rotation.z = 0.5; m.armR.rotation.z = -0.5;
    }
    if (z.kind === 'matron') this.waddle(z, view, dt);
    if (z.state === 'windup') this.spasm(m, 1 - clamp(z.timer / def.windup, 0, 1), z);
  }

  /** Rocks from foot to foot under her own weight, and lets her fat follow a moment later. */
  private waddle(z: Zombie, view: ZombieView, dt: number): void {
    const { model: m, stride, swing } = view, going = z.state === 'chase' ? 1 : 0, side = Math.sin(stride);
    m.root.rotation.z = side * 0.085 * going;
    m.torso.rotation.z = -side * 0.06 * going + Math.sin(this.time * 0.9 + z.id) * 0.025;
    m.torso.rotation.y = side * 0.1 * going;
    m.head.rotation.z = side * 0.05 * going + Math.sin(this.time * 0.7 + z.id) * 0.08;
    if (!m.sway || dt <= 0) return;
    const shaking = z.state === 'windup' ? 0.03 : 0, t = this.time * 21 + z.id;
    const x = side * 0.02 * going + Math.sin(t) * shaking, y = Math.cos(stride * 2) * 0.018 * going + Math.sin(t * 1.3) * shaking;
    swing.x += ((x - m.sway.x) * 160 - swing.x * 5) * dt;
    swing.y += ((y - m.sway.y) * 160 - swing.y * 5) * dt;
    swing.z += (-m.sway.z * 160 - swing.z * 5) * dt;
    m.sway.addScaledVector(swing, dt).clampLength(0, 0.07);
  }

  private flashHit(view: ZombieView, dt: number): void {
    view.flash = Math.max(0, view.flash - dt * 9);
    view.model.material.emissive.setRGB(view.flash * 0.3, view.flash * 0.16, view.flash * 0.12);
  }

  /** On hands and knees, each hand moving with the opposite knee. The model itself stands upright. */
  private poseCrawler(z: Zombie, view: ZombieView): void {
    const { model: m } = view, flying = z.state === 'thrown', step = view.stride * 3.4 + z.id, amount = z.state === 'chase' ? 1 : 0.2;
    if (view.thrown && !flying) this.effects.stain(z.x, z.z, 0.3 + this.rng() * 0.2);
    view.thrown = flying;
    // Bites by rearing up and dropping on its prey.
    const bite = z.state === 'windup' ? 1 - clamp(z.timer / ZOMBIES.crawler.windup, 0, 1) : 0, twist = Math.sin(step) * 0.1 * amount;
    m.root.position.y = CRAWLING;
    m.root.scale.setScalar(CRAWLER_SCALE);
    m.root.rotation.set(0, z.heading, 0, 'YXZ');
    m.torso.rotation.set(1.22 - bite * 0.6, 0, twist);
    m.head.rotation.set(-0.95 + bite * 0.35, 0, Math.sin(this.time * 3 + z.id * 2) * 0.12);
    m.armL.rotation.set(-1.2 + Math.sin(step) * 0.5 * amount - bite * 0.9, 0, 0.14);
    m.armR.rotation.set(-1.2 - Math.sin(step) * 0.5 * amount - bite * 0.9, 0, -0.14);
    m.legL.rotation.set(-0.25 - Math.sin(step) * 0.45 * amount, 0, 0.12);
    m.legR.rotation.set(-0.25 + Math.sin(step) * 0.45 * amount, 0, -0.12);
    if (m.body) {
      m.body.foreL.rotation.x = m.body.foreR.rotation.x = -0.25;
      m.body.shinL.rotation.x = m.body.shinR.rotation.x = 1.55;
    }
    if (!flying) return;
    // Tumbles through the air with its limbs flung out.
    const k = 1 - clamp(z.timer / BROOD.flight, 0, 1), flail = Math.sin(this.time * 30 + z.id) * 0.5;
    m.root.position.y = lerp(0.9, CRAWLING, k) + 4 * k * (1 - k) * 0.8;
    m.root.rotation.x = (1 - k) * (z.id % 2 ? 5 : -5);
    m.armL.rotation.z = 1.2 + flail; m.armR.rotation.z = -1.2 + flail;
    m.legL.rotation.z = 0.7 - flail; m.legR.rotation.z = -0.7 - flail;
    if (this.rng() < 0.5) this.effects.spray(z.x, m.root.position.y + 0.2, z.z, z.heading, 1, 0x5a0a07, 1.5, Math.PI);
  }

  /** A bloater or matron about to go off: it jerks, swells and lights up from inside. `k` runs from 0 to 1. */
  private spasm(m: ZombieModel, k: number, z: Zombie): void {
    const t = this.time * 38 + z.id, force = 0.35 + k * 0.65;
    // Fits come in waves until they run together.
    const fit = force * lerp(Math.max(0, Math.sin(this.time * 15)), 1, k), jerk = (speed: number, phase: number) => Math.sin(t * speed + phase) * fit;
    m.torso.rotation.set(-0.15 + jerk(1, 0) * 0.24, jerk(0.7, 2) * 0.3, jerk(1.3, 1) * 0.24);
    m.head.rotation.set(-0.35 + jerk(1.4, 3) * 0.5, jerk(1.1, 1) * 0.4, jerk(0.9, 0) * 0.5);
    m.armL.rotation.set(-0.7 + jerk(1.2, 0) * 0.8, 0, 0.8 + jerk(0.8, 2) * 0.5);
    m.armR.rotation.set(-0.7 + jerk(1.1, 4) * 0.8, 0, -0.8 + jerk(0.9, 5) * 0.5);
    m.root.position.x += jerk(1.7, 0) * 0.035; m.root.position.z += jerk(1.5, 2) * 0.035;
    const swell = 1 + k * k * 0.22 + jerk(0.5, 0) * 0.03, glow = k * (0.55 + 0.45 * Math.sin(k * k * 46));
    m.root.scale.set(swell, 1 + (swell - 1) * 0.3, swell);
    if (z.kind === 'matron') m.material.emissive.r += glow * 0.07;
    else { m.material.emissive.g += glow * 0.1; m.material.emissive.r += glow * 0.06; }
  }

  private updateCorpses(dt: number): void {
    this.corpses = this.corpses.filter((c) => {
      c.age += dt;
      const lasts = c.crawler ? CRAWLER_CORPSE_SECONDS : CORPSE_SECONDS;
      if (c.age > lasts) { this.discard(c.model); return false; }
      const { root } = c.model, fall = Math.min(1, c.age * 3.2), slow = Math.exp(-4 * dt);
      root.position.x += c.vx * dt; root.position.z += c.vz * dt;
      c.vx *= slow; c.vz *= slow;
      root.rotation.y += c.spin * dt * (1 - fall);
      root.rotation.order = 'YXZ';
      // Sink into the street before disappearing.
      const sunk = Math.max(0, c.age - lasts + 2) * 0.35;
      if (c.crawler) {
        // Flipped on its back, legs in the air.
        root.rotation.z = fall * Math.PI * 0.86;
        root.position.y = lerp(CRAWLING, 0.34, fall) + Math.sin(fall * Math.PI) * 0.3 - sunk;
        return true;
      }
      root.rotation.x = -(fall * fall) * (Math.PI / 2);
      root.position.y = fall * 0.17 - sunk;
      return true;
    });
  }

  private discard(model: ZombieModel): void {
    this.dynamic.remove(model.root);
    model.material.dispose();
    model.body?.dispose();
  }

  private updatePickups(): void {
    const present = new Set<number>();
    for (const p of this.world.pickups) {
      present.add(p.id);
      let group = this.pickups.get(p.id);
      if (!group) {
        group = this.makePickup(p);
        this.pickups.set(p.id, group);
        this.dynamic.add(group);
      }
      const spinner = group.children[0];
      spinner.position.y = 0.85 + Math.sin(this.time * 2.4 + p.id) * 0.1;
      spinner.rotation.y = this.time * 1.5 + p.id;
      // Dropped items blink before they vanish.
      group.visible = p.life > 6 || Math.sin(this.time * 14) > -0.3;
    }
    for (const [id, group] of this.pickups) {
      if (present.has(id)) continue;
      this.dynamic.remove(group);
      this.pickups.delete(id);
    }
  }

  private makePickup(p: Pickup): THREE.Group {
    const group = new THREE.Group(), weapon = 'weapon' in p.kind;
    const color = 'weapon' in p.kind ? 0xffb43c : { medkit: 0xff5a4e, armor: 0x5aa8ff, ammo: 0xd8e05a }[p.kind.item];
    const model = 'weapon' in p.kind ? makeWeapon(p.kind.weapon).root : makeItem(p.kind.item);
    model.scale.setScalar(weapon ? 1.7 : 1);
    if (weapon) model.rotation.z = 0.25;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.74, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    ring.position.y = 0.04;
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(1.5, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: softDisc(), color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    halo.position.y = 0.035;
    group.add(model, halo, ring);
    if ('weapon' in p.kind) {
      const label = textPlane(WEAPONS[p.kind.weapon].name, 0.55, '#ffd48a');
      label.position.set(0, 2, 0);
      label.rotation.x = -rad(CAMERA.pitch);
      group.add(label);
    } else if (p.kind.item === 'armor') {
      const label = textPlane(ITEMS.armor.name, 0.42, '#a8d0ff');
      label.position.set(0, 1.9, 0);
      label.rotation.x = -rad(CAMERA.pitch);
      group.add(label);
    }
    group.position.set(p.x, 0, p.z);
    return group;
  }

  private updateCamera(dt: number): void {
    const p = this.world.player, ahead = p.dead ? 0 : CAMERA.lookAhead, ease = 1 - Math.exp(-5 * dt);
    this.focus.x += (p.x + Math.sin(p.heading) * ahead - this.focus.x) * ease;
    this.focus.z += (p.z + Math.cos(p.heading) * ahead - this.focus.z) * ease;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const jolt = this.shake ** 1.5 * 1.6;
    const jx = Math.sin(this.time * 71) * jolt, jy = Math.sin(this.time * 93 + 1) * jolt;
    // Narrow windows pull back, so the sides of the street stay in view.
    const dist = CAMERA.distance * clamp(1.6 / this.camera.aspect, 1, 1.5);
    const pitch = rad(CAMERA.pitch);
    this.camera.position.set(this.focus.x + jx, Math.sin(pitch) * dist + jy, this.focus.z + Math.cos(pitch) * dist);
    this.camera.lookAt(this.focus.x + jx, 1, this.focus.z);
    this.moon.position.set(this.focus.x - 14, 30, this.focus.z + 15);
    this.moon.target.position.set(this.focus.x, 0, this.focus.z);
  }

  /** Makes a building see-through while it hides the player or a nearby zombie. */
  private fadeBuildings(dt: number): void {
    const p = this.world.player, slope = 1 / Math.tan(rad(CAMERA.pitch));
    const near = this.world.zombies.filter((z) => Math.hypot(z.x - p.x, z.z - p.z) < 9);
    for (const b of this.buildings) {
      const { def, material, group } = b, reach = def.h * slope;
      const hides = (o: { x: number; z: number }) => o.x > def.x0 - 1 && o.x < def.x1 + 1 && o.z < def.z0 + 0.5 && o.z > def.z0 - reach - 0.5;
      const target = hides(p) || near.some(hides) ? 0.16 : 1;
      material.opacity += (target - material.opacity) * (1 - Math.exp(-9 * dt));
      const solid = material.opacity > 0.985;
      if (material.transparent === solid) { material.transparent = !solid; material.depthWrite = solid; material.needsUpdate = true; }
      // Signs and lit windows use shared materials, so they are simply hidden.
      for (const c of group.children) if ((c as THREE.Mesh).material !== material) c.visible = solid;
    }
  }
}

/** The knee folds while its leg swings forward. */
const kneeBend = (stride: number, amount: number) => 0.12 + Math.max(0, -Math.cos(stride)) * 0.85 * amount;

/** Damp air lit up under a street lamp: a cone that fades as it falls. */
function lampHaze(): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.18, 2.6, 4.8, 28, 6, true).translate(0, -2.4, 0), p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill((1 + p.getY(i) / 4.8) ** 1.6, i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x5a3c1e, vertexColors: true, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
}

glow.toneMapped = false;
