/**
 * How ruined the base is, as a whole number of steps from 0 (untouched) to `steps` (destroyed), worked out
 * from its HP and the maximum it has at that moment. The view draws the castle from this number.
 *
 * It scales with the maximum, so the base looks whole at full HP and destroyed at 0 whether the maximum is
 * 10 or 20. With a maximum of 10 every HP is one step. With 20 every 2 HP is. The two ends are exact:
 * the base is only 0 steps at full HP and only `steps` at 0 HP, however close to them the HP is.
 */
export function baseDamageStep(hp: number, maxHp: number, steps: number): number {
  if (maxHp <= 0 || hp <= 0) return steps;
  if (hp >= maxHp) return 0;
  const raw = Math.round(steps * (1 - hp / maxHp));
  return Math.min(steps - 1, Math.max(1, raw));
}
