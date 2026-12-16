import * as THREE from "three";
import { HOVER_HEIGHT, HOVER_OPACITY, RANGE_DISC_OPACITY, RANGE_RING_OPACITY, TILE_SIZE } from "./config";

export interface TileMarkerState {
  readonly x: number;
  readonly z: number;
  /** Height of the tile top in world units. */
  readonly top: number;
  /** Height at which the range ring and disc float. */
  readonly rangeHeight: number;
  /** Range in grid units, drawn as a ring and a faint disc. */
  readonly range: number;
  readonly color: number;
}

/** A highlighted tile with a range ring around it. The renderer uses one for hover and one for selection. */
export class TileMarker {
  private readonly tile: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly disc: THREE.Mesh;

  constructor(scene: THREE.Scene, renderOrder: number) {
    const material = (opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, toneMapped: false });

    this.tile = new THREE.Mesh(
      new THREE.BoxGeometry(TILE_SIZE, HOVER_HEIGHT, TILE_SIZE),
      material(HOVER_OPACITY),
    );
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64), material(RANGE_RING_OPACITY));
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 64), material(RANGE_DISC_OPACITY));
    this.ring.rotation.x = -Math.PI / 2;
    this.disc.rotation.x = -Math.PI / 2;

    for (const mesh of this.meshes()) {
      mesh.visible = false;
      mesh.renderOrder = renderOrder;
      scene.add(mesh);
    }
  }

  show(state: TileMarkerState): void {
    this.tile.position.set(state.x, state.top + HOVER_HEIGHT / 2, state.z);
    for (const mesh of [this.ring, this.disc]) {
      mesh.position.set(state.x, state.rangeHeight, state.z);
      mesh.scale.set(state.range, state.range, 1);
    }
    for (const mesh of this.meshes()) {
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(state.color);
      mesh.visible = true;
    }
  }

  hide(): void {
    for (const mesh of this.meshes()) mesh.visible = false;
  }

  private meshes(): THREE.Mesh[] {
    return [this.tile, this.ring, this.disc];
  }
}
