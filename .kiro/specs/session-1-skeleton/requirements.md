# Session 1: Skeleton - Requirements

Core rules (grid, path, base HP, view, separation) are in `.kiro/steering/product.md` and `.kiro/steering/structure.md`.

## Introduction

A runnable browser scene showing a 10x8 isometric map with one fixed path. Enemies walk the path. An enemy that reaches the base removes itself and deducts 1 HP.

## Requirements

### R1. Grid and map

**User story:** As a player, I see a 10x8 isometric map so I know the play area.

1. The game SHALL define a grid of 10 columns by 8 rows.
2. The game SHALL mark every tile as either `path` or `buildable` (ground). Tiles marked `buildable` are only visual in this session.
3. The renderer SHALL draw each tile as a box with height, with a checkerboard colour variation on ground tiles.
4. The renderer SHALL draw path tiles in a different colour and lower than ground tiles.

### R2. Fixed path

**User story:** As a player, I see one route from the entrance to my base.

1. The game SHALL define one fixed path as an ordered list of waypoints in grid coordinates.
2. The game SHALL validate at start-up that consecutive waypoints share a row or column, all tiles are inside the grid, and no tile is visited twice.
3. The renderer SHALL mark the first path tile as the start and the last path tile as the base.

### R3. Isometric view

**User story:** As a player, I see the map in a semi-3D isometric view.

1. The renderer SHALL use a Three.js `OrthographicCamera` at 45 degree azimuth and about 35.264 degree elevation.
2. The whole map SHALL be visible and centred, and SHALL stay fitted when the window is resized.
3. Tiles, the base and enemies SHALL cast and receive shadows where applicable.
4. The scene SHALL use no external model, texture or font files.

### R4. Enemies move along the path

**User story:** As a player, I see enemies walk the path.

1. WHEN the player activates "Spawn enemy" (button or Space key), THE game SHALL create one enemy at the first path tile.
2. THE game SHALL advance each enemy along the path at a constant speed, measured in tiles per second, using only the `dt` passed to `update`.
3. THE enemy position SHALL follow the path through every waypoint, turning at corners.
4. THE renderer SHALL draw each enemy as simple geometry and keep its mesh in sync with the game state.

### R5. Base damage

**User story:** As a player, I see my base lose HP when an enemy gets through.

1. THE base SHALL start with 10 HP.
2. WHEN an enemy reaches the end of the path, THE game SHALL remove that enemy and reduce base HP by 1.
3. THE base HP SHALL NOT go below 0.
4. THE HUD SHALL show the current and maximum base HP, and SHALL update when HP changes.
5. WHEN base HP is 0, THE HUD SHALL show a "Base destroyed" message and "Spawn enemy" SHALL have no effect.
6. WHEN the player activates "Reset", THE game SHALL restore base HP to 10 and remove all enemies.

### R6. Separation

1. Files in `src/game/` SHALL NOT import Three.js or use browser globals.
2. The renderer and HUD SHALL NOT modify game state.

## Out of scope

Towers, waves, upgrades, effects, enemy health or types, currency, sound.

## Acceptance test

1. Start the game. The HUD shows `Base HP: 10 / 10` and no enemies are on the map.
2. Click "Spawn enemy". One enemy appears on the start tile.
3. The enemy walks the whole path, turning at every corner, with no cutting across ground tiles.
4. When the enemy reaches the base tile, it disappears and the HUD shows `Base HP: 9 / 10`.
5. No further HP is lost while no more enemies are spawned.
