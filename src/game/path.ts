import type { TileCoord } from "./config";

/** A point in grid units. Tile (c, r) has its centre at (c, r). */
export interface GridPoint {
  x: number;
  y: number;
}

export class Path {
  /** Every tile on the path, in walking order. */
  readonly tiles: readonly TileCoord[];
  /** Path length in tile steps (distance from first tile centre to last tile centre). */
  readonly length: number;

  constructor(
    waypoints: readonly TileCoord[],
    private readonly cols: number,
    private readonly rows: number,
  ) {
    this.tiles = this.expand(waypoints);
    this.validate();
    this.length = this.tiles.length - 1;
  }

  /** Grid position for a distance walked along the path. Clamped to [0, length]. */
  positionAt(distance: number): GridPoint {
    const d = Math.min(Math.max(distance, 0), this.length);
    const i = Math.min(Math.floor(d), this.length - 1);
    const t = d - i;
    const a = this.tiles[i];
    const b = this.tiles[i + 1];
    return {
      x: a.col + (b.col - a.col) * t,
      y: a.row + (b.row - a.row) * t,
    };
  }

  private expand(waypoints: readonly TileCoord[]): TileCoord[] {
    if (waypoints.length < 2) {
      throw new Error("Path needs at least two waypoints");
    }
    const tiles: TileCoord[] = [{ ...waypoints[0] }];
    for (let i = 1; i < waypoints.length; i++) {
      const from = waypoints[i - 1];
      const to = waypoints[i];
      if (from.col !== to.col && from.row !== to.row) {
        throw new Error(
          `Waypoints ${i - 1} and ${i} are not on the same row or column`,
        );
      }
      if (from.col === to.col && from.row === to.row) {
        throw new Error(`Waypoints ${i - 1} and ${i} are identical`);
      }
      const dc = Math.sign(to.col - from.col);
      const dr = Math.sign(to.row - from.row);
      let { col, row } = from;
      while (col !== to.col || row !== to.row) {
        col += dc;
        row += dr;
        tiles.push({ col, row });
      }
    }
    return tiles;
  }

  private validate(): void {
    const seen = new Set<string>();
    for (const { col, row } of this.tiles) {
      if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) {
        throw new Error(`Path tile (${col}, ${row}) is outside the grid`);
      }
      const key = `${col},${row}`;
      if (seen.has(key)) {
        throw new Error(`Path visits tile (${col}, ${row}) more than once`);
      }
      seen.add(key);
    }
  }
}
