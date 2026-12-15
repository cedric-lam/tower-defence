export type TowerTypeId = "arrow" | "ice" | "cannon";

export interface TowerSpec {
  readonly id: TowerTypeId;
  readonly name: string;
  /** Price in dollars. */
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
  /** One line for the HUD tooltip. */
  readonly description: string;
}

export const TOWER_SPECS: Readonly<Record<TowerTypeId, TowerSpec>> = {
  arrow: {
    id: "arrow",
    name: "Arrow",
    cost: 50,
    range: 2.6,
    fireInterval: 0.4,
    damage: 2,
    projectileSpeed: 12,
    description: "Fast single-target shots",
  },
  ice: {
    id: "ice",
    name: "Ice",
    cost: 75,
    range: 2.3,
    fireInterval: 0.9,
    damage: 1,
    projectileSpeed: 9,
    slowMultiplier: 0.5,
    slowDuration: 2,
    description: "Slows the enemy it hits to half speed for 2 s",
  },
  cannon: {
    id: "cannon",
    name: "Cannon",
    cost: 100,
    range: 3,
    fireInterval: 1.8,
    damage: 6,
    projectileSpeed: 5,
    splashRadius: 1.1,
    description: "Slow shots that damage every enemy near the impact",
  },
};

/** Order shown in the HUD. */
export const TOWER_ORDER: readonly TowerTypeId[] = ["arrow", "ice", "cannon"];
