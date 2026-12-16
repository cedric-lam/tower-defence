import { Game } from "../../src/game/game";
import { buildCost, upgradeCost, type TowerTypeId } from "../../src/game/towers";

/** A purchase: build a tower, or upgrade the tower on a tile. */
export type Buy =
  | { readonly kind: "build"; readonly type: TowerTypeId; readonly col: number; readonly row: number }
  | { readonly kind: "upgrade"; readonly col: number; readonly row: number };

export const build = (type: TowerTypeId, col: number, row: number): Buy => ({ kind: "build", type, col, row });
export const upgrade = (col: number, row: number): Buy => ({ kind: "upgrade", col, row });

export interface WaveReport {
  readonly wave: number;
  readonly moneyBefore: number;
  /** Money left after the shopping and the repairs, as the wave starts. */
  readonly moneyAfterBuying: number;
  /** Money after the wave ended and paid its bounties and bonus. */
  readonly moneyAfterWave: number;
  readonly purchases: string[];
  /** Repairs bought before this wave, and what they cost together. */
  readonly repairs: number;
  readonly repairSpend: number;
  /** Base HP lost to enemies in this wave. The HP the wave 10 upgrade gives is not counted. */
  readonly leaks: number;
  readonly baseHpAfter: number;
  /** The base's maximum HP when the wave ended. */
  readonly baseMaxHpAfter: number;
  /** Damage dealt during this wave, by tower type. */
  readonly damage: Record<TowerTypeId, number>;
}

export interface GameReport {
  readonly won: boolean;
  /** Wave in which the base fell, or null. */
  readonly lostAtWave: number | null;
  readonly baseHp: number;
  /** Money left when the game ended. */
  readonly money: number;
  readonly waves: WaveReport[];
}

export interface PlayOptions {
  /** Feed frames of uneven length (1/90 s to 1/30 s) instead of steady 1/60 s ones. */
  readonly jitter?: boolean;
  readonly seed?: number;
  /**
   * Repair the base between waves with money the shopping list cannot use yet. The next item on the list
   * keeps its price in reserve, so repairing never delays a purchase.
   */
  readonly repairs?: boolean;
  /** Called after every update, so a test can watch the game as it plays. */
  readonly onStep?: (game: Game) => void;
}

/** Small deterministic random numbers for tests. */
export function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function priceOf(game: Game, buy: Buy): number {
  if (buy.kind === "build") return buildCost(buy.type);
  const tower = game.towerAt(buy.col, buy.row);
  return tower ? (upgradeCost(tower.type, tower.level) ?? Infinity) : Infinity;
}

/**
 * Play a whole game with a fixed shopping list. Before each wave the bot buys items from the
 * list in order, for as long as it can afford the next one. Then it starts the wave and plays it out.
 */
export function playGame(list: readonly Buy[], options: PlayOptions = {}): GameReport {
  const game = new Game();
  const rand = lcg(options.seed ?? 12345);
  const waves: WaveReport[] = [];
  let next = 0;

  while (game.canStartWave) {
    const moneyBefore = game.money;
    const purchases: string[] = [];
    while (next < list.length) {
      const buy = list[next];
      if (buy.kind === "upgrade" && !game.towerAt(buy.col, buy.row)) break;
      if (game.money < priceOf(game, buy)) break;
      const result =
        buy.kind === "build" ? game.placeTower(buy.type, buy.col, buy.row) : game.upgradeTower(buy.col, buy.row);
      if (!result.ok) throw new Error(`Shopping list item ${next} was refused: ${result.reason}`);
      purchases.push(buy.kind === "build" ? `${buy.type} (${buy.col},${buy.row})` : `upgrade (${buy.col},${buy.row})`);
      next++;
    }

    let repairs = 0;
    let repairSpend = 0;
    if (options.repairs) {
      const reserve = next < list.length ? priceOf(game, list[next]) : 0;
      while (game.baseHp < game.baseMaxHp && game.money >= game.repairCost + reserve) {
        const cost = game.repairCost;
        if (!game.repairBase().ok) break;
        repairs++;
        repairSpend += cost;
      }
    }

    const moneyAfterBuying = game.money;
    const hpBefore = game.baseHp;
    const maxBefore = game.baseMaxHp;
    const damageBefore = { ...game.damageDealt };
    game.startWave();
    let elapsed = 0;
    while (game.waveActive && !game.isOver && elapsed < 600) {
      const dt = options.jitter ? 1 / 90 + rand() * (1 / 30 - 1 / 90) : 1 / 60;
      game.update(dt);
      options.onStep?.(game);
      elapsed += dt;
    }
    waves.push({
      wave: game.wave,
      moneyBefore,
      moneyAfterBuying,
      moneyAfterWave: game.money,
      purchases,
      repairs,
      repairSpend,
      leaks: hpBefore + (game.baseMaxHp - maxBefore) - game.baseHp,
      baseHpAfter: game.baseHp,
      baseMaxHpAfter: game.baseMaxHp,
      damage: {
        arrow: game.damageDealt.arrow - damageBefore.arrow,
        ice: game.damageDealt.ice - damageBefore.ice,
        cannon: game.damageDealt.cannon - damageBefore.cannon,
      },
    });
    if (game.isOver) break;
  }

  return {
    won: game.status === "won",
    lostAtWave: game.status === "lost" ? game.wave : null,
    baseHp: game.baseHp,
    money: game.money,
    waves,
  };
}

/** The best spots for towers: each covers a lot of path. */
export const SPOTS: readonly (readonly [number, number])[] = [
  [4, 2], [3, 4], [3, 2], [5, 2], [6, 2], [3, 5], [2, 4], [7, 2], [4, 4], [6, 4], [5, 4], [2, 2],
];

/**
 * A random shopping list: it builds towers on the best spots in order and upgrades random ones.
 * `pick` chooses the tower type for each new tower.
 */
export function randomShoppingList(rand: () => number, pick: (roll: number) => TowerTypeId): Buy[] {
  const list: Buy[] = [];
  const levels = new Map<number, number>();
  for (let step = 0; step < 90; step++) {
    const builtCount = levels.size;
    if (builtCount < 2 || (builtCount < SPOTS.length && rand() < 0.3)) {
      const [col, row] = SPOTS[builtCount];
      levels.set(builtCount, 1);
      list.push(build(pick(rand()), col, row));
    } else {
      const index = Math.floor(rand() * builtCount);
      const level = levels.get(index) ?? 3;
      if (level < 3) {
        levels.set(index, level + 1);
        const [col, row] = SPOTS[index];
        list.push(upgrade(col, row));
      }
    }
  }
  return list;
}

/**
 * The suggested plan. It wins all 20 waves. Positions are (col, row). The comment on each line is the wave
 * it is bought before. It never moves a tower: relocating one did not help any of the layouts tried.
 */
export const SUGGESTED_PLAN: readonly Buy[] = [
  build("arrow", 4, 2), build("arrow", 3, 4), build("ice", 3, 2), // wave 1
  build("arrow", 2, 2), // wave 2
  build("cannon", 5, 2), // wave 3
  upgrade(3, 4), upgrade(5, 2), // wave 4
  upgrade(5, 2), // wave 5
  upgrade(3, 2), upgrade(3, 4), upgrade(4, 2), // wave 6
  build("cannon", 6, 2), build("cannon", 3, 5), // wave 7
  build("cannon", 2, 4), build("cannon", 7, 2), upgrade(7, 2), // wave 8
  build("cannon", 4, 4), build("cannon", 6, 4), upgrade(2, 4), // wave 9
  upgrade(2, 4), upgrade(4, 2), upgrade(6, 4), upgrade(6, 4), // wave 10
  upgrade(6, 2), upgrade(3, 5), upgrade(4, 4), upgrade(3, 2), build("ice", 5, 4), upgrade(6, 2), upgrade(3, 5), upgrade(4, 4), // wave 11
  upgrade(7, 2), build("cannon", 5, 5), build("arrow", 7, 4), upgrade(2, 2), // wave 12
  upgrade(2, 2), build("ice", 4, 5), upgrade(5, 4), upgrade(5, 5), // wave 13
  build("cannon", 6, 5), upgrade(7, 4), upgrade(5, 5), upgrade(6, 5), upgrade(4, 5), build("cannon", 2, 5), // wave 14
  build("arrow", 8, 4), upgrade(2, 5), upgrade(6, 5), upgrade(8, 4), upgrade(2, 5), upgrade(7, 4), // wave 15
  upgrade(5, 4), upgrade(4, 5), build("cannon", 7, 5), build("arrow", 8, 5), upgrade(7, 5), upgrade(8, 5), // wave 16
  upgrade(7, 5), upgrade(8, 4), upgrade(8, 5), build("ice", 6, 7), build("arrow", 5, 7), build("cannon", 4, 7), upgrade(6, 7), upgrade(5, 7), // wave 17
  upgrade(4, 7), upgrade(6, 7), upgrade(5, 7), upgrade(4, 7), build("arrow", 1, 2), build("cannon", 0, 3), upgrade(1, 2), upgrade(0, 3), // wave 18
  upgrade(1, 2), upgrade(0, 3), build("arrow", 8, 7), build("ice", 7, 7), build("cannon", 3, 7), upgrade(8, 7), upgrade(7, 7), upgrade(3, 7), upgrade(8, 7), // wave 19
  upgrade(7, 7), upgrade(3, 7), build("ice", 2, 7), build("arrow", 9, 5), upgrade(2, 7), upgrade(9, 5), upgrade(2, 7), upgrade(9, 5), // wave 20
];

/** How many items of the suggested plan are bought before wave 11. After these, the layout is the one that beats wave 10. */
export const SUGGESTED_PLAN_WAVE_10_ITEMS = 23;

/**
 * Money the plan has at the start of each wave. The bounties and bonuses add up the same way every run
 * until the first leak, which is in wave 16. Repairs use only money the plan cannot spend yet, so they do
 * not change these numbers.
 */
export const SUGGESTED_BUDGETS = [
  200, 95, 123, 121, 155, 204, 255, 358, 350, 450, 746, 363, 311, 534, 540, 452, 591, 634, 718, 883,
] as const;
