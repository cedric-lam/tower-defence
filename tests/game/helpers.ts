import { Game, type Enemy } from "../../src/game/game";
import type { EnemyTypeId } from "../../src/game/enemies";

export const DT = 1 / 60;

/** Spawn an enemy and put it at `distance` tiles along the path. */
export function spawnAt(game: Game, distance: number, hp?: number, type: EnemyTypeId = "infantry"): Enemy {
  game.spawnEnemy(type);
  const enemy = game.enemies[game.enemies.length - 1];
  enemy.distance = distance;
  enemy.position = game.path.positionAt(distance);
  if (hp !== undefined) enemy.hp = hp;
  return enemy;
}

/** Make an enemy stand (almost) still, so a test can place it exactly. */
export function freeze(enemy: Enemy): Enemy {
  enemy.slowRemaining = 1e9;
  enemy.slowMultiplier = 1e-9;
  return enemy;
}

/** Advance the game by `seconds` in fixed steps. */
export function step(game: Game, seconds: number): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) game.update(DT);
}

/** Step until `done()` is true. Fails the test if it takes longer than `maxSeconds`. */
export function stepUntil(game: Game, done: () => boolean, maxSeconds = 10): number {
  let elapsed = 0;
  while (!done()) {
    if (elapsed > maxSeconds) throw new Error(`Condition not met within ${maxSeconds}s`);
    game.update(DT);
    elapsed += DT;
  }
  return elapsed;
}

/** Play every wave through with a perfect defence: whatever spawns is removed at once. */
export function playAllWavesPerfectly(game: Game): void {
  while (game.canStartWave) {
    game.startWave();
    let guard = 0;
    while (game.waveActive && guard++ < 60 * 120) {
      game.update(DT);
      game.enemies = [];
    }
  }
}
