import { Game, type Enemy } from "../../src/game/game";

export const DT = 1 / 60;

/** Spawn an enemy and put it at `distance` tiles along the path. */
export function spawnAt(game: Game, distance: number, hp?: number): Enemy {
  game.spawnEnemy();
  const enemy = game.enemies[game.enemies.length - 1];
  enemy.distance = distance;
  enemy.position = game.path.positionAt(distance);
  if (hp !== undefined) enemy.hp = hp;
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
