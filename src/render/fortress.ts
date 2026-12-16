import * as THREE from "three";
import { baseDamageStep } from "../game/base-condition";
import type { Effects } from "./effects";
import { KEEP_TOP_FALLS, buildFortressModel, clothGeometry, type FortressModel, type Spot } from "./fortress-model";
import {
  BASE_COLORS as C,
  BASE_DAMAGE_STEPS,
  BASE_EMBER_FROM,
  BASE_HIT_FLASH,
  BASE_HIT_SECONDS,
  BASE_HIT_SHAKE,
  BASE_REPAIR_SECONDS,
  BASE_SMOKE_FROM,
  BASE_SOOT_MIN,
} from "./config";

const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const noRaycast = (): void => undefined;

/** One flickering flame: a few glowing cones that wobble. */
class Flame {
  readonly group = new THREE.Group();
  private readonly cones: THREE.Mesh[] = [];
  private readonly phase = Math.random() * 10;

  constructor(
    outer: THREE.BufferGeometry,
    inner: THREE.BufferGeometry,
    outerMaterial: THREE.Material,
    innerMaterial: THREE.Material,
    private readonly scale: number,
  ) {
    const a = new THREE.Mesh(outer, outerMaterial);
    const b = new THREE.Mesh(inner, innerMaterial);
    b.position.y = -0.008 * scale;
    for (const cone of [a, b]) {
      cone.raycast = noRaycast;
      cone.castShadow = false;
      this.group.add(cone);
      this.cones.push(cone);
    }
  }

  update(time: number, strength = 1): void {
    const t = time * 11 + this.phase;
    const wobble = 1 + 0.18 * Math.sin(t) + 0.1 * Math.sin(t * 2.3 + 1);
    const s = this.scale * strength;
    this.cones[0].scale.set(s * (1 + 0.1 * Math.sin(t * 1.7)), s * wobble, s * (1 + 0.1 * Math.cos(t * 1.3)));
    this.cones[1].scale.set(s * 0.9, s * (1 + 0.22 * Math.sin(t * 1.4 + 2)), s * 0.9);
    this.group.rotation.y = Math.sin(t * 0.4) * 0.5;
  }
}

/** The cloth hanging from the flag pole, in three jointed pieces so it ripples. */
interface FlagPiece {
  readonly pivot: THREE.Group;
  readonly full: THREE.Mesh;
  readonly torn: THREE.Mesh;
  readonly rag: THREE.Mesh;
}

interface Banner {
  readonly full: THREE.Mesh;
  readonly torn: THREE.Mesh;
  readonly rag: THREE.Mesh;
  readonly holder: THREE.Group;
  readonly phase: number;
}

/**
 * The base: a little stone fortress at the end of the path. It shows how much HP is left (cracks,
 * missing battlements, torn banners, smoke and fire), shakes and flashes when an enemy gets in, and
 * glows when it is repaired. It only reads the base's HP. It never changes the game.
 */
export class Fortress {
  readonly root = new THREE.Group();
  /** What shakes. The click target lives in here too, so it moves with the walls. */
  private readonly shaker = new THREE.Group();
  /** The invisible box the pointer hits, so picking stays cheap however detailed the model is. */
  readonly proxy: THREE.Mesh;

  private readonly model: FortressModel;
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.05,
  });
  private readonly clothMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  private readonly layerMeshes: { mesh: THREE.Mesh; from: number; until: number }[] = [];

  private readonly torchFlames: Flame[] = [];
  private readonly fireFlames: { flame: Flame; from: number; until: number }[] = [];
  private readonly flagGroup = new THREE.Group();
  private readonly flag: FlagPiece[] = [];
  private readonly emblem: THREE.Mesh;
  private readonly banners: Banner[] = [];

  /** How many damage steps are showing. 0 is a whole base, BASE_DAMAGE_STEPS is a ruin. */
  private step = 0;
  private time = Math.random() * 5;
  private hitLeft = 0;
  private hitPower = 1;
  private repairLeft = 0;
  private flagGust = 0;
  private readonly smokeDue: number[];
  private readonly torchDue: number[];
  private readonly fireDue: number[];

  constructor(private readonly effects: Effects) {
    this.model = buildFortressModel();
    this.root.add(this.shaker);

    for (const layer of this.model.layers) {
      // Cracks, soot and rubble are too small to leave a readable shadow. Only the big layers cast one.
      const big = layer.geometry.getAttribute("position").count > 700;
      const mesh = this.mesh(layer.geometry, big, true);
      this.shaker.add(mesh);
      this.layerMeshes.push({ mesh, from: layer.from, until: layer.until });
    }

    this.buildFlames();
    this.buildFlag();
    this.emblem = this.buildEmblem();
    this.buildBanners();

    this.proxy = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.9, 0.97), new THREE.MeshBasicMaterial());
    this.proxy.position.y = 0.45;
    this.proxy.visible = false;
    this.shaker.add(this.proxy);
    this.shaker.traverse((object) => {
      if (object !== this.proxy && (object as THREE.Mesh).isMesh) object.raycast = noRaycast;
    });

    this.smokeDue = this.model.smoke.map(() => 0);
    this.torchDue = this.model.torches.map(() => 0);
    this.fireDue = this.model.fire.map(() => 0);
    this.applyStep(0, true);
  }

  private mesh(geometry: THREE.BufferGeometry, cast: boolean, receive: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  }

  // ---- Construction ----

  private buildFlames(): void {
    const outerMaterial = new THREE.MeshBasicMaterial({ color: C.flame, toneMapped: false });
    const innerMaterial = new THREE.MeshBasicMaterial({ color: C.flameCore, toneMapped: false });
    const small = [new THREE.ConeGeometry(0.026, 0.075, 5), new THREE.ConeGeometry(0.014, 0.048, 5)] as const;
    const big = [new THREE.ConeGeometry(0.05, 0.15, 5), new THREE.ConeGeometry(0.03, 0.1, 5)] as const;

    for (const spot of this.model.torches) {
      const flame = new Flame(small[0], small[1], outerMaterial, innerMaterial, 1);
      flame.group.position.set(spot.x, spot.y + 0.045, spot.z);
      this.shaker.add(flame.group);
      this.torchFlames.push(flame);
    }
    for (const fire of this.model.fire) {
      const flame = new Flame(big[0], big[1], outerMaterial, innerMaterial, fire.size);
      flame.group.position.set(fire.at.x, fire.at.y, fire.at.z);
      flame.group.visible = false;
      this.shaker.add(flame.group);
      this.fireFlames.push({ flame, from: fire.from, until: fire.until });
    }
  }

  private buildFlag(): void {
    const { flagMount } = this.model;
    const length = 0.075;
    const height = 0.13;
    this.flagGroup.position.set(flagMount.x + 0.012, flagMount.y - 0.07, flagMount.z);
    // The cloth runs towards the right of the screen, so its face is turned to the camera.
    this.flagGroup.rotation.y = Math.PI / 4;
    this.shaker.add(this.flagGroup);

    const geometries = {
      full: clothGeometry("full", length, height, C.cloth, C.gold),
      torn: clothGeometry("torn", length, height, C.cloth, C.gold),
      rag: clothGeometry("rag", length, height, C.cloth, C.gold),
    };
    let parent: THREE.Object3D = this.flagGroup;
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group();
      pivot.position.x = i === 0 ? 0 : length;
      parent.add(pivot);
      const make = (g: THREE.BufferGeometry): THREE.Mesh => {
        const m = new THREE.Mesh(g, this.clothMaterial);
        m.castShadow = i === 0;
        m.raycast = noRaycast;
        pivot.add(m);
        return m;
      };
      this.flag.push({ pivot, full: make(geometries.full), torn: make(geometries.torn), rag: make(geometries.rag) });
      parent = pivot;
    }
  }

  private buildEmblem(): THREE.Mesh {
    const emblem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.02, 0),
      new THREE.MeshBasicMaterial({ color: C.gold, toneMapped: false }),
    );
    emblem.position.set(0.04, 0, 0.008);
    emblem.scale.z = 0.4;
    emblem.raycast = noRaycast;
    this.flag[0].pivot.add(emblem);
    return emblem;
  }

  private buildBanners(): void {
    const geometries = {
      full: clothGeometry("full", 0.2, 0.1, C.cloth, C.gold),
      torn: clothGeometry("torn", 0.2, 0.1, C.cloth, C.gold),
      rag: clothGeometry("rag", 0.2, 0.1, C.cloth, C.gold),
    };
    for (const spot of this.model.banners) {
      const holder = new THREE.Group();
      holder.position.set(spot.x, spot.y, spot.z);
      // The cloth hangs down from the rod and faces into the courtyard.
      holder.rotation.set(0, Math.PI / 2, 0);
      const make = (g: THREE.BufferGeometry): THREE.Mesh => {
        const m = new THREE.Mesh(g, this.clothMaterial);
        m.rotation.z = -Math.PI / 2;
        m.raycast = noRaycast;
        holder.add(m);
        return m;
      };
      this.banners.push({ holder, full: make(geometries.full), torn: make(geometries.torn), rag: make(geometries.rag), phase: rand(0, 6) });
      this.shaker.add(holder);
    }
  }

  // ---- State ----

  /** Show the damage that goes with this much HP. Cheap to call every frame. */
  setHp(hp: number, maxHp: number): void {
    // The steps scale with the maximum, so the castle is whole at full HP and a ruin at 0 whether the
    // maximum is 10 or 20.
    const step = baseDamageStep(hp, maxHp, BASE_DAMAGE_STEPS);
    if (step !== this.step) this.applyStep(step, false);
  }

  private applyStep(step: number, force: boolean): void {
    if (!force && step === this.step) return;
    this.step = step;
    for (const { mesh, from, until } of this.layerMeshes) mesh.visible = step >= from && step < until;
    for (const { flame, from, until } of this.fireFlames) flame.group.visible = step >= from && step < until;

    this.flag.forEach((piece, i) => {
      const kind = flagKind(i, step);
      piece.full.visible = kind === "full";
      piece.torn.visible = kind === "torn";
      piece.rag.visible = kind === "rag";
    });
    // Soot: the more damage, the darker the stone.
    const soot = 1 - (1 - BASE_SOOT_MIN) * (step / BASE_DAMAGE_STEPS);
    this.material.color.setScalar(soot);
    this.clothMaterial.color.setScalar(0.5 + 0.5 * soot);
    this.flagGroup.visible = step < KEEP_TOP_FALLS;
    this.emblem.visible = step < KEEP_TOP_FALLS;
    for (const banner of this.banners) {
      const kind = bannerKind(step);
      banner.full.visible = kind === "full";
      banner.torn.visible = kind === "torn";
      banner.rag.visible = kind === "rag";
    }
  }

  /** Show everything at once for a moment so every shader is built before play. */
  withEveryDamageShown(draw: () => void): void {
    const before = this.step;
    this.applyStep(BASE_DAMAGE_STEPS, false);
    for (const { flame } of this.fireFlames) flame.group.visible = true;
    for (const { mesh } of this.layerMeshes) mesh.visible = true;
    draw();
    this.applyStep(before, true);
  }

  /** An enemy got in: shake, flash, throw stones. `count` is how many came through at once. */
  hit(count: number): void {
    this.hitLeft = BASE_HIT_SECONDS;
    this.hitPower = Math.min(1.7, 0.85 + 0.35 * count);
    this.flagGust = 1;
    const at = this.worldOf({ x: -0.25, y: 0.1, z: 0 });
    this.effects.debris(at.x, at.y, at.z, 10 + count * 4, 1);
    this.effects.puff(at.x, at.y + 0.05, at.z, 0xa09a90, 6);
    this.effects.ring(at.x, at.y - 0.04, at.z, 0.75, 0xff5a3a, 0.45);
    const wall = this.worldOf({ x: 0.0, y: 0.35, z: 0.3 });
    this.effects.debris(wall.x, wall.y, wall.z, 4, 0.7);
  }

  /** The base was mended: golden sparks rise and the stones glow. */
  repaired(): void {
    this.repairLeft = BASE_REPAIR_SECONDS;
    this.flagGust = 0.6;
    const at = this.worldOf({ x: 0, y: 0.05, z: 0 });
    this.effects.sparkles(at.x, at.y, at.z, 0.45, 26, 0xffd86a);
    this.effects.sparkles(at.x, at.y + 0.2, at.z, 0.35, 12, 0x9dffb0);
    this.effects.ring(at.x, at.y + 0.02, at.z, 0.85, 0xffe27a, 0.6);
  }

  /** Wave 10 was cleared and the base got its upgrade: a bigger golden burst than a repair. */
  upgraded(): void {
    this.repairLeft = BASE_REPAIR_SECONDS * 1.6;
    this.flagGust = 1;
    const at = this.worldOf({ x: 0, y: 0.05, z: 0 });
    this.effects.sparkles(at.x, at.y, at.z, 0.55, 44, 0xffd86a);
    this.effects.sparkles(at.x, at.y + 0.3, at.z, 0.45, 22, 0xffffff);
    this.effects.ring(at.x, at.y + 0.02, at.z, 1.1, 0xffe27a, 0.8);
    this.effects.ring(at.x, at.y + 0.03, at.z, 1.6, 0xfff4c0, 1.1);
  }

  /** Stop the shake, flash and glow at once (after a reset). */
  settle(): void {
    this.hitLeft = 0;
    this.repairLeft = 0;
    this.flagGust = 0;
    this.shaker.position.set(0, 0, 0);
    this.shaker.rotation.set(0, 0, 0);
    this.material.emissive.setRGB(0, 0, 0);
    this.clothMaterial.emissive.setRGB(0, 0, 0);
  }

  private worldOf(spot: Spot): { x: number; y: number; z: number } {
    return { x: this.root.position.x + spot.x, y: this.root.position.y + spot.y, z: this.root.position.z + spot.z };
  }

  // ---- Per frame ----

  /** @param dt seconds of game time since the last frame (zero while paused). */
  update(dt: number): void {
    this.time += dt;
    this.animateReaction(dt);
    this.animateCloth(dt);
    for (const flame of this.torchFlames) flame.update(this.time);
    for (const { flame, from, until } of this.fireFlames) {
      if (this.step < from || this.step >= until) continue;
      flame.update(this.time, 0.8 + 0.1 * (this.step - from));
    }
    if (dt > 0) this.emitAmbient(dt);
  }

  private animateReaction(dt: number): void {
    let red = 0;
    let gold = 0;
    if (this.hitLeft > 0) {
      this.hitLeft = Math.max(0, this.hitLeft - dt);
      const t = this.hitLeft / BASE_HIT_SECONDS;
      const decay = t * t;
      const a = BASE_HIT_SHAKE * this.hitPower * decay;
      const w = this.time * 62;
      this.shaker.position.set(Math.sin(w) * a, Math.abs(Math.sin(w * 0.8)) * a * 0.5, Math.cos(w * 0.83) * a);
      this.shaker.rotation.set(Math.sin(w * 0.9) * a * 0.5, 0, Math.cos(w) * a * 0.6);
      red = Math.pow(t, 1.4) * BASE_HIT_FLASH * this.hitPower;
      if (this.hitLeft === 0) {
        this.shaker.position.set(0, 0, 0);
        this.shaker.rotation.set(0, 0, 0);
      }
    }
    if (this.repairLeft > 0) {
      this.repairLeft = Math.max(0, this.repairLeft - dt);
      gold = Math.sin(Math.PI * (1 - this.repairLeft / BASE_REPAIR_SECONDS)) * 0.22;
    }
    // Burning inside: a flickering warm glow in the stones once the fires have started.
    let ember = 0;
    if (this.step >= BASE_EMBER_FROM) {
      const level = (this.step - BASE_EMBER_FROM + 1) / (BASE_DAMAGE_STEPS - BASE_EMBER_FROM + 1);
      ember = level * (0.06 + 0.03 * Math.sin(this.time * 9) + 0.02 * Math.sin(this.time * 23));
    }
    this.material.emissive.setRGB(red + gold * 0.9 + ember, red * 0.1 + gold * 0.75 + ember * 0.35, red * 0.06 + gold * 0.3);
    this.clothMaterial.emissive.copy(this.material.emissive);
  }

  private animateCloth(dt: number): void {
    this.flagGust = Math.max(0, this.flagGust - dt * 1.4);
    const strength = 0.5 + this.flagGust * 0.9;
    this.flag.forEach((piece, i) => {
      piece.pivot.rotation.y = Math.sin(this.time * 3.4 - i * 1.15) * 0.34 * strength;
      piece.pivot.rotation.z = Math.sin(this.time * 2.1 - i * 0.9) * 0.06 * strength;
    });
    for (const banner of this.banners) {
      banner.holder.rotation.x = Math.sin(this.time * 1.7 + banner.phase) * 0.035 * (1 + this.flagGust * 2);
    }
  }

  /** Torch glow, embers, smoke and fire. Everything here is counted in game time, so a pause stops it. */
  private emitAmbient(dt: number): void {
    const p = this.effects.particles;

    this.model.torches.forEach((spot, i) => {
      this.torchDue[i] += dt * 8;
      while (this.torchDue[i] >= 1) {
        this.torchDue[i] -= 1;
        const at = this.worldOf(spot);
        p.emit({
          x: at.x + rand(-0.008, 0.008),
          y: at.y + 0.05,
          z: at.z + rand(-0.008, 0.008),
          vy: rand(0.12, 0.3),
          life: rand(0.22, 0.4),
          size0: 0.06,
          size1: 0.11,
          color: 0x7a3a12,
          drag: 1,
        });
        if (Math.random() < 0.25) {
          p.emit({
            x: at.x,
            y: at.y + 0.07,
            z: at.z,
            vx: rand(-0.1, 0.1),
            vy: rand(0.3, 0.7),
            vz: rand(-0.1, 0.1),
            life: rand(0.5, 0.9),
            size0: 0.014,
            size1: 0.004,
            color: 0xffb04a,
          });
        }
      }
    });

    this.model.smoke.forEach((smoke, i) => {
      if (this.step < smoke.from || this.step >= smoke.until || this.step < BASE_SMOKE_FROM) return;
      const level = this.step - smoke.from;
      this.smokeDue[i] += dt * Math.min(6, (smoke.heavy ? 2.6 : 1.2) + level * 0.9);
      while (this.smokeDue[i] >= 1) {
        this.smokeDue[i] -= 1;
        const at = this.worldOf(smoke.at);
        const dark = this.step >= 8 || smoke.heavy;
        p.emit({
          layer: "solid",
          x: at.x + rand(-0.03, 0.03),
          y: at.y,
          z: at.z + rand(-0.03, 0.03),
          vx: rand(0.02, 0.1),
          vy: rand(0.3, 0.55),
          vz: rand(-0.04, 0.04),
          life: rand(1.6, 2.5),
          size0: 0.04,
          size1: rand(0.11, smoke.heavy ? 0.22 : 0.18),
          color: dark ? 0x3a3a40 : 0x6f7076,
          drag: 0.5,
        });
      }
    });

    this.model.fire.forEach((fire, i) => {
      if (this.step < fire.from || this.step >= fire.until) return;
      this.fireDue[i] += dt * 9;
      while (this.fireDue[i] >= 1) {
        this.fireDue[i] -= 1;
        const at = this.worldOf(fire.at);
        p.emit({
          x: at.x + rand(-0.03, 0.03),
          y: at.y + 0.04,
          z: at.z + rand(-0.03, 0.03),
          vy: rand(0.3, 0.6),
          life: rand(0.3, 0.55),
          size0: 0.09 * fire.size,
          size1: 0.16 * fire.size,
          color: 0x6a2a0c,
          drag: 0.8,
        });
        if (Math.random() < 0.4) {
          p.emit({
            x: at.x,
            y: at.y + 0.08,
            z: at.z,
            vx: rand(-0.15, 0.15),
            vy: rand(0.5, 1.0),
            vz: rand(-0.15, 0.15),
            life: rand(0.7, 1.3),
            size0: 0.016,
            size1: 0.004,
            color: 0xff9a3a,
            drag: 0.3,
          });
        }
      }
    });
  }
}

function flagKind(piece: number, step: number): "full" | "torn" | "rag" | "none" {
  // The outer pieces go first. The one next to the pole is the last to go, and the pole itself snaps at
  // the step the top of the keep falls.
  if (step >= KEEP_TOP_FALLS) return "none";
  const limits = [
    [8, 9],
    [5, 7, 9],
    [2, 4, 6],
  ][piece];
  if (step < limits[0]) return "full";
  if (step < limits[1]) return "torn";
  if (limits[2] === undefined) return "rag";
  return step < limits[2] ? "rag" : "none";
}

function bannerKind(step: number): "full" | "torn" | "rag" | "none" {
  if (step < 3) return "full";
  if (step < 6) return "torn";
  if (step < 8) return "rag";
  return "none";
}
