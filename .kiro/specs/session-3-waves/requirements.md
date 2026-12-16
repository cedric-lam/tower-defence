# Session 3: Waves, upgrades, sell and balance - Requirements

Core rules (grid, path, economy, separation) are in `.kiro/steering/product.md` and `.kiro/steering/structure.md`. Final numbers are in `design.md`.

## Introduction

Turn the Session 2 sandbox into a complete game. The player plays 10 waves of grouped enemies, builds and upgrades towers, and wins by surviving wave 10 or loses when the base reaches 0 HP. Balance is a core requirement: every tower type must have a job.

## Requirements

### R1. Waves

1. The game SHALL have 10 waves, defined as data in `src/game/waves.ts`.
2. A wave SHALL be made of groups. Members of one group spawn close together (a short, fixed gap), so they travel as a clump. Groups in a wave are separated by a longer delay.
3. THE HUD SHALL have a **Start wave** button. WHEN pressed, THE game SHALL start the next wave. WHILE a wave is running, or after the game is won or lost, THE button SHALL be disabled.
4. A wave SHALL be over when all its enemies have spawned and none is left on the map, whether they were killed or reached the base.
5. WHEN a wave ends and the base is alive, THE game SHALL pay a $50 wave-clear bonus once.
6. The HUD SHALL show the wave number as `Wave n / 10` and whether it is running or ready.

### R2. Enemy types

1. **Infantry:** the baseline enemy.
2. **Fast:** much quicker than infantry, with low HP.
3. **Heavy:** slower than infantry, with high HP.
4. **Boss:** appears once, on wave 10. Very high HP, slowest of all.
5. Each type SHALL have its own HP, speed and bounty. A kill pays the bounty of the enemy's type.
6. Types SHALL look different (colour and size), and the boss SHALL be clearly the largest.
7. An enemy that reaches the base SHALL still deduct 1 HP, whatever its type.
8. The **Spawn enemy** button SHALL stay, and spawns one infantry for testing.

### R3. Win and lose

1. THE player SHALL lose WHEN base HP reaches 0. THE game SHALL stop updating, the HUD SHALL show a defeat banner with the wave reached, and tower actions SHALL be refused.
2. THE player SHALL win WHEN wave 10 ends with the base alive. THE HUD SHALL show a victory banner and tower actions SHALL be refused.
3. Both banners SHALL have a **Play again** button that resets the game without reloading the page.

### R4. Pause and speed

1. THE HUD SHALL have a Pause/Resume button and x1 / x2 speed buttons. The current state SHALL be visible.
2. WHILE paused, THE game SHALL not advance enemies, towers, projectiles or wave spawning. Placing, upgrading and selling SHALL still work while paused.
3. AT x2, THE game SHALL advance twice as much simulated time per real second. Results SHALL not depend on speed (the game steps in small fixed slices).

### R5. Upgrades

1. Each tower SHALL have 3 levels: built at level 1, with 2 upgrades (level 2, level 3).
2. WHEN the player clicks a placed tower (and no tower type is selected for building), THE tower SHALL be selected. THE HUD SHALL show a panel with its type, level, current stats, next-level stats, the upgrade cost and the sell value. The tower's range SHALL be drawn on the map.
3. WHEN the player presses **Upgrade**, THE game SHALL deduct the upgrade cost and raise the level, improving the tower's stats. IF money is short, THE upgrade SHALL be refused, nothing SHALL change, and THE HUD SHALL show the cost and current money.
4. At level 3, THE upgrade SHALL be refused as maximum level and THE button SHALL say so.
5. Upgrade prices and stats SHALL be defined in `src/game/towers.ts`.
6. Projectiles already in flight SHALL keep the stats they were fired with.
7. The renderer SHALL show a tower's level (size and level markers on the tower).

### R6. Sell

1. WHEN the player presses **Sell** on a selected tower, THE game SHALL remove the tower and pay 70% of everything spent on it (build cost plus upgrades), rounded down to whole dollars.
2. THE tile SHALL be free to build on again.
3. THE HUD SHALL show the exact refund on the Sell button before it is pressed.

### R7. Balance

Balance is checked by headless simulation in `tests/game/balance.test.ts`, using real `Game` rules and fixed tower layouts.

1. **Grouped spawns:** in every wave, enemies of a group spawn at most 0.6 s apart.
2. **Cannon earns its place:** with the same money, one cannon SHALL deal more total damage than the arrows or ice it costs on a clump of enemies, and less on a lone enemy.
3. **Cannon contributes in real waves:** in a mixed layout playing a grouped wave, cannon damage SHALL be a substantial share of all tower damage.
4. **Arrow + ice alone cannot clear the middle waves:** a layout of only arrow and ice towers, spending the same money as the mixed layout (including upgrades), SHALL lose the game before wave 8.
5. **Fast enemies punish cannon-only:** a layout of only cannons, spending the same money, SHALL lose the game before wave 8.
6. **The intended mix wins:** the suggested mixed layout SHALL win with base HP to spare, with no leaks before wave 10 and the same money before each wave on every run.
7. **The boss is a real fight:** the suggested layout SHALL kill the boss before it reaches the base, steady or with uneven frame times.
8. The numbers behind these checks and what changed since Session 2 are documented in `design.md`.

### R8. HUD and info

1. THE HUD SHALL show money, base HP, wave, enemies, kills, and damage dealt so far by each tower type.
2. THE HUD SHALL show messages for wave clear, refusals, upgrade, sell, win and lose.

### R9. Separation and tests

1. Files in `src/game/` SHALL NOT import Three.js or use browser globals, and SHALL NOT use randomness or clocks.
2. The renderer and HUD SHALL NOT change game state except through `Game` public methods.
3. Vitest tests SHALL cover wave composition, upgrade and sell arithmetic, win and lose, pause and speed, and the balance checks in R7.

### R10. UX improvements (after the first playtest)

1. A label floating above the hovered tile SHALL show its coordinates and type (grass, path, start, base, or the tower name and level).
2. After a successful upgrade or sale THE selected tower SHALL be deselected. Esc, or a click on empty ground, SHALL clear the selection. A refused upgrade SHALL keep it.
3. An **Undo** button SHALL reverse the latest build, upgrade or sale, newest first, restoring money and towers exactly. It SHALL pay back what the action cost (not the sell price). It SHALL only work while no wave is running and no enemy is on the map, and only for actions made since the last wave ended. Starting a wave, or spawning a test enemy, SHALL clear the undo history. Actions made during a wave SHALL NOT be undoable.
4. Cannon barrels SHALL turn to follow the enemy the tower would shoot, and hold their last direction when nothing is in range.
5. A **Ranges** toggle SHALL draw every tower's range at once, following upgrades and sales.
6. Undo rules SHALL live in `src/game` and be covered by tests, including the exploit cases.

### R11. Next-wave preview and moving towers

1. Near the Start wave button THE HUD SHALL show the next wave to be launched: its number, how many enemies it sends, and how many of each type (for example `Next: wave 5 · 36 enemies`, `25 fast`, `11 infantry`). It SHALL update as waves start and after Reset, and SHALL be empty once the game is over.
2. THE preview SHALL be computed from the same wave data and spawn schedule the game spawns from (`summarizeWave(spawnSchedule(...))`), and SHALL NOT be a separate list.
3. The player SHALL be able to click a placed tower, press **Move**, then click an empty grass tile to relocate it. The destination follows the placement rules: not the path, start tile, base, another tower, or outside the map.
4. The fee SHALL be 10% of everything spent on the tower (build plus upgrades), rounded to the nearest dollar with .5 rounding up. THE fee SHALL be shown on the Move button, in the move hint, and in the hover label over a destination, before the click that confirms it. A move SHALL be refused, changing nothing, if money is below the fee.
5. A moved tower SHALL keep its level, its reload timer and its sell value. The fee SHALL NOT count as money invested in the tower.
6. Moving SHALL only be allowed while no wave is running and no enemy is on the map (the same quiet-map rule as undo), and not after a win or a loss. A move in progress SHALL be cancelled if that stops being true.
7. A move SHALL be recorded in the undo history. Undoing it SHALL put the tower back on its old tile and refund the fee exactly. The undo history rules (cleared by a wave start or a test enemy, newest first) apply to moves too.
8. The preview and move rules SHALL live in `src/game` and be covered by tests.

## Out of scope

Enemy abilities (armor, healing, flying), new maps, save data, sound, particle or splash effects, difficulty settings, tower targeting modes.

## Acceptance test

See `design.md`, sections "Suggested plan and budget" and "Acceptance steps", for the exact tower layout, the money before each wave, and the steps. The user plays from wave 1 to a win or a loss without reloading.
