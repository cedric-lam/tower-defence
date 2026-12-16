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
  enemySlowed: 0x4aa8ff,
  hpBarBack: 0x1a1a1a,
  hpBarFill: 0x58d05f,
  hpBarLow: 0xe04b3a,
  arrowTowerBase: 0x8d6e4b,
  arrowTowerTop: 0x3f8f4f,
  iceTowerBase: 0x9fd8f5,
  iceTowerOrb: 0x4fd0ff,
  cannonTowerBase: 0x4b4f58,
  cannonTowerBarrel: 0x1f2227,
  arrowProjectile: 0xfff1a8,
  iceProjectile: 0x7fe3ff,
  cannonProjectile: 0x2b2b2b,
  rangeArrow: 0xb6e35a,
  rangeIce: 0x5fd6ff,
  rangeCannon: 0xff9a3c,
  hoverValid: 0x3fdc6a,
  hoverInvalid: 0xe5483a,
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

/** Look of each enemy type. `scale` multiplies the whole figure, including its HP bar. */
export const ENEMY_STYLES = {
  infantry: { body: 0xd64545, head: 0xf2c29b, scale: 1 },
  fast: { body: 0xf2a33a, head: 0xffe0a3, scale: 0.75 },
  heavy: { body: 0x6b4a8f, head: 0xcdb7e6, scale: 1.45 },
  boss: { body: 0x1f1f2a, head: 0xe24b4b, scale: 2.1 },
} as const;

/** Tower models grow a little with each level and carry one gold marker per upgrade. */
export const TOWER_LEVEL_SCALE_STEP = 0.12;
export const TOWER_PIP_COLOR = 0xffd84a;
export const TOWER_PIP_RADIUS = 0.07;
export const TOWER_PIP_HEIGHT = 1.12;

export const SELECTION_COLOR = 0xffd84a;

/** The "show all ranges" overlay. Discs are faint so overlapping ranges read as darker areas. */
export const RANGE_RING_ALL_OPACITY = 0.85;
export const RANGE_DISC_ALL_OPACITY = 0.1;
export const RANGE_ALL_HEIGHT = GROUND_HEIGHT + 0.02;

/** Cannon barrel: how high above the tile the pivot sits, how far it is raised, and how fast it can turn. */
export const BARREL_PIVOT_HEIGHT = 0.34;
export const BARREL_LENGTH = 0.56;
export const BARREL_ELEVATION = 0.42;
export const BARREL_TURN_SPEED = 8; // radians per second

/** How far above a tower's tile top the hover label floats, in world units. */
export const LABEL_LIFT_TOWER = 1.35;

export const HP_BAR_WIDTH = 0.55;
export const HP_BAR_HEIGHT = 0.07;
export const HP_BAR_Y = 0.85;
/** Below this fraction of max HP the bar turns red. */
export const HP_BAR_LOW_FRACTION = 0.3;

/** Height above the world floor at which projectiles fly. */
export const PROJECTILE_HEIGHT = 0.6;
export const PROJECTILE_RADIUS = { arrow: 0.08, ice: 0.11, cannon: 0.16 } as const;

export const HOVER_HEIGHT = 0.04;
export const HOVER_OPACITY = 0.5;
export const RANGE_RING_OPACITY = 0.9;
export const RANGE_DISC_OPACITY = 0.14;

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
