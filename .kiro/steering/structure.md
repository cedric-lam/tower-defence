# Project structure and architecture rules

```
index.html
src/
  main.ts          Wiring only: creates Game, Renderer, Hud, BoardInput, audio, runs the frame loop
  game/            Pure game logic. No DOM, no Three.js.
    config.ts      Grid size, base HP, money, wave bonus, time slice, path waypoints
    enemies.ts     Enemy types: HP, speed, bounty
    towers.ts      Tower types, three levels each (price, range, reload, damage, slow, splash), sell value
    waves.ts       The 10 waves as grouped data, the spawn schedule, and the per-wave summary used by the preview
    path.ts        Path validation and distance-to-position lookup
    repair.ts      Price of the next base repair
    base-condition.ts  How ruined the base is (0 to 10) from its HP and its current maximum
    grid.ts        Tile types derived from the path
    game.ts        Game state, placement, upgrade, sell, repair, waves, win and lose, pause and speed, update(dt)
  render/          Three.js view. Reads game state, never changes it.
    config.ts      Colours, sizes, camera, light, tone mapping and effect timing settings
    iso-renderer.ts  Scene, camera, lights, tiles, tile picking, per-frame state diffing (fire, damage, death), shader warm-up
    geometry.ts    Shape: merges primitives into one vertex-coloured geometry (models are built from it)
    tower-visuals.ts Arrow, Cannon and Ice tower models, level upgrades, firing animation
    enemy-rigs.ts  Part layout and walk-cycle values for infantry, fast, heavy and boss
    enemy-renderer.ts Instanced enemies (one InstancedMesh per rig part per type), HP bars, frost tint, damage flash, death ghosts
    projectile-renderer.ts Arrow bolts, ice shards and cannon shells with trails; impact effects
    particles.ts   Two instanced particle layers (solid and glow) with fixed capacity
    effects.ts     Muzzle flash, smoke, explosion, frost burst, sparks, dust, shock rings
    fortress-parts.ts Layer class, damage schedule constants and shared shapes for the castle
    fortress-model.ts The base fortress geometry as layers, each drawn from one damage step to another (walls collapse, roofs slump and burn, down to a ruin)
    fortress-grand.ts What the base upgrade adds: gold roofs, extra towers, taller keep, banners, braziers (own damage steps)
    lightning.ts   The bolt that strikes the castle when an enemy gets through, and its screen flash
    fortress.ts    The base: damage by HP, hit shake and flash, repair glow, flag, torches, smoke and fire
    portal.ts      The spawn portal: stone gate, swirling void, summoning circle, mist, flare when an enemy appears
    terrain.ts     The ground and the road as merged meshes (grass patches, paving stones, direction arrows), and one invisible box per tile for picking
    terrain-scatter.ts Instanced tufts, flowers, stones, bushes, trees and road-edge stones, hidden per tile
    terrain-noise.ts Repeatable per-tile random numbers
    tile-marker.ts   Highlighted tile with a range ring (hover and selection)
    range-overlay.ts Every tower's range at once (the Ranges toggle)
  audio/           WebAudio sound, no files. Reads game state, never changes it.
    config.ts      Sound names, groups, volumes, voice limits, director tunables
    recipes.ts     Each sound built from oscillators and noise
    engine.ts      Audio context, buses, mute, voice caps and throttles, offline measuring
    director.ts    Infers sounds from game state by diffing each frame (same idea as the renderer's effects)
  dev-tools.ts     Dev server only: td.jump(wave), td.hp(n), td.leak(), td.weak(), td.entrance(), td.sound(), td.measureSound() and more, see td.help(). Not in the production build.
  ui/
    hud.ts         DOM overlay: money, HP, wave, damage dealt, tower buttons and panel, controls (including Undo and Ranges), end banner
    board-input.ts Pointer input on the map: hover preview, click to place, click a tower to select it
    tile-label.ts  Floating label above the hovered tile
tests/
  game/            Vitest tests for src/game. `sim.ts` plays whole games for the balance tests.
.kiro/
  steering/        Always-on project rules (this folder)
  specs/           One folder per session or feature
```

## Hard rules

1. **Logic and rendering stay separate.** Files in `src/game/` must not import `three`, touch `document` or `window`, or call `requestAnimationFrame`. Check with: `grep -rE "three|document|window" src/game` (expect no matches).
2. **One-way data flow.** `main.ts` calls `game.update(dt)`, then passes the game state to the renderer and HUD. Renderer, HUD and audio only read state. User input changes the game only through public `Game` methods (`startWave()`, `spawnEnemy()`, `placeTower()`, `upgradeTower()`, `moveTower()`, `sellTower()`, `repairBase()`, `undo()`, `setPaused()`, `setSpeed()`, `reset()`).
3. **Logic coordinates are grid units.** Convert grid to world coordinates in exactly one place, in the renderer. Picking converts back in the same place.
4. **The game is driven by `dt` only.** Logic never reads the clock and never uses `Math.random`, so a script can step it deterministically.
5. **Keep the path in one place.** Waypoints live in `src/game/config.ts`. Tiles, enemy movement and rendering all derive from them.
6. **Rules live in `Game`.** Placement validity, costs, upgrades, selling, waves, damage, slow, splash, bounties, win and lose are decided in `src/game/`. The UI shows reasons and results. It does not re-implement the rules.
7. **Effects are inferred, not pushed.** The renderer detects shots (tower `cooldown` jumps up), damage (enemy `hp` drops) and deaths (enemy vanished) by diffing public state each frame. `Game` has no event hooks for the view. Effect time is `dt` scaled by game speed and zero while paused. A repair is told apart from a reset by `repairsMade` going up together with `baseHp`.
