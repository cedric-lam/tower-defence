import { createDevTools } from "./dev-tools";
import { AudioDirector } from "./audio/director";
import { AudioEngine } from "./audio/engine";
import { Game } from "./game/game";
import { IsoRenderer } from "./render/iso-renderer";
import { BoardInput } from "./ui/board-input";
import { Hud } from "./ui/hud";

/** Longest time step fed to the logic, so a background tab does not teleport enemies. */
const MAX_DT = 0.1;

const container = document.getElementById("app");
if (!container) throw new Error("Missing #app element");

const game = new Game();
const renderer = new IsoRenderer(container, game.grid);
const audio = new AudioEngine();
const director = new AudioDirector(game, audio);
const hud = new Hud(document.body, game, audio);
const input = new BoardInput(container, renderer, game, hud);

if (import.meta.env.DEV) {
  // Handle for manual checks from the browser console.
  (window as unknown as { td: unknown }).td = { game, renderer, ...createDevTools(game, audio) };
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, MAX_DT);
  last = now;
  game.update(dt);
  input.update();
  renderer.setShowAllRanges(hud.showAllRanges);
  renderer.render(game);
  director.update(dt);
  hud.update();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
