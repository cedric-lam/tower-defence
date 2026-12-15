export const COLORS = {
  background: 0x1b2530,
  groundA: 0x6aa84f,
  groundB: 0x5c9644,
  path: 0xd9c08a,
  startMarker: 0x3fbf6f,
  basePad: 0x4a7bd1,
  baseKeep: 0x9aa5b5,
  baseRoof: 0xc0392b,
  enemyBody: 0xd64545,
  enemyHead: 0xf2c29b,
  hemisphereSky: 0xdfeaff,
  hemisphereGround: 0x4a5a3a,
  sun: 0xffffff,
} as const;

/** Tile box heights in world units. Path is sunken below the ground. */
export const GROUND_HEIGHT = 0.3;
export const PATH_HEIGHT = 0.12;
/** Tile boxes are slightly smaller than 1 so a thin gap shows between them. */
export const TILE_SIZE = 0.97;

export const START_MARKER_HEIGHT = 0.03;

export const BASE_KEEP_SIZE = 0.62;
export const BASE_KEEP_HEIGHT = 0.75;
export const BASE_ROOF_RADIUS = 0.5;
export const BASE_ROOF_HEIGHT = 0.4;

export const ENEMY_BODY_SIZE = 0.38;
export const ENEMY_HEAD_RADIUS = 0.15;

/** True isometric elevation: atan(1 / sqrt(2)) in degrees. */
export const CAMERA_ELEVATION_DEG = 35.264;
export const CAMERA_AZIMUTH_DEG = 45;
export const CAMERA_DISTANCE = 40;
/** Extra space around the map in the frame (1 = tight fit). */
export const CAMERA_FIT_PADDING = 1.15;
/** Max height of anything in the scene, used when fitting the camera. */
export const SCENE_MAX_HEIGHT = 1.5;

export const SUN_POSITION = { x: -6, y: 12, z: 5 } as const;
export const SHADOW_MAP_SIZE = 2048;
