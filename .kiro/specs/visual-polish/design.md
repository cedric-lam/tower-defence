# Visual polish: design

## Effects come from state diffing

`Game` has no event hooks and must not get any. `IsoRenderer.render` compares each frame with the previous one:

| Event | Detected by |
| --- | --- |
| Tower fired | `tower.cooldown` jumped up |
| Enemy hit | `enemy.hp` dropped |
| Enemy gone | id missing from the new frame |
| Kill or leak | the baseHp drop N says how many left the map by leaking. The N gone enemies with the highest `distance` are leaks, the rest are kills |
| Reset | `kills` or `wave` decreased, or `baseHp` increased. All effect state is cleared |

Shots that fire and land in the same frame have no projectile to follow. A `FireEvent` list lets `ProjectileRenderer` play their impact at `tower.aim`.

The kill and leak split is exact in count. It can swap which enemy is which only if a kill and a leak happen in the same frame close to the base.

## Models

Each model is one merged, vertex-coloured geometry built with `Shape` (`geometry.ts`). Towers have a `TowerVisual` per type with `setLevel(level)`, `fire()` and `update(dt)`. Tower click targets are invisible proxy boxes. Other tower meshes have raycasting disabled.

Enemies use one `InstancedMesh` per rig part per type (capacity 1024), so draw calls do not grow with enemy count. Per-instance colour carries the frost tint and the damage flash. HP bars are instanced as well. Death spawns a ghost instance that falls over, shrinks and puffs dust.

Walk phase is `enemy.distance * rig.strideRate`. Slowed enemies step slower and paused enemies freeze, without any extra state.

## Particles

`ParticleSystem` owns two instanced layers (solid and glow) with fixed caps (1400 and 2200). Nothing is allocated per particle. Effect time is `dt` times game speed, and zero while paused.

## Lighting

ACES filmic tone mapping at exposure 0.92. A warm sun casts the shadow (box sized from the grid diagonal). A cool fill light and a hemisphere light lift the shadow side. Only large tower parts cast shadows. Marker, ring, bar and glow materials use `toneMapped: false` so UI colours stay true.

## Warm-up

Three.js compiles shaders on first use, which caused frame spikes on the first shot of each type. `IsoRenderer.warmUp()` renders one of every tower (levels 1 and 3), projectile, enemy and effect in view, then clears the canvas and all effect state.

## Performance (measured in the sandbox, software GL)

The sandbox has no GPU, so absolute fps means nothing. Relative numbers, 28 enemies on screen:

| | main | polished |
| --- | --- | --- |
| Draw calls | about 382 | about 272 |
| Triangles | about 26k | about 38k |
| Software raster time per frame | about 52 ms | about 83 ms |

JS time per frame after warm-up: about 1.8 ms average, p99 3 to 5 ms, worst about 6 ms. The scene object count stays constant across waves (no leak). On a real GPU the extra triangles are small. This has not been measured on one.

## Base fortress and spawn portal

`fortress-model.ts` builds the fortress geometry once, split by damage step: `body` is always there, and `stages[k]` holds what appears (`damage`) and what disappears (`intact`) at step k. A step is the base HP scaled to 10 steps (`BASE_DAMAGE_STEPS`), so it still works if the HP maximum changes. `Fortress` toggles mesh visibility, which costs nothing per frame. Smoke, fire and flames switch on at set steps. A hit is a decaying shake of one group plus a red emissive pulse on the shared material. A repair is a gold pulse and rising sparks.

The camera sees the east and south faces, so the gate on the west wall is seen from the courtyard. The south and east walls are low so the courtyard and the gate stay visible. A grass tile hides the lowest part of the south wall.

How the renderer tells events apart without any hook in `Game`: HP up with `repairsMade` up is a repair, HP up otherwise is a reset, HP down with `repairsMade` down is an undone repair (no hit), other HP down is enemies getting in. An enemy id above the newest id seen before is a new arrival, which flares the portal.

`Portal` is a stone ring of twelve blocks, a dark core, four arcs of additive light turning at different speeds, stepped glow discs and a summoning circle on the ground. No textures and no point lights, so no shader recompiles and no extra lighting cost for the rest of the scene.

## Repair

`repairPrice(n) = 20 + 10 * n`, where `n` is `Game.repairsMade`, the repairs bought minus those undone. Checks run in this order: game over, wave running, enemy on the map, HP full, money. The undo record stores the price paid and the HP given, so undo refunds exactly and `repairsMade` goes down by one. Nothing can change the base's HP while the map is quiet, so an undo always finds the base as the repair left it.

## Performance of the base and portal (same sandbox, software GL)

28 enemies and 7 towers on screen: 295 draw calls (about 272 before), about 38.2k triangles (unchanged within noise), 20 shader programs (18 before). JS per frame about 1.5 ms average, 2.8 ms worst over 60 frames. Raster time per frame is unchanged at about 83 ms. The fortress adds about 90 scene objects, all created once.
