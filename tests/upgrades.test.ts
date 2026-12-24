import { describe, expect, it } from 'vitest';
import { ICONS } from '../src/assets/icons';
import { LEVEL, type LevelDef } from '../src/data/level';
import { BASE_STATS } from '../src/data/player';
import { OFFER, UPGRADES } from '../src/data/upgrades';
import { WEAPONS, type WeaponId } from '../src/data/weapons';
import { ZOMBIES } from '../src/data/zombies';
import { makeRng } from '../src/sim/math';
import { makeOffer } from '../src/sim/offers';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
const STEP = 1 / 60;
const run = (w: World, input: Partial<PlayerInput>, seconds: number) => {
  for (let t = 0; t < seconds; t += STEP) w.step({ ...NO_INPUT, ...input }, STEP);
};
const upgrade = (id: string) => UPGRADES.find((u) => u.id === id)!;
/** An empty street with some upgrades already taken. */
const withUpgrades = (picks: Record<string, number>, weapon?: WeaponId) => {
  const w = new World(EMPTY);
  if (weapon) w.giveWeapon(weapon);
  for (const [id, n] of Object.entries(picks)) for (let i = 0; i < n; i++) w.progression.take(upgrade(id));
  return w;
};
/** Health a zombie loses to one shot. */
const oneShot = (w: World, kind: 'walker' | 'brute' = 'brute') => {
  const z = w.addZombie(kind, 4, 0, 'idle'), before = z.health;
  w.step({ ...NO_INPUT, aimX: 1, fire: true }, STEP);
  return before - z.health;
};

describe('upgrade data', () => {
  it('gives every upgrade an icon, a limit and something to do', () => {
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
    for (const id of [...UPGRADES.map((u) => u.id), OFFER.filler.id]) expect(ICONS[id], id).toBeTruthy();
    for (const u of UPGRADES) {
      expect(u.maxStacks, u.id).toBeGreaterThan(0);
      expect(!!u.modifiers, u.id).toBe(u.kind === 'stat');
      expect(!!u.effect, u.id).toBe(u.kind === 'performance');
      for (const m of u.modifiers ?? []) expect(m.stat in BASE_STATS, u.id).toBe(true);
      if (u.weapon) expect(u.weapon in WEAPONS, u.id).toBe(true);
    }
  });
});

describe('offers', () => {
  it('follow the rules for 300 long runs', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = makeRng(seed), taken = new Map<string, number>();
      let declined = new Set<string>();
      for (let level = 2; level <= 25; level++) {
        const weapons: WeaponId[] = level < 5 ? ['pistol'] : ['pistol', 'shotgun', 'smg', 'rifle'];
        const cards = makeOffer({ level, stacks: (id) => taken.get(id) ?? 0, weapons, declined }, rng).map((c) => c!);
        expect(new Set(cards).size).toBe(3);
        // Very late, a kind can run out of rare upgrades for a milestone.
        if (level <= 20) expect([cards[0].kind, cards[1].kind]).toEqual(['stat', 'performance']);
        expect(cards.filter((c) => c.weapon).length).toBeLessThanOrEqual(1);
        for (const c of cards) {
          expect(taken.get(c.id) ?? 0).toBeLessThan(c.maxStacks);
          if (c.weapon) expect(weapons).toContain(c.weapon);
          if (level % 5 === 0) expect(c.rarity).not.toBe('common');
          if (level < 6) expect(c.rarity).not.toBe('epic');
        }
        const chosen = cards[Math.floor(rng() * 3)];
        taken.set(chosen.id, (taken.get(chosen.id) ?? 0) + 1);
        declined = new Set(cards.filter((c) => c !== chosen).map((c) => c.id));
      }
    }
  });

  it('fall back to supply drops when nothing is left', () => {
    const cards = makeOffer({ level: 7, stacks: () => 99, weapons: ['pistol'], declined: new Set() }, makeRng(1));
    expect(cards).toEqual([null, null, null]);
  });
});

describe('choosing a card', () => {
  it('deals one offer per level gained and applies the chosen card', () => {
    const w = new World(EMPTY);
    expect(w.openOffer()).toBe(false);
    w.progression.addXp(w.progression.xpNeeded + 200);
    expect(w.progression.pendingChoices).toBe(2);
    expect(w.openOffer()).toBe(true);
    const cards = w.offer!;
    w.openOffer();
    expect(w.offer).toBe(cards);
    w.chooseCard(1);
    expect(w.progression.stacks(cards[1]!.id)).toBe(1);
    w.openOffer();
    for (const c of w.offer!) expect([cards[0], cards[2]]).not.toContain(c);
    w.chooseCard(0);
    expect(w.openOffer()).toBe(false);
  });

  it('heals with Thick Skin and trims health with Glass Cannon', () => {
    const w = new World(EMPTY);
    const pick = (id: string) => { w.progression.pendingChoices = 1; w.offer = [upgrade(id)]; w.chooseCard(0); };
    pick('glass_cannon');
    expect(w.player.health).toBe(70);
    pick('thick_skin');
    expect([w.player.health, w.progression.stats.maxHealth]).toEqual([90, 90]);
    pick('plate_carrier');
    expect(w.player.armor).toBe(25);
  });
});

describe('performance upgrades', () => {
  it('Gunslinger, Big Game Hunter and Last Round raise damage only where they should', () => {
    expect(oneShot(withUpgrades({}))).toBeCloseTo(18);
    expect(oneShot(withUpgrades({ gunslinger: 2 }))).toBeCloseTo(18 * 1.5);
    expect(oneShot(withUpgrades({ gunslinger: 2 }, 'rifle'))).toBeCloseTo(34);
    expect(oneShot(withUpgrades({ big_game_hunter: 1 }))).toBeCloseTo(18 * 1.2);
    expect(oneShot(withUpgrades({ big_game_hunter: 1 }), 'walker')).toBeCloseTo(18);
    const last = withUpgrades({ last_round: 1 });
    last.weapon.mag = 1;
    expect(oneShot(last)).toBeCloseTo(36);
  });

  it('Dead Eye doubles about as many shots as it says', () => {
    const w = withUpgrades({ dead_eye: 4 });
    let doubled = 0;
    for (let i = 0; i < 1000; i++) {
      w.zombies = []; w.weapon.mag = 12; w.player.cooldown = 0;
      if (oneShot(w) > 30) doubled++;
    }
    expect(doubled / 1000).toBeGreaterThan(0.27);
    expect(doubled / 1000).toBeLessThan(0.37);
  });

  it('Buckshot adds pellets', () => {
    const w = withUpgrades({ buckshot: 3 }, 'shotgun');
    w.step({ ...NO_INPUT, fire: true }, STEP);
    const shot = w.drainEvents().find((e) => e.type === 'shot');
    expect(shot?.type === 'shot' && shot.rays.length).toBe(14);
  });

  it('Skewer hits harder with each zombie passed', () => {
    const w = withUpgrades({ skewer: 2 }, 'rifle');
    const line = [3, 5, 7].map((x) => w.addZombie('brute', x, 0, 'idle'));
    w.step({ ...NO_INPUT, aimX: 1, fire: true }, STEP);
    const lost = line.map((z) => 260 - z.health);
    [34, 51, 68].forEach((d, i) => expect(lost[i]).toBeCloseTo(d));
  });

  it('Bullet Hose moves rounds from the reserve on an SMG kill', () => {
    const w = withUpgrades({ bullet_hose: 2 }, 'smg');
    w.weapon.mag = 10;
    w.addZombie('walker', 4, 0, 'idle').health = 1;
    w.step({ ...NO_INPUT, aimX: 1, fire: true }, STEP);
    expect([w.weapon.mag, w.weapon.reserve]).toEqual([17, 120]);
  });

  it('Adrenaline heals on a kill and Field Medic improves medkits', () => {
    const w = withUpgrades({ adrenaline: 3, field_medic: 1 });
    w.player.health = 20;
    w.addZombie('walker', 4, 0, 'idle').health = 1;
    w.step({ ...NO_INPUT, aimX: 1, fire: true }, STEP);
    expect(w.player.health).toBe(23);
    w.addPickup({ item: 'medkit' }, 0, 0);
    run(w, {}, 0.05);
    expect(w.player.health).toBe(83);
  });

  it('Scavenger raises the drop rate', () => {
    const drops = (picks: Record<string, number>) => {
      const w = withUpgrades(picks);
      for (let i = 0; i < 1500; i++) {
        w.addZombie('walker', 4, 0, 'idle').health = 1;
        w.weapon.mag = 12; w.player.cooldown = 0;
        w.step({ ...NO_INPUT, aimX: 1, fire: true }, 1e-4);
      }
      return w.pickups.length;
    };
    expect(drops({ scavenger: 3 }) / drops({})).toBeGreaterThan(1.4);
  });

  it('Hamstring slows a zombie that was hit', () => {
    const walked = (picks: Record<string, number>) => {
      const w = withUpgrades(picks), z = w.addZombie('brute', 12, 0);
      run(w, { aimX: 1, fire: true }, 0.1);
      const from = z.x;
      run(w, { aimX: 1 }, 1);
      return from - z.x;
    };
    expect(walked({ hamstring: 2 }) / walked({})).toBeLessThan(0.8);
  });

  it('Shove pushes zombies back when a reload starts', () => {
    const w = withUpgrades({ shove: 1 });
    w.weapon.mag = 5;
    const z = w.addZombie('walker', 1.2, 0);
    w.step({ ...NO_INPUT, reload: true }, STEP);
    run(w, {}, 0.3);
    expect(z.x).toBeGreaterThan(2);
  });

  it('Incendiary Rounds burn for 30 over 3 seconds', () => {
    const w = withUpgrades({ incendiary: 3 });
    const z = w.addZombie('walker', 8, 0, 'idle');
    const burn = w.progression.effect('burnOnHit')!;
    w['inflictZombie'](z, 'fire', burn.damage / burn.seconds, burn.seconds);
    run(w, {}, 3.2);
    expect(ZOMBIES.walker.health - z.health).toBeCloseTo(30);
    let lit = 0;
    for (let i = 0; i < 500; i++) {
      w.zombies = []; w.weapon.mag = 12; w.player.cooldown = 0;
      oneShot(w);
      if (w.zombies[0].ailing.active.fire) lit++;
    }
    expect(lit / 500).toBeGreaterThan(0.28);
    expect(lit / 500).toBeLessThan(0.45);
  });

  it('Chain Reaction explosions kill, give XP and can set each other off', () => {
    const w = withUpgrades({ chain_reaction: 3 });
    let most = 0;
    for (let i = 0; i < 80; i++) {
      w.zombies = []; w.weapon.mag = 12; w.player.cooldown = 0;
      for (let j = 0; j < 6; j++) w.addZombie('runner', 4 + j * 1.5, 0, 'idle');
      const before = w.kills;
      run(w, { aimX: 1, fire: true }, STEP);
      w.zombies[0].health = 1; w.player.cooldown = 0;
      run(w, { aimX: 1, fire: true }, STEP);
      most = Math.max(most, w.kills - before);
    }
    expect(most).toBeGreaterThanOrEqual(3);
    expect(w.progression.level).toBeGreaterThan(1);
  });

  describe('Cactus', () => {
    /** Lets one zombie land one hit, and returns the health it lost. */
    const thorns = (stacks: number, armor: number, kind: 'walker' | 'brute' = 'brute') => {
      const w = withUpgrades({ cactus: stacks });
      w.player.armor = armor;
      const z = w.addZombie(kind, 1.2, 0), before = z.health;
      for (let t = 0; t < 3 && w.player.health === 100; t += STEP) w.step(NO_INPUT, STEP);
      expect(w.player.health).toBeLessThan(100);
      return { lost: before - z.health, w };
    };

    it('hurts a zombie that hits armor, more with each pick', () => {
      expect(thorns(1, 50).lost).toBe(40);
      expect(thorns(3, 50).lost).toBe(120);
    });

    it('does nothing without armor or without the upgrade', () => {
      expect(thorns(3, 0).lost).toBe(0);
      expect(thorns(0, 50).lost).toBe(0);
    });

    it('works on the hit that breaks the armor, then stops', () => {
      const { lost, w } = thorns(1, 1);
      expect([lost, w.player.armor]).toEqual([40, 0]);
      run(w, {}, 2.5);
      expect(w.player.health).toBeLessThan(75);
      expect(w.zombies[0].health).toBe(220);
    });

    it('kills count, and acid does not set it off', () => {
      const { w } = thorns(2, 50, 'walker');
      expect([w.kills, w.zombies.length, w.progression.xp]).toEqual([1, 0, 10]);
      const z = w.addZombie('brute', 5, 0, 'idle');
      w.player.invulnerable = 0;
      expect(w.damagePlayer(0, { acid: 6 }, true)).toBe(true);
      expect(z.health).toBe(260);
    });
  });

  it('Last Stand saves the player once', () => {
    const w = withUpgrades({ last_stand: 1 });
    w.damagePlayer(500);
    expect([w.player.dead, w.player.health]).toEqual([false, 40]);
    w.damagePlayer(500);
    expect(w.player.health).toBe(40);
    run(w, {}, 3.1);
    w.damagePlayer(500);
    expect(w.player.dead).toBe(true);
  });
});
