import * as THREE from "three";
import type { TowerTypeId } from "../game/towers";
import { BARREL_ELEVATION, BARREL_LENGTH, BARREL_PIVOT_HEIGHT, TOWER_LEVEL_SCALE_STEP } from "./config";
import type { Effects } from "./effects";
import { Shape, prim } from "./geometry";

/**
 * A tower's 3D model and its animations. The renderer decides when to call `fire()` (it notices the
 * tower's reload timer jump) and feeds `update()` game time, so everything pauses with the game.
 */
export interface TowerVisual {
  /** Positioned on the tile by the renderer. Holds the model and an invisible click target. */
  readonly root: THREE.Group;
  /** The part that turns toward targets (crossbow or cannon). Null for the ice tower. */
  readonly turret: THREE.Group | null;
  /** Height of the top of the model at the current level, in world units. */
  readonly topHeight: number;
  setLevel(level: number): void;
  fire(): void;
  update(dt: number): void;
}

// ---------------------------------------------------------------- Shared materials and helpers

const litMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.85,
  metalness: 0.06,
});
const metalMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.42,
  metalness: 0.6,
});
const crystalMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.12,
  metalness: 0.15,
  transparent: true,
  opacity: 0.82,
  emissive: 0x2a79a8,
  emissiveIntensity: 0.4,
});

const glowMaterials = new Map<number, THREE.MeshBasicMaterial>();
function glow(color: number): THREE.MeshBasicMaterial {
  let material = glowMaterials.get(color);
  if (!material) {
    material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    glowMaterials.set(color, material);
  }
  return material;
}

/** Models are identical for every tower of a type, so each shape is built once and shared. */
const geometryCache = new Map<string, THREE.BufferGeometry>();
function shared(key: string, make: () => Shape): THREE.BufferGeometry {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = make().build();
    geometryCache.set(key, geometry);
  }
  return geometry;
}

/**
 * Shadows are the most expensive thing in the scene, so only the large shapes take part: they cast
 * shadows (`cast`) and are shaded by them (`receive`). Small details such as flags, strings and rings
 * are too small to leave a readable shadow and skip both.
 */
function solid(
  geometry: THREE.BufferGeometry,
  material: THREE.Material = litMaterial,
  shadows: { cast?: boolean; receive?: boolean } = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = shadows.cast ?? false;
  mesh.receiveShadow = shadows.receive ?? false;
  return mesh;
}

const BIG = { cast: true, receive: true } as const;
const CASTS = { cast: true } as const;

function glowing(geometry: THREE.BufferGeometry, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, glow(color));
  mesh.castShadow = false;
  return mesh;
}

const noRaycast = (): void => undefined;

/** Everything except the click target ignores the mouse, so picking stays cheap however detailed the model is. */
function finish(root: THREE.Group, proxy: THREE.Mesh): void {
  root.traverse((object) => {
    if (object !== proxy && (object as THREE.Mesh).isMesh) object.raycast = noRaycast;
  });
}

function clickTarget(height: number): THREE.Mesh {
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.8, height, 0.8), new THREE.MeshBasicMaterial());
  proxy.position.y = height / 2;
  proxy.visible = false;
  return proxy;
}

const levelScale = (level: number): number => 1 + TOWER_LEVEL_SCALE_STEP * (level - 1);
const worldPosition = new THREE.Vector3();

// ---------------------------------------------------------------- Arrow tower

class ArrowTower implements TowerVisual {
  readonly root = new THREE.Group();
  readonly turret = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly recoilGroup = new THREE.Group();
  private readonly tip = new THREE.Object3D();
  private readonly bolt = new THREE.Group();
  private readonly boltGlow: THREE.Mesh;
  private readonly string: THREE.Mesh;
  private readonly flag: THREE.Group;
  private readonly flames: THREE.Mesh[] = [];
  private readonly level2 = new THREE.Group();
  private readonly level3 = new THREE.Group();
  private readonly extraLimbs: THREE.Mesh;
  private level = 1;
  private recoil = 0;
  private loaded = 1;
  private time = Math.random() * 10;

  constructor(private readonly effects: Effects) {
    const wood = 0x9a7048;
    const woodDark = 0x5e3f22;
    const stone = 0x8a8f98;
    const stoneDark = 0x6b707a;
    const tileA = 0xa8472f;
    const tileB = 0x8a3a28;
    const steel = 0xaab3be;
    const gold = 0xe0b44c;
    const red = 0xc43b3b;
    const turn = Math.PI / 4;

    // ---- Level 1: stone footing, wooden body, stepped tile roof, platform with rails.
    const body = shared("arrow-body", () => {
      const s = new Shape()
        .add(prim.box(0.64, 0.08, 0.64), stone, { y: 0.04 })
        .add(prim.cyl(0.3, 0.36, 0.4, 4), wood, { y: 0.28, ry: turn })
        .add(prim.cyl(0.352, 0.352, 0.03, 4), woodDark, { y: 0.16, ry: turn })
        .add(prim.cyl(0.318, 0.318, 0.03, 4), woodDark, { y: 0.38, ry: turn })
        .add(prim.cyl(0.3, 0.5, 0.05, 4), tileA, { y: 0.505, ry: turn }) // roof rows
        .add(prim.cyl(0.22, 0.4, 0.05, 4), tileB, { y: 0.555, ry: turn })
        .add(prim.cyl(0.12, 0.3, 0.05, 4), tileA, { y: 0.605, ry: turn })
        .add(prim.cone(0.2, 0.09, 4), tileB, { y: 0.67, ry: turn })
        .add(prim.cyl(0.22, 0.26, 0.28, 4), wood, { y: 0.76, ry: turn }) // upper tower
        .add(prim.cyl(0.34, 0.34, 0.04, 4), woodDark, { y: 0.92, ry: turn }) // platform
        .add(prim.box(0.06, 0.08, 0.06), woodDark, { y: 0.98 }); // crossbow mount
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          s.add(prim.box(0.12, 0.1, 0.12), stoneDark, { x: sx * 0.26, y: 0.13, z: sz * 0.26 });
          s.add(prim.box(0.035, 0.12, 0.035), woodDark, { x: sx * 0.21, y: 0.99, z: sz * 0.21 });
        }
      }
      for (const sz of [-1, 1]) s.add(prim.box(0.42, 0.02, 0.02), woodDark, { y: 1.03, z: sz * 0.21 });
      for (const sx of [-1, 1]) s.add(prim.box(0.02, 0.02, 0.42), woodDark, { x: sx * 0.21, y: 1.03 });
      return s;
    });
    this.model.add(solid(body, litMaterial, BIG));

    // ---- Level 2: iron bands, shields on the rails, a banner, a second pair of bow limbs.
    const iron = shared("arrow-l2", () => {
      const s = new Shape()
        .add(prim.cyl(0.352, 0.352, 0.025, 4), steel, { y: 0.2, ry: turn })
        .add(prim.cyl(0.328, 0.328, 0.025, 4), steel, { y: 0.34, ry: turn })
        .add(prim.cyl(0.255, 0.255, 0.02, 4), steel, { y: 0.84, ry: turn });
      for (const sz of [-1, 1]) {
        s.add(prim.box(0.24, 0.13, 0.02), steel, { y: 0.99, z: sz * 0.225 });
        s.add(prim.box(0.19, 0.09, 0.025), red, { y: 0.99, z: sz * 0.228 });
      }
      for (const sx of [-1, 1]) {
        s.add(prim.box(0.02, 0.13, 0.24), steel, { x: sx * 0.225, y: 0.99 });
        s.add(prim.box(0.025, 0.09, 0.19), red, { x: sx * 0.228, y: 0.99 });
      }
      s.add(prim.box(0.02, 0.34, 0.02), woodDark, { x: 0.21, y: 1.2, z: -0.21 }); // banner pole
      return s;
    });
    this.level2.add(solid(iron));
    this.flag = new THREE.Group();
    this.flag.position.set(0.21, 1.3, -0.21);
    const flagCloth = solid(shared("arrow-flag", () => new Shape().add(prim.box(0.2, 0.11, 0.012), red, { x: 0.1 }).add(prim.box(0.05, 0.05, 0.016), gold, { x: 0.07 })));
    this.flag.add(flagCloth);
    this.level2.add(this.flag);

    // ---- Level 3: gold trim, a bigger footing, and torches.
    const trim = shared("arrow-l3", () => {
      const s = new Shape()
        .add(prim.cyl(0.505, 0.505, 0.014, 4), gold, { y: 0.484, ry: turn })
        .add(prim.cyl(0.345, 0.345, 0.014, 4), gold, { y: 0.9, ry: turn })
        .add(prim.cyl(0.2, 0.2, 0.012, 4), gold, { y: 0.7, ry: turn })
        .add(prim.box(0.74, 0.05, 0.74), stoneDark, { y: 0.025, sy: 0.6 })
        .add(prim.sphere(0.045), gold, { y: 0.745 });
      for (const sx of [-1, 1]) {
        s.add(prim.box(0.03, 0.2, 0.03), woodDark, { x: sx * 0.21, y: 1.04, z: sx * 0.21 }); // torch posts
        s.add(prim.cyl(0.04, 0.025, 0.05, 5), steel, { x: sx * 0.21, y: 1.16, z: sx * 0.21 });
      }
      return s;
    });
    this.level3.add(solid(trim));
    for (const sx of [-1, 1]) {
      const flame = glowing(new THREE.ConeGeometry(0.045, 0.12, 5), 0xff8a2a);
      flame.position.set(sx * 0.21, 1.24, sx * 0.21);
      this.flames.push(flame);
      this.level3.add(flame);
    }
    this.level2.visible = false;
    this.level3.visible = false;
    this.model.add(this.level2, this.level3);

    // ---- The crossbow, turning on the platform and sliding back when it shoots.
    this.turret.position.set(0, 1.03, 0);
    this.turret.add(this.recoilGroup);
    const stock = shared("arrow-stock", () =>
      new Shape()
        .add(prim.box(0.34, 0.045, 0.05), woodDark)
        .add(prim.box(0.08, 0.075, 0.06), woodDark, { x: -0.17 })
        .add(prim.box(0.06, 0.05, 0.055), wood, { x: -0.04, y: -0.045 })
        .add(prim.box(0.05, 0.05, 0.1), woodDark, { x: 0.15 })
        .add(prim.box(0.02, 0.07, 0.07), steel, { x: 0.18 }),
    );
    this.recoilGroup.add(solid(stock, litMaterial, CASTS));
    const limbs = shared("arrow-limbs", () => {
      const s = new Shape();
      for (const side of [-1, 1]) {
        s.add(prim.box(0.035, 0.04, 0.17), 0x4a3320, { x: 0.12, z: side * 0.115, ry: -side * 0.45 });
        s.add(prim.box(0.03, 0.045, 0.03), steel, { x: 0.083, z: side * 0.19 });
      }
      return s;
    });
    this.recoilGroup.add(solid(limbs, litMaterial, CASTS));
    this.extraLimbs = solid(limbs);
    this.extraLimbs.position.y = 0.055;
    this.extraLimbs.scale.set(0.9, 1, 1);
    this.extraLimbs.visible = false;
    this.recoilGroup.add(this.extraLimbs);

    this.string = solid(shared("arrow-string", () => new Shape().add(prim.box(0.012, 0.012, 0.38), 0xe8e0c8)));
    this.recoilGroup.add(this.string);

    this.bolt.add(
      solid(shared("arrow-bolt", () =>
        new Shape()
          .add(prim.cyl(0.011, 0.011, 0.3, 4), 0xcaa46a, { rz: Math.PI / 2 })
          .add(prim.cone(0.032, 0.09, 4), steel, { x: 0.19, rz: -Math.PI / 2 })
          .add(prim.box(0.06, 0.012, 0.05), 0xe8e0c8, { x: -0.14 })
          .add(prim.box(0.06, 0.05, 0.012), 0xe8e0c8, { x: -0.14 }),
      )),
    );
    this.boltGlow = glowing(new THREE.IcosahedronGeometry(0.035, 0), 0xff8a2a);
    this.boltGlow.position.x = 0.23;
    this.boltGlow.visible = false;
    this.bolt.add(this.boltGlow);
    this.bolt.position.y = 0.04;
    this.recoilGroup.add(this.bolt);

    this.tip.position.set(0.22, 0.04, 0);
    this.recoilGroup.add(this.tip);

    this.model.add(this.turret);
    this.root.add(this.model);
    const proxy = clickTarget(1.2);
    this.root.add(proxy);
    finish(this.root, proxy);
    this.setLevel(1);
  }

  get topHeight(): number {
    return (this.level >= 2 ? 1.34 : 1.12) * levelScale(this.level);
  }

  setLevel(level: number): void {
    this.level = level;
    this.model.scale.setScalar(levelScale(level));
    this.level2.visible = level >= 2;
    this.level3.visible = level >= 3;
    this.extraLimbs.visible = level >= 2;
    this.boltGlow.visible = level >= 3;
  }

  fire(): void {
    this.recoil = 1;
    this.loaded = 0;
    this.bolt.visible = false;
    this.root.updateWorldMatrix(true, true);
    this.tip.getWorldPosition(worldPosition);
    this.effects.sparks(worldPosition.x, worldPosition.y, worldPosition.z);
  }

  update(dt: number): void {
    this.time += dt;
    this.recoil = Math.max(0, this.recoil - dt / 0.22);
    this.loaded = Math.min(1, this.loaded + dt / 0.3);

    // The whole crossbow kicks back and up, then settles.
    const kick = this.recoil * this.recoil;
    this.recoilGroup.position.x = -0.085 * kick;
    this.recoilGroup.rotation.z = 0.14 * kick;

    // The string snaps forward, then is drawn back for the next bolt.
    const snap = this.loaded < 0.12 ? 0.083 : 0.083 - (0.083 + 0.02) * smooth((this.loaded - 0.12) / 0.88);
    const shiver = this.recoil > 0 ? Math.sin(this.time * 90) * 0.012 * this.recoil : 0;
    this.string.position.x = snap + shiver;
    this.bolt.visible = this.loaded > 0.55;

    if (this.level >= 2) this.flag.rotation.y = Math.sin(this.time * 3) * 0.25;
    if (this.level >= 3) {
      this.flames.forEach((flame, i) => {
        const flicker = 1 + Math.sin(this.time * 14 + i * 2) * 0.18 + Math.sin(this.time * 23 + i) * 0.1;
        flame.scale.set(1 / flicker, flicker, 1 / flicker);
      });
    }
  }
}

// ---------------------------------------------------------------- Cannon tower

class CannonTower implements TowerVisual {
  readonly root = new THREE.Group();
  readonly turret = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly recoilGroup = new THREE.Group();
  private readonly muzzle = new THREE.Object3D();
  private readonly flash = new THREE.Group();
  private readonly level2 = new THREE.Group();
  private readonly level3 = new THREE.Group();
  private readonly extraRings: THREE.Mesh;
  private readonly goldRings: THREE.Mesh;
  private readonly muzzleGlow: THREE.Mesh;
  private readonly flames: THREE.Mesh[] = [];
  private readonly cracks: THREE.Mesh;
  private level = 1;
  private recoil = 0;
  private flashTime = 0;
  private time = Math.random() * 10;

  constructor(private readonly effects: Effects) {
    const stone = 0x8f949c;
    const stoneDark = 0x6d727b;
    const stoneLight = 0xa9aeb6;
    const wood = 0x7a5a3a;
    const iron = 0x2b2f36;
    const ironLight = 0x4a4f58;
    const gold = 0xe0b44c;
    const red = 0xc43b3b;
    const eighth = Math.PI / 4;

    // ---- Level 1: a round stone keep with buttresses and a crenellated rim.
    const keep = shared("cannon-keep", () => {
      const s = new Shape()
        .add(prim.cyl(0.36, 0.4, 0.36, 8), stone, { y: 0.18 })
        .add(prim.cyl(0.405, 0.405, 0.03, 8), stoneDark, { y: 0.07 })
        .add(prim.cyl(0.385, 0.385, 0.03, 8), stoneDark, { y: 0.26 })
        .add(prim.cyl(0.4, 0.38, 0.04, 8), stoneDark, { y: 0.38 })
        .add(prim.cyl(0.3, 0.3, 0.02, 8), 0x454a52, { y: 0.4 });
      for (let k = 0; k < 8; k++) {
        const a = k * eighth + eighth / 2;
        s.add(prim.box(0.07, 0.3, 0.07), stoneLight, { x: Math.cos(a) * 0.395, y: 0.17, z: Math.sin(a) * 0.395, ry: -a });
        s.add(prim.box(0.1, 0.1, 0.13), stoneLight, { x: Math.cos(a - eighth / 2) * 0.35, y: 0.46, z: Math.sin(a - eighth / 2) * 0.35, ry: -(a - eighth / 2) });
      }
      return s;
    });
    this.model.add(solid(keep, litMaterial, BIG));

    // ---- The gun: a carriage, and an iron barrel that slides back when it fires.
    this.turret.position.set(0, BARREL_PIVOT_HEIGHT, 0);
    const carriage = shared("cannon-carriage", () =>
      new Shape()
        .add(prim.cyl(0.2, 0.22, 0.05, 8), wood, { y: -0.04 })
        .add(prim.box(0.34, 0.075, 0.04), wood, { z: 0.1, y: 0.0 })
        .add(prim.box(0.34, 0.075, 0.04), wood, { z: -0.1, y: 0.0 })
        .add(prim.box(0.045, 0.05, 0.3), ironLight, { y: 0.07 }),
    );
    this.turret.add(solid(carriage, litMaterial, CASTS));
    this.turret.add(this.recoilGroup);

    // Barrel built along +y, then laid along +x and raised a little.
    const barrelGeometry = shared("cannon-barrel", () =>
      new Shape()
        .add(prim.cyl(0.1, 0.135, BARREL_LENGTH, 8), iron, { y: BARREL_LENGTH / 2 })
        .add(prim.cyl(0.15, 0.15, 0.04, 8), ironLight, { y: 0.12 })
        .add(prim.cyl(0.14, 0.14, 0.04, 8), ironLight, { y: 0.3 })
        .add(prim.cyl(0.13, 0.115, 0.06, 8), 0x14161a, { y: BARREL_LENGTH - 0.02 })
        .add(prim.sphere(0.14, 6, 4), iron, { y: -0.01 })
        .add(prim.sphere(0.045, 5, 3), ironLight, { y: -0.15 })
        .add(prim.box(0.045, 0.05, 0.4), ironLight, { y: 0.2 }), // trunnions
    );
    const barrel = solid(barrelGeometry, metalMaterial, CASTS);
    barrel.rotation.z = BARREL_ELEVATION - Math.PI / 2;
    this.recoilGroup.add(barrel);

    this.muzzle.position.set(0, BARREL_LENGTH + 0.02, 0);
    barrel.add(this.muzzle);
    const flashOuter = glowing(new THREE.IcosahedronGeometry(0.2, 0), 0xffa83a);
    const flashInner = glowing(new THREE.IcosahedronGeometry(0.11, 0), 0xfff4cc);
    this.flash.add(flashOuter, flashInner);
    this.flash.visible = false;
    this.muzzle.add(this.flash);

    // ---- Level 2: iron hoop, a thicker barrel with extra rings, banners on the rim.
    const hoop = shared("cannon-l2", () => {
      const s = new Shape().add(prim.cyl(0.418, 0.418, 0.045, 8), ironLight, { y: 0.17 });
      for (const k of [1, 5]) {
        const a = k * eighth;
        s.add(prim.box(0.018, 0.3, 0.018), wood, { x: Math.cos(a) * 0.34, y: 0.66, z: Math.sin(a) * 0.34 });
      }
      return s;
    });
    this.level2.add(solid(hoop));
    for (const k of [1, 5]) {
      const a = k * eighth;
      const cloth = solid(shared("cannon-flag", () => new Shape().add(prim.box(0.15, 0.1, 0.012), red, { x: 0.075 }).add(prim.box(0.04, 0.04, 0.016), gold, { x: 0.06 })));
      cloth.position.set(Math.cos(a) * 0.34, 0.73, Math.sin(a) * 0.34);
      cloth.rotation.y = -a + Math.PI / 2;
      this.level2.add(cloth);
    }
    this.extraRings = solid(
      shared("cannon-rings2", () => new Shape().add(prim.cyl(0.165, 0.165, 0.035, 8), ironLight, { y: 0.21 }).add(prim.cyl(0.125, 0.125, 0.03, 8), ironLight, { y: 0.44 })),
      metalMaterial,
    );
    this.extraRings.rotation.z = BARREL_ELEVATION - Math.PI / 2;
    this.recoilGroup.add(this.extraRings);

    // ---- Level 3: gold bands, a glowing muzzle, lava cracks in the stone and two braziers.
    this.goldRings = solid(
      shared("cannon-gold", () => new Shape().add(prim.cyl(0.152, 0.152, 0.025, 8), gold, { y: 0.07 }).add(prim.cyl(0.142, 0.142, 0.025, 8), gold, { y: 0.35 }).add(prim.cyl(0.12, 0.12, 0.025, 8), gold, { y: 0.5 })),
      metalMaterial,
    );
    this.goldRings.rotation.z = BARREL_ELEVATION - Math.PI / 2;
    this.recoilGroup.add(this.goldRings);
    this.muzzleGlow = glowing(new THREE.TorusGeometry(0.11, 0.018, 4, 10), 0xff7a2a);
    this.muzzleGlow.rotation.x = Math.PI / 2;
    this.muzzleGlow.position.y = 0;
    this.muzzle.add(this.muzzleGlow);
    this.cracks = new THREE.Mesh(
      shared("cannon-cracks", () => {
        const s = new Shape();
        for (const k of [0, 2, 4, 6]) {
          const a = k * eighth + eighth / 2;
          s.add(prim.box(0.012, 0.22, 0.05), 0xff6a1f, { x: Math.cos(a) * 0.386, y: 0.16, z: Math.sin(a) * 0.386, ry: -a });
        }
        return s;
      }),
      new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    );
    this.level3.add(this.cracks);
    for (const k of [3, 7]) {
      const a = k * eighth;
      const bowl = solid(shared("cannon-brazier", () => new Shape().add(prim.cyl(0.05, 0.03, 0.06, 6), ironLight).add(prim.box(0.02, 0.08, 0.02), ironLight, { y: -0.06 })));
      bowl.position.set(Math.cos(a) * 0.34, 0.6, Math.sin(a) * 0.34);
      this.level3.add(bowl);
      const flame = glowing(new THREE.ConeGeometry(0.045, 0.13, 5), 0xff8a2a);
      flame.position.set(Math.cos(a) * 0.34, 0.69, Math.sin(a) * 0.34);
      this.flames.push(flame);
      this.level3.add(flame);
    }
    this.level2.visible = false;
    this.level3.visible = false;
    this.model.add(this.level2, this.level3);

    this.model.add(this.turret);
    this.root.add(this.model);
    const proxy = clickTarget(0.8);
    this.root.add(proxy);
    finish(this.root, proxy);
    this.setLevel(1);
  }

  get topHeight(): number {
    return (this.level >= 3 ? 0.78 : this.level >= 2 ? 0.74 : 0.58) * levelScale(this.level);
  }

  setLevel(level: number): void {
    this.level = level;
    this.model.scale.setScalar(levelScale(level));
    this.level2.visible = level >= 2;
    this.level3.visible = level >= 3;
    this.extraRings.visible = level >= 2;
    this.goldRings.visible = level >= 3;
    this.muzzleGlow.visible = level >= 3;
  }

  fire(): void {
    this.recoil = 1;
    this.flashTime = 1;
    this.root.updateWorldMatrix(true, true);
    this.muzzle.getWorldPosition(worldPosition);
    const yaw = this.turret.rotation.y;
    this.effects.muzzleBlast(worldPosition.x, worldPosition.y, worldPosition.z, Math.cos(yaw), -Math.sin(yaw));
    // Dust shaken loose from the stone.
    this.effects.puff(this.root.position.x, this.root.position.y + 0.42, this.root.position.z, 0xb7b0a2, 3);
  }

  update(dt: number): void {
    this.time += dt;
    this.recoil = Math.max(0, this.recoil - dt / 0.5);
    this.flashTime = Math.max(0, this.flashTime - dt / 0.09);

    // The barrel flies back along its own axis, then eases forward again.
    const back = 0.14 * Math.pow(this.recoil, 1.6);
    this.recoilGroup.position.set(-Math.cos(BARREL_ELEVATION) * back, -Math.sin(BARREL_ELEVATION) * back, 0);

    this.flash.visible = this.flashTime > 0;
    if (this.flashTime > 0) this.flash.scale.setScalar(0.4 + 1.2 * this.flashTime);

    if (this.level >= 3) {
      const pulse = 0.85 + 0.25 * Math.sin(this.time * 4);
      this.muzzleGlow.scale.setScalar(pulse);
      this.flames.forEach((flame, i) => {
        const flicker = 1 + Math.sin(this.time * 13 + i * 2) * 0.2 + Math.sin(this.time * 21 + i) * 0.1;
        flame.scale.set(1 / flicker, flicker, 1 / flicker);
      });
    }
  }
}

// ---------------------------------------------------------------- Ice tower

class IceTower implements TowerVisual {
  readonly root = new THREE.Group();
  readonly turret = null;
  private readonly model = new THREE.Group();
  private readonly cluster = new THREE.Group();
  private readonly orbit = new THREE.Group();
  private readonly outerOrbit = new THREE.Group();
  private readonly core: THREE.Mesh;
  private readonly crystals2: THREE.Mesh;
  private readonly crystals3: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private level = 1;
  private pulse = 0;
  private time = Math.random() * 10;
  private sparkle = 0;

  constructor(private readonly effects: Effects) {
    const snow = 0xeaf6ff;
    const padColor = 0x9db6c9;
    const spikeColor = 0x8fe0ff;

    const base = shared("ice-base", () => {
      const s = new Shape()
        .add(prim.cyl(0.36, 0.4, 0.12, 6), padColor, { y: 0.06 })
        .add(prim.cyl(0.3, 0.32, 0.03, 6), snow, { y: 0.135 });
      for (let k = 0; k < 6; k++) {
        const a = k * (Math.PI / 3);
        s.add(prim.sphere(0.07, 5, 3), snow, { x: Math.cos(a) * 0.3, y: 0.13, z: Math.sin(a) * 0.3, sy: 0.6 });
        s.add(prim.cone(0.045, 0.16, 4), spikeColor, { x: Math.cos(a + 0.5) * 0.36, y: 0.19, z: Math.sin(a + 0.5) * 0.36, rz: Math.cos(a + 0.5) * 0.3, rx: -Math.sin(a + 0.5) * 0.3 });
      }
      return s;
    });
    this.model.add(solid(base, litMaterial, BIG));

    const crystal = (
      s: Shape,
      radius: number,
      height: number,
      x: number,
      y: number,
      z: number,
      tilt: number,
      angle: number,
      color: number,
    ): void => {
      s.add(prim.octa(radius), color, {
        x,
        y: y + radius * height,
        z,
        sy: height,
        rx: Math.sin(angle) * tilt,
        rz: -Math.cos(angle) * tilt,
      });
    };

    const mainGeometry = shared("ice-main", () => {
      const s = new Shape();
      crystal(s, 0.12, 2.3, 0, 0.15, 0, 0, 0, 0x8fe0ff);
      for (let k = 0; k < 3; k++) {
        const a = k * ((Math.PI * 2) / 3) + 0.3;
        crystal(s, 0.085, 1.7, Math.cos(a) * 0.17, 0.14, Math.sin(a) * 0.17, 0.32, a, k % 2 ? 0x6cc6f2 : 0xa4ecff);
      }
      return s;
    });
    const extra2 = shared("ice-l2", () => {
      const s = new Shape();
      for (let k = 0; k < 3; k++) {
        const a = k * ((Math.PI * 2) / 3) + 0.3 + Math.PI / 3;
        crystal(s, 0.07, 1.8, Math.cos(a) * 0.24, 0.14, Math.sin(a) * 0.24, 0.45, a, k % 2 ? 0xbdf1ff : 0x7fd2f7);
      }
      return s;
    });
    const extra3 = shared("ice-l3", () => {
      const s = new Shape();
      crystal(s, 0.095, 3.3, 0, 0.15, 0, 0, 0, 0xd2f7ff);
      for (let k = 0; k < 4; k++) {
        const a = k * (Math.PI / 2) + 0.7;
        crystal(s, 0.07, 2.0, Math.cos(a) * 0.3, 0.13, Math.sin(a) * 0.3, 0.55, a, k % 2 ? 0x9be4ff : 0x6cc6f2);
      }
      return s;
    });
    const mesh = (g: THREE.BufferGeometry): THREE.Mesh => solid(g, crystalMaterial);
    this.cluster.add(mesh(mainGeometry));
    this.crystals2 = mesh(extra2);
    this.crystals3 = mesh(extra3);
    this.cluster.add(this.crystals2, this.crystals3);

    this.core = glowing(new THREE.IcosahedronGeometry(0.085, 0), 0xb4f6ff);
    this.core.position.y = 0.38;
    this.cluster.add(this.core);
    this.model.add(this.cluster);

    // Shards circling the tower, more at higher levels.
    const shard = new THREE.OctahedronGeometry(0.045, 0);
    const heights = [0.5, 0.68, 0.58];
    for (let k = 0; k < 3; k++) {
      const a = k * ((Math.PI * 2) / 3);
      const s = glowing(shard, 0xcaf7ff);
      s.scale.set(1, 1.7, 1);
      s.position.set(Math.cos(a) * 0.3, heights[k], Math.sin(a) * 0.3);
      this.orbit.add(s);
      const o = glowing(shard, 0x9fe6ff);
      o.scale.set(1, 1.7, 1);
      o.position.set(Math.cos(a + 1) * 0.38, heights[k] - 0.12, Math.sin(a + 1) * 0.38);
      this.outerOrbit.add(o);
    }
    this.halo = glowing(new THREE.TorusGeometry(0.34, 0.014, 4, 24), 0xa8f0ff);
    this.halo.position.y = 0.62;
    this.halo.rotation.x = Math.PI / 2 - 0.35;
    this.model.add(this.orbit, this.outerOrbit, this.halo);

    this.root.add(this.model);
    const proxy = clickTarget(1.0);
    this.root.add(proxy);
    finish(this.root, proxy);
    this.setLevel(1);
  }

  get topHeight(): number {
    return (this.level >= 3 ? 1.1 : this.level >= 2 ? 0.92 : 0.8) * levelScale(this.level);
  }

  setLevel(level: number): void {
    this.level = level;
    this.model.scale.setScalar(levelScale(level));
    this.crystals2.visible = level >= 2;
    this.crystals3.visible = level >= 3;
    this.orbit.visible = level >= 2;
    this.outerOrbit.visible = level >= 3;
    this.halo.visible = level >= 3;
    this.core.scale.setScalar(level === 1 ? 1 : level === 2 ? 1.25 : 1.5);
  }

  fire(): void {
    this.pulse = 1;
    this.root.updateWorldMatrix(true, true);
    this.core.getWorldPosition(worldPosition);
    this.effects.frostPuff(worldPosition.x, worldPosition.y, worldPosition.z);
  }

  update(dt: number): void {
    this.time += dt;
    this.pulse = Math.max(0, this.pulse - dt / 0.35);

    // Crystals turn slowly. The shards circle faster, the outer ring the other way.
    this.cluster.rotation.y += dt * 0.45;
    this.orbit.rotation.y += dt * 1.1;
    this.outerOrbit.rotation.y -= dt * 0.8;
    this.halo.rotation.z += dt * 0.6;

    const base = this.level === 1 ? 1 : this.level === 2 ? 1.25 : 1.5;
    const beat = 1 + 0.12 * Math.sin(this.time * 3) + this.pulse * 0.55;
    this.core.scale.setScalar(base * beat);

    // A few flakes drift up now and then.
    if (dt > 0) {
      this.sparkle += dt * (1.5 + this.level);
      while (this.sparkle >= 1) {
        this.sparkle -= 1;
        const a = Math.random() * Math.PI * 2;
        const r = 0.1 + Math.random() * 0.25;
        this.root.updateWorldMatrix(true, false);
        worldPosition.set(Math.cos(a) * r, 0.25 + Math.random() * 0.3, Math.sin(a) * r);
        this.root.localToWorld(worldPosition);
        this.effects.particles.emit({
          x: worldPosition.x,
          y: worldPosition.y,
          z: worldPosition.z,
          vy: 0.25 + Math.random() * 0.3,
          life: 0.9,
          size0: 0.02,
          size1: 0.005,
          color: 0xd6f8ff,
        });
      }
    }
  }
}

const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

export function createTowerVisual(type: TowerTypeId, effects: Effects): TowerVisual {
  if (type === "arrow") return new ArrowTower(effects);
  if (type === "cannon") return new CannonTower(effects);
  return new IceTower(effects);
}
