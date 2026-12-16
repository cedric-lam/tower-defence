# Project structure and architecture rules

```
index.html
src/
  main.ts          Wiring only: creates Game, Renderer, Hud, BoardInput, runs the frame loop
  game/            Pure game logic. No DOM, no Three.js.
    config.ts      Grid size, base HP, money, wave bonus, time slice, path waypoints
    enemies.ts     Enemy types: HP, speed, bounty
    towers.ts      Tower types, three levels each (price, range, reload, damage, slow, splash), sell value
    waves.ts       The 10 waves as grouped data, the spawn schedule, and the per-wave summary used by the preview
    path.ts        Path validation and distance-to-position lookup
    grid.ts        Tile types derived from the path
    game.ts        Game state, placement, upgrade, sell, waves, win and lose, pause and speed, update(dt)
  render/          Three.js view. Reads game state, never changes it.
    config.ts      Colours, sizes, camera and light settings
    iso-renderer.ts  Scene, camera, lights, tiles, towers, enemies, projectiles, tile picking
    tile-marker.ts   Highlighted tile with a range ring (hover and selection)
    range-overlay.ts Every tower's range at once (the Ranges toggle)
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
2. **One-way data flow.** `main.ts` calls `game.update(dt)`, then passes the game state to the renderer and HUD. Renderer and HUD only read state. User input changes the game only through public `Game` methods (`startWave()`, `spawnEnemy()`, `placeTower()`, `upgradeTower()`, `moveTower()`, `sellTower()`, `undo()`, `setPaused()`, `setSpeed()`, `reset()`).
3. **Logic coordinates are grid units.** Convert grid to world coordinates in exactly one place, in the renderer. Picking converts back in the same place.
4. **The game is driven by `dt` only.** Logic never reads the clock and never uses `Math.random`, so a script can step it deterministically.
5. **Keep the path in one place.** Waypoints live in `src/game/config.ts`. Tiles, enemy movement and rendering all derive from them.
6. **Rules live in `Game`.** Placement validity, costs, upgrades, selling, waves, damage, slow, splash, bounties, win and lose are decided in `src/game/`. The UI shows reasons and results. It does not re-implement the rules.
