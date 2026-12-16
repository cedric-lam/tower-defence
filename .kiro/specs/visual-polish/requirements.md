# Visual polish: requirements

Scope: `src/render/` only. No change to `src/game/`, `tests/`, balance or numbers.

## Acceptance

1. `src/game` and `tests` are byte-identical to `main` (hash `2bcffa6e1cdcab40`). All 201 tests pass.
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
