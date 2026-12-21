// Running shoes: a shoe is gear of kind 'shoe' with ONE implicit component (category 'shoe') that carries
// its retirement target. Everything else — usage from activities, status, forecast, reminders, cost per
// km/day — is the same engine as bikes.
import type { WearRule } from './types.ts';

/** Generic target when the runner has no retirement history. Common guidance is 500–800 km. */
export const DEFAULT_RETIRE_KM = 700;

/** Pairs retired with less than this were barely used (race flats tried once, wrong size) and say nothing. */
export const MIN_MEANINGFUL_KM = 100;

/**
 * "You retire shoes at about 800 km": median distance of the runner's retired pairs, rounded to 50 km.
 * Needs at least 3 meaningful pairs, otherwise DEFAULT_RETIRE_KM.
 */
export function suggestedRetireKm(retiredPairsKm: number[]): { km: number; basedOn: number } {
  const used = retiredPairsKm.filter((k) => k >= MIN_MEANINGFUL_KM).sort((a, b) => a - b);
  if (used.length < 3) return { km: DEFAULT_RETIRE_KM, basedOn: used.length };
  const mid = Math.floor(used.length / 2);
  const median = used.length % 2 ? used[mid] : (used[mid - 1] + used[mid]) / 2;
  return { km: Math.round(median / 50) * 50, basedOn: used.length };
}

/** The rule on a shoe's implicit component. Distance only — foam wears with km, not with time in the cupboard. */
export function shoeRule(retireAtKm: number, notifyAt = 0.9): WearRule {
  return { distanceKm: retireAtKm, movingHours: null, calendarDays: null, notifyAt };
}
