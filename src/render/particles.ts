import * as THREE from "three";

export type ParticleLayer = "solid" | "glow";

/** One particle to emit. Positions are world units, speeds are world units per second. */
export interface ParticleSpec {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Seconds it lives. */
  life: number;
  /** Size (radius) at birth and at death. Solid particles also vanish smoothly at the end. */
  size0: number;
  size1: number;
  color: number;
  /** Downward pull, world units per second squared. */
  gravity?: number;
  /** Fraction of speed lost per second. */
  drag?: number;
  /** "glow" adds light (and fades by darkening). "solid" is lit and fades by shrinking. */
  layer?: ParticleLayer;
}

const SOLID_CAPACITY = 1400;
const GLOW_CAPACITY = 2200;

const tint = new THREE.Color();

/** A pool of particles drawn as one instanced mesh. Emit when it is full and the particle is dropped. */
class ParticleLayerPool {
  readonly mesh: THREE.InstancedMesh;
  private count = 0;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private readonly rgb: Float32Array;

  constructor(
    scene: THREE.Scene,
    private readonly capacity: number,
    private readonly glow: boolean,
    renderOrder: number,
  ) {
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const material = glow
      ? new THREE.MeshBasicMaterial({
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      : new THREE.MeshLambertMaterial({ flatShading: true });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    scene.add(this.mesh);

    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity);
    this.size1 = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.rgb = new Float32Array(capacity * 3);
  }

  get active(): number {
    return this.count;
  }

  emit(spec: ParticleSpec): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.px[i] = spec.x;
    this.py[i] = spec.y;
    this.pz[i] = spec.z;
    this.vx[i] = spec.vx ?? 0;
    this.vy[i] = spec.vy ?? 0;
    this.vz[i] = spec.vz ?? 0;
    this.age[i] = 0;
    this.life[i] = Math.max(0.01, spec.life);
    this.size0[i] = spec.size0;
    this.size1[i] = spec.size1;
    this.gravity[i] = spec.gravity ?? 0;
    this.drag[i] = spec.drag ?? 0;
    tint.set(spec.color);
    this.rgb[i * 3] = tint.r;
    this.rgb[i * 3 + 1] = tint.g;
    this.rgb[i * 3 + 2] = tint.b;
  }

  clear(): void {
    this.count = 0;
    this.mesh.count = 0;
  }

  update(dt: number): void {
    const matrices = this.mesh.instanceMatrix.array as Float32Array;
    const colors = (this.mesh.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;

    let i = 0;
    while (i < this.count) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        // Replace with the last live particle and look at this slot again.
        const last = --this.count;
        if (i !== last) this.copy(last, i);
        continue;
      }
      if (dt > 0) {
        const keep = Math.max(0, 1 - this.drag[i] * dt);
        this.vx[i] *= keep;
        this.vy[i] = this.vy[i] * keep - this.gravity[i] * dt;
        this.vz[i] *= keep;
        this.px[i] += this.vx[i] * dt;
        this.py[i] += this.vy[i] * dt;
        this.pz[i] += this.vz[i] * dt;
      }

      const t = this.age[i] / this.life[i];
      let size = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      let shade = 1;
      if (this.glow) {
        shade = (1 - t) * (1 - t);
      } else if (t > 0.7) {
        size *= 1 - (t - 0.7) / 0.3; // shrink away at the end
      }

      const m = i * 16;
      matrices[m] = size;
      matrices[m + 1] = 0;
      matrices[m + 2] = 0;
      matrices[m + 3] = 0;
      matrices[m + 4] = 0;
      matrices[m + 5] = size;
      matrices[m + 6] = 0;
      matrices[m + 7] = 0;
      matrices[m + 8] = 0;
      matrices[m + 9] = 0;
      matrices[m + 10] = size;
      matrices[m + 11] = 0;
      matrices[m + 12] = this.px[i];
      matrices[m + 13] = this.py[i];
      matrices[m + 14] = this.pz[i];
      matrices[m + 15] = 1;

      colors[i * 3] = this.rgb[i * 3] * shade;
      colors[i * 3 + 1] = this.rgb[i * 3 + 1] * shade;
      colors[i * 3 + 2] = this.rgb[i * 3 + 2] * shade;
      i++;
    }

    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    (this.mesh.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  private copy(from: number, to: number): void {
    this.px[to] = this.px[from];
    this.py[to] = this.py[from];
    this.pz[to] = this.pz[from];
    this.vx[to] = this.vx[from];
    this.vy[to] = this.vy[from];
    this.vz[to] = this.vz[from];
    this.age[to] = this.age[from];
    this.life[to] = this.life[from];
    this.size0[to] = this.size0[from];
    this.size1[to] = this.size1[from];
    this.gravity[to] = this.gravity[from];
    this.drag[to] = this.drag[from];
    this.rgb[to * 3] = this.rgb[from * 3];
    this.rgb[to * 3 + 1] = this.rgb[from * 3 + 1];
    this.rgb[to * 3 + 2] = this.rgb[from * 3 + 2];
  }
}

/** All the little bits that make effects: smoke, sparks, embers, frost. Two draw calls in total. */
export class ParticleSystem {
  private readonly solid: ParticleLayerPool;
  private readonly glow: ParticleLayerPool;

  constructor(scene: THREE.Scene) {
    this.solid = new ParticleLayerPool(scene, SOLID_CAPACITY, false, 5);
    this.glow = new ParticleLayerPool(scene, GLOW_CAPACITY, true, 6);
  }

  emit(spec: ParticleSpec): void {
    // Glow is the default, since most effects are bright. Smoke and dust ask for "solid".
    (spec.layer === "solid" ? this.solid : this.glow).emit(spec);
  }

  update(dt: number): void {
    this.solid.update(dt);
    this.glow.update(dt);
  }

  clear(): void {
    this.solid.clear();
    this.glow.clear();
  }

  /** How many particles are alive right now. Used by checks. */
  get activeCount(): number {
    return this.solid.active + this.glow.active;
  }
}
