// Copy shared by demo and Supabase repos so both read the same. Engine numbers in, phrases out.
import type { ComponentCategory, Trigger, WearRule } from '@domain/types.ts';
import type { TriggerState, WearStatus } from '@domain/wear.ts';
import type { BikeType } from '@domain/starter-sets.ts';
import { daysToMonths } from '@domain/starter-sets.ts';
import { addDays } from '@domain/time.ts';
import { fullDate, kmPlain } from '../lib/format.ts';

const unit: Record<Trigger, string> = { distance: 'km', moving_time: 'h', calendar: 'days' };
const n = (v: number) => Math.round(v).toLocaleString('en-GB');

/** "2,940 / 3,000 km", "41 / 90 days" */
export function usageLabel(t: Trigger, s: TriggerState): string {
  return `${n(s.used)} / ${n(s.limit)} ${unit[t]}`;
}

/** Garage "Up next": "Due in 60 km", "22 days over", "350 km left" */
export function badgeLabel(t: Trigger, s: TriggerState, status: WearStatus): string {
  if (s.remaining <= 0) return `${n(-s.remaining)} ${unit[t]} over`;
  if (status === 'due_soon') return `Due in ${n(s.remaining)} ${unit[t]}`;
  return `${n(s.remaining)} ${unit[t]} left`;
}

/** "60 km left", "12 h left", "49 days left", "22 days over" */
export function leftLabel(t: Trigger, s: TriggerState): string {
  if (s.remaining <= 0) return `${n(-s.remaining)} ${unit[t]} over`;
  return `${n(s.remaining)} ${unit[t]} left`;
}

const months = (days: number) => {
  const m = daysToMonths(days);
  return m === 12 ? 'year' : m % 12 === 0 ? `${m / 12} years` : m === 1 ? 'month' : `${m} months`;
};

/** Chip on the component screen: "Every 3,000 km", "Every 3 months", "Every 50 h" — the limiting clock. */
export function intervalLabel(rule: WearRule, limiting: Trigger): string {
  if (limiting === 'distance' && rule.distanceKm) return `Every ${kmPlain(rule.distanceKm)} km`;
  if (limiting === 'moving_time' && rule.movingHours) return `Every ${n(rule.movingHours)} ride hours`;
  if (rule.calendarDays) return `Every ${months(rule.calendarDays)}`;
  return '';
}

/** Lower-case form for list subtitles: "every 3 months", "yearly". */
export function intervalPhrase(rule: WearRule, limiting: Trigger): string {
  if (limiting === 'calendar' && rule.calendarDays && daysToMonths(rule.calendarDays) === 12) return 'yearly';
  return intervalLabel(rule, limiting).replace(/^Every/, 'every');
}

/** After a reset today: "Due again at 11,412 km", "Due again after 50 ride hours", "Due again on 7 Mar 2027". */
export function nextDueLabel(rule: WearRule, odometerKm: number, today: string): string {
  if (rule.distanceKm) return `Due again at ${kmPlain(odometerKm + rule.distanceKm)} km`;
  if (rule.movingHours) return `Due again after ${n(rule.movingHours)} ride hours`;
  if (rule.calendarDays) return `Due again on ${fullDate(addDays(today, rule.calendarDays))}`;
  return '';
}

export const typeLabel: Record<BikeType, string> = { road: 'Road', gravel: 'Gravel', mountain: 'Mountain', commute: 'Commute', other: 'Bike' };

/** Bike detail groups, in screen order. */
export const GROUPS: { label: string; categories: ComponentCategory[] }[] = [
  { label: 'Drivetrain', categories: ['chain', 'cassette', 'chainring', 'derailleur', 'bottom_bracket', 'cables'] },
  { label: 'Wheels & tyres', categories: ['wheel', 'tyre', 'sealant'] },
  { label: 'Brakes', categories: ['brake_pads', 'rotor'] },
  { label: 'Suspension', categories: ['fork', 'shock', 'dropper'] },
  { label: 'Cockpit', categories: ['bar_tape', 'headset', 'other'] },
];

/** Parts of one Bike detail group, in category order (chain before cassette), then by name. */
export function inGroup<T extends { category: ComponentCategory; name: string }>(categories: ComponentCategory[], parts: T[]): T[] {
  return parts
    .filter((p) => categories.includes(p.category))
    .sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category) || a.name.localeCompare(b.name));
}

/** Part worth a look when this one is done: "Also check cassette". */
export const ALSO_CHECK: Partial<Record<ComponentCategory, ComponentCategory>> = {
  chain: 'cassette',
  cassette: 'chain',
  tyre: 'sealant',
  sealant: 'tyre',
  brake_pads: 'rotor',
  rotor: 'brake_pads',
};

/** History title for a service event. */
export function eventTitle(type: 'replaced' | 'upgraded' | 'serviced' | 'inspected', label: string): string {
  const l = label.charAt(0).toLowerCase() + label.slice(1);
  switch (type) {
    case 'replaced': return `Replaced ${l}`;
    case 'upgraded': return `Upgrade · ${label}`;
    case 'inspected': return `Checked ${l}`;
    default: return label;
  }
}

const BRANDS = ['enve', 'fairlight', 'scott', 'canyon', 'specialized', 'trek', 'giant', 'cannondale', 'cervélo', 'cervelo', 'orbea', 'bmc', 'cube', 'rose', 'lauf', '3t', 'open', 'bianchi', 'ridley', 'yeti', 'santa', 'pivot', 'merida', 'focus', 'ghost', 'kona', 'marin', 'surly', 'salsa', 'niner', 'rondo', 'vielo', 'standert', 'stevens', 'wilier', 'colnago', 'pinarello', 'factor', 'ribble', 'mondraker', 'propain', 'nukeproof', 'commencal', 'radon', 'yt'];

/** "ENVE Fray" → "Fray"; names that don't start with a known brand stay as they are. */
export function shortBikeName(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length > 1 && BRANDS.includes(words[0].toLowerCase())) {
    return words[0].toLowerCase() === 'santa' && words[1]?.toLowerCase() === 'cruz' ? words.slice(2).join(' ') || name : words.slice(1).join(' ');
  }
  return name;
}
