# 20 waves: tasks

- [x] Branch `feat/20-waves` from `main` (which contains PR #3)
- [x] `EnemySpec.baseDamage`, the Titan, `WaveGroup.hpScale`, preview counts by type and multiplier, `isFinal`
- [x] Waves 11 to 20 and the tuning runs (capacity search, random search, cut-off runs, move search)
- [x] Tests: wave data, Titan stats and cost, win and lose at wave 20, multiplier arithmetic, plan wins, no-repair run is tight, stopping early loses, Titan is stopped
- [x] Mutation checks of the new logic (7 deliberate bugs, all caught)
- [x] HUD: `Wave X / 20`, final wave preview, multiplier and base cost in the preview, defeat text
- [x] Titan model, bigger look for tougher enemies, damage-based leak handling in the enemy renderer
- [x] Castle as layers: a visible change at every HP step, destruction at 0 HP, repair restores in reverse
- [x] Dev server helpers `td.jump`, `td.hp`
- [x] Base upgrade after wave 10: max HP 20, +10 HP, repair cap, HUD, damage steps scaled to the maximum, `td.hp` and `td.jump` across both maximums, balance re-run, tests
- [x] Retune waves 16 to 19 for the 20 HP base (random search, tests updated)
- [x] Terrain: varied grass, paved road with direction arrows, edge stones, instanced details that clear under towers and the pointer, 80 tile meshes merged
- [ ] User verifies in a real browser, then merges
