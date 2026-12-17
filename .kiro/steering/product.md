# Product: Isometric Tower Defence

A semi-3D isometric tower defence game that runs in the browser. It is built in small sessions. Each session adds one slice and must leave the game runnable.

## Core spec (applies to every session)

| Item | Value |
| --- | --- |
| Grid | 10 columns x 8 rows (`GRID_COLS = 10`, `GRID_ROWS = 8`) |
| Path | One fixed path from a start tile to the base tile. It is defined in code, not generated. |
| Base | 10 HP at start (`BASE_MAX_HP = 10`). Clearing wave 10 with the base standing upgrades it once: the maximum goes to 20 (`BASE_UPGRADED_MAX_HP`) and the current HP goes up by 10, so 7 / 10 becomes 17 / 20. Reset goes back to 10. An enemy that reaches the base is removed and deducts its `baseDamage` from the base HP: 1 for every enemy except the Titan, which takes 5. |
| Logic | The underlying game is a plain 2D grid. Positions are `(col, row)` in tile units. Tile centres are at integer coordinates. |
| View | Three.js with an `OrthographicCamera` at an isometric angle (45 degree azimuth, about 35.264 degree elevation). The view only draws the 2D logic state. |
| Visuals | Tiles, path, base, towers, enemies and projectiles are simple Three.js geometry with height and shadows. No external model, texture or font assets. |

## Economy and combat rules (Sessions 2 and 3)

| Item | Value |
| --- | --- |
| Starting money | $200 |
| Towers | Arrow $50, Ice $75, Cannon $100. Three levels each, with two upgrades. Stats and prices live in `src/game/towers.ts`. |
| Placement | A tower goes on an empty grass tile only. Never on the path, the start tile, the base tile, or another tower. A refused placement spends nothing and the HUD says why. |
| Selling | 70% of everything spent on the tower (build plus upgrades), rounded down to whole dollars. |
| Moving | Relocate a placed tower to an empty grass tile for 10% of everything spent on it (rounded, .5 up). The fee does not count as invested, so it never changes the sell value. Only while no wave runs and no enemy is on the map. Recorded in undo. |
| Next-wave preview | The HUD shows what the next wave sends, taken from the same wave data the game spawns from, never a separate list. |
| Undo | Reverses the latest build, upgrade, move, sale or repair, newest first, with exact money. It only works while no wave runs and no enemy is on the map, and only for actions since the last wave ended. Starting a wave or spawning a test enemy clears it. This stops refund exploits. |
| Enemies | Infantry, fast, heavy, the boss on wave 10 and the Titan (the final boss) on wave 20. Stats live in `src/game/enemies.ts`. |
| Repair | A Repair button gives the base back 1 HP for money, up to its current maximum (10, or 20 after wave 10). The first repair costs $20 and each one after costs $10 more ($20, $30, $40, ...). The price comes from the number of repairs bought, so it keeps rising for the whole game and only drops when a repair is undone or on Reset. Only while no wave runs and no enemy is on the map. A refused repair (HP full, not enough money, wave running, enemy on the map, game over) spends nothing and the HUD says why. Recorded in undo: undoing it removes the HP and refunds exactly what was paid. Config in `src/game/config.ts`, price in `src/game/repair.ts`. |
| Bounty | Paid per enemy type when tower damage kills it. An enemy that reaches the base pays nothing and costs its `baseDamage` (1, or 5 for the Titan). A tougher wave does not pay more: the bounty is per type, not per HP. |
| Waves | 20 waves defined in `src/game/waves.ts`. Waves 1 to 10 use normal enemies. From wave 11 every group carries an HP multiplier (`hpScale`, 2.7 to 5.8) and the groups are larger and mixed differently. Enemies spawn in tight groups. The player presses Start wave. A wave that ends with the base standing pays $50. |
| Win and lose | Win when wave 20 ends with the base standing. Lose when base HP reaches 0. |
| Targeting | A tower shoots the in-range enemy that is furthest along the path. |
| Arrow | Fast homing single-target shots. |
| Ice | Slows the enemy it hits. Slows do not stack. Re-hitting refreshes the timer. |
| Cannon | Slow ballistic shells. A shell explodes where its target stood when fired, with full damage to every enemy in the splash radius. Fast enemies can outrun it. |
| Balance rule | Every tower has a job. Cannons beat clumps and heavy enemies, arrows beat fast and lone enemies, ice multiplies the rest. Arrow + ice alone must lose before wave 8, cannon alone must lose, and a mix must win. `tests/game/balance.test.ts` enforces this. |

## Session roadmap

| Session | Scope | Status |
| --- | --- | --- |
| 1 | Skeleton: isometric map, fixed path, enemies moving along the path, enemy reaching base deducts 1 HP | Done |
| 2 | Combat: tower placement, money, projectiles, ice slow, cannon splash, bounties | Done |
| 3 | Waves, enemy types, upgrades, selling, pause and speed, win and lose, balance | In review |
| 4 | 20 waves, the Titan, base damage states down to a ruin | In review |
| 5+ | Not yet planned | Out of scope |

## Out of scope until the user asks

Enemy abilities (armor, healing, flying), more maps, particle or sound effects, difficulty settings, tower targeting modes, save data, menus. Do not add these, and do not add hooks or stubs for them ahead of time.

HP bars, range rings, level markers and placement highlights are UI feedback, not effects. They are allowed.

## Working agreement

- Each session has a spec in `.kiro/specs/`. Build only what the active spec lists.
- Add tests for game logic when the user asks for them. Sessions 2 and 3 ask for them.
- When a number is retuned, re-run `npm test`. The balance tests fail on purpose if the game stops having every tower matter.
- Work on a feature branch and open a PR. Do not merge it. The user verifies in a real browser first.
- End each session by telling the user how to run the game and listing the acceptance steps.
