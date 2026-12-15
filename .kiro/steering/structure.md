# Project structure and architecture rules

```
index.html
src/
  main.ts          Wiring only: creates Game, Renderer, Hud, runs the frame loop
  game/            Pure game logic. No DOM, no Three.js.
    config.ts      Grid size, base HP, enemy speed, path waypoints
    path.ts        Path validation and distance-to-position lookup
    grid.ts        Tile types derived from the path
    game.ts        Game state and update(dt)
  render/          Three.js view. Reads game state, never changes it.
    config.ts      Colours, tile heights, camera and light settings
    iso-renderer.ts  Scene, camera, lights, tiles, enemy meshes
  ui/
    hud.ts         DOM overlay: base HP, spawn and reset buttons
.kiro/
  steering/        Always-on project rules (this folder)
  specs/           One folder per session or feature
```

## Hard rules

1. **Logic and rendering stay separate.** Files in `src/game/` must not import `three`, touch `document` or `window`, or call `requestAnimationFrame`. Check with: `grep -rE "three|document|window" src/game` (expect no matches).
2. **One-way data flow.** `main.ts` calls `game.update(dt)`, then passes the game state to the renderer and HUD. Renderer and HUD only read state. User input goes through public `Game` methods (`spawnEnemy()`, `reset()`).
3. **Logic coordinates are grid units.** Convert grid to world coordinates in exactly one place, in the renderer.
4. **The game must be time-driven by `dt` only.** Logic never reads the clock itself, so it can be stepped deterministically in a script.
5. **Keep the path in one place.** Waypoints live in `src/game/config.ts`. Tiles, enemy movement and rendering all derive from them.
