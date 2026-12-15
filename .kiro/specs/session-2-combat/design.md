# Session 2: Combat - Design

## Layers (unchanged from Session 1)

```
main.ts  --update(dt)-->  Game (src/game)
   |                          ^ read-only state
   +--input.update()--> BoardInput (src/ui) --checkPlacement/placeTower--> Game
   +--render(game)---> IsoRenderer (src/render)
   +--hud.update()---> Hud (src/ui)  --spawnEnemy/reset--> Game
```

## Game logic (`src/game`)

### Data

- `config.ts` adds `STARTING_MONEY = 200`, `ENEMY_MAX_HP = 10`, `ENEMY_BOUNTY = 20`.
- `towers.ts` holds `TOWER_SPECS` for `arrow`, `ice`, `cannon`.

| Tower | Cost | Range (tiles) | Fire interval (s) | Damage | Projectile speed (tiles/s) | Extra |
| --- | --- | --- | --- | --- | --- | --- |
| Arrow | $50 | 2.6 | 0.4 | 2 | 12 | none |
| Ice | $75 | 2.3 | 0.9 | 1 | 9 | slow to 0.5x for 2 s |
| Cannon | $100 | 3.0 | 1.8 | 6 | 5 | splash radius 1.1 |

- `Enemy` gains `hp`, `maxHp`, `slowRemaining`, `slowMultiplier`.
- `Tower = { id, type, col, row, cooldown }`.
- `Projectile = { id, type, position, targetId, targetPosition }`. `targetPosition` is the last known target position.

### Placement

`checkPlacement(type, col, row)` returns `null` or the first failing reason, in this order:
`game_over`, `out_of_bounds`, `start`, `base`, `path`, `occupied`, `insufficient_funds`.

`placeTower` calls it, then (only if `null`) deducts the cost and adds the tower. The HUD turns reasons into text. Rules are not repeated in the UI.

### `update(dt)` order

1. **Enemies:** move at `ENEMY_SPEED x (slowMultiplier if slowed else 1)`, count down `slowRemaining`. Reaching the end of the path removes the enemy and costs the base 1 HP (no bounty).
2. **Towers:** reduce cooldown. When it reaches 0 and an enemy is in range, fire at the one with the largest `distance`, then set cooldown to the fire interval.
3. **Projectiles:** move toward the target's current position (or `targetPosition` if it is gone). If the target is gone and the tower has no splash, the projectile vanishes. When within one step of the target point, apply the impact:
   - Single target (arrow, ice): damage the target.
   - Splash (cannon): damage every living enemy within `splashRadius` of the impact point.
   - Ice also sets `slowRemaining = 2` and `slowMultiplier = 0.5`. Re-hits refresh the timer and never stack.
4. **Kills:** after each impact, enemies with `hp <= 0` are removed, `kills += 1` and `money += ENEMY_BOUNTY`. Removal happens once per enemy, so the bounty is paid once.

No randomness and no clock reads. The same inputs always give the same result.

## Rendering (`src/render`)

- `RenderState` is `{ enemies, towers, projectiles }`, read-only.
- All placed objects are tagged with `userData.tile = { col, row }` and live under `pickRoot`. `pickTile(x, y)` raycasts `pickRoot` and walks up the parents to find the tag. A tower in front of a tile therefore blocks clicks to it, which matches what the player sees.
- `setHover({ col, row, valid, range })` shows a translucent tile box, a range ring and a faint range disc. Green means placement would succeed, red means it would be refused.
- Tower meshes by type: arrow is a tapered cylinder with a green cone, ice is a hexagonal pillar with a glowing sphere, cannon is a box with a tilted barrel.
- Projectiles are small spheres at a fixed height, sized and coloured by type.
- Enemies get an HP bar (turned 45 degrees so it faces the screen) and switch to a blue body while slowed.
- `tileScreenPosition(col, row)` returns the on-screen position of a tile, for input checks.

## UI (`src/ui`)

- `Hud`: money, base HP, enemies, kills, hovered tile label, three tower buttons, message line, Spawn and Reset. Unaffordable tower buttons are greyed but still selectable, so the refusal message can explain why.
- `BoardInput`: pointer move gives hover preview (re-checked every frame, so it reacts when money changes), click calls `placeTower` and passes the result to `Hud.reportPlacement`.
- A successful placement deselects the tower type. A refused one keeps it selected, so the player can try another tile.

## Tests (`tests/game`, Vitest)

- `placement.test.ts`: costs, grass vs path/start/base/occupied/out of bounds, money checks, exact-balance purchase, no negative money, reset.
- `combat.test.ts`: targeting and fire rate, arrow damage, lost target, ice damage and slow, slow expiry, no stacking, cannon splash inside and outside the radius, explosion at last position.
- `economy.test.ts`: bounty once per kill, none for base hits, splash pays each kill once, and `money = 200 - costs + 20 x kills` at every step of a longer run.

## Known limits

- There is no impact or splash effect on screen. Splash is covered by tests and the HP bars show its result.
- Enemy and tower stats are first-pass numbers in `towers.ts` and `config.ts`. Balance is a later concern.
