import * as THREE from "three";
import { BASE_COLORS as C, BASE_DAMAGE_STEPS } from "./config";
import { Shape, prim } from "./geometry";

/**
 * The base fortress, built from boxes and cylinders. Everything is in tile space: the origin is the
 * centre of the base tile at path level, x runs east (towards higher columns) and z runs south.
 *
 * The camera looks from the south-east, so the east and south faces are the ones the player sees. The
 * gate is in the west wall because the path arrives from the west. From the camera it is seen from the
 * courtyard side, which is why the east and south walls are kept low.
 */

export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** What one damage step adds (`damage`) and what it takes away (`intact`). */
export interface StageGeometry {
  /** Shown while fewer than `k` damage steps have happened. Null when nothing is replaced. */
  intact: THREE.BufferGeometry | null;
  /** Shown from `k` damage steps on. */
  damage: THREE.BufferGeometry | null;
}

export interface FortressModel {
  /** Walls, towers, keep: always there. */
  body: THREE.BufferGeometry;
  /** Index k (1 to BASE_DAMAGE_STEPS) is what changes at k damage steps. Index 0 is unused. */
  stages: StageGeometry[];
  torches: Spot[];
  /** Where the flag pole ends. The flag hangs from here. */
  flagMount: Spot;
  /** Hanging banners on the gate wall: where they are and which way they face. */
  banners: Spot[];
  /** Places smoke rises from once this many damage steps have happened. */
  smoke: { at: Spot; from: number }[];
  /** Places fire burns from once this many damage steps have happened. */
  fire: { at: Spot; from: number; size: number }[];
  /** Height of the tallest part, for the click target. */
  height: number;
}

/** Wall layout. All walls are 0.09 thick, with their centre line 0.455 from the middle. */
const WALL_CENTER = 0.455;
const WALL_THICK = 0.09;
const WALL_HEIGHT = { north: 0.4, east: 0.36, south: 0.34, west: 0.56 } as const;
const GATE_HALF_WIDTH = 0.16;
const GATE_HEIGHT = 0.36;

const TOWERS = [
  { id: "nw", x: -0.42, z: -0.42, h: 0.86 },
  { id: "sw", x: -0.42, z: 0.42, h: 0.78 },
  { id: "ne", x: 0.42, z: -0.42, h: 0.7 },
  { id: "se", x: 0.42, z: 0.42, h: 0.58 },
] as const;
type TowerId = (typeof TOWERS)[number]["id"];

const TOWER_RADIUS = 0.135;
const ROOF_HEIGHT = 0.3;
const CROWN_HEIGHT = 0.07;

const KEEP = { x: 0.2, z: -0.1, w: 0.3, d: 0.3, h: 0.62 } as const;
const KEEP_ROOF_HEIGHT = 0.3;

const MERLON_POSITIONS = [-0.21, -0.07, 0.07, 0.21];
const WEST_MERLONS = [-0.22, -0.1, 0, 0.1, 0.22];

/** Which merlons break, and at which damage step. wall letter + index into that wall's merlon list. */
const BROKEN_MERLONS: Record<string, number> = {
  "n2": 3,
  "e1": 4,
  "s3": 5,
  "n0": 6,
  "w1": 7,
  "e3": 8,
  "s0": 9,
  "w3": 10,
};

type Face = "south" | "east";

/**
 * A thin line segment lying on a wall face, for cracks. `along` is the position along the face
 * (x for the south face, z for the east face), `v` the height, `plane` how far out the face is.
 * Points are (u, v) offsets: u runs to the right as seen from the camera.
 */
function crack(
  shape: Shape,
  face: Face,
  plane: number,
  along: number,
  v: number,
  points: readonly (readonly [number, number])[],
  width = 0.014,
  color: number = C.crack,
): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const [u0, v0] = points[i];
    const [u1, v1] = points[i + 1];
    const du = u1 - u0;
    const dv = v1 - v0;
    const length = Math.hypot(du, dv) + 0.006;
    const mu = (u0 + u1) / 2;
    const mv = (v0 + v1) / 2;
    const angle = Math.atan2(dv, du);
    if (face === "south") {
      shape.add(prim.box(length, width, 0.012), color, { x: along + mu, y: v + mv, z: plane, rz: angle });
    } else {
      shape.add(prim.box(length, width, 0.012), color, { x: plane, y: v + mv, z: along - mu, rz: angle, ry: Math.PI / 2 });
    }
  }
}

/** A flat dark patch on a wall face: soot from a hit. */
function blot(shape: Shape, face: Face, plane: number, along: number, v: number, w: number, h: number, color: number = C.scorch): void {
  if (face === "south") shape.add(prim.box(w, h, 0.01), color, { x: along, y: v, z: plane });
  else shape.add(prim.box(w, h, 0.01), color, { x: plane, y: v, z: along, ry: Math.PI / 2 });
}

const CRACK_A: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.025, -0.03],
  [0.008, -0.062],
  [0.04, -0.09],
  [0.034, -0.13],
];
const CRACK_B: readonly (readonly [number, number])[] = [
  [0, 0],
  [-0.03, -0.025],
  [-0.012, -0.06],
  [-0.045, -0.085],
];
const CRACK_C: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.04, -0.02],
  [0.05, -0.06],
  [0.09, -0.07],
  [0.1, -0.11],
  [0.14, -0.13],
];

function rubble(shape: Shape, x: number, z: number, count: number, seed: number): void {
  for (let i = 0; i < count; i++) {
    const a = (seed + i * 2.399) % (Math.PI * 2);
    const r = 0.03 + ((i * 0.37 + seed) % 1) * 0.05;
    const size = 0.022 + ((i * 0.53 + seed * 0.7) % 1) * 0.03;
    shape.add(prim.box(size, size * 0.7, size * 0.9), i % 2 ? C.stoneDark : C.stone, {
      x: x + Math.cos(a) * r,
      y: 0.012 + size * 0.35,
      z: z + Math.sin(a) * r,
      ry: a,
      rx: (i % 3) * 0.2,
    });
  }
}

function addTower(body: Shape, t: (typeof TOWERS)[number], withRoof: boolean): void {
  const { x, z, h } = t;
  body.add(prim.cyl(TOWER_RADIUS + 0.015, TOWER_RADIUS + 0.02, 0.06, 8), C.stoneDark, { x, y: 0.03, z });
  body.add(prim.cyl(TOWER_RADIUS - 0.02, TOWER_RADIUS, h, 8), C.stone, { x, y: h / 2, z });
  body.add(prim.cyl(TOWER_RADIUS, TOWER_RADIUS, 0.028, 8), C.stoneDark, { x, y: h * 0.55, z });
  body.add(prim.cyl(TOWER_RADIUS + 0.025, TOWER_RADIUS - 0.01, CROWN_HEIGHT, 8), C.stoneLight, {
    x,
    y: h + CROWN_HEIGHT / 2,
    z,
  });
  // Arrow slits, on the three sides the camera can see.
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    for (const level of [0.32, 0.72]) {
      body.add(prim.box(0.032, 0.085, 0.02), C.iron, {
        x: x + dx * (TOWER_RADIUS - 0.012),
        y: h * level,
        z: z + dz * (TOWER_RADIUS - 0.012),
        ry: Math.atan2(dx, dz),
      });
    }
  }
  if (withRoof) addTowerRoof(body, x, z, h);
}

function addTowerRoof(shape: Shape, x: number, z: number, h: number): void {
  const base = h + CROWN_HEIGHT;
  shape.add(prim.cone(0.19, ROOF_HEIGHT, 8), C.roof, { x, y: base + ROOF_HEIGHT / 2, z });
  shape.add(prim.cyl(0.19, 0.19, 0.02, 8), C.roofDark, { x, y: base + 0.01, z });
  shape.add(prim.sphere(0.03, 6, 4), C.gold, { x, y: base + ROOF_HEIGHT + 0.012, z });
  shape.add(prim.cyl(0.006, 0.006, 0.05, 4), C.gold, { x, y: base + ROOF_HEIGHT + 0.045, z });
}

/** A roof half gone: a short charred stump with bare rafters. */
function addBrokenRoof(shape: Shape, x: number, z: number, h: number): void {
  const base = h + CROWN_HEIGHT;
  shape.add(prim.cone(0.19, 0.14, 8), C.char, { x, y: base + 0.07, z });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4;
    shape.add(prim.box(0.02, 0.2, 0.02), C.woodDark, {
      x: x + Math.cos(a) * 0.07,
      y: base + 0.12,
      z: z + Math.sin(a) * 0.07,
      rx: Math.cos(a) * 0.5,
      rz: -Math.sin(a) * 0.5,
    });
  }
}

export function buildFortressModel(): FortressModel {
  const body = new Shape();
  const stages: { intact: Shape; damage: Shape }[] = [];
  for (let k = 0; k <= BASE_DAMAGE_STEPS; k++) stages.push({ intact: new Shape(), damage: new Shape() });

  const wallY = (h: number): number => h / 2;
  const { north, east, south, west } = WALL_HEIGHT;
  const course = (length: number): number => length;

  // ---- Floor: cobbles inside the walls, and a lighter strip from the gate to the keep door.
  body.add(prim.box(0.86, 0.012, 0.86), C.floor, { y: 0.006 });
  body.add(prim.box(0.42, 0.014, 0.12), C.stoneLight, { x: -0.2, y: 0.007, z: 0 });
  body.add(prim.box(0.12, 0.014, 0.3), C.stoneLight, { x: 0.02, y: 0.007, z: 0.12 });

  // ---- Walls, with a darker foot and a lighter coping.
  const wall = (cx: number, cz: number, lx: number, lz: number, h: number): void => {
    body.add(prim.box(lx, h, lz), C.stone, { x: cx, y: wallY(h), z: cz });
    body.add(prim.box(lx + (lx > lz ? 0 : 0.02), 0.05, lz + (lz > lx ? 0 : 0.02)), C.stoneDark, { x: cx, y: 0.025, z: cz });
    body.add(prim.box(lx + (lx > lz ? 0 : 0.02), 0.03, lz + (lz > lx ? 0 : 0.02)), C.stoneLight, { x: cx, y: h - 0.015, z: cz });
  };
  wall(0, -WALL_CENTER, 0.9, WALL_THICK, north);
  wall(0, WALL_CENTER, 0.9, WALL_THICK, south);
  wall(WALL_CENTER, 0, WALL_THICK, 0.9, east);
  // West wall: two pieces and a lintel over the gate.
  const sideLen = 0.5 - GATE_HALF_WIDTH;
  const sideMid = GATE_HALF_WIDTH + sideLen / 2;
  wall(-WALL_CENTER, -sideMid, WALL_THICK, sideLen, west);
  wall(-WALL_CENTER, sideMid, WALL_THICK, sideLen, west);
  const lintelH = west - GATE_HEIGHT;
  body.add(prim.box(WALL_THICK, lintelH, GATE_HALF_WIDTH * 2 + 0.01), C.stone, {
    x: -WALL_CENTER,
    y: GATE_HEIGHT + lintelH / 2,
    z: 0,
  });
  body.add(prim.box(WALL_THICK + 0.02, 0.03, GATE_HALF_WIDTH * 2 + 0.03), C.stoneLight, {
    x: -WALL_CENTER,
    y: west - 0.015,
    z: 0,
  });
  // Chamfered corners of the arch, and a keystone.
  for (const sz of [-1, 1]) {
    body.add(prim.box(WALL_THICK, 0.075, 0.075), C.stone, {
      x: -WALL_CENTER,
      y: GATE_HEIGHT - 0.02,
      z: sz * (GATE_HALF_WIDTH - 0.028),
      rx: Math.PI / 4,
    });
    body.add(prim.box(WALL_THICK + 0.014, GATE_HEIGHT - 0.04, 0.026), C.stoneLight, {
      x: -WALL_CENTER,
      y: (GATE_HEIGHT - 0.04) / 2 + 0.02,
      z: sz * (GATE_HALF_WIDTH + 0.012),
    });
  }
  body.add(prim.box(WALL_THICK + 0.016, 0.07, 0.045), C.gold, { x: -WALL_CENTER, y: GATE_HEIGHT + 0.045, z: 0 });
  // A raised portcullis: its iron teeth show under the lintel.
  for (let i = -3; i <= 3; i++) {
    body.add(prim.cone(0.011, 0.07, 4), C.iron, { x: -WALL_CENTER + 0.02, y: GATE_HEIGHT - 0.03, z: i * 0.04, rz: Math.PI });
  }
  body.add(prim.box(0.016, 0.02, GATE_HALF_WIDTH * 2), C.iron, { x: -WALL_CENTER + 0.02, y: GATE_HEIGHT + 0.0, z: 0 });
  // The two gate leaves, swung open into the courtyard.
  for (const sz of [-1, 1]) {
    const hingeX = -WALL_CENTER + 0.05;
    const hingeZ = sz * GATE_HALF_WIDTH;
    const turn = sz * (Math.PI / 2 - 1.15);
    const dirX = Math.sin(1.15);
    const dirZ = -sz * Math.cos(1.15);
    const half = 0.085;
    const cx = hingeX + dirX * half;
    const cz = hingeZ + dirZ * half;
    body.add(prim.box(0.16, 0.33, 0.026), C.wood, { x: cx, y: 0.165, z: cz, ry: turn });
    for (const y of [0.08, 0.25]) {
      body.add(prim.box(0.165, 0.028, 0.032), C.iron, { x: cx, y, z: cz, ry: turn });
    }
  }

  // Courses of stone on the faces the camera sees.
  const lines = (plane: number, face: Face, h: number, length: number, centre: number): void => {
    for (const y of [h * 0.3, h * 0.62]) {
      if (face === "south") body.add(prim.box(course(length), 0.008, 0.008), C.stoneDark, { x: centre, y, z: plane });
      else body.add(prim.box(course(length), 0.008, 0.008), C.stoneDark, { x: plane, y, z: centre, ry: Math.PI / 2 });
    }
  };
  lines(WALL_CENTER + WALL_THICK / 2 + 0.003, "south", south, 0.9, 0);
  lines(WALL_CENTER + WALL_THICK / 2 + 0.003, "east", east, 0.9, 0);

  // ---- Merlons on the wall tops. Some of them break as the base is hit.
  const merlon = (key: string, x: number, z: number, along: "x" | "z", top: number): void => {
    const size: [number, number, number] = along === "x" ? [0.08, 0.06, 0.1] : [0.1, 0.06, 0.08];
    const k = BROKEN_MERLONS[key];
    const target = k ? stages[k].intact : body;
    target.add(prim.box(...size), C.stone, { x, y: top + 0.03, z });
    if (k) {
      stages[k].damage.add(prim.box(size[0], 0.022, size[2]), C.stoneDark, { x, y: top + 0.011, z, ry: 0.2 });
      rubble(stages[k].damage, x, z, 2, k);
    }
  };
  MERLON_POSITIONS.forEach((p, i) => {
    merlon(`n${i}`, p, -WALL_CENTER, "x", north);
    merlon(`e${i}`, WALL_CENTER, p, "z", east);
    merlon(`s${i}`, p, WALL_CENTER, "x", south);
  });
  WEST_MERLONS.forEach((p, i) => merlon(`w${i}`, -WALL_CENTER, p, "z", west));

  // ---- Towers. The two nearest the camera lose their roofs as the base is hit.
  for (const t of TOWERS) {
    const roofStage: Partial<Record<TowerId, number>> = { se: 7, ne: 9 };
    const k = roofStage[t.id];
    addTower(body, t, k === undefined);
    if (k !== undefined) {
      addTowerRoof(stages[k].intact, t.x, t.z, t.h);
      addBrokenRoof(stages[k].damage, t.x, t.z, t.h);
    }
  }

  // ---- The keep, with its door, windows and roof.
  const { x: kx, z: kz, w: kw, d: kd, h: kh } = KEEP;
  body.add(prim.box(kw + 0.03, 0.05, kd + 0.03), C.stoneDark, { x: kx, y: 0.025, z: kz });
  body.add(prim.box(kw, kh, kd), C.stone, { x: kx, y: kh / 2, z: kz });
  body.add(prim.box(kw + 0.03, 0.03, kd + 0.03), C.stoneLight, { x: kx, y: kh * 0.58, z: kz });
  body.add(prim.box(kw + 0.045, 0.035, kd + 0.045), C.stoneLight, { x: kx, y: kh + 0.0175, z: kz });
  const roofBase = kh + 0.035;
  body.add(prim.cone(0.255, KEEP_ROOF_HEIGHT, 4), C.roof, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT / 2, z: kz, ry: Math.PI / 4 });
  body.add(prim.cone(0.27, 0.05, 4), C.roofDark, { x: kx, y: roofBase + 0.04, z: kz, ry: Math.PI / 4 });
  body.add(prim.cyl(0.012, 0.012, 0.3, 5), C.woodDark, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.12, z: kz });
  body.add(prim.sphere(0.022, 6, 4), C.gold, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.28, z: kz });
  // Door on the south face: stone frame, dark wood, iron straps.
  const doorZ = kz + kd / 2;
  body.add(prim.box(0.12, 0.2, 0.014), C.stoneLight, { x: kx, y: 0.1, z: doorZ + 0.004 });
  body.add(prim.box(0.088, 0.17, 0.016), C.woodDark, { x: kx, y: 0.087, z: doorZ + 0.008 });
  body.add(prim.cyl(0.044, 0.044, 0.016, 6), C.woodDark, { x: kx, y: 0.172, z: doorZ + 0.008, rx: Math.PI / 2 });
  for (const y of [0.05, 0.12]) body.add(prim.box(0.09, 0.012, 0.018), C.iron, { x: kx, y, z: doorZ + 0.01 });
  // Windows: dark slits with a stone sill, on the faces the camera sees.
  for (const wy of [kh * 0.4, kh * 0.78]) {
    for (const wx of [-0.08, 0.08]) {
      body.add(prim.box(0.034, 0.075, 0.012), C.iron, { x: kx + wx, y: wy, z: doorZ + 0.003 });
    }
    body.add(prim.box(0.034, 0.075, 0.012), C.iron, { x: kx + kw / 2, y: wy, z: kz - 0.05, ry: Math.PI / 2 });
    body.add(prim.box(0.034, 0.075, 0.012), C.iron, { x: kx + kw / 2, y: wy, z: kz + 0.05, ry: Math.PI / 2 });
  }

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
  for (const t of torches) {
    body.add(prim.box(0.02, 0.1, 0.02), C.woodDark, { x: t.x, y: t.y - 0.05, z: t.z });
    body.add(prim.cyl(0.022, 0.014, 0.03, 5), C.iron, { x: t.x, y: t.y - 0.005, z: t.z });
  }
  // Hanging banner rods on the gate wall.
  const banners: Spot[] = [
    { x: -WALL_CENTER + 0.05, y: 0.46, z: -0.3 },
    { x: -WALL_CENTER + 0.05, y: 0.46, z: 0.3 },
  ];
  for (const b of banners) {
    body.add(prim.box(0.016, 0.014, 0.13), C.gold, { x: b.x - 0.004, y: b.y + 0.015, z: b.z });
  }

  // ---- Damage. Each step adds a few marks and may replace something above.
  const southPlane = WALL_CENTER + WALL_THICK / 2 + 0.005;
  const eastPlane = WALL_CENTER + WALL_THICK / 2 + 0.005;
  const gateInner = -WALL_CENTER + WALL_THICK / 2 + 0.006;
  const keepSouth = kz + kd / 2 + 0.006;
  const keepEast = kx + kw / 2 + 0.006;
  const towerSouth = (id: TowerId): number => TOWERS.find((t) => t.id === id)!.z + TOWER_RADIUS + 0.004;
  const towerEast = (id: TowerId): number => TOWERS.find((t) => t.id === id)!.x + TOWER_RADIUS + 0.004;

  // 1: a crack in the south wall and soot on the east wall.
  crack(stages[1].damage, "south", southPlane, 0.16, 0.3, CRACK_A);
  blot(stages[1].damage, "east", eastPlane, -0.1, 0.22, 0.16, 0.1);
  // 2: the south-east tower cracks.
  crack(stages[2].damage, "south", towerSouth("se"), 0.4, 0.46, CRACK_B);
  rubble(stages[2].damage, -0.26, -0.38, 3, 2);
  // 3: the keep cracks, soot on the gate wall.
  crack(stages[3].damage, "south", keepSouth, kx - 0.06, 0.58, CRACK_C);
  blot(stages[3].damage, "east", gateInner, -0.3, 0.2, 0.12, 0.09, C.scorch);
  // 4: the east wall cracks.
  crack(stages[4].damage, "east", eastPlane, 0.16, 0.3, CRACK_A, 0.015);
  rubble(stages[4].damage, -0.1, -0.36, 3, 4);
  // 5: the keep roof is scorched, and the south wall is blackened.
  const patch = (t: number, along: number, w: number, d: number): { x: number; y: number; z: number } => {
    // A point on the south roof slope: t = 0 at the apex, 1 at the eave.
    const half = 0.18;
    return { x: kx + along, y: roofBase + KEEP_ROOF_HEIGHT * (1 - t) + 0.006 + d, z: kz + half * t + w };
  };
  const slope = Math.atan2(KEEP_ROOF_HEIGHT, 0.18);
  const burnt = patch(0.45, -0.03, 0.004, 0.0);
  stages[5].damage.add(prim.box(0.11, 0.008, 0.1), C.char, { x: burnt.x, y: burnt.y, z: burnt.z, rx: slope });
  blot(stages[5].damage, "south", southPlane, -0.2, 0.2, 0.2, 0.14);
  crack(stages[5].damage, "south", towerSouth("sw"), -0.42 + 0.0, 0.5, CRACK_A);
  // 6: the north-east tower cracks and the roof burns through.
  crack(stages[6].damage, "south", towerSouth("ne"), 0.42, 0.42, CRACK_B);
  const hole = patch(0.62, 0.04, 0.004, 0.0);
  stages[6].damage.add(prim.box(0.07, 0.01, 0.06), 0x14110f, { x: hole.x, y: hole.y + 0.004, z: hole.z, rx: slope });
  rubble(stages[6].damage, 0.0, -0.3, 4, 6);
  // 7: bigger cracks in the keep and the east wall.
  crack(stages[7].damage, "east", keepEast, kz + 0.04, 0.5, CRACK_C, 0.016);
  crack(stages[7].damage, "east", eastPlane, -0.2, 0.28, CRACK_B, 0.015);
  rubble(stages[7].damage, -0.05, 0.18, 4, 7);
  // 8: the gate wall splits, more soot.
  crack(stages[8].damage, "east", gateInner, 0.2, 0.3, CRACK_A, 0.015);
  blot(stages[8].damage, "south", keepSouth, kx + 0.08, 0.3, 0.1, 0.18);
  rubble(stages[8].damage, -0.32, 0.12, 4, 8);
  // 9: the wall by the north-east tower is scorched through.
  blot(stages[9].damage, "east", towerEast("ne"), -0.42, 0.45, 0.14, 0.2);
  rubble(stages[9].damage, 0.3, 0.02, 4, 9);
  // 10: everything is cracked.
  crack(stages[10].damage, "south", southPlane, -0.2, 0.3, CRACK_C, 0.016);
  crack(stages[10].damage, "south", keepSouth, kx + 0.06, 0.4, CRACK_B, 0.016);
  rubble(stages[10].damage, 0.1, -0.33, 5, 10);

  const flagMount: Spot = { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.25, z: kz };
  const smoke = [
    { at: { x: kx, y: roofBase + 0.12, z: kz + 0.1 }, from: 5 },
    { at: { x: 0.42, y: 0.58 + CROWN_HEIGHT + 0.1, z: 0.42 }, from: 7 },
    { at: { x: -0.05, y: north + 0.05, z: -WALL_CENTER }, from: 8 },
    { at: { x: 0.42, y: 0.7 + CROWN_HEIGHT + 0.1, z: -0.42 }, from: 9 },
  ];
  const fire = [
    { at: { x: kx + 0.04, y: roofBase + 0.14, z: kz + 0.08 }, from: 6, size: 1 },
    { at: { x: 0.42, y: 0.58 + CROWN_HEIGHT + 0.14, z: 0.42 }, from: 7, size: 1 },
    { at: { x: -0.05, y: north + 0.06, z: -WALL_CENTER }, from: 8, size: 0.8 },
    { at: { x: 0.42, y: 0.7 + CROWN_HEIGHT + 0.14, z: -0.42 }, from: 9, size: 1.2 },
  ];

  return {
    body: body.build(),
    stages: stages.map((s) => ({
      intact: s.intact.isEmpty ? null : s.intact.build(),
      damage: s.damage.isEmpty ? null : s.damage.build(),
    })),
    torches,
    flagMount,
    banners,
    smoke,
    fire,
    height: flagMount.y + 0.1,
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
