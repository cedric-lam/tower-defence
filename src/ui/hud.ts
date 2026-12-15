import type { Game } from "../game/game";

/** DOM overlay. Reads game state; changes it only through Game's public methods. */
export class Hud {
  private readonly hpText = document.createElement("div");
  private readonly enemyText = document.createElement("div");
  private readonly destroyedText = document.createElement("div");

  constructor(
    parent: HTMLElement,
    private readonly game: Game,
  ) {
    const root = document.createElement("div");
    root.id = "hud";

    this.hpText.id = "hud-hp";
    this.enemyText.id = "hud-enemies";
    this.destroyedText.id = "hud-destroyed";
    this.destroyedText.className = "destroyed";
    this.destroyedText.textContent = "Base destroyed";

    const spawn = document.createElement("button");
    spawn.id = "btn-spawn";
    spawn.textContent = "Spawn enemy (Space)";
    spawn.addEventListener("click", () => {
      this.game.spawnEnemy();
      spawn.blur();
    });

    const reset = document.createElement("button");
    reset.id = "btn-reset";
    reset.className = "secondary";
    reset.textContent = "Reset";
    reset.addEventListener("click", () => {
      this.game.reset();
      reset.blur();
    });

    root.append(this.hpText, this.enemyText, this.destroyedText, spawn, reset);
    parent.appendChild(root);

    window.addEventListener("keydown", (event) => {
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        this.game.spawnEnemy();
      }
    });
  }

  update(): void {
    this.hpText.textContent = `Base HP: ${this.game.baseHp} / ${this.game.baseMaxHp}`;
    this.enemyText.textContent = `Enemies: ${this.game.enemies.length}`;
    this.destroyedText.style.display = this.game.isBaseDestroyed ? "block" : "none";
  }
}
