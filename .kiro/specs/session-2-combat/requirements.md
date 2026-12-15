# Session 2: Combat - Requirements

Core rules (grid, path, economy, tower stats, separation) are in `.kiro/steering/product.md` and `.kiro/steering/structure.md`.

## Introduction

The player spends money on towers. Towers shoot projectiles at enemies on the path. Kills pay bounties. Session 1 behaviour (enemies walk the path, reaching the base costs 1 HP) is unchanged.

## Requirements

### R1. Money

1. The player SHALL start with $200.
2. The HUD SHALL show the current money next to base HP and the enemy count.
3. Placing a tower SHALL deduct exactly its cost.
4. Money SHALL never go below $0.
5. WHEN an enemy is killed by tower damage, THE game SHALL add the bounty ($20) once for that enemy.
6. An enemy that reaches the base SHALL NOT pay a bounty.

### R2. Tower placement

1. The HUD SHALL offer three tower buttons: Arrow ($50), Ice ($75), Cannon ($100). Each shows its name and cost.
2. WHEN the player selects a tower type and clicks a tile, THE game SHALL try to place that tower there.
3. A tower SHALL only be placed on an empty grass tile. It SHALL be refused on a path tile, the start tile, the base tile, a tile that has a tower, or outside the grid.
4. WHEN money is less than the cost, THE placement SHALL be refused.
5. WHEN a placement is refused, THE game SHALL change nothing (money, towers), and THE HUD SHALL show the reason in plain words, including cost and current money for the money case.
6. WHEN a placement succeeds, THE HUD SHALL show a confirmation and the tower type SHALL be deselected.
7. WHILE a tower type is selected, hovering a tile SHALL highlight it green when placement would succeed and red when it would be refused, and SHALL show the tower's range as a ring.
8. Pressing Escape or clicking the selected tower button again SHALL deselect the tower type.
9. Placement SHALL be refused when the base is destroyed.

### R3. Combat

1. A tower SHALL fire at the in-range enemy that is furthest along the path, no more often than its fire interval.
2. Range SHALL be measured in grid units from the tower tile centre to the enemy position.
3. Projectiles SHALL fly toward their target at the tower's projectile speed and deal damage on arrival.
4. WHEN a single-target projectile (arrow, ice) loses its target before arrival, THE projectile SHALL vanish and deal no damage.
5. An enemy SHALL start with 10 HP and SHALL be removed when its HP reaches 0 or less.
6. The renderer SHALL draw an HP bar above each enemy and SHALL show slowed enemies in a different colour.

### R4. Tower types

1. **Arrow:** fast single-target shots. Damage to the hit enemy only.
2. **Ice:** low damage to the hit enemy and slows it to 50% speed for 2 seconds. A second hit while slowed refreshes the timer and does not stack.
3. **Cannon:** slow shots. On arrival, every enemy within the splash radius of the impact point takes the full damage. When its target has gone, THE projectile SHALL still explode at the target's last known position.
4. A slowed enemy SHALL move at 50% speed, so the time it takes to walk the path doubles while the slow lasts.

### R5. HUD and testing aids

1. The HUD SHALL show money, base HP, enemy count and kills.
2. The "Spawn enemy" button and Space key SHALL keep working. "Reset" SHALL restore money, base HP, and remove towers, enemies and projectiles.
3. Tower, enemy and projectile meshes SHALL be built from simple geometry with shadows, no external assets.

### R6. Separation and tests

1. Files in `src/game/` SHALL NOT import Three.js or use browser globals.
2. The renderer and HUD SHALL NOT change game state except through `Game` public methods.
3. Vitest tests SHALL cover: placement rules, money arithmetic, bounty, damage, slow and splash.

## Out of scope

Waves, upgrades, selling, particle or sound effects, enemy types, new maps. These are Session 3 or later.

## Acceptance test (done by the user in a real browser)

Positions below are `(col, row)`. `(0, 0)` is the top corner of the diamond. Columns increase toward the bottom-right, rows toward the bottom-left. The HUD line `Tile (col, row): type` shows the tile under the pointer, so hover first and read it before you click.

1. Start: HUD shows `Money: $200`, `Base HP: 10 / 10`, `Enemies: 0`, `Kills: 0`.
2. Select **Arrow ($50)**, click grass tile `(4, 2)`. Money becomes $150 and an arrow tower stands there.
3. Select **Ice ($75)**, click grass tile `(5, 2)`. Money becomes $75.
4. Select **Cannon ($100)**, click grass tile `(2, 4)`. It is refused: money stays $75, and the HUD says you need $100 and have $75.
5. Select **Arrow**, click the path tile `(5, 6)`, the start tile `(0, 1)` and the base tile `(9, 6)`. Each is refused with its own message ("path", "start tile", "base"). Money stays $75.
6. Select **Arrow**, click `(4, 2)` again. It is refused as occupied. Money stays $75.
7. Click **Spawn enemy**. The towers shoot it and it dies on the first pass. Money becomes $95 and Kills becomes 1. Base HP stays 10.
8. Spawn another enemy and let it die. Money becomes $115, Kills 2.
9. Select **Cannon**, click `(2, 4)`. Money becomes $15.
10. Money always equals `200 - total tower cost + 20 x kills`.
