import {
  BASE_DAMAGE_PER_ENEMY,
  BASE_MAX_HP,
  GRID_COLS,
  GRID_ROWS,
  MAX_STEP,
  PATH_WAYPOINTS,
  STARTING_MONEY,
  WAVE_CLEAR_BONUS,
} from "./config";
import { ENEMY_SPECS, type EnemyTypeId } from "./enemies";
import { Grid } from "./grid";
import { Path, type GridPoint } from "./path";
import {
  buildCost,
  sellValue,
  towerStats,
  upgradeCost,
  type TowerLevelSpec,
  type TowerTypeId,
} from "./towers";
import { WAVES, spawnSchedule, type SpawnEvent } from "./waves";

export interface Enemy {
  readonly id: number;
  readonly type: EnemyTypeId;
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
  /** 1 to 3. */
  level: number;
  /** Everything spent on this tower: build cost plus upgrades. */
  invested: number;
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
  /** Stats at the moment of firing. Later upgrades or a sale do not change a shot in flight. */
  readonly stats: TowerLevelSpec;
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

export type UpgradeFailure = "game_over" | "no_tower" | "max_level" | "insufficient_funds";

export type UpgradeResult =
  | { readonly ok: true; readonly tower: Tower; readonly cost: number }
  | { readonly ok: false; readonly reason: UpgradeFailure };

export type SellFailure = "game_over" | "no_tower";

export type SellResult =
  | { readonly ok: true; readonly refund: number }
  | { readonly ok: false; readonly reason: SellFailure };

export type GameStatus = "playing" | "won" | "lost";

export type GameSpeed = 1 | 2;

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
  readonly totalWaves = WAVES.length;

  baseHp = BASE_MAX_HP;
  money = STARTING_MONEY;
  kills = 0;
  enemies: Enemy[] = [];
  towers: Tower[] = [];
  projectiles: Projectile[] = [];

  /** Number of the wave that is running, or the last one that ran. 0 before the first wave. */
  wave = 0;
  waveActive = false;
  /** How many waves have ended with the base standing. Each paid the wave-clear bonus. */
  wavesCleared = 0;

  paused = false;
  speed: GameSpeed = 1;

  /** Damage that actually took HP off enemies, by tower type. Overkill is not counted. */
  damageDealt: Record<TowerTypeId, number> = { arrow: 0, ice: 0, cannon: 0 };

  private won = false;
  private spawnQueue: SpawnEvent[] = [];
  private waveTime = 0;
  private nextEnemyId = 1;
  private nextTowerId = 1;
  private nextProjectileId = 1;
  private readonly towerTiles = new Map<string, Tower>();

  get isBaseDestroyed(): boolean {
    return this.baseHp <= 0;
  }

  get status(): GameStatus {
    if (this.isBaseDestroyed) return "lost";
    return this.won ? "won" : "playing";
  }

  get isOver(): boolean {
    return this.status !== "playing";
  }

  get canStartWave(): boolean {
    return !this.isOver && !this.waveActive && this.wave < this.totalWaves;
  }

  /** Start the next wave. Returns false when a wave is running or the game is over. */
  startWave(): boolean {
    if (!this.canStartWave) return false;
    this.wave += 1;
    this.waveActive = true;
    this.waveTime = 0;
    this.spawnQueue = spawnSchedule(WAVES[this.wave - 1]);
    return true;
  }

  /** Spawn one enemy at the start of the path. Used by the test button and by waves. */
  spawnEnemy(type: EnemyTypeId = "infantry"): void {
    if (this.isOver) return;
    this.addEnemy(type, 0);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  setSpeed(speed: GameSpeed): void {
    this.speed = speed;
  }

  // ---- Towers ----

  towerAt(col: number, row: number): Tower | undefined {
    return this.towerTiles.get(`${col},${row}`);
  }

  /** Why a tower could not be placed here, or null if it can. Changes nothing. */
  checkPlacement(type: TowerTypeId, col: number, row: number): PlacementFailure | null {
    if (this.isOver) return "game_over";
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
    if (this.money < buildCost(type)) return "insufficient_funds";
    return null;
  }

  /** Place a tower and pay for it, or refuse and change nothing. */
  placeTower(type: TowerTypeId, col: number, row: number): PlacementResult {
    const reason = this.checkPlacement(type, col, row);
    if (reason) return { ok: false, reason };

    const cost = buildCost(type);
    const tower: Tower = {
      id: this.nextTowerId++,
      type,
      col,
      row,
      level: 1,
      invested: cost,
      cooldown: 0,
    };
    this.money -= cost;
    this.towers.push(tower);
    this.towerTiles.set(`${col},${row}`, tower);
    return { ok: true, tower };
  }

  /** Price of the next upgrade for a tower, or null at the maximum level. */
  upgradeCostFor(tower: Tower): number | null {
    return upgradeCost(tower.type, tower.level);
  }

  /** What selling this tower would pay right now. */
  sellValueFor(tower: Tower): number {
    return sellValue(tower.invested);
  }

  /** Raise the tower on this tile by one level and pay for it, or refuse and change nothing. */
  upgradeTower(col: number, row: number): UpgradeResult {
    if (this.isOver) return { ok: false, reason: "game_over" };
    const tower = this.towerAt(col, row);
    if (!tower) return { ok: false, reason: "no_tower" };
    const cost = upgradeCost(tower.type, tower.level);
    if (cost === null) return { ok: false, reason: "max_level" };
    if (this.money < cost) return { ok: false, reason: "insufficient_funds" };

    this.money -= cost;
    tower.level += 1;
    tower.invested += cost;
    return { ok: true, tower, cost };
  }

  /** Remove the tower on this tile and pay back its sell value. */
  sellTower(col: number, row: number): SellResult {
    if (this.isOver) return { ok: false, reason: "game_over" };
    const tower = this.towerAt(col, row);
    if (!tower) return { ok: false, reason: "no_tower" };

    const refund = sellValue(tower.invested);
    this.money += refund;
    this.towers = this.towers.filter((t) => t.id !== tower.id);
    this.towerTiles.delete(`${col},${row}`);
    return { ok: true, refund };
  }

  // ---- Time ----

  /**
   * Advance the game by `dt` real seconds. Paused or finished games do not move.
   * At x2 speed twice the time passes. Time is cut into slices of at most MAX_STEP, so a
   * long frame or x2 speed gives the same outcome as many short frames.
   */
  update(dt: number): void {
    if (this.paused || this.isOver) return;
    const scaled = dt * this.speed;
    if (scaled <= 0) return;

    const slices = Math.max(1, Math.ceil(scaled / MAX_STEP - 1e-9));
    const slice = scaled / slices;
    for (let i = 0; i < slices && !this.isOver; i++) {
      this.step(slice);
    }
  }

  reset(): void {
    this.baseHp = BASE_MAX_HP;
    this.money = STARTING_MONEY;
    this.kills = 0;
    this.enemies = [];
    this.towers = [];
    this.projectiles = [];
    this.towerTiles.clear();
    this.wave = 0;
    this.waveActive = false;
    this.wavesCleared = 0;
    this.paused = false;
    this.damageDealt = { arrow: 0, ice: 0, cannon: 0 };
    this.won = false;
    this.spawnQueue = [];
    this.waveTime = 0;
  }

  private step(dt: number): void {
    this.updateEnemies(dt);
    this.updateWaveSpawns(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.checkWaveEnd();
  }

  // ---- Waves ----

  private updateWaveSpawns(dt: number): void {
    if (!this.waveActive) return;
    this.waveTime += dt;
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].time <= this.waveTime) {
      const event = this.spawnQueue.shift() as SpawnEvent;
      // Start the enemy where it would be had it spawned at its exact time inside this slice.
      const head = (this.waveTime - event.time) * ENEMY_SPECS[event.type].speed;
      this.addEnemy(event.type, head);
    }
  }

  private checkWaveEnd(): void {
    if (!this.waveActive || this.isBaseDestroyed) return;
    if (this.spawnQueue.length > 0 || this.enemies.length > 0) return;

    this.waveActive = false;
    this.wavesCleared += 1;
    this.money += WAVE_CLEAR_BONUS;
    if (this.wave >= this.totalWaves) this.won = true;
  }

  // ---- Enemies ----

  private addEnemy(type: EnemyTypeId, distance: number): void {
    const spec = ENEMY_SPECS[type];
    this.enemies.push({
      id: this.nextEnemyId++,
      type,
      distance,
      position: this.path.positionAt(distance),
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      slowRemaining: 0,
      slowMultiplier: 1,
    });
  }

  private updateEnemies(dt: number): void {
    const survivors: Enemy[] = [];
    for (const enemy of this.enemies) {
      const speed = ENEMY_SPECS[enemy.type].speed * (isSlowed(enemy) ? enemy.slowMultiplier : 1);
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
        this.money += ENEMY_SPECS[enemy.type].bounty;
      }
    }
    this.enemies = alive;
  }

  // ---- Towers ----

  private updateTowers(dt: number): void {
    for (const tower of this.towers) {
      tower.cooldown = Math.max(0, tower.cooldown - dt);
      if (tower.cooldown > 0) continue;

      const stats = towerStats(tower.type, tower.level);
      const target = this.pickTarget(tower, stats);
      if (!target) continue;

      this.projectiles.push({
        id: this.nextProjectileId++,
        type: tower.type,
        position: { x: tower.col, y: tower.row },
        targetId: target.id,
        targetPosition: { ...target.position },
        stats,
      });
      tower.cooldown = stats.fireInterval;
    }
  }

  /** The in-range enemy that is furthest along the path. */
  private pickTarget(tower: Tower, stats: TowerLevelSpec): Enemy | undefined {
    const origin = { x: tower.col, y: tower.row };
    let best: Enemy | undefined;
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      if (distanceBetween(origin, enemy.position) > stats.range) continue;
      if (!best || enemy.distance > best.distance) best = enemy;
    }
    return best;
  }

  // ---- Projectiles ----

  private updateProjectiles(dt: number): void {
    const flying: Projectile[] = [];
    for (const projectile of this.projectiles) {
      const { stats } = projectile;
      const ballistic = stats.splashRadius !== undefined;
      const target = ballistic
        ? undefined
        : this.enemies.find((e) => e.id === projectile.targetId && e.hp > 0);

      if (!ballistic) {
        if (!target) continue; // A homing shot whose target is gone vanishes without damage.
        projectile.targetPosition = { ...target.position };
      }
      // A ballistic shell (cannon) never re-aims. It explodes where the target stood when it was fired,
      // so fast enemies can run out from under it.

      const dx = projectile.targetPosition.x - projectile.position.x;
      const dy = projectile.targetPosition.y - projectile.position.y;
      const remaining = Math.hypot(dx, dy);
      const reach = stats.projectileSpeed * dt;

      if (remaining <= reach) {
        this.impact(projectile, target);
        this.collectKills();
      } else {
        projectile.position = {
          x: projectile.position.x + (dx / remaining) * reach,
          y: projectile.position.y + (dy / remaining) * reach,
        };
        flying.push(projectile);
      }
    }
    this.projectiles = flying;
  }

  private impact(projectile: Projectile, target: Enemy | undefined): void {
    const { stats, type, targetPosition } = projectile;
    if (stats.splashRadius !== undefined) {
      for (const enemy of this.enemies) {
        if (enemy.hp > 0 && distanceBetween(enemy.position, targetPosition) <= stats.splashRadius) {
          this.hit(enemy, stats, type);
        }
      }
    } else if (target) {
      this.hit(target, stats, type);
    }
  }

  private hit(enemy: Enemy, stats: TowerLevelSpec, type: TowerTypeId): void {
    const dealt = Math.min(Math.max(enemy.hp, 0), stats.damage);
    this.damageDealt[type] += dealt;
    enemy.hp -= stats.damage;
    if (stats.slowDuration !== undefined && stats.slowMultiplier !== undefined) {
      // Refresh, never stack.
      enemy.slowRemaining = stats.slowDuration;
      enemy.slowMultiplier = stats.slowMultiplier;
    }
  }
}
