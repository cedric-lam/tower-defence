import { describe, expect, it } from "vitest";
import { Game } from "../../src/game/game";
import {
  MAX_TOWER_LEVEL,
  TOWER_SPECS,
  buildCost,
  sellValue,
  towerStats,
  upgradeCost,
  type TowerTypeId,
} from "../../src/game/towers";
import { freeze, spawnAt, stepUntil } from "./helpers";

const TYPES: TowerTypeId[] = ["arrow", "ice", "cannon"];

describe("upgrade prices", () => {
  it("are fixed per type: arrow 40/70, ice 50/70, cannon 80/120", () => {
    expect([upgradeCost("arrow", 1), upgradeCost("arrow", 2)]).toEqual([40, 70]);
    expect([upgradeCost("ice", 1), upgradeCost("ice", 2)]).toEqual([50, 70]);
    expect([upgradeCost("cannon", 1), upgradeCost("cannon", 2)]).toEqual([80, 120]);
  });

  it("stop at level 3", () => {
    expect(MAX_TOWER_LEVEL).toBe(3);
    for (const type of TYPES) {
      expect(TOWER_SPECS[type].levels).toHaveLength(3);
      expect(upgradeCost(type, 3)).toBeNull();
    }
  });

  it("make every tower better at every level", () => {
    for (const type of TYPES) {
      for (let level = 1; level < 3; level++) {
        const now = towerStats(type, level);
        const next = towerStats(type, level + 1);
        expect(next.range, `${type} L${level + 1} range`).toBeGreaterThanOrEqual(now.range);
        expect(next.damage, `${type} L${level + 1} damage`).toBeGreaterThanOrEqual(now.damage);
        expect(next.fireInterval, `${type} L${level + 1} reload`).toBeLessThanOrEqual(now.fireInterval);
        const improved =
          next.range > now.range ||
          next.damage > now.damage ||
          next.fireInterval < now.fireInterval ||
          (next.splashRadius ?? 0) > (now.splashRadius ?? 0) ||
          (next.slowMultiplier ?? 1) < (now.slowMultiplier ?? 1);
        expect(improved, `${type} L${level + 1} is strictly better somewhere`).toBe(true);
      }
    }
  });
});

describe("upgrading a tower", () => {
  it("charges the exact price and raises the level, up to level 3", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    const tower = game.towerAt(4, 2)!;
    expect(tower.level).toBe(1);
    expect(tower.invested).toBe(50);

    const first = game.upgradeTower(4, 2); // -$40
    expect(first.ok && first.cost).toBe(40);
    expect(game.money).toBe(110);
    expect(tower.level).toBe(2);
    expect(tower.invested).toBe(90);

    const second = game.upgradeTower(4, 2); // -$70
    expect(second.ok && second.cost).toBe(70);
    expect(game.money).toBe(40);
    expect(tower.level).toBe(3);
    expect(tower.invested).toBe(160);
  });

  it("refuses a third upgrade as max level and changes nothing", () => {
    const game = new Game();
    game.money = 1000;
    game.placeTower("arrow", 4, 2);
    game.upgradeTower(4, 2);
    game.upgradeTower(4, 2);
    const money = game.money;

    expect(game.upgradeTower(4, 2)).toEqual({ ok: false, reason: "max_level" });
    expect(game.money).toBe(money);
    expect(game.towerAt(4, 2)?.level).toBe(3);
    expect(game.upgradeCostFor(game.towerAt(4, 2)!)).toBeNull();
  });

  it("refuses when money is short, and changes nothing", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2); // $100 left
    game.upgradeTower(4, 2); // -$80 -> $20
    expect(game.money).toBe(20);

    expect(game.upgradeTower(4, 2)).toEqual({ ok: false, reason: "insufficient_funds" }); // needs $120
    expect(game.money).toBe(20);
    expect(game.towerAt(4, 2)?.level).toBe(2);
    expect(game.towerAt(4, 2)?.invested).toBe(180);
  });

  it("accepts an upgrade that spends exactly all the money", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2); // $125
    game.money = 50;
    expect(game.upgradeTower(4, 2).ok).toBe(true);
    expect(game.money).toBe(0);
  });

  it("refuses an empty tile", () => {
    const game = new Game();
    expect(game.upgradeTower(4, 2)).toEqual({ ok: false, reason: "no_tower" });
    expect(game.money).toBe(200);
  });

  it("works while paused", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.setPaused(true);
    expect(game.upgradeTower(4, 2).ok).toBe(true);
  });

  it("changes what the tower fires", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.upgradeTower(4, 2);
    freeze(spawnAt(game, 4, 1000));
    game.update(1 / 60);
    expect(game.projectiles[0].stats).toEqual(towerStats("arrow", 2));
    expect(game.projectiles[0].stats.damage).toBe(4);
  });

  it("lets a shot already in flight keep the stats it was fired with", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const enemy = freeze(spawnAt(game, 4, 1000));
    game.update(1 / 60);
    expect(game.projectiles).toHaveLength(1);

    game.upgradeTower(4, 2); // L2 damage is 4, but this shot was fired at L1
    stepUntil(game, () => enemy.hp < 1000);
    expect(enemy.hp).toBe(1000 - towerStats("arrow", 1).damage);
  });
});

describe("selling a tower", () => {
  it("pays 70% of the build cost, rounded down", () => {
    expect(sellValue(50)).toBe(35);
    expect(sellValue(75)).toBe(52); // 52.5 rounds down
    expect(sellValue(100)).toBe(70);
    expect(sellValue(0)).toBe(0);
  });

  it.each<[TowerTypeId, number]>([
    ["arrow", 35],
    ["ice", 52],
    ["cannon", 70],
  ])("refunds the right amount for a new %s tower: $%i", (type, refund) => {
    const game = new Game();
    game.placeTower(type, 4, 2);
    const before = game.money;
    expect(game.sellValueFor(game.towerAt(4, 2)!)).toBe(refund);

    const result = game.sellTower(4, 2);
    expect(result).toEqual({ ok: true, refund });
    expect(game.money).toBe(before + refund);
  });

  it.each<[TowerTypeId, number, number]>([
    ["arrow", 160, 112],
    ["ice", 195, 136], // 136.5 rounds down
    ["cannon", 300, 210],
  ])("counts upgrades too: a level 3 %s has $%i invested and sells for $%i", (type, invested, refund) => {
    const game = new Game();
    game.money = 1000;
    game.placeTower(type, 4, 2);
    game.upgradeTower(4, 2);
    game.upgradeTower(4, 2);
    const tower = game.towerAt(4, 2)!;
    expect(tower.invested).toBe(invested);
    expect(buildCost(type) + upgradeCost(type, 1)! + upgradeCost(type, 2)!).toBe(invested);

    const before = game.money;
    expect(game.sellTower(4, 2)).toEqual({ ok: true, refund });
    expect(game.money).toBe(before + refund);
  });

  it("removes the tower and frees the tile", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.sellTower(4, 2);
    expect(game.towers).toHaveLength(0);
    expect(game.towerAt(4, 2)).toBeUndefined();
    expect(game.placeTower("cannon", 4, 2).ok).toBe(true);
  });

  it("loses 30% on a round trip: build $50, sell $35", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.sellTower(4, 2);
    expect(game.money).toBe(200 - 50 + 35);
  });

  it("refuses an empty tile", () => {
    const game = new Game();
    expect(game.sellTower(4, 2)).toEqual({ ok: false, reason: "no_tower" });
    expect(game.money).toBe(200);
  });

  it("works while paused and mid-wave, and a shot already in the air still lands", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const enemy = freeze(spawnAt(game, 4, 1000));
    game.update(1 / 60);
    expect(game.projectiles).toHaveLength(1);

    game.setPaused(true);
    expect(game.sellTower(4, 2).ok).toBe(true);
    game.setPaused(false);
    stepUntil(game, () => game.projectiles.length === 0);
    expect(enemy.hp).toBe(1000 - towerStats("arrow", 1).damage);
  });

  it("a sold tower stops firing", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.sellTower(4, 2);
    freeze(spawnAt(game, 4, 1000));
    game.update(1 / 60);
    expect(game.projectiles).toHaveLength(0);
  });
});
