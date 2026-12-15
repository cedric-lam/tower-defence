import { describe, expect, it } from "vitest";
import type { EnemyTypeId } from "../../src/game/enemies";
import { Game } from "../../src/game/game";
import type { TowerTypeId } from "../../src/game/towers";
import {
  SUGGESTED_BUDGETS,
  SUGGESTED_PLAN,
  build,
  lcg,
  playGame,
  randomShoppingList,
  upgrade,
  type Buy,
  type GameReport,
} from "./sim";

/**
 * Balance checks. They play real games with the real rules, headlessly, using fixed shopping lists
 * and seeded random ones. If you retune a number and one of these fails, the balance has moved:
 * check the game is still fun before changing a threshold.
 */

const arrowOrIce = (roll: number): TowerTypeId => (roll < 0.25 ? "ice" : "arrow");
const cannonOnly = (): TowerTypeId => "cannon";
const mixed = (roll: number): TowerTypeId => (roll < 0.45 ? "cannon" : roll < 0.8 ? "arrow" : "ice");

/** Wave in which the game ended badly, or 11 if the player survived it. Higher is better for the player. */
const survivedTo = (report: GameReport): number => (report.won ? 11 : (report.lostAtWave ?? 11));

const randomLists = (seed: number, count: number, pick: (roll: number) => TowerTypeId): Buy[][] => {
  const rand = lcg(seed);
  return Array.from({ length: count }, () => randomShoppingList(rand, pick));
};

/** Equal-cost test arena: one group walks past the towers. Enemies are given huge HP so none die. */
function damageOnGroup(towers: [TowerTypeId, number, number][], type: EnemyTypeId, count: number, gap: number): number {
  const game = new Game();
  game.money = 9999;
  for (const [tower, col, row] of towers) game.placeTower(tower, col, row);
  let spawned = 0;
  let time = 0;
  while ((spawned < count || game.enemies.length > 0) && time < 120) {
    if (spawned < count && time >= spawned * gap - 1e-9) {
      game.spawnEnemy(type);
      const enemy = game.enemies[game.enemies.length - 1];
      enemy.hp = 5000;
      spawned++;
    }
    game.update(1 / 60);
    time += 1 / 60;
  }
  return game.damageDealt.arrow + game.damageDealt.ice + game.damageDealt.cannon;
}

function leaksFromGroup(towers: [TowerTypeId, number, number][], type: EnemyTypeId, count: number, gap: number): number {
  const game = new Game();
  game.money = 9999;
  for (const [tower, col, row] of towers) game.placeTower(tower, col, row);
  let spawned = 0;
  let time = 0;
  while ((spawned < count || game.enemies.length > 0) && time < 120) {
    if (spawned < count && time >= spawned * gap - 1e-9) {
      game.spawnEnemy(type);
      spawned++;
    }
    game.update(1 / 60);
    time += 1 / 60;
  }
  return 10 - game.baseHp;
}

describe("cannon earns its place (same money, one group)", () => {
  const cannon: [TowerTypeId, number, number][] = [["cannon", 4, 2]];
  const twoArrows: [TowerTypeId, number, number][] = [["arrow", 4, 2], ["arrow", 3, 2]];

  it("deals at least 1.8x the damage of two arrows on a clump of infantry", () => {
    const c = damageOnGroup(cannon, "infantry", 10, 0.25);
    const a = damageOnGroup(twoArrows, "infantry", 10, 0.25);
    expect(c / a).toBeGreaterThan(1.8);
  });

  it("deals at least 2x the damage of two arrows on a clump of heavy enemies", () => {
    const c = damageOnGroup(cannon, "heavy", 6, 0.3);
    const a = damageOnGroup(twoArrows, "heavy", 6, 0.3);
    expect(c / a).toBeGreaterThan(2);
  });

  it("is worse than two arrows against a lone enemy, so arrows keep their job", () => {
    expect(damageOnGroup(cannon, "heavy", 1, 0).valueOf()).toBeLessThan(damageOnGroup(twoArrows, "heavy", 1, 0));
    expect(damageOnGroup(cannon, "infantry", 1, 0)).toBeLessThan(damageOnGroup(twoArrows, "infantry", 1, 0));
  });
});

describe("fast enemies punish cannons", () => {
  it("get past 2 cannons (7 leaks of 8) but not past 4 arrows, for the same $200", () => {
    const twoCannons: [TowerTypeId, number, number][] = [["cannon", 4, 2], ["cannon", 3, 4]];
    const fourArrows: [TowerTypeId, number, number][] = [["arrow", 4, 2], ["arrow", 3, 4], ["arrow", 5, 2], ["arrow", 3, 5]];
    expect(leaksFromGroup(twoCannons, "fast", 8, 0.5)).toBeGreaterThanOrEqual(5);
    expect(leaksFromGroup(fourArrows, "fast", 8, 0.5)).toBe(0);
  });

  it("beat every cannon-only layout: none survives wave 7 with more than 3 base HP", () => {
    const handBuilt: Buy[][] = [
      [build("cannon", 4, 2), build("cannon", 3, 4), build("cannon", 5, 2), build("cannon", 3, 5), build("cannon", 3, 2),
        build("cannon", 6, 2), build("cannon", 2, 4), build("cannon", 7, 2), upgrade(4, 2), upgrade(3, 4), upgrade(5, 2),
        upgrade(3, 5), upgrade(3, 2), upgrade(6, 2), upgrade(2, 4), upgrade(7, 2)],
      [build("cannon", 4, 2), build("cannon", 3, 4), upgrade(4, 2), upgrade(3, 4), build("cannon", 3, 2), build("cannon", 5, 2),
        upgrade(3, 2), upgrade(5, 2), upgrade(4, 2), upgrade(3, 4), build("cannon", 3, 5), build("cannon", 6, 2)],
    ];
    const layouts = [...handBuilt, ...randomLists(2024, 30, cannonOnly)];
    const reports = layouts.map((list) => playGame(list));
    for (const report of reports) {
      expect(report.won && report.baseHp > 3).toBe(false);
    }
    const deadByWave7 = reports.filter((r) => survivedTo(r) <= 7).length;
    expect(deadByWave7 / reports.length).toBeGreaterThanOrEqual(0.9);
  });
});

describe("arrow + ice alone cannot clear the middle waves", () => {
  it("loses before wave 8 in every hand-built and random arrow+ice layout", () => {
    const handBuilt: Buy[][] = [
      [build("arrow", 4, 2), build("arrow", 3, 4), build("ice", 6, 2), build("arrow", 3, 2), build("arrow", 5, 2),
        build("ice", 3, 5), build("arrow", 2, 4), build("arrow", 7, 2), upgrade(4, 2), upgrade(3, 4), upgrade(3, 2),
        upgrade(5, 2), upgrade(2, 4), upgrade(7, 2), upgrade(4, 2), upgrade(3, 4), upgrade(3, 2), upgrade(5, 2)],
      [build("arrow", 4, 2), build("arrow", 3, 4), build("arrow", 3, 2), upgrade(4, 2), upgrade(3, 4), upgrade(3, 2),
        upgrade(4, 2), upgrade(3, 4), upgrade(3, 2), build("ice", 6, 2), build("arrow", 5, 2), build("arrow", 2, 4),
        upgrade(5, 2), upgrade(2, 4), upgrade(5, 2), upgrade(2, 4)],
    ];
    const layouts = [...handBuilt, ...randomLists(77, 40, arrowOrIce)];
    for (const [index, list] of layouts.entries()) {
      const report = playGame(list);
      expect(report.won, `layout ${index}`).toBe(false);
      expect(survivedTo(report), `layout ${index}`).toBeLessThanOrEqual(7);
    }
  });

  it("still loses with uneven frame times", () => {
    for (const [index, list] of randomLists(5, 12, arrowOrIce).entries()) {
      const report = playGame(list, { jitter: true, seed: index + 1 });
      expect(survivedTo(report), `layout ${index}`).toBeLessThanOrEqual(7);
    }
  });
});

describe("cannon contributes in grouped and heavy waves", () => {
  it("deals most of the damage in the heavy waves of the suggested plan", () => {
    const report = playGame(SUGGESTED_PLAN);
    for (const wave of [4, 6, 7, 8, 9, 10]) {
      const { arrow, ice, cannon } = report.waves[wave - 1].damage;
      const share = cannon / (arrow + ice + cannon);
      expect(share, `wave ${wave}`).toBeGreaterThan(0.5);
    }
  });

  it("already earns a real share on wave 3, its first wave", () => {
    const { arrow, ice, cannon } = playGame(SUGGESTED_PLAN).waves[2].damage;
    expect(cannon).toBeGreaterThan(50);
    expect(cannon / (arrow + ice + cannon)).toBeGreaterThan(0.25);
  });

  it("is needed: without any cannon the same money cannot survive the late waves", () => {
    const noCannon = SUGGESTED_PLAN.map((item) => (item.kind === "build" && item.type === "cannon" ? build("arrow", item.col, item.row) : item));
    const report = playGame(noCannon);
    expect(report.won).toBe(false);
  });
});

describe("the boss is a real fight", () => {
  /** Furthest the boss gets along the path, and whether it was ever killed, while the plan plays. */
  function watchBoss(options: { jitter?: boolean; seed?: number } = {}): { furthest: number; killed: boolean; pathLength: number } {
    let furthest = 0;
    let seen = false;
    let present = false;
    let killed = false;
    let pathLength = 0;
    playGame(SUGGESTED_PLAN, {
      ...options,
      onStep: (game) => {
        pathLength = game.path.length;
        const boss = game.enemies.find((e) => e.type === "boss");
        if (boss) {
          seen = true;
          present = true;
          furthest = Math.max(furthest, boss.distance);
        } else if (present) {
          present = false;
          // It left the map. If it had reached the end it cost the base HP, which we check below.
          killed = furthest < game.path.length - 0.001;
        }
      },
    });
    return { furthest, killed: seen && killed, pathLength };
  }

  it("is killed by the suggested plan, well before it reaches the base", () => {
    const { furthest, killed, pathLength } = watchBoss();
    expect(killed).toBe(true);
    expect(furthest).toBeLessThan(pathLength - 4);
    expect(furthest).toBeGreaterThan(pathLength / 2); // and it is not a pushover either
  });

  it("is killed with uneven frame times too", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { killed, furthest, pathLength } = watchBoss({ jitter: true, seed: seed * 7919 });
      expect(killed, `seed ${seed}`).toBe(true);
      expect(furthest, `seed ${seed}`).toBeLessThan(pathLength - 3);
    }
  });

  it("leaves the base untouched in wave 10, and pays its bounty", () => {
    const report = playGame(SUGGESTED_PLAN);
    expect(report.waves[9].leaks).toBe(0);
    expect(report.baseHp).toBe(10);
  });
});

describe("the suggested plan wins", () => {
  it("wins with a comfortable base HP and the exact budget before every wave", () => {
    const report = playGame(SUGGESTED_PLAN);
    expect(report.won).toBe(true);
    expect(report.baseHp).toBeGreaterThanOrEqual(8);
    expect(report.waves.map((w) => w.moneyBefore)).toEqual([...SUGGESTED_BUDGETS]);
  });

  it("leaks nothing in waves 1 to 9, so the budget is the same every run", () => {
    const report = playGame(SUGGESTED_PLAN);
    for (const wave of report.waves.slice(0, 9)) expect(wave.leaks, `wave ${wave.wave}`).toBe(0);
  });

  it("holds up under 10 different sequences of uneven frame times", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const report = playGame(SUGGESTED_PLAN, { jitter: true, seed: seed * 7919 });
      expect(report.won, `seed ${seed}`).toBe(true);
      expect(report.baseHp, `seed ${seed}`).toBeGreaterThanOrEqual(8);
      expect(report.waves.map((w) => w.moneyBefore), `seed ${seed}`).toEqual([...SUGGESTED_BUDGETS]);
    }
  });

  it("a mix of all three towers can win, so skill matters but is not required to be perfect", () => {
    const lists = randomLists(31, 40, mixed);
    const wins = lists.map((list) => playGame(list)).filter((r) => r.won).length;
    expect(wins).toBeGreaterThanOrEqual(8);
  });
});
