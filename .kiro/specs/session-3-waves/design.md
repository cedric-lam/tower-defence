# Session 3: Waves, upgrades, sell and balance - Design

## Layers (unchanged)

```
main.ts  --update(dt)-->  Game (src/game)
   |                          ^ read-only state
   +--input.update()--> BoardInput (src/ui) --checkPlacement/placeTower--> Game
   +--render(game)---> IsoRenderer (src/render)
   +--hud.update()---> Hud (src/ui) --startWave/upgradeTower/sellTower/setPaused/setSpeed/reset--> Game
```

New files: `src/game/enemies.ts`, `src/game/waves.ts`, `src/render/tile-marker.ts`, `tests/game/{waves,upgrades,controls,balance}.test.ts`, `tests/game/sim.ts`, `vitest.config.ts`.

## Game logic

### Time

`update(dt)` does nothing while paused or over. Otherwise it multiplies `dt` by the speed (1 or 2) and cuts the result into slices of at most `MAX_STEP = 1/30 s`. Every system advances once per slice. A long frame, x2 speed, and many short frames therefore give the same outcome. Enemies spawned by a wave are placed where they would be had they spawned at their exact time inside the slice, so group spacing does not depend on frame rate.

### Waves

`WAVES` in `waves.ts` is data: each wave is a list of groups `{ type, count, delay, gap }`. `spawnSchedule(wave)` turns it into a time-sorted list. `startWave()` queues the next wave. A wave ends when its queue is empty and no enemy is on the map. If the base is still standing it pays $50 and counts as cleared. Wave 10 ending with the base standing sets `status = "won"`. The base at 0 HP sets `status = "lost"` at once, with no bonus.

A leaked enemy still ends the wave normally. The bonus pays whenever the wave ends with the base alive, so a bad wave does not also cost the bonus.

### Enemies

| Type | HP | Speed (tiles/s) | Bounty | Role |
| --- | --- | --- | --- | --- |
| Infantry | 14 | 1.5 | $4 | Baseline. Comes in tight clumps. |
| Fast | 15 | 3.9 | $3 | Outruns slow shells. Spaced out within its group. |
| Heavy | 200 | 0.9 | $15 | Arrows barely dent it. Clumps tightly, so splash multiplies. |
| Boss | 2000 | 0.7 | $250 | One, on wave 10. |

Every enemy that reaches the base costs 1 HP, including the boss. That is the core rule from Session 1 and was not changed.

### Waves

Group gaps (seconds between members): infantry 0.25, heavy 0.3, fast 0.5. All are at most 0.6 s. A gap of 0.25 s at speed 1.5 puts infantry 0.375 tiles apart, well inside the cannon's splash.

| Wave | Contents (type x count, start delay in s) | Enemies |
| --- | --- | --- |
| 1 | infantry x5 | 5 |
| 2 | infantry x7 | 7 |
| 3 | infantry x6, fast x8 @6 | 14 |
| 4 | infantry x11, heavy x4 @8 | 15 |
| 5 | fast x25, infantry x11 @7 | 36 |
| 6 | heavy x7, infantry x14 @6 | 21 |
| 7 | fast x28, heavy x7 @8, infantry x16 @16 | 51 |
| 8 | heavy x10, infantry x18 @8 | 28 |
| 9 | fast x36, heavy x10 @8, infantry x18 @18 | 64 |
| 10 | infantry x20, heavy x14 @6, fast x32 @14, boss x1 @20 | 67 |

### Towers

Level 1 price is the build cost. Levels 2 and 3 show the upgrade price.

| Tower | Level | Price | Range | Reload (s) | Damage | Extra |
| --- | --- | --- | --- | --- | --- | --- |
| Arrow | 1 | $50 | 2.6 | 0.50 | 3 | homing, speed 12 |
| Arrow | 2 | +$40 | 2.8 | 0.45 | 4 | |
| Arrow | 3 | +$70 | 3.0 | 0.40 | 4 | |
| Ice | 1 | $75 | 2.3 | 0.90 | 1 | slows to 50% for 2 s |
| Ice | 2 | +$50 | 2.5 | 0.80 | 1 | slows to 40% for 2.5 s |
| Ice | 3 | +$70 | 2.7 | 0.70 | 2 | slows to 35% for 3 s |
| Cannon | 1 | $100 | 3.0 | 1.90 | 8 | ballistic, speed 5, splash 1.20 |
| Cannon | 2 | +$80 | 3.1 | 1.80 | 12 | splash 1.35 |
| Cannon | 3 | +$120 | 3.2 | 1.70 | 18 | splash 1.50 |

Total to max out: arrow $160, ice $195, cannon $300.

**Sell value** is 70% of everything spent on the tower (build plus upgrades), rounded down to whole dollars. Examples: arrow L1 $35, ice L1 $52 (52.5 rounded down), cannon L1 $70, arrow L3 $112, ice L3 $136, cannon L3 $210.

A projectile keeps the stats it was fired with, so upgrading or selling does not change a shot already in the air.

### Damage accounting

`game.damageDealt` counts HP actually removed by each tower type. Overkill is not counted. The HUD shows it, and the balance tests use it.

## What changed since Session 2, and why

Session 2 numbers made arrow + ice clear everything and left the cannon with nothing to do. I measured it before changing anything: with the Session 2 stats a cannon-only bot won 41 of 43 games, so the cannon was not underpowered. It was the strongest tower in every situation, and arrow + ice also won 26 of 44. Both problems had the same cause: enemies were soft and trickled in, so nothing needed splash and nothing punished slow shots.

| Change | Why |
| --- | --- |
| **Cannon shells are now ballistic.** They explode where the target stood when fired, instead of homing. | This is the one mechanic change. With homing shells a cannon could not miss, so fast enemies never punished it, and numbers alone could not fix that. Now long shots miss fast enemies and still hit slow, clumped ones. Arrow and ice shots still home. |
| Enemies spawn in tight groups (gaps of 0.25 to 0.5 s) | Splash needs enemies close together. |
| Infantry HP 10 to 14 | Slightly sturdier, so clumps survive a first arrow volley. |
| Heavy: 200 HP, speed 0.9, spawn 0.3 s apart | Arrows deal 3 to 4 damage, so a heavy takes dozens of arrow hits. Eight heavies in a clump take one cannon volley each. |
| Fast: 15 HP, speed 3.9, gap 0.5 s | Fast enough to outrun a shell at long range, tough enough that a level 1 cannon (8 damage) needs two hits. |
| Boss: 2000 HP, speed 0.7 | See "The boss" below. |
| Bounties lowered: infantry $20 to $4, plus per-type values | Groups of 20 to 40 enemies would otherwise flood the economy. Total income is what limits how much of everything a player can buy. |
| Wave clear bonus: $50 | As requested. |
| Arrow: damage 2 to 3 at level 1, reload 0.4 to 0.5 s. Level 3 damage is 4, not 6. | Arrow level 3 was the best damage per dollar in the game. Capping it keeps upgrades useful but stops arrows from doing the cannon's job. |
| Cannon: damage 6 to 8, reload 1.7 to 1.9 s, splash 1.3 to 1.2 | A stronger hit and a slower reload, so a lone cannon is clearly worse than arrows on a single target. |
| Ice: unchanged at level 1, with two upgrades | Ice is a force multiplier. A slowed enemy spends twice as long in range of everything. |

### Results

These are measured by the tests in `tests/game/balance.test.ts`.

**Equal cost, one group walks past** (a $100 cannon against two $50 arrows, damage dealt):

| Group | Cannon vs two arrows |
| --- | --- |
| 10 infantry in a clump | cannon deals 2.2x more |
| 6 heavy in a clump | cannon deals 2.6x more |
| 1 lone heavy | cannon deals 0.5x |
| 1 lone infantry | cannon deals 0.4x |
| 10 fast | cannon deals 0.4x |

**For $200:** 2 cannons let 7 of 8 fast enemies through. 4 arrows let none through.

**Whole games** (hand-built plus seeded random shopping lists, steady and uneven frame times):

| Layout | Result |
| --- | --- |
| Arrow + ice only | 0 wins out of about 60 layouts per run. All lose by wave 7. Typical loss is wave 6. |
| Cannon only | Typical loss is wave 5, when 25 fast enemies arrive. In roughly 1 random layout in 60 a cannon-only game scrapes a win with 1 to 3 HP left. The tests allow that and require every cannon-only game to lose or to win with at most 3 HP. |
| Mixed | Roughly half of random mixed layouts win. The suggested plan wins with 10 HP. |

In the suggested plan the cannon deals 65 to 89% of all damage in waves 4 to 10, and 35% in wave 3, its first wave.

### The boss

My first version had a 4,800 HP boss. In testing the defence never killed it: the boss walked the whole path, cost 1 HP, and the game was won anyway. I caught this because the money after wave 10 was $250 short of what the wave table says, which is exactly the boss bounty. The boss is now 2,000 HP. The suggested plan kills it at about tile 20 to 24 of 28, with about 4 tiles to spare, and it holds under uneven frame times. Three tests (`the boss is a real fight`) fail if the boss ever gets through.

## Rendering

- Enemy types differ in colour and scale: infantry red, fast orange and small, heavy purple and large, boss near black with red horns and the largest size. Slowed enemies turn blue.
- A tower grows 12% per level and shows one gold dot per upgrade.
- `TileMarker` draws a highlighted tile with a range ring. The renderer uses one for hover (green or red) and one for the selected tower (gold).

## UI

- **Left panel:** money, base HP, wave, enemies, kills, damage dealt by type, tower buttons, the selected tower panel, and a message line.
- **Floating tile label:** hangs above the tile under the pointer and shows its coordinates and what it is (`grass`, `path`, `start`, `base`, or the tower name and level). It never takes clicks.
- **Selected tower panel:** type and level, current stats, next-level stats, **Upgrade $x** (or "Max level"), **Move $z**, and **Sell +$y**. Clicking a placed tower while no build type is selected opens it. It closes after a successful upgrade or sale, on Esc, and when you click empty grass, a path tile, or the dark background. A refused upgrade leaves it open so you can still sell.
- **Top-right controls:** Start wave, the **next-wave preview**, Pause/Resume, x1, x2, **Undo** (with a line saying what it would undo), **Ranges: on/off**, Spawn enemy, Reset.
- **End banner:** VICTORY or DEFEAT with **Play again**.

Upgrade is a button in a panel and not a direct click on the tower, so a stray click cannot spend money.

## Suggested plan and budget (used in the acceptance test)

Money is fully predictable: every wave in this plan ends with no leaks until wave 10, so each bounty is paid. Money before a wave = money after the previous wave's shopping + that wave's bounties + $50.

| Wave | Money at start | Buy | Left after buying | Bounties | Bonus | Next wave starts with |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | $200 | Arrow (4,2), Arrow (3,4), Ice (3,2) = $175 | $25 | +$20 | +$50 | $95 |
| 2 | $95 | Arrow (2,2) = $50 | $45 | +$28 | +$50 | $123 |
| 3 | $123 | Cannon (5,2) = $100 | $23 | +$48 | +$50 | $121 |
| 4 | $121 | Upgrade Arrow (3,4) to L2 $40, Upgrade Cannon (5,2) to L2 $80 | $1 | +$104 | +$50 | $155 |
| 5 | $155 | Upgrade Cannon (5,2) to L3 $120 | $35 | +$119 | +$50 | $204 |
| 6 | $204 | Upgrade Ice (3,2) to L2 $50, Arrow (3,4) to L3 $70, Arrow (4,2) to L2 $40 | $44 | +$161 | +$50 | $255 |
| 7 | $255 | Cannon (6,2), Cannon (3,5) = $200 | $55 | +$253 | +$50 | $358 |
| 8 | $358 | Cannon (2,4), Cannon (7,2) = $200, Upgrade Cannon (7,2) to L2 $80 | $78 | +$222 | +$50 | $350 |
| 9 | $350 | Cannon (4,4), Cannon (6,4) = $200, Upgrade Cannon (2,4) to L2 $80 | $70 | +$330 | +$50 | $450 |
| 10 | $450 | Upgrade Cannon (2,4) to L3 $120, Arrow (4,2) to L3 $70, Cannon (6,4) to L2 $80 and L3 $120 | $60 | +$636 (includes the $250 boss) | +$50 | **$746 final** |

Enemies per wave: 5, 7, 14, 15, 36, 21, 51, 28, 64, 67. Expected result: base HP 10 / 10. Uneven frame times on a slow machine can let one enemy through in wave 10, so 9 / 10 is also normal. The tests require at least 8 / 10 under uneven frame times.

If you leak an enemy, its bounty is lost, every later budget is lower by that amount, and the final money is lower than $746. The game stays winnable with a few leaks.

Coordinates are `(col, row)`. `(0, 0)` is the top corner of the diamond. Columns increase toward the bottom-right, rows toward the bottom-left. The floating label above the pointer shows the tile's coordinates, so hover and read it before you click. A tall tower hides the tile behind it from the camera, and a click there selects the tower in front. Aim at the lower part of a tile if the label shows a neighbour.

## Acceptance steps

1. Start. HUD: `Money: $200`, `Base HP: 10 / 10`, `Wave 0 / 10 · ready`. Banner hidden. Button says `Start wave 1`.
2. **Upgrade and sell arithmetic.** Click **Arrow $50**, then tile `(4, 2)`. Money $150. Click that tower. Panel: `Arrow tower · level 1 / 3`, `Upgrade $40`, `Sell +$35`. Press Upgrade: $110, level 2, and the panel and range ring close. Click the tower again: `Upgrade $70`, `Sell +$63`. Press Upgrade: $40, level 3, panel closes. Click it again: `Max level`, `Sell +$112`. Press Upgrade: refused (maximum level), money stays $40, panel stays open. Press **Sell**: money $152, panel closes. Press **Reset** to start clean.
3. **Waves 1 to 10 with the plan above.** Before each wave, make the purchases in the table, check your money against the "Money at start" column, then press **Start wave n**. Use **x2** to halve the waiting. Each wave ends with `+$50 bonus` in the message line.
4. **Cannon earns its place.** Watch the `Damage dealt` line. By wave 4 the cannon's number is larger than the arrow's. By wave 7 it is more than twice as large. Select a cannon and watch its splash hit whole clumps.
5. **Pause and speed.** Press Pause during a wave: everything freezes, label says `paused`, you can still upgrade. Press Resume. Try x1 and x2.
6. **Win.** After wave 10 the banner says `VICTORY`. The final money should be `$746`. Start wave and Spawn enemy are refused. Press **Play again**: back to $200, wave 0, no towers.
7. **Lose.** Press Play again if needed, then press **Start wave 1** twice without building. The base falls in wave 2: banner says `DEFEAT`. Play again works.
8. **Balance.** Play arrow + ice only (for instance arrows and ice on the same tiles, with upgrades, never a cannon). You should fall between wave 4 and 7. Play cannon only and you should fall at wave 5, the 25 fast enemies.


## UX improvements (added after the first playtest)

### 1. Floating tile label
`src/ui/tile-label.ts` is a small DOM element with `pointer-events: none`. Each frame `BoardInput` finds the tile under the pointer and asks the renderer for its screen position (`tileScreenPosition(col, row, lift)`). Tiles with a tower use a bigger lift so the label clears the tower. The label stays inside the window. The old corner `Tile` line is gone.

### 2. Selection clears
A successful upgrade or sale clears the selected tower, which hides the panel and the gold range ring. Esc clears it, and so does a click on empty grass, a path tile, or anywhere off the map. A refused upgrade (no money, max level) keeps the selection.

### 3. Undo
Rules live in `Game` (`undo()`, `canUndo`, `nextUndo`), so they are tested without a browser.

- It reverses build, upgrade and sell, newest first. Money and towers are restored exactly: a build pays back its full cost (not the 70% sell price), an upgrade pays back its price, and a sale takes its refund back and puts the same tower back in the same place, at the same level, with the same reload timer.
- **It only works while the map is quiet and before the next wave starts.** The history is cleared when a wave starts and when **Spawn enemy** is pressed. Anything done while a wave runs, or while an enemy is on the map, is never recorded. Together these close the exploits: build, let the tower earn bounty, then undo for a full refund; or sell and rebuy mid-wave.
- It also works while paused, like building does. It is refused after a win or a loss. Reset clears it.
- The HUD shows what it would undo (`Undo: upgrade Arrow (4,2) to L2`), or why it is locked.

### 4. Cannon barrels track their target
`Game` keeps `tower.aim` (where the enemy the tower would shoot is standing) up to date every step, even while the tower reloads. The renderer turns the barrel's pivot toward it by the shortest way at 8 radians per second, and holds its last direction when nothing is in range. This is view-only: it does not change what the tower does.

### 5. Show all ranges
A **Ranges: on/off** button draws every tower's range at once (`src/render/range-overlay.ts`): a ring and a faint disc in the tower's colour (arrow green-yellow, ice cyan, cannon orange). Discs add up where ranges overlap, so a path stretch no tower covers is easy to see. It follows upgrades and sales. It does not mark uncovered path tiles for you.

## How to verify the five improvements

1. **Label.** Move the pointer over a grass tile, a path tile, the start tile `(0, 1)`, the base `(9, 6)`, and a tower. Each time a label floats above that tile, for example `(4, 2)  Arrow tower · level 1`. Move off the map and it disappears. It does not block clicking the tile under it. The old `Tile` line in the left panel is gone.
2. **Selection.** Build an arrow, click it (panel and gold ring appear), press Upgrade: both disappear at once. Click it again and press Sell: both disappear. Select a tower, then press Esc, or click empty grass, a path tile, or the dark background: both disappear each time. Select a tower with too little money and press Upgrade: the message says you need more money and the panel stays.
3. **Undo.** Build an arrow ($150 left), upgrade it ($110), then sell it: $90 is invested in it, so the sale pays 70% = $63 and you have **$173**. Press Undo three times: $110 (the sale is reversed, $63 taken back), then $150 (the upgrade, $40 back), then $200 (the build, $50 back), with a message each time and the button greyed once nothing is left. Now start wave 1: Undo greys out and says it is locked. Build a tower during the wave: still locked, even after the wave ends. After the wave ends, build a tower and Undo: only that tower goes, and what you bought before the wave stays. Pressing **Spawn enemy** also locks in earlier purchases.
4. **Barrel.** Build a cannon at `(4, 2)` and press **Spawn enemy** (Space) a few times, or start a wave. The barrel swings smoothly to follow the enemy as it walks past, left to right, and stays pointing at the last target when nothing is in range.
5. **Ranges.** Build an arrow, an ice and a cannon, then press **Ranges: off**. It reads `Ranges: on`, and a green-yellow, a cyan and an orange ring appear with faint filled discs. Upgrade a tower and its ring grows a little. Sell one and its ring goes. Press the button again to turn it off.


## Next-wave preview and moving towers (added after the second playtest)

### Next-wave preview
`summarizeWave(wave)` in `waves.ts` counts a wave's enemies by type from `spawnSchedule(wave)`, which is the very list `startWave()` spawns from. `game.nextWavePreview` returns the wave the Start wave button will launch next (`WAVES[game.wave]`), with its total and counts in the order the types first arrive. There is no second list to keep in sync: change `WAVES` and the preview changes with it (a test does exactly that).

The preview shows the *next wave to launch*, so while wave 5 is running it already shows wave 6, which helps you plan purchases during a wave. It disappears when the game is over, and reads "The final wave is on its way" once wave 10 has started. The HUD draws it under the Start wave button, with a colour dot per type that matches the enemy's colour on the map.

### Moving a tower
Rules live in `Game` (`moveTower`, `checkMove`, `moveFeeFor`, `canMoveTowers`).

- **Fee:** `moveFee(invested)` = 10% of everything spent on the tower, rounded to the nearest dollar, .5 up. Arrow L1 $5, ice L1 $8 (7.5), cannon L1 $10, cannon L2 $18, arrow L3 $16, ice L3 $20 (19.5), cannon L3 $30. The fee is *not* added to the tower's invested money, so moving never changes its sell value, and every move costs the same fee.
- **Destination:** the same tile rules as building (shared code, and a test checks the two agree on every tile): not the path, start, base, another tower, or outside the map. Moving onto its own tile is refused as `same_tile`.
- **Lock:** only while no wave is running and no enemy is on the map, and not after a win or loss. This is the same rule as undo. Pressing Move during a wave or with a test enemy on the map shows why it is refused. A move in progress is cancelled if a wave starts.
- **What stays the same:** id, level, invested money, reload timer.
- **Undo:** a move is recorded like a build, upgrade or sale. Undoing it puts the tower back on its old tile and refunds the fee exactly. Because actions are undone newest first, the old tile is always free when the undo happens.
- **Refused move:** nothing changes (money, towers).

In the interface: click a tower, press **Move $5** (the fee is on the button), and a yellow hint appears. Hover a tile: a valid destination turns green with the label `move here for $5`, an invalid one turns red with `can't move here`. Click a valid tile to confirm. A bad tile gives a message and keeps move mode on so you can pick another. Esc, or pressing **Cancel move**, backs out with nothing spent.

## How to verify the preview and moving

**Next-wave preview**
1. Before starting, the box under **Start wave 1** reads `Next: wave 1 · 5 enemies` and `5 infantry`.
2. Start wave 1. While it runs, the box already shows `Next: wave 2 · 7 enemies`. After each wave it moves on.
3. Check against the table in "Waves" above: wave 3 reads `6 infantry`, `8 fast`; wave 4 reads `11 infantry`, `4 heavy`; wave 5 reads `25 fast`, `11 infantry`; wave 10 reads `20 infantry`, `14 heavy`, `32 fast`, `1 boss`.
4. Count one: start wave 5 and watch. Exactly 25 fast and 11 infantry arrive.
5. During wave 10 the box says `The final wave is on its way.` After a win or loss it is gone. **Reset** or **Play again** brings back wave 1.

**Moving a tower**
1. Build an arrow at `(4, 2)` ($150 left). Click it. The panel has **Move $5**. Hover the button for the explanation.
2. Press **Move $5**. A yellow hint says `Moving Arrow tower from (4, 2). Click an empty grass tile. Fee $5.` and the button reads **Cancel move**.
3. Hover grass `(5, 2)`: the tile turns green and the label says `move here for $5`. Hover a path tile: red, `can't move here`.
4. Click the path, the start tile `(0, 1)`, another tower, and the tower's own tile. Each gives a message, money stays $150, and move mode stays on.
5. Click `(5, 2)`. Message: `Moved Arrow tower from (4, 2) to (5, 2) for $5.` Money is **$145**. The tower is drawn on `(5, 2)`, the panel closes, and `(4, 2)` is free.
6. Fees follow what you spent: an ice tower shows **Move $8**, a cannon upgraded once shows **Move $18**, a level 3 ice tower **Move $20**.
7. **Undo**. The hint says `Undo: move Arrow (4,2) to (5,2)`. Press it: the tower is back on `(4, 2)` and money is **$150** again.
8. **Locks.** Start a wave: the panel's button reads **Move (locked)** and pressing it says `Can't move towers while a wave is running.` The same happens with a test enemy on the map (press **Spawn enemy**). If you are choosing a tile and a wave starts, the move is cancelled. After the wave ends, moving works again, but you cannot undo a move made before the wave.
9. With less money than the fee, pressing Move says `Not enough money: moving costs $8, you have $3.` and nothing starts.
10. Esc while choosing a tile cancels with nothing spent. A moved cannon's barrel follows enemies from its new tile.

## Decisions to review

- **Cannon shells are ballistic now.** This is a mechanic change beyond number tuning. It is needed for "fast enemies punish cannons". Reverting it makes cannon-only win almost every game.
- **The boss costs 1 HP if it reaches the base**, like every enemy. If you want it to hurt more, give enemies a per-type base damage. It is a small change, but it alters a Session 1 rule, so I did not do it.
- **Upgrades go through a panel button.** Clicking a tower selects it. It does not upgrade it directly. A successful upgrade now closes the panel, so reaching level 3 takes two clicks on the tower. Undo makes a wrong upgrade safe to try.
- **Undo is a stack and is locked by waves and test enemies.** See "UX improvements".
- **The preview shows the next wave to launch.** While wave 5 runs it already shows wave 6.
- **A move fee never raises the sell value.** Otherwise repeated moves would raise both the fee and the refund.
- **Moving does not need confirmation beyond the destination click.** The fee is shown on the button, in the hint and on the hover label first.
- **Reset keeps the chosen speed.** It clears pause.
- **No splash or hit effect on screen.** Effects remain out of scope.
