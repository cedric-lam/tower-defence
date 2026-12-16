import { BASE_UPGRADED_MAX_HP, BASE_UPGRADE_AFTER_WAVE } from "./game/config";
import type { Game } from "./game/game";
import type { TowerTypeId } from "./game/towers";

/** [type, column, row, level] */
type Tower = readonly [TowerTypeId, number, number, number];

/** The defence of the suggested plan before wave 11: the layout that beats waves 1 to 10. */
const LAYOUT_WAVE_10: readonly Tower[] = [
  ["arrow", 4, 2, 3], ["arrow", 3, 4, 3], ["ice", 3, 2, 2], ["arrow", 2, 2, 1], ["cannon", 5, 2, 3], ["cannon", 6, 2, 1],
  ["cannon", 3, 5, 1], ["cannon", 2, 4, 3], ["cannon", 7, 2, 2], ["cannon", 4, 4, 1], ["cannon", 6, 4, 3],
];

/** The defence of the suggested plan before wave 20: 30 towers, all at level 3. */
const LAYOUT_WAVE_20: readonly Tower[] = [
  ["arrow", 4, 2, 3], ["arrow", 3, 4, 3], ["ice", 3, 2, 3], ["arrow", 2, 2, 3], ["cannon", 5, 2, 3], ["cannon", 6, 2, 3],
  ["cannon", 3, 5, 3], ["cannon", 2, 4, 3], ["cannon", 7, 2, 3], ["cannon", 4, 4, 3], ["cannon", 6, 4, 3], ["ice", 5, 4, 3],
  ["cannon", 5, 5, 3], ["arrow", 7, 4, 3], ["ice", 4, 5, 3], ["cannon", 6, 5, 3], ["cannon", 2, 5, 3], ["arrow", 8, 4, 3],
  ["cannon", 7, 5, 3], ["arrow", 8, 5, 3], ["ice", 6, 7, 3], ["arrow", 5, 7, 3], ["cannon", 4, 7, 3], ["arrow", 1, 2, 3],
  ["cannon", 0, 3, 3], ["arrow", 8, 7, 3], ["ice", 7, 7, 3], ["cannon", 3, 7, 3], ["ice", 2, 7, 3], ["arrow", 9, 5, 3],
];

/**
 * Helpers for checking the game by hand from the browser console. Only the dev server has them
 * (`npm run dev`); they are not in the production build. They set the game's state directly, which the
 * game itself never does.
 */
export interface DevTools {
  /** Start over, then get ready to start wave `n` with the defence the suggested plan has at that point. */
  jump(wave: number): string;
  /**
   * Set the base HP, from 0 (destroys the base and ends the game) up to its maximum right now: 10 before
   * wave 10 is cleared, 20 after. Without a value it only reports.
   */
  hp(value?: number): string;
  help(): string;
}

export function createDevTools(game: Game): DevTools {
  return {
    jump(wave: number): string {
      const n = Math.max(1, Math.min(game.totalWaves, Math.round(wave)));
      game.reset();
      const layout = n <= 10 ? (n === 1 ? [] : LAYOUT_WAVE_10) : LAYOUT_WAVE_20;
      game.money = 100_000;
      for (const [type, col, row, level] of layout) {
        game.placeTower(type, col, row);
        for (let i = 1; i < level; i++) game.upgradeTower(col, row);
      }
      game.money = 300;
      game.wave = n - 1;
      // Having reached wave 11 or later means wave 10 was cleared, so the base has its upgrade.
      if (n > BASE_UPGRADE_AFTER_WAVE) {
        game.baseMaxHp = BASE_UPGRADED_MAX_HP;
        game.baseHp = BASE_UPGRADED_MAX_HP;
      }
      return `Ready for wave ${n} with ${layout.length} towers, base ${game.baseHp} / ${game.baseMaxHp}. Press Start wave ${n}.`;
    },
    hp(value?: number): string {
      if (value !== undefined) game.baseHp = Math.max(0, Math.min(game.baseMaxHp, Math.round(value)));
      return `Base HP is ${game.baseHp} / ${game.baseMaxHp}.`;
    },
    help(): string {
      return [
        "td.jump(10)  get ready for wave 10 (the boss) with the wave 10 defence",
        "td.jump(20)  get ready for wave 20 (the Titan) with the full 30-tower defence",
        "td.hp(0)     destroy the base; td.hp(1) .. td.hp(10) show the damage states (up to 20 once wave 10 is cleared)",
        "td.hp()      report the base HP and its current maximum",
        "td.game      the game state, td.renderer the view",
      ].join("\n");
    },
  };
}
