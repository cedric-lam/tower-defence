# Session 1: Skeleton - Design

## Layers

```
main.ts  --update(dt)-->  Game (src/game)
   |                          ^ read-only state
   +--render(game)--> IsoRenderer (src/render)
   +--update(game)--> Hud (src/ui)  --spawnEnemy()/reset()--> Game
```

## Game logic (`src/game`)

- `config.ts`: `GRID_COLS = 10`, `GRID_ROWS = 8`, `BASE_MAX_HP = 10`, `BASE_DAMAGE_PER_ENEMY = 1`, `ENEMY_SPEED = 1.5` (tiles per second), `PATH_WAYPOINTS`.
- Path waypoints, as `(col, row)`, rows counted from the top of the screen's logical grid:

  `(0,1) -> (8,1) -> (8,3) -> (1,3) -> (1,6) -> (9,6)`

  The start is `(0,1)`. The base is `(9,6)`. The path has 29 tiles and a length of 28 tile steps.
- `path.ts`: `Path` is built from waypoints. It expands them into an ordered tile list, validates them (R2.2) and exposes `length` (in tile steps) and `positionAt(distance)`, which returns grid coordinates by linear interpolation between tile centres.
- `grid.ts`: `Grid` holds a `TileType` for every tile (`path` or `buildable`), derived from the path. It also records `start` and `base` tiles.
- `game.ts`: `Game` owns `baseHp`, `enemies` and `grid`/`path`.
  - `Enemy = { id, distance, position: {x, y} }`
  - `spawnEnemy()`: adds an enemy at distance 0. It does nothing when the base is destroyed.
  - `update(dt)`: moves each enemy by `ENEMY_SPEED * dt`. When `distance >= path.length`, it removes the enemy and calls `damageBase`.
  - `reset()`: restores HP and clears enemies.
  - `isBaseDestroyed`: `baseHp <= 0`.

## Rendering (`src/render`)

- `iso-renderer.ts`: `IsoRenderer(container, grid)`. The grid carries the start and base tiles, so the renderer does not need the path object.
  - World mapping (the only place it happens): `world.x = col - (COLS-1)/2`, `world.z = row - (ROWS-1)/2`, `world.y = height`.
  - Camera: `OrthographicCamera` placed along `(1, tan(35.264deg) * sqrt(2), 1)` direction and looking at the map centre. The frustum is fitted by projecting the map's bounding box corners onto the camera's right and up axes. This runs again on resize.
  - Lights: a hemisphere light plus one shadow-casting directional light whose shadow camera covers the map.
  - Tiles: one `BoxGeometry` mesh per tile. Ground tiles are taller than path tiles. Start tile gets a thin marker. Base tile gets a small keep (box plus cone roof).
  - Enemies: a `Map<id, Group>`. Each group is a body box and a sphere head. Each frame, meshes are created for new ids, positioned for existing ids and removed for missing ids.
- `config.ts`: colours, tile heights, enemy size.

## UI (`src/ui/hud.ts`)

DOM overlay with `Base HP: X / 10`, an enemy count, "Spawn enemy" and "Reset" buttons, and a "Base destroyed" message. Space triggers spawn.

## Verification approach

- `npm run build` passes (type-check plus bundle).
- A one-off script steps `Game.update` with a fixed `dt` and confirms HP goes 10 to 9 once the enemy has covered `path.length` tiles.
- A browser run confirms the same through the HUD.
