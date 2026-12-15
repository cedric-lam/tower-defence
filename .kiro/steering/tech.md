# Tech stack

- Language: TypeScript (strict mode).
- Rendering: Three.js (`three`), orthographic camera, `PCFShadowMap` shadows. (`PCFSoftShadowMap` is deprecated since r186 and falls back to `PCFShadowMap` with a console warning.)
- Build and dev server: Vite.
- Tests: Vitest, for game logic only (`tests/`).
- Package manager: npm.
- UI: plain DOM elements over the canvas (HUD). No UI framework.
- Assets: none. All visuals are built from Three.js primitives (`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`, `ConeGeometry`, `RingGeometry`).

## Commands

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the dev server at http://localhost:5173 |
| `npm run build` | Type-check with `tsc` and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Type-check only |
| `npm test` | Run the Vitest suite once |

Do not run `npm run dev` in a blocking foreground shell in the sandbox. Start it in the background.

## Conventions

- ES modules, 2-space indent, double quotes, semicolons.
- One class or concern per file. Name files in lower-case kebab or single words (`grid.ts`, `game.ts`).
- Put tunable numbers (speeds, sizes, colours, costs) in a config module, not inline.
- Tests import from `src/game/` only. They never need a browser, Three.js or a DOM.
