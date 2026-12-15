import { Game } from "./game/game";
import { IsoRenderer } from "./render/iso-renderer";
import { Hud } from "./ui/hud";

/** Longest time step fed to the logic, so a background tab does not teleport enemies. */
const MAX_DT = 0.1;

const container = document.getElementById("app");
if (!container) throw new Error("Missing #app element");

const game = new Game();
const renderer = new IsoRenderer(container, game.grid);
const hud = new Hud(document.body, game);

if (import.meta.env.DEV) {
  // Handle for manual checks from the browser console.
  (window as unknown as { game: Game }).game = game;
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, MAX_DT);
  last = now;
  game.update(dt);
  renderer.render(game);
  hud.update();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
