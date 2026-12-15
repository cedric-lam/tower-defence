import {
  BASE_DAMAGE_PER_ENEMY,
  BASE_MAX_HP,
  ENEMY_BOUNTY,
  ENEMY_MAX_HP,
  ENEMY_SPEED,
  GRID_COLS,
  GRID_ROWS,
  PATH_WAYPOINTS,
  STARTING_MONEY,
} from "./config";
import { Grid } from "./grid";
import { Path, type GridPoint } from "./path";
import { TOWER_SPECS, type TowerSpec, type TowerTypeId } from "./towers";

export interface Enemy {
  readonly id: number;
  /** Tiles walked along the path. */
  distance: number;
  /** Current position in grid units. */
  position: GridPoint;
  hp: number;
  readonly maxHp: number;
  /** Seconds of slow left. The enemy is slowed while this is above 0. */
  slowRemaining: number;
  /** Speed multiplier that applies while slowed. */
  slowMultiplier: number;
}

export interface Tower {
  readonly id: number;
  readonly type: TowerTypeId;
  readonly col: number;
  readonly row: number;
  /** Seconds until the tower may fire again. */
  cooldown: number;
}

export interface Projectile {
  readonly id: number;
  readonly type: TowerTypeId;
  /** Current position in grid units. */
  position: GridPoint;
  readonly targetId: number;
  /** Last known target position. Used when the target has already gone. */
  targetPosition: GridPoint;
}

export type PlacementFailure =
  | "game_over"
  | "out_of_bounds"
  | "start"
  | "base"
  | "path"
  | "occupied"
  | "insufficient_funds";

export type PlacementResult =
  | { readonly ok: true; readonly tower: Tower }
  | { readonly ok: false; readonly reason: PlacementFailure };

export function isSlowed(enemy: Enemy): boolean {
  return enemy.slowRemaining > 0;
}

function distanceBetween(a: GridPoint, b: GridPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class Game {
  readonly path = new Path(PATH_WAYPOINTS, GRID_COLS, GRID_ROWS);
  readonly grid = new Grid(GRID_COLS, GRID_ROWS, this.path);
  readonly baseMaxHp = BASE_MAX_HP;

  baseHp = BASE_MAX_HP;
  money = STARTING_MONEY;
  kills = 0;
  enemies: Enemy[] = [];
  towers: Tower[] = [];
  projectiles: Projectile[] = [];

  private nextEnemyId = 1;
  private nextTowerId = 1;
  private nextProjectileId = 1;
  private readonly towerTiles = new Map<string, Tower>();

  get isBaseDestroyed(): boolean {
    return this.baseHp <= 0;
  }

  spawnEnemy(): void {
    if (this.isBaseDestroyed) return;
    this.enemies.push({
      id: this.nextEnemyId++,
      distance: 0,
      position: this.path.positionAt(0),
      hp: ENEMY_MAX_HP,
      maxHp: ENEMY_MAX_HP,
      slowRemaining: 0,
      slowMultiplier: 1,
    });
  }

  towerAt(col: number, row: number): Tower | undefined {
    return this.towerTiles.get(`${col},${row}`);
  }

  /** Why a tower could not be placed here, or null if it can. Changes nothing. */
  checkPlacement(type: TowerTypeId, col: number, row: number): PlacementFailure | null {
    if (this.isBaseDestroyed) return "game_over";
    if (
      !Number.isInteger(col) ||
      !Number.isInteger(row) ||
      col < 0 ||
      col >= this.grid.cols ||
      row < 0 ||
      row >= this.grid.rows
    ) {
      return "out_of_bounds";
    }
    if (col === this.grid.start.col && row === this.grid.start.row) return "start";
    if (col === this.grid.base.col && row === this.grid.base.row) return "base";
    if (this.grid.tileAt(col, row) === "path") return "path";
    if (this.towerAt(col, row)) return "occupied";
    if (this.money < TOWER_SPECS[type].cost) return "insufficient_funds";
    return null;
  }

  /** Place a tower and pay for it, or refuse and change nothing. */
  placeTower(type: TowerTypeId, col: number, row: number): PlacementResult {
    const reason = this.checkPlacement(type, col, row);
    if (reason) return { ok: false, reason };

    const tower: Tower = { id: this.nextTowerId++, type, col, row, cooldown: 0 };
    this.money -= TOWER_SPECS[type].cost;
    this.towers.push(tower);
    this.towerTiles.set(`${col},${row}`, tower);
    return { ok: true, tower };
  }

  update(dt: number): void {
    this.updateEnemies(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
  }

  reset(): void {
    this.baseHp = BASE_MAX_HP;
    this.money = STARTING_MONEY;
    this.kills = 0;
    this.enemies = [];
    this.towers = [];
    this.projectiles = [];
    this.towerTiles.clear();
  }

  // ---- Enemies ----

  private updateEnemies(dt: number): void {
    const survivors: Enemy[] = [];
    for (const enemy of this.enemies) {
      const speed = ENEMY_SPEED * (isSlowed(enemy) ? enemy.slowMultiplier : 1);
      enemy.distance += speed * dt;
      enemy.slowRemaining = Math.max(0, enemy.slowRemaining - dt);
      if (enemy.distance >= this.path.length) {
        this.damageBase(BASE_DAMAGE_PER_ENEMY);
      } else {
        enemy.position = this.path.positionAt(enemy.distance);
        survivors.push(enemy);
      }
    }
    this.enemies = survivors;
  }

  private damageBase(amount: number): void {
    this.baseHp = Math.max(0, this.baseHp - amount);
  }

  /** Remove enemies at 0 HP or less. Each one pays its bounty once. */
  private collectKills(): void {
    const alive: Enemy[] = [];
    for (const enemy of this.enemies) {
      if (enemy.hp > 0) {
        alive.push(enemy);
      } else {
        this.kills += 1;
        this.money += ENEMY_BOUNTY;
      }
    }
    this.enemies = alive;
  }

  // ---- Towers ----

  private updateTowers(dt: number): void {
    for (const tower of this.towers) {
      tower.cooldown = Math.max(0, tower.cooldown - dt);
      if (tower.cooldown > 0) continue;

      const spec = TOWER_SPECS[tower.type];
      const target = this.pickTarget(tower, spec);
      if (!target) continue;

      this.projectiles.push({
        id: this.nextProjectileId++,
        type: tower.type,
        position: { x: tower.col, y: tower.row },
        targetId: target.id,
        targetPosition: { ...target.position },
      });
      tower.cooldown = spec.fireInterval;
    }
  }

  /** The in-range enemy that is furthest along the path. */
  private pickTarget(tower: Tower, spec: TowerSpec): Enemy | undefined {
    const origin = { x: tower.col, y: tower.row };
    let best: Enemy | undefined;
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      if (distanceBetween(origin, enemy.position) > spec.range) continue;
      if (!best || enemy.distance > best.distance) best = enemy;
    }
    return best;
  }

  // ---- Projectiles ----

  private updateProjectiles(dt: number): void {
    const flying: Projectile[] = [];
    for (const projectile of this.projectiles) {
      const spec = TOWER_SPECS[projectile.type];
      const target = this.enemies.find(
        (e) => e.id === projectile.targetId && e.hp > 0,
      );

      if (target) {
        projectile.targetPosition = { ...target.position };
      } else if (spec.splashRadius === undefined) {
        // Single-target shot whose target is gone: it vanishes without damage.
        continue;
      }

      const dx = projectile.targetPosition.x - projectile.position.x;
      const dy = projectile.targetPosition.y - projectile.position.y;
      const remaining = Math.hypot(dx, dy);
      const step = spec.projectileSpeed * dt;

      if (remaining <= step) {
        this.impact(spec, target, projectile.targetPosition);
        this.collectKills();
      } else {
        projectile.position = {
          x: projectile.position.x + (dx / remaining) * step,
          y: projectile.position.y + (dy / remaining) * step,
        };
        flying.push(projectile);
      }
    }
    this.projectiles = flying;
  }

  private impact(spec: TowerSpec, target: Enemy | undefined, point: GridPoint): void {
    if (spec.splashRadius !== undefined) {
      for (const enemy of this.enemies) {
        if (enemy.hp > 0 && distanceBetween(enemy.position, point) <= spec.splashRadius) {
          this.hit(enemy, spec);
        }
      }
    } else if (target) {
      this.hit(target, spec);
    }
  }

  private hit(enemy: Enemy, spec: TowerSpec): void {
    enemy.hp -= spec.damage;
    if (spec.slowDuration !== undefined && spec.slowMultiplier !== undefined) {
      // Refresh, never stack.
      enemy.slowRemaining = spec.slowDuration;
      enemy.slowMultiplier = spec.slowMultiplier;
    }
  }
}
