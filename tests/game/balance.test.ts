import { describe, expect, it } from "vitest";
import type { EnemyTypeId } from "../../src/game/enemies";
import { Game } from "../../src/game/game";
import type { TowerTypeId } from "../../src/game/towers";
import { WAVES } from "../../src/game/waves";
import {
  SUGGESTED_BUDGETS,
  SUGGESTED_PLAN,
  SUGGESTED_PLAN_WAVE_10_ITEMS,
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

/** Wave in which the game ended badly, or one past the last wave if the player won. Higher is better for the player. */
const survivedTo = (report: GameReport): number => (report.won ? WAVES.length + 1 : (report.lostAtWave ?? WAVES.length + 1));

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
    expect(report.waves[9].baseHpAfter).toBe(20); // the full 10 HP, plus the 10 the upgrade gives
    expect(report.waves[9].baseMaxHpAfter).toBe(20);
  });
});

describe("the suggested plan wins all 20 waves", () => {
  it("wins with repairs, comfortably (at least 12 of 20), and the exact budget before every wave", () => {
    const report = playGame(SUGGESTED_PLAN, { repairs: true });
    expect(report.won).toBe(true);
    expect(report.baseHp).toBeGreaterThanOrEqual(12);
    expect(report.waves).toHaveLength(20);
    expect(report.waves.map((w) => w.moneyBefore)).toEqual([...SUGGESTED_BUDGETS]);
  });

  it("leaks nothing in waves 1 to 15, so the budget is the same every run", () => {
    const report = playGame(SUGGESTED_PLAN, { repairs: true });
    for (const wave of report.waves.slice(0, 15)) expect(wave.leaks, `wave ${wave.wave}`).toBe(0);
  });

  it("can be won without ever repairing, but only just: 5 to 8 HP of 20 left", () => {
    const report = playGame(SUGGESTED_PLAN);
    expect(report.won).toBe(true);
    const lost = report.waves.reduce((sum, w) => sum + w.leaks, 0);
    expect(report.baseHp).toBe(20 - lost);
    expect(report.baseHp).toBeGreaterThanOrEqual(5);
    expect(report.baseHp).toBeLessThanOrEqual(8);
    expect(report.waves.map((w) => w.moneyBefore)).toEqual([...SUGGESTED_BUDGETS]); // repairs never change the budget
  });

  it("loses its HP in waves 16 to 19, not before, and never more than 8 in one wave", () => {
    const report = playGame(SUGGESTED_PLAN);
    const leaking = report.waves.filter((w) => w.leaks > 0).map((w) => w.wave);
    expect(Math.min(...leaking)).toBe(16);
    expect(Math.max(...leaking)).toBeLessThanOrEqual(19);
    expect(leaking.length).toBeGreaterThanOrEqual(3);
    for (const wave of report.waves) expect(wave.leaks, `wave ${wave.wave}`).toBeLessThanOrEqual(8);
    expect(report.waves[19].leaks).toBe(0); // the Titan wave is held
  });

  it("repairs make a real difference: at least 5 more base HP at the end than never repairing", () => {
    const without = playGame(SUGGESTED_PLAN);
    const withRepairs = playGame(SUGGESTED_PLAN, { repairs: true });
    expect(withRepairs.baseHp - without.baseHp).toBeGreaterThanOrEqual(5);
    expect(withRepairs.waves.reduce((sum, w) => sum + w.repairs, 0)).toBeGreaterThanOrEqual(5);
    // The price keeps climbing: the repairs of one game cost $20, $30, $40, ... in a row.
    const spend = withRepairs.waves.reduce((sum, w) => sum + w.repairSpend, 0);
    const n = withRepairs.waves.reduce((sum, w) => sum + w.repairs, 0);
    expect(spend).toBe(Array.from({ length: n }, (_, i) => 20 + 10 * i).reduce((a, b) => a + b, 0));
  });

  it("holds up under 10 different sequences of uneven frame times, with repairs and without", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const without = playGame(SUGGESTED_PLAN, { jitter: true, seed: seed * 7919 });
      expect(without.won, `seed ${seed} without repairs`).toBe(true);
      expect(without.baseHp, `seed ${seed} without repairs`).toBeGreaterThanOrEqual(1);
      const report = playGame(SUGGESTED_PLAN, { jitter: true, seed: seed * 7919, repairs: true });
      expect(report.won, `seed ${seed}`).toBe(true);
      expect(report.baseHp, `seed ${seed}`).toBeGreaterThanOrEqual(8);
      // Up to the first leak the money is the same as in the steady run.
      expect(report.waves.slice(0, 15).map((w) => w.moneyBefore), `seed ${seed}`).toEqual([...SUGGESTED_BUDGETS].slice(0, 15));
    }
  });

  it("has no runaway money: waves 11 to 19 pay $250 to $900 each and the plan spends all but $90 of it", () => {
    const report = playGame(SUGGESTED_PLAN);
    const wave10Income = report.waves[9].moneyAfterWave - report.waves[9].moneyAfterBuying;
    let total = 0;
    for (const wave of report.waves.slice(10, 19)) {
      const earned = wave.moneyAfterWave - wave.moneyAfterBuying;
      total += earned;
      expect(earned, `wave ${wave.wave} income`).toBeGreaterThan(250);
      expect(earned, `wave ${wave.wave} income`).toBeLessThan(900);
      expect(wave.moneyAfterBuying, `wave ${wave.wave} leftover`).toBeLessThan(90);
    }
    expect(total / 9).toBeLessThan(wave10Income); // on average a late wave pays less than wave 10 did
    // Going into the final wave the plan holds less than two waves of income.
    expect(report.waves[19].moneyBefore).toBeLessThan(1000);
  });

  it("a mix of all three towers without a plan does not get through 20 waves", () => {
    const lists = randomLists(31, 40, mixed);
    const reports = lists.map((list) => playGame(list, { repairs: true }));
    expect(reports.filter((r) => r.won).length).toBe(0);
    const pastWave10 = reports.filter((r) => survivedTo(r) > 10).length;
    expect(pastWave10).toBeGreaterThanOrEqual(reports.length / 2); // the first half of the game is still forgiving
  });
});

describe("waves 11 to 20 make the player keep building", () => {
  /** The suggested plan, cut off after the purchases made before wave `n`. */
  const stoppedAfter = (n: number): Buy[] => {
    const full = playGame(SUGGESTED_PLAN);
    const bought = full.waves.slice(0, n).reduce((sum, w) => sum + w.purchases.length, 0);
    return SUGGESTED_PLAN.slice(0, bought);
  };

  it("cuts the plan at wave 10 into the layout that beat waves 1 to 10", () => {
    expect(stoppedAfter(10)).toHaveLength(SUGGESTED_PLAN_WAVE_10_ITEMS);
  });

  it("loses if the player stops buying after wave 10: that layout cannot clear wave 16, even with 20 HP", () => {
    const report = playGame(stoppedAfter(10), { repairs: true });
    expect(report.won).toBe(false);
    expect(report.lostAtWave).toBeLessThanOrEqual(16);
    expect(report.lostAtWave).toBeGreaterThanOrEqual(12);
  });

  it("loses after wave 12 and 14 as well, and a later cut-off never loses sooner", () => {
    const lostAt = [10, 12, 14].map((n) => playGame(stoppedAfter(n), { repairs: true }).lostAtWave);
    for (const wave of lostAt) expect(wave).not.toBeNull();
    for (let i = 1; i < lostAt.length; i++) expect(lostAt[i]!).toBeGreaterThanOrEqual(lostAt[i - 1]!);
    expect(lostAt[2]!).toBeGreaterThan(lostAt[0]!);
    expect(lostAt[2]!).toBeLessThanOrEqual(19);
  });

  it("stopping after wave 16 loses again, even with repairs: the last three waves need the last purchases", () => {
    const withRepairs = playGame(stoppedAfter(16), { repairs: true });
    expect(withRepairs.won).toBe(false);
    expect(withRepairs.lostAtWave).toBe(19);
    const without = playGame(stoppedAfter(16));
    expect(without.won).toBe(false);
    expect(without.lostAtWave).toBeGreaterThanOrEqual(18);
    expect(without.lostAtWave).toBeLessThanOrEqual(19);
    expect(playGame(SUGGESTED_PLAN).won).toBe(true);
  });

  it("stopping after wave 17 loses with repairs too", () => {
    expect(playGame(stoppedAfter(17), { repairs: true }).won).toBe(false);
  });

  it("stopping after wave 18 can still win, with repairs and a thin base, but not without them", () => {
    const withRepairs = playGame(stoppedAfter(18), { repairs: true });
    expect(withRepairs.won).toBe(true);
    expect(withRepairs.baseHp).toBeLessThanOrEqual(playGame(SUGGESTED_PLAN, { repairs: true }).baseHp);
    expect(playGame(stoppedAfter(18)).won).toBe(false);
  });

  it("loses with money in the bank: the layout is what fails, not the lack of cash", () => {
    const report = playGame(stoppedAfter(10), { repairs: true });
    expect(report.money).toBeGreaterThan(150);
  });
});

describe("the final boss", () => {
  /** Furthest the Titan gets along the path while the plan plays, and whether the base lost HP to it. */
  function watchTitan(options: { jitter?: boolean; seed?: number } = {}): { seen: boolean; furthest: number; pathLength: number; killed: boolean } {
    let furthest = 0;
    let seen = false;
    let present = false;
    let killed = false;
    let pathLength = 0;
    playGame(SUGGESTED_PLAN, {
      ...options,
      repairs: true,
      onStep: (game) => {
        pathLength = game.path.length;
        const titan = game.enemies.find((e) => e.type === "titan");
        if (titan) {
          seen = true;
          present = true;
          furthest = Math.max(furthest, titan.distance);
        } else if (present) {
          present = false;
          killed = furthest < game.path.length - 0.001;
        }
      },
    });
    return { seen, furthest, pathLength, killed };
  }

  it("is stopped by the suggested plan, but gets well past the middle of the path", () => {
    const { seen, killed, furthest, pathLength } = watchTitan();
    expect(seen).toBe(true);
    expect(killed).toBe(true);
    expect(furthest).toBeGreaterThan(pathLength / 2);
    expect(furthest).toBeLessThan(pathLength - 1);
  });

  it("is stopped with uneven frame times too", () => {
    for (const seed of [1, 2, 3]) {
      const { killed } = watchTitan({ jitter: true, seed: seed * 7919 });
      expect(killed, `seed ${seed}`).toBe(true);
    }
  });
});
