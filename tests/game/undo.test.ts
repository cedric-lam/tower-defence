import { describe, expect, it } from "vitest";
import { Game } from "../../src/game/game";
import { buildCost, type TowerTypeId } from "../../src/game/towers";
import { SPOTS, lcg } from "./sim";
import { DT, freeze, playAllWavesPerfectly, spawnAt, step, stepUntil } from "./helpers";

/** Everything undo is supposed to put back. */
function snapshot(game: Game) {
  return {
    money: game.money,
    towers: game.towers.map((t) => ({
      id: t.id,
      type: t.type,
      col: t.col,
      row: t.row,
      level: t.level,
      invested: t.invested,
      cooldown: t.cooldown,
    })),
  };
}

describe("undoing a build", () => {
  it("removes the tower and pays back exactly what it cost, not the 70% sell price", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2); // $75, would sell for $52
    expect(game.money).toBe(125);

    const result = game.undo();
    expect(result.ok && result.action.kind).toBe("build");
    expect(game.money).toBe(200);
    expect(game.towers).toHaveLength(0);
    expect(game.towerAt(4, 2)).toBeUndefined();
  });

  it("frees the tile, so the player can build something else there", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.undo();
    expect(game.placeTower("cannon", 4, 2).ok).toBe(true);
    expect(game.money).toBe(100);
  });
});

describe("undoing an upgrade", () => {
  it("lowers the level and pays back the exact upgrade price", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2); // $100 left
    game.upgradeTower(4, 2); // -$80 -> $20, level 2
    const tower = game.towerAt(4, 2)!;
    expect([tower.level, tower.invested, game.money]).toEqual([2, 180, 20]);

    const result = game.undo();
    expect(result.ok && result.action.kind).toBe("upgrade");
    expect([tower.level, tower.invested, game.money]).toEqual([1, 100, 100]);
  });

  it("undoes two upgrades one at a time, newest first", () => {
    const game = new Game();
    game.money = 1000;
    game.placeTower("arrow", 4, 2);
    game.upgradeTower(4, 2);
    game.upgradeTower(4, 2);
    const tower = game.towerAt(4, 2)!;
    expect(tower.level).toBe(3);

    game.undo();
    expect(tower.level).toBe(2);
    expect(tower.invested).toBe(90);
    game.undo();
    expect(tower.level).toBe(1);
    expect(tower.invested).toBe(50);
  });

  it("is not recorded when the upgrade was refused", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    game.undo(); // remove the only history entry
    game.placeTower("cannon", 4, 2);
    game.money = 10;
    expect(game.upgradeTower(4, 2).ok).toBe(false);
    expect(game.nextUndo?.kind).toBe("build"); // still the build, not a phantom upgrade
  });
});

describe("undoing a sale", () => {
  it("puts the same tower back, at the same level, and takes the refund back", () => {
    const game = new Game();
    game.money = 1000;
    game.placeTower("arrow", 4, 2);
    game.upgradeTower(4, 2);
    game.upgradeTower(4, 2); // level 3, $160 invested
    const before = snapshot(game);

    game.sellTower(4, 2); // +$112
    expect(game.towerAt(4, 2)).toBeUndefined();

    const result = game.undo();
    expect(result.ok && result.action.kind).toBe("sell");
    expect(snapshot(game)).toEqual(before);
    expect(game.towerAt(4, 2)?.level).toBe(3);
  });

  it("restores the tower to its old place in the list", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.placeTower("arrow", 3, 4);
    game.placeTower("arrow", 5, 2);
    const ids = game.towers.map((t) => t.id);

    game.sellTower(3, 4);
    game.undo();
    expect(game.towers.map((t) => t.id)).toEqual(ids);
  });

  it("makes the tile occupied again", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.sellTower(4, 2);
    game.undo();
    expect(game.placeTower("arrow", 4, 2)).toEqual({ ok: false, reason: "occupied" });
  });

  it("restores the reload timer too", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    freeze(spawnAt(game, 4, 1000));
    game.update(DT); // the tower fires and starts reloading
    const cooldown = game.towerAt(4, 2)!.cooldown;
    expect(cooldown).toBeGreaterThan(0);

    game.enemies = []; // the map is quiet again, so the sale is recorded
    game.sellTower(4, 2);
    expect(game.canUndo).toBe(true);
    game.undo();
    expect(game.towerAt(4, 2)?.cooldown).toBe(cooldown);
  });
});

describe("undo order and limits", () => {
  it("undoes several actions newest first and then has nothing left", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    game.placeTower("cannon", 5, 2); // $50
    game.upgradeTower(4, 2); // $10
    game.sellTower(5, 2); // $80
    expect(game.money).toBe(80);

    expect(game.undo().ok).toBe(true); // un-sell
    expect(game.money).toBe(10);
    expect(game.towerAt(5, 2)?.type).toBe("cannon");
    expect(game.undo().ok).toBe(true); // un-upgrade
    expect(game.money).toBe(50);
    expect(game.undo().ok).toBe(true); // un-build the cannon
    expect(game.money).toBe(150);
    expect(game.undo().ok).toBe(true); // un-build the arrow
    expect(game.money).toBe(200);

    expect(game.canUndo).toBe(false);
    expect(game.undo()).toEqual({ ok: false, reason: "nothing_to_undo" });
    expect(game.money).toBe(200);
  });

  it("has nothing to undo at the start, and after a refused placement", () => {
    const game = new Game();
    expect(game.canUndo).toBe(false);
    expect(game.nextUndo).toBeNull();
    game.placeTower("arrow", 3, 1); // path
    game.placeTower("cannon", 4, 2);
    game.placeTower("cannon", 5, 2);
    game.placeTower("cannon", 6, 2); // refused: no money
    expect(game.nextUndo).toMatchObject({ kind: "build", col: 5, row: 2 });
  });

  it("reports what it would undo, for the button label", () => {
    const game = new Game();
    game.placeTower("ice", 4, 2);
    expect(game.nextUndo).toEqual({ kind: "build", towerId: 1, type: "ice", col: 4, row: 2, cost: 75 });
    game.upgradeTower(4, 2);
    expect(game.nextUndo).toMatchObject({ kind: "upgrade", type: "ice", toLevel: 2, cost: 50 });
    game.sellTower(4, 2);
    expect(game.nextUndo).toMatchObject({ kind: "sell", refund: Math.floor(((75 + 50) * 70) / 100) });
  });

  it("works while paused, like placing does", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.setPaused(true);
    expect(game.undo().ok).toBe(true);
    expect(game.money).toBe(200);
  });

  it("can be redone by hand: build, undo, build again costs the same each time", () => {
    const game = new Game();
    for (let i = 0; i < 5; i++) {
      game.placeTower("cannon", 4, 2);
      expect(game.money).toBe(100);
      game.undo();
      expect(game.money).toBe(200);
    }
  });

  it("puts everything back exactly after any random run of builds, upgrades and sales", () => {
    const game = new Game();
    game.money = 5000;
    const rand = lcg(2026);
    const types: TowerTypeId[] = ["arrow", "ice", "cannon"];
    const before: ReturnType<typeof snapshot>[] = [];

    for (let i = 0; i < 120; i++) {
      before.push(snapshot(game));
      const [col, row] = SPOTS[Math.floor(rand() * SPOTS.length)];
      const roll = rand();
      if (!game.towerAt(col, row)) game.placeTower(types[Math.floor(rand() * 3)], col, row);
      else if (roll < 0.6) game.upgradeTower(col, row);
      else game.sellTower(col, row);
      // A refused action records nothing, so drop its "before" so the lists stay in step.
      if (before.length > 0 && JSON.stringify(snapshot(game)) === JSON.stringify(before[before.length - 1])) before.pop();
    }

    while (game.canUndo) {
      expect(game.undo().ok).toBe(true);
      expect(snapshot(game)).toEqual(before.pop());
    }
    expect(before).toHaveLength(0);
    expect(game.money).toBe(5000);
    expect(game.towers).toHaveLength(0);
  });
});

describe("undo is locked once a wave starts (no exploits)", () => {
  it("refuses while a wave is running", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.startWave();
    expect(game.canUndo).toBe(false);
    expect(game.undo()).toEqual({ ok: false, reason: "wave_active" });
    expect(game.towerAt(4, 2)).toBeDefined();
    expect(game.money).toBe(150);
  });

  it("does not let you undo what you bought before a wave, after that wave is over", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.placeTower("arrow", 3, 4);
    game.placeTower("ice", 3, 2);
    game.startWave();
    stepUntil(game, () => !game.waveActive, 60);

    const money = game.money;
    expect(game.canUndo).toBe(false);
    expect(game.undo()).toEqual({ ok: false, reason: "nothing_to_undo" });
    expect(game.money).toBe(money);
    expect(game.towers).toHaveLength(3);
  });

  it("does not record anything done during a wave, even after the wave ends", () => {
    const game = new Game();
    game.startWave();
    step(game, 0.3);
    expect(game.placeTower("arrow", 4, 2).ok).toBe(true); // built mid-wave
    game.upgradeTower(4, 2);
    game.sellTower(4, 2);
    stepUntil(game, () => !game.waveActive, 60);

    expect(game.canUndo).toBe(false);
    expect(game.undo().ok).toBe(false);
  });

  it("starts recording again after the wave ends", () => {
    const game = new Game();
    game.startWave();
    stepUntil(game, () => !game.waveActive, 60);
    game.placeTower("arrow", 4, 2);
    expect(game.canUndo).toBe(true);
    expect(game.undo().ok).toBe(true);
  });

  it("cannot be used to farm bounty: a test enemy locks in earlier purchases", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    expect(game.canUndo).toBe(true);

    game.spawnEnemy(); // the Spawn enemy test button: one enemy, nobody else on the map
    expect(game.canUndo).toBe(false);
    const enemy = freeze(game.enemies[0]);
    enemy.distance = 4;
    enemy.position = game.path.positionAt(4);
    enemy.hp = 1;

    stepUntil(game, () => game.enemies.length === 0); // the tower kills it, so the map is quiet again
    expect(game.kills).toBe(1);
    const money = game.money;
    expect(money).toBe(150 + 4);

    // With the enemy gone, only the history decides. The build must not be undoable for a refund.
    expect(game.canUndo).toBe(false);
    expect(game.undo()).toEqual({ ok: false, reason: "nothing_to_undo" });
    expect(game.money).toBe(money); // bounty stays, tower stays
    expect(game.towers).toHaveLength(1);
  });

  it("does not record a build made while a test enemy is on the map", () => {
    const game = new Game();
    spawnAt(game, 0);
    game.placeTower("arrow", 4, 2);
    expect(game.canUndo).toBe(false);
    game.enemies = [];
    expect(game.canUndo).toBe(false);
  });

  it("refuses after a loss and after a win", () => {
    const lost = new Game();
    lost.placeTower("arrow", 4, 2);
    lost.baseHp = 0;
    expect(lost.undo()).toEqual({ ok: false, reason: "game_over" });
    expect(lost.towers).toHaveLength(1);

    const won = new Game();
    won.placeTower("arrow", 4, 2);
    playAllWavesPerfectly(won);
    expect(won.undo()).toEqual({ ok: false, reason: "game_over" });
  });

  it("is cleared by reset", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.reset();
    expect(game.canUndo).toBe(false);
    expect(game.undo()).toEqual({ ok: false, reason: "nothing_to_undo" });
    expect(buildCost("arrow")).toBe(50);
    expect(game.money).toBe(200);
  });
});

describe("the walkthrough written in design.md", () => {
  it("build, upgrade, sell gives $150, $110, $173, and three undos give $110, $150, $200", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    expect(game.money).toBe(150);
    game.upgradeTower(4, 2);
    expect(game.money).toBe(110);
    expect(game.towerAt(4, 2)?.invested).toBe(90);
    game.sellTower(4, 2); // 70% of $90 = $63
    expect(game.money).toBe(173);

    game.undo();
    expect(game.money).toBe(110);
    game.undo();
    expect(game.money).toBe(150);
    game.undo();
    expect(game.money).toBe(200);
    expect(game.canUndo).toBe(false);
  });
});
