import { describe, expect, it } from "vitest";
import { STARTING_MONEY } from "../../src/game/config";
import { Game } from "../../src/game/game";
import { buildCost, type TowerTypeId } from "../../src/game/towers";

describe("tower costs", () => {
  it("are $50, $75 and $100", () => {
    expect(buildCost("arrow")).toBe(50);
    expect(buildCost("ice")).toBe(75);
    expect(buildCost("cannon")).toBe(100);
  });
});

describe("placing towers", () => {
  it("starts with $200 and no towers", () => {
    const game = new Game();
    expect(game.money).toBe(200);
    expect(STARTING_MONEY).toBe(200);
    expect(game.towers).toHaveLength(0);
  });

  it.each<[TowerTypeId, number]>([
    ["arrow", 150],
    ["ice", 125],
    ["cannon", 100],
  ])("places a %s tower on grass and leaves $%i", (type, expectedMoney) => {
    const game = new Game();
    const result = game.placeTower(type, 4, 2);
    expect(result.ok).toBe(true);
    expect(game.money).toBe(expectedMoney);
    expect(game.towers).toHaveLength(1);
    expect(game.towerAt(4, 2)?.type).toBe(type);
  });

  it("allows every grass tile and refuses every path tile", () => {
    const game = new Game();
    const { cols, rows } = game.grid;
    let grass = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const reason = game.checkPlacement("arrow", col, row);
        if (game.grid.tileAt(col, row) === "buildable") {
          expect(reason, `grass (${col}, ${row})`).toBeNull();
          grass++;
        } else {
          expect(reason, `path (${col}, ${row})`).not.toBeNull();
        }
      }
    }
    expect(grass).toBe(cols * rows - game.path.tiles.length);
  });

  it("refuses the start tile, the base tile and plain path tiles, and changes nothing", () => {
    const game = new Game();
    const { start, base } = game.grid;
    const plainPath = game.path.tiles[5];

    expect(game.placeTower("arrow", start.col, start.row)).toEqual({ ok: false, reason: "start" });
    expect(game.placeTower("arrow", base.col, base.row)).toEqual({ ok: false, reason: "base" });
    expect(game.placeTower("arrow", plainPath.col, plainPath.row)).toEqual({
      ok: false,
      reason: "path",
    });
    expect(game.money).toBe(200);
    expect(game.towers).toHaveLength(0);
  });

  it("refuses a tile that already has a tower, and changes nothing", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2);
    const result = game.placeTower("ice", 4, 2);
    expect(result).toEqual({ ok: false, reason: "occupied" });
    expect(game.money).toBe(150);
    expect(game.towers).toHaveLength(1);
    expect(game.towerAt(4, 2)?.type).toBe("arrow");
  });

  it.each([
    [-1, 0],
    [0, -1],
    [10, 0],
    [0, 8],
    [1.5, 2],
    [Number.NaN, 2],
  ])("refuses out-of-grid or fractional tile (%d, %d)", (col, row) => {
    const game = new Game();
    expect(game.placeTower("arrow", col, row)).toEqual({ ok: false, reason: "out_of_bounds" });
    expect(game.money).toBe(200);
  });

  it("refuses when money is below the cost, and changes nothing", () => {
    const game = new Game();
    game.placeTower("arrow", 4, 2); // $150
    game.placeTower("ice", 5, 2); // $75
    expect(game.money).toBe(75);

    const result = game.placeTower("cannon", 2, 4);
    expect(result).toEqual({ ok: false, reason: "insufficient_funds" });
    expect(game.money).toBe(75);
    expect(game.towers).toHaveLength(2);
    expect(game.towerAt(2, 4)).toBeUndefined();
  });

  it("accepts a purchase that spends exactly all the money", () => {
    const game = new Game();
    game.placeTower("cannon", 2, 4); // $100
    game.placeTower("cannon", 4, 2); // $0
    expect(game.money).toBe(0);
    expect(game.placeTower("arrow", 5, 2)).toEqual({ ok: false, reason: "insufficient_funds" });
    expect(game.money).toBe(0);
  });

  it("never lets money go below zero, however many placements are tried", () => {
    const game = new Game();
    const types: TowerTypeId[] = ["arrow", "ice", "cannon"];
    let i = 0;
    for (let row = 0; row < game.grid.rows; row++) {
      for (let col = 0; col < game.grid.cols; col++) {
        game.placeTower(types[i++ % 3], col, row);
        expect(game.money).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("refuses placement once the base is destroyed", () => {
    const game = new Game();
    game.baseHp = 0;
    expect(game.placeTower("arrow", 4, 2)).toEqual({ ok: false, reason: "game_over" });
    expect(game.money).toBe(200);
  });

  it("places a new tower at level 1 with its build cost invested", () => {
    const game = new Game();
    const result = game.placeTower("cannon", 4, 2);
    expect(result.ok && result.tower.level).toBe(1);
    expect(result.ok && result.tower.invested).toBe(100);
  });

  it("reset gives back $200 and removes towers so the tile is free again", () => {
    const game = new Game();
    game.placeTower("cannon", 4, 2);
    game.reset();
    expect(game.money).toBe(200);
    expect(game.towers).toHaveLength(0);
    expect(game.towerAt(4, 2)).toBeUndefined();
    expect(game.placeTower("arrow", 4, 2).ok).toBe(true);
  });
});
