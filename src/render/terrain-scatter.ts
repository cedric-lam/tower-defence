import * as THREE from "three";
import type { Grid } from "../game/grid";
import { GROUND_HEIGHT, PATH_HEIGHT, SCATTER, TERRAIN, TILE_SIZE } from "./config";
import { Shape, prim } from "./geometry";
import { noise, noiseInt, noisePick } from "./terrain-noise";

/** Where one detail goes, before the meshes exist. */
interface Placement {
  readonly kind: "tuft" | "flower" | "stone" | "bush" | "tree" | "trunk" | "edge";
  /** The grass tile it belongs to, or null for the stones along the road, which never go away. */
  readonly tile: string | null;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  readonly color: number;
}

/** One instanced mesh and the original matrix of each of its instances, so one can be hidden and brought back. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  private readonly matrices: THREE.Matrix4[] = [];

  constructor(
    geometry: THREE.BufferGeometry,
    private readonly items: readonly Placement[],
    shadows: boolean,
  ) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, items.length) * 3), 3);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const colour = new THREE.Color();
    items.forEach((item, i) => {
      position.set(item.x, item.y, item.z);
      quaternion.setFromAxisAngle(up, item.yaw);
      scale.setScalar(item.scale);
      const matrix = new THREE.Matrix4().compose(position, quaternion, scale);
      this.matrices.push(matrix);
      this.mesh.setMatrixAt(i, matrix);
      this.mesh.setColorAt(i, colour.set(item.color));
    });
    this.mesh.count = items.length;
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = shadows;
    this.mesh.raycast = () => undefined;
    this.mesh.frustumCulled = false;
  }

  /** Hide or show every instance that belongs to one tile. */
  setTile(tile: string, visible: boolean): void {
    let changed = false;
    this.items.forEach((item, i) => {
      if (item.tile !== tile) return;
      this.mesh.setMatrixAt(i, visible ? this.matrices[i] : HIDDEN);
      changed = true;
    });
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * The small things on the ground: grass tufts, flowers, stones, bushes, a few trees, and the stones along the
 * edge of the road. Each kind is one instanced mesh, so the whole map costs a handful of draw calls however
 * many details there are. The details on a tile are hidden while a tower stands on it or the pointer is over it.
 */
export class TerrainScatter {
  readonly root = new THREE.Group();
  private readonly batches: Batch[] = [];
  private blocked = new Set<string>();
  private readonly tilesWithDetails = new Set<string>();

  constructor(
    grid: Grid,
    steps: readonly { col: number; row: number }[],
    private readonly worldX: (col: number) => number,
    private readonly worldZ: (row: number) => number,
  ) {
    const placements = this.plan(grid, steps);
    for (const p of placements) if (p.tile) this.tilesWithDetails.add(p.tile);

    const kinds: { kind: Placement["kind"]; geometry: THREE.BufferGeometry; shadows: boolean }[] = [
      { kind: "tuft", geometry: tuftGeometry(), shadows: false },
      { kind: "flower", geometry: flowerGeometry(), shadows: false },
      { kind: "stone", geometry: stoneGeometry(), shadows: false },
      { kind: "edge", geometry: stoneGeometry(), shadows: false },
      { kind: "bush", geometry: bushGeometry(), shadows: true },
      { kind: "tree", geometry: treeGeometry(), shadows: true },
      { kind: "trunk", geometry: trunkGeometry(), shadows: true },
    ];
    for (const { kind, geometry, shadows } of kinds) {
      const items = placements.filter((p) => p.kind === kind);
      if (items.length === 0) continue;
      const batch = new Batch(geometry, items, shadows);
      this.batches.push(batch);
      this.root.add(batch.mesh);
    }
  }

  /** Bring the hidden tiles up to date. Only tiles that changed are touched. */
  setBlocked(next: ReadonlySet<string>): void {
    for (const tile of this.blocked) {
      if (!next.has(tile)) this.apply(tile, true);
    }
    for (const tile of next) {
      if (!this.blocked.has(tile) && this.tilesWithDetails.has(tile)) this.apply(tile, false);
    }
    this.blocked = new Set(next);
  }

  private apply(tile: string, visible: boolean): void {
    for (const batch of this.batches) batch.setTile(tile, visible);
  }

  // ---- Planning ----

  private plan(grid: Grid, steps: readonly { col: number; row: number }[]): Placement[] {
    const out: Placement[] = [];
    const top = GROUND_HEIGHT;
    for (let row = 0; row < grid.rows; row++) {
      for (let col = 0; col < grid.cols; col++) {
        if (grid.tileAt(col, row) === "path") continue;
        const tile = `${col},${row}`;
        const x = this.worldX(col);
        const z = this.worldZ(row);
        const spot = (n: number, reach = 0.36): { x: number; z: number } => ({
          x: x + (noise(col, row, 100 + n) - 0.5) * 2 * reach,
          z: z + (noise(col, row, 200 + n) - 0.5) * 2 * reach,
        });
        const edge = col === 0 || row === 0 || col === grid.cols - 1 || row === grid.rows - 1;
        // Nothing tall next to the portal or the castle: it would hide them.
        const nearLandmark = [grid.start, grid.base].some((t) => Math.abs(t.col - col) <= 1 && Math.abs(t.row - row) <= 1);

        const tufts = noiseInt(SCATTER.tuftsPerTile[0], SCATTER.tuftsPerTile[1], col, row, 1);
        for (let i = 0; i < tufts; i++) {
          const p = spot(i);
          out.push({ kind: "tuft", tile, x: p.x, y: top, z: p.z, yaw: noise(col, row, 300 + i) * 6.28, scale: 0.75 + noise(col, row, 400 + i) * 0.7, color: 0xffffff });
        }
        if (noise(col, row, 2) < SCATTER.flowerChance) {
          const flowers = noiseInt(SCATTER.flowersPerTile[0], SCATTER.flowersPerTile[1], col, row, 3);
          for (let i = 0; i < flowers; i++) {
            const p = spot(10 + i);
            out.push({ kind: "flower", tile, x: p.x, y: top, z: p.z, yaw: noise(col, row, 500 + i) * 6.28, scale: 0.8 + noise(col, row, 600 + i) * 0.5, color: noisePick(TERRAIN.flowers, col, row, 700 + i) });
          }
        }
        if (noise(col, row, 4) < SCATTER.stoneChance) {
          const p = spot(20);
          out.push({ kind: "stone", tile, x: p.x, y: top + 0.012, z: p.z, yaw: noise(col, row, 800) * 6.28, scale: 0.7 + noise(col, row, 801) * 0.8, color: noisePick(TERRAIN.edgeStones, col, row, 802) });
        }
        // Bushes sit in a corner, trees in the back corner (away from the camera), so a tile stays open to click on.
        if (!nearLandmark && noise(col, row, 5) < SCATTER.bushChance) {
          const corner = noiseInt(0, 3, col, row, 6);
          const sx = corner % 2 === 0 ? -1 : 1;
          const sz = corner < 2 ? -1 : 1;
          out.push({ kind: "bush", tile, x: x + sx * 0.27, y: top, z: z + sz * 0.27, yaw: noise(col, row, 900) * 6.28, scale: 0.8 + noise(col, row, 901) * 0.5, color: noisePick(TERRAIN.bushes, col, row, 902) });
        }
        if (!nearLandmark && noise(col, row, 7) < (edge ? SCATTER.treeChanceEdge : SCATTER.treeChanceInside)) {
          const yaw = noise(col, row, 1000) * 6.28;
          const scale = 0.85 + noise(col, row, 1001) * 0.4;
          out.push({ kind: "tree", tile, x: x - 0.25, y: top, z: z - 0.25, yaw, scale, color: noisePick(TERRAIN.trees, col, row, 1002) });
          // The trunk is its own mesh, so the green tint of the leaves does not stain it.
          out.push({ kind: "trunk", tile, x: x - 0.25, y: top, z: z - 0.25, yaw, scale, color: 0xffffff });
        }
      }
    }

    // Stones along the road: on every edge of a road tile that meets grass, standing against the grass block.
    const around = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const;
    for (const step of steps) {
      for (const [dc, dr] of around) {
        const nc = step.col + dc;
        const nr = step.row + dr;
        if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows || grid.tileAt(nc, nr) === "path") continue;
        for (let i = 0; i < SCATTER.edgeStonesPerSide; i++) {
          const along = ((i + 0.5) / SCATTER.edgeStonesPerSide - 0.5) * (TILE_SIZE - 0.16) + (noise(step.col, step.row, 1100 + i + dc * 7 + dr * 13) - 0.5) * 0.08;
          const inset = TILE_SIZE / 2 - 0.05 - noise(step.col, step.row, 1200 + i + dc * 5 + dr * 11) * 0.03;
          out.push({
            kind: "edge",
            tile: null,
            x: this.worldX(step.col) + (dc !== 0 ? dc * inset : along),
            y: PATH_HEIGHT + 0.012,
            z: this.worldZ(step.row) + (dr !== 0 ? dr * inset : along),
            yaw: noise(step.col, step.row, 1300 + i) * 6.28,
            scale: 0.8 + noise(step.col, step.row, 1400 + i + dc * 3 + dr * 9) * 0.9,
            color: noisePick(TERRAIN.edgeStones, step.col, step.row, 1500 + i + dc * 17 + dr * 23),
          });
        }
      }
    }
    return out;
  }
}

// ---- The shapes. All are built once, in white-ish vertex colours that the per-instance colour tints. ----

/** Three blades of grass. */
function tuftGeometry(): THREE.BufferGeometry {
  const s = new Shape();
  const blades: [number, number, number, number][] = [
    [0, 0, 0.09, 0.0],
    [0.025, 0.012, 0.075, 0.25],
    [-0.022, 0.014, 0.065, -0.3],
  ];
  blades.forEach(([bx, bz, h, lean], i) => {
    s.add(prim.cone(0.018, h, 3), i === 0 ? 0x5fae48 : i === 1 ? 0x78c05a : 0x4f9a3d, { x: bx, y: h / 2, z: bz, rz: lean, rx: lean * 0.6 });
  });
  return s.build();
}

/** A stem with a blossom. The instance colour tints the blossom (white) and leaves the green stem mostly green. */
function flowerGeometry(): THREE.BufferGeometry {
  const s = new Shape();
  s.add(prim.cyl(0.006, 0.007, 0.085, 3), 0x55a845, { y: 0.0425 });
  s.add(prim.ico(0.026), 0xffffff, { y: 0.09, sy: 0.7 });
  s.add(prim.ico(0.012), 0xffd24a, { y: 0.099 });
  return s.build();
}

/** A flat grey stone. */
function stoneGeometry(): THREE.BufferGeometry {
  const s = new Shape();
  s.add(prim.ico(0.055), 0xffffff, { y: 0.0, sy: 0.58, sx: 1.15 });
  return s.build();
}

/** A round bush made of two lumps. */
function bushGeometry(): THREE.BufferGeometry {
  const s = new Shape();
  s.add(prim.ico(0.125), 0xffffff, { y: 0.08, sy: 0.82 });
  s.add(prim.ico(0.085), 0xd8f5c8, { x: 0.09, y: 0.055, z: 0.04, sy: 0.8 });
  s.add(prim.ico(0.07), 0xc8ecb8, { x: -0.07, y: 0.05, z: 0.07, sy: 0.8 });
  return s.build();
}

/** A little pine's leaves: three stacked cones. */
function treeGeometry(): THREE.BufferGeometry {
  const s = new Shape();
  s.add(prim.cone(0.2, 0.26, 7), 0xffffff, { y: 0.27 });
  s.add(prim.cone(0.15, 0.23, 7), 0xe6f5de, { y: 0.4 });
  s.add(prim.cone(0.1, 0.2, 7), 0xd4eec9, { y: 0.52 });
  return s.build();
}

function trunkGeometry(): THREE.BufferGeometry {
  return new Shape().add(prim.cyl(0.028, 0.04, 0.2, 5), TERRAIN.trunk, { y: 0.1 }).build();
}
