import { describe, expect, it } from "vitest";
import { BASE_UPGRADED_MAX_HP, MAX_STEP, WAVE_CLEAR_BONUS } from "../../src/game/config";
import { ENEMY_SPECS } from "../../src/game/enemies";
import { Game } from "../../src/game/game";
import { MAX_GROUP_GAP, WAVES, spawnSchedule, type WaveDef } from "../../src/game/waves";
import { DT, playAllWavesPerfectly, step, stepUntil } from "./helpers";

/** Start the next wave and remove every enemy as it appears, so the wave runs its whole schedule and ends. */
function clearWave(game: Game): void {
  game.startWave();
  let guard = 0;
  while (game.waveActive && guard++ < 60 * 200) {
    game.update(DT);
    game.enemies = [];
  }
}

/** Put the Titan almost at the base, in the middle of a running wave. */
function spawnTitan(game: Game): void {
  game.spawnEnemy("titan");
  const titan = game.enemies[game.enemies.length - 1];
  titan.distance = game.path.length - 0.2;
  titan.position = game.path.positionAt(titan.distance);
}

const total = (wave: WaveDef): number => wave.groups.reduce((sum, g) => sum + g.count, 0);
const countOf = (wave: WaveDef, type: string): number =>
  wave.groups.filter((g) => g.type === type).reduce((sum, g) => sum + g.count, 0);

describe("wave composition", () => {
  it("has 20 waves", () => {
    expect(WAVES).toHaveLength(20);
    expect(new Game().totalWaves).toBe(20);
  });

  it("starts with infantry only and introduces fast on wave 3 and heavy on wave 4", () => {
    const firstWaveWith = (type: string): number => WAVES.findIndex((w) => countOf(w, type) > 0) + 1;
    expect(WAVES[0].groups.every((g) => g.type === "infantry")).toBe(true);
    expect(WAVES[1].groups.every((g) => g.type === "infantry")).toBe(true);
    expect(firstWaveWith("fast")).toBe(3);
    expect(firstWaveWith("heavy")).toBe(4);
  });

  it("has exactly two bosses: the boss on wave 10 and the Titan on wave 20", () => {
    const wavesWith = (type: string): number[] => WAVES.map((w, i) => (countOf(w, type) > 0 ? i + 1 : 0)).filter(Boolean);
    expect(wavesWith("boss")).toEqual([10]);
    expect(wavesWith("titan")).toEqual([20]);
    expect(countOf(WAVES[9], "boss")).toBe(1);
    expect(countOf(WAVES[19], "titan")).toBe(1);
  });

  it("gets bigger: wave 10 has far more enemies than wave 1", () => {
    expect(total(WAVES[9])).toBeGreaterThan(total(WAVES[0]) * 8);
  });

  it("keeps waves 1 to 10 exactly as they were: same sizes, normal HP", () => {
    expect(WAVES.slice(0, 10).map(total)).toEqual([5, 7, 14, 15, 36, 21, 51, 28, 64, 67]);
    for (const wave of WAVES.slice(0, 10)) {
      for (const group of wave.groups) expect(group.hpScale ?? 1).toBe(1);
    }
    const wave10 = WAVES[9].groups.map((g) => `${g.type}${g.count}@${g.delay}`);
    expect(wave10).toEqual(["infantry20@0", "heavy14@6", "fast32@14", "boss1@20"]);
  });

  it("spawns in groups: members of a group are at most 0.6 s apart", () => {
    expect(MAX_GROUP_GAP).toBe(0.6);
    for (const [i, wave] of WAVES.entries()) {
      for (const group of wave.groups) {
        if (group.count > 1) expect(group.gap, `wave ${i + 1} ${group.type}`).toBeLessThanOrEqual(MAX_GROUP_GAP);
        expect(group.count).toBeGreaterThan(0);
      }
    }
  });

  it("has a clump of at least 5 from wave 1, so splash always has something to hit", () => {
    for (const [i, wave] of WAVES.entries()) {
      expect(Math.max(...wave.groups.map((g) => g.count)), `wave ${i + 1}`).toBeGreaterThanOrEqual(5);
    }
  });

  it("builds a schedule that is sorted, complete, and the same every time", () => {
    for (const wave of WAVES) {
      const a = spawnSchedule(wave);
      const b = spawnSchedule(wave);
      expect(a).toEqual(b);
      expect(a).toHaveLength(total(wave));
      for (let i = 1; i < a.length; i++) expect(a[i].time).toBeGreaterThanOrEqual(a[i - 1].time);
    }
  });
});

describe("running a wave", () => {
  it("starts wave 1, and refuses to start another while it runs", () => {
    const game = new Game();
    expect(game.canStartWave).toBe(true);
    expect(game.startWave()).toBe(true);
    expect(game.wave).toBe(1);
    expect(game.waveActive).toBe(true);
    expect(game.canStartWave).toBe(false);
    expect(game.startWave()).toBe(false);
    expect(game.wave).toBe(1);
  });

  it("spawns a whole group close together, spaced by the group gap", () => {
    const game = new Game();
    game.startWave(); // wave 1: 5 infantry, 0.25 s apart
    step(game, 1.5);
    expect(game.enemies).toHaveLength(5);

    const distances = game.enemies.map((e) => e.distance).sort((a, b) => b - a);
    const expectedStride = WAVES[0].groups[0].gap * ENEMY_SPECS.infantry.speed;
    for (let i = 1; i < distances.length; i++) {
      expect(distances[i - 1] - distances[i]).toBeCloseTo(expectedStride, 6);
    }
  });

  it("spaces enemies the same however the time is sliced", () => {
    const fine = new Game();
    const coarse = new Game();
    fine.startWave();
    coarse.startWave();
    for (let i = 0; i < 90; i++) fine.update(1 / 60);
    for (let i = 0; i < 9; i++) coarse.update(0.1666667);
    const a = fine.enemies.map((e) => e.distance).sort();
    const b = coarse.enemies.map((e) => e.distance).sort();
    expect(a).toHaveLength(b.length);
    a.forEach((d, i) => expect(d).toBeCloseTo(b[i], 2));
  });

  it("ends when everything has spawned and left the map, and pays the bonus once", () => {
    const game = new Game();
    game.startWave(); // no towers: all 5 enemies reach the base
    stepUntil(game, () => !game.waveActive, 60);

    expect(game.baseHp).toBe(10 - 5);
    expect(game.wavesCleared).toBe(1);
    expect(game.money).toBe(200 + WAVE_CLEAR_BONUS);
    expect(game.canStartWave).toBe(true);

    step(game, 3); // nothing more is paid
    expect(game.money).toBe(250);
  });

  it("does not end while enemies are still to spawn, even if the map is empty", () => {
    const game = new Game();
    game.startWave();
    step(game, 0.05);
    game.enemies = []; // map empty, but 5 spawns are still queued
    game.update(DT);
    expect(game.waveActive).toBe(true);
  });

  it("lets the player start the next wave after one ends", () => {
    const game = new Game();
    game.startWave();
    stepUntil(game, () => !game.waveActive, 60);
    expect(game.startWave()).toBe(true);
    expect(game.wave).toBe(2);
  });

  it("slices a long frame so it plays out like many short ones", () => {
    expect(MAX_STEP).toBeLessThanOrEqual(1 / 30);
    const long = new Game();
    const short = new Game();
    long.startWave();
    short.startWave();
    long.update(1.2); // 1.2 s is between spawns (0.25 s apart), so rounding cannot change the count
    for (let i = 0; i < 72; i++) short.update(1 / 60);
    expect(long.enemies).toHaveLength(5);
    expect(short.enemies).toHaveLength(5);
    const a = long.enemies.map((e) => e.distance).sort();
    const b = short.enemies.map((e) => e.distance).sort();
    a.forEach((d, i) => expect(d).toBeCloseTo(b[i], 2));
  });
});

describe("waves 11 to 20", () => {
  const late = WAVES.slice(10);
  /** Total HP a wave brings, with its HP multipliers, not counting the two bosses. */
  const hpOf = (wave: WaveDef): number =>
    wave.groups
      .filter((g) => g.type !== "boss" && g.type !== "titan")
      .reduce((sum, g) => sum + g.count * ENEMY_SPECS[g.type].maxHp * (g.hpScale ?? 1), 0);
  const biggestGroup = (waves: readonly WaveDef[], type: string): number =>
    Math.max(...waves.flatMap((w) => w.groups.filter((g) => g.type === type).map((g) => g.count)));

  it("make every enemy tougher: an HP multiplier of at least 2.5 in every group, except the Titan's", () => {
    for (const [i, wave] of late.entries()) {
      for (const group of wave.groups) {
        if (group.type === "titan") {
          expect(group.hpScale ?? 1).toBe(1);
        } else {
          expect(group.hpScale ?? 1, `wave ${i + 11} ${group.type}`).toBeGreaterThanOrEqual(2.5);
        }
      }
    }
  });

  it("bring more HP than wave 10 from wave 14 on, and wave 19 more than ten times as much", () => {
    const wave10 = hpOf(WAVES[9]);
    for (const [i, wave] of late.entries()) expect(hpOf(wave), `wave ${i + 11}`).toBeGreaterThan(wave10 * 0.8);
    for (const wave of WAVES.slice(13, 19)) expect(hpOf(wave)).toBeGreaterThan(wave10 * 3);
    expect(hpOf(WAVES[18])).toBeGreaterThan(wave10 * 10);
  });

  it("send larger groups than waves 1 to 10 did: twice as many heavies, half as many again fast", () => {
    expect(biggestGroup(late, "heavy")).toBeGreaterThanOrEqual(biggestGroup(WAVES.slice(0, 10), "heavy") * 2);
    expect(biggestGroup(late, "fast")).toBeGreaterThanOrEqual(biggestGroup(WAVES.slice(0, 10), "fast") * 1.5);
  });

  it("use different mixes: fast swarms, heavy walls and everything at once", () => {
    const kinds = late.map((w) => [...new Set(w.groups.map((g) => g.type))].sort().join("+"));
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(4);
    expect(late.some((w) => w.groups.every((g) => g.type === "heavy" || g.type === "infantry"))).toBe(true);
    expect(late.some((w) => w.groups[0].type === "fast" && w.groups[0].count >= 48)).toBe(true);
  });

  it("spawn enemies with the multiplied HP, rounded to whole HP, and the Titan with its own", () => {
    const game = new Game();
    game.baseHp = 1_000_000;
    game.wave = 10;
    game.startWave();
    step(game, 1);
    const heavy = game.enemies.find((e) => e.type === "heavy");
    expect(heavy?.maxHp).toBe(Math.round(ENEMY_SPECS.heavy.maxHp * 2.9));
    expect(heavy?.hp).toBe(heavy?.maxHp);
    step(game, 6);
    const infantry = game.enemies.find((e) => e.type === "infantry");
    expect(infantry?.maxHp).toBe(Math.round(ENEMY_SPECS.infantry.maxHp * 2.9));

    const finale = new Game();
    finale.baseHp = 1_000_000;
    finale.wave = 19;
    finale.startWave();
    step(finale, 25);
    const titan = finale.enemies.find((e) => e.type === "titan");
    expect(titan?.maxHp).toBe(ENEMY_SPECS.titan.maxHp); // no multiplier on the Titan
    expect(finale.enemies.find((e) => e.type === "heavy")?.maxHp).toBe(Math.round(ENEMY_SPECS.heavy.maxHp * 3.1));
  });

  it("pay the normal $50 bonus when they end with the base standing", () => {
    const game = new Game();
    game.wave = 10;
    game.money = 0;
    clearWave(game);
    expect(game.money).toBe(WAVE_CLEAR_BONUS);
    expect(game.wavesCleared).toBe(1);
  });
});

describe("the Titan", () => {
  it("has far more HP than the boss, moves slower, and costs 5 base HP instead of 1", () => {
    expect(ENEMY_SPECS.boss.maxHp).toBe(2000);
    expect(ENEMY_SPECS.titan.maxHp).toBe(9000);
    expect(ENEMY_SPECS.titan.maxHp).toBeGreaterThanOrEqual(ENEMY_SPECS.boss.maxHp * 4);
    expect(ENEMY_SPECS.titan.speed).toBeLessThan(ENEMY_SPECS.boss.speed);
    expect(ENEMY_SPECS.titan.baseDamage).toBe(5);
    expect(ENEMY_SPECS.boss.baseDamage).toBe(1);
  });

  it("costs half of the starting base and a quarter of the upgraded one", () => {
    expect(ENEMY_SPECS.titan.baseDamage).toBe(new Game().baseMaxHp / 2);
    expect(ENEMY_SPECS.titan.baseDamage).toBe(BASE_UPGRADED_MAX_HP / 4);
  });

  it("is the last thing to arrive in wave 20: it spawns after the first escort has already started", () => {
    const schedule = spawnSchedule(WAVES[19]);
    const titanAt = schedule.find((e) => e.type === "titan")!.time;
    expect(titanAt).toBeGreaterThan(0);
    expect(schedule.filter((e) => e.time < titanAt).length).toBeGreaterThan(30);
  });
});

describe("win and lose", () => {
  it("wins when wave 20 ends with the base standing", () => {
    const game = new Game();
    playAllWavesPerfectly(game);

    expect(game.status).toBe("won");
    expect(game.isOver).toBe(true);
    expect(game.wave).toBe(20);
    expect(game.wavesCleared).toBe(20);
    expect(game.baseHp).toBe(20); // untouched, and upgraded to 20 after wave 10
    expect(game.baseMaxHp).toBe(20);
    expect(game.money).toBe(200 + 20 * WAVE_CLEAR_BONUS);
    expect(game.canStartWave).toBe(false);
  });

  it("does not win when wave 10 ends: the game goes on to wave 11", () => {
    const game = new Game();
    game.wave = 9;
    clearWave(game);
    expect(game.wave).toBe(10);
    expect(game.status).toBe("playing");
    expect(game.canStartWave).toBe(true);
    expect(game.nextWavePreview?.wave).toBe(11);
    expect(game.wavesCleared).toBe(1);
  });

  it("does not win before wave 20 ends", () => {
    const game = new Game();
    game.wave = 19;
    game.startWave();
    expect(game.wave).toBe(20);
    expect(game.status).toBe("playing");
    expect(game.nextWavePreview).toBeNull(); // nothing comes after the final wave
    let guard = 0;
    while (game.waveActive && guard++ < 60 * 200) {
      expect(game.status).toBe("playing"); // still not won while the final wave runs
      game.update(DT);
      game.enemies = [];
    }
    expect(game.status).toBe("won");
  });

  it("is lost, not won, when the base falls during wave 20", () => {
    const game = new Game();
    game.wave = 19;
    game.baseHp = 5;
    game.startWave();
    spawnTitan(game);
    stepUntil(game, () => game.isOver, 200);
    expect(game.status).toBe("lost");
    expect(game.wave).toBe(20);
  });

  it("wins with 1 HP left when wave 20 is survived at 1 HP", () => {
    const game = new Game();
    game.wave = 19;
    game.baseHp = 1;
    clearWave(game);
    expect(game.status).toBe("won");
    expect(game.baseHp).toBe(1);
  });

  it("does not win before wave 10 ends", () => {
    const game = new Game();
    game.startWave();
    stepUntil(game, () => !game.waveActive, 60);
    expect(game.status).toBe("playing");
  });

  it("freezes after a win: no spawning, placing, upgrading, selling or movement", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    playAllWavesPerfectly(game);
    const money = game.money;

    expect(game.startWave()).toBe(false);
    game.spawnEnemy();
    expect(game.enemies).toHaveLength(0);
    expect(game.placeTower("arrow", 5, 2)).toEqual({ ok: false, reason: "game_over" });
    expect(game.upgradeTower(4, 2)).toEqual({ ok: false, reason: "game_over" });
    expect(game.sellTower(4, 2)).toEqual({ ok: false, reason: "game_over" });
    expect(game.money).toBe(money);
    expect(game.towers).toHaveLength(1);
  });

  it("loses when the base reaches 0 HP", () => {
    const game = new Game();
    game.startWave(); // wave 1 leaks 5
    stepUntil(game, () => !game.waveActive, 60);
    expect(game.baseHp).toBe(5);
    expect(game.status).toBe("playing");

    game.startWave(); // wave 2 has 7 more: the base falls
    stepUntil(game, () => game.isOver, 60);
    expect(game.status).toBe("lost");
    expect(game.baseHp).toBe(0);
    expect(game.wave).toBe(2);
  });

  it("pays no wave bonus on the wave that destroys the base", () => {
    const game = new Game();
    game.baseHp = 1;
    game.startWave();
    stepUntil(game, () => game.isOver, 60);
    expect(game.status).toBe("lost");
    expect(game.wavesCleared).toBe(0);
    expect(game.money).toBe(200);
  });

  it("freezes after a loss", () => {
    const game = new Game();
    game.baseHp = 1;
    game.startWave();
    stepUntil(game, () => game.isOver, 60);
    const enemies = game.enemies.map((e) => e.distance);

    step(game, 5);
    expect(game.enemies.map((e) => e.distance)).toEqual(enemies);
    expect(game.startWave()).toBe(false);
    expect(game.placeTower("arrow", 4, 2)).toEqual({ ok: false, reason: "game_over" });
    game.spawnEnemy();
    expect(game.enemies).toHaveLength(enemies.length);
  });

  it("can be played again after reset, from wave 1", () => {
    const game = new Game();
    game.baseHp = 1;
    game.startWave();
    stepUntil(game, () => game.isOver, 60);

    game.reset();
    expect(game.status).toBe("playing");
    expect(game.wave).toBe(0);
    expect(game.wavesCleared).toBe(0);
    expect(game.money).toBe(200);
    expect(game.baseHp).toBe(10);
    expect(game.enemies).toHaveLength(0);
    expect(game.damageDealt).toEqual({ arrow: 0, ice: 0, cannon: 0 });
    expect(game.startWave()).toBe(true);
    expect(game.wave).toBe(1);
  });

  it("keeps the Spawn enemy test button working between waves", () => {
    const game = new Game();
    game.spawnEnemy();
    expect(game.enemies).toHaveLength(1);
    expect(game.enemies[0].type).toBe("infantry");
    expect(game.waveActive).toBe(false);
  });
});
