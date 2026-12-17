/** Every sound the game can make. The names are what the dev console and the verification list use. */
export const SOUND_NAMES = [
  "arrow",
  "cannon",
  "explosion",
  "ice",
  "march",
  "steps",
  "stomp",
  "hurt",
  "death",
  "bossRoar",
  "titanRoar",
  "titanHorn",
  "breath",
  "angryRoar",
  "alarm",
  "thunder",
  "thunderBig",
  "coin",
  "coinUp",
  "sell",
  "jingle",
  "victory",
  "defeat",
  "repair",
  "fanfare",
] as const;

export type SoundName = (typeof SOUND_NAMES)[number];

/**
 * Sounds that share a limit on how many may play at once. A new sound that would go over its group's limit
 * is dropped, so a big fight does not turn into a wall of noise.
 */
export type SoundGroup = "weapon" | "impact" | "voice" | "step" | "boss" | "ui" | "stinger" | "weather";

/**
 * "world" sounds belong to the battle: they are silenced while the game is paused, and ducked for the hush
 * before the Titan. "ui" sounds (coins, chimes, stingers) are not.
 */
export type SoundBus = "world" | "ui";

export interface SoundSettings {
  readonly group: SoundGroup;
  readonly bus: SoundBus;
  /** Shortest time, in seconds of audio clock, between two plays of this sound. */
  readonly minGap: number;
  /** Volume of this sound before the master volume. Set so that every sound peaks at a similar level (see `td.measureSound()`). */
  readonly level: number;
}

export const SOUNDS: Readonly<Record<SoundName, SoundSettings>> = {
  arrow: { group: "weapon", bus: "world", minGap: 0.07, level: 1.9 },
  cannon: { group: "weapon", bus: "world", minGap: 0.12, level: 0.8 },
  ice: { group: "weapon", bus: "world", minGap: 0.09, level: 1.1 },
  explosion: { group: "impact", bus: "world", minGap: 0.1, level: 0.8 },
  march: { group: "step", bus: "world", minGap: 0.2, level: 0.9 },
  steps: { group: "step", bus: "world", minGap: 0.15, level: 1 },
  stomp: { group: "step", bus: "world", minGap: 0.25, level: 0.8 },
  hurt: { group: "voice", bus: "world", minGap: 0.28, level: 1.8 },
  death: { group: "voice", bus: "world", minGap: 0.14, level: 1.4 },
  bossRoar: { group: "boss", bus: "world", minGap: 1, level: 0.75 },
  titanRoar: { group: "boss", bus: "world", minGap: 1, level: 0.8 },
  titanHorn: { group: "boss", bus: "world", minGap: 1, level: 0.75 },
  breath: { group: "boss", bus: "world", minGap: 1.2, level: 1.2 },
  angryRoar: { group: "boss", bus: "world", minGap: 2, level: 0.75 },
  alarm: { group: "weather", bus: "world", minGap: 0.6, level: 1.25 },
  thunder: { group: "weather", bus: "world", minGap: 0.7, level: 1 },
  thunderBig: { group: "weather", bus: "world", minGap: 0.7, level: 1 },
  coin: { group: "ui", bus: "ui", minGap: 0.06, level: 1.1 },
  coinUp: { group: "ui", bus: "ui", minGap: 0.06, level: 1.2 },
  sell: { group: "ui", bus: "ui", minGap: 0.06, level: 1.2 },
  repair: { group: "ui", bus: "ui", minGap: 0.2, level: 0.95 },
  jingle: { group: "stinger", bus: "ui", minGap: 1, level: 1 },
  fanfare: { group: "stinger", bus: "ui", minGap: 1, level: 1.2 },
  victory: { group: "stinger", bus: "ui", minGap: 1, level: 0.75 },
  defeat: { group: "stinger", bus: "ui", minGap: 1, level: 0.6 },
};

/** Most sounds of each group that may play at the same time. */
export const GROUP_VOICES: Readonly<Record<SoundGroup, number>> = {
  weapon: 5,
  impact: 4,
  voice: 3,
  step: 3,
  boss: 4,
  ui: 4,
  stinger: 2,
  weather: 2,
};

/** Most sounds of any kind that may play at the same time. */
export const MAX_VOICES = 16;

/** The master volume. It is modest on purpose: the compressor after it keeps a busy wave from clipping. */
export const MASTER_VOLUME = 0.45;

/** The key that turns the sound on and off. */
export const MUTE_KEY = "KeyM";
export const MUTE_STORAGE_KEY = "td-sound-muted";

// ---- How the director turns game state into sound ----

/** Seconds of game time between two plays of each walking sound while that kind of enemy is on the map. */
export const STEP_INTERVAL = { infantry: 0.42, fast: 0.3, heavy: 0.62, boss: 0.95, titan: 1.15 } as const;

/** Chance that one hit on an enemy that survives it makes a cry. The hurt sound is also rate-limited. */
export const HURT_CHANCE = { infantry: 0.25, fast: 0.25, heavy: 0.45, boss: 0.2, titan: 0.2 } as const;

/** Bosses start to breathe hard and roar angrily below this share of their HP. */
export const BOSS_WEAK_SHARE = 0.35;
export const BREATH_INTERVAL = 2.4;
/** The angry roar comes every this many seconds of game time, a little different each time. */
export const ROAR_INTERVAL_MIN = 7;
export const ROAR_INTERVAL_MAX = 10;

/** The world goes this quiet, for this many seconds, before the Titan comes in. */
export const HUSH_LEVEL = 0.18;
export const HUSH_SECONDS = 1.3;

/** The Base's hit sound is a thunder crack from this many HP lost at once (the Titan costs 5). */
export const BIG_HIT_HP = 5;
