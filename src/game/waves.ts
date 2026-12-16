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
}

export interface WaveDef {
  readonly groups: readonly WaveGroup[];
}

export interface SpawnEvent {
  /** Seconds after the wave started. */
  readonly time: number;
  readonly type: EnemyTypeId;
}

/** Longest allowed gap between members of one group, in seconds. Keeps groups bunched up. */
export const MAX_GROUP_GAP = 0.6;

const INFANTRY_GAP = 0.25;
const FAST_GAP = 0.5;
const HEAVY_GAP = 0.3;

const infantry = (count: number, delay = 0): WaveGroup => ({ type: "infantry", count, delay, gap: INFANTRY_GAP });
const fast = (count: number, delay = 0): WaveGroup => ({ type: "fast", count, delay, gap: FAST_GAP });
const heavy = (count: number, delay = 0): WaveGroup => ({ type: "heavy", count, delay, gap: HEAVY_GAP });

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
  { groups: [infantry(20), heavy(14, 6), fast(32, 14), { type: "boss", count: 1, delay: 20, gap: 0 }] },
];

/** Every spawn of a wave in time order. Same wave in, same schedule out. */
export function spawnSchedule(wave: WaveDef): SpawnEvent[] {
  const events: SpawnEvent[] = [];
  for (const group of wave.groups) {
    for (let i = 0; i < group.count; i++) {
      events.push({ time: group.delay + i * group.gap, type: group.type });
    }
  }
  // Array.prototype.sort is stable, so equal times keep group order.
  return events.sort((a, b) => a.time - b.time);
}

/** How many enemies of one type a wave sends. */
export interface EnemyCount {
  readonly type: EnemyTypeId;
  readonly count: number;
}

export interface WaveSummary {
  readonly total: number;
  /** One entry per type, in the order the types first appear in the wave. */
  readonly counts: readonly EnemyCount[];
}

/**
 * What a wave will send, worked out from its spawn schedule, which is the very list the game spawns
 * from. So the preview cannot disagree with what actually arrives.
 */
export function summarizeWave(wave: WaveDef): WaveSummary {
  const counts = new Map<EnemyTypeId, number>();
  for (const event of spawnSchedule(wave)) {
    counts.set(event.type, (counts.get(event.type) ?? 0) + 1);
  }
  const list = [...counts].map(([type, count]) => ({ type, count }));
  return { total: list.reduce((sum, c) => sum + c.count, 0), counts: list };
}
