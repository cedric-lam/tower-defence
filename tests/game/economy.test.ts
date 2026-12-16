import { describe, expect, it } from "vitest";
import { WAVE_CLEAR_BONUS } from "../../src/game/config";
import { ENEMY_SPECS, type EnemyTypeId } from "../../src/game/enemies";
import { Game, type Enemy } from "../../src/game/game";
import { buildCost } from "../../src/game/towers";
import { DT, freeze, spawnAt, step, stepUntil } from "./helpers";

describe("bounty", () => {
  it("is paid per enemy type", () => {
    expect(ENEMY_SPECS.infantry.bounty).toBe(4);
    expect(ENEMY_SPECS.fast.bounty).toBe(3);
    expect(ENEMY_SPECS.heavy.bounty).toBe(15);
    expect(ENEMY_SPECS.boss.bounty).toBe(250);
    expect(ENEMY_SPECS.titan.bounty).toBe(400);
  });

  it.each<EnemyTypeId>(["infantry", "fast", "heavy", "boss", "titan"])("pays the %s bounty once on a kill", (type) => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    freeze(spawnAt(game, 4, 1, type)); // one hit kills it

    stepUntil(game, () => game.enemies.length === 0);
    expect(game.kills).toBe(1);
    expect(game.money).toBe(150 + ENEMY_SPECS[type].bounty);

    step(game, 2); // nothing left to pay out
    expect(game.money).toBe(150 + ENEMY_SPECS[type].bounty);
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
    freeze(spawnAt(game, 4, 5));
    freeze(spawnAt(game, 4.5, 5)); // both die to one splash

    stepUntil(game, () => game.enemies.length === 0);
    expect(game.kills).toBe(2);
    expect(game.money).toBe(100 + 2 * ENEMY_SPECS.infantry.bounty);
  });

  it("does not pay twice when two projectiles hit the same enemy in one frame", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.placeTower("arrow", 5, 2); // $100
    freeze(spawnAt(game, 4.5, 2)); // both arrows fire at once, one hit kills

    stepUntil(game, () => game.enemies.length === 0);
    expect(game.kills).toBe(1);
    expect(game.money).toBe(100 + ENEMY_SPECS.infantry.bounty);
  });
});

describe("wave clear bonus", () => {
  it("is $50", () => {
    expect(WAVE_CLEAR_BONUS).toBe(50);
  });
});

/**
 * Tracks every dollar that should have moved, using only public results, so the test
 * can check the game's money against an independent running total.
 */
class Ledger {
  expected = 200;
  private snapshot: Enemy[] = [];

  constructor(private readonly game: Game) {}

  build(type: "arrow" | "ice" | "cannon", col: number, row: number): void {
    const result = this.game.placeTower(type, col, row);
    if (result.ok) this.expected -= buildCost(type);
  }

  upgrade(col: number, row: number): void {
    const result = this.game.upgradeTower(col, row);
    if (result.ok) this.expected -= result.cost;
  }

  sell(col: number, row: number): void {
    const result = this.game.sellTower(col, row);
    if (result.ok) this.expected += result.refund;
  }

  /** Step once, adding bounties for enemies that died and the bonus for a wave that ended. */
  tick(): void {
    this.snapshot = [...this.game.enemies];
    const clearedBefore = this.game.wavesCleared;
    this.game.update(DT);
    for (const enemy of this.snapshot) {
      if (!this.game.enemies.includes(enemy) && enemy.hp <= 0) this.expected += ENEMY_SPECS[enemy.type].bounty;
    }
    this.expected += (this.game.wavesCleared - clearedBefore) * WAVE_CLEAR_BONUS;
  }

  runWave(onTick?: () => void): void {
    this.game.startWave();
    let guard = 0;
    while (this.game.waveActive && !this.game.isOver && guard++ < 60 * 120) {
      this.tick();
      expect(this.game.money).toBe(this.expected);
      onTick?.();
    }
  }
}

describe("money arithmetic over real waves", () => {
  it("always equals 200 - builds - upgrades + sell refunds + bounties + wave bonuses", () => {
    const game = new Game();
    const ledger = new Ledger(game);

    ledger.build("arrow", 4, 2);
    ledger.build("arrow", 3, 4);
    ledger.build("ice", 3, 2);
    ledger.build("cannon", 5, 2); // refused: only $25 left
    expect(game.money).toBe(ledger.expected);
    expect(game.towerAt(5, 2)).toBeUndefined();

    ledger.runWave();
    expect(game.wavesCleared).toBe(1);

    ledger.upgrade(4, 2);
    ledger.build("cannon", 5, 2);
    expect(game.money).toBe(ledger.expected);
    ledger.runWave();

    ledger.sell(3, 4);
    ledger.upgrade(5, 2);
    ledger.build("arrow", 3, 4);
    expect(game.money).toBe(ledger.expected);
    ledger.runWave();

    expect(game.wavesCleared).toBe(3);
    expect(game.kills).toBeGreaterThan(0);
    expect(game.money).toBe(ledger.expected);
    expect(game.money).toBeGreaterThanOrEqual(0);
  });
});
