import { describe, expect, it } from "vitest";
import { baseDamageStep } from "../../src/game/base-condition";
import {
  BASE_MAX_HP,
  BASE_UPGRADED_MAX_HP,
  BASE_UPGRADE_AFTER_WAVE,
  WAVE_CLEAR_BONUS,
} from "../../src/game/config";
import { Game } from "../../src/game/game";
import { repairPrice } from "../../src/game/repair";
import { DT, spawnAt, step } from "./helpers";

/** Start the next wave and remove every enemy as it appears, so the wave runs out and ends. */
function clearWave(game: Game): void {
  game.startWave();
  let guard = 0;
  while (game.waveActive && guard++ < 60 * 300) {
    game.update(DT);
    game.enemies = [];
  }
}

/** A game that has just finished wave `n - 1`, ready to run wave `n`. */
function atWave(n: number, baseHp?: number): Game {
  const game = new Game();
  game.wave = n - 1;
  if (baseHp !== undefined) game.baseHp = baseHp;
  return game;
}

/** A game that has cleared wave 10 with `hpBefore` base HP, so it has the upgrade. */
function upgraded(hpBefore = 10): Game {
  const game = atWave(BASE_UPGRADE_AFTER_WAVE, hpBefore);
  clearWave(game);
  return game;
}

describe("the base upgrade after wave 10", () => {
  it("starts at 10 / 10, and the upgrade is 10 more HP at the top", () => {
    const game = new Game();
    expect([game.baseHp, game.baseMaxHp]).toEqual([10, 10]);
    expect(BASE_MAX_HP).toBe(10);
    expect(BASE_UPGRADED_MAX_HP).toBe(20);
    expect(BASE_UPGRADE_AFTER_WAVE).toBe(10);
  });

  it("raises the maximum to 20 and the current HP by 10 when wave 10 is cleared: 7 / 10 becomes 17 / 20", () => {
    const game = atWave(10, 7);
    game.startWave();
    expect([game.baseHp, game.baseMaxHp]).toEqual([7, 10]); // nothing yet, the wave is running
    let guard = 0;
    while (game.waveActive && guard++ < 60 * 300) {
      game.update(DT);
      game.enemies = [];
    }
    expect([game.baseHp, game.baseMaxHp]).toEqual([17, 20]);
  });

  it("turns a full 10 / 10 into 20 / 20", () => {
    const game = upgraded(10);
    expect([game.baseHp, game.baseMaxHp]).toEqual([20, 20]);
  });

  it("counts HP lost during wave 10 first: 3 leaks make 7 / 10, then 17 / 20", () => {
    const game = atWave(10);
    game.startWave();
    game.baseHp = 7; // three enemies got through while the wave ran
    let guard = 0;
    while (game.waveActive && guard++ < 60 * 300) {
      game.update(DT);
      game.enemies = [];
    }
    expect([game.baseHp, game.baseMaxHp]).toEqual([17, 20]);
  });

  it("gives the same +10 whatever the HP was, down to 1: 1 / 10 becomes 11 / 20", () => {
    for (const before of [1, 2, 5, 9, 10]) {
      const game = upgraded(before);
      expect(game.baseHp, `from ${before}`).toBe(before + 10);
      expect(game.baseMaxHp).toBe(20);
    }
  });

  it("still pays the $50 clear bonus on that wave", () => {
    const game = atWave(10);
    game.money = 0;
    clearWave(game);
    expect(game.money).toBe(WAVE_CLEAR_BONUS);
    expect(game.wavesCleared).toBe(1);
  });

  it("happens only when wave 10 ends: not on wave 9, and not while wave 10 is still running", () => {
    const nine = atWave(9);
    clearWave(nine);
    expect([nine.baseHp, nine.baseMaxHp]).toEqual([10, 10]);

    const ten = atWave(10);
    ten.startWave();
    step(ten, 5);
    ten.enemies = [];
    expect(ten.baseMaxHp).toBe(10);
  });

  it("happens only once: clearing wave 11 and later waves adds nothing", () => {
    const game = upgraded(10);
    game.baseHp = 12;
    clearWave(game); // wave 11
    expect([game.baseHp, game.baseMaxHp]).toEqual([12, 20]);
    clearWave(game); // wave 12
    expect([game.baseHp, game.baseMaxHp]).toEqual([12, 20]);
  });

  it("does not happen when the base falls in wave 10", () => {
    const game = atWave(10, 1);
    game.startWave();
    game.spawnEnemy(); // a test enemy walks in and takes the last HP
    spawnAt(game, game.path.length - 0.01);
    step(game, 0.5);
    expect(game.status).toBe("lost");
    expect([game.baseHp, game.baseMaxHp]).toEqual([0, 10]);
  });

  it("is undone by Reset: 10 / 10 again, and the first repair price again", () => {
    const game = upgraded(10);
    game.baseHp = 12;
    game.money = 500;
    game.repairBase();
    game.reset();
    expect([game.baseHp, game.baseMaxHp]).toEqual([10, 10]);
    expect(game.repairCost).toBe(20);
  });

  it("does not change what a leak costs: the Titan takes 5 of 20, and 5 of 10 before the upgrade", () => {
    const before = new Game();
    spawnAt(before, before.path.length - 0.01, undefined, "titan");
    step(before, 0.5);
    expect([before.baseHp, before.baseMaxHp]).toEqual([5, 10]);

    const after = upgraded(10);
    spawnAt(after, after.path.length - 0.01, undefined, "titan");
    step(after, 0.5);
    expect([after.baseHp, after.baseMaxHp]).toEqual([15, 20]);
    expect(after.status).toBe("playing");
  });

  it("does not make the base immortal: 5 HP of 20 is still lost to one Titan", () => {
    const game = upgraded(10);
    game.baseHp = 5;
    spawnAt(game, game.path.length - 0.01, undefined, "titan");
    step(game, 0.5);
    expect(game.status).toBe("lost");
    expect(game.baseHp).toBe(0);
  });
});

describe("repairing with the new maximum", () => {
  it("is refused at full HP before the upgrade (10 / 10) and after it (20 / 20)", () => {
    const before = new Game();
    before.money = 500;
    expect(before.repairBase()).toEqual({ ok: false, reason: "full_hp" });

    const after = upgraded(10);
    after.money = 500;
    expect(after.repairBase()).toEqual({ ok: false, reason: "full_hp" });
    expect(after.money).toBe(500);
  });

  it("works after the upgrade at 10 / 20, which would have been full before it", () => {
    const game = upgraded(10);
    game.baseHp = 10;
    game.money = 500;
    expect(game.checkRepair()).toBeNull();
    expect(game.repairBase()).toEqual({ ok: true, cost: 20, baseHp: 11 });
    expect(game.baseHp).toBe(11);
  });

  it("stops at 20: from 17 / 20 three repairs fill it and the fourth is refused with money untouched", () => {
    const game = upgraded(7);
    expect(game.baseHp).toBe(17);
    game.money = 1000;
    const paid: number[] = [];
    for (let i = 0; i < 3; i++) {
      const result = game.repairBase();
      expect(result.ok).toBe(true);
      if (result.ok) paid.push(result.cost);
    }
    expect(paid).toEqual([20, 30, 40]);
    expect(game.baseHp).toBe(20);
    const money = game.money;
    expect(game.repairBase()).toEqual({ ok: false, reason: "full_hp" });
    expect(game.money).toBe(money);
    expect(game.repairCost).toBe(50);
  });

  it("repairs a base from 1 to 20 in 19 repairs at $20, $30, ... $200, exactly", () => {
    const game = upgraded(10);
    game.baseHp = 1;
    game.money = 10_000;
    let total = 0;
    for (let i = 0; i < 19; i++) {
      const result = game.repairBase();
      expect(result.ok).toBe(true);
      if (result.ok) total += result.cost;
    }
    expect(game.baseHp).toBe(20);
    expect(total).toBe(Array.from({ length: 19 }, (_, i) => repairPrice(i)).reduce((a, b) => a + b, 0));
    expect(total).toBe(2090);
    expect(game.money).toBe(10_000 - 2090);
  });

  it("keeps the escalating price across the upgrade: repairs bought before wave 10 still count", () => {
    const game = atWave(10, 8);
    game.money = 500;
    game.repairBase(); // $20, 9 / 10
    game.repairBase(); // $30, 10 / 10
    expect(game.repairCost).toBe(40);
    clearWave(game);
    expect([game.baseHp, game.baseMaxHp]).toEqual([20, 20]);
    expect(game.repairCost).toBe(40);
    game.baseHp = 15;
    expect(game.repairBase()).toMatchObject({ ok: true, cost: 40 });
  });

  it("undoes a repair of the upgraded base exactly, and brings the price back down", () => {
    const game = upgraded(10);
    game.baseHp = 12;
    game.money = 300;
    game.repairBase();
    game.repairBase();
    expect([game.baseHp, game.money, game.repairCost]).toEqual([14, 250, 40]);
    game.undo();
    expect([game.baseHp, game.money, game.repairCost]).toEqual([13, 280, 30]);
    game.undo();
    expect([game.baseHp, game.money, game.repairCost]).toEqual([12, 300, 20]);
  });
});

describe("the castle's damage steps scale to the current maximum", () => {
  const STEPS = 10;
  const steps = (max: number): number[] => Array.from({ length: max + 1 }, (_, i) => baseDamageStep(max - i, max, STEPS));

  it("with a maximum of 10, each HP lost is one step: 0, 1, 2 ... 10", () => {
    expect(steps(10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("with a maximum of 20, each two HP is one step, whole at 20 and destroyed only at 0", () => {
    const s = steps(20);
    expect(s[0]).toBe(0); // 20 / 20
    expect(s[20]).toBe(10); // 0 / 20
    for (let i = 1; i < 20; i++) {
      expect(s[i], `${20 - i} / 20`).toBeGreaterThanOrEqual(1);
      expect(s[i], `${20 - i} / 20`).toBeLessThanOrEqual(9);
    }
    expect(s).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 10]);
  });

  it("is never pristine below full HP and never destroyed above 0 HP, however close", () => {
    for (const max of [10, 20, 37]) {
      expect(baseDamageStep(max - 1, max, STEPS), `${max - 1} / ${max}`).toBeGreaterThanOrEqual(1);
      expect(baseDamageStep(1, max, STEPS), `1 / ${max}`).toBeLessThanOrEqual(9);
      expect(baseDamageStep(max, max, STEPS)).toBe(0);
      expect(baseDamageStep(0, max, STEPS)).toBe(STEPS);
    }
  });

  it("gets worse as HP falls and better as HP rises, at both maximums", () => {
    for (const max of [10, 20]) {
      const s = steps(max);
      for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThanOrEqual(s[i - 1]);
    }
  });

  it("shows every damage state at both maximums: all of the steps 0 to 10 appear", () => {
    expect(new Set(steps(10)).size).toBe(11);
    expect(new Set(steps(20)).size).toBe(11);
  });

  it("looks the same for the same fraction: 7 / 10 and 14 / 20 are the same step", () => {
    for (const [hp10, hp20] of [[7, 14], [5, 10], [3, 6], [9, 18]]) {
      expect(baseDamageStep(hp10, 10, STEPS)).toBe(baseDamageStep(hp20, 20, STEPS));
    }
  });

  it("the upgrade never makes the castle look worse: +10 HP on the same base is the same step or a better one", () => {
    for (let hp = 1; hp <= 10; hp++) {
      expect(baseDamageStep(hp + 10, 20, STEPS), `${hp} / 10 to ${hp + 10} / 20`).toBeLessThanOrEqual(baseDamageStep(hp, 10, STEPS));
    }
    // 7 / 10 (step 3) becomes 17 / 20 (step 2): visibly better.
    expect(baseDamageStep(7, 10, STEPS)).toBe(3);
    expect(baseDamageStep(17, 20, STEPS)).toBe(2);
  });

  it("repairing a 20 HP base to full goes through the steps in order, and ends pristine", () => {
    const game = upgraded(10);
    game.baseHp = 1;
    game.money = 10_000;
    let last = baseDamageStep(game.baseHp, game.baseMaxHp, STEPS);
    expect(last).toBe(9);
    const seen = new Set([last]);
    for (let guard = 0; game.baseHp < game.baseMaxHp && guard < 40; guard++) {
      game.repairBase();
      const now = baseDamageStep(game.baseHp, game.baseMaxHp, STEPS);
      expect(now).toBeLessThanOrEqual(last); // each repair only removes damage, newest first
      expect(last - now).toBeLessThanOrEqual(1);
      seen.add(now);
      last = now;
    }
    expect(last).toBe(0);
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("with the game: whole at full HP, a ruin at 0, before and after the upgrade", () => {
    const before = new Game();
    expect(baseDamageStep(before.baseHp, before.baseMaxHp, STEPS)).toBe(0);
    before.baseHp = 0;
    expect(baseDamageStep(before.baseHp, before.baseMaxHp, STEPS)).toBe(STEPS);

    const after = upgraded(10);
    expect(baseDamageStep(after.baseHp, after.baseMaxHp, STEPS)).toBe(0);
    after.baseHp = 0;
    expect(baseDamageStep(after.baseHp, after.baseMaxHp, STEPS)).toBe(STEPS);
  });
});
