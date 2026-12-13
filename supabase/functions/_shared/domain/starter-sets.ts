// Component templates and the one-tap starter set added with a new bike (v1).
// v2 replaces starter sets with the bike model's real spec where a data source exists.
import type { ComponentCategory, WearRule } from './types.ts';

export type BikeType = 'road' | 'gravel' | 'mountain' | 'commute' | 'other';
export type DefaultClock = 'distance' | 'moving_time' | 'calendar';

export interface Template {
  id: string;
  category: ComponentCategory;
  name: string;
  /** Which limit the Add component screen pre-selects. All three are shown as suggestions. */
  defaultClock: DefaultClock;
  distanceKm: number;
  movingHours: number;
  calendarDays: number;
}

/** Starting points, not manufacturer specs — riders tune them. Months → days at 30.4 (3 mo = 91). */
export const TEMPLATES: Record<string, Template> = {
  chain: { id: 'chain', category: 'chain', name: 'Chain', defaultClock: 'distance', distanceKm: 3000, movingHours: 120, calendarDays: 365 },
  cassette: { id: 'cassette', category: 'cassette', name: 'Cassette', defaultClock: 'distance', distanceKm: 9000, movingHours: 360, calendarDays: 730 },
  tyre: { id: 'tyre', category: 'tyre', name: 'Tyre', defaultClock: 'distance', distanceKm: 4000, movingHours: 160, calendarDays: 730 },
  sealant: { id: 'sealant', category: 'sealant', name: 'Tubeless sealant', defaultClock: 'calendar', distanceKm: 3000, movingHours: 100, calendarDays: 91 },
  brake_pads: { id: 'brake_pads', category: 'brake_pads', name: 'Brake pads', defaultClock: 'distance', distanceKm: 2000, movingHours: 80, calendarDays: 365 },
  fork: { id: 'fork', category: 'fork', name: 'Fork lower service', defaultClock: 'moving_time', distanceKm: 2500, movingHours: 50, calendarDays: 365 },
  shock: { id: 'shock', category: 'shock', name: 'Shock air-can service', defaultClock: 'moving_time', distanceKm: 2500, movingHours: 50, calendarDays: 365 },
  dropper: { id: 'dropper', category: 'dropper', name: 'Dropper post service', defaultClock: 'moving_time', distanceKm: 5000, movingHours: 200, calendarDays: 365 },
  bar_tape: { id: 'bar_tape', category: 'bar_tape', name: 'Bar tape', defaultClock: 'calendar', distanceKm: 10000, movingHours: 400, calendarDays: 365 },
  cables: { id: 'cables', category: 'cables', name: 'Shift cable', defaultClock: 'calendar', distanceKm: 8000, movingHours: 320, calendarDays: 365 },
};

/** The rule a template produces: only the default clock is set. "Either" adds calendar on top. */
export function ruleFromTemplate(t: Template, notifyAt = 0.9): WearRule {
  return {
    distanceKm: t.defaultClock === 'distance' ? t.distanceKm : null,
    movingHours: t.defaultClock === 'moving_time' ? t.movingHours : null,
    calendarDays: t.defaultClock === 'calendar' ? t.calendarDays : null,
    notifyAt,
  };
}

export interface StarterPart {
  templateId: string;
  category: ComponentCategory;
  name: string;
  rule: WearRule;
}

export interface StarterOptions {
  /** Tubeless setup → sealant front + rear. Default: true for gravel and mountain. */
  tubeless?: boolean;
  /** Mountain only: rear shock too. */
  fullSuspension?: boolean;
}

const part = (id: string, suffix?: string): StarterPart => {
  const t = TEMPLATES[id];
  return { templateId: id, category: t.category, name: suffix ? `${t.name} · ${suffix}` : t.name, rule: ruleFromTemplate(t) };
};

/**
 * Parts added in one tap when a bike is created. The user can untick any before saving.
 * gravel 10 · mountain 10 (11 full-suspension) · road 8 (10 tubeless) · commute 7 · other 3
 */
export function starterSet(type: BikeType, opts: StarterOptions = {}): StarterPart[] {
  const tubeless = opts.tubeless ?? (type === 'gravel' || type === 'mountain');
  const wheels = [part('tyre', 'front'), part('tyre', 'rear'), ...(tubeless ? [part('sealant', 'front'), part('sealant', 'rear')] : [])];
  const brakes = [part('brake_pads', 'front'), part('brake_pads', 'rear')];
  const drive = [part('chain'), part('cassette')];
  switch (type) {
    case 'gravel':
      return [...drive, ...wheels, ...brakes, part('bar_tape'), part('cables')];
    case 'road':
      return [...drive, ...wheels, ...brakes, part('bar_tape'), part('cables')];
    case 'mountain':
      return [...drive, ...wheels, ...brakes, part('fork'), ...(opts.fullSuspension ? [part('shock')] : []), part('dropper')];
    case 'commute':
      return [...drive, ...wheels, ...brakes, part('cables')];
    default:
      return [...drive, part('brake_pads')];
  }
}

/** "Track wear by" on Add component. Either = distance + calendar, whichever comes first. */
export type ClockChoice = DefaultClock | 'either';

export interface Limits {
  distanceKm: number;
  movingHours: number;
  calendarDays: number;
}

/** The rule the Add component form produces: only the chosen clock(s) get a limit. */
export function ruleFor(clock: ClockChoice, limits: Limits, notifyAt = 0.9): WearRule {
  const on = (c: DefaultClock) => clock === c || (clock === 'either' && c !== 'moving_time');
  return {
    distanceKm: on('distance') ? limits.distanceKm : null,
    movingHours: on('moving_time') ? limits.movingHours : null,
    calendarDays: on('calendar') ? limits.calendarDays : null,
    notifyAt,
  };
}

/** Months shown in the UI ↔ days stored. 30.4 days a month: 3 → 91, 12 → 365, 24 → 730. */
export const monthsToDays = (months: number) => Math.round(months * 30.4);
export const daysToMonths = (days: number) => Math.round(days / 30.4);
