import { describe, expect, it } from "vitest";
import { Game } from "../../src/game/game";
import { MOVE_FEE_PERCENT, buildCost, moveFee, sellValue, towerStats, type TowerTypeId } from "../../src/game/towers";
import { SPOTS, lcg } from "./sim";
import { DT, freeze, playAllWavesPerfectly, spawnAt, step, stepUntil } from "./helpers";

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

describe("the move fee", () => {
  it("is 10% of everything spent on the tower, rounded to the nearest dollar", () => {
    expect(MOVE_FEE_PERCENT).toBe(10);
    expect(moveFee(50)).toBe(5);
    expect(moveFee(100)).toBe(10);
    expect(moveFee(90)).toBe(9);
    expect(moveFee(160)).toBe(16);
    expect(moveFee(300)).toBe(30);
  });

  it("rounds a half dollar up: ice at $75 costs $8 (7.5), ice at level 3 costs $20 (19.5)", () => {
    expect(moveFee(75)).toBe(8);
    expect(moveFee(195)).toBe(20);
    expect(moveFee(125)).toBe(13); // 12.5
  });

  it("rounds other amounts to the nearest dollar", () => {
    expect(moveFee(104)).toBe(10); // 10.4
    expect(moveFee(106)).toBe(11); // 10.6
    expect(moveFee(0)).toBe(0);
  });

  it("counts upgrades: the fee follows the total spent", () => {
    const game = new Game();
    game.money = 1000;
    game.placeTower("cannon", 4, 2);
    const tower = game.towerAt(4, 2)!;
    expect(game.moveFeeFor(tower)).toBe(10); // $100
    game.upgradeTower(4, 2);
    expect(game.moveFeeFor(tower)).toBe(18); // $180
    game.upgradeTower(4, 2);
    expect(game.moveFeeFor(tower)).toBe(30); // $300
  });

  it.each<[TowerTypeId, number]>([
    ["arrow", 5],
    ["ice", 8],
    ["cannon", 10],
  ])("for a new %s tower is $%i", (type, fee) => {
    const game = new Game();
    game.placeTower(type, 4, 2);
    expect(game.moveFeeFor(game.towerAt(4, 2)!)).toBe(fee);
    expect(buildCost(type)).toBeGreaterThan(0);
  });
});

describe("moving a tower", () => {
  it("moves it to an empty grass tile and charges the fee", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    const tower = game.towerAt(4, 2)!;

    const result = game.moveTower(4, 2, 5, 2);
    expect(result.ok).toBe(true);
    expect(result.ok && result.fee).toBe(5);
    expect(game.money).toBe(145);
    expect([tower.col, tower.row]).toEqual([5, 2]);
    expect(game.towerAt(5, 2)).toBe(tower);
    expect(game.towerAt(4, 2)).toBeUndefined();
  });

  it("frees the old tile for building", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.moveTower(4, 2, 5, 2);
    expect(game.placeTower("ice", 4, 2).ok).toBe(true);
  });

  it("keeps the tower's id, level, money invested and reload timer", () => {
    const game = new Game();
    game.money = 1000;
    game.placeTower("cannon", 4, 2);
    game.upgradeTower(4, 2);
    const tower = game.towerAt(4, 2)!;
    tower.cooldown = 1.25;
    const before = { id: tower.id, level: tower.level, invested: tower.invested, type: tower.type };

    game.moveTower(4, 2, 6, 4);
    expect({ id: tower.id, level: tower.level, invested: tower.invested, type: tower.type }).toEqual(before);
    expect(tower.cooldown).toBe(1.25);
    expect(game.towers).toHaveLength(1);
  });

  it("does not raise the sell value: the fee is not part of what is invested", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const tower = game.towerAt(4, 2)!;
    const before = game.sellValueFor(tower);
    game.moveTower(4, 2, 5, 2);
    game.moveTower(5, 2, 6, 2);
    expect(game.sellValueFor(tower)).toBe(before);
    expect(tower.invested).toBe(50);
    expect(sellValue(50)).toBe(35);
  });

  it("charges the same fee for every move, not a growing one", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    game.moveTower(4, 2, 5, 2);
    game.moveTower(5, 2, 6, 2);
    game.moveTower(6, 2, 7, 2);
    expect(game.money).toBe(150 - 3 * 5);
  });

  it("moves a tower that fires from its new place", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // row 1, columns 2 to 6 are in range from (4,2)
    game.moveTower(4, 2, 1, 2);
    freeze(spawnAt(game, 6, 1000)); // tile (6, 1): far from (1, 2), close to (4, 2)
    game.update(DT);
    expect(game.projectiles).toHaveLength(0); // out of range from the new place

    game.enemies = [];
    freeze(spawnAt(game, 1, 1000)); // tile (1, 1): right above the new place
    game.update(DT);
    expect(game.projectiles).toHaveLength(1);
  });

  it("works while paused, like building does", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.setPaused(true);
    expect(game.moveTower(4, 2, 5, 2).ok).toBe(true);
  });

  it("accepts a move that spends exactly all the money", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.money = 5;
    expect(game.moveTower(4, 2, 5, 2).ok).toBe(true);
    expect(game.money).toBe(0);
  });
});

describe("refusing a move (and changing nothing)", () => {
  const refused = (game: Game, fromCol: number, fromRow: number, toCol: number, toRow: number, reason: string): void => {
    const before = snapshot(game);
    expect(game.checkMove(fromCol, fromRow, toCol, toRow)).toBe(reason);
    expect(game.moveTower(fromCol, fromRow, toCol, toRow)).toEqual({ ok: false, reason });
    expect(snapshot(game)).toEqual(before);
  };

  it("when there is no tower on the starting tile", () => {
    refused(new Game(), 4, 2, 5, 2, "no_tower");
  });

  it.each<[string, number, number]>([
    ["path", 5, 6],
    ["start", 0, 1],
    ["base", 9, 6],
    ["out_of_bounds", -1, 2],
    ["out_of_bounds", 10, 2],
    ["out_of_bounds", 4, 8],
  ])("to a %s tile (%d, %d)", (reason, col, row) => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    refused(game, 4, 2, col, row, reason);
  });

  it("onto a tile that already has a tower", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.placeTower("ice", 5, 2);
    refused(game, 4, 2, 5, 2, "occupied");
  });

  it("onto its own tile", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    refused(game, 4, 2, 4, 2, "same_tile");
  });

  it("to a fractional tile", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    refused(game, 4, 2, 4.5, 2, "out_of_bounds");
  });

  it("when the fee is more than the money", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2); // fee $10
    game.money = 9;
    refused(game, 4, 2, 5, 2, "insufficient_funds");
  });

  it("follows the placement rules: every tile placement refuses, a move refuses too", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    for (let row = 0; row < game.grid.rows; row++) {
      for (let col = 0; col < game.grid.cols; col++) {
        if (col === 4 && row === 2) continue;
        const placement = game.checkPlacement("arrow", col, row);
        const move = game.checkMove(4, 2, col, row);
        // Money is plentiful here, so the two must agree on every tile.
        expect(move, `tile (${col}, ${row})`).toBe(placement);
      }
    }
  });
});

describe("the lock: the same quiet-map rule as undo", () => {
  it("refuses while a wave is running", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.startWave();
    expect(game.canMoveTowers).toBe(false);
    expect(game.moveTower(4, 2, 5, 2)).toEqual({ ok: false, reason: "wave_active" });
    expect(game.towerAt(4, 2)).toBeDefined();
    expect(game.money).toBe(150);
  });

  it("refuses while any enemy is on the map, even between waves (the test button)", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.spawnEnemy();
    expect(game.canMoveTowers).toBe(false);
    expect(game.moveTower(4, 2, 5, 2)).toEqual({ ok: false, reason: "enemies_on_map" });
    expect(game.money).toBe(150);
  });

  it("allows it again once the wave is over and the map is empty", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.startWave();
    stepUntil(game, () => !game.waveActive, 60);
    expect(game.canMoveTowers).toBe(true);
    expect(game.moveTower(4, 2, 5, 2).ok).toBe(true);
  });

  it("refuses after a loss and after a win", () => {
    const lost = new Game();
    lost.placeTower("arrow", 4, 2);
    lost.baseHp = 0;
    expect(lost.moveTower(4, 2, 5, 2)).toEqual({ ok: false, reason: "game_over" });

    const won = new Game();
    won.placeTower("arrow", 4, 2);
    playAllWavesPerfectly(won);
    expect(won.moveTower(4, 2, 5, 2)).toEqual({ ok: false, reason: "game_over" });
    expect(won.canMoveTowers).toBe(false);
  });

  it("cannot be used to dodge a wave: the tower stays where it was when the wave starts", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.startWave();
    step(game, 1);
    const stayed = game.moveTower(4, 2, 5, 2);
    expect(stayed.ok).toBe(false);
    expect(game.towerAt(4, 2)).toBeDefined();
  });
});

describe("undoing a move", () => {
  it("puts the tower back and refunds the fee exactly", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    const tower = game.towerAt(4, 2)!;
    game.moveTower(4, 2, 5, 2); // -$5
    expect(game.money).toBe(145);
    expect(game.nextUndo).toMatchObject({ kind: "move", fee: 5, from: { col: 4, row: 2 }, to: { col: 5, row: 2 } });

    const result = game.undo();
    expect(result.ok && result.action.kind).toBe("move");
    expect(game.money).toBe(150);
    expect([tower.col, tower.row]).toEqual([4, 2]);
    expect(game.towerAt(4, 2)).toBe(tower);
    expect(game.towerAt(5, 2)).toBeUndefined();
  });

  it("refunds the fee of an upgraded tower: $180 invested means a $18 fee, and $18 back", () => {
    const game = new Game();
    game.money = 1000;
    game.placeTower("cannon", 4, 2);
    game.upgradeTower(4, 2);
    const before = game.money;
    game.moveTower(4, 2, 6, 4);
    expect(game.money).toBe(before - 18);
    game.undo();
    expect(game.money).toBe(before);
  });

  it("is reversed newest first with other actions: build, move, upgrade, sell", () => {
    const game = new Game();
    game.money = 1000;
    const start = snapshot(game);
    game.placeTower("arrow", 4, 2);
    const afterBuild = snapshot(game);
    game.moveTower(4, 2, 5, 2);
    const afterMove = snapshot(game);
    game.upgradeTower(5, 2);
    const afterUpgrade = snapshot(game);
    game.sellTower(5, 2);

    game.undo(); // sale
    expect(snapshot(game)).toEqual(afterUpgrade);
    game.undo(); // upgrade
    expect(snapshot(game)).toEqual(afterMove);
    game.undo(); // move
    expect(snapshot(game)).toEqual(afterBuild);
    game.undo(); // build
    expect(snapshot(game)).toEqual(start);
    expect(game.canUndo).toBe(false);
  });

  it("can build on the vacated tile after a move, and still undo everything in order", () => {
    const game = new Game();
    game.money = 1000;
    game.placeTower("arrow", 4, 2);
    game.moveTower(4, 2, 5, 2);
    game.placeTower("cannon", 4, 2); // takes the tile the arrow left
    const start = snapshot(game);

    game.undo(); // un-build the cannon
    expect(game.towerAt(4, 2)).toBeUndefined();
    game.undo(); // un-move: the arrow goes home
    expect(game.towerAt(4, 2)?.type).toBe("arrow");
    game.undo(); // un-build the arrow
    expect(game.towers).toHaveLength(0);
    expect(game.money).toBe(1000);
    expect(start.towers).toHaveLength(2);
  });

  it("can be undone after a wave only if it was made after the wave ended", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.moveTower(4, 2, 5, 2);
    game.startWave(); // history is cleared
    stepUntil(game, () => !game.waveActive, 60);
    expect(game.canUndo).toBe(false);
    expect(game.undo()).toEqual({ ok: false, reason: "nothing_to_undo" });
    expect(game.towerAt(5, 2)).toBeDefined(); // the move stands
  });

  it("is locked by a test enemy, like every other undo", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.moveTower(4, 2, 5, 2);
    expect(game.canUndo).toBe(true);
    game.spawnEnemy();
    expect(game.canUndo).toBe(false);
  });

  it("cannot be farmed: move, kill with the tower, undo cannot give back the fee", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    game.moveTower(4, 2, 5, 2);
    game.spawnEnemy(); // history is cleared
    const enemy = freeze(game.enemies[0]);
    enemy.distance = 5;
    enemy.position = game.path.positionAt(5);
    enemy.hp = 1;
    stepUntil(game, () => game.enemies.length === 0);
    expect(game.undo().ok).toBe(false);
    expect(game.towerAt(5, 2)).toBeDefined();
  });

  it("puts everything back exactly after a random run of builds, moves, upgrades and sales", () => {
    const game = new Game();
    game.money = 8000;
    const rand = lcg(404);
    const types: TowerTypeId[] = ["arrow", "ice", "cannon"];
    const before: ReturnType<typeof snapshot>[] = [];

    for (let i = 0; i < 160; i++) {
      const prior = snapshot(game);
      const [col, row] = SPOTS[Math.floor(rand() * SPOTS.length)];
      const [col2, row2] = SPOTS[Math.floor(rand() * SPOTS.length)];
      const roll = rand();
      if (!game.towerAt(col, row)) game.placeTower(types[Math.floor(rand() * 3)], col, row);
      else if (roll < 0.35) game.upgradeTower(col, row);
      else if (roll < 0.8) game.moveTower(col, row, col2, row2);
      else game.sellTower(col, row);
      if (JSON.stringify(snapshot(game)) !== JSON.stringify(prior)) before.push(prior); // a refused action records nothing
    }

    while (game.canUndo) {
      expect(game.undo().ok).toBe(true);
      expect(snapshot(game)).toEqual(before.pop());
    }
    expect(before).toHaveLength(0);
    expect(game.money).toBe(8000);
    expect(game.towers).toHaveLength(0);
  });
});

describe("what moving does not change", () => {
  it("leaves the balance alone: stats come from the level, not the position", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    const stats = towerStats("cannon", 1);
    game.moveTower(4, 2, 6, 4);
    expect(towerStats(game.towerAt(6, 4)!.type, game.towerAt(6, 4)!.level)).toEqual(stats);
  });
});
