// Which rides age which component, and the resulting usage.
import type { Component, Installation, ISODate, Ride, Settings, Usage } from './types.ts';
import { DEFAULT_SETTINGS, INDOOR_WEAR_CATEGORIES } from './types.ts';
import { daysBetween, toMs } from './time.ts';

const ZERO: Usage = { distanceKm: 0, movingHours: 0, days: 0 };

/**
 * Usage of a component as of `asOf` (exclusive).
 *
 * A ride counts when ALL hold:
 *  - it is assigned to a bike (bikeId not null)
 *  - it started inside one of the component's installation windows on that bike
 *  - it started at or after counterResetAt and before asOf
 *  - it is not an indoor ride hitting a part outside INDOOR_WEAR_CATEGORIES while indoorDrivetrainOnly is on
 *    (trainer rides skip tyres and brakes; treadmill runs still wear shoes)
 *
 * Calendar days run from counterResetAt to asOf, on or off the bike (sealant dries in storage too).
 */
export function componentUsage(
  component: Component,
  installations: Installation[],
  rides: Ride[],
  asOf: ISODate,
  settings: Settings = DEFAULT_SETTINGS,
): Usage {
  const counts = rideCounter(component, installations, asOf, settings);
  let km = 0;
  let seconds = 0;
  for (const ride of rides) {
    if (!counts(ride)) continue;
    km += ride.distanceKm;
    seconds += ride.movingSeconds;
  }

  const init = component.initialUsage ?? ZERO;
  return {
    distanceKm: km + init.distanceKm,
    movingHours: seconds / 3600 + init.movingHours,
    days: Math.max(0, daysBetween(component.counterResetAt, asOf)) + init.days,
  };
}

/** The rules above as a predicate: does this ride age this component (as of `asOf`)? */
export function rideCounter(
  component: Component,
  installations: Installation[],
  asOf: ISODate,
  settings: Settings = DEFAULT_SETTINGS,
): (ride: Ride) => boolean {
  const asOfMs = toMs(asOf);
  const resetMs = toMs(component.counterResetAt);
  const windows = installations
    .filter((i) => i.componentId === component.id)
    .map((i) => ({
      bikeId: i.bikeId,
      from: Math.max(toMs(i.from), resetMs),
      to: Math.min(i.to ? toMs(i.to) : Number.POSITIVE_INFINITY, asOfMs),
    }))
    .filter((w) => w.to > w.from);
  const skipIndoor = settings.indoorDrivetrainOnly && !INDOOR_WEAR_CATEGORIES.has(component.category);

  return (ride) => {
    if (ride.bikeId === null) return false;
    if (ride.indoor && skipIndoor) return false;
    const t = toMs(ride.startedAt);
    return windows.some((w) => w.bikeId === ride.bikeId && t >= w.from && t < w.to);
  };
}

/**
 * "Aged 5 parts" on the Rides screen: components whose km or ride-hour clock this ride moved.
 * Calendar-only parts (bar tape, sealant) age every day anyway, so a ride does not count for them.
 */
export function partsAgedByRide(
  ride: Ride,
  components: Component[],
  installations: Installation[],
  asOf: ISODate,
  settings: Settings = DEFAULT_SETTINGS,
): Component[] {
  return components.filter(
    (c) => (c.rule.distanceKm != null || c.rule.movingHours != null) && rideCounter(c, installations, asOf, settings)(ride),
  );
}

/**
 * Km on a bike's clock: starting odometer + every assigned ride from `trackingSince` to asOf (indoor included).
 * For a bike seeded from Strava's gear total, rides before the seed are already inside the starting odometer.
 */
export function bikeOdometerKm(
  bikeId: string,
  startingOdometerKm: number,
  rides: Ride[],
  asOf: ISODate,
  trackingSince?: ISODate | null,
): number {
  const asOfMs = toMs(asOf);
  const fromMs = trackingSince ? toMs(trackingSince) : Number.NEGATIVE_INFINITY;
  let km = startingOdometerKm;
  for (const r of rides) {
    const t = toMs(r.startedAt);
    if (r.bikeId === bikeId && t >= fromMs && t < asOfMs) km += r.distanceKm;
  }
  return km;
}

/** Moving hours on a bike before asOf. */
export function bikeMovingHours(bikeId: string, rides: Ride[], asOf: ISODate): number {
  const asOfMs = toMs(asOf);
  let s = 0;
  for (const r of rides) {
    if (r.bikeId === bikeId && toMs(r.startedAt) < asOfMs) s += r.movingSeconds;
  }
  return s / 3600;
}

/**
 * Same ride recorded by two sources (Garmin direct + Strava, which also syncs from Garmin).
 * Duplicate when starts are within 120 s and distances within 3 %.
 * Keep the Strava copy as primary: it carries gear_id.
 */
export function isDuplicateRide(a: Ride, b: Ride): boolean {
  if (a.source === b.source) return false;
  const dt = Math.abs(toMs(a.startedAt) - toMs(b.startedAt));
  if (dt > 120_000) return false;
  const maxKm = Math.max(a.distanceKm, b.distanceKm);
  if (maxKm === 0) return true;
  return Math.abs(a.distanceKm - b.distanceKm) / maxKm <= 0.03;
}
