// Bike-level roll-ups shown on the Garage card.
import type { WearState } from './wear.ts';

/** Average remaining life across active parts, 0–100. Overdue parts count as 0 %, never negative. */
export function bikeHealth(states: WearState[]): number {
  if (states.length === 0) return 100;
  const remaining = states.reduce((sum, s) => sum + (1 - Math.min(s.progress, 1)), 0);
  return Math.round((remaining / states.length) * 100);
}

/** "2 need attention" chip: parts that are due soon or overdue. */
export function attentionCount(states: WearState[]): number {
  return states.filter((s) => s.status === 'due_soon' || s.status === 'overdue').length;
}
