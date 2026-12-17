import { BASE_COLORS as C } from "./config";
import { prim } from "./geometry";
import {
  CROWN_HEIGHT,
  EAST_SEGMENTS,
  END,
  KEEP_ROOF_FALLS,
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
  brokenRoof,
  jaggedTop,
  rubble,
  towerBody,
  towerRoof,
  type FortressModel,
  type Spot,
  type WallSegment,
} from "./fortress-parts";

/**
 * The castle after the upgrade (wave 10 cleared): the same fortress, grown. Golden roofs and trim, three more
 * towers, a second storey on the keep with a taller gold roof and a bigger flag, walls with a second skin and a
 * gold coping, golden braziers and big banners. Everything here is `grand`: it is drawn only after the upgrade.
 *
 * It is damaged like the rest, and then more: the gold goes dull and the coping breaks at step 6, the extra
 * towers fall at steps 5, 6 and 7, and the second storey of the keep falls with its roof at step 6.
 */

export interface GrandContext {
  readonly roofBase: number;
  readonly kx: number;
  readonly kz: number;
  readonly kw: number;
  readonly kd: number;
  readonly kh: number;
  readonly doorZ: number;
  readonly slope: number;
}

export interface GrandParts {
  smoke: FortressModel["smoke"];
  fire: FortressModel["fire"];
  torches: FortressModel["grandTorches"];
  flagMount: Spot;
  banners: FortressModel["grandBanners"];
}

/** The towers the upgrade adds, in the middle of three walls. They are slimmer than the corner towers. */
const EXTRA_TOWERS = [
  { id: "e", x: 0.47, z: 0.02, h: 0.66, r: 0.105, slump: 3, roofLost: 4, topBroken: 5 },
  { id: "s", x: 0.0, z: 0.47, h: 0.48, r: 0.1, slump: 4, roofLost: 5, topBroken: 6 },
  { id: "n", x: 0.02, z: -0.47, h: 0.72, r: 0.105, slump: 5, roofLost: 6, topBroken: 7 },
] as const;

/** The step at which the gold coping breaks. After it the walls have plain stone on top, and the gold is dull. */
const GOLD_BREAKS = 6;

export function addGrandCastle(L: Layers, ctx: GrandContext): GrandParts {
  const { kx, kz, kw, kd, kh, slope } = ctx;
  const { north, east, south, west } = WALL_HEIGHT;
  const smoke: GrandParts["smoke"] = [];
  const fire: GrandParts["fire"] = [];

  // ---- A step around the outside, which makes the whole castle sit wider. Open at the gate.
  const plinth = L.at(0, RUIN, "grand");
  plinth.add(prim.box(1.12, 0.05, 0.075), C.stoneLight, { z: -0.545, y: 0.025 });
  plinth.add(prim.box(1.12, 0.05, 0.075), C.stoneLight, { z: 0.545, y: 0.025 });
  plinth.add(prim.box(0.075, 0.05, 1.12), C.stoneLight, { x: 0.545, y: 0.025 });
  for (const sz of [-1, 1]) plinth.add(prim.box(0.075, 0.05, 0.4), C.stoneLight, { x: -0.545, y: 0.025, z: sz * 0.36 });

  // ---- Walls with a second skin on the outside and a gold coping that breaks at step 6.
  const sheath = (axis: "x" | "z", fixed: number, height: number, segs: readonly WallSegment[], outer: 1 | -1, closeToGate = false): void => {
    const out = WALL_THICK / 2 + 0.03;
    for (const seg of segs) {
      const len = seg.b - seg.a - (closeToGate ? 0.02 : 0);
      const mid = (seg.a + seg.b) / 2;
      const skin = L.at(0, seg.collapse, "grand");
      const gold = L.at(0, Math.min(seg.collapse, GOLD_BREAKS), "grand", true);
      const stoneTop = L.at(GOLD_BREAKS, seg.collapse, "grand");
      if (axis === "x") {
        skin.add(prim.box(len, height, 0.06), C.stoneLight, { x: mid, y: height / 2, z: fixed + outer * out });
        skin.add(prim.box(len, 0.04, 0.075), C.stoneDark, { x: mid, y: 0.02, z: fixed + outer * out });
        gold.add(prim.box(len + 0.02, 0.03, 0.2), C.goldBright, { x: mid, y: height + 0.015, z: fixed + outer * 0.02 });
        stoneTop.add(prim.box(len + 0.02, 0.022, 0.2), C.stoneLight, { x: mid, y: height + 0.011, z: fixed + outer * 0.02, rz: 0.04 });
      } else {
        skin.add(prim.box(0.06, height, len), C.stoneLight, { x: fixed + outer * out, y: height / 2, z: mid });
        skin.add(prim.box(0.075, 0.04, len), C.stoneDark, { x: fixed + outer * out, y: 0.02, z: mid });
        gold.add(prim.box(0.2, 0.03, len + 0.02), C.goldBright, { x: fixed + outer * 0.02, y: height + 0.015, z: mid });
        stoneTop.add(prim.box(0.2, 0.022, len + 0.02), C.stoneLight, { x: fixed + outer * 0.02, y: height + 0.011, z: mid, rx: 0.04 });
      }
    }
  };
  sheath("x", WALL_CENTER, south, SOUTH_SEGMENTS, 1);
  sheath("z", WALL_CENTER, east, EAST_SEGMENTS, 1);
  sheath("x", -WALL_CENTER, north, NORTH_SEGMENTS, -1);
  sheath("z", -WALL_CENTER, west, WEST_SEGMENTS, -1, true);

  // ---- Corner towers: golden roofs, and gold bands.
  for (const t of TOWERS) {
    towerRoof(L.at(0, t.slump, "grand", true), t.x, t.z, t.h, false, TOWER_RADIUS, C.roofGold, C.roofGoldDark, C.goldBright);
    towerRoof(L.at(t.slump, t.roofLost, "grand", true), t.x, t.z, t.h, true, TOWER_RADIUS, C.roofGold, C.roofGoldDark, C.goldBright);
    const gold = L.at(0, t.topBroken, "grand", true);
    gold.add(prim.cyl(TOWER_RADIUS + 0.008, TOWER_RADIUS + 0.008, 0.03, 8), C.goldBright, { x: t.x, y: t.h * 0.8, z: t.z });
    gold.add(prim.cyl(TOWER_RADIUS + 0.03, TOWER_RADIUS + 0.03, 0.02, 8), C.goldBright, { x: t.x, y: t.h + 0.01, z: t.z });
    gold.add(prim.cyl(TOWER_RADIUS + 0.008, TOWER_RADIUS + 0.008, 0.026, 8), C.goldDeep, { x: t.x, y: t.h * 0.3, z: t.z });
  }

  // ---- Three more towers. They fall one by one: east at step 5, south at 6, north at 7.
  for (const t of EXTRA_TOWERS) {
    const x = t.x;
    const z = t.z;
    towerBody(L.at(0, t.topBroken, "grand"), x, z, t.h, true, t.r);
    towerRoof(L.at(0, t.slump, "grand", true), x, z, t.h, false, t.r, C.roofGold, C.roofGoldDark, C.goldBright);
    towerRoof(L.at(t.slump, t.roofLost, "grand", true), x, z, t.h, true, t.r, C.roofGold, C.roofGoldDark, C.goldBright);
    const gold = L.at(0, t.topBroken, "grand", true);
    gold.add(prim.cyl(t.r + 0.008, t.r + 0.008, 0.03, 8), C.goldBright, { x, y: t.h * 0.78, z });
    gold.add(prim.cyl(t.r + 0.028, t.r + 0.028, 0.02, 8), C.goldBright, { x, y: t.h + 0.01, z });
    if (t.roofLost < t.topBroken) brokenRoof(L.at(t.roofLost, t.topBroken, "grand"), x, z, t.h, t.r);
    if (t.topBroken < RUIN) {
      const top = L.at(t.topBroken, RUIN, "grand");
      jaggedTop(top, x, z, t.h * 0.58, x * 5 + z, t.r);
      top.add(prim.cyl(t.r + 0.015, t.r + 0.02, 0.06, 8), C.stoneDark, { x, y: 0.03, z });
      rubble(top, x + 0.1, z + 0.08, 6, x * 7 + 3, 0.1);
      smoke.push({ at: { x, y: t.h * 0.58 + 0.15, z }, from: t.topBroken, until: RUIN, tier: "grand" });
      fire.push({ at: { x, y: t.h * 0.58 + 0.18, z }, from: t.topBroken, until: RUIN, size: 1.2, tier: "grand" });
    }
    const ruin = L.at(RUIN, END, "grand");
    ruin.add(prim.cyl(t.r + 0.015, t.r + 0.02, 0.06, 8), C.stoneDark, { x, y: 0.03, z });
    jaggedTop(ruin, x, z, 0.14, x * 3 - z, t.r);
    rubble(ruin, x + 0.1, z + 0.1, 6, x * 11 + 5, 0.12);
    smoke.push({ at: { x, y: t.h * 0.58 + 0.2, z }, from: t.roofLost, until: t.topBroken, tier: "grand" });
    fire.push({ at: { x, y: t.h + CROWN_HEIGHT + 0.14, z }, from: t.roofLost, until: t.topBroken, size: 1, tier: "grand" });
  }

  // ---- The keep gets a second storey, a tall gold roof and a bigger flag. All of it falls at step 6.
  const ledge = kh + 0.035;
  const storey = L.at(0, KEEP_ROOF_FALLS, "grand");
  storey.add(prim.box(kw - 0.02, 0.2, kd - 0.02), C.stoneLight, { x: kx, y: ledge + 0.1, z: kz });
  const upperGold = L.at(0, KEEP_ROOF_FALLS, "grand", true);
  upperGold.add(prim.box(kw + 0.02, 0.026, kd + 0.02), C.goldBright, { x: kx, y: ledge + 0.2 + 0.013, z: kz });
  upperGold.add(prim.box(kw + 0.02, 0.02, kd + 0.02), C.goldDeep, { x: kx, y: ledge + 0.04, z: kz });
  for (const wx of [-0.06, 0.06]) storey.add(prim.box(0.04, 0.09, 0.012), C.iron, { x: kx + wx, y: ledge + 0.1, z: kz + (kd - 0.02) / 2 + 0.002 });
  for (const wz of [-0.05, 0.05]) storey.add(prim.box(0.012, 0.09, 0.04), C.iron, { x: kx + (kw - 0.02) / 2 + 0.002, y: ledge + 0.1, z: kz + wz });
  const roofBase2 = ledge + 0.2 + 0.026;
  const roofH = 0.4;
  const crown = L.at(0, KEEP_ROOF_FALLS, "grand", true);
  crown.add(prim.cone(0.245, roofH, 4), C.roofGold, { x: kx, y: roofBase2 + roofH / 2, z: kz, ry: Math.PI / 4 });
  crown.add(prim.cone(0.265, 0.05, 4), C.roofGoldDark, { x: kx, y: roofBase2 + 0.03, z: kz, ry: Math.PI / 4 });
  crown.add(prim.cyl(0.013, 0.013, 0.34, 5), C.woodDark, { x: kx, y: roofBase2 + roofH + 0.12, z: kz });
  crown.add(prim.sphere(0.034, 6, 4), C.goldBright, { x: kx, y: roofBase2 + roofH + 0.3, z: kz });
  for (const [dx, dz] of [
    [0.19, 0.19],
    [-0.19, 0.19],
    [0.19, -0.19],
    [-0.19, -0.19],
  ] as const) {
    crown.add(prim.cone(0.026, 0.12, 4), C.goldBright, { x: kx + dx, y: roofBase2 + 0.05, z: kz + dz }); // roof-corner spikes
  }
  const flagMount: Spot = { x: kx, y: roofBase2 + roofH + 0.26, z: kz };
  // The roof burns the same way, on the higher roof.
  const half = 0.17;
  const onGoldSlope = (t: number, along: number): { x: number; y: number; z: number } => ({
    x: kx + along,
    y: roofBase2 + roofH * (1 - t) + 0.008,
    z: kz + half * t + 0.004,
  });
  const goldSlope = Math.atan2(roofH, half);
  const burnt = onGoldSlope(0.45, -0.03);
  L.at(3, KEEP_ROOF_FALLS, "grand").add(prim.box(0.12, 0.009, 0.11), C.char, { x: burnt.x, y: burnt.y, z: burnt.z, rx: goldSlope });
  const hole = onGoldSlope(0.62, 0.04);
  L.at(4, KEEP_ROOF_FALLS, "grand").add(prim.box(0.08, 0.011, 0.07), 0x14110f, { x: hole.x, y: hole.y + 0.004, z: hole.z, rx: goldSlope });
  void slope;
  smoke.push({ at: { x: kx, y: roofBase2 + 0.2, z: kz + 0.1 }, from: 3, until: KEEP_ROOF_FALLS, tier: "grand" });
  fire.push({ at: { x: kx + 0.04, y: roofBase2 + 0.22, z: kz + 0.08 }, from: 4, until: KEEP_ROOF_FALLS, size: 1.2, tier: "grand" });
  // What is left when the storey falls.
  rubble(L.at(KEEP_ROOF_FALLS, END, "grand"), kx + 0.12, kz + 0.2, 8, 41, 0.14);
  rubble(L.at(KEEP_ROOF_FALLS, END, "grand"), kx - 0.15, kz + 0.14, 5, 43, 0.1);
  L.at(KEEP_ROOF_FALLS, END, "grand").add(prim.cyl(0.013, 0.013, 0.18, 5), C.woodDark, { x: kx + 0.08, y: 0.4, z: kz + 0.18, rz: 1.1, rx: 0.4 });

  // ---- Golden braziers on the walls, and big banners on the outside.
  const torches: GrandParts["torches"] = [];
  const bowl = L.at(0, RUIN, "grand", true);
  for (const [bx, by, bz] of [
    [0.36, south + 0.03, WALL_CENTER + 0.02],
    [WALL_CENTER + 0.02, east + 0.03, 0.34],
    [0.3, north + 0.03, -WALL_CENTER - 0.02],
  ] as const) {
    bowl.add(prim.cyl(0.04, 0.026, 0.04, 6), C.goldBright, { x: bx, y: by + 0.05, z: bz });
    bowl.add(prim.cyl(0.012, 0.012, 0.05, 5), C.goldDeep, { x: bx, y: by + 0.025, z: bz });
    torches.push({ at: { x: bx, y: by + 0.07, z: bz }, until: RUIN });
  }
  const banners: GrandParts["banners"] = [
    { at: { x: 0.34, y: 0.34, z: WALL_CENTER + WALL_THICK / 2 + 0.06 + 0.014 }, face: "south", until: RUIN },
    { at: { x: WALL_CENTER + WALL_THICK / 2 + 0.06 + 0.014, y: 0.36, z: 0.3 }, face: "east", until: RUIN },
  ];
  const rods = L.at(0, RUIN, "grand", true);
  rods.add(prim.box(0.15, 0.016, 0.016), C.goldBright, { x: banners[0].at.x, y: banners[0].at.y + 0.012, z: banners[0].at.z });
  rods.add(prim.box(0.016, 0.016, 0.15), C.goldBright, { x: banners[1].at.x, y: banners[1].at.y + 0.012, z: banners[1].at.z });

  return { smoke, fire, torches, flagMount, banners };
}
