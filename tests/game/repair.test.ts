import { describe, expect, it } from "vitest";
import { BASE_MAX_HP, REPAIR_BASE_PRICE, REPAIR_PRICE_STEP } from "../../src/game/config";
import { Game } from "../../src/game/game";
import { repairPrice } from "../../src/game/repair";
import { freeze, spawnAt, step, stepUntil } from "./helpers";

/** A game whose base has already taken `damage` hits, with plenty of money. */
function damagedGame(damage: number, money = 1000): Game {
  const game = new Game();
  game.baseHp = BASE_MAX_HP - damage;
  game.money = money;
  return game;
}

/** Run one whole wave with a perfect defence, so the map is quiet again afterwards. */
function playOneWave(game: Game): void {
  game.startWave();
  let guard = 0;
  while (game.waveActive && guard++ < 60 * 120) {
    game.update(1 / 60);
    game.enemies = [];
  }
}

describe("repair price", () => {
  it("is $20 for the first repair and $10 more for each one after", () => {
    expect(REPAIR_BASE_PRICE).toBe(20);
    expect(REPAIR_PRICE_STEP).toBe(10);
    expect([0, 1, 2, 3, 4, 5].map(repairPrice)).toEqual([20, 30, 40, 50, 60, 70]);
  });

  it("starts at $20 in a new game", () => {
    expect(new Game().repairCost).toBe(20);
  });

  it("charges the escalating price on each repair", () => {
    const game = damagedGame(5);
    const paid: number[] = [];
    for (let i = 0; i < 5; i++) {
      const result = game.repairBase();
      expect(result.ok).toBe(true);
      if (result.ok) paid.push(result.cost);
    }
    expect(paid).toEqual([20, 30, 40, 50, 60]);
    expect(game.money).toBe(1000 - 200);
    expect(game.repairCost).toBe(70);
  });
});

describe("repairing", () => {
  it("gives back exactly 1 HP per repair and takes the money", () => {
    const game = damagedGame(4);
    const result = game.repairBase();
    expect(result).toEqual({ ok: true, cost: 20, baseHp: 7 });
    expect(game.baseHp).toBe(7);
    expect(game.money).toBe(980);
    expect(game.repairsMade).toBe(1);
  });

  it("stops at the 10 HP maximum", () => {
    const game = damagedGame(3);
    for (let i = 0; i < 3; i++) expect(game.repairBase().ok).toBe(true);
    expect(game.baseHp).toBe(BASE_MAX_HP);

    const moneyBefore = game.money;
    const result = game.repairBase();
    expect(result).toEqual({ ok: false, reason: "full_hp" });
    expect(game.baseHp).toBe(BASE_MAX_HP);
    expect(game.money).toBe(moneyBefore);
    expect(game.repairsMade).toBe(3);
    expect(game.repairCost).toBe(50); // a refused repair does not raise the price
  });

  it("is refused at full HP in a fresh game, with money untouched", () => {
    const game = new Game();
    expect(game.repairBase()).toEqual({ ok: false, reason: "full_hp" });
    expect(game.money).toBe(200);
    expect(game.nextUndo).toBeNull();
  });

  it("can be afforded with exactly the price in hand", () => {
    const game = damagedGame(2, 20);
    expect(game.repairBase().ok).toBe(true);
    expect(game.money).toBe(0);
  });

  it("is refused for $1 too little, and changes nothing", () => {
    const game = damagedGame(2, 19);
    const result = game.repairBase();
    expect(result).toEqual({ ok: false, reason: "insufficient_funds" });
    expect(game.money).toBe(19);
    expect(game.baseHp).toBe(8);
    expect(game.repairsMade).toBe(0);
    expect(game.nextUndo).toBeNull();
  });

  it("is refused when the escalated price is out of reach", () => {
    const game = damagedGame(5, 50); // $20 then $30 is exactly $50, the third costs $40
    expect(game.repairBase().ok).toBe(true);
    expect(game.repairBase().ok).toBe(true);
    expect(game.money).toBe(0);
    game.money = 39;
    expect(game.repairBase()).toEqual({ ok: false, reason: "insufficient_funds" });
    expect(game.money).toBe(39);
    expect(game.baseHp).toBe(7);
  });

  it("reports full HP before money, since there is nothing to buy", () => {
    const game = new Game();
    game.money = 0;
    expect(game.checkRepair()).toBe("full_hp");
  });

  it("checkRepair changes nothing", () => {
    const game = damagedGame(3);
    expect(game.checkRepair()).toBeNull();
    expect(game.baseHp).toBe(7);
    expect(game.money).toBe(1000);
    expect(game.repairsMade).toBe(0);
  });
});

describe("when repairs are allowed", () => {
  it("not while a wave is running", () => {
    const game = damagedGame(3);
    game.startWave();
    expect(game.repairBase()).toEqual({ ok: false, reason: "wave_active" });
    expect(game.money).toBe(1000);
    expect(game.baseHp).toBe(7);
  });

  it("not while an enemy is on the map, even with no wave running", () => {
    const game = damagedGame(3);
    freeze(spawnAt(game, 3));
    expect(game.waveActive).toBe(false);
    expect(game.repairBase()).toEqual({ ok: false, reason: "enemies_on_map" });
    expect(game.money).toBe(1000);
    expect(game.baseHp).toBe(7);
  });

  it("again once the map is quiet", () => {
    const game = damagedGame(3);
    const enemy = freeze(spawnAt(game, 3));
    expect(game.repairBase().ok).toBe(false);
    game.enemies = game.enemies.filter((e) => e !== enemy);
    expect(game.repairBase().ok).toBe(true);
  });

  it("after a wave ends", () => {
    const game = damagedGame(3);
    playOneWave(game);
    expect(game.waveActive).toBe(false);
    const money = game.money;
    expect(game.repairBase().ok).toBe(true);
    expect(game.money).toBe(money - 20);
  });

  it("repairs HP lost to an enemy that got through", () => {
    const game = new Game();
    spawnAt(game, game.path.length - 0.05); // about to reach the base
    stepUntil(game, () => game.enemies.length === 0);
    expect(game.baseHp).toBe(9);
    expect(game.repairBase()).toEqual({ ok: true, cost: 20, baseHp: 10 });
  });

  it("not once the game is lost", () => {
    const game = damagedGame(10);
    expect(game.status).toBe("lost");
    expect(game.repairBase()).toEqual({ ok: false, reason: "game_over" });
    expect(game.baseHp).toBe(0);
    expect(game.money).toBe(1000);
  });

  it("not once the game is won", () => {
    const game = damagedGame(2);
    while (game.canStartWave) playOneWave(game);
    expect(game.status).toBe("won");
    const money = game.money;
    expect(game.repairBase()).toEqual({ ok: false, reason: "game_over" });
    expect(game.money).toBe(money);
  });

  it("checks the lock before HP and money", () => {
    const game = new Game(); // full HP
    game.money = 0;
    game.startWave();
    expect(game.checkRepair()).toBe("wave_active");
  });
});

describe("the price over a whole game", () => {
  it("keeps climbing across waves", () => {
    const game = damagedGame(6);
    game.repairBase(); // $20
    game.repairBase(); // $30
    expect(game.repairCost).toBe(40);

    playOneWave(game);
    expect(game.repairCost).toBe(40);
    game.repairBase(); // $40
    playOneWave(game);
    expect(game.repairCost).toBe(50);
    expect(game.repairsMade).toBe(3);
  });

  it("does not fall back when HP is lost again", () => {
    const game = damagedGame(2);
    game.repairBase();
    game.repairBase();
    expect(game.repairCost).toBe(40);

    game.baseHp = 5; // took more damage later
    expect(game.repairCost).toBe(40);
    expect(game.repairBase()).toMatchObject({ ok: true, cost: 40 });
  });

  it("goes back to $20 only on reset", () => {
    const game = damagedGame(4);
    for (let i = 0; i < 3; i++) game.repairBase();
    expect(game.repairCost).toBe(50);
    game.reset();
    expect(game.repairsMade).toBe(0);
    expect(game.repairCost).toBe(20);
    expect(game.baseHp).toBe(BASE_MAX_HP);
  });
});

describe("undoing a repair", () => {
  it("takes the HP back and refunds exactly what was paid", () => {
    const game = damagedGame(4, 500);
    game.repairBase();
    expect([game.baseHp, game.money]).toEqual([7, 480]);

    const result = game.undo();
    expect(result.ok && result.action.kind).toBe("repair");
    expect(game.baseHp).toBe(6);
    expect(game.money).toBe(500);
  });

  it("puts the price back down", () => {
    const game = damagedGame(4);
    game.repairBase();
    game.repairBase();
    expect(game.repairCost).toBe(40);
    game.undo();
    expect(game.repairCost).toBe(30);
    expect(game.repairsMade).toBe(1);
    game.undo();
    expect(game.repairCost).toBe(20);
    expect(game.repairsMade).toBe(0);
  });

  it("refunds each repair at its own price, newest first", () => {
    const game = damagedGame(4, 500);
    game.repairBase(); // $20
    game.repairBase(); // $30
    game.repairBase(); // $40
    expect(game.money).toBe(410);
    expect(game.baseHp).toBe(9);

    game.undo();
    expect([game.money, game.baseHp]).toEqual([450, 8]); // +$40
    game.undo();
    expect([game.money, game.baseHp]).toEqual([480, 7]); // +$30
    game.undo();
    expect([game.money, game.baseHp]).toEqual([500, 6]); // +$20
  });

  it("makes the next repair cost the lower price again", () => {
    const game = damagedGame(4, 500);
    game.repairBase(); // $20
    game.repairBase(); // $30
    game.undo(); // refund $30
    const result = game.repairBase();
    expect(result).toMatchObject({ ok: true, cost: 30 });
    expect(game.money).toBe(500 - 20 - 30);
  });

  it("works with other actions, in the order they were done", () => {
    const game = damagedGame(3, 500);
    game.placeTower("arrow", 4, 2); // -$50
    game.repairBase(); // -$20
    expect(game.money).toBe(430);

    expect(game.nextUndo?.kind).toBe("repair");
    game.undo();
    expect(game.nextUndo?.kind).toBe("build");
    expect([game.money, game.baseHp, game.repairCost]).toEqual([450, 7, 20]);
    game.undo();
    expect(game.money).toBe(500);
    expect(game.towers).toHaveLength(0);
  });

  it("restores the exact state, however many repairs were bought", () => {
    const game = damagedGame(6, 777);
    const before = { money: game.money, baseHp: game.baseHp, cost: game.repairCost, made: game.repairsMade };
    for (let i = 0; i < 5; i++) game.repairBase();
    for (let i = 0; i < 5; i++) expect(game.undo().ok).toBe(true);
    expect({ money: game.money, baseHp: game.baseHp, cost: game.repairCost, made: game.repairsMade }).toEqual(before);
    expect(game.canUndo).toBe(false);
  });

  it("is not recorded when the repair was refused", () => {
    const game = damagedGame(2, 10);
    game.repairBase(); // too poor
    expect(game.nextUndo).toBeNull();
    const full = new Game();
    full.repairBase(); // full HP
    expect(full.nextUndo).toBeNull();
  });

  it("is locked once the next wave starts, so a repair is final", () => {
    const game = damagedGame(3);
    game.repairBase();
    expect(game.canUndo).toBe(true);
    game.startWave();
    expect(game.canUndo).toBe(false);
    expect(game.undo()).toEqual({ ok: false, reason: "wave_active" });
    expect(game.baseHp).toBe(8);
  });

  it("is locked after a test enemy spawns, like every other undo", () => {
    const game = damagedGame(3);
    game.repairBase();
    game.spawnEnemy();
    expect(game.canUndo).toBe(false);
  });

  it("keeps the price high after a wave even though the old repair can no longer be undone", () => {
    const game = damagedGame(4);
    game.repairBase();
    game.repairBase();
    playOneWave(game);
    expect(game.canUndo).toBe(false);
    expect(game.repairCost).toBe(40);
  });

  it("cannot take back a repair once the base was hit afterwards", () => {
    const game = damagedGame(3);
    game.repairBase();
    spawnAt(game, game.path.length - 0.05);
    step(game, 0.5);
    expect(game.baseHp).toBe(7);
    expect(game.undo().ok).toBe(false); // the enemy cleared the history
    expect(game.baseHp).toBe(7);
    expect(game.repairCost).toBe(30);
  });
});
