import * as THREE from "three";
import type { TowerTypeId } from "../game/towers";
import { COLORS, RANGE_DISC_ALL_OPACITY, RANGE_RING_ALL_OPACITY } from "./config";

/** What the overlay needs to know about a tower. */
export interface OverlayTower {
  readonly id: number;
  readonly type: TowerTypeId;
  readonly col: number;
  readonly row: number;
  /** Range in grid units, at the tower's current level. */
  readonly range: number;
}

interface RangeView {
  readonly ring: THREE.Mesh;
  readonly disc: THREE.Mesh;
}

/**
 * Draws every tower's range at once: a thin ring and a faint disc in the tower's own colour.
 * Discs add up where ranges overlap, so thin spots (blind spots) stand out.
 */
export class RangeOverlay {
  private readonly ringGeometry = new THREE.RingGeometry(0.97, 1, 64);
  private readonly discGeometry = new THREE.CircleGeometry(1, 64);
  private readonly views = new Map<number, RangeView>();
  private readonly ringMaterials: Record<TowerTypeId, THREE.MeshBasicMaterial>;
  private readonly discMaterials: Record<TowerTypeId, THREE.MeshBasicMaterial>;

  constructor(private readonly scene: THREE.Scene) {
    const colors: Record<TowerTypeId, number> = {
      arrow: COLORS.rangeArrow,
      ice: COLORS.rangeIce,
      cannon: COLORS.rangeCannon,
    };
    const make = (opacity: number): Record<TowerTypeId, THREE.MeshBasicMaterial> => {
      const entries = (Object.keys(colors) as TowerTypeId[]).map((type) => [
        type,
        new THREE.MeshBasicMaterial({ color: colors[type], transparent: true, opacity, depthWrite: false, toneMapped: false }),
      ]);
      return Object.fromEntries(entries) as Record<TowerTypeId, THREE.MeshBasicMaterial>;
    };
    this.ringMaterials = make(RANGE_RING_ALL_OPACITY);
    this.discMaterials = make(RANGE_DISC_ALL_OPACITY);
  }

  /**
   * Show or hide the overlay and bring it up to date with the towers. `place` turns a tile into
   * world x and z. Rings of towers that were sold are removed.
   */
  update(
    show: boolean,
    towers: readonly OverlayTower[],
    place: (col: number, row: number) => { x: number; z: number },
    height: number,
  ): void {
    if (!show) {
      for (const id of [...this.views.keys()]) this.remove(id);
      return;
    }

    const live = new Set<number>();
    for (const tower of towers) {
      live.add(tower.id);
      let view = this.views.get(tower.id);
      if (!view) {
        view = this.create(tower.type);
        this.views.set(tower.id, view);
      }
      const { x, z } = place(tower.col, tower.row);
      for (const mesh of [view.ring, view.disc]) {
        mesh.position.set(x, height, z);
        mesh.scale.set(tower.range, tower.range, 1);
      }
    }
    for (const id of [...this.views.keys()]) {
      if (!live.has(id)) this.remove(id);
    }
  }

  private create(type: TowerTypeId): RangeView {
    const ring = new THREE.Mesh(this.ringGeometry, this.ringMaterials[type]);
    const disc = new THREE.Mesh(this.discGeometry, this.discMaterials[type]);
    ring.rotation.x = -Math.PI / 2;
    disc.rotation.x = -Math.PI / 2;
    ring.renderOrder = 8;
    disc.renderOrder = 7;
    this.scene.add(disc, ring);
    return { ring, disc };
  }

  private remove(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    this.scene.remove(view.ring, view.disc);
    this.views.delete(id);
  }
}
