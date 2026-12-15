import type { Game } from "../game/game";
import { TOWER_SPECS, towerStats } from "../game/towers";
import type { IsoRenderer } from "../render/iso-renderer";
import type { Hud } from "./hud";

/** Pointer input on the map: hover preview, click to place, and click a tower to select it. */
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
    const type = this.hud.selectedBuildType;
    this.element.style.cursor = type ? "crosshair" : "default";

    const tile = this.pointer ? this.renderer.pickTile(this.pointer.x, this.pointer.y) : null;
    this.hud.setHoverLabel(tile ? `(${tile.col}, ${tile.row}): ${this.describeTile(tile)}` : null);

    if (type && tile) {
      this.renderer.setHover({
        col: tile.col,
        row: tile.row,
        valid: this.game.checkPlacement(type, tile.col, tile.row) === null,
        range: towerStats(type, 1).range,
      });
    } else {
      this.renderer.setHover(null);
    }

    const selected = this.hud.selectedTower;
    this.renderer.setSelection(
      selected
        ? { col: selected.col, row: selected.row, range: towerStats(selected.type, selected.level).range }
        : null,
    );
  }

  private describeTile({ col, row }: { col: number; row: number }): string {
    const { start, base } = this.game.grid;
    if (col === start.col && row === start.row) return "start";
    if (col === base.col && row === base.row) return "base";
    if (this.game.grid.tileAt(col, row) === "path") return "path";
    const tower = this.game.towerAt(col, row);
    return tower ? `${TOWER_SPECS[tower.type].name} tower L${tower.level}` : "grass";
  }

  private onClick(event: MouseEvent): void {
    const tile = this.renderer.pickTile(event.clientX, event.clientY);
    const type = this.hud.selectedBuildType;

    if (type) {
      if (!tile) return;
      this.hud.reportPlacement(type, this.game.placeTower(type, tile.col, tile.row));
      return;
    }

    // Nothing to build: a click selects the tower on that tile, or clears the selection.
    this.hud.selectTower(tile ? (this.game.towerAt(tile.col, tile.row) ?? null) : null);
  }
}
