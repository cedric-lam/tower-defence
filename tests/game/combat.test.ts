import { describe, expect, it } from "vitest";
import { ENEMY_MAX_HP, ENEMY_SPEED } from "../../src/game/config";
import { Game, isSlowed } from "../../src/game/game";
import { TOWER_SPECS } from "../../src/game/towers";
import { DT, spawnAt, step, stepUntil } from "./helpers";

// Path tiles in row 1 are indexed by column: distance d (0..8) is the tile (d, 1).
// A tower at (4, 2) is 1 tile below (4, 1).

describe("targeting", () => {
  it("does not fire at an enemy out of range", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const enemy = spawnAt(game, 0); // tile (0, 1) is 4.1 tiles away, range is 2.6
    game.update(DT);
    expect(game.projectiles).toHaveLength(0);
    expect(enemy.hp).toBe(ENEMY_MAX_HP);
  });

  it("fires at the in-range enemy that is furthest along the path", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const behind = spawnAt(game, 4);
    const ahead = spawnAt(game, 4.2);
    game.update(DT);
    expect(game.projectiles).toHaveLength(1);
    expect(game.projectiles[0].targetId).toBe(ahead.id);
    expect(behind.hp).toBe(ENEMY_MAX_HP);
  });

  it("fires no more often than its fire interval", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const enemy = spawnAt(game, 3.5, 1000); // stays in range for the whole second
    step(game, 1);
    const hits = (1000 - enemy.hp) / TOWER_SPECS.arrow.damage;
    expect(hits).toBe(3); // shots at about 0 s, 0.4 s and 0.8 s
  });
});

describe("arrow tower", () => {
  it("deals 2 damage to its target only", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const behind = spawnAt(game, 4);
    const ahead = spawnAt(game, 4.2);
    stepUntil(game, () => ahead.hp < ENEMY_MAX_HP);
    expect(ahead.hp).toBe(ENEMY_MAX_HP - 2);
    expect(behind.hp).toBe(ENEMY_MAX_HP);
  });

  it("deals no damage when its target is gone before the shot lands", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const bystander = spawnAt(game, 4.3);
    spawnAt(game, 4.2); // target is the furthest enemy, which is the bystander
    game.update(DT);
    expect(game.projectiles).toHaveLength(1);

    game.enemies = []; // the target disappears
    game.update(DT);
    expect(game.projectiles).toHaveLength(0);
    expect(bystander.hp).toBe(ENEMY_MAX_HP);
    expect(game.money).toBe(150);
  });
});

describe("ice tower", () => {
  it("deals 1 damage and slows the enemy it hits", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2);
    const enemy = spawnAt(game, 4);
    expect(isSlowed(enemy)).toBe(false);

    stepUntil(game, () => enemy.hp < ENEMY_MAX_HP);
    expect(enemy.hp).toBe(ENEMY_MAX_HP - 1);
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
    const walked = enemy.distance - before;
    expect(walked).toBeCloseTo(ENEMY_SPEED * 0.5 * 0.5, 2);
  });

  it("wears off after 2 seconds, then the enemy moves at full speed", () => {
    const game = new Game();
    const enemy = spawnAt(game, 0);
    enemy.slowRemaining = 2;
    enemy.slowMultiplier = 0.5;

    step(game, 2);
    // Within one frame of the 2 s mark: 2 s at half speed is 1.5 tiles.
    expect(enemy.distance).toBeCloseTo(2 * ENEMY_SPEED * 0.5, 1);

    step(game, 0.1); // clear the boundary, so float rounding cannot matter
    expect(isSlowed(enemy)).toBe(false);

    const before = enemy.distance;
    step(game, 1);
    expect(enemy.distance - before).toBeCloseTo(ENEMY_SPEED, 2);
  });

  it("does not stack: two ice hits still mean half speed, with the timer refreshed", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2);
    game.placeTower("ice", 5, 2);
    const enemy = spawnAt(game, 4.5, 1000);

    stepUntil(game, () => enemy.hp <= 1000 - 2); // both ice towers have hit
    expect(enemy.slowMultiplier).toBe(0.5);
    expect(enemy.slowRemaining).toBeGreaterThan(1.8);

    const before = enemy.distance;
    game.update(DT);
    expect(enemy.distance - before).toBeCloseTo((ENEMY_SPEED * 0.5) / 60, 5);
  });

  it("slows the doubled time an enemy spends on the path", () => {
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
  it("deals full damage to every enemy inside the splash radius, and none outside", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    const near = spawnAt(game, 4);
    const target = spawnAt(game, 4.5); // furthest in range, so it is the target
    const far = spawnAt(game, 7); // 3.2 tiles from the tower (range 3), and far from the splash
    stepUntil(game, () => target.hp < ENEMY_MAX_HP);

    expect(target.hp).toBe(ENEMY_MAX_HP - 6);
    expect(near.hp).toBe(ENEMY_MAX_HP - 6);
    expect(far.hp).toBe(ENEMY_MAX_HP);
  });

  it("damages enemies up to the splash radius and not beyond it", () => {
    const game = new Game();
    const radius = TOWER_SPECS.cannon.splashRadius ?? 0;
    game.placeTower("cannon", 4, 2);
    const inside = spawnAt(game, 4.5 - (radius - 0.05));
    const outside = spawnAt(game, 4.5 - (radius + 0.3));
    const target = spawnAt(game, 4.5);
    stepUntil(game, () => target.hp < ENEMY_MAX_HP);

    expect(inside.hp).toBe(ENEMY_MAX_HP - 6);
    expect(outside.hp).toBe(ENEMY_MAX_HP);
  });

  it("still explodes at the target's last position when the target has gone", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    const bystander = spawnAt(game, 4);
    const target = spawnAt(game, 4.5);
    game.update(DT);
    expect(game.projectiles).toHaveLength(1);

    game.enemies = game.enemies.filter((e) => e.id !== target.id); // target dies elsewhere
    stepUntil(game, () => game.projectiles.length === 0);
    expect(bystander.hp).toBe(ENEMY_MAX_HP - 6);
  });

  it("flies slower than an arrow", () => {
    expect(TOWER_SPECS.cannon.projectileSpeed).toBeLessThan(TOWER_SPECS.arrow.projectileSpeed);
    expect(TOWER_SPECS.cannon.fireInterval).toBeGreaterThan(TOWER_SPECS.arrow.fireInterval);
  });
});
