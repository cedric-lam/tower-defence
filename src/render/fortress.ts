import * as THREE from "three";
import { baseDamageStep } from "../game/base-condition";
import { BASE_MAX_HP } from "../game/config";
import type { Effects } from "./effects";
import {
  KEEP_ROOF_FALLS,
  KEEP_TOP_FALLS,
  buildFortressModel,
  clothGeometry,
  type FortressModel,
  type Spot,
} from "./fortress-model";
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
  GRAND_GROW_SECONDS,
  GRAND_TORCH_SCALE,
} from "./config";

const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const noRaycast = (): void => undefined;

type Tier = "any" | "base" | "grand";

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
  /** The step at which the wall it hangs on falls, and the banner with it. */
  readonly until: number;
  readonly grand: boolean;
}

/** Easing for the new parts rising out of the ground: a little overshoot, then settle. */
const easeOutBack = (t: number): number => {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/**
 * The base: a little stone fortress at the end of the path. After wave 10 it is upgraded into a golden
 * one with more towers. It shows how much HP is left (cracks, missing battlements, torn banners, smoke and
 * fire, collapsing towers), shakes and flashes when an enemy gets in, and glows when it is repaired. It
 * only reads the base's HP. It never changes the game.
 */
export class Fortress {
  readonly root = new THREE.Group();
  /** What shakes. The click target lives in here too, so it moves with the walls. */
  private readonly shaker = new THREE.Group();
  /** Everything the upgrade adds. It rises out of the ground when the upgrade happens. */
  private readonly grandGroup = new THREE.Group();
  /** The invisible box the pointer hits, so picking stays cheap however detailed the model is. */
  readonly proxy: THREE.Mesh;

  private readonly model: FortressModel;
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.05,
  });
  /** Gold: shiny and a little self-lit while the castle is whole, dull and dark when it is ruined. */
  private readonly goldMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.55,
    emissive: new THREE.Color(0x3a2606),
  });
  private readonly clothMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  private readonly layerMeshes: { mesh: THREE.Mesh; from: number; until: number; tier: Tier }[] = [];

  private readonly torchFlames: Flame[] = [];
  private readonly grandTorchFlames: { flame: Flame; until: number }[] = [];
  private readonly fireFlames: { flame: Flame; from: number; until: number; tier: Tier }[] = [];
  private readonly flagGroup = new THREE.Group();
  private readonly flag: FlagPiece[] = [];
  private readonly emblem: THREE.Mesh;
  private readonly banners: Banner[] = [];

  /** How many damage steps are showing. 0 is a whole base, BASE_DAMAGE_STEPS is a ruin. */
  private step = 0;
  /** True once the base has been upgraded (its maximum HP is above the starting 10). */
  private grand = false;
  /** 0 to 1: how far the upgrade's new parts have risen. */
  private grow = 1;
  private time = Math.random() * 5;
  private hitLeft = 0;
  private hitPower = 1;
  private whiteFlash = 0;
  private repairLeft = 0;
  private repairSeconds = BASE_REPAIR_SECONDS;
  private flagGust = 0;
  private readonly smokeDue: number[];
  private readonly torchDue: number[];
  private readonly grandTorchDue: number[];
  private readonly fireDue: number[];

  constructor(private readonly effects: Effects) {
    this.model = buildFortressModel();
    this.root.add(this.shaker);
    this.shaker.add(this.grandGroup);

    for (const layer of this.model.layers) {
      // Cracks, soot and rubble are too small to leave a readable shadow. Only the big layers cast one.
      const big = layer.geometry.getAttribute("position").count > 700;
      const mesh = new THREE.Mesh(layer.geometry, layer.gold ? this.goldMaterial : this.material);
      mesh.castShadow = big;
      mesh.receiveShadow = true;
      (layer.tier === "grand" ? this.grandGroup : this.shaker).add(mesh);
      this.layerMeshes.push({ mesh, from: layer.from, until: layer.until, tier: layer.tier });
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
    this.grandTorchDue = this.model.grandTorches.map(() => 0);
    this.fireDue = this.model.fire.map(() => 0);
    this.applyStep(0, true);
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
    for (const torch of this.model.grandTorches) {
      const flame = new Flame(small[0], small[1], outerMaterial, innerMaterial, 1);
      flame.group.position.set(torch.at.x, torch.at.y + 0.045, torch.at.z);
      this.grandGroup.add(flame.group);
      this.grandTorchFlames.push({ flame, until: torch.until });
    }
    for (const fire of this.model.fire) {
      const flame = new Flame(big[0], big[1], outerMaterial, innerMaterial, fire.size);
      flame.group.position.set(fire.at.x, fire.at.y, fire.at.z);
      flame.group.visible = false;
      (fire.tier === "grand" ? this.grandGroup : this.shaker).add(flame.group);
      this.fireFlames.push({ flame, from: fire.from, until: fire.until, tier: fire.tier ?? "any" });
    }
  }

  private buildFlag(): void {
    const length = 0.075;
    const height = 0.13;
    this.flagGroup.position.set(0, 0, 0);
    // The cloth runs towards the right of the screen, so its face is turned to the camera.
    this.flagGroup.rotation.y = Math.PI / 4;
    this.shaker.add(this.flagGroup);
    this.placeFlag(false);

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

  /** The flag hangs from the pole of the plain keep, or from the taller pole of the upgraded one, and is bigger there. */
  private placeFlag(grand: boolean): void {
    const mount = grand ? this.model.grandFlagMount : this.model.flagMount;
    this.flagGroup.position.set(mount.x + 0.012, mount.y - 0.07, mount.z);
    this.flagGroup.scale.setScalar(grand ? 1.45 : 1);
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
    const make = (color: number, trim: number): Record<"full" | "torn" | "rag", THREE.BufferGeometry> => ({
      full: clothGeometry("full", 0.2, 0.1, color, trim),
      torn: clothGeometry("torn", 0.2, 0.1, color, trim),
      rag: clothGeometry("rag", 0.2, 0.1, color, trim),
    });
    const plain = make(C.cloth, C.gold);
    const golden = make(C.clothGold, C.clothRoyal);
    const add = (spot: Spot, geometries: Record<"full" | "torn" | "rag", THREE.BufferGeometry>, turn: number, until: number, grand: boolean, length = 1): void => {
      const holder = new THREE.Group();
      holder.position.set(spot.x, spot.y, spot.z);
      holder.rotation.set(0, turn, 0);
      holder.scale.setScalar(length);
      const mesh = (g: THREE.BufferGeometry): THREE.Mesh => {
        const m = new THREE.Mesh(g, this.clothMaterial);
        m.rotation.z = -Math.PI / 2;
        m.raycast = noRaycast;
        holder.add(m);
        return m;
      };
      this.banners.push({ holder, full: mesh(geometries.full), torn: mesh(geometries.torn), rag: mesh(geometries.rag), phase: rand(0, 6), until, grand });
      (grand ? this.grandGroup : this.shaker).add(holder);
    };
    // The two on the gate wall hang facing into the courtyard.
    for (const spot of this.model.banners) add(spot, plain, Math.PI / 2, 99, false);
    // The golden ones hang on the outside of the south and east walls, facing the camera.
    for (const b of this.model.grandBanners) add(b.at, golden, b.face === "east" ? Math.PI / 2 : 0, b.until, true, 0.9);
  }

  // ---- State ----

  /** Show the damage that goes with this much HP and this maximum. Cheap to call every frame. */
  setHp(hp: number, maxHp: number): void {
    const grand = maxHp > BASE_MAX_HP;
    if (grand !== this.grand) {
      this.grand = grand;
      this.grow = 1; // loaded or reset into this state: no rising
      this.applyStep(this.step, true);
    }
    // The steps scale with the maximum, so the castle is whole at full HP and a ruin at 0 whether the
    // maximum is 10 or 20.
    const step = baseDamageStep(hp, maxHp, BASE_DAMAGE_STEPS);
    if (step !== this.step) this.applyStep(step, false);
  }

  private applyStep(step: number, force: boolean): void {
    if (!force && step === this.step) return;
    this.step = step;
    const grand = this.grand;
    const tierOk = (tier: Tier): boolean => tier === "any" || (tier === "grand") === grand;
    for (const { mesh, from, until, tier } of this.layerMeshes) mesh.visible = step >= from && step < until && tierOk(tier);
    for (const { flame, from, until, tier } of this.fireFlames) flame.group.visible = step >= from && step < until && tierOk(tier);
    for (const { flame, until } of this.grandTorchFlames) flame.group.visible = grand && step < until;
    this.grandGroup.visible = grand;

    // The flag hangs from the keep. On the upgraded castle it falls with the second storey, on the plain one with the keep top.
    const flagUntil = grand ? KEEP_ROOF_FALLS : KEEP_TOP_FALLS;
    this.placeFlag(grand);
    this.flag.forEach((piece, i) => {
      const kind = flagKind(i, step);
      piece.full.visible = kind === "full";
      piece.torn.visible = kind === "torn";
      piece.rag.visible = kind === "rag";
    });
    this.flagGroup.visible = step < flagUntil;
    this.emblem.visible = step < flagUntil;
    for (const banner of this.banners) {
      const kind = bannerKind(step);
      const present = step < banner.until && (!banner.grand || grand);
      banner.full.visible = present && kind === "full";
      banner.torn.visible = present && kind === "torn";
      banner.rag.visible = present && kind === "rag";
    }

    // Soot: the more damage, the darker the stone. It shows early, so even a few hits are visible.
    const soot = 1 - (1 - BASE_SOOT_MIN) * Math.pow(step / BASE_DAMAGE_STEPS, 0.75);
    this.material.color.setScalar(soot);
    this.clothMaterial.color.setScalar(0.5 + 0.5 * soot);
    // Gold: bright and glowing when whole, dull and dark when ruined.
    this.goldMaterial.color.setScalar(1 - 0.58 * Math.pow(step / BASE_DAMAGE_STEPS, 0.8));
  }

  /** Show everything at once for a moment so every shader is built before play. */
  withEveryDamageShown(draw: () => void): void {
    const before = this.step;
    const grand = this.grand;
    this.grand = true;
    this.applyStep(BASE_DAMAGE_STEPS, true);
    for (const { flame } of this.fireFlames) flame.group.visible = true;
    for (const { mesh } of this.layerMeshes) mesh.visible = true;
    draw();
    this.grand = grand;
    this.applyStep(before, true);
  }

  /** An enemy got in: shake, flash, throw stones. `count` is how many HP it cost, and a strike of lightning comes with it. */
  hit(count: number): void {
    this.hitLeft = BASE_HIT_SECONDS;
    this.hitPower = Math.min(1.7, 0.85 + 0.35 * count);
    this.flagGust = 1;
    this.whiteFlash = 1;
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
    this.repairSeconds = BASE_REPAIR_SECONDS;
    this.flagGust = 0.6;
    const at = this.worldOf({ x: 0, y: 0.05, z: 0 });
    this.effects.sparkles(at.x, at.y, at.z, 0.45, 26, 0xffd86a);
    this.effects.sparkles(at.x, at.y + 0.2, at.z, 0.35, 12, 0x9dffb0);
    this.effects.ring(at.x, at.y + 0.02, at.z, 0.85, 0xffe27a, 0.6);
  }

  /**
   * Wave 10 was cleared and the base got its upgrade: the new parts rise out of the ground in a burst of gold.
   * Call this after `setHp` has seen the new maximum.
   */
  upgraded(): void {
    this.repairLeft = BASE_REPAIR_SECONDS * 1.6;
    this.repairSeconds = BASE_REPAIR_SECONDS * 1.6;
    this.flagGust = 1;
    this.grow = 0;
    const at = this.worldOf({ x: 0, y: 0.05, z: 0 });
    this.effects.sparkles(at.x, at.y, at.z, 0.6, 60, 0xffd86a);
    this.effects.sparkles(at.x, at.y + 0.3, at.z, 0.5, 30, 0xffffff);
    this.effects.ring(at.x, at.y + 0.02, at.z, 1.2, 0xffe27a, 0.8);
    this.effects.ring(at.x, at.y + 0.03, at.z, 1.8, 0xfff4c0, 1.1);
  }

  /** Stop the shake, flash and glow at once (after a reset). */
  settle(): void {
    this.hitLeft = 0;
    this.repairLeft = 0;
    this.flagGust = 0;
    this.whiteFlash = 0;
    this.grow = 1;
    this.grandGroup.scale.set(1, 1, 1);
    this.shaker.position.set(0, 0, 0);
    this.shaker.rotation.set(0, 0, 0);
    this.material.emissive.setRGB(0, 0, 0);
    this.clothMaterial.emissive.setRGB(0, 0, 0);
  }

  /** Where the top of the castle is in the world, which is where lightning strikes. */
  get strikePoint(): { x: number; y: number; z: number } {
    const top = this.grand ? this.model.grandFlagMount.y - 0.3 : this.model.flagMount.y - 0.2;
    return this.worldOf({ x: 0.1, y: top, z: -0.05 });
  }

  private worldOf(spot: Spot): { x: number; y: number; z: number } {
    return { x: this.root.position.x + spot.x, y: this.root.position.y + spot.y, z: this.root.position.z + spot.z };
  }

  // ---- Per frame ----

  /** @param dt seconds of game time since the last frame (zero while paused). */
  update(dt: number): void {
    this.time += dt;
    this.animateGrowth(dt);
    this.animateReaction(dt);
    this.animateCloth(dt);
    const torchScale = this.grand ? GRAND_TORCH_SCALE : 1;
    for (const flame of this.torchFlames) flame.update(this.time, torchScale);
    for (const { flame, until } of this.grandTorchFlames) {
      if (this.grand && this.step < until) flame.update(this.time, torchScale);
    }
    for (const { flame, from, until, tier } of this.fireFlames) {
      if (this.step < from || this.step >= until || !(tier === "any" || (tier === "grand") === this.grand)) continue;
      flame.update(this.time, 0.8 + 0.1 * (this.step - from));
    }
    if (dt > 0) this.emitAmbient(dt);
  }

  private animateGrowth(dt: number): void {
    if (this.grow >= 1) {
      if (this.grandGroup.scale.y !== 1) this.grandGroup.scale.set(1, 1, 1);
      return;
    }
    this.grow = Math.min(1, this.grow + dt / GRAND_GROW_SECONDS);
    const k = Math.max(0.02, easeOutBack(this.grow));
    // They rise from the ground, and widen a little as they do.
    this.grandGroup.scale.set(0.6 + 0.4 * Math.min(1, k), k, 0.6 + 0.4 * Math.min(1, k));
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
      gold = Math.sin(Math.PI * (1 - this.repairLeft / this.repairSeconds)) * 0.22;
    }
    // The lightning lights the whole castle white for an instant.
    let white = 0;
    if (this.whiteFlash > 0) {
      white = this.whiteFlash * 0.85;
      this.whiteFlash = Math.max(0, this.whiteFlash - dt / 0.16);
    }
    // Burning inside: a flickering warm glow in the stones once the fires have started.
    let ember = 0;
    if (this.step >= BASE_EMBER_FROM) {
      const level = (this.step - BASE_EMBER_FROM + 1) / (BASE_DAMAGE_STEPS - BASE_EMBER_FROM + 1);
      ember = level * (0.06 + 0.03 * Math.sin(this.time * 9) + 0.02 * Math.sin(this.time * 23));
    }
    this.material.emissive.setRGB(
      red + gold * 0.9 + ember + white,
      red * 0.1 + gold * 0.75 + ember * 0.35 + white,
      red * 0.06 + gold * 0.3 + white,
    );
    this.clothMaterial.emissive.copy(this.material.emissive);
    // The gold keeps a faint glow of its own while the castle is whole, and flares with the lightning.
    const shine = Math.max(0, 1 - this.step / 6) * (0.16 + 0.03 * Math.sin(this.time * 2.4));
    this.goldMaterial.emissive.setRGB(0.9 * shine + white * 0.8 + gold, 0.62 * shine + white * 0.8 + gold * 0.8, 0.1 * shine + white * 0.7);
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
    const torch = (spot: Spot, bright: boolean): void => {
      const at = this.worldOf(spot);
      p.emit({
        x: at.x + rand(-0.008, 0.008),
        y: at.y + 0.05,
        z: at.z + rand(-0.008, 0.008),
        vy: rand(0.12, 0.3),
        life: rand(0.22, 0.4),
        size0: bright ? 0.09 : 0.06,
        size1: bright ? 0.17 : 0.11,
        color: bright ? 0xa8581a : 0x7a3a12,
        drag: 1,
      });
      if (Math.random() < (bright ? 0.4 : 0.25)) {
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
    };

    this.model.torches.forEach((spot, i) => {
      this.torchDue[i] += dt * (this.grand ? 11 : 8);
      while (this.torchDue[i] >= 1) {
        this.torchDue[i] -= 1;
        torch(spot, this.grand);
      }
    });
    this.model.grandTorches.forEach((t, i) => {
      if (!this.grand || this.step >= t.until) return;
      this.grandTorchDue[i] += dt * 11;
      while (this.grandTorchDue[i] >= 1) {
        this.grandTorchDue[i] -= 1;
        torch(t.at, true);
      }
    });

    const tierOk = (tier: Tier | undefined): boolean => tier === undefined || tier === "any" || (tier === "grand") === this.grand;
    this.model.smoke.forEach((smoke, i) => {
      if (this.step < smoke.from || this.step >= smoke.until || this.step < BASE_SMOKE_FROM || !tierOk(smoke.tier)) return;
      const level = this.step - smoke.from;
      this.smokeDue[i] += dt * Math.min(6, (smoke.heavy ? 2.6 : 1.2) + level * 0.9);
      while (this.smokeDue[i] >= 1) {
        this.smokeDue[i] -= 1;
        const at = this.worldOf(smoke.at);
        const dark = this.step >= 6 || smoke.heavy;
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
      if (this.step < fire.from || this.step >= fire.until || !tierOk(fire.tier)) return;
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
  // The outer pieces go first. The one next to the pole is the last to go.
  const limits = [
    [5, 7],
    [3, 5, 7],
    [2, 3, 4],
  ][piece];
  if (step < limits[0]) return "full";
  if (step < limits[1]) return "torn";
  if (limits[2] === undefined) return "rag";
  return step < limits[2] ? "rag" : "none";
}

function bannerKind(step: number): "full" | "torn" | "rag" | "none" {
  if (step < 3) return "full";
  if (step < 5) return "torn";
  if (step < 7) return "rag";
  return "none";
}
