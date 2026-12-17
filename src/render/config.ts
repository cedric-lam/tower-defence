export const COLORS = {
  background: 0x1b2530,
  groundA: 0x6aa84f,
  groundB: 0x5c9644,
  path: 0xd9c08a,
  hpBarBack: 0x1a1a1a,
  hpBarFill: 0x58d05f,
  hpBarLow: 0xe04b3a,
  rangeArrow: 0xb6e35a,
  rangeIce: 0x5fd6ff,
  rangeCannon: 0xff9a3c,
  hoverValid: 0x3fdc6a,
  hoverInvalid: 0xe5483a,
  hemisphereSky: 0xcfe3ff,
  hemisphereGround: 0x44552f,
  sun: 0xfff0d6,
  fill: 0x9ec5ff,
} as const;

/**
 * The ground and the road. Grass tiles get a base tone from `grass`, then every small patch of the tile
 * varies a little around it. The road is paving stones with darker mortar between, a lighter worn lane in
 * the middle, an arrowhead on every tile pointing the way the enemies walk, and stones along its edges.
 */
export const TERRAIN = {
  grass: [0x6aa84f, 0x5c9644, 0x74b258, 0x62a049, 0x6dab53, 0x58923f],
  dirt: [0x6b5238, 0x5d462f, 0x74593c],
  pavers: [0xd9c08a, 0xcfb47c, 0xe0c994, 0xc9ad76, 0xd4ba82],
  paverWorn: 0xebdba9,
  mortar: 0x8a7550,
  chevron: 0x8f6b3a,
  edgeStones: [0x8d8f93, 0x77797e, 0xa09b90, 0x6d6a63, 0x9a9488],
  flowers: [0xffffff, 0xffe45c, 0xffa6c8, 0xa9c8ff, 0xff7a6e],
  bushes: [0x4d8f3f, 0x44813a, 0x5a9c48],
  trees: [0x3f7a3a, 0x376d34, 0x4a8841],
  trunk: 0x6b4a2b,
} as const;
/** How many grass tiles get each kind of detail, as odds per tile (0 to 1). Trees also need to be on the map edge. */
export const SCATTER = {
  tuftsPerTile: [2, 5],
  flowerChance: 0.5,
  flowersPerTile: [1, 3],
  stoneChance: 0.35,
  bushChance: 0.12,
  treeChanceEdge: 0.17,
  treeChanceInside: 0.03,
  edgeStonesPerSide: 3,
} as const;

/** Tile box heights in world units. Path is sunken below the ground. */
export const GROUND_HEIGHT = 0.3;
export const PATH_HEIGHT = 0.12;
/** Tile boxes are slightly smaller than 1 so a thin gap shows between them. */
export const TILE_SIZE = 0.97;

/** The base fortress. Colours are for the models, the rest is timing and thresholds. */
export const BASE_COLORS = {
  stone: 0x9ba1ab,
  stoneLight: 0xbcc1c9,
  stoneDark: 0x6c727d,
  floor: 0xa89e88,
  wood: 0x6e4c2c,
  woodDark: 0x4a3220,
  iron: 0x3a3f48,
  roof: 0x2f5fb0,
  roofDark: 0x234a8e,
  gold: 0xe0b44c,
  goldBright: 0xf7cd45,
  goldDeep: 0xc9921c,
  roofGold: 0xeab52a,
  roofGoldDark: 0xb5801a,
  clothGold: 0xe3a92a,
  clothRoyal: 0x2a3f9a,
  cloth: 0x2f5fb0,
  crack: 0x2a2c32,
  scorch: 0x3b3533,
  char: 0x2e2a2c,
  flame: 0xff8a2a,
  flameCore: 0xffd666,
} as const;

/** The fortress shows damage in this many steps (the base's HP scaled to this range). */
export const BASE_DAMAGE_STEPS = 10;
/** A hit on the base: how long it shakes and flashes, and how far it shakes (world units). */
export const BASE_HIT_SECONDS = 0.5;
export const BASE_HIT_SHAKE = 0.03;
export const BASE_HIT_FLASH = 0.6;
/** The stones darken with soot as damage grows. This is the colour multiplier at the last step (1 at none). */
export const BASE_SOOT_MIN = 0.5;
/** From this damage step the stones glow faintly from the fires inside. */
export const BASE_EMBER_FROM = 6;
/** The upgraded castle: how long its new parts take to rise, and how much brighter its torches are. */
export const GRAND_GROW_SECONDS = 1.1;
export const GRAND_TORCH_SCALE = 1.5;
/** A repair: how long the base glows. */
export const BASE_REPAIR_SECONDS = 0.8;
/** Smoke starts at this many damage steps, and gets thicker with each one after it. */
export const BASE_SMOKE_FROM = 1;

/** The spawn portal. */
export const PORTAL_COLORS = {
  stone: 0x3f3a4d,
  stoneLight: 0x514b63,
  slab: 0x2d2a38,
  rune: 0xb98cff,
  core: 0x07030d,
  swirlA: 0x7a35e0,
  swirlB: 0xb066ff,
  swirlC: 0x4a1fa8,
  mist: 0x3a1c78,
  mote: 0xcfa8ff,
  horn: 0x23202b,
} as const;
/** How fast the swirl turns (radians per second) and how long the portal flares when an enemy appears. */
export const PORTAL_SWIRL_SPEED = 0.9;
export const PORTAL_FLARE_SECONDS = 0.45;
/** An enemy grows from this fraction of its size over its first tiles of walking, so it seems to step out of the portal. */
export const ENEMY_EMERGE_FROM = 0.35;
export const ENEMY_EMERGE_DISTANCE = 0.45;

/**
 * Look of each enemy type. `body` is the colour that identifies the type (the HUD preview uses it
 * too). `scale` sizes the whole figure and its HP bar.
 */
export const ENEMY_STYLES = {
  infantry: { body: 0xd64545, head: 0xf2c29b, scale: 1 },
  fast: { body: 0xf2a33a, head: 0xffe0a3, scale: 0.85 },
  heavy: { body: 0x6b4a8f, head: 0xcdb7e6, scale: 1.15 },
  boss: { body: 0x1f1f2a, head: 0xe24b4b, scale: 1.3 },
  titan: { body: 0xe0b44c, head: 0x7df3ff, scale: 1.65 },
} as const;

/** An enemy with extra HP (a late wave) is drawn this much bigger per doubling of its HP, so the tough ones can be told apart. */
export const ENEMY_ELITE_SIZE_PER_DOUBLING = 0.09;

/** Enemy animation and effect timing, in seconds of game time. */
export const ENEMY_FLASH_SECONDS = 0.1;
export const ENEMY_GHOST_SECONDS = 0.8;
/** How fast an enemy turns to face its way round a corner, in radians per second. */
export const ENEMY_TURN_SPEED = 10;
/** Colour multiplier that makes a slowed enemy look frozen: dim red and green, bright blue. */
export const FROST_TINT = { r: 0.6, g: 0.92, b: 1.6 } as const;

/** Tower models grow a little with each level and carry one gold marker per upgrade. */
export const TOWER_LEVEL_SCALE_STEP = 0.12;
export const TOWER_PIP_COLOR = 0xffd84a;
export const TOWER_PIP_RADIUS = 0.07;

export const SELECTION_COLOR = 0xffd84a;

/** The "show all ranges" overlay. Discs are faint so overlapping ranges read as darker areas. */
export const RANGE_RING_ALL_OPACITY = 0.85;
export const RANGE_DISC_ALL_OPACITY = 0.1;
export const RANGE_ALL_HEIGHT = GROUND_HEIGHT + 0.02;

/** Cannon barrel: how high above the tile the pivot sits, how far it is raised, and how fast it can turn. */
export const BARREL_PIVOT_HEIGHT = 0.43;
export const BARREL_LENGTH = 0.56;
export const BARREL_ELEVATION = 0.42;
export const BARREL_TURN_SPEED = 8; // radians per second

/** How far above a tower's tile top the hover label floats, in world units. */
export const LABEL_LIFT_TOWER = 1.75;

export const HP_BAR_WIDTH = 0.55;
export const HP_BAR_HEIGHT = 0.07;
/** Below this fraction of max HP the bar turns red. */
export const HP_BAR_LOW_FRACTION = 0.3;

/** Height above the world floor at which projectiles fly. */
export const PROJECTILE_HEIGHT = 0.6;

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
/** A cool light from the other side, so surfaces facing away from the sun still show their shape. */
export const FILL_POSITION = { x: 7, y: 6, z: -5 } as const;
export const SHADOW_MAP_SIZE = 2048;
export const TONE_EXPOSURE = 0.92;
