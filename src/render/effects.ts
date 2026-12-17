import * as THREE from "three";
import type { ParticleSystem } from "./particles";

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

/** A pool of flat glowing rings that expand and fade: shockwaves and frost rings. */
class RingPool {
  private readonly rings: {
    mesh: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    age: number;
    life: number;
    radius: number;
    color: THREE.Color;
  }[] = [];

  constructor(scene: THREE.Scene, size: number) {
    const geometry = new THREE.RingGeometry(0.82, 1, 28);
    geometry.rotateX(-Math.PI / 2);
    for (let i = 0; i < size; i++) {
      const material = new THREE.MeshBasicMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.renderOrder = 7;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.rings.push({ mesh, material, age: 0, life: 1, radius: 1, color: new THREE.Color() });
    }
  }

  spawn(x: number, y: number, z: number, radius: number, color: number, life: number): void {
    const ring = this.rings.find((r) => !r.mesh.visible);
    if (!ring) return;
    ring.mesh.visible = true;
    ring.mesh.position.set(x, y, z);
    ring.age = 0;
    ring.life = life;
    ring.radius = radius;
    ring.color.set(color);
  }

  update(dt: number): void {
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.age += dt;
      const t = ring.age / ring.life;
      if (t >= 1) {
        ring.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - t) * (1 - t);
      const size = Math.max(0.01, ring.radius * ease);
      ring.mesh.scale.set(size, 1, size);
      ring.material.color.copy(ring.color).multiplyScalar((1 - t) * (1 - t));
    }
  }

  clear(): void {
    for (const ring of this.rings) ring.mesh.visible = false;
  }
}

/** Ready-made effects. Everything here is just particles and rings with tuned numbers. */
export class Effects {
  private readonly rings: RingPool;

  constructor(
    scene: THREE.Scene,
    readonly particles: ParticleSystem,
  ) {
    this.rings = new RingPool(scene, 14);
  }

  update(dt: number): void {
    this.rings.update(dt);
  }

  clear(): void {
    this.rings.clear();
  }

  /** A flat ring that grows and fades on the ground. */
  ring(x: number, y: number, z: number, radius: number, color: number, life: number): void {
    this.rings.spawn(x, y, z, radius, color, life);
  }

  /** Stone chunks and dust thrown out of a wall that was hit. */
  debris(x: number, y: number, z: number, count: number, spread: number): void {
    const p = this.particles;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(0.4, 1.3) * spread;
      p.emit({
        layer: "solid",
        x: x + Math.cos(a) * 0.08,
        y: y + rand(0, 0.12),
        z: z + Math.sin(a) * 0.08,
        vx: Math.cos(a) * speed,
        vy: rand(0.8, 2.0),
        vz: Math.sin(a) * speed,
        life: rand(0.45, 0.8),
        size0: rand(0.03, 0.06),
        size1: 0.025,
        color: i % 3 === 0 ? 0x6c727d : i % 3 === 1 ? 0x9ba1ab : 0x4d4a47,
        gravity: 8,
      });
    }
    for (let i = 0; i < Math.ceil(count / 2); i++) {
      const a = rand(0, Math.PI * 2);
      p.emit({
        layer: "solid",
        x,
        y: y + rand(0, 0.1),
        z,
        vx: Math.cos(a) * rand(0.2, 0.8) * spread,
        vy: rand(0.3, 0.9),
        vz: Math.sin(a) * rand(0.2, 0.8) * spread,
        life: rand(0.7, 1.2),
        size0: 0.07,
        size1: rand(0.2, 0.3),
        color: 0x8d8a85,
        drag: 1.6,
      });
    }
  }

  /** Little lights drifting up around something that was just mended. */
  sparkles(x: number, y: number, z: number, radius: number, count: number, color: number): void {
    const p = this.particles;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.2, 1) * radius;
      p.emit({
        x: x + Math.cos(a) * r,
        y: y + rand(0, 0.3),
        z: z + Math.sin(a) * r,
        vx: rand(-0.05, 0.05),
        vy: rand(0.35, 0.9),
        vz: rand(-0.05, 0.05),
        life: rand(0.7, 1.2),
        size0: rand(0.025, 0.045),
        size1: 0.008,
        color: i % 2 ? color : 0xffffff,
        drag: 0.4,
      });
    }
  }

  /** Lightning hitting the castle: a white flash, flying sparks, a ring of light and a puff of smoke. `power` 2 is the Titan's. */
  strikeBurst(x: number, y: number, z: number, power: number): void {
    const p = this.particles;
    p.emit({ x, y, z, life: 0.16, size0: 0.25 * power, size1: 0.8 * power, color: 0xdbe8ff });
    p.emit({ x, y, z, life: 0.28, size0: 0.12 * power, size1: 0.45 * power, color: 0x7aa6ff });
    for (let i = 0; i < 18 * power; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(1.2, 3.2) * (0.8 + 0.3 * power);
      p.emit({
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vy: rand(0.6, 2.8),
        vz: Math.sin(a) * speed,
        life: rand(0.25, 0.6),
        size0: rand(0.025, 0.05),
        size1: 0.008,
        color: i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xfff0a0 : 0x9fc4ff,
        gravity: 5,
        drag: 0.8,
      });
    }
    for (let i = 0; i < 4 * power; i++) {
      const a = rand(0, Math.PI * 2);
      p.emit({
        layer: "solid",
        x,
        y: y - 0.1,
        z,
        vx: Math.cos(a) * rand(0.2, 0.6),
        vy: rand(0.4, 1),
        vz: Math.sin(a) * rand(0.2, 0.6),
        life: rand(0.8, 1.3),
        size0: 0.07,
        size1: rand(0.2, 0.32),
        color: 0x55565c,
        drag: 1.3,
      });
    }
    this.rings.spawn(x, y - 0.5, z, 0.9 * power, 0xa9c8ff, 0.4);
  }

  /** Cannon shot leaving the barrel: a bright burst, hot sparks and a few puffs of smoke. */
  muzzleBlast(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    const p = this.particles;
    p.emit({ x, y, z, life: 0.12, size0: 0.2, size1: 0.34, color: 0xffd27a });
    for (let i = 0; i < 9; i++) {
      const spread = rand(-0.55, 0.55);
      const speed = rand(1.6, 3.4);
      const c = Math.cos(spread);
      const s = Math.sin(spread);
      p.emit({
        x,
        y,
        z,
        vx: (dirX * c - dirZ * s) * speed,
        vy: rand(-0.1, 0.7),
        vz: (dirX * s + dirZ * c) * speed,
        life: rand(0.18, 0.34),
        size0: 0.045,
        size1: 0.01,
        color: i % 2 ? 0xffb43a : 0xfff0b0,
        drag: 2.2,
      });
    }
    for (let i = 0; i < 6; i++) {
      p.emit({
        layer: "solid",
        x: x + dirX * rand(0, 0.12),
        y: y + rand(0, 0.06),
        z: z + dirZ * rand(0, 0.12),
        vx: dirX * rand(0.2, 0.9) + rand(-0.15, 0.15),
        vy: rand(0.35, 0.85),
        vz: dirZ * rand(0.2, 0.9) + rand(-0.15, 0.15),
        life: rand(0.8, 1.3),
        size0: 0.05,
        size1: rand(0.2, 0.3),
        color: i % 2 ? 0x8a8f96 : 0xb4b9bf,
        drag: 1.2,
      });
    }
  }

  /** Cannon shell landing: fireball, flying embers, rising smoke and a shockwave the size of the splash. */
  explosion(x: number, y: number, z: number, radius: number): void {
    const p = this.particles;
    p.emit({ x, y: y + 0.1, z, life: 0.28, size0: radius * 0.25, size1: radius * 0.75, color: 0xff8a2a });
    p.emit({ x, y: y + 0.12, z, life: 0.18, size0: radius * 0.18, size1: radius * 0.5, color: 0xfff1c0 });
    for (let i = 0; i < 16; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(1.2, 3.4) * (0.6 + radius * 0.5);
      p.emit({
        x,
        y: y + 0.1,
        z,
        vx: Math.cos(a) * speed,
        vy: rand(1.2, 3.2),
        vz: Math.sin(a) * speed,
        life: rand(0.35, 0.7),
        size0: rand(0.04, 0.075),
        size1: 0.012,
        color: i % 3 === 0 ? 0xffe07a : 0xff7a1f,
        gravity: 6,
        drag: 0.8,
      });
    }
    for (let i = 0; i < 9; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0, radius * 0.5);
      p.emit({
        layer: "solid",
        x: x + Math.cos(a) * r,
        y: y + 0.1,
        z: z + Math.sin(a) * r,
        vx: Math.cos(a) * rand(0.1, 0.5),
        vy: rand(0.5, 1.2),
        vz: Math.sin(a) * rand(0.1, 0.5),
        life: rand(0.7, 1.2),
        size0: 0.08,
        size1: rand(0.28, 0.42),
        color: i % 2 ? 0x4b4e54 : 0x6e7279,
        drag: 1.4,
      });
    }
    // Chunks of dirt thrown out of the crater.
    for (let i = 0; i < 6; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(0.8, 2.0);
      p.emit({
        layer: "solid",
        x,
        y: y + 0.05,
        z,
        vx: Math.cos(a) * speed,
        vy: rand(1.5, 2.8),
        vz: Math.sin(a) * speed,
        life: rand(0.5, 0.8),
        size0: rand(0.04, 0.07),
        size1: 0.03,
        color: 0x6b5236,
        gravity: 9,
      });
    }
    this.rings.spawn(x, y + 0.04, z, radius * 1.05, 0xffb25a, 0.4);
  }

  /** Ice shard hitting an enemy: a burst of frost, shards and a small ring. */
  frostBurst(x: number, y: number, z: number, scale = 1): void {
    const p = this.particles;
    p.emit({ x, y, z, life: 0.2, size0: 0.1 * scale, size1: 0.26 * scale, color: 0xbff4ff });
    for (let i = 0; i < 12; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(0.8, 2.2) * scale;
      p.emit({
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vy: rand(0.3, 1.5),
        vz: Math.sin(a) * speed,
        life: rand(0.3, 0.55),
        size0: rand(0.03, 0.06) * scale,
        size1: 0.01,
        color: i % 2 ? 0xe8fbff : 0x7fdcff,
        drag: 2,
        gravity: 1.5,
      });
    }
    for (let i = 0; i < 4; i++) {
      const a = rand(0, Math.PI * 2);
      p.emit({
        layer: "solid",
        x,
        y,
        z,
        vx: Math.cos(a) * rand(0.5, 1.4),
        vy: rand(0.8, 1.8),
        vz: Math.sin(a) * rand(0.5, 1.4),
        life: rand(0.35, 0.55),
        size0: rand(0.03, 0.05) * scale,
        size1: 0.02,
        color: 0xa9e6ff,
        gravity: 7,
      });
    }
    this.rings.spawn(x, y - 0.25, z, 0.38 * scale, 0x7fdcff, 0.32);
  }

  /** Arrow bolt landing. */
  sparks(x: number, y: number, z: number): void {
    const p = this.particles;
    for (let i = 0; i < 6; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(0.6, 1.7);
      p.emit({
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vy: rand(0.4, 1.4),
        vz: Math.sin(a) * speed,
        life: rand(0.14, 0.28),
        size0: 0.035,
        size1: 0.008,
        color: i % 2 ? 0xfff3b0 : 0xffd15c,
        gravity: 4,
        drag: 1.5,
      });
    }
  }

  /** An enemy falling apart: dust in its own colours plus grey. */
  dust(x: number, y: number, z: number, color: number, scale: number): void {
    const p = this.particles;
    for (let i = 0; i < 9; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(0.2, 0.9) * scale;
      p.emit({
        layer: "solid",
        x: x + Math.cos(a) * 0.1 * scale,
        y: y + rand(0.05, 0.4) * scale,
        z: z + Math.sin(a) * 0.1 * scale,
        vx: Math.cos(a) * speed,
        vy: rand(0.25, 1.0) * scale,
        vz: Math.sin(a) * speed,
        life: rand(0.5, 0.9),
        size0: rand(0.05, 0.08) * scale,
        size1: rand(0.14, 0.22) * scale,
        color: i % 3 === 0 ? color : i % 3 === 1 ? 0x9a9488 : 0x6f6a60,
        drag: 2.2,
      });
    }
    for (let i = 0; i < 5; i++) {
      const a = rand(0, Math.PI * 2);
      p.emit({
        x,
        y: y + 0.2 * scale,
        z,
        vx: Math.cos(a) * rand(0.3, 1.1) * scale,
        vy: rand(0.6, 1.6) * scale,
        vz: Math.sin(a) * rand(0.3, 1.1) * scale,
        life: rand(0.3, 0.55),
        size0: 0.03 * scale,
        size1: 0.008,
        color: 0xfff1c9,
        gravity: 3,
        drag: 1.2,
      });
    }
  }

  /** Frost bursting out of an ice tower when it attacks. */
  frostPuff(x: number, y: number, z: number): void {
    const p = this.particles;
    p.emit({ x, y, z, life: 0.22, size0: 0.12, size1: 0.3, color: 0x9ceaff });
    for (let i = 0; i < 12; i++) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(0.5, 1.5);
      p.emit({
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vy: rand(0.5, 1.7),
        vz: Math.sin(a) * speed,
        life: rand(0.4, 0.8),
        size0: rand(0.03, 0.06),
        size1: 0.01,
        color: i % 2 ? 0xffffff : 0x8fe3ff,
        drag: 1.4,
        gravity: -0.2,
      });
    }
  }

  /** Dust kicked up when a cannon sits back on its carriage, and a spark of a bow string snapping. */
  puff(x: number, y: number, z: number, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      this.particles.emit({
        layer: "solid",
        x,
        y,
        z,
        vx: Math.cos(a) * rand(0.1, 0.4),
        vy: rand(0.1, 0.4),
        vz: Math.sin(a) * rand(0.1, 0.4),
        life: rand(0.4, 0.7),
        size0: 0.03,
        size1: rand(0.08, 0.13),
        color,
        drag: 2,
      });
    }
  }
}
