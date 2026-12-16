import * as THREE from "three";
import type { EnemyTypeId } from "../game/enemies";
import { Shape, prim, rotatePointZ } from "./geometry";

/**
 * How a part moves while the enemy walks. Legs and arms swing around their joint. `armA` and `legA`
 * are on the +z side, `armB` and `legB` on the -z side, and each arm swings against the leg beside it.
 */
export type PartRole = "body" | "legA" | "legB" | "armA" | "armB";

export interface RigPart {
  /** Built around the part's own pivot, so rotating it swings it about its joint. */
  readonly geometry: THREE.BufferGeometry;
  /** Where the joint sits in the model (x forward, y up, z sideways). */
  readonly pivot: readonly [number, number, number];
  readonly role: PartRole;
  /** Glowing parts are drawn without lighting and never take the frost tint. */
  readonly glow: boolean;
  /** Resting angle around the z axis (positive swings a hanging limb forward). */
  readonly rest: number;
}

export interface Rig {
  readonly parts: readonly RigPart[];
  /** Walking cycles per tile travelled. The animation follows distance, so slowed enemies step slower. */
  readonly strideRate: number;
  readonly legSwing: number;
  readonly armSwing: number;
  /** How far the body rises on each step. */
  readonly bob: number;
  /** Side to side rolling, in radians. */
  readonly sway: number;
  /** Constant forward pitch of the whole body, in radians. */
  readonly pitch: number;
  /** Height of the top of the model, so the HP bar can sit above it. */
  readonly height: number;
}

const part = (
  geometry: THREE.BufferGeometry,
  pivot: readonly [number, number, number],
  role: PartRole,
  rest = 0,
  glow = false,
): RigPart => ({ geometry, pivot, role, rest, glow });

// ---------------------------------------------------------------- Infantry

function infantry(): Rig {
  const tunic = 0xd64545;
  const tunicDark = 0xa33030;
  const steel = 0xb9c3d0;
  const steelDark = 0x7a8594;
  const skin = 0xf2c29b;
  const leather = 0x5b3a22;
  const gold = 0xe0b44c;

  const body = new Shape()
    .add(prim.box(0.22, 0.3, 0.34), tunic, { y: 0.47 })
    .add(prim.box(0.05, 0.22, 0.3), steel, { x: 0.125, y: 0.5 }) // breastplate
    .add(prim.box(0.16, 0.05, 0.12), steel, { y: 0.63, z: 0.19 }) // shoulder pads
    .add(prim.box(0.16, 0.05, 0.12), steel, { y: 0.63, z: -0.19 })
    .add(prim.box(0.24, 0.04, 0.36), leather, { y: 0.33 }) // belt
    .add(prim.box(0.03, 0.045, 0.06), gold, { x: 0.125, y: 0.33 })
    .add(prim.box(0.2, 0.08, 0.3), tunicDark, { y: 0.28 }) // skirt
    .add(prim.sphere(0.095), skin, { x: 0.01, y: 0.7 }) // head
    .add(prim.sphere(0.118), steel, { y: 0.735, sy: 0.85 }) // helmet
    .add(prim.cyl(0.13, 0.13, 0.02, 6), steelDark, { y: 0.69 }) // brim
    .add(prim.box(0.02, 0.07, 0.02), steelDark, { x: 0.115, y: 0.7 }) // nose guard
    .add(prim.box(0.035, 0.07, 0.17), tunic, { y: 0.84 }) // crest
    .build();

  const leg = new Shape()
    .add(prim.box(0.1, 0.22, 0.1), leather, { y: -0.11 })
    .add(prim.box(0.15, 0.06, 0.115), steelDark, { x: 0.02, y: -0.25 })
    .build();

  const swordArm = new Shape()
    .add(prim.box(0.08, 0.22, 0.08), tunic, { y: -0.11 })
    .add(prim.sphere(0.045), skin, { y: -0.24 })
    .add(prim.box(0.035, 0.3, 0.02), steel, { x: 0.14, y: -0.186, rz: -1.2 }) // blade
    .add(prim.box(0.02, 0.012, 0.07), gold, { x: 0.02, y: -0.255, rz: -1.2 }) // guard
    .build();

  const shieldArm = new Shape()
    .add(prim.box(0.08, 0.22, 0.08), tunic, { y: -0.11 })
    .add(prim.sphere(0.045), skin, { y: -0.24 })
    .add(prim.cyl(0.18, 0.18, 0.035, 8), steelDark, { x: 0.04, y: -0.13, z: -0.075, rx: Math.PI / 2 })
    .add(prim.cyl(0.135, 0.135, 0.045, 8), tunic, { x: 0.04, y: -0.13, z: -0.08, rx: Math.PI / 2 })
    .add(prim.sphere(0.05), gold, { x: 0.04, y: -0.13, z: -0.12 })
    .build();

  return {
    parts: [
      part(body, [0, 0, 0], "body"),
      part(leg, [0, 0.28, 0.09], "legA"),
      part(leg, [0, 0.28, -0.09], "legB"),
      part(swordArm, [0, 0.6, 0.2], "armA"),
      part(shieldArm, [0, 0.6, -0.2], "armB"),
    ],
    strideRate: 1.1,
    legSwing: 0.7,
    armSwing: 0.5,
    bob: 0.02,
    sway: 0.03,
    pitch: 0.04,
    height: 0.98,
  };
}

// ---------------------------------------------------------------- Fast scout

function fast(): Rig {
  const cloak = 0xf2a33a;
  const cloakDark = 0xc47a1e;
  const scarf = 0xd9531e;
  const skin = 0xffe0a3;
  const leather = 0x5a3b22;
  const steel = 0xc9d1da;
  const lean = -0.4; // negative leans forward

  const hip = new THREE.Vector3(0, 0.3, 0);
  const body = new Shape()
    .add(prim.box(0.17, 0.26, 0.22), cloak, { y: 0.43 })
    .add(prim.box(0.04, 0.24, 0.2), cloakDark, { x: -0.115, y: 0.38, rz: -0.35 }) // cape trailing behind
    .add(prim.box(0.19, 0.03, 0.23), leather, { y: 0.31 }) // belt
    .add(prim.sphere(0.085), skin, { x: 0.03, y: 0.64 }) // head
    .add(prim.cone(0.105, 0.15, 5), cloakDark, { x: -0.02, y: 0.7, rz: 0.55 }) // hood
    .add(prim.box(0.1, 0.045, 0.17), scarf, { x: 0.025, y: 0.58 }) // scarf
    .add(prim.box(0.2, 0.03, 0.05), scarf, { x: -0.12, y: 0.57, z: 0.05, rz: -0.25 }) // scarf tail
    .rotateAbout(hip, "z", lean)
    .build();

  const leg = new Shape()
    .add(prim.box(0.085, 0.15, 0.085), leather, { y: -0.075 })
    .add(prim.box(0.07, 0.15, 0.07), leather, { y: -0.225 })
    .add(prim.box(0.135, 0.05, 0.095), cloakDark, { x: 0.025, y: -0.275 })
    .build();

  const arm = new Shape()
    .add(prim.box(0.06, 0.19, 0.06), cloak, { y: -0.095 })
    .add(prim.sphere(0.036), skin, { y: -0.2 })
    .add(prim.box(0.025, 0.15, 0.012), steel, { y: -0.29 }) // dagger
    .build();

  const shoulderA = rotatePointZ([0, 0.58, 0.15], [0, 0.3, 0], lean);
  const shoulderB = rotatePointZ([0, 0.58, -0.15], [0, 0.3, 0], lean);

  return {
    parts: [
      part(body, [0, 0, 0], "body"),
      part(leg, [0, 0.3, 0.07], "legA"),
      part(leg, [0, 0.3, -0.07], "legB"),
      part(arm, shoulderA, "armA", -0.8),
      part(arm, shoulderB, "armB", -0.8),
    ],
    strideRate: 1.0,
    legSwing: 0.95,
    armSwing: 0.7,
    bob: 0.03,
    sway: 0.02,
    pitch: 0,
    height: 0.9,
  };
}

// ---------------------------------------------------------------- Heavy brute

function heavy(): Rig {
  const armor = 0x6b4a8f;
  const armorDark = 0x4a3366;
  const plate = 0x8f8a9c;
  const steelDark = 0x3f4452;
  const gold = 0xd9a441;
  const leather = 0x4a3322;
  const horn = 0xe6dcc8;
  const red = 0xc43b3b;
  const wood = 0x6b4a2b;

  const body = new Shape()
    .add(prim.box(0.3, 0.38, 0.48), armor, { y: 0.52 })
    .add(prim.box(0.06, 0.3, 0.42), plate, { x: 0.17, y: 0.54 }) // chest plate
    .add(prim.box(0.05, 0.34, 0.4), armorDark, { x: -0.17, y: 0.54 }) // back plate
    .add(prim.box(0.32, 0.07, 0.5), leather, { y: 0.34 }) // belt
    .add(prim.box(0.04, 0.07, 0.1), gold, { x: 0.165, y: 0.34 })
    .add(prim.box(0.06, 0.14, 0.12), plate, { x: 0.12, y: 0.25, z: 0.14 }) // tassets
    .add(prim.box(0.06, 0.14, 0.12), plate, { x: 0.12, y: 0.25, z: -0.14 })
    .add(prim.sphere(0.15, 6, 4), plate, { y: 0.75, z: 0.3, sy: 0.7 }) // pauldrons
    .add(prim.sphere(0.15, 6, 4), plate, { y: 0.75, z: -0.3, sy: 0.7 })
    .add(prim.cone(0.04, 0.13, 4), steelDark, { y: 0.88, z: 0.3 }) // shoulder spikes
    .add(prim.cone(0.04, 0.13, 4), steelDark, { y: 0.88, z: -0.3 })
    .add(prim.box(0.19, 0.17, 0.21), steelDark, { x: 0.02, y: 0.85 }) // helm
    .add(prim.box(0.02, 0.035, 0.15), 0x15171c, { x: 0.12, y: 0.85 }) // visor slit
    .add(prim.box(0.012, 0.025, 0.03), red, { x: 0.125, y: 0.855, z: 0.05 }) // eyes
    .add(prim.box(0.012, 0.025, 0.03), red, { x: 0.125, y: 0.855, z: -0.05 })
    .add(prim.cone(0.04, 0.22, 5), horn, { x: 0, y: 0.99, z: 0.13, rx: 0.5 }) // horns
    .add(prim.cone(0.04, 0.22, 5), horn, { x: 0, y: 0.99, z: -0.13, rx: -0.5 })
    .build();

  const leg = new Shape()
    .add(prim.box(0.16, 0.26, 0.16), armorDark, { y: -0.13 })
    .add(prim.box(0.19, 0.14, 0.19), plate, { x: 0.01, y: -0.1 }) // greave
    .add(prim.box(0.24, 0.07, 0.2), steelDark, { x: 0.04, y: -0.225 })
    .build();

  const hammerArm = new Shape()
    .add(prim.box(0.13, 0.32, 0.13), armor, { y: -0.16 })
    .add(prim.box(0.16, 0.12, 0.16), plate, { y: -0.3 }) // gauntlet
    .add(prim.box(0.14, 0.12, 0.14), steelDark, { x: 0.02, y: -0.4 }) // fist
    .add(prim.cyl(0.025, 0.025, 0.5, 5), wood, { x: 0.116, y: -0.224, rz: -0.5 }) // handle
    .add(prim.box(0.12, 0.12, 0.26), steelDark, { x: 0.236, y: -0.004, rz: -0.5 }) // hammer head
    .add(prim.box(0.13, 0.025, 0.27), gold, { x: 0.236, y: -0.004, rz: -0.5 })
    .build();

  const spikedArm = new Shape()
    .add(prim.box(0.13, 0.32, 0.13), armor, { y: -0.16 })
    .add(prim.box(0.16, 0.12, 0.16), plate, { y: -0.3 })
    .add(prim.box(0.14, 0.12, 0.14), steelDark, { x: 0.02, y: -0.4 })
    .add(prim.cone(0.03, 0.1, 4), gold, { x: 0.02, y: -0.3, z: -0.1, rx: -1.2 }) // bracer spikes
    .add(prim.cone(0.03, 0.1, 4), gold, { x: 0.02, y: -0.36, z: -0.1, rx: -1.2 })
    .build();

  return {
    parts: [
      part(body, [0, 0, 0], "body"),
      part(leg, [0, 0.26, 0.13], "legA"),
      part(leg, [0, 0.26, -0.13], "legB"),
      part(hammerArm, [0, 0.7, 0.3], "armA"),
      part(spikedArm, [0, 0.7, -0.3], "armB"),
    ],
    strideRate: 0.6,
    legSwing: 0.38,
    armSwing: 0.28,
    bob: 0.035,
    sway: 0.06,
    pitch: 0.05,
    height: 1.12,
  };
}

// ---------------------------------------------------------------- Boss

function boss(): Rig {
  const dark = 0x1f1f2a;
  const darker = 0x15151d;
  const plateDark = 0x2c2c3a;
  const crimson = 0xb42a2a;
  const bone = 0xd9d0bd;
  const skin = 0x3a2a3a;
  const lava = 0xff5a1f;
  const eye = 0xff2d1c;

  const hip = new THREE.Vector3(0, 0.38, 0);
  const body = new Shape()
    .add(prim.box(0.4, 0.46, 0.62), dark, { x: 0.03, y: 0.62 }) // torso
    .add(prim.box(0.08, 0.36, 0.5), plateDark, { x: 0.23, y: 0.64 }) // chest armour
    .add(prim.box(0.09, 0.05, 0.52), crimson, { x: 0.23, y: 0.46 }) // trim
    .add(prim.box(0.42, 0.1, 0.64), darker, { x: 0.03, y: 0.38 }) // belt
    .add(prim.sphere(0.19, 6, 4), plateDark, { y: 0.9, z: 0.4, sy: 0.8 }) // shoulders
    .add(prim.sphere(0.19, 6, 4), plateDark, { y: 0.9, z: -0.4, sy: 0.8 })
    .add(prim.cone(0.05, 0.22, 4), bone, { x: 0.05, y: 1.05, z: 0.4 }) // shoulder spikes
    .add(prim.cone(0.05, 0.2, 4), bone, { x: -0.07, y: 1.03, z: 0.46, rx: 0.5 })
    .add(prim.cone(0.05, 0.22, 4), bone, { x: 0.05, y: 1.05, z: -0.4 })
    .add(prim.cone(0.05, 0.2, 4), bone, { x: -0.07, y: 1.03, z: -0.46, rx: -0.5 })
    .add(prim.cone(0.05, 0.17, 4), bone, { x: -0.22, y: 0.86, rz: 1.25 }) // spine spikes
    .add(prim.cone(0.05, 0.17, 4), bone, { x: -0.24, y: 0.72, rz: 1.25 })
    .add(prim.cone(0.05, 0.17, 4), bone, { x: -0.24, y: 0.58, rz: 1.25 })
    .add(prim.box(0.25, 0.2, 0.27), skin, { x: 0.15, y: 1.04 }) // head
    .add(prim.box(0.17, 0.07, 0.23), darker, { x: 0.21, y: 0.93 }) // jaw
    .add(prim.box(0.07, 0.04, 0.27), darker, { x: 0.24, y: 1.12 }) // brow
    .add(prim.cone(0.03, 0.13, 4), bone, { x: 0.29, y: 0.97, z: 0.09, rz: -0.3 }) // tusks
    .add(prim.cone(0.03, 0.13, 4), bone, { x: 0.29, y: 0.97, z: -0.09, rz: -0.3 })
    .add(prim.cone(0.06, 0.36, 5), bone, { x: 0.06, y: 1.27, z: 0.15, rx: 0.6, rz: 0.4 }) // horns
    .add(prim.cone(0.06, 0.36, 5), bone, { x: 0.06, y: 1.27, z: -0.15, rx: -0.6, rz: 0.4 })
    .rotateAbout(hip, "z", -0.16)
    .build();

  // Eyes and the chest core glow. They are one separate part so they never take the frost tint.
  const glowing = new Shape()
    .add(prim.sphere(0.04, 6, 4), eye, { x: 0.275, y: 1.05, z: 0.08 })
    .add(prim.sphere(0.04, 6, 4), eye, { x: 0.275, y: 1.05, z: -0.08 })
    .add(prim.box(0.04, 0.15, 0.15), lava, { x: 0.285, y: 0.62 })
    .rotateAbout(hip, "z", -0.16)
    .build();

  const leg = new Shape()
    .add(prim.box(0.2, 0.34, 0.2), dark, { y: -0.17 })
    .add(prim.box(0.1, 0.12, 0.22), plateDark, { x: 0.12, y: -0.1 }) // knee plate
    .add(prim.box(0.3, 0.08, 0.26), darker, { x: 0.06, y: -0.3 })
    .add(prim.cone(0.03, 0.1, 4), bone, { x: 0.22, y: -0.3, z: 0.08, rz: -1.57 }) // claws
    .add(prim.cone(0.03, 0.1, 4), bone, { x: 0.22, y: -0.3, z: -0.08, rz: -1.57 })
    .build();

  const arm = new Shape()
    .add(prim.box(0.17, 0.3, 0.17), dark, { y: -0.15 })
    .add(prim.box(0.19, 0.3, 0.19), plateDark, { y: -0.44 })
    .add(prim.box(0.22, 0.18, 0.22), darker, { x: 0.03, y: -0.64 }) // fist
    .add(prim.cone(0.04, 0.12, 4), bone, { x: 0.08, y: -0.7, z: 0.07, rz: -0.4 }) // knuckle spikes
    .add(prim.cone(0.04, 0.12, 4), bone, { x: 0.08, y: -0.7, z: -0.07, rz: -0.4 })
    .add(prim.cone(0.045, 0.14, 4), crimson, { x: -0.1, y: -0.3, rz: 1.3 }) // elbow spike
    .build();

  const hipPoint = (z: number): [number, number, number] => [0, 0.38, z];

  return {
    parts: [
      part(body, [0, 0, 0], "body"),
      part(glowing, [0, 0, 0], "body", 0, true),
      part(leg, hipPoint(0.18), "legA"),
      part(leg, hipPoint(-0.18), "legB"),
      part(arm, [0, 0.92, 0.44], "armA"),
      part(arm, [0, 0.92, -0.44], "armB"),
    ],
    strideRate: 0.5,
    legSwing: 0.32,
    armSwing: 0.35,
    bob: 0.05,
    sway: 0.05,
    pitch: 0,
    height: 1.45,
  };
}

// ---------------------------------------------------------------- Titan

/**
 * The final boss. Same build as the boss but bigger, in dark steel and gold instead of black and
 * crimson: a crowned helm with five horns, huge spiked pauldrons, gold ribs, and a cold white-blue
 * core in the chest that the armour is built around. Nothing about it can be mistaken for the wave 10 boss.
 */
function titan(): Rig {
  const steel = 0x2d3342;
  const steelLight = 0x4d566b;
  const steelDark = 0x1d212c;
  const gold = 0xe0b44c;
  const goldDark = 0xa57a22;
  const bone = 0xe9e2d0;
  const coreColor = 0x7df3ff;
  const eye = 0xfff2a0;

  const hip = new THREE.Vector3(0, 0.42, 0);
  const body = new Shape()
    .add(prim.box(0.46, 0.52, 0.7), steel, { x: 0.03, y: 0.68 }) // torso
    .add(prim.box(0.1, 0.42, 0.58), steelLight, { x: 0.26, y: 0.7 }) // breastplate
    .add(prim.box(0.11, 0.06, 0.6), gold, { x: 0.27, y: 0.5 }) // gold ribs
    .add(prim.box(0.11, 0.06, 0.6), gold, { x: 0.27, y: 0.92 })
    .add(prim.box(0.11, 0.42, 0.06), gold, { x: 0.27, y: 0.7, z: 0.3 })
    .add(prim.box(0.11, 0.42, 0.06), gold, { x: 0.27, y: 0.7, z: -0.3 })
    .add(prim.box(0.5, 0.12, 0.72), steelDark, { x: 0.03, y: 0.4 }) // belt
    .add(prim.box(0.12, 0.14, 0.14), gold, { x: 0.27, y: 0.4 }) // buckle
    .add(prim.sphere(0.25, 6, 4), steelLight, { y: 1.0, z: 0.46, sy: 0.75 }) // pauldrons
    .add(prim.sphere(0.25, 6, 4), steelLight, { y: 1.0, z: -0.46, sy: 0.75 })
    .add(prim.cyl(0.27, 0.27, 0.05, 6), gold, { y: 0.9, z: 0.46 }) // pauldron rims
    .add(prim.cyl(0.27, 0.27, 0.05, 6), gold, { y: 0.9, z: -0.46 })
    .add(prim.cone(0.07, 0.34, 4), gold, { x: 0.02, y: 1.25, z: 0.46 }) // pauldron spikes
    .add(prim.cone(0.06, 0.28, 4), gold, { x: 0.02, y: 1.18, z: 0.64, rx: 0.9 })
    .add(prim.cone(0.07, 0.34, 4), gold, { x: 0.02, y: 1.25, z: -0.46 })
    .add(prim.cone(0.06, 0.28, 4), gold, { x: 0.02, y: 1.18, z: -0.64, rx: -0.9 })
    .add(prim.cone(0.055, 0.2, 4), goldDark, { x: -0.27, y: 0.95, rz: 1.25 }) // back spikes
    .add(prim.cone(0.055, 0.2, 4), goldDark, { x: -0.29, y: 0.78, rz: 1.25 })
    .add(prim.cone(0.055, 0.2, 4), goldDark, { x: -0.29, y: 0.61, rz: 1.25 })
    .add(prim.box(0.3, 0.26, 0.32), steelLight, { x: 0.15, y: 1.2 }) // helm
    .add(prim.box(0.1, 0.07, 0.34), steelDark, { x: 0.3, y: 1.15 }) // visor
    .add(prim.cyl(0.18, 0.2, 0.07, 6), gold, { x: 0.15, y: 1.36 }) // crown band
    .add(prim.cone(0.045, 0.26, 4), gold, { x: 0.15, y: 1.54, z: 0 }) // crown spikes
    .add(prim.cone(0.04, 0.2, 4), gold, { x: 0.15, y: 1.5, z: 0.12 })
    .add(prim.cone(0.04, 0.2, 4), gold, { x: 0.15, y: 1.5, z: -0.12 })
    .add(prim.cone(0.035, 0.15, 4), gold, { x: 0.15, y: 1.46, z: 0.21 })
    .add(prim.cone(0.035, 0.15, 4), gold, { x: 0.15, y: 1.46, z: -0.21 })
    .add(prim.cone(0.07, 0.5, 5), bone, { x: 0.02, y: 1.5, z: 0.22, rx: 0.65, rz: 0.35 }) // horns
    .add(prim.cone(0.07, 0.5, 5), bone, { x: 0.02, y: 1.5, z: -0.22, rx: -0.65, rz: 0.35 })
    .rotateAbout(hip, "z", -0.12)
    .build();

  // The core, eyes and the crown jewel glow. They are a separate part, so they never take the frost tint.
  const glowing = new Shape()
    .add(prim.sphere(0.04, 6, 4), eye, { x: 0.32, y: 1.18, z: 0.09 })
    .add(prim.sphere(0.04, 6, 4), eye, { x: 0.32, y: 1.18, z: -0.09 })
    .add(prim.octa(0.1), coreColor, { x: 0.3, y: 0.7, sx: 0.55, sy: 1.5 }) // chest core
    .add(prim.octa(0.05), coreColor, { x: 0.3, y: 0.7, z: 0.2, sx: 0.5, sy: 1.2 })
    .add(prim.octa(0.05), coreColor, { x: 0.3, y: 0.7, z: -0.2, sx: 0.5, sy: 1.2 })
    .add(prim.octa(0.055), coreColor, { x: 0.25, y: 1.4, sy: 1.3 }) // crown jewel
    .rotateAbout(hip, "z", -0.12)
    .build();

  const leg = new Shape()
    .add(prim.box(0.23, 0.38, 0.23), steel, { y: -0.19 })
    .add(prim.box(0.12, 0.14, 0.25), steelLight, { x: 0.13, y: -0.12 }) // knee plate
    .add(prim.box(0.12, 0.05, 0.27), gold, { x: 0.13, y: -0.04 })
    .add(prim.box(0.34, 0.09, 0.3), steelDark, { x: 0.07, y: -0.34 })
    .add(prim.cone(0.04, 0.12, 4), gold, { x: 0.25, y: -0.34, z: 0.09, rz: -1.57 }) // toe spikes
    .add(prim.cone(0.04, 0.12, 4), gold, { x: 0.25, y: -0.34, z: -0.09, rz: -1.57 })
    .build();

  const arm = new Shape()
    .add(prim.box(0.19, 0.34, 0.19), steel, { y: -0.17 })
    .add(prim.box(0.23, 0.34, 0.23), steelLight, { y: -0.5 }) // vambrace
    .add(prim.box(0.25, 0.05, 0.25), gold, { y: -0.35 })
    .add(prim.box(0.26, 0.2, 0.26), steelDark, { x: 0.03, y: -0.74 }) // gauntlet
    .add(prim.cone(0.045, 0.14, 4), gold, { x: 0.1, y: -0.8, z: 0.08, rz: -0.4 })
    .add(prim.cone(0.045, 0.14, 4), gold, { x: 0.1, y: -0.8, z: -0.08, rz: -0.4 })
    .add(prim.cone(0.05, 0.16, 4), gold, { x: -0.12, y: -0.34, rz: 1.3 }) // elbow spike
    .build();

  const hipPoint = (z: number): [number, number, number] => [0, 0.42, z];

  return {
    parts: [
      part(body, [0, 0, 0], "body"),
      part(glowing, [0, 0, 0], "body", 0, true),
      part(leg, hipPoint(0.2), "legA"),
      part(leg, hipPoint(-0.2), "legB"),
      part(arm, [0, 1.02, 0.5], "armA"),
      part(arm, [0, 1.02, -0.5], "armB"),
    ],
    strideRate: 0.42,
    legSwing: 0.28,
    armSwing: 0.3,
    bob: 0.06,
    sway: 0.04,
    pitch: 0,
    height: 1.85,
  };
}

const cache = new Map<EnemyTypeId, Rig>();

const RIG_BUILDERS: Record<EnemyTypeId, () => Rig> = { infantry, fast, heavy, boss, titan };

/** The rig for an enemy type. Built once, then shared by every enemy of that type. */
export function rigFor(type: EnemyTypeId): Rig {
  let rig = cache.get(type);
  if (!rig) {
    rig = RIG_BUILDERS[type]();
    cache.set(type, rig);
  }
  return rig;
}
