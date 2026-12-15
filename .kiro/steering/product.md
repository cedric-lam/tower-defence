# Product: Isometric Tower Defence

A semi-3D isometric tower defence game that runs in the browser. It is built in small sessions. Each session adds one slice and must leave the game runnable.

## Core spec (applies to every session)

| Item | Value |
| --- | --- |
| Grid | 10 columns x 8 rows (`GRID_COLS = 10`, `GRID_ROWS = 8`) |
| Path | One fixed path from a start tile to the base tile. It is defined in code, not generated. |
| Base | 10 HP at start (`BASE_MAX_HP = 10`). An enemy that reaches the base is removed and deducts 1 HP. |
| Logic | The underlying game is a plain 2D grid. Positions are `(col, row)` in tile units. Tile centres are at integer coordinates. |
| View | Three.js with an `OrthographicCamera` at an isometric angle (45 degree azimuth, about 35.264 degree elevation). The view only draws the 2D logic state. |
| Visuals | Tiles, path, base and enemies are simple Three.js geometry with height and shadows. No external model, texture or font assets. |

## Session roadmap

| Session | Scope | Status |
| --- | --- | --- |
| 1 | Skeleton: isometric map, fixed path, enemies moving along the path, enemy reaching base deducts 1 HP | Done |
| 2+ | Not yet planned | Out of scope |

## Out of scope until the user asks

Towers, tower placement, waves, upgrades, currency, particle or sound effects, enemy health or types, menus, save data. Do not add these, and do not add hooks or stubs for them ahead of time.

## Working agreement

- Each session has a spec in `.kiro/specs/`. Build only what the active spec lists.
- Do not add tests unless the user asks for them.
- End each session by telling the user how to run the game and listing the acceptance steps.
