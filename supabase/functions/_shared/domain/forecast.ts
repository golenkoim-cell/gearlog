// "Due around Wed, 9 Dec" — when will a part hit its limit at the rider's current pace?
import type { ISODate, Ride, Trigger, Usage, WearRule } from './types.ts';
import { addDays, DAY_MS, toMs } from './time.ts';
import { wearState } from './wear.ts';

export interface Pace {
  kmPerDay: number;
  hoursPerDay: number;
  /** Window that produced the pace (28 days, or the 90-day fallback). */
  windowDays: number;
}

/**
 * Average daily km and moving hours on one bike over the trailing window [asOf - N days, asOf).
 * Tries 28 days, falls back to 90; null when the bike has not been ridden in 90 days.
 */
export function bikePace(rides: Ride[], bikeId: string, asOf: ISODate, windows: number[] = [28, 90]): Pace | null {
  const end = toMs(asOf);
  for (const windowDays of windows) {
    const start = end - windowDays * DAY_MS;
    let km = 0;
    let seconds = 0;
    for (const r of rides) {
      if (r.bikeId !== bikeId) continue;
      const t = toMs(r.startedAt);
      if (t >= start && t < end) {
        km += r.distanceKm;
        seconds += r.movingSeconds;
      }
    }
    if (km > 0) return { kmPerDay: km / windowDays, hoursPerDay: seconds / 3600 / windowDays, windowDays };
  }
  return null;
}

export interface Forecast {
  /** null when no limit can be projected (usage-based rule and no recent riding). */
  dueDate: string | null;
  /** Days from asOf; 0 = due now; negative = calendar limit already passed. */
  daysUntil: number | null;
  trigger: Trigger | null;
}

export function forecastDue(rule: WearRule, usage: Usage, asOf: ISODate, pace: Pace | null): Forecast {
  const state = wearState(rule, usage);
  const candidates: { trigger: Trigger; days: number }[] = [];

  const d = state.perTrigger.distance;
  if (d) {
    if (d.remaining <= 0) candidates.push({ trigger: 'distance', days: 0 });
    else if (pace && pace.kmPerDay > 0) candidates.push({ trigger: 'distance', days: Math.ceil(d.remaining / pace.kmPerDay) });
  }
  const h = state.perTrigger.moving_time;
  if (h) {
    if (h.remaining <= 0) candidates.push({ trigger: 'moving_time', days: 0 });
    else if (pace && pace.hoursPerDay > 0) candidates.push({ trigger: 'moving_time', days: Math.ceil(h.remaining / pace.hoursPerDay) });
  }
  const c = state.perTrigger.calendar;
  if (c) candidates.push({ trigger: 'calendar', days: c.remaining });

  if (candidates.length === 0) return { dueDate: null, daysUntil: null, trigger: null };
  candidates.sort((a, b) => a.days - b.days);
  const first = candidates[0];
  return { dueDate: addDays(asOf, first.days), daysUntil: first.days, trigger: first.trigger };
}
