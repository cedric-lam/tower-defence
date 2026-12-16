import { describe, expect, it } from "vitest";
import { ENEMY_SPECS } from "../../src/game/enemies";
import { Game } from "../../src/game/game";
import { DT, spawnAt, step } from "./helpers";

const SPEED = ENEMY_SPECS.infantry.speed;

describe("pause", () => {
  it("stops enemies, towers, projectiles and wave spawning", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.startWave();
    step(game, 0.6);
    const enemies = game.enemies.map((e) => e.distance);
    const queued = game.enemies.length;
    const projectiles = game.projectiles.length;

    game.setPaused(true);
    step(game, 5);
    expect(game.enemies.map((e) => e.distance)).toEqual(enemies);
    expect(game.enemies).toHaveLength(queued);
    expect(game.projectiles).toHaveLength(projectiles);
  });

  it("resumes where it left off", () => {
    const game = new Game();
    const enemy = spawnAt(game, 0);
    step(game, 1);
    game.setPaused(true);
    step(game, 3);
    const paused = enemy.distance;
    game.setPaused(false);
    step(game, 1);
    expect(enemy.distance - paused).toBeCloseTo(SPEED, 2);
  });

  it("still allows placing towers", () => {
    const game = new Game();
    game.setPaused(true);
    expect(game.placeTower("arrow", 4, 2).ok).toBe(true);
    expect(game.money).toBe(150);
  });

  it("does not let a wave start spawning until resumed", () => {
    const game = new Game();
    game.setPaused(true);
    expect(game.startWave()).toBe(true);
    step(game, 3);
    expect(game.enemies).toHaveLength(0);
    game.setPaused(false);
    step(game, 1.5);
    expect(game.enemies.length).toBeGreaterThan(0);
  });
});

describe("speed", () => {
  it("defaults to x1", () => {
    expect(new Game().speed).toBe(1);
  });

  it("x2 moves enemies exactly twice as far per frame", () => {
    const slow = new Game();
    const fast = new Game();
    const a = spawnAt(slow, 0);
    const b = spawnAt(fast, 0);
    fast.setSpeed(2);
    for (let i = 0; i < 60; i++) {
      slow.update(DT);
      fast.update(DT);
    }
    expect(b.distance).toBeCloseTo(a.distance * 2, 6);
  });

  it("x2 gives the same movement as twice as many x1 frames", () => {
    const x1 = new Game();
    const x2 = new Game();
    const a = spawnAt(x1, 0);
    const b = spawnAt(x2, 0);
    x2.setSpeed(2);
    for (let i = 0; i < 120; i++) x1.update(DT);
    for (let i = 0; i < 60; i++) x2.update(DT);
    expect(b.distance).toBeCloseTo(a.distance, 9);
  });

  it("does not change who wins a fight", () => {
    const outcome = (speed: 1 | 2): { kills: number; money: number; hp: number } => {
      const game = new Game();
      game.placeTower("arrow", 4, 2);
      game.placeTower("arrow", 3, 4);
      game.placeTower("ice", 3, 2);
      game.setSpeed(speed);
      game.startWave();
      let guard = 0;
      while (game.waveActive && guard++ < 60 * 120) game.update(DT);
      return { kills: game.kills, money: game.money, hp: game.baseHp };
    };
    expect(outcome(2)).toEqual(outcome(1));
  });

  it("does nothing for a zero or negative frame", () => {
    const game = new Game();
    const enemy = spawnAt(game, 3);
    game.update(0);
    game.update(-1);
    expect(enemy.distance).toBe(3);
  });
});

describe("reset", () => {
  it("clears pause, towers, waves and enemies but keeps the chosen speed", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.startWave();
    game.setPaused(true);
    game.setSpeed(2);

    game.reset();
    expect(game.paused).toBe(false);
    expect(game.speed).toBe(2);
    expect(game.towers).toHaveLength(0);
    expect(game.wave).toBe(0);
    expect(game.waveActive).toBe(false);
    expect(game.enemies).toHaveLength(0);
    expect(game.projectiles).toHaveLength(0);
  });
});
