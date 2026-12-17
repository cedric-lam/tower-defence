import {
  BASE_MAX_HP,
  BASE_UPGRADE_AFTER_WAVE,
  BASE_UPGRADED_MAX_HP,
  GRID_COLS,
  GRID_ROWS,
  MAX_STEP,
  PATH_WAYPOINTS,
  REPAIR_HP,
  STARTING_MONEY,
  WAVE_CLEAR_BONUS,
} from "./config";
import { ENEMY_SPECS, type EnemyTypeId } from "./enemies";
import { Grid } from "./grid";
import { Path, type GridPoint } from "./path";
import { repairPrice } from "./repair";
import {
  buildCost,
  moveFee,
  sellValue,
  towerStats,
  upgradeCost,
  type TowerLevelSpec,
  type TowerTypeId,
} from "./towers";
import { WAVES, spawnSchedule, summarizeWave, type EnemyCount, type SpawnEvent } from "./waves";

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
  /** Where the tower stands. They change only when the tower is moved. */
  col: number;
  row: number;
  /** 1 to 3. */
  level: number;
  /** Everything spent on this tower: build cost plus upgrades. */
  invested: number;
  /** Seconds until the tower may fire again. */
  cooldown: number;
  /** Where the enemy it would shoot at is standing right now, or null when nothing is in range. For the view. */
  aim: GridPoint | null;
}

/** A copy of a tower's own state, used to put a sold tower back exactly as it was. */
export interface TowerSnapshot {
  readonly id: number;
  readonly type: TowerTypeId;
  readonly col: number;
  readonly row: number;
  readonly level: number;
  readonly invested: number;
  readonly cooldown: number;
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

export type MoveFailure =
  | "game_over"
  | "wave_active"
  | "enemies_on_map"
  | "no_tower"
  | "same_tile"
  | "out_of_bounds"
  | "start"
  | "base"
  | "path"
  | "occupied"
  | "insufficient_funds";

export type MoveResult =
  | {
      readonly ok: true;
      readonly tower: Tower;
      readonly fee: number;
      readonly from: { readonly col: number; readonly row: number };
    }
  | { readonly ok: false; readonly reason: MoveFailure };

export type RepairFailure = "game_over" | "wave_active" | "enemies_on_map" | "full_hp" | "insufficient_funds";

export type RepairResult =
  | { readonly ok: true; readonly cost: number; readonly baseHp: number }
  | { readonly ok: false; readonly reason: RepairFailure };

/** What the next wave will send, taken from the wave data the game spawns from. */
export interface WavePreview {
  /** The wave number the Start wave button will launch. */
  readonly wave: number;
  /** True when this is the last wave, the one that wins the game if the base survives it. */
  readonly isFinal: boolean;
  readonly total: number;
  readonly counts: readonly EnemyCount[];
}

/** One thing the player did while no wave was running, kept so it can be taken back. */
export type UndoAction =
  | {
      readonly kind: "build";
      readonly towerId: number;
      readonly type: TowerTypeId;
      readonly col: number;
      readonly row: number;
      /** What the tower cost. Undoing pays exactly this back. */
      readonly cost: number;
    }
  | {
      readonly kind: "upgrade";
      readonly towerId: number;
      readonly type: TowerTypeId;
      readonly col: number;
      readonly row: number;
      /** The level the upgrade reached. */
      readonly toLevel: number;
      readonly cost: number;
    }
  | {
      readonly kind: "move";
      readonly towerId: number;
      readonly type: TowerTypeId;
      readonly from: { readonly col: number; readonly row: number };
      readonly to: { readonly col: number; readonly row: number };
      /** The fee that was paid. Undoing pays exactly this back. */
      readonly fee: number;
    }
  | {
      readonly kind: "sell";
      readonly tower: TowerSnapshot;
      /** Where the tower stood in the tower list, so the order is restored too. */
      readonly index: number;
      /** What the sale paid. Undoing takes exactly this back. */
      readonly refund: number;
    }
  | {
      readonly kind: "repair";
      /** What the repair cost. Undoing pays exactly this back. */
      readonly cost: number;
      /** Base HP the repair gave. Undoing takes it off again. */
      readonly hp: number;
    };

export type UndoFailure = "game_over" | "wave_active" | "nothing_to_undo";

export type UndoResult =
  | { readonly ok: true; readonly action: UndoAction }
  | { readonly ok: false; readonly reason: UndoFailure };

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
  /** The most HP the base can have now. It is 10 until wave 10 is cleared, then 20. */
  baseMaxHp = BASE_MAX_HP;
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
  /**
   * Base repairs bought so far, minus any taken back with undo. It sets the next repair's price.
   * It only goes back to 0 on reset, so the price keeps climbing for the whole game.
   */
  repairsMade = 0;

  paused = false;
  speed: GameSpeed = 1;

  /** Damage that actually took HP off enemies, by tower type. Overkill is not counted. */
  damageDealt: Record<TowerTypeId, number> = { arrow: 0, ice: 0, cannon: 0 };

  private won = false;
  /** Build, upgrade and sell actions since the last wave ended, newest last. Cleared when a wave starts. */
  private history: UndoAction[] = [];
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

  /**
   * What the next wave will send: the wave the Start wave button will launch, worked out from the
   * same wave data and spawn schedule the game spawns from. Null once the last wave has started.
   */
  get nextWavePreview(): WavePreview | null {
    if (this.isOver || this.wave >= this.totalWaves) return null;
    const summary = summarizeWave(WAVES[this.wave]);
    return { wave: this.wave + 1, isFinal: this.wave + 1 === this.totalWaves, total: summary.total, counts: summary.counts };
  }

  /** Start the next wave. Returns false when a wave is running or the game is over. */
  startWave(): boolean {
    if (!this.canStartWave) return false;
    this.wave += 1;
    this.waveActive = true;
    this.waveTime = 0;
    this.history = []; // Once a wave starts, what was bought before it is final.
    this.spawnQueue = spawnSchedule(WAVES[this.wave - 1]);
    return true;
  }

  /** Spawn one enemy at the start of the path. Used by the test button and by waves. */
  spawnEnemy(type: EnemyTypeId = "infantry"): void {
    if (this.isOver) return;
    this.history = []; // A tower could earn bounty from this enemy, so earlier purchases are final.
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

  /** Why nothing can stand on this tile, or null if it is empty grass inside the map. Ignores money. */
  private tileFailure(col: number, row: number): "out_of_bounds" | "start" | "base" | "path" | "occupied" | null {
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
    return null;
  }

  /** Why a tower could not be placed here, or null if it can. Changes nothing. */
  checkPlacement(type: TowerTypeId, col: number, row: number): PlacementFailure | null {
    if (this.isOver) return "game_over";
    const tile = this.tileFailure(col, row);
    if (tile) return tile;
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
      aim: null,
    };
    this.money -= cost;
    this.towers.push(tower);
    this.towerTiles.set(`${col},${row}`, tower);
    this.record({ kind: "build", towerId: tower.id, type, col, row, cost });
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
    this.record({
      kind: "upgrade",
      towerId: tower.id,
      type: tower.type,
      col,
      row,
      toLevel: tower.level,
      cost,
    });
    return { ok: true, tower, cost };
  }

  /** Remove the tower on this tile and pay back its sell value. */
  sellTower(col: number, row: number): SellResult {
    if (this.isOver) return { ok: false, reason: "game_over" };
    const tower = this.towerAt(col, row);
    if (!tower) return { ok: false, reason: "no_tower" };

    const refund = sellValue(tower.invested);
    const index = this.towers.indexOf(tower);
    const snapshot: TowerSnapshot = {
      id: tower.id,
      type: tower.type,
      col: tower.col,
      row: tower.row,
      level: tower.level,
      invested: tower.invested,
      cooldown: tower.cooldown,
    };
    this.money += refund;
    this.towers = this.towers.filter((t) => t.id !== tower.id);
    this.towerTiles.delete(`${col},${row}`);
    this.record({ kind: "sell", tower: snapshot, index, refund });
    return { ok: true, refund };
  }

  // ---- Moving ----

  /**
   * True when towers may be moved: the same quiet-map rule as undo. No wave is running and no
   * enemy is on the map, so a tower cannot be repositioned mid-fight.
   */
  get canMoveTowers(): boolean {
    return !this.isOver && this.isIdle;
  }

  /** What moving this tower would cost right now. */
  moveFeeFor(tower: Tower): number {
    return moveFee(tower.invested);
  }

  /** Why the tower on one tile could not be moved to another, or null if it can. Changes nothing. */
  checkMove(fromCol: number, fromRow: number, toCol: number, toRow: number): MoveFailure | null {
    if (this.isOver) return "game_over";
    if (this.waveActive) return "wave_active";
    if (this.enemies.length > 0) return "enemies_on_map";
    const tower = this.towerAt(fromCol, fromRow);
    if (!tower) return "no_tower";
    if (toCol === fromCol && toRow === fromRow) return "same_tile";
    const tile = this.tileFailure(toCol, toRow);
    if (tile) return tile;
    if (this.money < moveFee(tower.invested)) return "insufficient_funds";
    return null;
  }

  /**
   * Move a tower to an empty grass tile for a fee of 10% of what was spent on it. The tower keeps its
   * level, its reload timer and its sell value. A refused move changes nothing. A move can be undone.
   */
  moveTower(fromCol: number, fromRow: number, toCol: number, toRow: number): MoveResult {
    const reason = this.checkMove(fromCol, fromRow, toCol, toRow);
    if (reason) return { ok: false, reason };

    const tower = this.towerAt(fromCol, fromRow) as Tower;
    const fee = moveFee(tower.invested);
    this.money -= fee;
    this.towerTiles.delete(`${fromCol},${fromRow}`);
    tower.col = toCol;
    tower.row = toRow;
    tower.aim = null;
    this.towerTiles.set(`${toCol},${toRow}`, tower);
    this.record({
      kind: "move",
      towerId: tower.id,
      type: tower.type,
      from: { col: fromCol, row: fromRow },
      to: { col: toCol, row: toRow },
      fee,
    });
    return { ok: true, tower, fee, from: { col: fromCol, row: fromRow } };
  }

  // ---- Repairing the base ----

  /** What the next repair would cost: $20 for the first, then $10 more for each one already bought. */
  get repairCost(): number {
    return repairPrice(this.repairsMade);
  }

  /** Why the base cannot be repaired right now, or null if it can. Changes nothing. */
  checkRepair(): RepairFailure | null {
    if (this.isOver) return "game_over";
    if (this.waveActive) return "wave_active";
    if (this.enemies.length > 0) return "enemies_on_map";
    if (this.baseHp >= this.baseMaxHp) return "full_hp";
    if (this.money < this.repairCost) return "insufficient_funds";
    return null;
  }

  /**
   * Buy back base HP for money, one point per repair, up to the maximum. Only between waves, under the
   * same quiet-map rule as undo and move. A refused repair changes nothing. A repair can be undone.
   */
  repairBase(): RepairResult {
    const reason = this.checkRepair();
    if (reason) return { ok: false, reason };

    const cost = this.repairCost;
    this.money -= cost;
    this.baseHp = Math.min(this.baseMaxHp, this.baseHp + REPAIR_HP);
    this.repairsMade += 1;
    this.record({ kind: "repair", cost, hp: REPAIR_HP });
    return { ok: true, cost, baseHp: this.baseHp };
  }

  // ---- Undo ----

  /**
   * True when there is something to take back. Undo only covers what the player did while the map
   * was quiet (no wave running, no enemies), and only until the next wave starts. Otherwise a
   * player could build, let a tower earn bounty, then undo for a full refund.
   */
  get canUndo(): boolean {
    return !this.isOver && this.isIdle && this.history.length > 0;
  }

  /** The action `undo()` would reverse next, or null. */
  get nextUndo(): UndoAction | null {
    return this.canUndo ? this.history[this.history.length - 1] : null;
  }

  /**
   * Reverse the latest build, upgrade, move, sale or repair, putting money and towers back exactly as they were.
   * Actions are undone newest first, so each one finds the game as it left it.
   */
  undo(): UndoResult {
    if (this.isOver) return { ok: false, reason: "game_over" };
    if (this.waveActive) return { ok: false, reason: "wave_active" };
    if (!this.canUndo) return { ok: false, reason: "nothing_to_undo" };

    const action = this.history.pop() as UndoAction;
    switch (action.kind) {
      case "build": {
        const tower = this.towers.find((t) => t.id === action.towerId);
        if (tower) {
          this.towers = this.towers.filter((t) => t.id !== tower.id);
          this.towerTiles.delete(`${tower.col},${tower.row}`);
        }
        this.money += action.cost;
        break;
      }
      case "upgrade": {
        const tower = this.towers.find((t) => t.id === action.towerId);
        if (tower) {
          tower.level -= 1;
          tower.invested -= action.cost;
        }
        this.money += action.cost;
        break;
      }
      case "move": {
        const tower = this.towers.find((t) => t.id === action.towerId);
        if (tower) {
          this.towerTiles.delete(`${tower.col},${tower.row}`);
          tower.col = action.from.col;
          tower.row = action.from.row;
          tower.aim = null;
          this.towerTiles.set(`${tower.col},${tower.row}`, tower);
        }
        this.money += action.fee;
        break;
      }
      case "sell": {
        const { tower: snapshot } = action;
        const tower: Tower = { ...snapshot, aim: null };
        this.towers.splice(Math.min(action.index, this.towers.length), 0, tower);
        this.towerTiles.set(`${snapshot.col},${snapshot.row}`, tower);
        this.money -= action.refund;
        break;
      }
      case "repair": {
        // Nothing can hurt the base while the map is quiet, so it is still as the repair left it.
        this.baseHp -= action.hp;
        this.money += action.cost;
        this.repairsMade -= 1;
        break;
      }
    }
    return { ok: true, action };
  }

  /** No wave is running and nobody is on the map. */
  private get isIdle(): boolean {
    return !this.waveActive && this.enemies.length === 0;
  }

  /** Remember an action so it can be undone, but only while the map is quiet. */
  private record(action: UndoAction): void {
    if (this.isIdle) this.history.push(action);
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
    this.baseMaxHp = BASE_MAX_HP;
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
    this.repairsMade = 0;
    this.paused = false;
    this.damageDealt = { arrow: 0, ice: 0, cannon: 0 };
    this.won = false;
    this.history = [];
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
      this.addEnemy(event.type, head, event.hpScale);
    }
  }

  private checkWaveEnd(): void {
    if (!this.waveActive || this.isBaseDestroyed) return;
    if (this.spawnQueue.length > 0 || this.enemies.length > 0) return;

    this.waveActive = false;
    this.wavesCleared += 1;
    this.money += WAVE_CLEAR_BONUS;
    if (this.wave === BASE_UPGRADE_AFTER_WAVE) this.upgradeBase();
    if (this.wave >= this.totalWaves) this.won = true;
  }

  /**
   * Wave 10 was cleared with the base standing: the base gets a bigger wall. Its maximum HP goes up and
   * its current HP goes up by the same amount, so 7 / 10 becomes 17 / 20.
   */
  private upgradeBase(): void {
    const gain = BASE_UPGRADED_MAX_HP - this.baseMaxHp;
    if (gain <= 0) return;
    this.baseMaxHp = BASE_UPGRADED_MAX_HP;
    this.baseHp = Math.min(this.baseMaxHp, this.baseHp + gain);
  }

  // ---- Enemies ----

  private addEnemy(type: EnemyTypeId, distance: number, hpScale = 1): void {
    const spec = ENEMY_SPECS[type];
    const maxHp = Math.round(spec.maxHp * hpScale);
    this.enemies.push({
      id: this.nextEnemyId++,
      type,
      distance,
      position: this.path.positionAt(distance),
      hp: maxHp,
      maxHp,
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
        this.damageBase(ENEMY_SPECS[enemy.type].baseDamage);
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

      const stats = towerStats(tower.type, tower.level);
      const target = this.pickTarget(tower, stats);
      tower.aim = target ? { ...target.position } : null;
      if (tower.cooldown > 0 || !target) continue;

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
