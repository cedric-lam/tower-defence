import type { EnemyTypeId } from "../game/enemies";
import type { Game } from "../game/game";
import type { TowerTypeId } from "../game/towers";
import { WAVES, spawnSchedule } from "../game/waves";
import {
  BIG_HIT_HP,
  BOSS_WEAK_SHARE,
  BREATH_INTERVAL,
  HURT_CHANCE,
  HUSH_LEVEL,
  HUSH_SECONDS,
  ROAR_INTERVAL_MAX,
  ROAR_INTERVAL_MIN,
  STEP_INTERVAL,
  type SoundName,
} from "./config";
import type { AudioEngine } from "./engine";

interface TowerMemory {
  readonly type: TowerTypeId;
  readonly cooldown: number;
  readonly level: number;
  readonly col: number;
  readonly row: number;
}

interface ProjectileMemory {
  readonly type: TowerTypeId;
}

interface EnemyMemory {
  readonly type: EnemyTypeId;
  readonly hp: number;
  /** Seconds of game time until the next laboured breath, or null while the boss is still strong. */
  breathIn: number | null;
  roarIn: number;
}

const FIRE_SOUND: Readonly<Record<TowerTypeId, SoundName>> = { arrow: "arrow", cannon: "cannon", ice: "ice" };
const WALK_SOUND: Readonly<Record<EnemyTypeId, SoundName>> = {
  infantry: "march",
  fast: "steps",
  heavy: "stomp",
  boss: "stomp",
  titan: "stomp",
};
const ENEMY_TYPES: readonly EnemyTypeId[] = ["infantry", "fast", "heavy", "boss", "titan"];

/**
 * Turns what happens in the game into sound. It never changes the game and the game knows nothing about it.
 * Like the renderer's effects, everything is inferred by comparing the public state with the state of the
 * frame before: a tower's `cooldown` jumping up is a shot, an enemy's `hp` dropping is a hit, a new enemy
 * id is an entrance, `baseHp` dropping is a leak, and so on.
 *
 * Walking, breathing and roaring are one-shots on timers that count game time, not clock time. They stop
 * when the game is paused and follow the speed setting, and nothing loops forever.
 */
export class AudioDirector {
  private primed = false;
  private readonly towers = new Map<number, TowerMemory>();
  private readonly projectiles = new Map<number, ProjectileMemory>();
  private readonly enemies = new Map<number, EnemyMemory>();
  private kills = 0;
  private baseHp = 0;
  private baseMaxHp = 0;
  private repairsMade = 0;
  private wavesCleared = 0;
  private wave = 0;
  private status: "playing" | "won" | "lost" = "playing";
  private waveActive = false;
  private readonly walkClock: Record<EnemyTypeId, number> = { infantry: 0, fast: 0, heavy: 0, boss: 0, titan: 0 };
  /** Game seconds since the wave started, kept here so the hush can be timed before the Titan arrives. */
  private waveClock = 0;
  private titanTimes: readonly number[] = [];
  private titanTimesWave = -1;

  constructor(
    private readonly game: Game,
    private readonly engine: AudioEngine,
  ) {}

  /** Call once per frame with the real frame time in seconds, after `game.update`. */
  update(dt: number): void {
    const game = this.game;
    const engine = this.engine;
    engine.setWorldSilenced(game.paused);
    const gameDt = game.paused ? 0 : dt * game.speed;

    // A reset or a jump in the dev console starts the comparison over without making a sound for it.
    if (!this.primed || game.kills < this.kills || game.wave < this.wave || game.repairsMade < this.repairsMade - 1) {
      this.snapshot();
      this.primed = true;
      this.waveClock = 0;
      this.updateHush();
      return;
    }

    if (game.wave !== this.wave || game.waveActive !== this.waveActive) this.waveClock = 0;
    else if (game.waveActive) this.waveClock += gameDt;

    this.hearTowers();
    this.hearProjectiles();
    this.hearEnemies(gameDt);
    this.hearBase();
    this.updateHush();

    this.kills = game.kills;
    this.baseHp = game.baseHp;
    this.baseMaxHp = game.baseMaxHp;
    this.repairsMade = game.repairsMade;
    this.wavesCleared = game.wavesCleared;
    this.wave = game.wave;
    this.status = game.status;
    this.waveActive = game.waveActive;
  }

  private snapshot(): void {
    const game = this.game;
    this.towers.clear();
    for (const tower of game.towers) {
      this.towers.set(tower.id, { type: tower.type, cooldown: tower.cooldown, level: tower.level, col: tower.col, row: tower.row });
    }
    this.projectiles.clear();
    for (const projectile of game.projectiles) this.projectiles.set(projectile.id, { type: projectile.type });
    this.enemies.clear();
    for (const enemy of game.enemies) this.enemies.set(enemy.id, this.remember(enemy.type, enemy.hp, enemy.maxHp));
    this.kills = game.kills;
    this.baseHp = game.baseHp;
    this.baseMaxHp = game.baseMaxHp;
    this.repairsMade = game.repairsMade;
    this.wavesCleared = game.wavesCleared;
    this.wave = game.wave;
    this.status = game.status;
    this.waveActive = game.waveActive;
  }

  private remember(type: EnemyTypeId, hp: number, maxHp: number): EnemyMemory {
    const weak = (type === "boss" || type === "titan") && hp / maxHp < BOSS_WEAK_SHARE;
    return { type, hp, breathIn: weak ? 0.6 : null, roarIn: 1.5 };
  }

  // ---- Towers ----

  private hearTowers(): void {
    const game = this.game;
    const fired = new Set<TowerTypeId>();
    let built = 0;
    let upgraded = 0;
    let removed = 0;
    let moved = 0;
    const present = new Set<number>();
    for (const tower of game.towers) {
      present.add(tower.id);
      const before = this.towers.get(tower.id);
      if (!before) {
        built++;
      } else {
        if (tower.cooldown > before.cooldown + 1e-6) fired.add(tower.type);
        if (tower.level > before.level) upgraded++;
        if (tower.col !== before.col || tower.row !== before.row) moved++;
      }
      this.towers.set(tower.id, { type: tower.type, cooldown: tower.cooldown, level: tower.level, col: tower.col, row: tower.row });
    }
    for (const id of [...this.towers.keys()]) {
      if (!present.has(id)) {
        this.towers.delete(id);
        removed++;
      }
    }
    for (const type of fired) this.engine.play(FIRE_SOUND[type], { rate: 0.94 + Math.random() * 0.12 });
    // Money sounds. Many changes in one frame (a dev jump) make one sound, not a pile.
    if (built + upgraded + removed + moved === 0) return;
    if (removed > 0) this.engine.play("sell");
    else if (upgraded > 0) this.engine.play("coinUp");
    else this.engine.play("coin");
  }

  private hearProjectiles(): void {
    const present = new Set<number>();
    for (const projectile of this.game.projectiles) {
      present.add(projectile.id);
      if (!this.projectiles.has(projectile.id)) this.projectiles.set(projectile.id, { type: projectile.type });
    }
    let shells = 0;
    for (const [id, memory] of this.projectiles) {
      if (present.has(id)) continue;
      this.projectiles.delete(id);
      if (memory.type === "cannon") shells++;
    }
    if (shells > 0) this.engine.play("explosion", { gain: Math.min(1, 0.7 + 0.1 * shells), rate: 0.92 + Math.random() * 0.16 });
  }

  // ---- Enemies ----

  private hearEnemies(gameDt: number): void {
    const game = this.game;
    const present = new Set<number>();
    const counts: Record<EnemyTypeId, number> = { infantry: 0, fast: 0, heavy: 0, boss: 0, titan: 0 };
    let entered: EnemyTypeId | null = null;

    for (const enemy of game.enemies) {
      present.add(enemy.id);
      counts[enemy.type]++;
      const before = this.enemies.get(enemy.id);
      if (!before) {
        const memory = this.remember(enemy.type, enemy.hp, enemy.maxHp);
        this.enemies.set(enemy.id, memory);
        if (enemy.type === "boss" || enemy.type === "titan") entered = enemy.type;
        continue;
      }
      if (enemy.hp < before.hp - 1e-6) {
        const chance = HURT_CHANCE[enemy.type];
        if (Math.random() < chance) {
          const low = enemy.type === "titan" ? 0.55 : enemy.type === "boss" ? 0.7 : enemy.type === "heavy" ? 0.85 : 1;
          this.engine.play("hurt", { rate: low * (0.92 + Math.random() * 0.2), gain: enemy.type === "infantry" || enemy.type === "fast" ? 0.8 : 1 });
        }
      }
      let breathIn = before.breathIn;
      let roarIn = before.roarIn;
      if ((enemy.type === "boss" || enemy.type === "titan") && enemy.hp / enemy.maxHp < BOSS_WEAK_SHARE) {
        const titan = enemy.type === "titan";
        if (breathIn === null) {
          breathIn = 0.6;
          roarIn = 1.5;
        }
        breathIn -= gameDt;
        roarIn -= gameDt;
        if (breathIn <= 0) {
          this.engine.play("breath", { rate: titan ? 0.8 : 1 });
          breathIn = BREATH_INTERVAL;
        }
        if (roarIn <= 0) {
          this.engine.play("angryRoar", { rate: titan ? 0.62 : 0.9 });
          roarIn = ROAR_INTERVAL_MIN + Math.random() * (ROAR_INTERVAL_MAX - ROAR_INTERVAL_MIN);
        }
      } else {
        breathIn = null;
      }
      this.enemies.set(enemy.id, { type: enemy.type, hp: enemy.hp, breathIn, roarIn });
    }

    // Enemies that disappeared are either dead (the kill count went up) or got through to the base.
    let gone = 0;
    let bigGone: EnemyTypeId | null = null;
    for (const [id, memory] of this.enemies) {
      if (present.has(id)) continue;
      this.enemies.delete(id);
      gone++;
      if (memory.type === "boss" || memory.type === "titan") bigGone = memory.type;
    }
    const killed = Math.min(gone, game.kills - this.kills);
    if (killed > 0) {
      const big = bigGone !== null;
      this.engine.play("death", {
        gain: Math.min(1, 0.6 + 0.08 * killed),
        rate: big ? (bigGone === "titan" ? 0.5 : 0.65) : 0.9 + Math.random() * 0.2,
        force: big,
      });
    }

    if (entered === "boss") {
      this.engine.play("bossRoar");
    } else if (entered === "titan") {
      this.engine.setHush(1);
      this.engine.play("titanRoar");
      this.engine.play("titanHorn", { delay: 0.25 });
    }

    // Walking sounds, on game time.
    for (const type of ENEMY_TYPES) {
      const n = counts[type];
      if (n === 0) {
        this.walkClock[type] = 0;
        continue;
      }
      this.walkClock[type] -= gameDt;
      if (this.walkClock[type] > 0) continue;
      this.walkClock[type] = STEP_INTERVAL[type];
      const crowd = Math.min(1, 0.45 + 0.1 * Math.sqrt(n));
      if (type === "boss") this.engine.play("stomp", { gain: 0.9, rate: 0.75 });
      else if (type === "titan") this.engine.play("stomp", { gain: 1, rate: 0.55 });
      else this.engine.play(WALK_SOUND[type], { gain: crowd, rate: 0.95 + Math.random() * 0.1 });
    }
  }

  // ---- Base ----

  private hearBase(): void {
    const game = this.game;
    const lost = this.baseHp - game.baseHp;
    const undone = game.repairsMade < this.repairsMade;
    if (lost > 0 && !undone) {
      const big = lost >= BIG_HIT_HP;
      // A Titan getting through is never swallowed by the throttle of an earlier, smaller hit.
      this.engine.play("alarm", { gain: big ? 1 : 0.8, force: big });
      this.engine.play(big ? "thunderBig" : "thunder", { delay: 0.03, force: big });
    }
    if (game.repairsMade > this.repairsMade && game.baseHp > this.baseHp) this.engine.play("repair");

    const cleared = game.wavesCleared > this.wavesCleared;
    const upgradedNow = cleared && game.baseMaxHp > this.baseMaxHp;
    if (game.status === "won" && this.status !== "won") this.engine.play("victory", { delay: 0.2 });
    else if (game.status === "lost" && this.status !== "lost") this.engine.play("defeat", { delay: 0.6 });
    else if (upgradedNow) this.engine.play("fanfare");
    else if (cleared) this.engine.play("jingle");
  }

  // ---- The hush before the Titan ----

  private updateHush(): void {
    const game = this.game;
    if (this.titanTimesWave !== game.wave) {
      const def = WAVES[game.wave - 1];
      this.titanTimes = def ? spawnSchedule(def).filter((event) => event.type === "titan").map((event) => event.time) : [];
      this.titanTimesWave = game.wave;
    }
    let hush = false;
    if (game.waveActive && !game.paused && this.titanTimes.length > 0 && !this.hasTitan()) {
      const next = this.titanTimes.find((time) => time > this.waveClock - 0.05);
      hush = next !== undefined && next - this.waveClock < HUSH_SECONDS;
    }
    this.engine.setHush(hush ? HUSH_LEVEL : 1);
  }

  private hasTitan(): boolean {
    return this.game.enemies.some((enemy) => enemy.type === "titan");
  }
}
