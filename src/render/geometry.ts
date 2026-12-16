import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Where and how a primitive is placed inside a model. Angles are in radians. */
export interface Placement {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const matrix = new THREE.Matrix4();
const quaternion = new THREE.Quaternion();
const euler = new THREE.Euler();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();
const tint = new THREE.Color();

/**
 * Low-poly primitives. Segment counts are kept small on purpose: the faceted look is the style,
 * and it keeps a full wave of enemies cheap.
 */
export const prim = {
  box: (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d),
  cyl: (top: number, bottom: number, height: number, segments = 6): THREE.BufferGeometry =>
    new THREE.CylinderGeometry(top, bottom, height, segments, 1),
  cone: (radius: number, height: number, segments = 5): THREE.BufferGeometry =>
    new THREE.ConeGeometry(radius, height, segments, 1),
  sphere: (radius: number, wide = 6, tall = 4): THREE.BufferGeometry =>
    new THREE.SphereGeometry(radius, wide, tall),
  octa: (radius: number): THREE.BufferGeometry => new THREE.OctahedronGeometry(radius, 0),
  ico: (radius: number): THREE.BufferGeometry => new THREE.IcosahedronGeometry(radius, 0),
  torus: (radius: number, tube: number, tubular = 8, radial = 4): THREE.BufferGeometry =>
    new THREE.TorusGeometry(radius, tube, radial, tubular),
};

/**
 * Builds one model out of many primitives. Each primitive gets a flat colour baked into its
 * vertices, and `build()` merges them into a single geometry, so a whole body costs one draw call.
 */
export class Shape {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, color: number, at: Placement = {}): this {
    // Indexed and non-indexed geometries cannot be merged together, so everything is non-indexed.
    const part = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    euler.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
    quaternion.setFromEuler(euler);
    position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
    scale.set(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1);
    matrix.compose(position, quaternion, scale);
    part.applyMatrix4(matrix);

    tint.set(color);
    const count = part.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
    }
    part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.dispose();
    this.parts.push(part);
    return this;
  }

  /** Tilt everything added so far around `pivot`, e.g. to lean a whole upper body forward. */
  rotateAbout(pivot: THREE.Vector3, axis: "x" | "y" | "z", angle: number): this {
    const m = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z);
    const r =
      axis === "x"
        ? new THREE.Matrix4().makeRotationX(angle)
        : axis === "y"
          ? new THREE.Matrix4().makeRotationY(angle)
          : new THREE.Matrix4().makeRotationZ(angle);
    m.multiply(r).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    for (const part of this.parts) part.applyMatrix4(m);
    return this;
  }

  get isEmpty(): boolean {
    return this.parts.length === 0;
  }

  build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error("A model needs at least one part");
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    // Every triangle owns its vertices, so this gives each face its own flat normal. The faceted look
    // is baked in here, which is cheaper than asking the pixel shader to work it out on every frame.
    merged.computeVertexNormals();
    return merged;
  }
}

/** Point `pivot` rotated about the z axis by `angle` around `origin`. */
export function rotatePointZ(
  point: readonly [number, number, number],
  origin: readonly [number, number, number],
  angle: number,
): [number, number, number] {
  const dx = point[0] - origin[0];
  const dy = point[1] - origin[1];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [origin[0] + dx * c - dy * s, origin[1] + dx * s + dy * c, point[2]];
}
