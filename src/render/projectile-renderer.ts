import * as THREE from "three";
import type { Projectile } from "../game/game";
import type { TowerTypeId } from "../game/towers";
import { PATH_HEIGHT, PROJECTILE_HEIGHT } from "./config";
import type { Effects } from "./effects";
import { Shape, prim } from "./geometry";

interface View {
  readonly object: THREE.Object3D;
  readonly type: TowerTypeId;
  /** Last world position, to find which way it is flying and to lay a trail between frames. */
  x: number;
  z: number;
  /** Where it was heading and how big a splash it makes, for the impact when it disappears. */
  target: { x: number; y: number };
  splash: number;
  spin: number;
  /** Distance flown since the last trail puff. */
  trailGap: number;
}

const litMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.6,
  metalness: 0.3,
});

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

/** A tower firing, as the renderer noticed it. Used to catch shots that land before they are ever drawn. */
export interface FireEvent {
  readonly type: TowerTypeId;
  readonly col: number;
  readonly row: number;
  /** Where its target stood, in grid units, or null if it had none. */
  readonly aim: { readonly x: number; readonly y: number } | null;
  /** Splash radius of the shot, for cannons. */
  readonly splash: number;
}

/** How far from its tower a new shot can first be seen: the fastest shot times the longest frame. */
const FIRST_SIGHTING_REACH = 3;

/** Draws shots in flight, lays smoke and sparkle trails behind them, and makes the impact where they land. */
export class ProjectileRenderer {
  private readonly views = new Map<number, View>();
  private readonly boltGeometry: THREE.BufferGeometry;
  private readonly shardGeometry = new THREE.OctahedronGeometry(0.1, 0);
  private readonly shardMaterial = new THREE.MeshBasicMaterial({ color: 0xcaf7ff, toneMapped: false });
  private readonly ballGeometry = new THREE.IcosahedronGeometry(0.14, 1);
  private readonly ballMaterial = new THREE.MeshStandardMaterial({
    color: 0x2b2d33,
    flatShading: true,
    roughness: 0.4,
    metalness: 0.7,
  });

  constructor(
    private readonly scene: THREE.Scene,
    private readonly effects: Effects,
    private readonly place: (col: number, row: number) => { x: number; z: number },
  ) {
    this.boltGeometry = new Shape()
      .add(prim.cyl(0.013, 0.013, 0.3, 4), 0xcaa46a, { rz: Math.PI / 2 })
      .add(prim.cone(0.035, 0.1, 4), 0xdfe6ee, { x: 0.19, rz: -Math.PI / 2 })
      .add(prim.box(0.06, 0.012, 0.055), 0xfff3b0, { x: -0.14 })
      .add(prim.box(0.06, 0.055, 0.012), 0xfff3b0, { x: -0.14 })
      .build();
  }

  private create(projectile: Projectile): THREE.Object3D {
    if (projectile.type === "arrow") {
      const mesh = new THREE.Mesh(this.boltGeometry, litMaterial);
      mesh.castShadow = true;
      return mesh;
    }
    if (projectile.type === "ice") {
      const group = new THREE.Group();
      const shard = new THREE.Mesh(this.shardGeometry, this.shardMaterial);
      shard.scale.set(1.9, 0.85, 0.85);
      group.add(shard);
      return group;
    }
    const ball = new THREE.Mesh(this.ballGeometry, this.ballMaterial);
    ball.castShadow = true;
    return ball;
  }

  /** One of each shot, in view, so the renderer builds their shaders in advance. Returns them to be removed. */
  warmUp(): THREE.Object3D[] {
    const objects: THREE.Object3D[] = [];
    for (const type of ["arrow", "ice", "cannon"] as const) {
      const object = this.create({ type } as Projectile);
      object.position.set(this.place(3, 3).x, PROJECTILE_HEIGHT, this.place(3, 3).z);
      this.scene.add(object);
      objects.push(object);
    }
    return objects;
  }

  update(projectiles: readonly Projectile[], dt: number, reset: boolean, fires: readonly FireEvent[]): void {
    if (reset) this.clear();
    if (!reset) this.catchInstantShots(projectiles, fires);

    const live = new Set<number>();
    for (const projectile of projectiles) {
      live.add(projectile.id);
      const { x, z } = this.place(projectile.position.x, projectile.position.y);
      let view = this.views.get(projectile.id);
      if (!view) {
        const object = this.create(projectile);
        object.position.set(x, PROJECTILE_HEIGHT, z);
        this.scene.add(object);
        view = {
          object,
          type: projectile.type,
          x,
          z,
          target: { x: projectile.targetPosition.x, y: projectile.targetPosition.y },
          splash: projectile.stats.splashRadius ?? 0,
          spin: rand(0, 6),
          trailGap: 0,
        };
        this.views.set(projectile.id, view);
      }
      view.target.x = projectile.targetPosition.x;
      view.target.y = projectile.targetPosition.y;

      const dx = x - view.x;
      const dz = z - view.z;
      const moved = Math.hypot(dx, dz);
      if (moved > 1e-5) view.object.rotation.y = Math.atan2(-dz, dx);
      view.object.position.set(x, PROJECTILE_HEIGHT, z);
      view.spin += dt * (view.type === "cannon" ? 9 : 14);
      if (view.type !== "arrow") view.object.rotation.x = view.spin;

      this.trail(view, x, z, moved);
      view.x = x;
      view.z = z;
    }

    for (const [id, view] of this.views) {
      if (live.has(id)) continue;
      this.scene.remove(view.object);
      this.views.delete(id);
      if (!reset) this.impact(view);
    }
  }

  clear(): void {
    for (const view of this.views.values()) this.scene.remove(view.object);
    this.views.clear();
  }

  /**
   * A fast shot over a short distance can be fired and land inside one frame, so it never appears in
   * the list of shots in flight. Every shot comes from a tower firing, so any fire event with no new
   * shot beside its tower is such a shot: play its impact at once, where the target was standing.
   */
  private catchInstantShots(projectiles: readonly Projectile[], fires: readonly FireEvent[]): void {
    if (fires.length === 0) return;
    const fresh = projectiles.filter((p) => !this.views.has(p.id));
    const taken = new Set<number>();
    for (const fire of fires) {
      let best: Projectile | null = null;
      let bestDistance = FIRST_SIGHTING_REACH;
      for (const p of fresh) {
        if (p.type !== fire.type || taken.has(p.id)) continue;
        const d = Math.hypot(p.position.x - fire.col, p.position.y - fire.row);
        if (d <= bestDistance) {
          best = p;
          bestDistance = d;
        }
      }
      if (best) {
        taken.add(best.id);
        continue;
      }
      if (fire.aim) this.impact({ type: fire.type, target: fire.aim, splash: fire.splash });
    }
  }

  /** Drop puffs along the stretch just flown, so the trail is unbroken whatever the frame rate. */
  private trail(view: View, x: number, z: number, moved: number): void {
    const spacing = view.type === "cannon" ? 0.14 : view.type === "ice" ? 0.09 : 0.1;
    view.trailGap += moved;
    let guard = 0;
    while (view.trailGap >= spacing && guard++ < 8) {
      view.trailGap -= spacing;
      const back = moved > 0 ? view.trailGap / moved : 0; // how far back along this frame's path
      const px = x - (x - view.x) * back;
      const pz = z - (z - view.z) * back;
      const p = this.effects.particles;
      if (view.type === "arrow") {
        p.emit({ x: px, y: PROJECTILE_HEIGHT, z: pz, life: 0.2, size0: 0.028, size1: 0.004, color: 0xfff1b0 });
      } else if (view.type === "ice") {
        p.emit({ x: px + rand(-0.02, 0.02), y: PROJECTILE_HEIGHT + rand(-0.02, 0.02), z: pz + rand(-0.02, 0.02), life: 0.42, size0: 0.05, size1: 0.01, color: 0x9be8ff });
        if (Math.random() < 0.4) {
          p.emit({ x: px, y: PROJECTILE_HEIGHT, z: pz, vy: rand(0.1, 0.4), life: 0.5, size0: 0.025, size1: 0.005, color: 0xffffff });
        }
      } else {
        p.emit({ layer: "solid", x: px, y: PROJECTILE_HEIGHT, z: pz, vy: rand(0.05, 0.25), life: rand(0.5, 0.75), size0: 0.05, size1: rand(0.13, 0.19), color: 0x6c7077, drag: 1 });
        if (Math.random() < 0.55) {
          p.emit({ x: px, y: PROJECTILE_HEIGHT, z: pz, life: 0.18, size0: 0.035, size1: 0.006, color: 0xff9a3a });
        }
      }
    }
  }

  /** Where the shot came down: a puff of sparks, a burst of frost, or a full explosion. */
  private impact(view: { type: TowerTypeId; target: { x: number; y: number }; splash: number }): void {
    const { x, z } = this.place(view.target.x, view.target.y);
    const y = PATH_HEIGHT + 0.3;
    if (view.type === "cannon") this.effects.explosion(x, PATH_HEIGHT, z, Math.max(0.8, view.splash));
    else if (view.type === "ice") this.effects.frostBurst(x, y, z);
    else this.effects.sparks(x, y, z);
  }
}
