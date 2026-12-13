// Cost of ownership: what the bike has cost you per day and per km.
import type { Bike, CostEntry, CostKind, ISODate, Ride } from './types.ts';
import { addDays, daysBetween, monthEnds, toDateString, toMs } from './time.ts';

/** 'all' = purchase + upgrades + wear parts + service. 'bike_and_upgrades' leaves consumables out. */
export type CostMode = 'all' | 'bike_and_upgrades';

const KINDS: Record<CostMode, ReadonlySet<CostKind>> = {
  all: new Set<CostKind>(['purchase', 'upgrade', 'wear_part', 'service', 'sale']),
  bike_and_upgrades: new Set<CostKind>(['purchase', 'upgrade', 'sale']),
};

export interface CostBreakdown {
  purchaseCents: number;
  upgradesCents: number;
  wearAndServiceCents: number;
  /** Money back from selling parts (positive number, subtracted from the total). */
  salesCents: number;
}

export interface CostOfOwnership {
  asOf: string;
  mode: CostMode;
  totalCents: number;
  breakdown: CostBreakdown;
  /** Whole days since purchase, minimum 1 (day of purchase = day 1). */
  daysOwned: number;
  /** Km ridden since purchase — starting odometer of a used bike is NOT included. */
  kmRidden: number;
  perDayCents: number;
  /** null until the first km is ridden. */
  perKmCents: number | null;
}

export function costOfOwnership(
  bike: Bike,
  entries: CostEntry[],
  rides: Ride[],
  asOf: ISODate,
  mode: CostMode = 'all',
): CostOfOwnership {
  const endDate = bike.retiredAt && toMs(bike.retiredAt) < toMs(asOf) ? toDateString(bike.retiredAt) : toDateString(asOf);
  const kinds = KINDS[mode];

  const breakdown: CostBreakdown = { purchaseCents: 0, upgradesCents: 0, wearAndServiceCents: 0, salesCents: 0 };
  for (const e of entries) {
    if (e.bikeId !== bike.id || !kinds.has(e.kind)) continue;
    if (toDateString(e.date) > endDate) continue;
    if (e.kind === 'purchase') breakdown.purchaseCents += e.amountCents;
    else if (e.kind === 'upgrade') breakdown.upgradesCents += e.amountCents;
    else if (e.kind === 'sale') breakdown.salesCents += e.amountCents;
    else breakdown.wearAndServiceCents += e.amountCents;
  }
  const totalCents =
    breakdown.purchaseCents + breakdown.upgradesCents + breakdown.wearAndServiceCents - breakdown.salesCents;

  const daysOwned = Math.max(1, daysBetween(bike.purchasedAt, endDate));

  // Km ridden by you = odometer now − odometer when you bought it.
  // Odometer = starting odometer (at trackingSince) + counted rides since then.
  const from = toMs(bike.trackingSince ?? bike.purchasedAt);
  const to = toMs(endDate);
  let odometer = bike.startingOdometerKm;
  for (const r of rides) {
    if (r.bikeId !== bike.id) continue;
    const t = toMs(r.startedAt);
    if (t >= from && t < to) odometer += r.distanceKm;
  }
  const kmRidden = Math.max(0, odometer - (bike.odometerAtPurchaseKm ?? 0));

  return {
    asOf: endDate,
    mode,
    totalCents,
    breakdown,
    daysOwned,
    kmRidden,
    perDayCents: totalCents / daysOwned,
    perKmCents: kmRidden > 0 ? totalCents / kmRidden : null,
  };
}

/** The "A year ago" line: same calculation with asOf moved back 365 days. */
export function costYearAgo(bike: Bike, entries: CostEntry[], rides: Ride[], asOf: ISODate, mode: CostMode = 'all') {
  const then = addDays(asOf, -365);
  // No comparison before the bike existed, or before rides were counted (seeded bikes have no history).
  if (toMs(then) < toMs(bike.trackingSince ?? bike.purchasedAt)) return null;
  return costOfOwnership(bike, entries, rides, then, mode);
}

export interface CostPoint {
  date: string;
  perKmCents: number | null;
  perDayCents: number;
}

/**
 * Month-end points for the "Cost per km over time" chart, plus today.
 * Points before `minKm` ridden are dropped — per-km is meaningless (huge) in the first weeks.
 */
export function costSeries(
  bike: Bike,
  entries: CostEntry[],
  rides: Ride[],
  asOf: ISODate,
  mode: CostMode = 'all',
  minKm = 500,
): CostPoint[] {
  const points: CostPoint[] = [];
  const push = (label: string, cutoff: string) => {
    const c = costOfOwnership(bike, entries, rides, cutoff, mode);
    if (c.kmRidden >= minKm) points.push({ date: label, perKmCents: c.perKmCents, perDayCents: c.perDayCents });
  };
  // Snapshot at the end of each month: cutoff = first day of the next month (rides before it count).
  // Seeded bikes start at their seed date — earlier points would be fiction.
  for (const monthEnd of monthEnds(bike.trackingSince ?? bike.purchasedAt, asOf)) push(monthEnd, addDays(monthEnd, 1));
  push(toDateString(asOf), toDateString(asOf));
  return points;
}

/** €7.47 → "€7.47"; uses cents in, display string out. Locale formatting belongs in the client. */
export function formatEuro(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`;
}
