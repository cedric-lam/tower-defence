import { describe, expect, it } from "vitest";
import { MAX_STEP, WAVE_CLEAR_BONUS } from "../../src/game/config";
import { ENEMY_SPECS } from "../../src/game/enemies";
import { Game } from "../../src/game/game";
import { MAX_GROUP_GAP, WAVES, spawnSchedule, type WaveDef } from "../../src/game/waves";
import { DT, playAllWavesPerfectly, step, stepUntil } from "./helpers";

const total = (wave: WaveDef): number => wave.groups.reduce((sum, g) => sum + g.count, 0);
const countOf = (wave: WaveDef, type: string): number =>
  wave.groups.filter((g) => g.type === type).reduce((sum, g) => sum + g.count, 0);

describe("wave composition", () => {
  it("has 10 waves", () => {
    expect(WAVES).toHaveLength(10);
    expect(new Game().totalWaves).toBe(10);
  });

  it("starts with infantry only and introduces fast on wave 3 and heavy on wave 4", () => {
    const firstWaveWith = (type: string): number => WAVES.findIndex((w) => countOf(w, type) > 0) + 1;
    expect(WAVES[0].groups.every((g) => g.type === "infantry")).toBe(true);
    expect(WAVES[1].groups.every((g) => g.type === "infantry")).toBe(true);
    expect(firstWaveWith("fast")).toBe(3);
    expect(firstWaveWith("heavy")).toBe(4);
  });

  it("has exactly one boss, and only on wave 10", () => {
    const bossWaves = WAVES.map((w, i) => (countOf(w, "boss") > 0 ? i + 1 : 0)).filter(Boolean);
    expect(bossWaves).toEqual([10]);
    expect(countOf(WAVES[9], "boss")).toBe(1);
  });

  it("gets bigger: wave 10 has far more enemies than wave 1", () => {
    expect(total(WAVES[9])).toBeGreaterThan(total(WAVES[0]) * 8);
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

describe("win and lose", () => {
  it("wins when wave 10 ends with the base standing", () => {
    const game = new Game();
    playAllWavesPerfectly(game);

    expect(game.status).toBe("won");
    expect(game.isOver).toBe(true);
    expect(game.wave).toBe(10);
    expect(game.wavesCleared).toBe(10);
    expect(game.baseHp).toBe(10);
    expect(game.money).toBe(200 + 10 * WAVE_CLEAR_BONUS);
    expect(game.canStartWave).toBe(false);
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
