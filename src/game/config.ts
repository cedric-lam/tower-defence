export interface TileCoord {
  col: number;
  row: number;
}

export const GRID_COLS = 10;
export const GRID_ROWS = 8;

export const BASE_MAX_HP = 10;
export const BASE_DAMAGE_PER_ENEMY = 1;

export const STARTING_MONEY = 200;

/** Repairing the base: the first repair costs this much. */
export const REPAIR_BASE_PRICE = 20;
/** Each repair already bought raises the next price by this much, for the whole game. */
export const REPAIR_PRICE_STEP = 10;
/** Base HP one repair gives back. */
export const REPAIR_HP = 1;

/** Dollars paid when a wave ends with the base still standing. */
export const WAVE_CLEAR_BONUS = 50;

/** Longest simulation slice in seconds. Larger frames (or x2 speed) are split into slices this size or less. */
export const MAX_STEP = 1 / 30;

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
