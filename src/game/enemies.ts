export type EnemyTypeId = "infantry" | "fast" | "heavy" | "boss";

export interface EnemySpec {
  readonly id: EnemyTypeId;
  readonly name: string;
  readonly maxHp: number;
  /** Tiles per second. */
  readonly speed: number;
  /** Dollars paid when tower damage kills it. */
  readonly bounty: number;
}

export const ENEMY_SPECS: Readonly<Record<EnemyTypeId, EnemySpec>> = {
  infantry: { id: "infantry", name: "Infantry", maxHp: 14, speed: 1.5, bounty: 4 },
  fast: { id: "fast", name: "Fast", maxHp: 15, speed: 3.9, bounty: 3 },
  heavy: { id: "heavy", name: "Heavy", maxHp: 200, speed: 0.9, bounty: 15 },
  boss: { id: "boss", name: "Boss", maxHp: 2000, speed: 0.7, bounty: 250 },
};
