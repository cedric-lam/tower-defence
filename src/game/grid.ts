import type { TileCoord } from "./config";
import type { Path } from "./path";

export type TileType = "path" | "buildable";

export class Grid {
  readonly start: TileCoord;
  readonly base: TileCoord;
  private readonly tiles: TileType[][];

  constructor(
    readonly cols: number,
    readonly rows: number,
    path: Path,
  ) {
    this.tiles = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, (): TileType => "buildable"),
    );
    for (const { col, row } of path.tiles) {
      this.tiles[row][col] = "path";
    }
    this.start = path.tiles[0];
    this.base = path.tiles[path.tiles.length - 1];
  }

  tileAt(col: number, row: number): TileType {
    return this.tiles[row][col];
  }
}
