import type { EnemyTypeId } from "./enemies";

/**
 * One group of enemies. Members spawn `gap` seconds apart, starting `delay` seconds after the wave starts.
 * A small gap makes the group travel as a clump.
 */
export interface WaveGroup {
  readonly type: EnemyTypeId;
  readonly count: number;
  readonly delay: number;
  readonly gap: number;
  /** Multiplies the HP of every enemy in the group. Leave it out for 1, the type's normal HP. */
  readonly hpScale?: number;
}

export interface WaveDef {
  readonly groups: readonly WaveGroup[];
}

export interface SpawnEvent {
  /** Seconds after the wave started. */
  readonly time: number;
  readonly type: EnemyTypeId;
  /** HP multiplier for this enemy. 1 is the type's normal HP. */
  readonly hpScale: number;
}

/** Longest allowed gap between members of one group, in seconds. Keeps groups bunched up. */
export const MAX_GROUP_GAP = 0.6;

const INFANTRY_GAP = 0.25;
const FAST_GAP = 0.5;
const HEAVY_GAP = 0.3;

const infantry = (count: number, delay = 0, hpScale?: number): WaveGroup => ({ type: "infantry", count, delay, gap: INFANTRY_GAP, hpScale });
const fast = (count: number, delay = 0, hpScale?: number): WaveGroup => ({ type: "fast", count, delay, gap: FAST_GAP, hpScale });
const heavy = (count: number, delay = 0, hpScale?: number): WaveGroup => ({ type: "heavy", count, delay, gap: HEAVY_GAP, hpScale });
const boss = (delay: number): WaveGroup => ({ type: "boss", count: 1, delay, gap: 0 });
const titan = (delay: number): WaveGroup => ({ type: "titan", count: 1, delay, gap: 0 });

/**
 * Twenty waves. The boss comes on wave 10 and the Titan on wave 20.
 *
 * Waves 1 to 10 use normal enemies. From wave 11 the groups carry an HP multiplier (`hpScale`) that
 * grows towards the end, on top of bigger groups. Counts alone would not do it: a fully upgraded
 * layout kills more than 200 normal fast enemies without a leak, so the late waves make each enemy
 * tougher instead. The bounty stays per enemy, so a tougher wave does not pay more.
 */
export const WAVES: readonly WaveDef[] = [
  { groups: [infantry(5)] },
  { groups: [infantry(7)] },
  { groups: [infantry(6), fast(8, 6)] },
  { groups: [infantry(11), heavy(4, 8)] },
  { groups: [fast(25), infantry(11, 7)] },
  { groups: [heavy(7), infantry(14, 6)] },
  { groups: [fast(28), heavy(7, 8), infantry(16, 16)] },
  { groups: [heavy(10), infantry(18, 8)] },
  { groups: [fast(36), heavy(10, 8), infantry(18, 18)] },
  { groups: [infantry(20), heavy(14, 6), fast(32, 14), boss(20)] },
  // 11: veteran heavies
  { groups: [heavy(16, 0, 2.9), infantry(18, 6, 2.9)] },
  // 12: a fast swarm
  { groups: [fast(48, 0, 3.3), infantry(16, 8, 3.3)] },
  // 13: heavies, then fast, then infantry, one after the other
  { groups: [heavy(18, 0, 2.7), fast(30, 8, 2.7), infantry(22, 14, 2.7)] },
  // 14: a wall of heavies
  { groups: [heavy(26, 0, 4.3), infantry(14, 8, 4.3)] },
  // 15: a storm of fast enemies with heavy escorts
  { groups: [fast(64, 0, 4.5), heavy(10, 10, 4.5)] },
  // 16: everything
  { groups: [infantry(28, 0, 6.1), heavy(20, 6, 6.1), fast(44, 14, 6.1)] },
  // 17: an armoured column
  { groups: [heavy(32, 0, 5.4), infantry(22, 10, 5.4)] },
  // 18: two fast rushes with heavies between
  { groups: [fast(54, 0, 5.4), heavy(22, 6, 5.4), fast(44, 20, 5.4), infantry(20, 28, 5.4)] },
  // 19: the last wave before the finale
  { groups: [infantry(32, 0, 6.0), heavy(30, 6, 6.0), fast(64, 14, 6.0)] },
  // 20: the Titan, with a large escort
  { groups: [infantry(30, 0, 3.1), heavy(26, 8, 3.1), fast(52, 16, 3.1), titan(24)] },
];

/** Every spawn of a wave in time order. Same wave in, same schedule out. */
export function spawnSchedule(wave: WaveDef): SpawnEvent[] {
  const events: SpawnEvent[] = [];
  for (const group of wave.groups) {
    for (let i = 0; i < group.count; i++) {
      events.push({ time: group.delay + i * group.gap, type: group.type, hpScale: group.hpScale ?? 1 });
    }
  }
  // Array.prototype.sort is stable, so equal times keep group order.
  return events.sort((a, b) => a.time - b.time);
}

/** How many enemies of one type a wave sends. */
export interface EnemyCount {
  readonly type: EnemyTypeId;
  readonly count: number;
  /** HP multiplier of these enemies. 1 is the type's normal HP. */
  readonly hpScale: number;
}

export interface WaveSummary {
  readonly total: number;
  /** One entry per type and HP multiplier, in the order they first appear in the wave. */
  readonly counts: readonly EnemyCount[];
}

/**
 * What a wave will send, worked out from its spawn schedule, which is the very list the game spawns
 * from. So the preview cannot disagree with what actually arrives.
 */
export function summarizeWave(wave: WaveDef): WaveSummary {
  const counts = new Map<string, EnemyCount>();
  for (const event of spawnSchedule(wave)) {
    const key = `${event.type}@${event.hpScale}`;
    const entry = counts.get(key);
    if (entry) counts.set(key, { ...entry, count: entry.count + 1 });
    else counts.set(key, { type: event.type, count: 1, hpScale: event.hpScale });
  }
  const list = [...counts.values()];
  return { total: list.reduce((sum, c) => sum + c.count, 0), counts: list };
}
