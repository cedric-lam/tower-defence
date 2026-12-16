import { describe, expect, it } from "vitest";
import { ENEMY_SPECS } from "../../src/game/enemies";
import { Game, isSlowed } from "../../src/game/game";
import { towerStats } from "../../src/game/towers";
import { DT, freeze, spawnAt, step, stepUntil } from "./helpers";

// Path tiles in row 1 are indexed by column: distance d (0..8) is the tile (d, 1).
// A tower at (4, 2) is 1 tile below (4, 1).

const INFANTRY = ENEMY_SPECS.infantry;

describe("targeting", () => {
  it("does not fire at an enemy out of range", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const enemy = spawnAt(game, 0); // tile (0, 1) is 4.1 tiles away, range is 2.6
    game.update(DT);
    expect(game.projectiles).toHaveLength(0);
    expect(enemy.hp).toBe(INFANTRY.maxHp);
  });

  it("fires at the in-range enemy that is furthest along the path", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const behind = spawnAt(game, 4);
    const ahead = spawnAt(game, 4.2);
    game.update(DT);
    expect(game.projectiles).toHaveLength(1);
    expect(game.projectiles[0].targetId).toBe(ahead.id);
    expect(behind.hp).toBe(INFANTRY.maxHp);
  });

  it("fires no more often than its fire interval", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const enemy = spawnAt(game, 3.5, 1000); // stays in range for the whole test
    step(game, 1.2);
    const hits = (1000 - enemy.hp) / towerStats("arrow", 1).damage;
    expect(hits).toBe(3); // shots at about 0 s, 0.5 s and 1.0 s
  });
});

describe("arrow tower", () => {
  it("deals its damage to its target only", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const behind = spawnAt(game, 4);
    const ahead = spawnAt(game, 4.2);
    stepUntil(game, () => ahead.hp < INFANTRY.maxHp);
    expect(ahead.hp).toBe(INFANTRY.maxHp - towerStats("arrow", 1).damage);
    expect(behind.hp).toBe(INFANTRY.maxHp);
  });

  it("deals no damage when its target is gone before the shot lands", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const bystander = spawnAt(game, 4.3);
    spawnAt(game, 4.2); // the bystander is further along, so it is the target
    game.update(DT);
    expect(game.projectiles).toHaveLength(1);

    game.enemies = []; // the target disappears
    game.update(DT);
    expect(game.projectiles).toHaveLength(0);
    expect(bystander.hp).toBe(INFANTRY.maxHp);
    expect(game.money).toBe(150);
  });
});

describe("ice tower", () => {
  it("deals 1 damage and slows the enemy it hits", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2);
    const enemy = spawnAt(game, 4);
    expect(isSlowed(enemy)).toBe(false);

    stepUntil(game, () => enemy.hp < INFANTRY.maxHp);
    expect(enemy.hp).toBe(INFANTRY.maxHp - 1);
    expect(isSlowed(enemy)).toBe(true);
    expect(enemy.slowRemaining).toBeGreaterThan(1.9);
    expect(enemy.slowRemaining).toBeLessThanOrEqual(2);
  });

  it("makes the enemy move at half speed while slowed", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2);
    const enemy = spawnAt(game, 4);
    stepUntil(game, () => isSlowed(enemy));

    const before = enemy.distance;
    step(game, 0.5); // too soon for a second ice shot (interval 0.9 s)
    expect(enemy.distance - before).toBeCloseTo(INFANTRY.speed * 0.5 * 0.5, 2);
  });

  it("wears off after its duration, then the enemy moves at full speed", () => {
    const game = new Game();
    const enemy = spawnAt(game, 0);
    enemy.slowRemaining = 2;
    enemy.slowMultiplier = 0.5;

    step(game, 2);
    // Within one frame of the 2 s mark: 2 s at half speed is 1.5 tiles.
    expect(enemy.distance).toBeCloseTo(2 * INFANTRY.speed * 0.5, 1);

    step(game, 0.1); // clear the boundary, so float rounding cannot matter
    expect(isSlowed(enemy)).toBe(false);

    const before = enemy.distance;
    step(game, 1);
    expect(enemy.distance - before).toBeCloseTo(INFANTRY.speed, 2);
  });

  it("does not stack: two ice hits still mean one slow, with the timer refreshed", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2);
    game.placeTower("ice", 5, 2);
    const enemy = spawnAt(game, 4.5, 1000);

    stepUntil(game, () => enemy.hp <= 1000 - 2); // both ice towers have hit
    expect(enemy.slowMultiplier).toBe(0.5);
    expect(enemy.slowRemaining).toBeGreaterThan(1.8);

    const before = enemy.distance;
    game.update(DT);
    expect(enemy.distance - before).toBeCloseTo((INFANTRY.speed * 0.5) / 60, 5);
  });

  it("slows harder and longer after upgrades", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2);
    game.upgradeTower(4, 2); // level 2: 40% speed for 2.5 s
    const enemy = spawnAt(game, 4);
    stepUntil(game, () => isSlowed(enemy));
    expect(enemy.slowMultiplier).toBe(0.4);
    expect(enemy.slowRemaining).toBeGreaterThan(2.4);
  });

  it("makes an enemy take twice as long to cross the path", () => {
    const normal = new Game();
    const slowed = new Game();
    const a = spawnAt(normal, 0);
    const b = spawnAt(slowed, 0);
    b.slowRemaining = 100;
    b.slowMultiplier = 0.5;
    step(normal, 4);
    step(slowed, 4);
    expect(b.distance).toBeCloseTo(a.distance / 2, 2);
  });
});

describe("cannon tower", () => {
  const radius = towerStats("cannon", 1).splashRadius ?? 0;

  it("deals full damage to every enemy inside the splash radius, and none outside", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    const impact = 4.5; // the target stands here when the shell is fired
    const inside = freeze(spawnAt(game, impact - (radius - 0.05)));
    const target = freeze(spawnAt(game, impact));
    const outside = freeze(spawnAt(game, impact - (radius + 0.05)));
    stepUntil(game, () => target.hp < INFANTRY.maxHp);

    const damage = towerStats("cannon", 1).damage;
    expect(target.hp).toBe(INFANTRY.maxHp - damage);
    expect(inside.hp).toBe(INFANTRY.maxHp - damage);
    expect(outside.hp).toBe(INFANTRY.maxHp);
  });

  it("explodes where the target stood when fired, not where it is now", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    const target = freeze(spawnAt(game, 4.5));
    const bystander = freeze(spawnAt(game, 4.0)); // 0.5 from the impact point
    game.update(DT);
    expect(game.projectiles).toHaveLength(1);

    target.distance = 7.5; // the target runs away before the shell lands
    target.position = game.path.positionAt(7.5);
    stepUntil(game, () => game.projectiles.length === 0);

    expect(bystander.hp).toBe(INFANTRY.maxHp - towerStats("cannon", 1).damage);
    expect(target.hp).toBe(INFANTRY.maxHp); // far from the blast
  });

  it("still explodes after its target has been removed", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    const bystander = freeze(spawnAt(game, 4.0));
    const target = freeze(spawnAt(game, 4.5));
    game.update(DT);

    game.enemies = game.enemies.filter((e) => e.id !== target.id); // target dies elsewhere
    stepUntil(game, () => game.projectiles.length === 0);
    expect(bystander.hp).toBe(INFANTRY.maxHp - towerStats("cannon", 1).damage);
  });

  it("is outrun by a fast enemy at long range, but still hits infantry there", () => {
    const hitAtLongRange = (type: "fast" | "infantry"): boolean => {
      const game = new Game();
      game.placeTower("cannon", 4, 2);
      const enemy = spawnAt(game, 6.5, 1000, type); // about 2.7 tiles from the tower
      stepUntil(game, () => game.projectiles.length === 1);
      stepUntil(game, () => game.projectiles.length === 0);
      return enemy.hp < 1000;
    };
    expect(hitAtLongRange("infantry")).toBe(true);
    expect(hitAtLongRange("fast")).toBe(false);
  });

  it("flies slower and reloads slower than an arrow", () => {
    expect(towerStats("cannon", 1).projectileSpeed).toBeLessThan(towerStats("arrow", 1).projectileSpeed);
    expect(towerStats("cannon", 1).fireInterval).toBeGreaterThan(towerStats("arrow", 1).fireInterval);
  });
});

describe("enemy types", () => {
  it("have their own HP, speed and bounty", () => {
    for (const type of ["infantry", "fast", "heavy", "boss", "titan"] as const) {
      const game = new Game();
      const enemy = spawnAt(game, 0, undefined, type);
      expect(enemy.type).toBe(type);
      expect(enemy.maxHp).toBe(ENEMY_SPECS[type].maxHp);
      game.update(DT);
      expect(enemy.distance).toBeCloseTo(ENEMY_SPECS[type].speed * DT, 6);
    }
  });

  it("order as fast > infantry > heavy > boss > titan by speed, and the titan has the most HP", () => {
    expect(ENEMY_SPECS.fast.speed).toBeGreaterThan(ENEMY_SPECS.infantry.speed);
    expect(ENEMY_SPECS.infantry.speed).toBeGreaterThan(ENEMY_SPECS.heavy.speed);
    expect(ENEMY_SPECS.heavy.speed).toBeGreaterThan(ENEMY_SPECS.boss.speed);
    expect(ENEMY_SPECS.boss.speed).toBeGreaterThan(ENEMY_SPECS.titan.speed);
    expect(ENEMY_SPECS.titan.maxHp).toBeGreaterThan(ENEMY_SPECS.boss.maxHp * 4);
    expect(ENEMY_SPECS.heavy.maxHp).toBeGreaterThan(ENEMY_SPECS.infantry.maxHp * 5);
    expect(ENEMY_SPECS.boss.maxHp).toBeGreaterThan(ENEMY_SPECS.heavy.maxHp * 5);
    expect(ENEMY_SPECS.fast.maxHp).toBeGreaterThan(0);
  });

  it("every type except the titan costs exactly 1 HP when it reaches the base", () => {
    for (const type of ["infantry", "fast", "heavy", "boss"] as const) {
      const game = new Game();
      spawnAt(game, game.path.length - 0.01, undefined, type);
      step(game, 0.5);
      expect(game.baseHp, type).toBe(9);
      expect(ENEMY_SPECS[type].baseDamage, type).toBe(1);
    }
  });

  it("the titan costs 5 HP when it reaches the base, and is removed", () => {
    const game = new Game();
    spawnAt(game, game.path.length - 0.01, undefined, "titan");
    step(game, 0.5);
    expect(game.baseHp).toBe(5);
    expect(game.enemies).toHaveLength(0);
    expect(game.kills).toBe(0);
    expect(game.money).toBe(200); // no bounty for an enemy that got in
  });

  it("the titan ends the game when the base has 5 HP or less, and leaves 1 HP at 6", () => {
    const five = new Game();
    five.baseHp = 5;
    spawnAt(five, five.path.length - 0.01, undefined, "titan");
    step(five, 0.5);
    expect(five.baseHp).toBe(0);
    expect(five.status).toBe("lost");

    const six = new Game();
    six.baseHp = 6;
    spawnAt(six, six.path.length - 0.01, undefined, "titan");
    step(six, 0.5);
    expect(six.baseHp).toBe(1);
    expect(six.status).toBe("playing");
  });
});

describe("tower aim (what the cannon barrel follows)", () => {
  it("is null when nothing is in range", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    spawnAt(game, 0); // 4.1 tiles away, range is 3
    game.update(DT);
    expect(game.towerAt(4, 2)?.aim).toBeNull();
  });

  it("is the position of the enemy the tower would shoot, the furthest one in range", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    freeze(spawnAt(game, 4));
    const ahead = freeze(spawnAt(game, 5));
    game.update(DT);
    expect(game.towerAt(4, 2)?.aim).toEqual(ahead.position);
  });

  it("keeps following the target while the tower is still reloading", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    const enemy = spawnAt(game, 3.2, 1000); // moves at full speed along row 1
    game.update(DT); // fires, so it now reloads for 1.9 s
    const first = game.towerAt(4, 2)!.aim!;
    step(game, 0.6);
    expect(game.towerAt(4, 2)!.cooldown).toBeGreaterThan(0);
    const later = game.towerAt(4, 2)!.aim!;
    expect(later.x).toBeGreaterThan(first.x + 0.5); // it moved on, and the aim moved with it
    expect(later).toEqual(enemy.position);
  });

  it("goes back to null when the target leaves range or dies", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    freeze(spawnAt(game, 4.5));
    game.update(DT);
    expect(game.towerAt(4, 2)?.aim).not.toBeNull();
    game.enemies = [];
    game.update(DT);
    expect(game.towerAt(4, 2)?.aim).toBeNull();
  });

  it("does not change what the tower does: same shots with or without watching aim", () => {
    const run = (): number => {
      const game = new Game();
      game.placeTower("arrow", 4, 2);
      const enemy = spawnAt(game, 3.5, 1000);
      step(game, 1.2);
      return enemy.hp;
    };
    expect(run()).toBe(run());
    expect(run()).toBe(1000 - 3 * 3);
  });
});
