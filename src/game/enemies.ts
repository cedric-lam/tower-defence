export type EnemyTypeId = "infantry" | "fast" | "heavy" | "boss" | "titan";

export interface EnemySpec {
  readonly id: EnemyTypeId;
  readonly name: string;
  readonly maxHp: number;
  /** Tiles per second. */
  readonly speed: number;
  /** Dollars paid when tower damage kills it. */
  readonly bounty: number;
  /** Base HP it costs when it reaches the base. It pays no bounty then. */
  readonly baseDamage: number;
}

export const ENEMY_SPECS: Readonly<Record<EnemyTypeId, EnemySpec>> = {
  infantry: { id: "infantry", name: "Infantry", maxHp: 14, speed: 1.5, bounty: 4, baseDamage: 1 },
  fast: { id: "fast", name: "Fast", maxHp: 15, speed: 3.9, bounty: 3, baseDamage: 1 },
  heavy: { id: "heavy", name: "Heavy", maxHp: 200, speed: 0.9, bounty: 15, baseDamage: 1 },
  boss: { id: "boss", name: "Boss", maxHp: 2000, speed: 0.7, bounty: 250, baseDamage: 1 },
  /** The final boss, on wave 20. */
  titan: { id: "titan", name: "Titan", maxHp: 9000, speed: 0.6, bounty: 400, baseDamage: 5 },
};
