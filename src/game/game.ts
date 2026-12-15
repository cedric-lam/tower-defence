import {
  BASE_DAMAGE_PER_ENEMY,
  BASE_MAX_HP,
  ENEMY_SPEED,
  GRID_COLS,
  GRID_ROWS,
  PATH_WAYPOINTS,
} from "./config";
import { Grid } from "./grid";
import { Path, type GridPoint } from "./path";

export interface Enemy {
  readonly id: number;
  /** Tiles walked along the path. */
  distance: number;
  /** Current position in grid units. */
  position: GridPoint;
}

export class Game {
  readonly path = new Path(PATH_WAYPOINTS, GRID_COLS, GRID_ROWS);
  readonly grid = new Grid(GRID_COLS, GRID_ROWS, this.path);
  readonly baseMaxHp = BASE_MAX_HP;

  baseHp = BASE_MAX_HP;
  enemies: Enemy[] = [];

  private nextEnemyId = 1;

  get isBaseDestroyed(): boolean {
    return this.baseHp <= 0;
  }

  spawnEnemy(): void {
    if (this.isBaseDestroyed) return;
    this.enemies.push({
      id: this.nextEnemyId++,
      distance: 0,
      position: this.path.positionAt(0),
    });
  }

  update(dt: number): void {
    const survivors: Enemy[] = [];
    for (const enemy of this.enemies) {
      enemy.distance += ENEMY_SPEED * dt;
      if (enemy.distance >= this.path.length) {
        this.damageBase(BASE_DAMAGE_PER_ENEMY);
      } else {
        enemy.position = this.path.positionAt(enemy.distance);
        survivors.push(enemy);
      }
    }
    this.enemies = survivors;
  }

  reset(): void {
    this.baseHp = BASE_MAX_HP;
    this.enemies = [];
  }

  private damageBase(amount: number): void {
    this.baseHp = Math.max(0, this.baseHp - amount);
  }
}
