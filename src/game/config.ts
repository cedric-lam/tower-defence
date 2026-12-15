export interface TileCoord {
  col: number;
  row: number;
}

export const GRID_COLS = 10;
export const GRID_ROWS = 8;

export const BASE_MAX_HP = 10;
export const BASE_DAMAGE_PER_ENEMY = 1;

export const STARTING_MONEY = 200;

/** Enemy speed in tiles per second. */
export const ENEMY_SPEED = 1.5;
export const ENEMY_MAX_HP = 10;
/** Dollars paid when tower damage kills an enemy. */
export const ENEMY_BOUNTY = 20;

/**
 * The one fixed path. Consecutive waypoints share a row or a column.
 * First waypoint is the enemy entrance, last waypoint is the base.
 */
export const PATH_WAYPOINTS: readonly TileCoord[] = [
  { col: 0, row: 1 },
  { col: 8, row: 1 },
  { col: 8, row: 3 },
  { col: 1, row: 3 },
  { col: 1, row: 6 },
  { col: 9, row: 6 },
];
