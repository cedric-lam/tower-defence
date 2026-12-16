export type TowerTypeId = "arrow" | "ice" | "cannon";

/** Stats of one tower level. */
export interface TowerLevelSpec {
  /** Price to buy this level. For level 1 this is the build cost, for later levels the upgrade cost. */
  readonly cost: number;
  /** Targeting range in grid units, from the tower tile centre. */
  readonly range: number;
  /** Seconds between shots. */
  readonly fireInterval: number;
  /** Damage dealt to each enemy hit. */
  readonly damage: number;
  /** Projectile speed in tiles per second. */
  readonly projectileSpeed: number;
  /** Ice only: speed multiplier while slowed (0.5 = half speed). */
  readonly slowMultiplier?: number;
  /** Ice only: seconds the slow lasts after a hit. */
  readonly slowDuration?: number;
  /** Cannon only: radius in grid units around the impact point. */
  readonly splashRadius?: number;
}

export interface TowerSpec {
  readonly id: TowerTypeId;
  readonly name: string;
  /** One line for the HUD tooltip. */
  readonly description: string;
  /** Index 0 is level 1. */
  readonly levels: readonly TowerLevelSpec[];
}

export const TOWER_SPECS: Readonly<Record<TowerTypeId, TowerSpec>> = {
  arrow: {
    id: "arrow",
    name: "Arrow",
    description: "Fast single-target shots. Best against fast enemies and lone targets.",
    levels: [
      { cost: 50, range: 2.6, fireInterval: 0.5, damage: 3, projectileSpeed: 12 },
      { cost: 40, range: 2.8, fireInterval: 0.45, damage: 4, projectileSpeed: 12 },
      { cost: 70, range: 3, fireInterval: 0.4, damage: 4, projectileSpeed: 12 },
    ],
  },
  ice: {
    id: "ice",
    name: "Ice",
    description: "Slows the enemy it hits. Makes every other tower more effective.",
    levels: [
      { cost: 75, range: 2.3, fireInterval: 0.9, damage: 1, projectileSpeed: 9, slowMultiplier: 0.5, slowDuration: 2 },
      { cost: 50, range: 2.5, fireInterval: 0.8, damage: 1, projectileSpeed: 9, slowMultiplier: 0.4, slowDuration: 2.5 },
      { cost: 70, range: 2.7, fireInterval: 0.7, damage: 2, projectileSpeed: 9, slowMultiplier: 0.35, slowDuration: 3 },
    ],
  },
  cannon: {
    id: "cannon",
    name: "Cannon",
    description: "Slow shots that hit every enemy near the impact. Best against clumps and heavy enemies.",
    levels: [
      { cost: 100, range: 3, fireInterval: 1.9, damage: 8, projectileSpeed: 5, splashRadius: 1.2 },
      { cost: 80, range: 3.1, fireInterval: 1.8, damage: 12, projectileSpeed: 5, splashRadius: 1.35 },
      { cost: 120, range: 3.2, fireInterval: 1.7, damage: 18, projectileSpeed: 5, splashRadius: 1.5 },
    ],
  },
};

/** Order shown in the HUD. */
export const TOWER_ORDER: readonly TowerTypeId[] = ["arrow", "ice", "cannon"];

export const MAX_TOWER_LEVEL = 3;

/** Percent of everything spent on a tower that selling returns. */
export const SELL_REFUND_PERCENT = 70;

/** Percent of everything spent on a tower that moving it costs. */
export const MOVE_FEE_PERCENT = 10;

/**
 * Fee for moving a tower that has had `invested` dollars spent on it. Rounded to the nearest dollar,
 * with .5 rounding up. The fee is not added to what is invested, so it never raises the sell value.
 */
export function moveFee(invested: number): number {
  return Math.round((invested * MOVE_FEE_PERCENT) / 100);
}

/** Stats for a tower type at a level (1 to 3). */
export function towerStats(type: TowerTypeId, level: number): TowerLevelSpec {
  return TOWER_SPECS[type].levels[level - 1];
}

/** Price to build a new tower of this type. */
export function buildCost(type: TowerTypeId): number {
  return TOWER_SPECS[type].levels[0].cost;
}

/** Price to go from `level` to the next one, or null at the maximum level. */
export function upgradeCost(type: TowerTypeId, level: number): number | null {
  return level >= MAX_TOWER_LEVEL ? null : TOWER_SPECS[type].levels[level].cost;
}

/** Refund for selling a tower that has had `invested` dollars spent on it. Whole dollars, rounded down. */
export function sellValue(invested: number): number {
  return Math.floor((invested * SELL_REFUND_PERCENT) / 100);
}
