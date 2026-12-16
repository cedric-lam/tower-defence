# 20 waves: requirements

## Scope

1. The game has 20 waves. Waves 1 to 10 are exactly as they were, with the boss on wave 10.
2. Waves 11 to 20 are new and harder. The player has to keep upgrading and building, and repairing pays off.
3. Wave 20 has a final boss, the Titan, with much more HP than the wave 10 boss, a distinct look, and a higher cost to the base.
4. The game is won when wave 20 ends with the base standing. The HUD shows `Wave X / 20`, and the preview marks the final wave.
5. The base shows damage over its whole range. At 10 HP it is whole. Each HP lost adds visible damage. At 0 HP it is destroyed. Repairing removes the damage in reverse order, back to a pristine base at 10 HP.
6. Game logic stays in `src/game/` and the renderer only reads state.
7. After wave 10 is cleared with the base standing, the base is upgraded: its maximum HP goes from 10 to 20 and its current HP goes up by 10 (7 / 10 becomes 17 / 20). The HUD shows HP against the current maximum, repairs cap at the current maximum with the same escalating price, and the castle's damage states scale to the maximum: whole at full HP, a ruin at 0, before and after the upgrade.

## Acceptance

- `npm test` passes. The suggested plan wins all 20 waves, the same plan without repairs also wins but only with 1 to 4 base HP, arrow + ice only and cannon only still lose, and stopping the shopping after wave 10 loses.
- Every test from earlier sessions still passes. Tests that hard-coded 10 waves, 1 HP per leak or the old preview shape were updated, and nothing else was relaxed. Waves 1 to 10 have the same data (a test pins their sizes and group lists).
- `npm run build` passes, and `grep -rEn "three|document|window|Math\.random|Date\.now|performance|requestAnimationFrame" src/game` prints nothing.

## How to verify (browser)

Run `npm run dev` and open http://localhost:5173. The dev server adds `td.jump`, `td.hp` and `td.help()` to the console. They are not in the production build.

| Item | How to check |
| --- | --- |
| Wave counter | The left panel shows `Wave 0 / 20`. After wave 10 it goes on to `Wave 10 / 20 · cleared, ready for next` and Start wave 11 is enabled. The game is not won at wave 10. |
| Wave 10 and its boss | Console: `td.jump(10)`, then press Start wave 10. The preview says "clearing it upgrades the base to 20 HP". The boss (black armour, bone horns, red eyes) walks in after about 20 seconds. The defence kills it before the base. |
| The upgrade | `td.jump(10)`, `td.hp(7)`, Start wave 10 and let it finish (x2 helps). `Base HP: 7 / 10` becomes `Base HP: 17 / 20`, the message line says the base is upgraded, the castle bursts golden and then looks better than at 7 / 10. Do it again with `td.hp(10)` to get 20 / 20, or `td.hp(1)` to get 11 / 20. |
| Repair cap | Before the upgrade, `td.hp(10)` shows `Repair (HP full)`. After it (`td.jump(11)`), `td.hp(10)` shows `Repair $20` and you can repair up to 20 / 20. Prices go $20, $30, $40 and carry over the upgrade. |
| Wave 11 to 19 preview | After `td.jump(11)` the preview reads `Next: wave 11 · 34 enemies`, `16 heavy (x2.9 HP)`, `18 infantry (x2.9 HP)`. Tougher enemies are drawn a little bigger, and their HP bars take longer to empty. |
| Final wave preview | After `td.jump(20)` the preview reads `Next: FINAL wave 20 · 109 enemies` and the Titan line says `costs 5 base HP if it gets in`. While wave 20 runs it says "The final wave is on its way." |
| The Titan | `td.jump(20)`, Start wave 20. The Titan walks in after 24 seconds: about 1.6 times as tall as the boss, dark steel armour with gold trim, a gold crown with five spikes, bone horns, big spiked shoulders and a cold blue core in the chest. Its HP bar starts at 9000. |
| Titan costs 5 HP | `td.jump(20)`, then in the console `td.game.spawnEnemy("titan")` and `td.game.enemies[0].distance = td.game.path.length - 1` (or just let it through with no towers). Base HP drops by 5 and the castle shakes harder than for a normal hit. |
| Winning | Win wave 20 with the base standing and the VICTORY banner shows `You survived all 20 waves with N / 10 base HP left`. |
| Castle, every step | Console: `td.hp(10)`, then `td.hp(9)` down to `td.hp(1)`, a few seconds apart. Each step changes something you can see. See "Castle damage states" below. After `td.jump(11)` the base has 20 HP and `td.hp(20)` down to `td.hp(1)` shows the same ten steps, each two HP apart (20 whole, 19 and 18 step 1, ... 1 is step 9, only 0 is destroyed). |
| Destroyed | `td.hp(0)`. Towers collapse to stumps, walls to rubble lines, the keep to a shell, with fires and thick smoke, and the DEFEAT screen appears. |
| Repair restores step by step | `td.hp(1)`, then `td.game.money = 5000` and press Repair repeatedly. After each press the newest damage is gone: the fires first, then the collapsed towers and walls come back, up to a whole castle at 10 HP. Prices go $20, $30, $40, ... |
| Jump commands | `td.jump(1)` to `td.jump(20)` reset the game and get ready for that wave. Up to wave 10 the defence is the suggested plan's wave 10 layout and the base is 10 / 10, from 11 on it is its 30-tower layout and the base is 20 / 20. `td.hp(n)` sets the base HP between 0 and the current maximum (10 or 20), `td.hp()` reports it. `td.help()` lists them. |

## Terrain

The ground and the road were redone to match the models: varied grass, a paved road with an arrow on every tile, stones along its edge, and scattered tufts, flowers, stones, bushes and a few trees that clear when a tower is placed. The placement highlight, the range rings and clicking tiles work as before. See "Terrain" in design.md.

| Item | How to check |
| --- | --- |
| Grass | Tiles differ in green, each with lighter and darker patches, a dirt side and a lip of grass. Look for tufts, small flowers (white, yellow, pink, blue, red), grey stones and a few bushes. |
| Trees | A handful of small pines, mostly on the map edge. None next to the portal or the castle. |
| Road | Paving stones in a few tans on darker mortar, a lighter worn lane down the middle, stones along both edges. |
| Direction | Every road tile except the first and last has a brown arrowhead (a "V" lying flat) with its point toward the castle. Follow them from the portal: east along the top, south, west along the middle, south, east to the castle. |
| Placement | Press an Arrow, Ice or Cannon button and move over the grass. The tile you are over lights up green with its range ring, and its flowers and tufts disappear so you can see it. Click: the tower stands on bare ground. Sell it or Undo: the details come back. |
| Ranges | Press `Ranges: on`. The rings of every tower are visible over the grass, the road and the details. |
| Clicking | Hover and click tiles near trees, on the road and at the edge: the label and the selection still follow the tile under the pointer. |
| Draw calls | In the dev console: `td.renderer.renderer.info.render.calls` after a frame. The empty board is 68, the wave 20 scene (`td.jump(20)`, then 28 spawned enemies) is about 650, against 214 and 807 before. |

## Castle damage states

The table is for a base of 10 HP, one step per HP. With a base of 20 HP the same ten steps are spread over 20 HP.

| Base HP | Step | What changes |
| --- | --- | --- |
| 10 | 0 | A whole castle: four blue-roofed towers, walls, keep, flag, banners, torches |
| 9 | 1 | The south-east tower roof slumps, a crack and soot on the south wall, a merlon chipped |
| 8 | 2 | The south-east tower cracks, the east wall cracks, smoke starts, the outer flag piece tears |
| 7 | 3 | The keep cracks, the north-east roof slumps, merlons fall from the east wall, the gate banners tear |
| 6 | 4 | A section of the south wall collapses |
| 5 | 5 | The keep roof is scorched, a section of the east wall collapses, more smoke |
| 4 | 6 | The keep roof burns, the north-east tower loses its roof, the outer flag is gone, the west roofs slump |
| 3 | 7 | The south-east tower loses its roof, part of the north wall collapses, more fire |
| 2 | 8 | The keep roof caves in, the south-east tower top breaks off, a gate leaf falls, the banners are gone |
| 1 | 9 | Both west towers lose their roofs, the north-east top breaks, the keep top collapses, the flag pole snaps, the gate arch falls |
| 0 | 10 | Collapse: every tower a stump, walls reduced to rubble lines, the keep a shell, fires and thick smoke. The stones are also sooty from step 1 on and glow from the fires inside from step 6. |
