import * as THREE from "three";
import type { Grid } from "../game/grid";
import { GROUND_HEIGHT, PATH_HEIGHT, TERRAIN, TILE_SIZE } from "./config";
import { Shape, prim } from "./geometry";
import { noise, noisePick, shade } from "./terrain-noise";
import { TerrainScatter } from "./terrain-scatter";

/** One step along the road: which tile, and which way the enemies leave it. */
interface RoadStep {
  readonly col: number;
  readonly row: number;
  /** Unit step in grid units, one of the four axis directions. Zero for the last tile. */
  readonly dc: number;
  readonly dr: number;
}

/**
 * The ground and the road, in a few merged meshes instead of one mesh per tile. The grass is dirt blocks with
 * a lip of grass made of nine patches in slightly different greens and heights. The road is paving stones
 * on mortar. Details (tufts, flowers, stones, bushes, trees, stones along the road edge) are instanced in
 * `TerrainScatter` and cleared from a tile when a tower stands on it.
 */
export class Terrain {
  readonly root = new THREE.Group();
  private readonly scatter: TerrainScatter;
  private readonly steps: RoadStep[];

  constructor(
    private readonly grid: Grid,
    private readonly worldX: (col: number) => number,
    private readonly worldZ: (row: number) => number,
  ) {
    this.steps = roadSteps(grid);
    this.root.add(this.buildGround(), this.buildRoad());
    this.scatter = new TerrainScatter(grid, this.steps, worldX, worldZ);
    this.root.add(this.scatter.root);
  }

  /** Invisible boxes the pointer hits, one per tile, each tagged by the caller. The visible terrain is never picked. */
  pickProxies(tag: (object: THREE.Object3D, col: number, row: number) => void): THREE.Mesh[] {
    const material = new THREE.MeshBasicMaterial();
    const ground = new THREE.BoxGeometry(TILE_SIZE, GROUND_HEIGHT, TILE_SIZE);
    const road = new THREE.BoxGeometry(TILE_SIZE, PATH_HEIGHT, TILE_SIZE);
    const proxies: THREE.Mesh[] = [];
    for (let row = 0; row < this.grid.rows; row++) {
      for (let col = 0; col < this.grid.cols; col++) {
        const isRoad = this.grid.tileAt(col, row) === "path";
        const proxy = new THREE.Mesh(isRoad ? road : ground, material);
        proxy.position.set(this.worldX(col), (isRoad ? PATH_HEIGHT : GROUND_HEIGHT) / 2, this.worldZ(row));
        proxy.visible = false;
        tag(proxy, col, row);
        proxies.push(proxy);
      }
    }
    return proxies;
  }

  /** Clear the details from the tiles in `blocked` (a tower stands there, or the pointer is over it). */
  setBlocked(blocked: ReadonlySet<string>): void {
    this.scatter.setBlocked(blocked);
  }

  // ---- Ground ----

  private buildGround(): THREE.Mesh {
    const shape = new Shape();
    const lip = 0.07;
    for (let row = 0; row < this.grid.rows; row++) {
      for (let col = 0; col < this.grid.cols; col++) {
        if (this.grid.tileAt(col, row) === "path") continue;
        const x = this.worldX(col);
        const z = this.worldZ(row);
        // A soft checker keeps neighbours apart, and the hash picks one of several greens for the rest.
        const tone = noisePick(TERRAIN.grass, col, row);
        const checker = (col + row) % 2 === 0 ? 1.03 : 0.97;
        const dirt = noisePick(TERRAIN.dirt, col, row, 1);
        shape.add(prim.box(TILE_SIZE, GROUND_HEIGHT - lip, TILE_SIZE), dirt, { y: (GROUND_HEIGHT - lip) / 2, x, z });

        const patch = TILE_SIZE / 3;
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            const centre = i === 1 && j === 1;
            // The middle patch is flat and level, so a tower stands on it. The others rise a little and vary in tone.
            const lift = centre ? 0 : -0.004 + noise(col * 3 + i, row * 3 + j, 7) * 0.016;
            const brightness = checker * (centre ? 1 : 0.93 + noise(col * 3 + i, row * 3 + j, 3) * 0.14);
            const height = lip + lift;
            shape.add(prim.box(patch, height, patch), shade(tone, brightness), {
              x: x + (i - 1) * patch,
              y: GROUND_HEIGHT - lip + height / 2,
              z: z + (j - 1) * patch,
            });
          }
        }
      }
    }
    return this.mesh(shape.build(), true);
  }

  // ---- Road ----

  private buildRoad(): THREE.Mesh {
    const shape = new Shape();
    this.steps.forEach((step, index) => {
      const x = this.worldX(step.col);
      const z = this.worldZ(step.row);
      const alongX = step.dc !== 0;
      const toneShift = 0.96 + noise(step.col, step.row, 11) * 0.08;

      // Mortar underneath, which also shows as the dark gaps and as the sides of the road.
      shape.add(prim.box(TILE_SIZE, PATH_HEIGHT - 0.012, TILE_SIZE), shade(TERRAIN.mortar, toneShift), { x, y: (PATH_HEIGHT - 0.012) / 2, z });

      // Nine paving stones. The lane the enemies walk down the middle is lighter and a little worn down.
      const cell = TILE_SIZE / 3;
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          const lane = alongX ? j === 1 : i === 1;
          const base = lane ? TERRAIN.paverWorn : noisePick(TERRAIN.pavers, step.col * 3 + i, step.row * 3 + j, 5);
          const wear = lane ? 0.004 : 0;
          const top = PATH_HEIGHT - wear - noise(step.col * 3 + i, step.row * 3 + j, 9) * 0.004;
          const thickness = 0.03;
          shape.add(prim.box(cell - 0.03, thickness, cell - 0.03), shade(base, toneShift * (0.96 + noise(step.col * 3 + i, step.row * 3 + j, 2) * 0.08)), {
            x: x + (i - 1) * cell,
            y: top - thickness / 2,
            z: z + (j - 1) * cell,
          });
        }
      }

      // An arrowhead pointing the way the enemies walk. The first and last tiles have the portal and the castle.
      if (index > 0 && index < this.steps.length - 1) this.chevron(shape, x, z, step.dc, step.dr);
    });
    return this.mesh(shape.build(), true);
  }

  /** Two short bars that meet in a point, lying flat on the stones. */
  private chevron(shape: Shape, x: number, z: number, dc: number, dr: number): void {
    const arm = 0.24;
    const spread = 0.62;
    const tipX = x + dc * 0.13;
    const tipZ = z + dr * 0.13;
    for (const side of [-1, 1]) {
      // The arm runs from the tip back and out to one side.
      const vx = -dc * Math.cos(spread) - side * dr * Math.sin(spread);
      const vz = -dr * Math.cos(spread) + side * dc * Math.sin(spread);
      const cx = tipX + (vx * arm) / 2;
      const cz = tipZ + (vz * arm) / 2;
      shape.add(prim.box(arm, 0.009, 0.06), TERRAIN.chevron, { x: cx, y: PATH_HEIGHT + 0.002, z: cz, ry: Math.atan2(-vz, vx) });
    }
  }

  private mesh(geometry: THREE.BufferGeometry, shadows: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    );
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.raycast = () => undefined;
    return mesh;
  }
}

/** The road tile by tile in walking order, found by following neighbours from the start tile. */
function roadSteps(grid: Grid): RoadStep[] {
  const order: { col: number; row: number }[] = [{ col: grid.start.col, row: grid.start.row }];
  const seen = new Set([`${grid.start.col},${grid.start.row}`]);
  const around = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  for (let guard = 0; guard < grid.cols * grid.rows; guard++) {
    const here = order[order.length - 1];
    if (here.col === grid.base.col && here.row === grid.base.row) break;
    const next = around
      .map(([dc, dr]) => ({ col: here.col + dc, row: here.row + dr }))
      .find(
        (t) =>
          t.col >= 0 &&
          t.col < grid.cols &&
          t.row >= 0 &&
          t.row < grid.rows &&
          grid.tileAt(t.col, t.row) === "path" &&
          !seen.has(`${t.col},${t.row}`),
      );
    if (!next) break;
    seen.add(`${next.col},${next.row}`);
    order.push(next);
  }
  return order.map((tile, i) => {
    const after = order[i + 1] ?? tile;
    return { col: tile.col, row: tile.row, dc: Math.sign(after.col - tile.col), dr: Math.sign(after.row - tile.row) };
  });
}
