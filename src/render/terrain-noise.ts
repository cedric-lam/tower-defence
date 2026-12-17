/**
 * Repeatable "random" numbers for the terrain. The same tile always gets the same look, so the map does not
 * change from one run to the next and nothing needs a random seed saved anywhere. Returns a number from 0 up
 * to (not including) 1.
 */
export function noise(a: number, b: number, c = 0): number {
  let h = Math.imul(a + 1013, 374761393) ^ Math.imul(b + 2027, 668265263) ^ Math.imul(c + 3041, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A whole number from `low` to `high`, both included. */
export function noiseInt(low: number, high: number, a: number, b: number, c = 0): number {
  return low + Math.floor(noise(a, b, c) * (high - low + 1));
}

/** Pick one entry from a list. */
export function noisePick<T>(list: readonly T[], a: number, b: number, c = 0): T {
  return list[Math.floor(noise(a, b, c) * list.length) % list.length];
}

/** Multiply every colour channel by `factor`, keeping each in 0 to 255. */
export function shade(hex: number, factor: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((hex & 255) * factor)));
  return (r << 16) | (g << 8) | b;
}
