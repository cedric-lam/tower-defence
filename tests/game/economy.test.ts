import { describe, expect, it } from "vitest";
import { ENEMY_BOUNTY } from "../../src/game/config";
import { Game } from "../../src/game/game";
import { TOWER_SPECS, type TowerTypeId } from "../../src/game/towers";
import { DT, spawnAt, step, stepUntil } from "./helpers";

describe("bounty", () => {
  it("is $20 per kill", () => {
    expect(ENEMY_BOUNTY).toBe(20);
  });

  it("pays once when a tower kills an enemy", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    spawnAt(game, 4, 2); // one arrow hit kills it

    stepUntil(game, () => game.enemies.length === 0);
    expect(game.kills).toBe(1);
    expect(game.money).toBe(150 + 20);

    step(game, 2); // nothing left to pay out
    expect(game.money).toBe(170);
    expect(game.kills).toBe(1);
  });

  it("is not paid when an enemy reaches the base", () => {
    const game = new Game();
    spawnAt(game, 0);
    stepUntil(game, () => game.baseHp < 10, 30);
    expect(game.baseHp).toBe(9);
    expect(game.kills).toBe(0);
    expect(game.money).toBe(200);
  });

  it("pays for each enemy a cannon splash kills, once each", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2); // $100
    spawnAt(game, 4, 5);
    spawnAt(game, 4.5, 5); // both die to one 6-damage splash

    stepUntil(game, () => game.enemies.length === 0);
    expect(game.kills).toBe(2);
    expect(game.money).toBe(100 + 2 * 20);
  });

  it("does not pay twice when two projectiles hit the same enemy in one frame", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.placeTower("arrow", 5, 2); // $100
    spawnAt(game, 4.5, 2); // both arrows fire at once, one hit kills

    stepUntil(game, () => game.enemies.length === 0);
    expect(game.kills).toBe(1);
    expect(game.money).toBe(100 + 20);
  });
});

describe("money arithmetic over a whole game", () => {
  it("always equals 200 - tower costs + 20 x kills, and never goes negative", () => {
    const game = new Game();
    let spent = 0;
    const place = (type: TowerTypeId, col: number, row: number): void => {
      if (game.placeTower(type, col, row).ok) spent += TOWER_SPECS[type].cost;
    };
    const check = (): void => {
      expect(game.money).toBe(200 - spent + ENEMY_BOUNTY * game.kills);
      expect(game.money).toBeGreaterThanOrEqual(0);
    };

    place("arrow", 4, 2);
    place("ice", 5, 2);
    place("cannon", 2, 4); // refused: only $75 left
    check();
    expect(spent).toBe(125);

    for (let wave = 0; wave < 4; wave++) {
      game.spawnEnemy();
      for (let i = 0; i < 60 * 8; i++) {
        game.update(DT);
        check();
      }
      place("cannon", 2, 4); // accepted once enough bounty has been earned
      check();
    }

    expect(game.kills).toBeGreaterThan(0);
    expect(game.towerAt(2, 4)?.type).toBe("cannon");
  });
});
