// Service timeline (05 Service): which parts are open and which group they sit in.
import type { ComponentCategory } from './types.ts';
import type { Forecast } from './forecast.ts';
import type { WearState } from './wear.ts';
import { WATCH_AT } from './wear.ts';

export type ServiceBucket = 'overdue' | 'this_week' | 'later';

/** A part shows on the Service timeline (and in Garage "Up next") from "watch" (75 %) on. */
export function isOpen(state: WearState): boolean {
  return state.progress >= WATCH_AT;
}

/**
 * Overdue: past a limit. This week: due soon, or forecast within 7 days. Later: everything else that is open.
 * Snoozed parts drop to Later until the snooze ends (they stay visible, they just stop nagging).
 */
export function serviceBucket(state: WearState, forecast: Forecast, snoozed = false): ServiceBucket {
  if (state.status === 'overdue') return 'overdue';
  if (snoozed) return 'later';
  if (state.status === 'due_soon') return 'this_week';
  if (forecast.daysUntil != null && forecast.daysUntil <= 7) return 'this_week';
  return 'later';
}

/**
 * Parts that are serviced rather than swapped: "Service" resets the same part's counter (docs/03).
 * Log service opens on Service for these, on Replace for everything else.
 */
export const RESET_CATEGORIES: ReadonlySet<ComponentCategory> = new Set<ComponentCategory>(['sealant', 'fork', 'shock', 'dropper']);

export interface WearCheckSpec {
  unit: '%' | 'mm';
  /** Default replace line; a reading can carry its own. */
  replaceAt: number;
  /** Chain stretch grows with wear; pad and tyre thickness shrink. */
  higherIsWorse: boolean;
}

/** Manual wear readings (chain checker, pad thickness). They do not change progress in v1 (docs/04 §7). */
export const WEAR_CHECKS: Partial<Record<ComponentCategory, WearCheckSpec>> = {
  chain: { unit: '%', replaceAt: 0.75, higherIsWorse: true },
  brake_pads: { unit: 'mm', replaceAt: 1, higherIsWorse: false },
  rotor: { unit: 'mm', replaceAt: 1.5, higherIsWorse: false },
  tyre: { unit: 'mm', replaceAt: 1, higherIsWorse: false },
};

/** A reading past the replace line marks the part overdue in the UI copy. */
export function pastReplaceLine(spec: WearCheckSpec, value: number, replaceAt = spec.replaceAt): boolean {
  return spec.higherIsWorse ? value >= replaceAt : value <= replaceAt;
}
