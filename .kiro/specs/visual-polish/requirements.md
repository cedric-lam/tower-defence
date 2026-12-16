# Visual polish: requirements

Scope: `src/render/`, plus one game feature added later on this branch (base repair, see "Addition 2"). Everything else in `src/game/`, balance and numbers is unchanged.

## Acceptance

1. For the first pass, `src/game` and `tests` were byte-identical to `main` (hash `2bcffa6e1cdcab40`) and all 201 tests passed. Addition 2 changes them on purpose.
2. No external assets. All models are built from Three.js primitives.
3. Towers
   - Arrow: wooden body, tiled roof, crossbow on top that recoils on each shot.
   - Cannon: stone base, iron barrel that tracks its target, muzzle flash, smoke puff and recoil on each shot.
   - Ice: crystal cluster with a glowing core, crystals rotate slowly, frost particles when it attacks.
   - Levels 2 and 3 look stronger: larger, more details, more glow.
4. Enemies
   - Infantry: armoured soldier with helmet and shield, swinging arms and legs.
   - Fast: light scout leaning forward, running cycle.
   - Heavy: large armoured brute, slow heavy steps.
   - Boss: giant armoured monster with glowing eyes.
   - HP bars stay. Slowed enemies are visibly blue and frosted.
5. Effects: projectile trails, cannon explosion particles, ice frost burst on hit, damage flash, fall and dissolve on death.
6. Lighting and shadows make the models readable.
7. A full wave on screen stays smooth (no frame spikes after warm-up).

## Verification

Use a running game (`npm run dev`, then http://localhost:5173). Use Start wave and the x2 button to speed things up. The Spawn enemy button sends one infantry.

| Item | How to check |
| --- | --- |
| Arrow tower L1 to L3 | Build one, select it, press Upgrade twice. L2 adds iron bands and shields. L3 adds banner, gold trim and torches. |
| Cannon tower L1 to L3 | Same steps. L2 adds a hoop and banners. L3 adds gold bands, a glowing muzzle ring, braziers and lava cracks. |
| Ice tower L1 to L3 | Same steps. More crystals per level, orbiting shards at L2 and L3, a halo ring at L3. |
| Crossbow recoil | Start a wave near an arrow tower and watch the bow kick back on each shot. |
| Cannon tracking, flash, smoke, recoil | Watch the barrel turn to follow enemies. Each shot shows a flash, a smoke puff and a barrel kick. |
| Ice crystal rotation, frost particles | Crystals turn slowly even when idle. Frost sparkles burst from the tower when it fires. |
| Infantry | Wave 1. Helmet, shield, legs and arms swing. |
| Fast scout | Appears from wave 3. Leans forward, legs swing wider and faster. |
| Heavy | Appears from wave 4. Larger, slow steps. |
| Boss | Wave 10. Giant, glowing eyes. To see it sooner, open the browser console on the dev server and run `td.game.spawnEnemy("boss")` (also `"fast"`, `"heavy"`). `window.td` exists in the dev build only. |
| Slow look | Put an ice tower next to the path. Hit enemies turn blue and step slower. They return to normal when the slow ends. |
| Damage flash | Any hit makes the enemy flash bright for about 0.1 s. |
| Death | Killed enemies fall over, shrink and puff dust. Enemies that reach the base shrink away with no dust. |
| Projectile trails | Arrow bolts and ice shards leave a short streak. Cannon shells leave a smoke trail. |
| Cannon explosion | Shells burst with fire, sparks and a shock ring where the target stood. |
| Ice frost burst | Ice hits give a blue burst with a ring. |
| Pause and speed | While paused, walking and particles freeze. At x2 everything runs at double speed. |

## Addition 1: base and spawn point (render only)

1. The base is a small stone fortress: walls, a gate in the west wall facing the path, four towers with roofs, a keep with a waving banner, torches.
2. When an enemy gets in, the fortress shakes, flashes and throws stones, and the banner whips.
3. It shows damage as HP drops: cracks, broken battlements, torn banners, scorched roofs, then smoke and fire at low HP. Undoing a repair brings the damage back.
4. When repaired it glows and golden sparks rise. The damage steps back.
5. The spawn point is a dark stone portal with a swirling void, a summoning circle on the ground and a little mist. It flares when an enemy appears, and the enemy grows out of it over its first half tile.
6. Hovering and clicking the base and start tiles works as before.

## Addition 2: repair the base (game logic)

1. A Repair button in the HUD shows the price of the next repair. First repair $20, each one after costs $10 more.
2. One repair gives +1 base HP, up to the 10 HP maximum.
3. The price depends on the repairs bought. It keeps rising for the whole game and only resets on Reset.
4. Only while no wave runs and no enemy is on the map (same lock as Undo and Move), and not after a win or a loss.
5. Refused with a clear message when HP is full or money is short, and with a different one while locked. A refusal changes nothing.
6. A repair is recorded in undo. Undo removes the HP, refunds exactly what was paid and the next price goes back down.
7. Rules live in `src/game/` (`repairBase()`, `repair.ts`) with tests in `tests/game/repair.test.ts`. The suggested plan still wins with the same budgets (200, 95, 123, 121, 155, 204, 255, 358, 350, 450).

## Verification: base, spawn point and repair

| Item | How to check |
| --- | --- |
| Fortress | Look at the bottom-right of the path. Stone walls, a gate on the west wall (seen from inside), four blue-roofed towers, a keep with a waving banner, flickering torches. |
| Hit reaction | Press Spawn enemy (Space) and let it walk to the end, or let a wave leak. The fortress shakes and flashes red for half a second, stones fly, a red ring spreads. |
| Damage by HP | Let enemies through one at a time, or set `td.game.baseHp = N` in the console of a dev build. 9 HP: first crack and soot. 8 HP: another cracked tower, the outer flag piece frays. 7 HP: keep cracks, first battlement breaks. 6 HP: gate banners torn. 5 HP: keep roof scorched and smoke starts. 4 HP: roof burns, flames. 3 HP: one tower loses its roof. 2 HP: gate banners gone, more fire and smoke. 1 HP: second roof lost, flag a rag. |
| Portal | At the top-left of the path: dark ring with a swirling purple core, a glowing circle on the ground, mist drifting east, small lights lifting off the ring. |
| Enemy emerging | Press Spawn enemy. The portal flares with a ring and a puff of mist, and the enemy grows from small to full size over its first half tile. |
| Repair button | Right panel, under the speed buttons. It reads `Repair $20` when usable, `Repair (HP full)` at 10 HP, `Repair $N (locked)` during a wave or with an enemy on the map. Greyed when it can't be used. Hover for the reason. |
| Price | After losing 3 HP: Repair shows $20, then $30, then $40. The message says `Next repair $...`. The price stays up after the wave ends and after you lose HP again. Reset sets it back to $20. |
| Refusals | At full HP: "The base is already at full HP". With less money than the price: "Not enough money: repair costs $30, you have $25". During a wave or with an enemy on the map: "Can't repair the base while ...". Money and HP don't change. |
| Undo | After a repair the line under Undo says `Undo: repair base (+1 HP, $30)`. Press Undo: HP drops 1, money comes back exactly, the Repair button shows the lower price again, the damage marks return. Starting a wave makes the repair final. |
