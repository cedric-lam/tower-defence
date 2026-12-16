/** What the floating label says, and where on screen (client pixels) it hangs from. */
export interface TileLabelInfo {
  readonly x: number;
  readonly y: number;
  /** For example "(4, 2)". */
  readonly coords: string;
  /** For example "grass" or "Arrow tower · level 2". */
  readonly kind: string;
}

/** A small label that floats above the tile under the pointer. It never takes clicks. */
export class TileLabel {
  private readonly root = document.createElement("div");
  private readonly coords = document.createElement("span");
  private readonly kind = document.createElement("span");

  constructor(parent: HTMLElement) {
    this.root.id = "tile-label";
    this.coords.className = "tile-label-coords";
    this.kind.className = "tile-label-kind";
    this.root.append(this.coords, this.kind);
    this.root.style.display = "none";
    parent.appendChild(this.root);
  }

  /** Show the label at a point, or hide it with null. */
  update(info: TileLabelInfo | null): void {
    if (!info) {
      this.root.style.display = "none";
      return;
    }
    if (this.coords.textContent !== info.coords) this.coords.textContent = info.coords;
    if (this.kind.textContent !== info.kind) this.kind.textContent = info.kind;
    this.root.style.display = "block";

    // Keep it inside the window, so a tile near an edge does not push it off screen.
    const margin = 80;
    const x = Math.min(Math.max(info.x, margin), window.innerWidth - margin);
    const y = Math.max(info.y, 48);
    this.root.style.left = `${x}px`;
    this.root.style.top = `${y}px`;
  }
}
