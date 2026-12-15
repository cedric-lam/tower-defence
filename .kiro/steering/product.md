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
| Visuals | Tiles, path, base, towers, enemies and projectiles are simple Three.js geometry with height and shadows. No external model, texture or font assets. |

## Economy and combat rules (from Session 2)

| Item | Value |
| --- | --- |
| Starting money | $200 |
| Towers | Arrow $50, Ice $75, Cannon $100. Costs and stats live in `src/game/towers.ts`. |
| Placement | A tower goes on an empty grass tile only. Never on the path, the start tile, the base tile, or another tower. |
| Refused placement | No money is spent. The player sees the reason in the HUD. |
| Enemies | 10 HP, killed by tower damage. A kill pays a bounty of $20. An enemy that reaches the base pays nothing. |
| Arrow | Fast single-target shots. |
| Ice | Low damage. Slows the enemy it hits to 50% speed for 2 s. Slows do not stack. Re-hitting refreshes the timer. |
| Cannon | Slow shots. Full damage to every enemy within the splash radius of the impact point. |
| Targeting | A tower shoots the in-range enemy that is furthest along the path. |

## Session roadmap

| Session | Scope | Status |
| --- | --- | --- |
| 1 | Skeleton: isometric map, fixed path, enemies moving along the path, enemy reaching base deducts 1 HP | Done |
| 2 | Combat: tower placement, money, projectiles, ice slow, cannon splash, bounties | In progress |
| 3 | Waves, upgrades, selling towers | Out of scope until asked |

## Out of scope until the user asks

Waves and wave timers, tower upgrades, selling towers, particle or sound effects, enemy types, menus, save data. Do not add these, and do not add hooks or stubs for them ahead of time.

HP bars, range rings and placement highlights are UI feedback, not effects. They are allowed.

## Working agreement

- Each session has a spec in `.kiro/specs/`. Build only what the active spec lists.
- Add tests for game logic when the user asks for them. Session 2 asks for them.
- Work on a feature branch and open a PR. Do not merge it. The user verifies in a real browser first.
- End each session by telling the user how to run the game and listing the acceptance steps.
