import * as THREE from "three";
import type { Effects } from "./effects";

/** Where a bolt ends. */
export interface StrikePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const UNIT_X = new THREE.Vector3(1, 0, 0);
const direction = new THREE.Vector3();
const middle = new THREE.Vector3();
const orientation = new THREE.Quaternion();

/** A strike can't start again before this many seconds have passed, so a run of leaks does not strobe. */
const MIN_GAP = 0.7;
/** The screen flash is weaker if the last one was less than this long ago. */
const FLASH_GAP = 1.3;

/**
 * A bolt of lightning from the sky onto the castle, drawn as a jagged chain of thin glowing boxes with a few forks.
 * It lasts about a third of a second and flickers once. A bigger one (for the Titan) is taller, thicker and
 * longer, with more forks and a harder flash. The flash is returned as a number for the renderer to add to
 * the exposure, so the whole picture lights up for an instant. It is only for show.
 */
export class Lightning {
  readonly root = new THREE.Group();
  private readonly pieces: { core: THREE.Mesh; glow: THREE.Mesh }[] = [];
  private readonly coreMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, depthWrite: false });
  private readonly glowMaterial = new THREE.MeshBasicMaterial({
    color: 0x8fb8ff,
    toneMapped: false,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private time = 0;
  private lastStrike = -10;
  private lastFlash = -10;
  private age = 99;
  private life = 0;
  private power = 1;
  private flashScale = 1;
  private used = 0;

  constructor(scene: THREE.Scene) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 28; i++) {
      const core = new THREE.Mesh(box, this.coreMaterial);
      const glow = new THREE.Mesh(box, this.glowMaterial);
      for (const mesh of [core, glow]) {
        mesh.visible = false;
        mesh.castShadow = false;
        mesh.raycast = () => undefined;
        mesh.renderOrder = 9;
        mesh.frustumCulled = false;
        this.root.add(mesh);
      }
      this.pieces.push({ core, glow });
    }
    scene.add(this.root);
  }

  /** Whether a bolt is on screen. */
  get active(): boolean {
    return this.age < this.life;
  }

  /** Extra exposure for the flash: 0 when nothing is happening. */
  get flash(): number {
    if (!this.active) return 0;
    return this.intensity() * this.flashScale * (this.power > 1 ? 1 : 0.7);
  }

  /**
   * Strike `target` from a high point. Returns false when a bolt is already on its way or one has just ended.
   * `power` is 1 for a normal hit and 2 for the Titan.
   */
  strike(target: StrikePoint, power: number, effects: Effects): boolean {
    if (this.time - this.lastStrike < MIN_GAP && !(power > this.power && this.active)) return false;
    this.lastStrike = this.time;
    this.power = power;
    this.age = 0;
    this.life = power > 1 ? 0.62 : 0.36;
    this.flashScale = this.time - this.lastFlash < FLASH_GAP ? 0.3 : 1;
    this.lastFlash = this.time;
    this.build(target, power);
    effects.strikeBurst(target.x, target.y, target.z, power);
    return true;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.age >= this.life) return;
    this.age += dt;
    if (this.age >= this.life) {
      this.hideAll();
      return;
    }
    const level = this.intensity();
    this.coreMaterial.opacity = Math.min(1, level * 1.2);
    this.glowMaterial.opacity = 0.55 * level;
    // Nothing is lit between the two flashes.
    const lit = level > 0.04;
    for (let i = 0; i < this.used; i++) {
      this.pieces[i].core.visible = lit;
      this.pieces[i].glow.visible = lit;
    }
  }

  /** Show every piece for one draw, so its shaders are built before the first real strike. */
  withEverythingShown(draw: () => void): void {
    for (const { core, glow } of this.pieces) {
      core.visible = true;
      glow.visible = true;
      core.position.set(0, 0.6, 0);
      glow.position.set(0, 0.6, 0);
      core.scale.set(0.01, 0.01, 0.01);
      glow.scale.set(0.01, 0.01, 0.01);
    }
    draw();
    this.hideAll();
  }

  // ---- Shape and timing ----

  /** 1 at the first flash, a dark gap, a second flash, then it fades away. A big bolt flashes a third time. */
  private intensity(): number {
    const t = this.age;
    const big = this.power > 1;
    if (t < 0.07) return 1;
    if (t < 0.11) return 0.02;
    if (t < 0.2) return 0.9;
    if (big && t < 0.27) return 0.03;
    if (big && t < 0.34) return 0.85;
    const fadeStart = big ? 0.34 : 0.2;
    return Math.max(0, 0.9 * Math.pow(1 - (t - fadeStart) / (this.life - fadeStart), 2));
  }

  private build(target: StrikePoint, power: number): void {
    const top = target.y + (power > 1 ? 4.2 : 3.4);
    const side = Math.random() < 0.5 ? -1 : 1;
    const start = new THREE.Vector3(target.x + side * (0.35 + Math.random() * 0.3), top, target.z - 0.3 - Math.random() * 0.3);
    const end = new THREE.Vector3(target.x, target.y, target.z);
    const points = this.zigzag(start, end, 10, 0.26);
    let n = 0;
    const width = power > 1 ? 0.07 : 0.04;
    n = this.chain(points, n, width);
    // Forks leave from two places on the way down.
    const forks = power > 1 ? [3, 5, 7] : [4, 6];
    for (const index of forks) {
      if (n + 3 > this.pieces.length) break;
      const from = points[index];
      const to = new THREE.Vector3(
        from.x + (Math.random() - 0.5) * 0.9,
        from.y - (0.5 + Math.random() * 0.6),
        from.z + (Math.random() - 0.5) * 0.9,
      );
      n = this.chain(this.zigzag(from, to, 3, 0.1), n, width * 0.55);
    }
    this.used = n;
    for (let i = n; i < this.pieces.length; i++) {
      this.pieces[i].core.visible = false;
      this.pieces[i].glow.visible = false;
    }
    this.coreMaterial.opacity = 1;
    this.glowMaterial.opacity = 0.55;
  }

  private zigzag(from: THREE.Vector3, to: THREE.Vector3, steps: number, amount: number): THREE.Vector3[] {
    const points = [from.clone()];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const p = from.clone().lerp(to, t);
      const spread = amount * (1 - t * 0.7);
      p.x += (Math.random() - 0.5) * 2 * spread;
      p.z += (Math.random() - 0.5) * 2 * spread;
      points.push(p);
    }
    points.push(to.clone());
    return points;
  }

  /** Lay one piece of box between each pair of points, starting at piece `first`. Returns the next free piece. */
  private chain(points: readonly THREE.Vector3[], first: number, width: number): number {
    let n = first;
    for (let i = 0; i + 1 < points.length && n < this.pieces.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      direction.subVectors(b, a);
      const length = direction.length();
      direction.normalize();
      middle.addVectors(a, b).multiplyScalar(0.5);
      orientation.setFromUnitVectors(UNIT_X, direction);
      const { core, glow } = this.pieces[n++];
      core.position.copy(middle);
      core.quaternion.copy(orientation);
      core.scale.set(length * 1.05, width, width);
      glow.position.copy(middle);
      glow.quaternion.copy(orientation);
      glow.scale.set(length * 1.05, width * 4.2, width * 4.2);
      core.visible = true;
      glow.visible = true;
    }
    return n;
  }

  private hideAll(): void {
    for (const { core, glow } of this.pieces) {
      core.visible = false;
      glow.visible = false;
    }
  }
}
