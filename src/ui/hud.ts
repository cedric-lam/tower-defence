import type {
  Game,
  MoveFailure,
  MoveResult,
  PlacementFailure,
  PlacementResult,
  RepairFailure,
  SellResult,
  Tower,
  UndoAction,
  UpgradeFailure,
  UpgradeResult,
} from "../game/game";
import { BASE_UPGRADED_MAX_HP, BASE_UPGRADE_AFTER_WAVE, REPAIR_PRICE_STEP } from "../game/config";
import { ENEMY_SPECS } from "../game/enemies";
import { ENEMY_STYLES } from "../render/config";
import {
  MAX_TOWER_LEVEL,
  TOWER_ORDER,
  TOWER_SPECS,
  buildCost,
  towerStats,
  type TowerLevelSpec,
  type TowerTypeId,
} from "../game/towers";

type MessageKind = "ok" | "error" | "info";

/** What the HUD needs from the sound: whether it is muted, and a way to flip that. */
export interface SoundSwitch {
  readonly isMuted: boolean;
  toggleMute(): boolean;
}

/** How long a message stays on screen, in milliseconds. */
const MESSAGE_MS = 6000;

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function button(id: string, label: string, className = ""): HTMLButtonElement {
  const el = document.createElement("button");
  el.id = id;
  el.textContent = label;
  if (className) el.className = className;
  return el;
}

function div(id: string, className = ""): HTMLDivElement {
  const el = document.createElement("div");
  if (id) el.id = id;
  if (className) el.className = className;
  return el;
}

/** One line of tower stats, e.g. "Damage 4 · Range 2.8 · Reload 0.45s". */
function describeStats(stats: TowerLevelSpec): string {
  const parts = [`Damage ${stats.damage}`, `Range ${stats.range}`, `Reload ${stats.fireInterval}s`];
  if (stats.splashRadius !== undefined) parts.push(`Splash ${stats.splashRadius}`);
  if (stats.slowMultiplier !== undefined && stats.slowDuration !== undefined) {
    parts.push(`Slows to ${Math.round(stats.slowMultiplier * 100)}% for ${stats.slowDuration}s`);
  }
  return parts.join(" · ");
}

/** DOM overlay. Reads game state; changes it only through Game's public methods. */
export class Hud {
  private buildType: TowerTypeId | null = null;
  private selectedTowerId: number | null = null;
  private messageExpires = 0;
  private showRanges = false;
  /** The tower the player is moving, once they have pressed Move and not yet picked a tile. */
  private moveSourceId: number | null = null;
  private previewKey = "";
  private seenWavesCleared = 0;
  private seenWave = 0;
  private seenMaxHp = 0;

  // Left panel
  private readonly moneyText = div("hud-money");
  private readonly hpText = div("hud-hp");
  private readonly waveText = div("hud-wave");
  private readonly enemyText = div("hud-enemies");
  private readonly killsText = div("hud-kills");
  private readonly damageText = div("hud-damage");
  private readonly messageText = div("hud-message", "msg");
  private readonly towerButtons = new Map<TowerTypeId, HTMLButtonElement>();

  // Selected tower panel
  private readonly towerPanel = div("tower-panel");
  private readonly towerTitle = div("tower-title");
  private readonly towerNow = div("tower-now");
  private readonly towerNext = div("tower-next");
  private readonly upgradeButton = button("btn-upgrade", "Upgrade");
  private readonly moveButton = button("btn-move", "Move", "secondary");
  private readonly sellButton = button("btn-sell", "Sell", "secondary");
  private readonly moveHint = div("move-hint");

  // Controls
  private readonly startButton = button("btn-start-wave", "Start wave 1", "primary");
  private readonly previewBox = div("wave-preview");
  private readonly previewTitle = div("wave-preview-title");
  private readonly previewList = div("wave-preview-list");
  private readonly pauseButton = button("btn-pause", "Pause", "secondary");
  private readonly speed1Button = button("btn-speed-1", "x1", "secondary");
  private readonly speed2Button = button("btn-speed-2", "x2", "secondary");
  private readonly repairButton = button("btn-repair", "Repair $20", "secondary");
  private readonly undoButton = button("btn-undo", "Undo", "secondary");
  private readonly undoHint = div("undo-hint");
  private readonly rangesButton = button("btn-ranges", "Ranges: off", "secondary");
  private readonly muteButton = button("btn-mute", "Sound: on", "secondary");

  // End banner
  private readonly banner = div("banner");
  private readonly bannerTitle = div("banner-title");
  private readonly bannerText = div("banner-text");

  constructor(
    parent: HTMLElement,
    private readonly game: Game,
    private readonly sound?: SoundSwitch,
  ) {
    parent.append(this.buildLeftPanel(), this.buildControls(), this.buildBanner());

    window.addEventListener("keydown", (event) => {
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        this.game.spawnEnemy();
      } else if (event.code === "Escape") {
        this.clearSelection();
      }
    });
  }

  // ---- Selection state shared with BoardInput ----

  /** True while the player wants every tower's range drawn at once. */
  get showAllRanges(): boolean {
    return this.showRanges;
  }

  /** The tower type the player is about to build, if any. */
  get selectedBuildType(): TowerTypeId | null {
    return this.buildType;
  }

  /** The placed tower the player has selected, if it still exists. */
  get selectedTower(): Tower | null {
    if (this.selectedTowerId === null) return null;
    return this.game.towers.find((t) => t.id === this.selectedTowerId) ?? null;
  }

  /** The tower being moved, while the player is choosing where it goes. */
  get movingTower(): Tower | null {
    const tower = this.selectedTower;
    return tower && tower.id === this.moveSourceId ? tower : null;
  }

  selectBuildType(type: TowerTypeId | null): void {
    this.buildType = type;
    if (type) {
      this.selectedTowerId = null;
      this.moveSourceId = null;
      const name = TOWER_SPECS[type].name;
      this.showMessage(`${name} tower selected. Click a grass tile to place it (Esc to cancel).`, "info");
    }
  }

  selectTower(tower: Tower | null): void {
    this.selectedTowerId = tower ? tower.id : null;
    if (!tower || tower.id !== this.moveSourceId) this.moveSourceId = null;
    if (tower) this.buildType = null;
  }

  clearSelection(): void {
    this.buildType = null;
    this.selectedTowerId = null;
    this.moveSourceId = null;
  }

  /** Drop the selected tower, and any move in progress, without touching the build choice. */
  private deselectTower(): void {
    this.selectedTowerId = null;
    this.moveSourceId = null;
  }

  showMessage(text: string, kind: MessageKind): void {
    this.messageText.textContent = text;
    this.messageText.className = `msg ${kind}`;
    this.messageExpires = performance.now() + MESSAGE_MS;
  }

  /** Tell the player what happened to a placement attempt. Deselects the tower type on success. */
  reportPlacement(type: TowerTypeId, result: PlacementResult): void {
    const name = TOWER_SPECS[type].name;
    if (result.ok) {
      this.showMessage(`${name} tower placed for $${buildCost(type)}.`, "ok");
      this.buildType = null;
      return;
    }
    this.showMessage(this.placementFailureText(type, result.reason), "error");
  }

  // ---- Building the DOM ----

  private buildLeftPanel(): HTMLElement {
    const root = div("hud");

    const towerRow = div("", "tower-row");
    for (const type of TOWER_ORDER) {
      const spec = TOWER_SPECS[type];
      const el = button(`btn-tower-${type}`, `${spec.name} $${buildCost(type)}`, "tower-btn");
      el.title = spec.description;
      el.addEventListener("click", () => {
        this.selectBuildType(this.buildType === type ? null : type);
        el.blur();
      });
      this.towerButtons.set(type, el);
      towerRow.appendChild(el);
    }

    this.upgradeButton.addEventListener("click", () => {
      const tower = this.selectedTower;
      if (tower) this.reportUpgrade(tower, this.game.upgradeTower(tower.col, tower.row));
      this.upgradeButton.blur();
    });
    this.sellButton.addEventListener("click", () => {
      const tower = this.selectedTower;
      if (tower) this.reportSell(tower, this.game.sellTower(tower.col, tower.row));
      this.sellButton.blur();
    });
    this.moveButton.addEventListener("click", () => {
      this.onMoveButton();
      this.moveButton.blur();
    });
    const towerButtons = div("", "tower-actions");
    towerButtons.append(this.upgradeButton, this.moveButton, this.sellButton);
    this.towerPanel.append(this.towerTitle, this.towerNow, this.towerNext, towerButtons);

    root.append(
      this.moneyText,
      this.hpText,
      this.waveText,
      this.enemyText,
      this.killsText,
      this.damageText,
      towerRow,
      this.towerPanel,
      this.moveHint,
      this.messageText,
    );
    return root;
  }

  private buildControls(): HTMLElement {
    const root = div("controls");

    this.startButton.addEventListener("click", () => {
      this.game.startWave();
      this.startButton.blur();
    });
    this.pauseButton.addEventListener("click", () => {
      this.game.setPaused(!this.game.paused);
      this.pauseButton.blur();
    });
    this.speed1Button.addEventListener("click", () => {
      this.game.setSpeed(1);
      this.speed1Button.blur();
    });
    this.speed2Button.addEventListener("click", () => {
      this.game.setSpeed(2);
      this.speed2Button.blur();
    });

    this.repairButton.addEventListener("click", () => {
      this.reportRepair(this.game.repairBase());
      this.repairButton.blur();
    });
    this.undoButton.addEventListener("click", () => {
      this.reportUndo(this.game.undo());
      this.undoButton.blur();
    });
    this.rangesButton.addEventListener("click", () => {
      this.showRanges = !this.showRanges;
      this.rangesButton.blur();
    });
    this.muteButton.addEventListener("click", () => {
      this.sound?.toggleMute();
      this.muteButton.blur();
    });

    const spawn = button("btn-spawn", "Spawn enemy (Space)", "secondary");
    spawn.addEventListener("click", () => {
      this.game.spawnEnemy();
      spawn.blur();
    });
    const reset = button("btn-reset", "Reset", "secondary");
    reset.addEventListener("click", () => {
      this.resetGame();
      reset.blur();
    });

    this.previewBox.append(this.previewTitle, this.previewList);
    const top = div("", "controls-row");
    top.append(this.startButton);
    const speed = div("", "controls-row");
    speed.append(this.pauseButton, this.speed1Button, this.speed2Button);
    const repair = div("", "controls-row");
    repair.append(this.repairButton);
    const tools = div("", "controls-row");
    tools.append(this.undoButton, this.rangesButton);
    const soundRow = div("", "controls-row");
    if (this.sound) soundRow.append(this.muteButton);
    const test = div("", "controls-row");
    test.append(spawn, reset);
    root.append(top, this.previewBox, speed, repair, tools, ...(this.sound ? [soundRow] : []), this.undoHint, test);
    return root;
  }

  private buildBanner(): HTMLElement {
    const again = button("btn-play-again", "Play again", "primary");
    again.addEventListener("click", () => this.resetGame());
    this.banner.append(this.bannerTitle, this.bannerText, again);
    return this.banner;
  }

  private resetGame(): void {
    this.game.reset();
    this.clearSelection();
    this.seenWavesCleared = 0;
    this.seenWave = 0;
    this.showMessage("Game reset.", "info");
  }

  // ---- Messages ----

  private placementFailureText(type: TowerTypeId, reason: PlacementFailure): string {
    const spec = TOWER_SPECS[type];
    switch (reason) {
      case "insufficient_funds":
        return `Not enough money: ${spec.name} tower costs $${buildCost(type)}, you have $${this.game.money}.`;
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
        return "The game is over. Press Play again to start a new game.";
    }
  }

  private upgradeFailureText(tower: Tower, reason: UpgradeFailure): string {
    switch (reason) {
      case "insufficient_funds":
        return `Not enough money: upgrade costs $${this.game.upgradeCostFor(tower)}, you have $${this.game.money}.`;
      case "max_level":
        return "This tower is already at the maximum level.";
      case "no_tower":
        return "There is no tower there.";
      case "game_over":
        return "The game is over. Press Play again to start a new game.";
    }
  }

  private reportUpgrade(tower: Tower, result: UpgradeResult): void {
    const name = TOWER_SPECS[tower.type].name;
    if (result.ok) {
      this.showMessage(`${name} tower upgraded to level ${result.tower.level} for $${result.cost}.`, "ok");
      this.deselectTower(); // Done with it: drop the panel and the range ring.
    } else {
      this.showMessage(this.upgradeFailureText(tower, result.reason), "error");
    }
  }

  private reportSell(tower: Tower, result: SellResult): void {
    const name = TOWER_SPECS[tower.type].name;
    if (result.ok) {
      this.showMessage(`${name} tower sold for $${result.refund}.`, "ok");
      this.deselectTower();
    } else {
      this.showMessage("The game is over. Press Play again to start a new game.", "error");
    }
  }

  private repairFailureText(reason: RepairFailure): string {
    const game = this.game;
    switch (reason) {
      case "full_hp":
        return `The base is already at full HP (${game.baseHp} / ${game.baseMaxHp}).`;
      case "insufficient_funds":
        return `Not enough money: repair costs $${game.repairCost}, you have $${game.money}.`;
      case "wave_active":
        return "Can't repair the base while a wave is running.";
      case "enemies_on_map":
        return "Can't repair the base while an enemy is on the map.";
      case "game_over":
        return "The game is over. Press Play again to start a new game.";
    }
  }

  private reportRepair(result: ReturnType<Game["repairBase"]>): void {
    const game = this.game;
    if (!result.ok) {
      this.showMessage(this.repairFailureText(result.reason), "error");
      return;
    }
    const next = game.baseHp >= game.baseMaxHp ? "" : ` Next repair $${game.repairCost}.`;
    this.showMessage(
      `Base repaired: +1 HP for $${result.cost}. Base HP ${game.baseHp} / ${game.baseMaxHp}.${next}`,
      "ok",
    );
  }

  private undoFailureText(reason: "game_over" | "wave_active" | "nothing_to_undo"): string {
    switch (reason) {
      case "wave_active":
        return "Can't undo while a wave is running.";
      case "game_over":
        return "The game is over. Press Play again to start a new game.";
      case "nothing_to_undo":
        return "Nothing to undo. Undo covers what you did since the last wave ended, until the next wave starts.";
    }
  }

  private reportUndo(result: ReturnType<Game["undo"]>): void {
    if (!result.ok) {
      this.showMessage(this.undoFailureText(result.reason), "error");
      return;
    }
    const action = result.action;
    this.deselectTower();
    switch (action.kind) {
      case "build":
        this.showMessage(
          `Undid build: ${TOWER_SPECS[action.type].name} tower at (${action.col}, ${action.row}), +$${action.cost}.`,
          "ok",
        );
        break;
      case "upgrade":
        this.showMessage(
          `Undid upgrade: ${TOWER_SPECS[action.type].name} tower at (${action.col}, ${action.row}) is level ${action.toLevel - 1} again, +$${action.cost}.`,
          "ok",
        );
        break;
      case "move":
        this.showMessage(
          `Undid move: ${TOWER_SPECS[action.type].name} tower is back at (${action.from.col}, ${action.from.row}), +$${action.fee} fee refunded.`,
          "ok",
        );
        break;
      case "sell":
        this.showMessage(
          `Undid sale: ${TOWER_SPECS[action.tower.type].name} tower at (${action.tower.col}, ${action.tower.row}) is back, -$${action.refund}.`,
          "ok",
        );
        break;
      case "repair":
        this.showMessage(
          `Undid repair: base HP is ${this.game.baseHp} / ${this.game.baseMaxHp} again, +$${action.cost} refunded. Next repair $${this.game.repairCost}.`,
          "ok",
        );
        break;
    }
  }

  /** What undo would do, for the line under the button. */
  private describeUndo(action: UndoAction): string {
    switch (action.kind) {
      case "build":
        return `build ${TOWER_SPECS[action.type].name} (${action.col},${action.row})`;
      case "upgrade":
        return `upgrade ${TOWER_SPECS[action.type].name} (${action.col},${action.row}) to L${action.toLevel}`;
      case "move":
        return `move ${TOWER_SPECS[action.type].name} (${action.from.col},${action.from.row}) to (${action.to.col},${action.to.row})`;
      case "sell":
        return `sell ${TOWER_SPECS[action.tower.type].name} (${action.tower.col},${action.tower.row})`;
      case "repair":
        return `repair base (+${action.hp} HP, $${action.cost})`;
    }
  }

  // ---- Moving a tower ----

  /** Why a tower cannot be picked up right now, or null. The destination is checked later by the game. */
  private moveStartRefusal(tower: Tower): string | null {
    const game = this.game;
    if (game.isOver) return "The game is over. Press Play again to start a new game.";
    if (game.waveActive) return "Can't move towers while a wave is running.";
    if (game.enemies.length > 0) return "Can't move towers while an enemy is on the map.";
    const fee = game.moveFeeFor(tower);
    if (game.money < fee) return `Not enough money: moving costs $${fee}, you have $${game.money}.`;
    return null;
  }

  private onMoveButton(): void {
    const tower = this.selectedTower;
    if (!tower) return;
    if (this.moveSourceId === tower.id) {
      this.moveSourceId = null;
      this.showMessage("Move cancelled.", "info");
      return;
    }
    const refusal = this.moveStartRefusal(tower);
    if (refusal) {
      this.showMessage(refusal, "error");
      return;
    }
    this.buildType = null;
    this.moveSourceId = tower.id;
  }

  private moveFailureText(tower: Tower, reason: MoveFailure): string {
    switch (reason) {
      case "wave_active":
        return "Can't move towers while a wave is running.";
      case "enemies_on_map":
        return "Can't move towers while an enemy is on the map.";
      case "game_over":
        return "The game is over. Press Play again to start a new game.";
      case "no_tower":
        return "There is no tower there.";
      case "same_tile":
        return "The tower already stands there. Pick another tile.";
      case "path":
        return "Can't move onto the path.";
      case "start":
        return "Can't move onto the start tile.";
      case "base":
        return "Can't move onto the base.";
      case "occupied":
        return "That tile already has a tower.";
      case "out_of_bounds":
        return "That tile is outside the map.";
      case "insufficient_funds":
        return `Not enough money: moving costs $${this.game.moveFeeFor(tower)}, you have $${this.game.money}.`;
    }
  }

  /** Tell the player what happened to a move. A good move ends move mode. A bad destination keeps it going. */
  reportMove(tower: Tower, result: MoveResult): void {
    const name = TOWER_SPECS[tower.type].name;
    if (result.ok) {
      this.showMessage(
        `Moved ${name} tower from (${result.from.col}, ${result.from.row}) to (${result.tower.col}, ${result.tower.row}) for $${result.fee}.`,
        "ok",
      );
      this.deselectTower();
      return;
    }
    this.showMessage(this.moveFailureText(tower, result.reason), "error");
    const locked =
      result.reason === "wave_active" ||
      result.reason === "enemies_on_map" ||
      result.reason === "game_over" ||
      result.reason === "no_tower" ||
      result.reason === "insufficient_funds";
    if (locked) this.moveSourceId = null; // Nothing more to pick: the move cannot happen now.
  }

  // ---- Per-frame refresh ----

  update(): void {
    const game = this.game;
    setText(this.moneyText, `Money: $${game.money}`);
    setText(this.hpText, `Base HP: ${game.baseHp} / ${game.baseMaxHp}`);
    setText(this.waveText, this.waveLabel());
    setText(this.enemyText, `Enemies: ${game.enemies.length}`);
    setText(this.killsText, `Kills: ${game.kills}`);
    setText(
      this.damageText,
      `Damage dealt: Arrow ${Math.round(game.damageDealt.arrow)} · Ice ${Math.round(game.damageDealt.ice)} · Cannon ${Math.round(game.damageDealt.cannon)}`,
    );

    for (const [type, el] of this.towerButtons) {
      el.classList.toggle("selected", this.buildType === type);
      el.classList.toggle("unaffordable", game.money < buildCost(type));
    }

    if (this.moveSourceId !== null && (!this.selectedTower || !game.canMoveTowers)) {
      if (this.selectedTower) this.showMessage("Move cancelled: towers can only be moved between waves, with no enemy on the map.", "info");
      this.moveSourceId = null;
    }

    this.updateTowerPanel();
    this.updateControls();
    this.updatePreview();
    this.updateBanner();
    this.announceWaveEvents();

    if (this.messageText.textContent && performance.now() > this.messageExpires) {
      this.messageText.textContent = "";
      this.messageText.className = "msg";
    }
  }

  private waveLabel(): string {
    const game = this.game;
    const n = `Wave ${Math.max(game.wave, 0)} / ${game.totalWaves}`;
    if (game.status === "won") return `${n} · won`;
    if (game.status === "lost") return `${n} · lost`;
    if (game.paused) return `${n} · paused`;
    if (game.waveActive) return `${n} · running`;
    return game.wave === 0 ? `${n} · ready` : `${n} · cleared, ready for next`;
  }

  private updateTowerPanel(): void {
    const tower = this.selectedTower;
    if (!tower) {
      this.selectedTowerId = null;
      this.moveSourceId = null;
      this.towerPanel.style.display = "none";
      this.moveHint.style.display = "none";
      return;
    }
    const game = this.game;
    const spec = TOWER_SPECS[tower.type];
    this.towerPanel.style.display = "block";
    setText(this.towerTitle, `${spec.name} tower · level ${tower.level} / ${MAX_TOWER_LEVEL}`);
    setText(this.towerNow, `Now: ${describeStats(towerStats(tower.type, tower.level))}`);

    const upgradeCost = game.upgradeCostFor(tower);
    if (upgradeCost === null) {
      setText(this.towerNext, "Maximum level reached.");
      setText(this.upgradeButton, "Max level");
    } else {
      setText(this.towerNext, `Next: ${describeStats(towerStats(tower.type, tower.level + 1))}`);
      setText(this.upgradeButton, `Upgrade $${upgradeCost}`);
    }
    this.upgradeButton.classList.toggle("unaffordable", upgradeCost === null || game.money < upgradeCost);
    setText(this.sellButton, `Sell +$${game.sellValueFor(tower)}`);

    const fee = game.moveFeeFor(tower);
    const moving = this.moveSourceId === tower.id;
    if (moving) setText(this.moveButton, "Cancel move");
    else if (!game.canMoveTowers) setText(this.moveButton, "Move (locked)");
    else setText(this.moveButton, `Move $${fee}`);
    this.moveButton.classList.toggle("active", moving);
    this.moveButton.classList.toggle("unaffordable", !moving && (!game.canMoveTowers || game.money < fee));
    this.moveButton.title = game.canMoveTowers
      ? `Move this tower to another empty grass tile for $${fee} (10% of the $${tower.invested} spent on it).`
      : "Towers can only be moved while no wave is running and no enemy is on the map.";

    if (moving) {
      this.moveHint.style.display = "block";
      setText(
        this.moveHint,
        `Moving ${spec.name} tower from (${tower.col}, ${tower.row}). Click an empty grass tile. Fee $${fee}. Esc cancels.`,
      );
    } else {
      this.moveHint.style.display = "none";
    }
  }

  /** The line under Start wave: what the next wave sends, from the same data the game spawns from. */
  private updatePreview(): void {
    const game = this.game;
    const preview = game.nextWavePreview;
    const key = preview ? `${JSON.stringify(preview)}|${game.baseMaxHp}` : game.isOver ? "over" : "last";
    if (key === this.previewKey) return;
    this.previewKey = key;

    this.previewList.replaceChildren();
    this.previewBox.style.display = game.isOver ? "none" : "block";
    if (!preview) {
      setText(this.previewTitle, game.isOver ? "" : "The final wave is on its way.");
      return;
    }
    const label = preview.isFinal ? `Next: FINAL wave ${preview.wave}` : `Next: wave ${preview.wave}`;
    const upgrade =
      preview.wave === BASE_UPGRADE_AFTER_WAVE && game.baseMaxHp < BASE_UPGRADED_MAX_HP
        ? ` · clearing it upgrades the base to ${BASE_UPGRADED_MAX_HP} HP`
        : "";
    setText(this.previewTitle, `${label} · ${preview.total} enemies${upgrade}`);
    for (const { type, count, hpScale } of preview.counts) {
      const spec = ENEMY_SPECS[type];
      const chip = document.createElement("span");
      chip.className = "preview-chip";
      chip.dataset.type = type;
      const dot = document.createElement("i");
      dot.style.background = `#${ENEMY_STYLES[type].body.toString(16).padStart(6, "0")}`;
      const notes: string[] = [];
      if (hpScale !== 1) notes.push(`x${hpScale} HP`);
      if (spec.baseDamage > 1) notes.push(`costs ${spec.baseDamage} base HP if it gets in`);
      const text = `${count} ${spec.name.toLowerCase()}${notes.length ? ` (${notes.join(", ")})` : ""}`;
      chip.append(dot, text);
      this.previewList.appendChild(chip);
    }
  }

  private updateControls(): void {
    const game = this.game;
    this.startButton.disabled = !game.canStartWave;
    if (game.isOver) setText(this.startButton, "Game over");
    else if (game.waveActive) setText(this.startButton, `Wave ${game.wave} running`);
    else setText(this.startButton, `Start wave ${game.wave + 1}`);

    setText(this.pauseButton, game.paused ? "Resume" : "Pause");
    this.pauseButton.classList.toggle("active", game.paused);
    this.speed1Button.classList.toggle("active", game.speed === 1);
    this.speed2Button.classList.toggle("active", game.speed === 2);

    this.updateRepairButton();

    const next = game.nextUndo;
    this.undoButton.disabled = !game.canUndo;
    if (next) setText(this.undoHint, `Undo: ${this.describeUndo(next)}`);
    else if (game.isOver) setText(this.undoHint, "");
    else if (game.waveActive) setText(this.undoHint, "Undo is locked while a wave runs.");
    else setText(this.undoHint, "Nothing to undo.");

    setText(this.rangesButton, this.showRanges ? "Ranges: on" : "Ranges: off");
    this.rangesButton.classList.toggle("active", this.showRanges);
    if (this.sound) {
      setText(this.muteButton, this.sound.isMuted ? "Sound: off" : "Sound: on");
      this.muteButton.title = "Turn the sound on or off (M)";
    }
  }

  /** The button always shows the price of the next repair, and says why it cannot be used when it cannot. */
  private updateRepairButton(): void {
    const game = this.game;
    const price = game.repairCost;
    const refusal = game.checkRepair();
    let label = `Repair $${price}`;
    let hint = `Pay $${price} to give the base 1 HP back. Each repair costs $${REPAIR_PRICE_STEP} more than the one before.`;
    if (refusal === "full_hp") {
      label = "Repair (HP full)";
      hint = "The base is at full HP.";
    } else if (refusal === "wave_active" || refusal === "enemies_on_map") {
      label = `Repair $${price} (locked)`;
      hint = "The base can only be repaired while no wave is running and no enemy is on the map.";
    } else if (refusal === "game_over") {
      label = "Repair (game over)";
      hint = "The game is over.";
    } else if (refusal === "insufficient_funds") {
      hint = `Not enough money: repair costs $${price}, you have $${game.money}.`;
    }
    setText(this.repairButton, label);
    this.repairButton.title = hint;
    this.repairButton.classList.toggle("unaffordable", refusal !== null);
  }

  private updateBanner(): void {
    const game = this.game;
    if (game.status === "playing") {
      this.banner.style.display = "none";
      this.banner.className = "";
      return;
    }
    this.banner.style.display = "flex";
    this.banner.className = game.status;
    if (game.status === "won") {
      setText(this.bannerTitle, "VICTORY");
      setText(
        this.bannerText,
        `You survived all ${game.totalWaves} waves with ${game.baseHp} / ${game.baseMaxHp} base HP left.`,
      );
    } else {
      setText(this.bannerTitle, "DEFEAT");
      setText(
        this.bannerText,
        game.wave === 0
          ? "The base fell before the first wave."
          : `The base fell during wave ${game.wave} of ${game.totalWaves}.`,
      );
    }
  }

  /** Say something when a wave starts or ends. Compares with what we saw last frame. */
  private announceWaveEvents(): void {
    const game = this.game;
    if (game.wave !== this.seenWave) {
      this.seenWave = game.wave;
      if (game.wave > 0 && game.waveActive) this.showMessage(`Wave ${game.wave} started.`, "info");
    }
    const upgraded = this.seenMaxHp > 0 && game.baseMaxHp > this.seenMaxHp;
    this.seenMaxHp = game.baseMaxHp;
    if (game.wavesCleared !== this.seenWavesCleared) {
      this.seenWavesCleared = game.wavesCleared;
      if (game.wavesCleared > 0 && game.status === "playing") {
        const bonus = `Wave ${game.wave} cleared: +$50 bonus.`;
        this.showMessage(
          upgraded ? `${bonus} The base is upgraded: max HP ${game.baseMaxHp}, now ${game.baseHp} / ${game.baseMaxHp}.` : bonus,
          "ok",
        );
      }
    }
  }
}
