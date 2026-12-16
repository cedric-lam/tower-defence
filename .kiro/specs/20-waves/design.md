# 20 waves: design

## Why enemies get an HP multiplier

I first tried bigger counts of the normal enemies. They do not work. A fully upgraded layout of the suggested plan kills 200 normal fast enemies, or 90 heavies, without one leak, and a layout of 20 towers at level 3 holds six times the size of wave 10. To make wave 20 a real test with counts alone it would need several hundred enemies, each wave lasting more than two minutes.

So from wave 11 each group carries `hpScale`: the HP of every enemy in it is multiplied (`maxHp = round(type HP x hpScale)`). Waves 11 to 20 also have bigger groups and different mixes. The bounty is per type, so a tougher wave does not pay more, which is what keeps the money in check.

- `WaveGroup.hpScale` is optional. Leaving it out means 1, so waves 1 to 10 are byte-for-byte the old data.
- The preview counts by type and multiplier, and shows `16 heavy (x2.9 HP)`.
- The renderer draws a tougher enemy a little bigger: 9% per doubling of its HP.
- The Titan group has no multiplier. Its own stats are the stats.

## The Titan

| | Boss (wave 10) | Titan (wave 20) |
| --- | --- | --- |
| HP | 2000 | 9000 (4.5 times) |
| Speed | 0.7 tiles/s | 0.6 tiles/s |
| Bounty | $250 | $400 |
| Base HP cost if it gets in | 1 | 5 |

Why 5. It is half of the starting base of 10 HP and a quarter of the upgraded base of 20 HP (see "The base upgrade"). The Titan only ever comes on wave 20, after the upgrade, so it takes 5 of 20. A base at 5 HP or less is still lost to one Titan, and a base at 6 survives with 1, but with 20 HP a normal late game leaves a wide margin, so a leaked Titan hurts without deciding the game by itself. I was told to accept that. 3 or 4 would make it a leak like any other, and 10 would cost half of a full upgraded base.

The suggested plan stops the Titan every time, with the fixed step and with ten sets of uneven frame times. It gets past the middle of the path before it dies. The HP of 9000 came from an early sweep of the plan's final layout against the wave 20 escort: 6000 died with the escort, 8000 and more got through with it, and 11000 got through even alone. The final waves were tuned afterwards with 9000, so the plan stops it with a small margin.

## How the late waves were tuned

For each wave 11 to 19 I measured the largest `hpScale` the plan's layout at that moment holds with no leaks (a "capacity" run on a fresh arena). Waves 11 to 15 start at about half of that capacity and rise towards it, so the first ones are forgiving. Waves 16 to 19 sit at or just over the capacity, so a few enemies leak. Then a random search over the scales of waves 14 to 20 picked the set that is in the game. It was tuned against a 10 HP base: the plan without repairs had to win with 1 to 4 HP, and the plan with repairs with at least 8.

The base upgrade came afterwards and made the late game too easy. Waves 16 to 19 were then raised, see "Retuning waves 16 to 19" below.

## The base upgrade

Clearing wave 10 with the base standing raises the base's maximum HP from 10 to 20 and its current HP by the same 10, so 7 / 10 becomes 17 / 20 and 10 / 10 becomes 20 / 20. It happens once, in the same step that pays the wave bonus. A lost base does not get it. Reset goes back to 10 / 10.

- Repairs cap at the current maximum (10 before, 20 after). The price is still $20 + $10 per repair bought, so it carries over the upgrade.
- The HUD shows `X / 10` before and `X / 20` after, says "clearing it upgrades the base to 20 HP" in the wave 10 preview, and announces the upgrade when it happens.
- The castle's damage step is worked out from the fraction of HP left: `baseDamageStep(hp, maxHp, 10)` in `src/game/base-condition.ts`. With 10 max HP each HP is a step. With 20 each two HP is. The two ends are exact: step 0 only at full HP, step 10 only at 0. So 7 / 10 (step 3) becomes 17 / 20 (step 2): the castle looks better at the moment of the upgrade, and a golden burst plays.
- The upgrade moves no money, so the budgets are the same as before it.

### Retuning waves 16 to 19 for the 20 HP base

With the upgrade the plan without repairs ended with 13 / 20 instead of the 1 to 4 / 10 it was tuned for. Waves 16 to 19 got a higher HP multiplier. Waves 1 to 15, wave 20 and the Titan are unchanged (9000 HP, costs 5).

| Wave | Before | Now |
| --- | --- | --- |
| 16 (everything) | x5.8 | x6.1 |
| 17 (armoured column) | x5.0 | x5.4 |
| 18 (two fast rushes) | x5.3 | x5.4 |
| 19 (last wave before the finale) | x5.8 | x6.0 |

I found them with a random search over about 3100 candidates in two rounds. A candidate had to pass all of these: the plan without repairs wins with 5 to 8 HP, the plan with repairs ends with at least 12, stopping the shopping after wave 16 loses even with repairs, and six sets of uneven frame times win with repairs. All four multipliers had to go up. In the stricter second round only two candidates passed, and I picked the one whose uneven-frame runs were safest.

| Run | After the upgrade, before the retune | Now |
| --- | --- | --- |
| Plan, never repairing | wins with 13 / 20 | wins with **8 / 20** |
| Plan, repairing with spare money | wins with 19 / 20 (6 repairs, $270) | wins with **13 / 20** (5 repairs, $200, before wave 20) |
| HP lost in waves 16 to 19 | 3 (w16) + 4 (w18) = 7 | 5 (w16) + 1 (w18) + 6 (w19) = 12 |
| Uneven frame times, with repairs (10 runs) | all win with 20 / 20 | all win with 9 to 20 / 20 |
| Uneven frame times, no repairs (10 runs) | all win with 13 to 19 / 20 | all win with 4 to 13 / 20 |

The Titan wave still leaks nothing and the Titan is stopped in every run. If it got through it would cost 5 of 20.

Stopping the shopping after wave N (the plan stops there, the player keeps playing):

| Stopped after wave | Before the retune, repairs | Now, repairs | Before the retune, no repairs | Now, no repairs |
| --- | --- | --- | --- | --- |
| 10 | lost at 15 | lost at 15 | lost at 14 | lost at 14 |
| 12 | lost at 16 | lost at 16 | lost at 16 | lost at 16 |
| 14 | lost at 18 | lost at 18 | lost at 18 | lost at 17 |
| 16 | wins with 7 / 20 | **lost at 19** | lost at 19 | lost at 18 |
| 17 | wins with 11 / 20 | **lost at 19** | lost at 19 | lost at 19 |
| 18 | wins with 15 / 20 | wins with 11 / 20 | wins with 4 / 20 | lost at 20 |

Stopping after wave 16 loses again even with repairs, and stopping after 18 can still win.

## Moving

Relocating towers is allowed and costs 10%, but I could not find a move that helps the suggested plan. I tried every combination of eight early towers and fourteen late tiles at the point of the plan where it fits best. None beat the plan without a move, so the plan does not move anything. Upgrading, building and repairing are shown to matter by tests. Moving is not, and I have not claimed it is.

## Economy

Bounties and the $50 wave bonus are unchanged. Waves 11 to 19 pay $258 to $739 (about $510 on average, less than wave 10's $686), and the plan spends all but $74 of it each wave. Going into wave 20 it holds $738, less than two waves of income. The waves with leaks pay less, because an enemy that gets in pays no bounty. The price of the next repair rises with every repair bought, so a player who repairs a lot pays for it.

| Wave | Enemies | HP x | Money at start | Spent on towers | Repairs | Earned (bounties + $50) | Base HP lost | Base HP after (no repairs / with repairs) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 5 infantry | 1 | $200 | $175 | - | $70 | 0 | 10 / 10 |
| 2 | 7 infantry | 1 | $95 | $50 | - | $78 | 0 | 10 / 10 |
| 3 | 6 infantry, 8 fast | 1 | $123 | $100 | - | $98 | 0 | 10 / 10 |
| 4 | 11 infantry, 4 heavy | 1 | $121 | $120 | - | $154 | 0 | 10 / 10 |
| 5 | 25 fast, 11 infantry | 1 | $155 | $120 | - | $169 | 0 | 10 / 10 |
| 6 | 7 heavy, 14 infantry | 1 | $204 | $160 | - | $211 | 0 | 10 / 10 |
| 7 | 28 fast, 7 heavy, 16 infantry | 1 | $255 | $200 | - | $303 | 0 | 10 / 10 |
| 8 | 10 heavy, 18 infantry | 1 | $358 | $280 | - | $272 | 0 | 10 / 10 |
| 9 | 36 fast, 10 heavy, 18 infantry | 1 | $350 | $280 | - | $380 | 0 | 10 / 10 |
| 10 | 20 infantry, 14 heavy, 32 fast, 1 boss | 1 | $450 | $390 | - | $686 | 0 | 20 / 20 |
| 11 | 16 heavy, 18 infantry | 2.9 | $746 | $745 | - | $362 | 0 | 20 / 20 |
| 12 | 48 fast, 16 infantry | 3.3 | $363 | $310 | - | $258 | 0 | 20 / 20 |
| 13 | 18 heavy, 30 fast, 22 infantry | 2.7 | $311 | $275 | - | $498 | 0 | 20 / 20 |
| 14 | 26 heavy, 14 infantry | 4.3 | $534 | $490 | - | $496 | 0 | 20 / 20 |
| 15 | 64 fast, 10 heavy | 4.5 | $540 | $480 | - | $392 | 0 | 20 / 20 |
| 16 | 28 infantry, 20 heavy, 44 fast | 6.1 | $452 | $410 | - | $519 | 5 | 15 / 15 |
| 17 | 32 heavy, 22 infantry | 5.4 | $561 | $535 | - | $618 | 0 | 15 / 15 |
| 18 | 98 fast, 22 heavy, 20 infantry | 5.4 | $644 | $570 | - | $739 | 1 | 14 / 14 |
| 19 | 32 infantry, 30 heavy, 64 fast | 6 | $813 | $805 | - | $730 | 6 | 8 / 8 |
| 20 | 30 infantry, 26 heavy, 52 fast, 1 titan | 3.1 | $738 | $475 | 5 ($200) | $1116 | 0 | 8 / 13 |

no repairs: WON with 8 HP, $1379 left; with repairs: WON with 13 HP, $1179 left

"Spent on towers" is the plan's shopping. Repairs only appear before wave 20 because the plan buys repairs with money it cannot spend on its list yet, and that is only the case before the last wave. A player can repair earlier, at the cost of towers. A player can repair earlier, at the cost of towers. Waves 16 and 19 are where it hurts. The enemies that get in come from the fast swarms. "Base HP after" is out of 10 up to wave 9 and out of 20 from wave 10 on.

## Base damage for any enemy

`EnemySpec.baseDamage` replaces the single constant `BASE_DAMAGE_PER_ENEMY`. The renderer finds out how much HP the base lost and hands it out among the enemies that vanished, furthest along first, each taking its own cost, so one Titan is shown walking into the castle and not five enemies.

## Castle

`fortress-model.ts` builds the castle as layers. A layer is drawn from damage step `from` up to step `until`. Walls are made of segments that collapse at their own step. Towers lose a roof, then a top, then become stumps. The keep roof burns, caves in, and the top of the keep falls. All of this is data, so HP going up simply runs the layers backwards: a repair removes the newest damage first. Soot darkens the stones by step, and from step 6 the stones glow faintly.

The step comes from the fraction of HP left, so the castle is whole at full HP and a ruin at 0 whether the maximum is 10 or 20. With 20 each two HP is one step, and repairing runs the same layers backwards.

The camera looks from the south-east, so the south and east walls are the ones you see falling and the gate in the west wall is seen from the courtyard.

## Terrain

The map used to be 80 separate boxes. It is now two merged meshes plus a few instanced ones, in `terrain.ts` and `terrain-scatter.ts`.

- **Grass.** Each tile is a dirt block with a grass lip made of 3 x 3 patches. The tile gets one of six greens, a soft checker keeps neighbours apart, and every patch varies a little in tone and height. The middle patch is flat so a tower stands level.
- **Road.** Paving stones on dark mortar, nine to a tile, each a slightly different tan. The lane the enemies walk is lighter and a little worn down. Every tile except the first and the last carries a brown arrowhead pointing the way the enemies walk, found by following the road from the start tile. Stones stand along every road edge that meets grass.
- **Details.** Grass tufts, flowers, small stones, bushes and a few pines, each kind one instanced mesh (the trunks are separate so the green tint does not stain them). A tile's details are hidden while a tower stands on it and while the pointer is over it with a tower selected, so the placement highlight and the range ring are fully visible. Trees stay off the tiles next to the portal and the castle.
- **Picking.** One invisible box per tile is what the pointer hits. The visible terrain is never picked, so clicking and hovering work as before.
- Everything is made from the same primitives and vertex colours as the rest. No textures or other assets, and the same tile always looks the same.

## Performance

Software GL, so absolute fps means nothing. Draw calls and triangles come from `renderer.info` and count the shadow pass as well.

| | Before the terrain | After the terrain |
| --- | --- | --- |
| Empty board, draw calls | 214 | **68** |
| Empty board, triangles | 8.9k | 38.9k |
| Wave 20 scene (30 towers, 28 enemies, the Titan), draw calls | 807 | **657** |
| Wave 20 scene, triangles | 121.9k | 152.1k |
| Wave 20 scene, JS per frame (average / worst) | 3.2 / 4.5 ms | 2.95 / 4.5 ms |
| Shader programs | 20 | 20 |

The 80 tile meshes (160 draws with the shadow pass) became a handful, so there are 146 to 150 fewer draw calls. The triangle count is higher by about 30k, mostly the patches, the pavers and the details. I have not measured on a real GPU.

With the castle burning (4 HP) there are about 45 more draw calls, and with it destroyed the numbers are about the same as pristine.
