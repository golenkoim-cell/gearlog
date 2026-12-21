// Domain types shared by every engine module.
// Pure data — no I/O. Dates are ISO strings: 'YYYY-MM-DD' or full timestamps ('2026-12-06T07:30:00Z').
// Money is always integer cents.

export type ISODate = string;

export type ComponentCategory =
  | 'chain'
  | 'cassette'
  | 'chainring'
  | 'derailleur'
  | 'bottom_bracket'
  | 'tyre'
  | 'sealant'
  | 'wheel'
  | 'brake_pads'
  | 'rotor'
  | 'fork'
  | 'shock'
  | 'dropper'
  | 'bar_tape'
  | 'cables'
  | 'headset'
  | 'shoe'
  | 'other';

/** Categories that indoor (trainer) rides wear when Settings.indoorDrivetrainOnly is on. */
export const DRIVETRAIN_CATEGORIES: ReadonlySet<ComponentCategory> = new Set<ComponentCategory>([
  'chain',
  'cassette',
  'chainring',
  'derailleur',
  'bottom_bracket',
]);

/** Indoor activities always wear these: the drivetrain on a trainer, and shoes on a treadmill. */
export const INDOOR_WEAR_CATEGORIES: ReadonlySet<ComponentCategory> = new Set<ComponentCategory>([
  ...DRIVETRAIN_CATEGORIES,
  'shoe',
]);

/** A piece of gear: a bike (with components) or a pair of running shoes (one implicit 'shoe' component). */
export type GearKind = 'bike' | 'shoe';

export type Trigger = 'distance' | 'moving_time' | 'calendar';

/**
 * A wear rule has one or more limits. Whichever limit is reached first wins
 * ("Either" in the UI = distance + calendar set together).
 */
export interface WearRule {
  distanceKm?: number | null;
  movingHours?: number | null;
  calendarDays?: number | null;
  /** Progress (0..1) at which the part becomes "due soon" and a reminder fires. Default 0.9. */
  notifyAt: number;
}

export interface Usage {
  distanceKm: number;
  movingHours: number;
  days: number;
}

export interface Component {
  id: string;
  category: ComponentCategory;
  name: string;
  rule: WearRule;
  /** Start of the current life: install date, or the last service that reset the counter (e.g. sealant top-up). */
  counterResetAt: ISODate;
  /** Usage the part already had when tracking started (second-hand part, existing bike). */
  initialUsage?: Usage | null;
  retiredAt?: ISODate | null;
}

/** A component sits on a bike for a window of time. Parts (wheels!) can move between bikes. */
export interface Installation {
  componentId: string;
  bikeId: string;
  from: ISODate;
  to?: ISODate | null;
}

export type RideSource = 'strava' | 'garmin' | 'manual';

export interface Ride {
  id: string;
  /** null = unassigned (shows in the "Which bike was this?" inbox). */
  bikeId: string | null;
  startedAt: ISODate;
  distanceKm: number;
  movingSeconds: number;
  indoor: boolean;
  source: RideSource;
  name?: string;
  /** Display only (Activity screen): what Strava called it. Wear rules never read this. */
  kind?: 'ride' | 'run' | 'walk';
}

export interface Settings {
  /** Trainer rides only age drivetrain parts (not tyres, sealant, brakes). Default true. */
  indoorDrivetrainOnly: boolean;
}

export const DEFAULT_SETTINGS: Settings = { indoorDrivetrainOnly: true };

export interface Bike {
  id: string;
  name: string;
  purchasedAt: ISODate;
  /**
   * Odometer when the app starts counting rides (at trackingSince). Two sources:
   *  - entered by hand (used bike, or a bike added without history), or
   *  - seeded from Strava's own total for the gear, so no ride history needs importing.
   */
  startingOdometerKm: number;
  /** When ride counting starts. Default = purchasedAt (full backfill). Seeded bikes: the seed date. */
  trackingSince?: ISODate | null;
  /** Km on the bike when YOU bought it (0 for new). Cost per km only counts km after this. */
  odometerAtPurchaseKm?: number;
  retiredAt?: ISODate | null;
}

export type CostKind = 'purchase' | 'upgrade' | 'wear_part' | 'service' | 'sale';

export interface CostEntry {
  id: string;
  bikeId: string;
  date: ISODate;
  kind: CostKind;
  /** Always positive. 'sale' is subtracted by the engine. */
  amountCents: number;
  label: string;
  componentId?: string | null;
}
