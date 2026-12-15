# Project structure and architecture rules

```
index.html
src/
  main.ts          Wiring only: creates Game, Renderer, Hud, BoardInput, runs the frame loop
  game/            Pure game logic. No DOM, no Three.js.
    config.ts      Grid size, base HP, money, enemy stats, path waypoints
    towers.ts      Tower types and their stats (cost, range, fire rate, damage, slow, splash)
    path.ts        Path validation and distance-to-position lookup
    grid.ts        Tile types derived from the path
    game.ts        Game state, placement rules, update(dt): movement, targeting, projectiles, bounties
  render/          Three.js view. Reads game state, never changes it.
    config.ts      Colours, sizes, camera and light settings
    iso-renderer.ts  Scene, camera, lights, tiles, towers, enemies, projectiles, hover highlight, tile picking
  ui/
    hud.ts         DOM overlay: money, base HP, enemies, kills, tower buttons, messages, spawn and reset
    board-input.ts Pointer input on the map: hover preview and click-to-place
tests/
  game/            Vitest tests for src/game
.kiro/
  steering/        Always-on project rules (this folder)
  specs/           One folder per session or feature
```

## Hard rules

1. **Logic and rendering stay separate.** Files in `src/game/` must not import `three`, touch `document` or `window`, or call `requestAnimationFrame`. Check with: `grep -rE "three|document|window" src/game` (expect no matches).
2. **One-way data flow.** `main.ts` calls `game.update(dt)`, then passes the game state to the renderer and HUD. Renderer and HUD only read state. User input changes the game only through public `Game` methods (`spawnEnemy()`, `placeTower()`, `reset()`).
3. **Logic coordinates are grid units.** Convert grid to world coordinates in exactly one place, in the renderer. Picking converts back in the same place.
4. **The game is driven by `dt` only.** Logic never reads the clock and never uses `Math.random`, so a script can step it deterministically.
5. **Keep the path in one place.** Waypoints live in `src/game/config.ts`. Tiles, enemy movement and rendering all derive from them.
6. **Rules live in `Game`.** Placement validity, costs, damage, slow, splash and bounties are decided in `src/game/`. The UI shows reasons and results. It does not re-implement the rules.
