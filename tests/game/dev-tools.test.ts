import { describe, expect, it } from "vitest";
import { createDevTools } from "../../src/dev-tools";
import { Game } from "../../src/game/game";

// The dev helpers only touch the Game's public fields, so they need no browser.
describe("td.hp across both maximums", () => {
  it("sets 0 to 10 before wave 10 is cleared and clamps to the maximum of 10", () => {
    const game = new Game();
    const td = createDevTools(game);
    expect(td.hp(4)).toBe("Base HP is 4 / 10.");
    expect(game.baseHp).toBe(4);
    td.hp(15);
    expect(game.baseHp).toBe(10);
    td.hp(-3);
    expect(game.baseHp).toBe(0);
    expect(game.status).toBe("lost");
  });

  it("sets 0 to 20 once the base is upgraded and clamps to 20", () => {
    const game = new Game();
    const td = createDevTools(game);
    td.jump(11);
    expect([game.baseHp, game.baseMaxHp]).toEqual([20, 20]);
    expect(td.hp(15)).toBe("Base HP is 15 / 20.");
    td.hp(25);
    expect(game.baseHp).toBe(20);
    td.hp(1);
    expect(game.baseHp).toBe(1);
    td.hp(0);
    expect(game.status).toBe("lost");
  });

  it("reports without a value", () => {
    const game = new Game();
    const td = createDevTools(game);
    expect(td.hp()).toBe("Base HP is 10 / 10.");
    td.jump(20);
    expect(td.hp()).toBe("Base HP is 20 / 20.");
  });

  it("jump gives the 10 HP base up to wave 10 and the 20 HP base from wave 11", () => {
    const game = new Game();
    const td = createDevTools(game);
    for (const wave of [1, 5, 10]) {
      td.jump(wave);
      expect([game.baseHp, game.baseMaxHp], `wave ${wave}`).toEqual([10, 10]);
      expect(game.wave).toBe(wave - 1);
      expect(game.canStartWave).toBe(true);
    }
    for (const wave of [11, 15, 20]) {
      td.jump(wave);
      expect([game.baseHp, game.baseMaxHp], `wave ${wave}`).toEqual([20, 20]);
      expect(game.wave).toBe(wave - 1);
      expect(game.canStartWave).toBe(true);
    }
  });

  it("jumping back down returns to the 10 HP base", () => {
    const game = new Game();
    const td = createDevTools(game);
    td.jump(20);
    td.jump(3);
    expect([game.baseHp, game.baseMaxHp]).toEqual([10, 10]);
  });

  it("a wave started after td.jump(10) upgrades the base when it is cleared", () => {
    const game = new Game();
    const td = createDevTools(game);
    td.jump(10);
    td.hp(7);
    game.startWave();
    let guard = 0;
    while (game.waveActive && guard++ < 60 * 300) {
      game.update(1 / 60);
      game.enemies = [];
    }
    expect([game.baseHp, game.baseMaxHp]).toEqual([17, 20]);
  });
});
