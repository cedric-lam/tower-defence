# 20 waves: requirements

## Scope

1. The game has 20 waves. Waves 1 to 10 are exactly as they were, with the boss on wave 10.
2. Waves 11 to 20 are new and harder. The player has to keep upgrading and building, and repairing pays off.
3. Wave 20 has a final boss, the Titan, with much more HP than the wave 10 boss, a distinct look, and a higher cost to the base.
4. The game is won when wave 20 ends with the base standing. The HUD shows `Wave X / 20`, and the preview marks the final wave.
5. The base shows damage over its whole range. At 10 HP it is whole. Each HP lost adds visible damage. At 0 HP it is destroyed. Repairing removes the damage in reverse order, back to a pristine base at 10 HP.
6. Game logic stays in `src/game/` and the renderer only reads state. The visuals and the sound below are view-only: no file in `src/game/` and no test changed for them.
7. After wave 10 is cleared with the base standing, the base is upgraded: its maximum HP goes from 10 to 20 and its current HP goes up by 10 (7 / 10 becomes 17 / 20). The HUD shows HP against the current maximum, repairs cap at the current maximum with the same escalating price, and the castle's damage states scale to the maximum: whole at full HP, a ruin at 0, before and after the upgrade.

8. The upgrade is unmistakable. After wave 10 the castle is permanently a grand golden fortress (gold roofs and trim, three extra towers, a taller keep with a second storey, a wider walled base, big banners, brighter torches). It grows out of the ground with the golden burst. At 20 / 20 it is splendid, then it is ruined step by step, the gold dulls and breaks, the extra towers collapse one after another, and repair restores it in reverse.
9. Damage steps differ a lot. HP 7 of 10 (and 14 of 20) looks battered next to full HP from the normal camera: two roofs slumped, two wall sections down, cracks, soot and smoke.
10. When an enemy gets through, a bolt of lightning strikes the castle with a flash, sparks and a thunder crack, on top of the shake and the red flash. The Titan's strike is bigger and louder. Bolts are at least 0.7 s apart and a flash right after another is weaker, so a run of leaks does not strobe.
11. Sound, synthesized with WebAudio (no audio files): tower shots, explosions, enemy walking, hurt cries and death, boss and Titan entrances (with a hush before the Titan), laboured breathing and angry roars at low boss HP, the base alarm and thunder, coins for build, upgrade and sell, a jingle for a cleared wave, the base-upgrade fanfare, victory and defeat stingers, the repair chime. Voices are capped per group, repeated sounds are throttled, the master volume is modest and goes through a compressor. A Sound button in the HUD (and the M key) mutes it and the choice is remembered. Audio starts on the first click or key press. Pausing silences the battle.

## Acceptance

- `npm test` passes. The suggested plan wins all 20 waves, the same plan without repairs also wins but only with 1 to 4 base HP, arrow + ice only and cannon only still lose, and stopping the shopping after wave 10 loses.
- Every test from earlier sessions still passes. Tests that hard-coded 10 waves, 1 HP per leak or the old preview shape were updated, and nothing else was relaxed. Waves 1 to 10 have the same data (a test pins their sizes and group lists).
- `npm run build` passes, and `grep -rEn "three|document|window|Math\.random|Date\.now|performance|requestAnimationFrame" src/game` prints nothing.

## How to verify (browser)

Run `npm run dev` and open http://localhost:5173. The dev server adds `td.jump`, `td.hp`, `td.leak`, `td.weak`, `td.entrance`, `td.sound`, `td.sounds`, `td.measureSound`, `td.audioStats` and `td.help()` to the console. They are not in the production build.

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
| Draw calls | In the dev console: `td.renderer.renderer.info.render.calls` after a frame. The empty board is 72, the wave 20 scene (`td.jump(20)`, then 28 spawned enemies and the Titan) is about 670, against 214 and 807 before the terrain work. |

## Castle, lightning and sound: how to verify

Click the page once first so the browser lets audio start. Everything below is typed in the browser console of `npm run dev`.

### Castle states

| Item | How to check |
| --- | --- |
| Normal castle, every step | `td.jump(1)`, then `td.hp(10)`, `td.hp(9)`, ... `td.hp(0)` a few seconds apart. Every HP is a different picture. `td.hp(7)` against `td.hp(10)` must be plainly different at normal zoom: two tower roofs slumped, two wall sections down, cracks, soot and smoke. |
| Upgraded castle, every step | `td.jump(11)` (base 20 / 20), then `td.hp(20)`, `td.hp(18)`, `td.hp(16)`, `td.hp(14)`, ... `td.hp(0)`. 20 is a gold-roofed fortress with extra towers. At 14 it is clearly battered (same step as 7 of 10). The gold dulls and is stone by step 6, the extra towers fall at steps 5, 6 and 7, the tall keep roof falls at step 6. |
| The upgrade moment | `td.jump(10)`, `td.hp(7)`, Start wave 10, press x2, wait for the boss to die. The base becomes 17 / 20, the golden burst plays, the castle grows out of the ground in about a second and stays golden. |
| Repair in reverse | `td.hp(1)`, `td.game.money = 5000`, press Repair many times. Each press removes the newest damage: fires go, towers and walls come back, the gold returns. At 20 / 20 it is the grand castle again. |

### Lightning

| Item | How to check |
| --- | --- |
| Normal strike | `td.leak()`. The enemy reaches the base on the next frame: a white bolt with forks hits the castle, the picture flashes, sparks and a ring burst at the strike, the castle flashes white and then red, and shakes. About a third of a second. |
| Titan strike | `td.leak("titan")`. Costs 5 HP, the bolt is thicker and taller and lasts about 0.6 s with a third flash. |
| No strobing | Press Spawn enemy (Space) 5 times with no towers and let them all through at x2, or run `td.leak()` several times quickly. Bolts are at least 0.7 s apart and a flash less than 1.3 s after another is weaker. |
| Any HP drop | `td.hp(3)` from a higher value counts as a hit too (the view only sees HP go down). |

### Sounds

`td.sounds()` lists every sound, `td.sound("cannon")` plays one (even if throttled). `td.measureSound()` renders all of them offline and reports peak and loudness, so you can check them without speakers: none may be silent and all peak below 1.

| Group | Sounds | How to hear it |
| --- | --- | --- |
| Towers | `arrow`, `cannon`, `explosion`, `ice` | `td.jump(5)`, Start wave 5. Arrows whoosh, cannons boom then their shells explode where they land, ice crackles. |
| Enemies | `march` (infantry), `steps` (fast), `stomp` (heavy, boss, Titan), `hurt`, `death` | Same wave. Infantry are a low rumble, fast ones quick taps, heavy ones deep steps. Hurt cries are rare (rate-limited). Kills make a short dissolve. |
| Boss | `bossRoar` | `td.entrance("boss")`, or Start wave 10 after `td.jump(10)`. A low roar, then slow heavy steps. |
| Titan | `titanRoar`, `titanHorn` | `td.entrance("titan")`: everything goes quiet for 1.3 s, then the deeper roar and the horn. In the real game (`td.jump(20)`, Start wave 20, x2) the hush starts about 1.3 s before the Titan appears. |
| Boss low HP | `breath`, `angryRoar` | `td.weak("boss")` or `td.weak("titan")`: a boss with 20% HP. Laboured breathing every 2.4 s and an angry roar every 7 to 10 s. |
| Base | `alarm`, `thunder`, `thunderBig` | `td.leak()` (alarm and thunder), `td.leak("titan")` (alarm and the big thunder). |
| Money | `coin` (build), `coinUp` (upgrade), `sell`, `repair` | Build, upgrade and sell a tower. `td.hp(5)` and press Repair for the chime. Undoing a build or sale also makes a coin sound. |
| Stingers | `jingle` (wave cleared), `fanfare` (base upgraded), `victory`, `defeat` | Clear a wave (or in the console, `td.jump(3)`, Start wave 3, `td.game.enemies = []` with `td.game.spawnQueue = []` clears it at once). Wave 10: fanfare. `td.jump(20)` and the same trick: victory. `td.hp(0)`: defeat. |
| Mute | HUD `Sound: on / off`, key M | Click it: silence at once, and the choice is kept after a reload. |
| Pause | Pause button | During a wave press Pause: steps, shots and roars stop, and nothing new starts. Resume and they come back. |
| Limits | `td.audioStats()` | During a big wave read it: `active` stays at 16 or less, `throttled` and `capped` count the sounds that were dropped on purpose. |

## Castle damage states

The table is for a base of 10 HP, one step per HP. With a base of 20 HP the same ten steps are spread over 20 HP (20 whole, 19 and 18 step 1, 17 and 16 step 2, ...). The upgraded castle has the same schedule plus its extra parts, listed in the last column.

| Base HP | Step | What changes | Upgraded castle only |
| --- | --- | --- | --- |
| 10 | 0 | A whole castle: four blue-roofed towers, walls, keep, flag, banners, torches | Gold roofs and trim, three extra towers, a second storey and a tall gold roof on the keep, a wider plinth, big banners, bright braziers |
| 9 | 1 | The south-east tower roof slumps, a long crack and soot on the south wall, a merlon chipped, a wisp of smoke | |
| 8 | 2 | The middle of the south wall collapses, the north-east roof slumps, the east wall cracks, the flag tears | |
| 7 | 3 | The north-east roof burns off with a fire, the middle of the east wall collapses, the keep roof is scorched, the keep cracks, the gate banners tear | The east extra tower's roof slumps |
| 6 | 4 | The south-east roof is lost with a fire, the keep roof burns, both west roofs slump | East tower loses its roof, the south one slumps |
| 5 | 5 | Part of the north wall collapses, a gate leaf falls | East extra tower collapses, the north one slumps |
| 4 | 6 | The keep roof caves in, the south-east tower top breaks off | The gold turns to dull stone, the tall keep roof falls, the south extra tower collapses |
| 3 | 7 | The north-east top breaks, both west roofs are lost, the west part of the south wall collapses | North extra tower collapses |
| 2 | 8 | The top of the keep falls, the flag pole snaps, the gate arch falls, the west part of the east wall collapses | |
| 1 | 9 | The last standing towers burn, the gate is a heap of stones | |
| 0 | 10 | Collapse: every tower a stump, walls reduced to rubble lines, the keep a shell, fires and thick smoke. The stones are sooty from step 1 on (down to half brightness) and glow from the fires inside from step 6. | Gold is dark and broken |
