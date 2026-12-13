// Wear progress and status for one component.
import type { Trigger, Usage, WearRule } from './types.ts';

export type WearStatus = 'ok' | 'watch' | 'due_soon' | 'overdue';

/** From this progress a part is shown neutral ("watch") instead of lime ("ok"). */
export const WATCH_AT = 0.75;

export interface TriggerState {
  used: number;
  limit: number;
  remaining: number;
  progress: number;
}

export interface WearState {
  /** Highest progress across the rule's limits (can exceed 1). */
  progress: number;
  /** The limit closest to (or furthest past) its end — drives the subtitle copy. */
  limiting: Trigger;
  status: WearStatus;
  perTrigger: Partial<Record<Trigger, TriggerState>>;
}

export function statusFor(progress: number, notifyAt: number): WearStatus {
  if (progress >= 1) return 'overdue';
  if (progress >= notifyAt) return 'due_soon';
  if (progress >= WATCH_AT) return 'watch';
  return 'ok';
}

export function wearState(rule: WearRule, usage: Usage): WearState {
  const perTrigger: Partial<Record<Trigger, TriggerState>> = {};
  const add = (t: Trigger, used: number, limit: number | null | undefined) => {
    if (limit == null) return;
    if (!(limit > 0)) throw new Error(`Wear limit for ${t} must be > 0`);
    perTrigger[t] = { used, limit, remaining: limit - used, progress: used / limit };
  };
  add('distance', usage.distanceKm, rule.distanceKm);
  add('moving_time', usage.movingHours, rule.movingHours);
  add('calendar', usage.days, rule.calendarDays);

  const entries = Object.entries(perTrigger) as [Trigger, TriggerState][];
  if (entries.length === 0) throw new Error('Wear rule needs at least one limit');

  let limiting = entries[0][0];
  let progress = entries[0][1].progress;
  for (const [t, s] of entries) {
    if (s.progress > progress) {
      progress = s.progress;
      limiting = t;
    }
  }
  return { progress, limiting, status: statusFor(progress, rule.notifyAt), perTrigger };
}
