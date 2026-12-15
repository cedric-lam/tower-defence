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

- **Left panel:** money, base HP, wave, enemies, kills, damage dealt by type, hovered tile, tower buttons, the selected tower panel, and a message line.
- **Selected tower panel:** type and level, current stats, next-level stats, **Upgrade $x** (or "Max level"), and **Sell +$y**. Clicking a placed tower while no build type is selected opens it. Esc or clicking empty ground closes it.
- **Top-right controls:** Start wave, Pause/Resume, x1, x2, Spawn enemy, Reset.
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

Coordinates are `(col, row)`. `(0, 0)` is the top corner of the diamond. Columns increase toward the bottom-right, rows toward the bottom-left. The HUD's `Tile` line shows the tile under the pointer, so hover and read it before you click. A tall tower hides the tile behind it from the camera, and a click there selects the tower in front. Aim at the lower part of a tile if the label shows a neighbour.

## Acceptance steps

1. Start. HUD: `Money: $200`, `Base HP: 10 / 10`, `Wave 0 / 10 · ready`. Banner hidden. Button says `Start wave 1`.
2. **Upgrade and sell arithmetic.** Click **Arrow $50**, then tile `(4, 2)`. Money $150. Click that tower. Panel: `Arrow tower · level 1 / 3`, `Upgrade $40`, `Sell +$35`. Press Upgrade: $110, level 2, button `Upgrade $70`, `Sell +$63`. Press Upgrade: $40, level 3, `Max level`, `Sell +$112`. Press Upgrade again: refused, money stays $40. Press **Sell**: money $152. Press **Reset** to start clean.
3. **Waves 1 to 10 with the plan above.** Before each wave, make the purchases in the table, check your money against the "Money at start" column, then press **Start wave n**. Use **x2** to halve the waiting. Each wave ends with `+$50 bonus` in the message line.
4. **Cannon earns its place.** Watch the `Damage dealt` line. By wave 4 the cannon's number is larger than the arrow's. By wave 7 it is more than twice as large. Select a cannon and watch its splash hit whole clumps.
5. **Pause and speed.** Press Pause during a wave: everything freezes, label says `paused`, you can still upgrade. Press Resume. Try x1 and x2.
6. **Win.** After wave 10 the banner says `VICTORY`. The final money should be `$746`. Start wave and Spawn enemy are refused. Press **Play again**: back to $200, wave 0, no towers.
7. **Lose.** Press Play again if needed, then press **Start wave 1** twice without building. The base falls in wave 2: banner says `DEFEAT`. Play again works.
8. **Balance.** Play arrow + ice only (for instance arrows and ice on the same tiles, with upgrades, never a cannon). You should fall between wave 4 and 7. Play cannon only and you should fall at wave 5, the 25 fast enemies.

## Decisions to review

- **Cannon shells are ballistic now.** This is a mechanic change beyond number tuning. It is needed for "fast enemies punish cannons". Reverting it makes cannon-only win almost every game.
- **The boss costs 1 HP if it reaches the base**, like every enemy. If you want it to hurt more, give enemies a per-type base damage. It is a small change, but it alters a Session 1 rule, so I did not do it.
- **Upgrades go through a panel button.** Clicking a tower selects it. It does not upgrade it directly.
- **Reset keeps the chosen speed.** It clears pause.
- **No splash or hit effect on screen.** Effects remain out of scope.
