import * as THREE from "three";
import { BASE_COLORS as C } from "./config";
import { Shape, prim } from "./geometry";
import { addGrandCastle } from "./fortress-grand";
import {
  CRACK_A,
  CRACK_B,
  CRACK_C,
  CROWN_HEIGHT,
  EAST_SEGMENTS,
  END,
  GATE_HALF_WIDTH,
  GATE_HEIGHT,
  KEEP,
  KEEP_ROOF_FALLS,
  KEEP_ROOF_HEIGHT,
  KEEP_TOP_FALLS,
  Layers,
  NORTH_SEGMENTS,
  RUIN,
  SOUTH_SEGMENTS,
  TOWERS,
  TOWER_RADIUS,
  WALL_CENTER,
  WALL_HEIGHT,
  WALL_THICK,
  WEST_SEGMENTS,
  blot,
  brokenRoof,
  crack,
  jaggedTop,
  rubble,
  towerBody,
  towerRoof,
  wall,
  type FortressModel,
  type Spot,
  type TowerId,
} from "./fortress-parts";

export type { FortressModel, Layer, Spot } from "./fortress-parts";
export { KEEP_ROOF_FALLS, KEEP_TOP_FALLS } from "./fortress-parts";

/**
 * The base fortress, built from boxes and cylinders. Everything is in tile space: the origin is the
 * centre of the base tile at path level, x runs east (towards higher columns) and z runs south.
 *
 * The camera looks from the south-east, so the east and south faces are the ones the player sees. The
 * gate is in the west wall because the path arrives from the west. From the camera it is seen from the
 * courtyard side, which is why the east and south walls are kept low.
 *
 * The model is a stack of layers. A layer is drawn from damage step `from` up to, but not including,
 * step `until`. Step 0 is a whole fortress, step 10 (0 HP) a ruin. A wall that collapses at step 2 is an
 * "intact" layer that ends at 2 and a "collapsed" layer that starts at 2. Going up in HP runs the same
 * layers backwards, so a repair undoes the newest damage first.
 *
 * Steps scale with the base's maximum HP. With 10 max HP each HP lost is one step. With 20 each two HP is.
 * The upgraded castle (after wave 10) adds golden roofs, three more towers, a taller keep and wider walls,
 * in `fortress-grand.ts`. Those fall too, and the gold goes dull as the damage grows.
 *
 *  step  what appears (10 max HP: HP 9 down to 0)
 *   1    the south-east roof slumps, a long crack and soot on the south wall, a merlon chipped, a wisp of smoke
 *   2    the middle of the south wall collapses, the north-east roof slumps, the east wall cracks, the flag tears
 *   3    the north-east roof burns off with a fire, the middle of the east wall collapses, the keep roof is
 *        scorched, the keep cracks, the gate banners tear
 *   4    the south-east roof is lost with a fire, the keep roof burns, both west roofs slump
 *   5    part of the north wall collapses, a gate leaf falls
 *   6    the keep roof caves in, the south-east tower top breaks off
 *   7    the north-east top breaks, both west roofs are lost, the west part of the south wall collapses
 *   8    the top of the keep falls, the flag pole snaps, the gate arch falls, the west part of the east wall collapses
 *   9    the last standing towers burn, the gate is a heap of stones
 *  10    collapse: every tower a stump, walls reduced to rubble lines, the keep a shell, fires and thick smoke
 */
export function buildFortressModel(): FortressModel {
  const L = new Layers();
  const body = L.at(0);
  const { north, east, south, west } = WALL_HEIGHT;

  // ---- Floor: cobbles inside the walls, and a lighter strip from the gate to the keep door.
  body.add(prim.box(0.86, 0.012, 0.86), C.floor, { y: 0.006 });
  body.add(prim.box(0.42, 0.014, 0.12), C.stoneLight, { x: -0.2, y: 0.007, z: 0 });
  body.add(prim.box(0.12, 0.014, 0.3), C.stoneLight, { x: 0.02, y: 0.007, z: 0.12 });

  // ---- Walls. Each segment falls at its own damage step. Merlons break off one by one.
  wall(
    L,
    "x",
    WALL_CENTER,
    south,
    SOUTH_SEGMENTS,
    [{ at: -0.21, broken: 4 }, { at: -0.07 }, { at: 0.07 }, { at: 0.21, broken: 1 }],
    1,
  );
  wall(
    L,
    "z",
    WALL_CENTER,
    east,
    EAST_SEGMENTS,
    [{ at: -0.21, broken: 2 }, { at: -0.07 }, { at: 0.07, broken: 2 }, { at: 0.21, broken: 2 }],
    1,
  );
  wall(
    L,
    "x",
    -WALL_CENTER,
    north,
    NORTH_SEGMENTS,
    [{ at: -0.21 }, { at: -0.07, broken: 2 }, { at: 0.07, broken: 3 }, { at: 0.21 }],
    -1,
  );
  // West wall: two pieces and a lintel over the gate.
  wall(L, "z", -WALL_CENTER, west, WEST_SEGMENTS, [{ at: -0.22 }, { at: 0.22, broken: 6 }], -1);
  const lintelH = west - GATE_HEIGHT;
  const lintel = L.at(0, 8);
  lintel.add(prim.box(WALL_THICK, lintelH, GATE_HALF_WIDTH * 2 + 0.01), C.stone, { x: -WALL_CENTER, y: GATE_HEIGHT + lintelH / 2, z: 0 });
  lintel.add(prim.box(WALL_THICK + 0.02, 0.03, GATE_HALF_WIDTH * 2 + 0.03), C.stoneLight, { x: -WALL_CENTER, y: west - 0.015, z: 0 });
  for (const z of [-0.1, 0, 0.1]) lintel.add(prim.box(0.1, 0.06, 0.07), C.stone, { x: -WALL_CENTER, y: west + 0.03, z });
  lintel.add(prim.box(WALL_THICK + 0.016, 0.07, 0.045), C.gold, { x: -WALL_CENTER, y: GATE_HEIGHT + 0.045, z: 0 });
  for (let i = -3; i <= 3; i++) {
    lintel.add(prim.cone(0.011, 0.07, 4), C.iron, { x: -WALL_CENTER + 0.02, y: GATE_HEIGHT - 0.03, z: i * 0.04, rz: Math.PI });
  }
  lintel.add(prim.box(0.016, 0.02, GATE_HALF_WIDTH * 2), C.iron, { x: -WALL_CENTER + 0.02, y: GATE_HEIGHT, z: 0 });
  // The arch falls in step 8: a heap of stones in the gateway.
  const fallen = L.at(8);
  fallen.add(prim.box(0.1, 0.1, 0.2), C.stone, { x: -WALL_CENTER + 0.03, y: 0.06, z: 0.02, ry: 0.3, rz: 0.25 });
  fallen.add(prim.box(0.09, 0.07, 0.14), C.stoneDark, { x: -WALL_CENTER + 0.09, y: 0.045, z: -0.05, ry: -0.4 });
  fallen.add(prim.box(0.14, 0.04, 0.09), C.char, { x: -WALL_CENTER - 0.02, y: 0.1, z: -0.03, rz: -0.5 });
  rubble(fallen, -WALL_CENTER + 0.05, 0, 9, 9, 0.18);
  // Jamb pillars stay standing. The chamfered corners of the arch go with the arch.
  for (const sz of [-1, 1]) {
    body.add(prim.box(WALL_THICK + 0.014, GATE_HEIGHT - 0.04, 0.026), C.stoneLight, {
      x: -WALL_CENTER,
      y: (GATE_HEIGHT - 0.04) / 2 + 0.02,
      z: sz * (GATE_HALF_WIDTH + 0.012),
    });
  }
  const chamfer = L.at(0, 8);
  for (const sz of [-1, 1]) {
    chamfer.add(prim.box(WALL_THICK, 0.075, 0.075), C.stone, { x: -WALL_CENTER, y: GATE_HEIGHT - 0.02, z: sz * (GATE_HALF_WIDTH - 0.028), rx: Math.PI / 4 });
  }

  // The two gate leaves, swung open into the courtyard. The south one is torn off its hinges in step 5.
  const LEAF_FALLS = 5;
  for (const sz of [-1, 1]) {
    const hingeX = -WALL_CENTER + 0.05;
    const hingeZ = sz * GATE_HALF_WIDTH;
    const turn = sz * (Math.PI / 2 - 1.15);
    const dirX = Math.sin(1.15);
    const dirZ = -sz * Math.cos(1.15);
    const half = 0.085;
    const cx = hingeX + dirX * half;
    const cz = hingeZ + dirZ * half;
    const target = sz === 1 ? L.at(0, LEAF_FALLS) : body;
    target.add(prim.box(0.16, 0.33, 0.026), C.wood, { x: cx, y: 0.165, z: cz, ry: turn });
    for (const y of [0.08, 0.25]) target.add(prim.box(0.165, 0.028, 0.032), C.iron, { x: cx, y, z: cz, ry: turn });
    if (sz === 1) {
      const down = L.at(LEAF_FALLS, END);
      down.add(prim.box(0.16, 0.026, 0.33), C.woodDark, { x: -WALL_CENTER + 0.16, y: 0.026, z: 0.12, ry: 0.5, rx: 0.1 });
      down.add(prim.box(0.165, 0.032, 0.028), C.iron, { x: -WALL_CENTER + 0.16, y: 0.04, z: 0.12, ry: 0.5 });
      down.add(prim.box(0.04, 0.2, 0.026), C.woodDark, { x: -WALL_CENTER + 0.1, y: 0.12, z: 0.2, rz: 0.2, ry: -0.3 });
    }
  }

  // ---- Towers. Each loses its roof, then its top, then falls to a stump. The blue roofs belong to the plain castle.
  for (const t of TOWERS) {
    towerBody(L.at(0, t.topBroken), t.x, t.z, t.h);
    towerRoof(L.at(0, t.slump, "base"), t.x, t.z, t.h);
    towerRoof(L.at(t.slump, t.roofLost, "base"), t.x, t.z, t.h, true);
    if (t.roofLost < t.topBroken) brokenRoof(L.at(t.roofLost, t.topBroken), t.x, t.z, t.h);
    if (t.topBroken < RUIN) {
      const top = L.at(t.topBroken, RUIN);
      jaggedTop(top, t.x, t.z, t.h * 0.62, t.x * 3);
      top.add(prim.cyl(TOWER_RADIUS + 0.015, TOWER_RADIUS + 0.02, 0.06, 8), C.stoneDark, { x: t.x, y: 0.03, z: t.z });
      rubble(top, t.x + 0.1, t.z + 0.1, 6, t.z * 5, 0.1);
    }
    // The ruin: a stump with a ragged rim.
    const ruin = L.at(RUIN);
    ruin.add(prim.cyl(TOWER_RADIUS + 0.015, TOWER_RADIUS + 0.02, 0.06, 8), C.stoneDark, { x: t.x, y: 0.03, z: t.z });
    jaggedTop(ruin, t.x, t.z, 0.17 + (t.id === "nw" ? 0.09 : t.id === "se" ? 0 : 0.04), t.z * 7);
    rubble(ruin, t.x + 0.12, t.z + 0.1, 8, t.x * 9 + t.z, 0.13);
    rubble(ruin, t.x - 0.1, t.z + 0.1, 4, t.x * 4, 0.1);
  }

  // ---- The keep, with its door, windows and roof. The roof caves in, then the top of the keep falls.
  const { x: kx, z: kz, w: kw, d: kd, h: kh } = KEEP;
  const keepWhole = L.at(0, KEEP_TOP_FALLS);
  keepWhole.add(prim.box(kw, kh, kd), C.stone, { x: kx, y: kh / 2, z: kz });
  keepWhole.add(prim.box(kw + 0.03, 0.03, kd + 0.03), C.stoneLight, { x: kx, y: kh * 0.58, z: kz });
  keepWhole.add(prim.box(kw + 0.045, 0.035, kd + 0.045), C.stoneLight, { x: kx, y: kh + 0.0175, z: kz });
  const roofBase = kh + 0.035;
  const doorZ = kz + kd / 2;
  // Door on the south face: stone frame, dark wood, iron straps.
  keepWhole.add(prim.box(0.12, 0.2, 0.014), C.stoneLight, { x: kx, y: 0.1, z: doorZ + 0.004 });
  keepWhole.add(prim.box(0.088, 0.17, 0.016), C.woodDark, { x: kx, y: 0.087, z: doorZ + 0.008 });
  keepWhole.add(prim.cyl(0.044, 0.044, 0.016, 6), C.woodDark, { x: kx, y: 0.172, z: doorZ + 0.008, rx: Math.PI / 2 });
  for (const y of [0.05, 0.12]) keepWhole.add(prim.box(0.09, 0.012, 0.018), C.iron, { x: kx, y, z: doorZ + 0.01 });
  for (const wy of [kh * 0.4, kh * 0.78]) {
    for (const wx of [-0.08, 0.08]) keepWhole.add(prim.box(0.034, 0.075, 0.012), C.iron, { x: kx + wx, y: wy, z: doorZ + 0.003 });
    keepWhole.add(prim.box(0.034, 0.075, 0.012), C.iron, { x: kx + kw / 2, y: wy, z: kz - 0.05, ry: Math.PI / 2 });
    keepWhole.add(prim.box(0.034, 0.075, 0.012), C.iron, { x: kx + kw / 2, y: wy, z: kz + 0.05, ry: Math.PI / 2 });
  }
  body.add(prim.box(kw + 0.03, 0.05, kd + 0.03), C.stoneDark, { x: kx, y: 0.025, z: kz });
  // Roof (plain castle only): the whole pyramid, then a caved-in one, then nothing.
  const roof = L.at(0, KEEP_ROOF_FALLS, "base");
  roof.add(prim.cone(0.255, KEEP_ROOF_HEIGHT, 4), C.roof, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT / 2, z: kz, ry: Math.PI / 4 });
  roof.add(prim.cone(0.27, 0.05, 4), C.roofDark, { x: kx, y: roofBase + 0.04, z: kz, ry: Math.PI / 4 });
  // The flag pole and the gold ball, until the pole snaps in step 8.
  const pole = L.at(0, KEEP_TOP_FALLS, "base");
  pole.add(prim.cyl(0.012, 0.012, 0.3, 5), C.woodDark, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.12, z: kz });
  pole.add(prim.sphere(0.022, 6, 4), C.gold, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.28, z: kz });
  const snapped = L.at(KEEP_TOP_FALLS, END);
  snapped.add(prim.cyl(0.012, 0.012, 0.16, 5), C.woodDark, { x: kx - 0.04, y: 0.34, z: kz + 0.1, rz: 1.2, rx: 0.3 });
  // The caved-in roof: a low charred pyramid with rafters sticking out.
  const cave = L.at(KEEP_ROOF_FALLS, KEEP_TOP_FALLS);
  cave.add(prim.cone(0.255, 0.12, 4), C.char, { x: kx, y: roofBase + 0.06, z: kz, ry: Math.PI / 4 });
  cave.add(prim.cone(0.2, 0.13, 4), C.roof, { x: kx + 0.05, y: roofBase + 0.05, z: kz + 0.06, ry: Math.PI / 4 + 0.2, rz: 0.3 });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + 0.3;
    cave.add(prim.box(0.024, 0.26, 0.024), C.woodDark, {
      x: kx + Math.cos(a) * 0.09,
      y: roofBase + 0.14,
      z: kz + Math.sin(a) * 0.09,
      rx: Math.cos(a) * 0.6,
      rz: -Math.sin(a) * 0.6,
    });
  }
  // The top of the keep falls: a shorter, jagged shell.
  const lowKeep = L.at(KEEP_TOP_FALLS, RUIN);
  const lowH = kh * 0.66;
  lowKeep.add(prim.box(kw, lowH, kd), C.stone, { x: kx, y: lowH / 2, z: kz });
  lowKeep.add(prim.box(kw - 0.03, 0.02, kd - 0.03), C.char, { x: kx, y: lowH + 0.01, z: kz });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const height = 0.05 + ((i * 0.6) % 1) * 0.1;
    lowKeep.add(prim.box(0.09, height, 0.07), i % 2 ? C.stoneDark : C.stone, { x: kx + Math.cos(a) * 0.1, y: lowH + height / 2, z: kz + Math.sin(a) * 0.1, ry: a });
  }
  lowKeep.add(prim.box(0.12, 0.2, 0.014), C.stoneLight, { x: kx, y: 0.1, z: doorZ + 0.004 });
  lowKeep.add(prim.box(0.088, 0.17, 0.016), C.char, { x: kx, y: 0.087, z: doorZ + 0.008 });
  rubble(lowKeep, kx + 0.1, kz + 0.2, 8, 3, 0.12);
  rubble(lowKeep, kx - 0.16, kz + 0.14, 5, 5, 0.1);
  // The ruin of the keep: a shell at about knee height.
  const keepRuin = L.at(RUIN);
  const ruinH = 0.24;
  keepRuin.add(prim.box(kw, ruinH, kd), C.stoneDark, { x: kx, y: ruinH / 2, z: kz });
  keepRuin.add(prim.box(kw - 0.04, 0.02, kd - 0.04), C.char, { x: kx, y: ruinH + 0.01, z: kz });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const height = 0.03 + ((i * 0.7) % 1) * 0.07;
    keepRuin.add(prim.box(0.08, height, 0.06), i % 2 ? C.stone : C.stoneDark, { x: kx + Math.cos(a) * 0.11, y: ruinH + height / 2, z: kz + Math.sin(a) * 0.11, ry: a });
  }
  keepRuin.add(prim.box(0.12, 0.18, 0.014), C.char, { x: kx, y: 0.09, z: doorZ + 0.004 });
  rubble(keepRuin, kx, kz + 0.22, 10, 21, 0.2);
  rubble(keepRuin, kx + 0.2, kz + 0.1, 6, 22, 0.1);

  // ---- Courtyard props: barrels and a crate in the corner the camera sees clearly.
  for (const [bx, bz] of [
    [-0.31, -0.31],
    [-0.23, -0.34],
  ] as const) {
    body.add(prim.cyl(0.04, 0.045, 0.085, 7), C.wood, { x: bx, y: 0.055, z: bz });
    body.add(prim.cyl(0.046, 0.046, 0.012, 7), C.iron, { x: bx, y: 0.04, z: bz });
    body.add(prim.cyl(0.046, 0.046, 0.012, 7), C.iron, { x: bx, y: 0.075, z: bz });
  }
  body.add(prim.box(0.08, 0.08, 0.08), C.wood, { x: -0.33, y: 0.052, z: -0.2, ry: 0.4 });
  body.add(prim.box(0.084, 0.012, 0.084), C.woodDark, { x: -0.33, y: 0.096, z: -0.2, ry: 0.4 });

  // Torch brackets on the gate wall and either side of the keep door.
  const torches: Spot[] = [
    { x: -WALL_CENTER + 0.075, y: 0.37, z: -0.235 },
    { x: -WALL_CENTER + 0.075, y: 0.37, z: 0.235 },
    { x: kx - 0.1, y: 0.22, z: doorZ + 0.03 },
    { x: kx + 0.1, y: 0.22, z: doorZ + 0.03 },
  ];
  torches.forEach((t, i) => {
    // The two beside the keep door are lost with the keep.
    const target = i < 2 ? body : L.at(0, KEEP_TOP_FALLS);
    target.add(prim.box(0.02, 0.1, 0.02), C.woodDark, { x: t.x, y: t.y - 0.05, z: t.z });
    target.add(prim.cyl(0.022, 0.014, 0.03, 5), C.iron, { x: t.x, y: t.y - 0.005, z: t.z });
  });
  // Hanging banner rods on the gate wall.
  const banners: Spot[] = [
    { x: -WALL_CENTER + 0.05, y: 0.46, z: -0.3 },
    { x: -WALL_CENTER + 0.05, y: 0.46, z: 0.3 },
  ];
  for (const b of banners) body.add(prim.box(0.016, 0.014, 0.13), C.gold, { x: b.x - 0.004, y: b.y + 0.015, z: b.z });

  // ---- Marks: cracks, soot and loose stones. Each one ends where the part it sits on falls.
  const southPlane = WALL_CENTER + WALL_THICK / 2 + 0.005;
  const eastPlane = WALL_CENTER + WALL_THICK / 2 + 0.005;
  const keepSouth = kz + kd / 2 + 0.006;
  const keepEast = kx + kw / 2 + 0.006;
  const gateInner = -WALL_CENTER + WALL_THICK / 2 + 0.006;
  const towerSouth = (id: TowerId): number => TOWERS.find((t) => t.id === id)!.z + TOWER_RADIUS + 0.005;
  const towerEast = (id: TowerId): number => TOWERS.find((t) => t.id === id)!.x + TOWER_RADIUS + 0.005;
  const topOf = (id: TowerId): number => TOWERS.find((t) => t.id === id)!.topBroken;

  // 1: a long crack and a big sooty patch on the south wall (the right-hand segment stands until the end).
  crack(L.at(1, RUIN), "south", southPlane, 0.3, 0.3, CRACK_C, 0.03);
  blot(L.at(1, RUIN), "south", southPlane, 0.34, 0.2, 0.26, 0.26);
  rubble(L.at(1, END), 0.25, 0.3, 4, 1, 0.08);
  // 2: the south-east tower cracks, the east wall cracks.
  crack(L.at(2, topOf("se")), "south", towerSouth("se"), 0.4, 0.46, CRACK_B, 0.03);
  crack(L.at(2, RUIN), "east", eastPlane, 0.34, 0.3, CRACK_C, 0.03);
  blot(L.at(2, RUIN), "east", eastPlane, 0.3, 0.2, 0.2, 0.2);
  rubble(L.at(2, END), 0.12, 0.28, 4, 2, 0.08);
  // 3: the keep cracks and is scorched, soot on the gate wall, the north-east tower cracks.
  crack(L.at(3, KEEP_TOP_FALLS), "south", keepSouth, kx - 0.07, 0.58, CRACK_C, 0.03);
  blot(L.at(3, RUIN), "east", gateInner, -0.3, 0.2, 0.13, 0.1);
  crack(L.at(3, topOf("ne")), "south", towerSouth("ne"), 0.42, 0.42, CRACK_B, 0.03);
  rubble(L.at(3, END), -0.12, -0.3, 5, 3, 0.1);
  const slope = Math.atan2(KEEP_ROOF_HEIGHT, 0.18);
  const onSouthSlope = (t: number, along: number): { x: number; y: number; z: number } => ({
    x: kx + along,
    y: roofBase + KEEP_ROOF_HEIGHT * (1 - t) + 0.008,
    z: kz + 0.18 * t + 0.004,
  });
  const burnt = onSouthSlope(0.45, -0.03);
  L.at(3, KEEP_ROOF_FALLS, "base").add(prim.box(0.12, 0.009, 0.11), C.char, { x: burnt.x, y: burnt.y, z: burnt.z, rx: slope });
  // 4: the roof burns through, the south-west tower cracks, more soot.
  const hole = onSouthSlope(0.62, 0.04);
  L.at(4, KEEP_ROOF_FALLS, "base").add(prim.box(0.08, 0.011, 0.07), 0x14110f, { x: hole.x, y: hole.y + 0.004, z: hole.z, rx: slope });
  crack(L.at(4, RUIN), "south", towerSouth("sw"), -0.42, 0.5, CRACK_A, 0.03);
  blot(L.at(4, KEEP_TOP_FALLS), "south", keepSouth, kx + 0.08, 0.3, 0.1, 0.18);
  crack(L.at(4, EAST_SEGMENTS[0].collapse), "east", eastPlane, -0.42, 0.28, CRACK_A, 0.03);
  rubble(L.at(4, END), -0.28, -0.12, 5, 4, 0.1);
  // 5: bigger cracks in the keep.
  crack(L.at(5, KEEP_TOP_FALLS), "east", keepEast, kz + 0.04, 0.5, CRACK_C, 0.03);
  rubble(L.at(5, END), -0.05, 0.18, 5, 7, 0.1);
  // 6: the gate wall splits.
  crack(L.at(6, RUIN), "east", gateInner, 0.2, 0.3, CRACK_A, 0.03);
  blot(L.at(6, RUIN), "east", gateInner, 0.3, 0.2, 0.14, 0.12);
  blot(L.at(6, KEEP_TOP_FALLS), "south", keepSouth, kx + 0.08, 0.3, 0.1, 0.18);
  rubble(L.at(6, END), -0.32, 0.12, 5, 8, 0.1);
  // 7: the wall by the north-east tower is scorched through.
  blot(L.at(7, RUIN), "east", towerEast("ne"), -0.42, 0.45, 0.14, 0.2);
  rubble(L.at(7, END), 0.3, 0.02, 5, 9, 0.1);
  // 10: ruins everywhere: blackened ground and more rubble.
  const ground = L.at(RUIN);
  ground.add(prim.box(0.78, 0.014, 0.78), C.char, { y: 0.012 });
  ground.add(prim.box(0.3, 0.016, 0.22), C.scorch, { x: 0.1, y: 0.013, z: 0.1, ry: 0.4 });
  rubble(ground, -0.1, 0.1, 8, 31, 0.2);
  rubble(ground, 0.1, -0.35, 6, 32, 0.15);

  const grand = addGrandCastle(L, { roofBase, kx, kz, kw, kd, kh, doorZ, slope });

  const flagMount: Spot = { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.25, z: kz };

  // ---- Smoke and fire. Each follows the part of the castle it burns on, so it stops when that part falls.
  const smoke: FortressModel["smoke"] = [
    { at: { x: 0.3, y: south + 0.05, z: WALL_CENTER }, from: 1, until: RUIN },
    { at: { x: WALL_CENTER, y: east + 0.05, z: 0.3 }, from: 2, until: RUIN },
    { at: { x: kx, y: roofBase + 0.12, z: kz + 0.1 }, from: 3, until: KEEP_ROOF_FALLS, tier: "base" },
    { at: { x: kx, y: roofBase + 0.2, z: kz }, from: KEEP_ROOF_FALLS, until: KEEP_TOP_FALLS, heavy: true },
    { at: { x: kx, y: lowH + 0.1, z: kz }, from: KEEP_TOP_FALLS, until: RUIN, heavy: true },
    { at: { x: kx, y: ruinH + 0.1, z: kz }, from: RUIN, until: END, heavy: true },
    { at: { x: -0.05, y: north + 0.05, z: -WALL_CENTER }, from: 5, until: RUIN },
    ...grand.smoke,
  ];
  const fire: FortressModel["fire"] = [
    { at: { x: kx + 0.04, y: roofBase + 0.14, z: kz + 0.08 }, from: 4, until: KEEP_ROOF_FALLS, size: 1, tier: "base" },
    { at: { x: kx, y: roofBase + 0.12, z: kz }, from: KEEP_ROOF_FALLS, until: KEEP_TOP_FALLS, size: 1.5 },
    { at: { x: kx, y: lowH + 0.08, z: kz }, from: KEEP_TOP_FALLS, until: RUIN, size: 1.7 },
    { at: { x: kx, y: ruinH + 0.09, z: kz }, from: RUIN, until: END, size: 1.9 },
    { at: { x: -0.05, y: north + 0.06, z: -WALL_CENTER }, from: 5, until: RUIN, size: 0.8 },
    { at: { x: -WALL_CENTER + 0.06, y: 0.14, z: 0 }, from: 8, until: END, size: 1 },
    ...grand.fire,
  ];
  for (const t of TOWERS) {
    const crown = t.h + CROWN_HEIGHT;
    smoke.push({ at: { x: t.x, y: crown + 0.1, z: t.z }, from: t.roofLost, until: t.topBroken });
    fire.push({ at: { x: t.x, y: crown + 0.14, z: t.z }, from: t.roofLost, until: t.topBroken, size: 1 });
    if (t.topBroken < RUIN) {
      smoke.push({ at: { x: t.x, y: t.h * 0.62 + 0.15, z: t.z }, from: t.topBroken, until: RUIN });
      fire.push({ at: { x: t.x, y: t.h * 0.62 + 0.18, z: t.z }, from: t.topBroken, until: RUIN, size: 1.25 });
    }
    smoke.push({ at: { x: t.x, y: 0.3, z: t.z }, from: RUIN, until: END, heavy: true });
    fire.push({ at: { x: t.x, y: 0.3, z: t.z }, from: RUIN, until: END, size: 1.4 });
  }

  return {
    layers: L.build(),
    torches,
    flagMount,
    banners,
    smoke,
    fire,
    grandTorches: grand.torches,
    grandFlagMount: grand.flagMount,
    grandBanners: grand.banners,
    height: grand.flagMount.y + 0.1,
  };
}

/**
 * A strip of cloth along +x from the origin, centred on y = 0. `kind` says how torn it is.
 * Full cloth has a gold hem. Torn cloth has a ragged lower edge. A rag is a couple of shreds.
 */
export function clothGeometry(kind: "full" | "torn" | "rag", length: number, height: number, color: number, trim: number): THREE.BufferGeometry {
  const s = new Shape();
  const t = 0.012;
  if (kind === "full") {
    s.add(prim.box(length, height, t), color, { x: length / 2 });
    s.add(prim.box(length, height * 0.14, t + 0.004), trim, { x: length / 2, y: height * 0.43 });
  } else if (kind === "torn") {
    s.add(prim.box(length, height * 0.5, t), color, { x: length / 2, y: height * 0.25 });
    s.add(prim.box(length * 0.72, height * 0.26, t), color, { x: length * 0.36, y: -height * 0.13 });
    s.add(prim.box(length * 0.34, height * 0.2, t), color, { x: length * 0.17 + length * 0.4, y: -height * 0.05, z: 0.002 });
    s.add(prim.box(length * 0.4, height * 0.16, t), color, { x: length * 0.2, y: -height * 0.34, rz: 0.12 });
    s.add(prim.box(length, height * 0.1, t + 0.004), trim, { x: length / 2, y: height * 0.45 });
  } else {
    s.add(prim.box(length * 0.8, height * 0.3, t), color, { x: length * 0.4, y: height * 0.3, rz: -0.12 });
    s.add(prim.box(length * 0.3, height * 0.26, t), color, { x: length * 0.15, y: -height * 0.05 });
    s.add(prim.box(length * 0.14, height * 0.3, t), color, { x: length * 0.45, y: -height * 0.2, rz: 0.2 });
  }
  return s.build();
}
