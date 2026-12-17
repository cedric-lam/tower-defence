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
 * The step-by-step list of what appears is in the comment above `buildFortressModel` in `fortress-model.ts`.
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
  /**
   * Which castle it belongs to. "base" is only drawn before the upgrade (the blue roofs), "grand" only after it
   * (the golden roofs, the extra towers and the wider walls), and "any" at all times.
   */
  readonly tier: "any" | "base" | "grand";
  /** Drawn with the shiny gold material, which dulls as the castle is damaged. */
  readonly gold: boolean;
  readonly geometry: THREE.BufferGeometry;
}

export interface FortressModel {
  layers: Layer[];
  torches: Spot[];
  /** Where the flag pole ends. The flag hangs from here. */
  flagMount: Spot;
  /** Hanging banners on the gate wall. */
  banners: Spot[];
  /** Places smoke rises from, from damage step `from` until step `until`. `grand` ones only after the upgrade. */
  smoke: { at: Spot; from: number; until: number; heavy?: boolean; tier?: "any" | "base" | "grand" }[];
  /** Places fire burns, from damage step `from` until step `until`. */
  fire: { at: Spot; from: number; until: number; size: number; tier?: "any" | "base" | "grand" }[];
  /** Torches that only the upgraded castle has: golden braziers on the walls. They last until `until`. */
  grandTorches: { at: Spot; until: number }[];
  /** The flag, which is higher on the upgraded castle, and where it hangs there. */
  grandFlagMount: Spot;
  /** Hanging banners of the upgraded castle: position, and the step at which the wall they hang on falls. */
  grandBanners: { at: Spot; face: "south" | "east"; until: number }[];
  /** Height of the tallest part, for the click target. */
  height: number;
}

/** A step number that is never reached: the layer stays for good. */
export const END = BASE_DAMAGE_STEPS + 1;
export const RUIN = BASE_DAMAGE_STEPS;

/** Wall layout. All walls are 0.09 thick, with their centre line 0.455 from the middle. */
export const WALL_CENTER = 0.455;
export const WALL_THICK = 0.09;
export const WALL_HEIGHT = { north: 0.4, east: 0.36, south: 0.34, west: 0.56 } as const;
export const GATE_HALF_WIDTH = 0.16;
export const GATE_HEIGHT = 0.36;

export const TOWER_RADIUS = 0.135;
export const ROOF_HEIGHT = 0.3;
export const CROWN_HEIGHT = 0.07;

/** Towers, with the damage step at which each loses its roof and its top, and the height of the ruin. */
export const TOWERS = [
  { id: "nw", x: -0.42, z: -0.42, h: 0.86, slump: 4, roofLost: 7, topBroken: RUIN },
  { id: "sw", x: -0.42, z: 0.42, h: 0.78, slump: 4, roofLost: 7, topBroken: RUIN },
  { id: "ne", x: 0.42, z: -0.42, h: 0.7, slump: 2, roofLost: 3, topBroken: 7 },
  { id: "se", x: 0.42, z: 0.42, h: 0.58, slump: 1, roofLost: 4, topBroken: 6 },
] as const;
export type TowerId = (typeof TOWERS)[number]["id"];

export const KEEP = { x: 0.2, z: -0.1, w: 0.3, d: 0.3, h: 0.62 } as const;
export const KEEP_ROOF_HEIGHT = 0.3;
/** Step at which the keep roof caves in, and at which the top of the keep collapses. */
export const KEEP_ROOF_FALLS = 6;
export const KEEP_TOP_FALLS = 8;


export type Face = "south" | "east";

/** Layers under construction. */
export class Layers {
  private readonly shapes = new Map<string, { from: number; until: number; tier: Layer["tier"]; gold: boolean; shape: Shape }>();

  at(from: number, until = END, tier: Layer["tier"] = "any", gold = false): Shape {
    const key = `${from}-${until}-${tier}-${gold}`;
    let entry = this.shapes.get(key);
    if (!entry) {
      entry = { from, until, tier, gold, shape: new Shape() };
      this.shapes.set(key, entry);
    }
    return entry.shape;
  }

  build(): Layer[] {
    const out: Layer[] = [];
    for (const { from, until, tier, gold, shape } of this.shapes.values()) {
      if (!shape.isEmpty && until > from) out.push({ from, until, tier, gold, geometry: shape.build() });
    }
    return out;
  }
}

/**
 * A thin line segment lying on a wall face, for cracks. `along` is the position along the face
 * (x for the south face, z for the east face), `v` the height, `plane` how far out the face is.
 * Points are (u, v) offsets: u runs to the right as seen from the camera.
 */
export function crack(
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
export function blot(shape: Shape, face: Face, plane: number, along: number, v: number, w: number, h: number, color: number = C.scorch): void {
  if (face === "south") shape.add(prim.box(w, h, 0.012), color, { x: along, y: v, z: plane });
  else shape.add(prim.box(w, h, 0.012), color, { x: plane, y: v, z: along, ry: Math.PI / 2 });
}

export const CRACK_A: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.03, -0.035],
  [0.01, -0.07],
  [0.05, -0.1],
  [0.043, -0.15],
];
export const CRACK_B: readonly (readonly [number, number])[] = [
  [0, 0],
  [-0.035, -0.03],
  [-0.014, -0.07],
  [-0.05, -0.1],
];
export const CRACK_C: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.045, -0.025],
  [0.055, -0.07],
  [0.1, -0.08],
  [0.11, -0.125],
  [0.155, -0.15],
];

/** Where each wall is split into pieces that fall one after the other, and the step at which each piece falls. */
export const SOUTH_SEGMENTS: readonly WallSegment[] = [
  { a: -0.5, b: -0.15, collapse: 7 },
  { a: -0.15, b: 0.2, collapse: 2 },
  { a: 0.2, b: 0.5, collapse: RUIN },
];
export const EAST_SEGMENTS: readonly WallSegment[] = [
  { a: -0.5, b: -0.2, collapse: 8 },
  { a: -0.2, b: 0.15, collapse: 3 },
  { a: 0.15, b: 0.5, collapse: RUIN },
];
export const NORTH_SEGMENTS: readonly WallSegment[] = [
  { a: -0.5, b: -0.1, collapse: 5 },
  { a: -0.1, b: 0.5, collapse: RUIN },
];
export const WEST_SEGMENTS: readonly WallSegment[] = [
  { a: -0.5, b: -GATE_HALF_WIDTH, collapse: RUIN },
  { a: GATE_HALF_WIDTH, b: 0.5, collapse: RUIN },
];

/** A scatter of fallen stones. `seed` only makes one pile differ from the next. */
export function rubble(shape: Shape, x: number, z: number, count: number, seed: number, spread = 0.07): void {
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
export function towerBody(shape: Shape, x: number, z: number, h: number, withCrown = true, r = TOWER_RADIUS): void {
  shape.add(prim.cyl(r + 0.015, r + 0.02, 0.06, 8), C.stoneDark, { x, y: 0.03, z });
  shape.add(prim.cyl(r - 0.02, r, h, 8), C.stone, { x, y: h / 2, z });
  shape.add(prim.cyl(r, r, 0.028, 8), C.stoneDark, { x, y: h * 0.55, z });
  if (withCrown) {
    shape.add(prim.cyl(r + 0.025, r - 0.01, CROWN_HEIGHT, 8), C.stoneLight, { x, y: h + CROWN_HEIGHT / 2, z });
  }
  // Arrow slits, on the three sides the camera can see.
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    for (const level of [0.32, 0.72]) {
      if (h * level > h) continue;
      shape.add(prim.box(0.032, 0.085, 0.02), C.iron, {
        x: x + dx * (r - 0.012),
        y: h * level,
        z: z + dz * (r - 0.012),
        ry: Math.atan2(dx, dz),
      });
    }
  }
}

export function towerRoof(shape: Shape, x: number, z: number, h: number, slumped = false, r = TOWER_RADIUS, roofColor: number = C.roof, darkColor: number = C.roofDark, trim: number = C.gold): void {
  const base = h + CROWN_HEIGHT;
  if (slumped) {
    // A roof knocked askew: the cone leans over, its finial is gone and a dark rafter pokes out.
    shape.add(prim.cone((0.19 * r) / TOWER_RADIUS, ROOF_HEIGHT * 0.9, 8), roofColor, { x: x + 0.03, y: base + ROOF_HEIGHT * 0.42, z: z + 0.02, rz: -0.34, rx: 0.2 });
    shape.add(prim.cyl((0.19 * r) / TOWER_RADIUS, (0.19 * r) / TOWER_RADIUS, 0.02, 8), darkColor, { x, y: base + 0.01, z });
    shape.add(prim.box(0.02, 0.16, 0.02), C.woodDark, { x: x - 0.07, y: base + 0.12, z: z - 0.03, rz: 0.5 });
    shape.add(prim.box(0.07, 0.014, 0.09), C.char, { x: x + 0.1, y: base + 0.015, z: z + 0.1 });
    return;
  }
  shape.add(prim.cone((0.19 * r) / TOWER_RADIUS, ROOF_HEIGHT, 8), roofColor, { x, y: base + ROOF_HEIGHT / 2, z });
  shape.add(prim.cyl((0.19 * r) / TOWER_RADIUS, (0.19 * r) / TOWER_RADIUS, 0.02, 8), darkColor, { x, y: base + 0.01, z });
  shape.add(prim.sphere(0.03, 6, 4), trim, { x, y: base + ROOF_HEIGHT + 0.012, z });
  shape.add(prim.cyl(0.006, 0.006, 0.05, 4), trim, { x, y: base + ROOF_HEIGHT + 0.045, z });
}

/** A roof burnt away: a short charred stump with bare rafters. */
export function brokenRoof(shape: Shape, x: number, z: number, h: number, r = TOWER_RADIUS): void {
  const base = h + CROWN_HEIGHT;
  shape.add(prim.cone((0.19 * r) / TOWER_RADIUS, 0.12, 8), C.char, { x, y: base + 0.06, z });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3 + 0.4;
    shape.add(prim.box(0.022, 0.24, 0.022), C.woodDark, {
      x: x + Math.cos(a) * (0.08 * r) / TOWER_RADIUS,
      y: base + 0.13,
      z: z + Math.sin(a) * (0.08 * r) / TOWER_RADIUS,
      rx: Math.cos(a) * 0.55,
      rz: -Math.sin(a) * 0.55,
    });
  }
}

/** The top of a tower broken off: a jagged rim of stones at `h`, charred. */
export function jaggedTop(shape: Shape, x: number, z: number, h: number, seed: number, r = TOWER_RADIUS): void {
  shape.add(prim.cyl(r - 0.02, r, h, 8), C.stone, { x, y: h / 2, z });
  shape.add(prim.cyl(r - 0.03, r - 0.03, 0.02, 8), C.char, { x, y: h + 0.01, z });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed;
    const height = 0.04 + ((i * 0.61 + seed) % 1) * 0.09;
    shape.add(prim.box(0.06, height, 0.045), i % 2 ? C.stoneDark : C.stone, {
      x: x + Math.cos(a) * (r - 0.04),
      y: h + height / 2,
      z: z + Math.sin(a) * (r - 0.04),
      ry: -a,
    });
  }
}

export interface WallSegment {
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
export function wall(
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

