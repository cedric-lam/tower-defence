import * as THREE from "three";
import type { Effects } from "./effects";
import { Shape, prim } from "./geometry";
import { PORTAL_COLORS as C, PORTAL_FLARE_SECONDS, PORTAL_SWIRL_SPEED } from "./config";

const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const noRaycast = (): void => undefined;

/** The portal stands this far west of the tile centre, facing east, so enemies step out of it onto the path. */
const PORTAL_X = -0.2;
const RING_RADIUS = 0.34;
const RING_CENTER_Y = 0.46;

/**
 * Where the enemies come from: a dark stone gate with a swirling void inside, a summoning circle on
 * the ground in front of it and a little mist. It glows brighter for a moment each time an enemy
 * appears. Tile space: the origin is the centre of the start tile at path level.
 */
export class Portal {
  readonly root = new THREE.Group();
  readonly proxy: THREE.Mesh;

  private readonly runeMaterial = new THREE.MeshBasicMaterial({ color: C.rune, toneMapped: false });
  private readonly swirls: { mesh: THREE.Mesh; speed: number; material: THREE.MeshBasicMaterial; base: number }[] = [];
  private readonly halos: { material: THREE.MeshBasicMaterial; base: number }[] = [];
  private readonly circles: { mesh: THREE.Mesh; speed: number; material: THREE.MeshBasicMaterial; base: number }[] = [];
  private readonly flareGroup = new THREE.Group();
  private time = Math.random() * 5;
  private flare = 0;
  private lastRing = -1;
  private mistDue = 0;
  private moteDue = 0;

  constructor(private readonly effects: Effects) {
    this.buildStone();
    this.buildVoid();
    this.buildGround();
    this.root.add(this.flareGroup);

    this.proxy = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.5, 0.97), new THREE.MeshBasicMaterial());
    this.proxy.position.y = 0.25;
    this.proxy.visible = false;
    this.root.add(this.proxy);
    this.root.traverse((object) => {
      if (object !== this.proxy && (object as THREE.Mesh).isMesh) object.raycast = noRaycast;
    });
  }

  private buildStone(): void {
    const s = new Shape();
    // Slab and feet.
    s.add(prim.box(0.34, 0.05, 0.92), C.slab, { x: PORTAL_X, y: 0.025 });
    s.add(prim.box(0.38, 0.03, 0.96), C.stone, { x: PORTAL_X, y: 0.015 });
    for (const sz of [-1, 1]) {
      s.add(prim.box(0.22, 0.1, 0.2), C.stoneLight, { x: PORTAL_X, y: 0.1, z: sz * 0.26 });
      s.add(prim.box(0.1, 0.045, 0.22), C.slab, { x: PORTAL_X + 0.17, y: 0.0225, z: sz * 0.26 });
    }
    // The ring is twelve blocks around the circle, alternating dark and lighter stone.
    const blocks = 12;
    const arc = ((Math.PI * 2) / blocks) * RING_RADIUS;
    for (let i = 0; i < blocks; i++) {
      const theta = (i / blocks) * Math.PI * 2 + Math.PI / blocks;
      s.add(prim.box(0.15, 0.1, arc * 1.12), i % 2 ? C.stone : C.stoneLight, {
        x: PORTAL_X,
        y: RING_CENTER_Y + Math.sin(theta) * RING_RADIUS,
        z: Math.cos(theta) * RING_RADIUS,
        rx: Math.PI / 2 - theta,
      });
    }
    // An outer lip on the front, so the ring has depth.
    for (let i = 0; i < blocks; i++) {
      const theta = (i / blocks) * Math.PI * 2 + Math.PI / blocks;
      s.add(prim.box(0.03, 0.045, arc * 1.1), C.slab, {
        x: PORTAL_X + 0.08,
        y: RING_CENTER_Y + Math.sin(theta) * (RING_RADIUS - 0.045),
        z: Math.cos(theta) * (RING_RADIUS - 0.045),
        rx: Math.PI / 2 - theta,
      });
    }
    // Two horns and a crown stone on top.
    for (const sz of [-1, 1]) {
      s.add(prim.cone(0.045, 0.26, 5), C.horn, {
        x: PORTAL_X,
        y: RING_CENTER_Y + RING_RADIUS + 0.12,
        z: sz * 0.14,
        rx: sz * 0.28,
      });
    }
    s.add(prim.box(0.14, 0.09, 0.1), C.stoneLight, { x: PORTAL_X, y: RING_CENTER_Y + RING_RADIUS + 0.045 });
    const body = new THREE.Mesh(s.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.08 }));
    body.castShadow = true;
    body.receiveShadow = true;
    this.root.add(body);

    // Glowing runes cut into the front of the ring, and a gem in the crown stone.
    const runes = new Shape();
    const white = 0xffffff;
    for (let i = 0; i < 12; i += 2) {
      const theta = (i / blocks) * Math.PI * 2 + Math.PI / blocks;
      runes.add(prim.box(0.016, 0.05, 0.016), white, {
        x: PORTAL_X + 0.082,
        y: RING_CENTER_Y + Math.sin(theta) * RING_RADIUS,
        z: Math.cos(theta) * RING_RADIUS,
        rx: Math.PI / 2 - theta,
      });
      runes.add(prim.box(0.016, 0.016, 0.04), white, {
        x: PORTAL_X + 0.082,
        y: RING_CENTER_Y + Math.sin(theta) * RING_RADIUS,
        z: Math.cos(theta) * RING_RADIUS,
        rx: Math.PI / 2 - theta,
      });
    }
    runes.add(prim.octa(0.04), white, { x: PORTAL_X + 0.06, y: RING_CENTER_Y + RING_RADIUS + 0.05, sy: 1.3 });
    const runeMesh = new THREE.Mesh(runes.build(), this.runeMaterial);
    this.root.add(runeMesh);
  }

  private buildVoid(): void {
    // Everything flat in here faces east. Each piece sits in a pivot that turns the geometry's front to +x.
    const facing = (x: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.rotation.y = Math.PI / 2;
      pivot.position.set(x, RING_CENTER_Y, 0);
      this.root.add(pivot);
      return pivot;
    };
    const glowMaterial = (color: number, opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });

    // The dark core.
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(RING_RADIUS - 0.045, 20),
      new THREE.MeshBasicMaterial({ color: C.core, toneMapped: false, side: THREE.DoubleSide }),
    );
    facing(PORTAL_X).add(core);

    // Arcs of light that turn at different speeds, which reads as a swirl.
    const arcs = [
      { inner: 0.2, outer: 0.255, start: 0, length: Math.PI * 1.3, speed: 1, color: C.swirlA, x: 0.004 },
      { inner: 0.12, outer: 0.165, start: 1.6, length: Math.PI * 1.1, speed: -1.6, color: C.swirlB, x: 0.008 },
      { inner: 0.25, outer: 0.29, start: 3.3, length: Math.PI * 0.8, speed: 0.7, color: C.swirlC, x: 0.012 },
      { inner: 0.04, outer: 0.085, start: 0.6, length: Math.PI * 1.5, speed: 2.4, color: C.swirlB, x: 0.016 },
    ];
    for (const arc of arcs) {
      const material = glowMaterial(arc.color, 0.8);
      const mesh = new THREE.Mesh(new THREE.RingGeometry(arc.inner, arc.outer, 20, 1, arc.start, arc.length), material);
      facing(PORTAL_X + arc.x).add(mesh);
      this.swirls.push({ mesh, speed: arc.speed, material, base: 0.8 });
    }

    // Stepped glow around the gate: three faint discs, each a little bigger.
    [
      { radius: 0.4, opacity: 0.12 },
      { radius: 0.5, opacity: 0.08 },
      { radius: 0.62, opacity: 0.05 },
    ].forEach((halo, i) => {
      const material = glowMaterial(C.swirlA, halo.opacity);
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(halo.radius, 24), material);
      mesh.renderOrder = 3;
      facing(PORTAL_X + 0.09 + i * 0.012).add(mesh);
      this.halos.push({ material, base: halo.opacity });
    });
  }

  private buildGround(): void {
    // A dark scorched patch where enemies step out, with two glowing rune circles on it.
    const flat = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number): THREE.Mesh => {
      geometry.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(0.02, y, 0);
      mesh.renderOrder = 2;
      this.root.add(mesh);
      return mesh;
    };
    flat(
      new THREE.CircleGeometry(0.42, 20),
      new THREE.MeshBasicMaterial({ color: 0x120a1c, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }),
      0.004,
    );
    const ringMaterial = (opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        color: C.swirlB,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
    const outer = ringMaterial(0.7);
    const inner = ringMaterial(0.55);
    const a = flat(new THREE.RingGeometry(0.36, 0.395, 18), outer, 0.007);
    const b = flat(new THREE.RingGeometry(0.2, 0.225, 6), inner, 0.008);
    this.circles.push({ mesh: a, speed: 0.25, material: outer, base: 0.7 }, { mesh: b, speed: -0.5, material: inner, base: 0.55 });
  }

  /** One or more enemies have just appeared: the gate flares and breathes out a puff of mist. */
  emerge(count: number): void {
    this.flare = PORTAL_FLARE_SECONDS;
    const x = this.root.position.x;
    const z = this.root.position.z;
    const y = this.root.position.y;
    const p = this.effects.particles;
    for (let i = 0; i < Math.min(8, 3 + count * 2); i++) {
      p.emit({
        x: x + rand(-0.2, 0.05),
        y: y + rand(0.03, 0.2),
        z: z + rand(-0.28, 0.28),
        vx: rand(0.25, 0.6),
        vy: rand(0.02, 0.14),
        vz: rand(-0.1, 0.1),
        life: rand(0.7, 1.2),
        size0: 0.07,
        size1: rand(0.2, 0.3),
        color: 0x5a2cb0,
        drag: 1.4,
      });
    }
    if (this.time - this.lastRing > 0.22) {
      this.lastRing = this.time;
      this.effects.ring(x + 0.02, y + 0.02, z, 0.5, 0x9b5cff, 0.45);
    }
  }

  /** Stop the flare at once (after a reset). */
  settle(): void {
    this.flare = 0;
  }

  /** @param dt seconds of game time since the last frame (zero while paused). */
  update(dt: number): void {
    this.time += dt;
    this.flare = Math.max(0, this.flare - dt);
    const flare = this.flare > 0 ? Math.sin((this.flare / PORTAL_FLARE_SECONDS) * Math.PI * 0.5) : 0;
    const breathe = 0.5 + 0.5 * Math.sin(this.time * 1.7);

    for (const swirl of this.swirls) {
      swirl.mesh.rotation.z += swirl.speed * PORTAL_SWIRL_SPEED * dt * (1 + flare * 2.5);
      swirl.material.opacity = Math.min(1, swirl.base * (0.8 + 0.2 * breathe) + flare * 0.5);
    }
    for (const halo of this.halos) halo.material.opacity = halo.base * (0.8 + 0.5 * breathe) * (1 + flare * 3);
    for (const circle of this.circles) {
      circle.mesh.rotation.y += circle.speed * dt;
      circle.material.opacity = Math.min(1, circle.base * (0.75 + 0.25 * breathe) + flare * 0.3);
    }
    this.runeMaterial.color.setHex(C.rune).multiplyScalar(0.6 + 0.3 * breathe + flare * 0.9);

    if (dt > 0) this.emitAmbient(dt);
  }

  private emitAmbient(dt: number): void {
    const p = this.effects.particles;
    const x = this.root.position.x;
    const y = this.root.position.y;
    const z = this.root.position.z;

    // Low mist drifting out of the gate across the path.
    this.mistDue += dt * 5;
    while (this.mistDue >= 1) {
      this.mistDue -= 1;
      p.emit({
        x: x + PORTAL_X + rand(-0.05, 0.25),
        y: y + rand(0.02, 0.14),
        z: z + rand(-0.3, 0.3),
        vx: rand(0.06, 0.16),
        vy: rand(0.01, 0.05),
        vz: rand(-0.03, 0.03),
        life: rand(1.8, 2.8),
        size0: 0.09,
        size1: rand(0.26, 0.38),
        color: C.mist,
        drag: 0.2,
      });
    }
    // A few bright motes lifting off the ring.
    this.moteDue += dt * 3;
    while (this.moteDue >= 1) {
      this.moteDue -= 1;
      const theta = rand(0, Math.PI * 2);
      p.emit({
        x: x + PORTAL_X + 0.09,
        y: y + RING_CENTER_Y + Math.sin(theta) * RING_RADIUS,
        z: z + Math.cos(theta) * RING_RADIUS,
        vx: rand(0.02, 0.08),
        vy: rand(0.15, 0.32),
        vz: rand(-0.04, 0.04),
        life: rand(0.8, 1.3),
        size0: 0.024,
        size1: 0.005,
        color: C.mote,
      });
    }
  }
}
