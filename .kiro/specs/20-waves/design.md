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

The base upgrade came afterwards and I did not retune the waves for it. Their leaks are the same, so the upgrade shows up as extra margin, see below.

## The base upgrade

Clearing wave 10 with the base standing raises the base's maximum HP from 10 to 20 and its current HP by the same 10, so 7 / 10 becomes 17 / 20 and 10 / 10 becomes 20 / 20. It happens once, in the same step that pays the wave bonus. A lost base does not get it. Reset goes back to 10 / 10.

- Repairs cap at the current maximum (10 before, 20 after). The price is still $20 + $10 per repair bought, so it carries over the upgrade.
- The HUD shows `X / 10` before and `X / 20` after, says "clearing it upgrades the base to 20 HP" in the wave 10 preview, and announces the upgrade when it happens.
- The castle's damage step is worked out from the fraction of HP left: `baseDamageStep(hp, maxHp, 10)` in `src/game/base-condition.ts`. With 10 max HP each HP is a step. With 20 each two HP is. The two ends are exact: step 0 only at full HP, step 10 only at 0. So 7 / 10 (step 3) becomes 17 / 20 (step 2): the castle looks better at the moment of the upgrade, and a golden burst plays.
- The upgrade moves no money, so the budgets are the same as before it.

### What the upgrade did to the balance

Leaks only cost HP in waves 16 (3) and 18 (4). Those 7 HP now come off 20.

| Run | Before the upgrade | With the upgrade |
| --- | --- | --- |
| Plan, never repairing | wins with 3 / 10 | wins with 13 / 20 |
| Plan, repairing with spare money (6 repairs, $270, before wave 20) | wins with 9 / 10 | wins with 19 / 20 |
| Plan, ten sets of uneven frame times, with repairs | all win, at least 6 HP | all win with 20 / 20 |
| Plan, ten sets of uneven frame times, no repairs | not run | all win with 13 to 19 / 20 |

The Titan is stopped in every run. If it did get through it would cost 5 of 20.

Stopping the shopping after wave N (the plan stops there, the player keeps playing):

| Stopped after wave | Before, with repairs | Now, with repairs | Before, no repairs | Now, no repairs |
| --- | --- | --- | --- | --- |
| 10 | lost at 14 | lost at 15 | lost at 13 | lost at 14 |
| 12 | lost at 16 | lost at 16 | lost at 15 | lost at 16 |
| 14 | lost at 16 | lost at 18 | lost at 16 | lost at 18 |
| 16 | lost at 19 | wins with 7 / 20 | lost at 18 | lost at 19 |
| 18 | wins with 5 / 10 | wins with 15 / 20 | lost at 19 | wins with 4 / 20 |

So the upgrade buys the player about one wave in the middle of the table, and from wave 16 on it makes the last purchases optional if the player repairs. Stopping at wave 10, 12 or 14 still loses.

The consequence to be aware of: the no-repair run is no longer tight. It ends with 13 / 20 where I had designed it to end with 1 to 4. If you want that back, waves 16 to 19 need a higher multiplier or a bigger escort, and I would retune them with the same search. I have not done that without being asked.

## Moving

Relocating towers is allowed and costs 10%, but I could not find a move that helps the suggested plan. I tried every combination of eight early towers and fourteen late tiles at the point of the plan where it fits best. None beat the plan without a move, so the plan does not move anything. Upgrading, building and repairing are shown to matter by tests. Moving is not, and I have not claimed it is.

## Economy

Bounties and the $50 wave bonus are unchanged. Waves 11 to 19 pay $258 to $820 (about $520 on average, less than wave 10's $686), and the plan spends all but $70 of it each wave. Going into wave 20 it holds $883, less than two waves of income. The price of the next repair rises with every repair bought, so a player who repairs a lot pays for it.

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
| 16 | 28 infantry, 20 heavy, 44 fast | 5.8 | $452 | $410 | - | $549 | 3 | 17 / 17 |
| 17 | 32 heavy, 22 infantry | 5 | $591 | $575 | - | $618 | 0 | 17 / 17 |
| 18 | 98 fast, 22 heavy, 20 infantry | 5.3 | $634 | $610 | - | $694 | 4 | 13 / 13 |
| 19 | 32 infantry, 30 heavy, 64 fast | 5.8 | $718 | $655 | - | $820 | 0 | 13 / 13 |
| 20 | 30 infantry, 26 heavy, 52 fast, 1 titan | 3.1 | $883 | $545 | 6 ($270) | $1116 | 0 | 13 / 19 |

no repairs: WON with 13 HP, $1454 left; with repairs: WON with 19 HP, $1184 left

"Spent on towers" is the plan's shopping. Repairs only appear in wave 20 because the plan buys repairs with money it cannot spend on its list yet, and that is only the case before the last wave. A player can repair earlier, at the cost of towers. Wave 18 is the cliff: its 98 fast enemies cost 4 HP at a multiplier of 5.3 and 6 HP a little above it. "Base HP after" is out of 10 up to wave 9 and out of 20 from wave 10 on.

## Base damage for any enemy

`EnemySpec.baseDamage` replaces the single constant `BASE_DAMAGE_PER_ENEMY`. The renderer finds out how much HP the base lost and hands it out among the enemies that vanished, furthest along first, each taking its own cost, so one Titan is shown walking into the castle and not five enemies.

## Castle

`fortress-model.ts` builds the castle as layers. A layer is drawn from damage step `from` up to step `until`. Walls are made of segments that collapse at their own step. Towers lose a roof, then a top, then become stumps. The keep roof burns, caves in, and the top of the keep falls. All of this is data, so HP going up simply runs the layers backwards: a repair removes the newest damage first. Soot darkens the stones by step, and from step 6 the stones glow faintly.

The step comes from the fraction of HP left, so the castle is whole at full HP and a ruin at 0 whether the maximum is 10 or 20. With 20 each two HP is one step, and repairing runs the same layers backwards.

The camera looks from the south-east, so the south and east walls are the ones you see falling and the gate in the west wall is seen from the courtyard.

## Performance

Software GL, so absolute fps means nothing. 30 towers at level 3, 28 enemies and the Titan on screen: about 820 draw calls, 108k triangles, JS time per frame 2.8 ms on average and 4.3 ms at worst. With the castle burning (4 HP) there are about 45 more draw calls and with it destroyed the numbers are about the same as pristine. The castle adds about 100 scene objects, all built once. I have not measured on a real GPU.
