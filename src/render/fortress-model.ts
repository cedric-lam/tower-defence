import * as THREE from "three";
import { BASE_COLORS as C, BASE_DAMAGE_STEPS } from "./config";
import { Shape, prim, type Placement } from "./geometry";

/**
 * The base fortress, built from boxes and cylinders. Everything is in tile space: the origin is the
 * centre of the base tile at path level, x runs east (towards higher columns) and z runs south.
 *
 * The camera looks from the south-east, so the east and south faces are the ones the player sees. The
 * gate is in the west wall because the path arrives from the west. From the camera it is seen from the
 * courtyard side, which is why the east and south walls are kept low.
 *
 * The model is a stack of layers. A layer is drawn from damage step `from` up to, but not including,
 * step `until`. Step 0 is a whole fortress, step 10 (0 HP) a ruin. A wall that collapses at step 4 is an
 * "intact" layer that ends at 4 and a "collapsed" layer that starts at 4. Going up in HP runs the same
 * layers backwards, so a repair undoes the newest damage first.
 *
 *  HP  step  what appears
 *   9   1    the south-east tower roof slumps, crack and soot on the south wall, a merlon chipped
 *   8   2    the south-east tower cracks, the east wall cracks, smoke starts, the outer flag piece tears
 *   7   3    the keep cracks, the north-east roof slumps, merlons fall off the east wall, the gate banners tear
 *   6   4    a section of the south wall collapses
 *   5   5    the keep roof is scorched, smoke starts, a section of the east wall collapses
 *   4   6    the keep roof burns, the north-east tower loses its roof, the outer flag is gone
 *   3   7    the south-east tower loses its roof, part of the north wall collapses, more fire
 *   2   8    the keep roof caves in, the south-east tower top breaks off, the gate leaf falls, the banners are gone
 *   1   9    both west towers lose their roofs, the north-east top breaks, the keep top collapses, the gate arch falls
 *   0   10   collapse: every tower a stump, walls reduced to rubble lines, the keep a shell, fires and thick smoke
 */

export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Layer {
  /** First damage step at which the layer is drawn. */
  readonly from: number;
  /** The damage step at which it stops being drawn. Greater than the last step when it stays for good. */
  readonly until: number;
  readonly geometry: THREE.BufferGeometry;
}

export interface FortressModel {
  layers: Layer[];
  torches: Spot[];
  /** Where the flag pole ends. The flag hangs from here. */
  flagMount: Spot;
  /** Hanging banners on the gate wall. */
  banners: Spot[];
  /** Places smoke rises from, from damage step `from` until step `until`. */
  smoke: { at: Spot; from: number; until: number; heavy?: boolean }[];
  /** Places fire burns, from damage step `from` until step `until`. */
  fire: { at: Spot; from: number; until: number; size: number }[];
  /** Height of the tallest part, for the click target. */
  height: number;
}

/** A step number that is never reached: the layer stays for good. */
const END = BASE_DAMAGE_STEPS + 1;
const RUIN = BASE_DAMAGE_STEPS;

/** Wall layout. All walls are 0.09 thick, with their centre line 0.455 from the middle. */
const WALL_CENTER = 0.455;
const WALL_THICK = 0.09;
const WALL_HEIGHT = { north: 0.4, east: 0.36, south: 0.34, west: 0.56 } as const;
const GATE_HALF_WIDTH = 0.16;
const GATE_HEIGHT = 0.36;

const TOWER_RADIUS = 0.135;
const ROOF_HEIGHT = 0.3;
const CROWN_HEIGHT = 0.07;

/** Towers, with the damage step at which each loses its roof and its top, and the height of the ruin. */
const TOWERS = [
  { id: "nw", x: -0.42, z: -0.42, h: 0.86, slump: 6, roofLost: 9, topBroken: RUIN },
  { id: "sw", x: -0.42, z: 0.42, h: 0.78, slump: 6, roofLost: 9, topBroken: RUIN },
  { id: "ne", x: 0.42, z: -0.42, h: 0.7, slump: 3, roofLost: 6, topBroken: 9 },
  { id: "se", x: 0.42, z: 0.42, h: 0.58, slump: 1, roofLost: 7, topBroken: 8 },
] as const;
type TowerId = (typeof TOWERS)[number]["id"];

const KEEP = { x: 0.2, z: -0.1, w: 0.3, d: 0.3, h: 0.62 } as const;
const KEEP_ROOF_HEIGHT = 0.3;
/** Step at which the keep roof caves in, and at which the top of the keep collapses. */
const KEEP_ROOF_FALLS = 8;
export const KEEP_TOP_FALLS = 9;


type Face = "south" | "east";

/** Layers under construction. */
class Layers {
  private readonly shapes = new Map<string, { from: number; until: number; shape: Shape }>();

  at(from: number, until = END): Shape {
    const key = `${from}-${until}`;
    let entry = this.shapes.get(key);
    if (!entry) {
      entry = { from, until, shape: new Shape() };
      this.shapes.set(key, entry);
    }
    return entry.shape;
  }

  build(): Layer[] {
    const out: Layer[] = [];
    for (const { from, until, shape } of this.shapes.values()) {
      if (!shape.isEmpty && until > from) out.push({ from, until, geometry: shape.build() });
    }
    return out;
  }
}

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
  width = 0.02,
  color: number = C.crack,
): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const [u0, v0] = points[i];
    const [u1, v1] = points[i + 1];
    const length = Math.hypot(u1 - u0, v1 - v0) + 0.006;
    const mu = (u0 + u1) / 2;
    const mv = (v0 + v1) / 2;
    const angle = Math.atan2(v1 - v0, u1 - u0);
    if (face === "south") {
      shape.add(prim.box(length, width, 0.014), color, { x: along + mu, y: v + mv, z: plane, rz: angle });
    } else {
      shape.add(prim.box(length, width, 0.014), color, { x: plane, y: v + mv, z: along - mu, rz: angle, ry: Math.PI / 2 });
    }
  }
}

/** A flat dark patch on a wall face: soot from a hit. */
function blot(shape: Shape, face: Face, plane: number, along: number, v: number, w: number, h: number, color: number = C.scorch): void {
  if (face === "south") shape.add(prim.box(w, h, 0.012), color, { x: along, y: v, z: plane });
  else shape.add(prim.box(w, h, 0.012), color, { x: plane, y: v, z: along, ry: Math.PI / 2 });
}

const CRACK_A: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.03, -0.035],
  [0.01, -0.07],
  [0.05, -0.1],
  [0.043, -0.15],
];
const CRACK_B: readonly (readonly [number, number])[] = [
  [0, 0],
  [-0.035, -0.03],
  [-0.014, -0.07],
  [-0.05, -0.1],
];
const CRACK_C: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.045, -0.025],
  [0.055, -0.07],
  [0.1, -0.08],
  [0.11, -0.125],
  [0.155, -0.15],
];

/** A scatter of fallen stones. `seed` only makes one pile differ from the next. */
function rubble(shape: Shape, x: number, z: number, count: number, seed: number, spread = 0.07): void {
  for (let i = 0; i < count; i++) {
    const a = (seed * 1.7 + i * 2.399) % (Math.PI * 2);
    const r = 0.02 + ((i * 0.37 + seed * 0.31) % 1) * spread;
    const size = 0.025 + ((i * 0.53 + seed * 0.7) % 1) * 0.035;
    shape.add(prim.box(size, size * 0.7, size * 0.9), i % 3 === 0 ? C.char : i % 2 ? C.stoneDark : C.stone, {
      x: x + Math.cos(a) * r,
      y: 0.012 + size * 0.35,
      z: z + Math.sin(a) * r,
      ry: a,
      rx: (i % 3) * 0.2,
    });
  }
}

/** A tower from its foot up to height `h`: foot ring, shaft, band, crown and arrow slits. */
function towerBody(shape: Shape, x: number, z: number, h: number, withCrown = true): void {
  shape.add(prim.cyl(TOWER_RADIUS + 0.015, TOWER_RADIUS + 0.02, 0.06, 8), C.stoneDark, { x, y: 0.03, z });
  shape.add(prim.cyl(TOWER_RADIUS - 0.02, TOWER_RADIUS, h, 8), C.stone, { x, y: h / 2, z });
  shape.add(prim.cyl(TOWER_RADIUS, TOWER_RADIUS, 0.028, 8), C.stoneDark, { x, y: h * 0.55, z });
  if (withCrown) {
    shape.add(prim.cyl(TOWER_RADIUS + 0.025, TOWER_RADIUS - 0.01, CROWN_HEIGHT, 8), C.stoneLight, { x, y: h + CROWN_HEIGHT / 2, z });
  }
  // Arrow slits, on the three sides the camera can see.
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    for (const level of [0.32, 0.72]) {
      if (h * level > h) continue;
      shape.add(prim.box(0.032, 0.085, 0.02), C.iron, {
        x: x + dx * (TOWER_RADIUS - 0.012),
        y: h * level,
        z: z + dz * (TOWER_RADIUS - 0.012),
        ry: Math.atan2(dx, dz),
      });
    }
  }
}

function towerRoof(shape: Shape, x: number, z: number, h: number, slumped = false): void {
  const base = h + CROWN_HEIGHT;
  if (slumped) {
    // A roof knocked askew: the cone leans over, its finial is gone and a dark rafter pokes out.
    shape.add(prim.cone(0.19, ROOF_HEIGHT * 0.9, 8), C.roof, { x: x + 0.03, y: base + ROOF_HEIGHT * 0.42, z: z + 0.02, rz: -0.34, rx: 0.2 });
    shape.add(prim.cyl(0.19, 0.19, 0.02, 8), C.roofDark, { x, y: base + 0.01, z });
    shape.add(prim.box(0.02, 0.16, 0.02), C.woodDark, { x: x - 0.07, y: base + 0.12, z: z - 0.03, rz: 0.5 });
    shape.add(prim.box(0.07, 0.014, 0.09), C.char, { x: x + 0.1, y: base + 0.015, z: z + 0.1 });
    return;
  }
  shape.add(prim.cone(0.19, ROOF_HEIGHT, 8), C.roof, { x, y: base + ROOF_HEIGHT / 2, z });
  shape.add(prim.cyl(0.19, 0.19, 0.02, 8), C.roofDark, { x, y: base + 0.01, z });
  shape.add(prim.sphere(0.03, 6, 4), C.gold, { x, y: base + ROOF_HEIGHT + 0.012, z });
  shape.add(prim.cyl(0.006, 0.006, 0.05, 4), C.gold, { x, y: base + ROOF_HEIGHT + 0.045, z });
}

/** A roof burnt away: a short charred stump with bare rafters. */
function brokenRoof(shape: Shape, x: number, z: number, h: number): void {
  const base = h + CROWN_HEIGHT;
  shape.add(prim.cone(0.19, 0.12, 8), C.char, { x, y: base + 0.06, z });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3 + 0.4;
    shape.add(prim.box(0.022, 0.24, 0.022), C.woodDark, {
      x: x + Math.cos(a) * 0.08,
      y: base + 0.13,
      z: z + Math.sin(a) * 0.08,
      rx: Math.cos(a) * 0.55,
      rz: -Math.sin(a) * 0.55,
    });
  }
}

/** The top of a tower broken off: a jagged rim of stones at `h`, charred. */
function jaggedTop(shape: Shape, x: number, z: number, h: number, seed: number): void {
  shape.add(prim.cyl(TOWER_RADIUS - 0.02, TOWER_RADIUS, h, 8), C.stone, { x, y: h / 2, z });
  shape.add(prim.cyl(TOWER_RADIUS - 0.03, TOWER_RADIUS - 0.03, 0.02, 8), C.char, { x, y: h + 0.01, z });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed;
    const height = 0.04 + ((i * 0.61 + seed) % 1) * 0.09;
    shape.add(prim.box(0.06, height, 0.045), i % 2 ? C.stoneDark : C.stone, {
      x: x + Math.cos(a) * (TOWER_RADIUS - 0.04),
      y: h + height / 2,
      z: z + Math.sin(a) * (TOWER_RADIUS - 0.04),
      ry: -a,
    });
  }
}

interface WallSegment {
  /** Where along the wall it runs. */
  readonly a: number;
  readonly b: number;
  /** The damage step at which it collapses. RUIN means it only falls in the final collapse. */
  readonly collapse: number;
}

/**
 * A wall running along x (`axis` "x", at z = `fixed`) or along z (`axis` "z", at x = `fixed`), made of
 * segments that each fall at their own step, with merlons on top that can break off one by one.
 */
function wall(
  L: Layers,
  axis: "x" | "z",
  fixed: number,
  height: number,
  segments: readonly WallSegment[],
  merlons: readonly { at: number; broken?: number }[],
  keepRubbleInside: 1 | -1,
): void {
  const put = (shape: Shape, color: number, along: number, y: number, len: number, h: number, extra: Placement = {}): void => {
    if (axis === "x") shape.add(prim.box(len, h, WALL_THICK), color, { x: along, y, z: fixed, ...extra });
    else shape.add(prim.box(WALL_THICK, h, len), color, { x: fixed, y, z: along, ...extra });
  };
  const at = (along: number): { x: number; z: number } => (axis === "x" ? { x: along, z: fixed } : { x: fixed, z: along });

  segments.forEach((seg, index) => {
    const len = seg.b - seg.a;
    const mid = (seg.a + seg.b) / 2;
    // Whole wall.
    const whole = L.at(0, seg.collapse);
    put(whole, C.stone, mid, height / 2, len, height);
    if (axis === "x") {
      whole.add(prim.box(len, 0.05, WALL_THICK + 0.02), C.stoneDark, { x: mid, y: 0.025, z: fixed });
      whole.add(prim.box(len, 0.03, WALL_THICK + 0.02), C.stoneLight, { x: mid, y: height - 0.015, z: fixed });
    } else {
      whole.add(prim.box(WALL_THICK + 0.02, 0.05, len), C.stoneDark, { x: fixed, y: 0.025, z: mid });
      whole.add(prim.box(WALL_THICK + 0.02, 0.03, len), C.stoneLight, { x: fixed, y: height - 0.015, z: mid });
    }

    // Collapsed to a low broken line, then to almost nothing in the final collapse.
    if (seg.collapse < RUIN) {
      const low = L.at(seg.collapse, RUIN);
      const h = height * 0.38;
      put(low, C.stone, mid, h / 2, len * 0.92, h);
      put(low, C.char, mid, h + 0.012, len * 0.92, 0.024);
      for (let i = 0; i < 3; i++) {
        const t = (i + 0.5) / 3;
        const along = seg.a + len * t;
        const chunk = 0.05 + ((i * 0.7 + index) % 1) * 0.07;
        put(low, i % 2 ? C.stoneDark : C.stone, along, h + chunk / 2, len * 0.22, chunk, { ry: i * 0.1 });
      }
      const p = at(mid);
      rubble(low, p.x + (axis === "x" ? 0 : -0.07 * keepRubbleInside), p.z + (axis === "x" ? -0.07 * keepRubbleInside : 0), 7, index + seg.collapse, 0.12);
    }
    const ruin = L.at(RUIN);
    put(ruin, C.char, mid, 0.04, len * 0.94, 0.08);
    put(ruin, C.stoneDark, seg.a + len * 0.3, 0.075, len * 0.25, 0.07, { ry: 0.15 });
    put(ruin, C.stone, seg.a + len * 0.72, 0.065, len * 0.2, 0.05);
    const q = at(mid);
    rubble(ruin, q.x + (axis === "x" ? 0 : -0.06 * keepRubbleInside), q.z + (axis === "x" ? -0.06 * keepRubbleInside : 0), 6, index * 3 + 11, 0.14);
  });

  // Merlons.
  const segmentAt = (along: number): WallSegment => segments.find((s) => along >= s.a && along <= s.b) ?? segments[0];
  for (const m of merlons) {
    const seg = segmentAt(m.at);
    const until = Math.min(m.broken ?? END, seg.collapse);
    const target = L.at(0, until);
    const size = axis === "x" ? ([0.08, 0.06, 0.1] as const) : ([0.1, 0.06, 0.08] as const);
    const p = at(m.at);
    target.add(prim.box(size[0], size[1], size[2]), C.stone, { x: p.x, y: height + 0.03, z: p.z });
    if (m.broken !== undefined && m.broken < seg.collapse) {
      const stub = L.at(m.broken, seg.collapse);
      stub.add(prim.box(size[0], 0.024, size[2]), C.stoneDark, { x: p.x, y: height + 0.012, z: p.z, ry: 0.2 });
      rubble(stub, p.x + (axis === "x" ? 0 : -0.06 * keepRubbleInside), p.z + (axis === "x" ? -0.06 * keepRubbleInside : 0), 3, m.broken);
    }
  }
}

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
    [
      { a: -0.5, b: -0.15, collapse: 8 },
      { a: -0.15, b: 0.2, collapse: 4 },
      { a: 0.2, b: 0.5, collapse: RUIN },
    ],
    [
      { at: -0.21, broken: 9 },
      { at: -0.07 },
      { at: 0.07 },
      { at: 0.21, broken: 1 },
    ],
    1,
  );
  wall(
    L,
    "z",
    WALL_CENTER,
    east,
    [
      { a: -0.5, b: -0.2, collapse: 9 },
      { a: -0.2, b: 0.15, collapse: 5 },
      { a: 0.15, b: 0.5, collapse: RUIN },
    ],
    [
      { at: -0.21, broken: 3 },
      { at: -0.07 },
      { at: 0.07, broken: 3 },
      { at: 0.21, broken: 2 },
    ],
    1,
  );
  wall(
    L,
    "x",
    -WALL_CENTER,
    north,
    [
      { a: -0.5, b: -0.1, collapse: 7 },
      { a: -0.1, b: 0.5, collapse: RUIN },
    ],
    [
      { at: -0.21 },
      { at: -0.07, broken: 5 },
      { at: 0.07, broken: 6 },
      { at: 0.21 },
    ],
    -1,
  );
  // West wall: two pieces and a lintel over the gate.
  wall(
    L,
    "z",
    -WALL_CENTER,
    west,
    [
      { a: -0.5, b: -GATE_HALF_WIDTH, collapse: RUIN },
      { a: GATE_HALF_WIDTH, b: 0.5, collapse: RUIN },
    ],
    [
      { at: -0.22 },
      { at: 0.22, broken: 8 },
    ],
    -1,
  );
  const lintelH = west - GATE_HEIGHT;
  const lintel = L.at(0, 9);
  lintel.add(prim.box(WALL_THICK, lintelH, GATE_HALF_WIDTH * 2 + 0.01), C.stone, { x: -WALL_CENTER, y: GATE_HEIGHT + lintelH / 2, z: 0 });
  lintel.add(prim.box(WALL_THICK + 0.02, 0.03, GATE_HALF_WIDTH * 2 + 0.03), C.stoneLight, { x: -WALL_CENTER, y: west - 0.015, z: 0 });
  for (const z of [-0.1, 0, 0.1]) lintel.add(prim.box(0.1, 0.06, 0.07), C.stone, { x: -WALL_CENTER, y: west + 0.03, z });
  lintel.add(prim.box(WALL_THICK + 0.016, 0.07, 0.045), C.gold, { x: -WALL_CENTER, y: GATE_HEIGHT + 0.045, z: 0 });
  for (let i = -3; i <= 3; i++) {
    lintel.add(prim.cone(0.011, 0.07, 4), C.iron, { x: -WALL_CENTER + 0.02, y: GATE_HEIGHT - 0.03, z: i * 0.04, rz: Math.PI });
  }
  lintel.add(prim.box(0.016, 0.02, GATE_HALF_WIDTH * 2), C.iron, { x: -WALL_CENTER + 0.02, y: GATE_HEIGHT, z: 0 });
  // The arch falls in step 9: a heap of stones in the gateway.
  const fallen = L.at(9);
  fallen.add(prim.box(0.1, 0.1, 0.2), C.stone, { x: -WALL_CENTER + 0.03, y: 0.06, z: 0.02, ry: 0.3, rz: 0.25 });
  fallen.add(prim.box(0.09, 0.07, 0.14), C.stoneDark, { x: -WALL_CENTER + 0.09, y: 0.045, z: -0.05, ry: -0.4 });
  fallen.add(prim.box(0.14, 0.04, 0.09), C.char, { x: -WALL_CENTER - 0.02, y: 0.1, z: -0.03, rz: -0.5 });
  rubble(fallen, -WALL_CENTER + 0.05, 0, 9, 9, 0.18);
  // Chamfered corners of the arch, jamb pillars, a lintel's worth of dressing: they stay standing.
  for (const sz of [-1, 1]) {
    body.add(prim.box(WALL_THICK + 0.014, GATE_HEIGHT - 0.04, 0.026), C.stoneLight, {
      x: -WALL_CENTER,
      y: (GATE_HEIGHT - 0.04) / 2 + 0.02,
      z: sz * (GATE_HALF_WIDTH + 0.012),
    });
  }
  const chamfer = L.at(0, 9);
  for (const sz of [-1, 1]) {
    chamfer.add(prim.box(WALL_THICK, 0.075, 0.075), C.stone, { x: -WALL_CENTER, y: GATE_HEIGHT - 0.02, z: sz * (GATE_HALF_WIDTH - 0.028), rx: Math.PI / 4 });
  }

  // The two gate leaves, swung open into the courtyard. The south one is torn off its hinges in step 8.
  for (const sz of [-1, 1]) {
    const hingeX = -WALL_CENTER + 0.05;
    const hingeZ = sz * GATE_HALF_WIDTH;
    const turn = sz * (Math.PI / 2 - 1.15);
    const dirX = Math.sin(1.15);
    const dirZ = -sz * Math.cos(1.15);
    const half = 0.085;
    const cx = hingeX + dirX * half;
    const cz = hingeZ + dirZ * half;
    const target = sz === 1 ? L.at(0, 8) : body;
    target.add(prim.box(0.16, 0.33, 0.026), C.wood, { x: cx, y: 0.165, z: cz, ry: turn });
    for (const y of [0.08, 0.25]) target.add(prim.box(0.165, 0.028, 0.032), C.iron, { x: cx, y, z: cz, ry: turn });
    if (sz === 1) {
      const down = L.at(8, END);
      down.add(prim.box(0.16, 0.026, 0.33), C.woodDark, { x: -WALL_CENTER + 0.16, y: 0.026, z: 0.12, ry: 0.5, rx: 0.1 });
      down.add(prim.box(0.165, 0.032, 0.028), C.iron, { x: -WALL_CENTER + 0.16, y: 0.04, z: 0.12, ry: 0.5 });
      down.add(prim.box(0.04, 0.2, 0.026), C.woodDark, { x: -WALL_CENTER + 0.1, y: 0.12, z: 0.2, rz: 0.2, ry: -0.3 });
    }
  }

  // ---- Towers. Each loses its roof, then its top, then falls to a stump.
  for (const t of TOWERS) {
    const full = L.at(0, t.topBroken);
    towerBody(full, t.x, t.z, t.h);
    towerRoof(L.at(0, t.slump), t.x, t.z, t.h);
    towerRoof(L.at(t.slump, t.roofLost), t.x, t.z, t.h, true);
    if (t.roofLost < t.topBroken) brokenRoof(L.at(t.roofLost, t.topBroken), t.x, t.z, t.h);
    if (t.topBroken < RUIN) {
      const top = L.at(t.topBroken, RUIN);
      const h = t.h * 0.62;
      jaggedTop(top, t.x, t.z, h, t.x * 3);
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
  // Roof: the whole pyramid, then a caved-in one, then nothing.
  const roof = L.at(0, KEEP_ROOF_FALLS);
  roof.add(prim.cone(0.255, KEEP_ROOF_HEIGHT, 4), C.roof, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT / 2, z: kz, ry: Math.PI / 4 });
  roof.add(prim.cone(0.27, 0.05, 4), C.roofDark, { x: kx, y: roofBase + 0.04, z: kz, ry: Math.PI / 4 });
  // The flag pole and the gold ball, until the pole snaps in step 9.
  const pole = L.at(0, KEEP_TOP_FALLS);
  pole.add(prim.cyl(0.012, 0.012, 0.3, 5), C.woodDark, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.12, z: kz });
  pole.add(prim.sphere(0.022, 6, 4), C.gold, { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.28, z: kz });
  const snapped = L.at(KEEP_TOP_FALLS, END);
  snapped.add(prim.cyl(0.012, 0.012, 0.16, 5), C.woodDark, { x: kx - 0.04, y: 0.34, z: kz + 0.1, rz: 1.2, rx: 0.3 });
  // The caved-in roof (steps 8 to 9): a low charred pyramid with rafters sticking out.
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
  // The top of the keep falls (step 9): a shorter, jagged shell.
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

  // 1: a long crack and a big sooty patch on the south wall (the wall segment on the right stands until the end).
  crack(L.at(1, RUIN), "south", southPlane, 0.3, 0.3, CRACK_C, 0.03);
  blot(L.at(1, RUIN), "south", southPlane, 0.34, 0.2, 0.26, 0.26);
  rubble(L.at(1, END), 0.25, 0.3, 4, 1, 0.08);
  // 2: the south-east tower cracks and chips, the east wall cracks.
  crack(L.at(2, topOf("se")), "south", towerSouth("se"), 0.4, 0.46, CRACK_B, 0.03);
  crack(L.at(2, RUIN), "east", eastPlane, -0.38, 0.3, CRACK_C, 0.03);
  blot(L.at(2, RUIN), "east", eastPlane, 0.3, 0.2, 0.2, 0.2);
  rubble(L.at(2, END), 0.12, 0.28, 4, 2, 0.08);
  // 3: the keep cracks, soot on the gate wall and a dark scar on the keep.
  crack(L.at(3, KEEP_TOP_FALLS), "south", keepSouth, kx - 0.07, 0.58, CRACK_C, 0.03);
  blot(L.at(3, RUIN), "east", gateInner, -0.3, 0.2, 0.13, 0.1);
  rubble(L.at(3, END), -0.12, -0.3, 4, 3, 0.1);
  // 4: another crack in the east wall; the south wall section already fell.
  crack(L.at(4, 9), "east", eastPlane, -0.42, 0.28, CRACK_A, 0.022);
  rubble(L.at(4, END), -0.28, -0.12, 4, 4, 0.1);
  // 5: the keep roof is scorched, the keep and the west tower crack.
  const slope = Math.atan2(KEEP_ROOF_HEIGHT, 0.18);
  const onSouthSlope = (t: number, along: number): { x: number; y: number; z: number } => ({
    x: kx + along,
    y: roofBase + KEEP_ROOF_HEIGHT * (1 - t) + 0.008,
    z: kz + 0.18 * t + 0.004,
  });
  const burnt = onSouthSlope(0.45, -0.03);
  L.at(5, KEEP_ROOF_FALLS).add(prim.box(0.12, 0.009, 0.11), C.char, { x: burnt.x, y: burnt.y, z: burnt.z, rx: slope });
  crack(L.at(5, RUIN), "south", towerSouth("sw"), -0.42, 0.5, CRACK_A, 0.022);
  blot(L.at(5, KEEP_TOP_FALLS), "south", keepSouth, kx + 0.08, 0.3, 0.1, 0.18);
  // 6: the roof burns through, the north-east tower cracks.
  const hole = onSouthSlope(0.62, 0.04);
  L.at(6, KEEP_ROOF_FALLS).add(prim.box(0.08, 0.011, 0.07), 0x14110f, { x: hole.x, y: hole.y + 0.004, z: hole.z, rx: slope });
  crack(L.at(6, topOf("ne")), "south", towerSouth("ne"), 0.42, 0.42, CRACK_B, 0.022);
  rubble(L.at(6, END), 0.0, -0.3, 5, 6, 0.1);
  // 7: bigger cracks in the keep and the east wall.
  crack(L.at(7, KEEP_TOP_FALLS), "east", keepEast, kz + 0.04, 0.5, CRACK_C, 0.024);
  crack(L.at(7, 9), "east", eastPlane, -0.2, 0.3, CRACK_B, 0.022);
  rubble(L.at(7, END), -0.05, 0.18, 5, 7, 0.1);
  // 8: the gate wall splits and the keep is blackened.
  crack(L.at(8, RUIN), "east", gateInner, 0.2, 0.3, CRACK_A, 0.022);
  blot(L.at(8, KEEP_TOP_FALLS), "south", keepSouth, kx + 0.08, 0.3, 0.1, 0.18);
  blot(L.at(8, RUIN), "east", gateInner, 0.3, 0.2, 0.14, 0.12);
  rubble(L.at(8, END), -0.32, 0.12, 5, 8, 0.1);
  // 9: the wall by the north-east tower is scorched through.
  blot(L.at(9, RUIN), "east", towerEast("ne"), -0.42, 0.45, 0.14, 0.2);
  rubble(L.at(9, END), 0.3, 0.02, 5, 9, 0.1);
  // 10: ruins everywhere: blackened ground and more rubble.
  const ground = L.at(RUIN);
  ground.add(prim.box(0.78, 0.014, 0.78), C.char, { y: 0.012 });
  ground.add(prim.box(0.3, 0.016, 0.22), C.scorch, { x: 0.1, y: 0.013, z: 0.1, ry: 0.4 });
  rubble(ground, -0.1, 0.1, 8, 31, 0.2);
  rubble(ground, 0.1, -0.35, 6, 32, 0.15);

  const flagMount: Spot = { x: kx, y: roofBase + KEEP_ROOF_HEIGHT + 0.25, z: kz };
  const smoke: FortressModel["smoke"] = [
    { at: { x: 0.3, y: south + 0.05, z: WALL_CENTER }, from: 2, until: RUIN },
    { at: { x: WALL_CENTER, y: east + 0.05, z: -0.1 }, from: 4, until: RUIN },
    { at: { x: kx, y: roofBase + 0.12, z: kz + 0.1 }, from: 5, until: KEEP_ROOF_FALLS },
    { at: { x: kx, y: roofBase + 0.2, z: kz }, from: KEEP_ROOF_FALLS, until: KEEP_TOP_FALLS, heavy: true },
    { at: { x: kx, y: lowH + 0.1, z: kz }, from: KEEP_TOP_FALLS, until: RUIN, heavy: true },
    { at: { x: kx, y: ruinH + 0.1, z: kz }, from: RUIN, until: END, heavy: true },
    { at: { x: 0.42, y: 0.58 + CROWN_HEIGHT + 0.1, z: 0.42 }, from: 7, until: 8 },
    { at: { x: 0.42, y: 0.58 * 0.62 + 0.15, z: 0.42 }, from: 8, until: RUIN },
    { at: { x: -0.05, y: north + 0.05, z: -WALL_CENTER }, from: 7, until: RUIN },
    { at: { x: 0.42, y: 0.7 + CROWN_HEIGHT + 0.1, z: -0.42 }, from: 6, until: 9 },
    { at: { x: 0.42, y: 0.7 * 0.62 + 0.15, z: -0.42 }, from: 9, until: RUIN },
    { at: { x: -0.42, y: 0.78 + CROWN_HEIGHT + 0.1, z: 0.42 }, from: 9, until: RUIN },
    { at: { x: -0.42, y: 0.3, z: 0.42 }, from: RUIN, until: END, heavy: true },
    { at: { x: -0.42, y: 0.35, z: -0.42 }, from: RUIN, until: END, heavy: true },
    { at: { x: 0.42, y: 0.28, z: 0.42 }, from: RUIN, until: END, heavy: true },
    { at: { x: -WALL_CENTER + 0.05, y: 0.15, z: 0 }, from: RUIN, until: END },
  ];
  const fire: FortressModel["fire"] = [
    { at: { x: kx + 0.04, y: roofBase + 0.14, z: kz + 0.08 }, from: 6, until: KEEP_ROOF_FALLS, size: 1 },
    { at: { x: kx, y: roofBase + 0.12, z: kz }, from: KEEP_ROOF_FALLS, until: KEEP_TOP_FALLS, size: 1.5 },
    { at: { x: kx, y: lowH + 0.08, z: kz }, from: KEEP_TOP_FALLS, until: RUIN, size: 1.7 },
    { at: { x: kx, y: ruinH + 0.09, z: kz }, from: RUIN, until: END, size: 1.9 },
    { at: { x: 0.42, y: 0.58 + CROWN_HEIGHT + 0.14, z: 0.42 }, from: 7, until: 8, size: 1 },
    { at: { x: 0.42, y: 0.58 * 0.62 + 0.18, z: 0.42 }, from: 8, until: RUIN, size: 1.2 },
    { at: { x: -0.05, y: north + 0.06, z: -WALL_CENTER }, from: 7, until: RUIN, size: 0.8 },
    { at: { x: 0.42, y: 0.7 + CROWN_HEIGHT + 0.14, z: -0.42 }, from: 6, until: 9, size: 1 },
    { at: { x: 0.42, y: 0.7 * 0.62 + 0.18, z: -0.42 }, from: 9, until: RUIN, size: 1.3 },
    { at: { x: -0.42, y: 0.78 + CROWN_HEIGHT + 0.14, z: 0.42 }, from: 9, until: RUIN, size: 1.2 },
    { at: { x: -0.42, y: 0.3, z: 0.42 }, from: RUIN, until: END, size: 1.4 },
    { at: { x: -0.42, y: 0.34, z: -0.42 }, from: RUIN, until: END, size: 1.5 },
    { at: { x: 0.42, y: 0.28, z: 0.42 }, from: RUIN, until: END, size: 1.3 },
    { at: { x: -WALL_CENTER + 0.06, y: 0.14, z: 0 }, from: 9, until: END, size: 1 },
  ];

  return {
    layers: L.build(),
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
