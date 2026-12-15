import type { Game } from "../game/game";
import { TOWER_SPECS } from "../game/towers";
import type { IsoRenderer } from "../render/iso-renderer";
import type { Hud } from "./hud";

/** Pointer input on the map: hover preview and click to place the selected tower. */
export class BoardInput {
  private pointer: { x: number; y: number } | null = null;

  constructor(
    private readonly element: HTMLElement,
    private readonly renderer: IsoRenderer,
    private readonly game: Game,
    private readonly hud: Hud,
  ) {
    element.addEventListener("pointermove", (event) => {
      this.pointer = { x: event.clientX, y: event.clientY };
    });
    element.addEventListener("pointerleave", () => {
      this.pointer = null;
    });
    element.addEventListener("click", (event) => this.onClick(event));
  }

  /** Call once per frame. Money can change while the pointer stands still, so re-check each time. */
  update(): void {
    const type = this.hud.selectedTower;
    this.element.style.cursor = type ? "crosshair" : "default";

    const tile = this.pointer ? this.renderer.pickTile(this.pointer.x, this.pointer.y) : null;
    this.hud.setHoverLabel(tile ? `(${tile.col}, ${tile.row}): ${this.describeTile(tile)}` : null);
    if (!type || !tile) {
      this.renderer.setHover(null);
      return;
    }
    this.renderer.setHover({
      col: tile.col,
      row: tile.row,
      valid: this.game.checkPlacement(type, tile.col, tile.row) === null,
      range: TOWER_SPECS[type].range,
    });
  }

  private describeTile({ col, row }: { col: number; row: number }): string {
    const { start, base } = this.game.grid;
    if (col === start.col && row === start.row) return "start";
    if (col === base.col && row === base.row) return "base";
    if (this.game.grid.tileAt(col, row) === "path") return "path";
    const tower = this.game.towerAt(col, row);
    return tower ? `${TOWER_SPECS[tower.type].name} tower` : "grass";
  }

  private onClick(event: MouseEvent): void {
    const type = this.hud.selectedTower;
    if (!type) {
      this.hud.showMessage("Select a tower type first.", "info");
      return;
    }
    const tile = this.renderer.pickTile(event.clientX, event.clientY);
    if (!tile) return;
    this.hud.reportPlacement(type, this.game.placeTower(type, tile.col, tile.row));
  }
}
