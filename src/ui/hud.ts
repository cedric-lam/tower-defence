import type { Game, PlacementFailure, PlacementResult } from "../game/game";
import { TOWER_ORDER, TOWER_SPECS, type TowerTypeId } from "../game/towers";

type MessageKind = "ok" | "error" | "info";

/** How long a message stays on screen, in milliseconds. */
const MESSAGE_MS = 6000;

/** DOM overlay. Reads game state; changes it only through Game's public methods. */
export class Hud {
  private selected: TowerTypeId | null = null;
  private messageExpires = 0;

  private readonly moneyText = document.createElement("div");
  private readonly hpText = document.createElement("div");
  private readonly enemyText = document.createElement("div");
  private readonly killsText = document.createElement("div");
  private readonly tileText = document.createElement("div");
  private hoverLabel = "";
  private readonly destroyedText = document.createElement("div");
  private readonly messageText = document.createElement("div");
  private readonly towerButtons = new Map<TowerTypeId, HTMLButtonElement>();

  constructor(
    parent: HTMLElement,
    private readonly game: Game,
  ) {
    const root = document.createElement("div");
    root.id = "hud";

    this.moneyText.id = "hud-money";
    this.hpText.id = "hud-hp";
    this.enemyText.id = "hud-enemies";
    this.killsText.id = "hud-kills";
    this.tileText.id = "hud-tile";
    this.destroyedText.id = "hud-destroyed";
    this.destroyedText.className = "destroyed";
    this.destroyedText.textContent = "Base destroyed";
    this.messageText.id = "hud-message";

    const towerRow = document.createElement("div");
    towerRow.className = "tower-row";
    for (const type of TOWER_ORDER) {
      const spec = TOWER_SPECS[type];
      const button = document.createElement("button");
      button.id = `btn-tower-${type}`;
      button.className = "tower-btn";
      button.title = spec.description;
      button.textContent = `${spec.name} $${spec.cost}`;
      button.addEventListener("click", () => {
        this.select(this.selected === type ? null : type);
        button.blur();
      });
      this.towerButtons.set(type, button);
      towerRow.appendChild(button);
    }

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
      this.select(null);
      this.showMessage("Game reset.", "info");
      reset.blur();
    });

    const testRow = document.createElement("div");
    testRow.append(spawn, reset);

    root.append(
      this.moneyText,
      this.hpText,
      this.enemyText,
      this.killsText,
      this.tileText,
      this.destroyedText,
      towerRow,
      this.messageText,
      testRow,
    );
    parent.appendChild(root);

    window.addEventListener("keydown", (event) => {
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        this.game.spawnEnemy();
      } else if (event.code === "Escape") {
        this.select(null);
      }
    });
  }

  get selectedTower(): TowerTypeId | null {
    return this.selected;
  }

  /** Describe the tile under the pointer, e.g. "(4, 2): grass". Null when the pointer is off the map. */
  setHoverLabel(label: string | null): void {
    this.hoverLabel = label ?? "";
  }

  select(type: TowerTypeId | null): void {
    this.selected = type;
    if (type) {
      const spec = TOWER_SPECS[type];
      this.showMessage(`${spec.name} tower selected. Click a grass tile to place it (Esc to cancel).`, "info");
    }
  }

  showMessage(text: string, kind: MessageKind): void {
    this.messageText.textContent = text;
    this.messageText.className = `msg ${kind}`;
    this.messageExpires = performance.now() + MESSAGE_MS;
  }

  /** Tell the player what happened to a placement attempt. Deselects the tower on success. */
  reportPlacement(type: TowerTypeId, result: PlacementResult): void {
    const spec = TOWER_SPECS[type];
    if (result.ok) {
      this.showMessage(`${spec.name} tower placed for $${spec.cost}.`, "ok");
      this.select(null);
      return;
    }
    this.showMessage(this.failureText(type, result.reason), "error");
  }

  private failureText(type: TowerTypeId, reason: PlacementFailure): string {
    const spec = TOWER_SPECS[type];
    switch (reason) {
      case "insufficient_funds":
        return `Not enough money: ${spec.name} tower costs $${spec.cost}, you have $${this.game.money}.`;
      case "path":
        return "Can't build on the path.";
      case "start":
        return "Can't build on the start tile.";
      case "base":
        return "Can't build on the base.";
      case "occupied":
        return "That tile already has a tower.";
      case "out_of_bounds":
        return "That tile is outside the map.";
      case "game_over":
        return "The base is destroyed. Press Reset to play again.";
    }
  }

  update(): void {
    this.moneyText.textContent = `Money: $${this.game.money}`;
    this.hpText.textContent = `Base HP: ${this.game.baseHp} / ${this.game.baseMaxHp}`;
    this.enemyText.textContent = `Enemies: ${this.game.enemies.length}`;
    this.killsText.textContent = `Kills: ${this.game.kills}`;
    this.tileText.textContent = `Tile ${this.hoverLabel || "-"}`;
    this.destroyedText.style.display = this.game.isBaseDestroyed ? "block" : "none";

    for (const [type, button] of this.towerButtons) {
      button.classList.toggle("selected", this.selected === type);
      button.classList.toggle("unaffordable", this.game.money < TOWER_SPECS[type].cost);
    }

    if (this.messageText.textContent && performance.now() > this.messageExpires) {
      this.messageText.textContent = "";
      this.messageText.className = "msg";
    }
  }
}
