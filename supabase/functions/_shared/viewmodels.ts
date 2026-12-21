// Screen data for the iOS app. Pure functions: domain data in → JSON the app decodes out.
// Used by the `app-data` edge function (live) and scripts/export-previews.ts (Xcode previews from fixtures),
// so previews, tests and production share one shape. Swift mirrors these types in GearlogKit/Models.swift —
// change both together.
//
// Numbers stay raw (km, cents, 0..1 progress, ISO dates). Formatting and wording happen in Swift.
import {
  attentionCount,
  bikeHealth,
  bikeMovingHours,
  bikeOdometerKm,
  bikePace,
  componentUsage,
  costOfOwnership,
  costSeries,
  costYearAgo,
  forecastDue,
  suggestedRetireKm,
  toMs,
  wearState,
} from './domain/index.ts';
import type { Bike, Component, CostEntry, GearKind, Installation, Ride, Settings, Trigger, WearState, WearStatus } from './domain/index.ts';

// ───────────────────────────── input ─────────────────────────────
export interface GearBike extends Bike {
  kind: GearKind;
  /** bikes: road | gravel | mountain | commute | other. shoes: road | trail | track | mixed. */
  type: string;
  brand?: string | null;
}

export interface WearMeasurement {
  componentId: string;
  date: string;
  value: number;
}

export interface GearData {
  asOf: string;
  settings: Settings;
  gear: GearBike[];
  /** All components, retired ones included (for "previous chains"). */
  components: Component[];
  installations: Installation[];
  rides: Ride[];
  entries: CostEntry[];
  measurements: WearMeasurement[];
  /** km of the user's retired Strava shoes (gear_mappings.provider_retired). */
  retiredShoeKm: number[];
  partsBinCount: number;
  lastSyncAt: string | null;
}

// ───────────────────────────── output ────────────────────────────
export type Unit = 'km' | 'h' | 'days';

export interface UpNextVM {
  id: string; // component id
  kind: 'part' | 'shoe';
  name: string;
  gearId: string;
  gearName: string;
  status: WearStatus;
  progress: number;
  /** Remaining on the limiting clock; negative = over. */
  remaining: number;
  unit: Unit;
  dueDate: string | null;
}

export interface BikeCardVM {
  id: string;
  name: string;
  type: string;
  odometerKm: number;
  health: number;
  attentionCount: number;
  perDayCents: number | null;
  headline: UpNextVM | null;
}

export interface GarageVM {
  asOf: string;
  lastSyncAt: string | null;
  bikes: BikeCardVM[];
  upNext: UpNextVM[];
  partsBinCount: number;
  shoesToRetire: number;
}

export interface PartRowVM {
  id: string;
  name: string;
  group: 'Drivetrain' | 'Wheels' | 'Brakes' | 'Suspension' | 'Cockpit' | 'Other';
  status: WearStatus;
  progress: number;
  used: number;
  limit: number;
  unit: Unit;
}

export interface BikeVM {
  id: string;
  name: string;
  type: string;
  since: string;
  odometerKm: number;
  movingHours: number;
  perDayCents: number | null;
  parts: PartRowVM[];
}

export interface PartVM {
  id: string;
  name: string;
  gearId: string;
  gearName: string;
  status: WearStatus;
  progress: number;
  used: number;
  limit: number;
  unit: Unit;
  remaining: number;
  dueDate: string | null;
  paceKmPerWeek: number | null;
  installedAt: string;
  lastCheck: { value: number; date: string } | null;
  costCents: number | null;
  previous: { from: string; to: string; km: number }[];
}

export interface CostSummaryVM {
  totalCents: number;
  purchaseCents: number;
  upgradesCents: number;
  wearAndServiceCents: number;
  salesCents: number;
  daysOwned: number;
  kmRidden: number;
  perDayCents: number;
  perKmCents: number | null;
  yearAgo: { perDayCents: number; perKmCents: number | null } | null;
}

export interface CostVM {
  gearId: string;
  gearName: string;
  all: CostSummaryVM;
  bikeAndUpgrades: CostSummaryVM;
  series: { date: string; perKmCents: number | null }[];
}

export interface ShoeVM {
  id: string;
  /** The shoe's wear clock — open it with view 'part' like any component. */
  componentId: string;
  name: string;
  surface: string;
  km: number;
  targetKm: number;
  status: WearStatus;
}

export interface ShoesVM {
  suggestedRetireKm: number;
  basedOn: number;
  active: ShoeVM[];
  retiredCount: number;
  retiredKm: number;
}

export interface ServiceVM {
  overdue: UpNextVM[];
  thisWeek: UpNextVM[];
  later: UpNextVM[];
}

/** What the Lock Screen and Home Screen widgets show: the single most urgent item. */
export interface WidgetVM {
  updatedAt: string;
  item: UpNextVM | null;
}

// ───────────────────────────── internals ─────────────────────────
const UNIT: Record<Trigger, Unit> = { distance: 'km', moving_time: 'h', calendar: 'days' };
const GROUP: Record<string, PartRowVM['group']> = {
  chain: 'Drivetrain', cassette: 'Drivetrain', chainring: 'Drivetrain', derailleur: 'Drivetrain', bottom_bracket: 'Drivetrain',
  tyre: 'Wheels', sealant: 'Wheels', wheel: 'Wheels',
  brake_pads: 'Brakes', rotor: 'Brakes',
  fork: 'Suspension', shock: 'Suspension', dropper: 'Suspension',
  bar_tape: 'Cockpit', cables: 'Cockpit', headset: 'Cockpit',
};

interface Evaluated {
  component: Component;
  gear: GearBike;
  state: WearState;
  item: UpNextVM;
}

function currentGearOf(d: GearData, componentId: string): GearBike | undefined {
  const asOf = toMs(d.asOf);
  const inst = d.installations.find(
    (i) => i.componentId === componentId && toMs(i.from) <= asOf && (!i.to || toMs(i.to) > asOf),
  );
  return inst ? d.gear.find((g) => g.id === inst.bikeId) : undefined;
}

/** Every active (not retired) component installed on active gear, with its wear and forecast. */
function evaluate(d: GearData): Evaluated[] {
  const out: Evaluated[] = [];
  for (const c of d.components) {
    if (c.retiredAt) continue;
    const gear = currentGearOf(d, c.id);
    if (!gear || gear.retiredAt) continue;
    const usage = componentUsage(c, d.installations, d.rides, d.asOf, d.settings);
    const state = wearState(c.rule, usage);
    const pace = bikePace(d.rides, gear.id, d.asOf);
    const forecast = forecastDue(c.rule, usage, d.asOf, pace);
    const t = state.perTrigger[state.limiting]!;
    out.push({
      component: c,
      gear,
      state,
      item: {
        id: c.id,
        kind: gear.kind === 'shoe' ? 'shoe' : 'part',
        name: gear.kind === 'shoe' ? gear.name : c.name,
        gearId: gear.id,
        gearName: gear.name,
        status: state.status,
        progress: state.progress,
        remaining: t.remaining,
        unit: UNIT[state.limiting],
        dueDate: forecast.dueDate,
      },
    });
  }
  return out.sort((a, b) => b.state.progress - a.state.progress);
}

function summary(c: ReturnType<typeof costOfOwnership>, ago: ReturnType<typeof costYearAgo>): CostSummaryVM {
  return {
    totalCents: c.totalCents,
    purchaseCents: c.breakdown.purchaseCents,
    upgradesCents: c.breakdown.upgradesCents,
    wearAndServiceCents: c.breakdown.wearAndServiceCents,
    salesCents: c.breakdown.salesCents,
    daysOwned: c.daysOwned,
    kmRidden: c.kmRidden,
    perDayCents: c.perDayCents,
    perKmCents: c.perKmCents,
    yearAgo: ago ? { perDayCents: ago.perDayCents, perKmCents: ago.perKmCents } : null,
  };
}

const NEEDS_ATTENTION = new Set<WearStatus>(['due_soon', 'overdue']);

// ───────────────────────────── builders ──────────────────────────
export function buildGarage(d: GearData): GarageVM {
  const all = evaluate(d);
  const bikes = d.gear.filter((g) => g.kind === 'bike' && !g.retiredAt);
  return {
    asOf: d.asOf,
    lastSyncAt: d.lastSyncAt,
    bikes: bikes.map((b) => {
      const mine = all.filter((e) => e.gear.id === b.id);
      const states = mine.map((e) => e.state);
      const hasPurchase = d.entries.some((e) => e.bikeId === b.id && e.kind === 'purchase');
      return {
        id: b.id,
        name: b.name,
        type: b.type,
        odometerKm: bikeOdometerKm(b.id, b.startingOdometerKm, d.rides, d.asOf, b.trackingSince),
        health: bikeHealth(states),
        attentionCount: attentionCount(states),
        perDayCents: hasPurchase ? costOfOwnership(b, d.entries, d.rides, d.asOf).perDayCents : null,
        headline: mine.find((e) => NEEDS_ATTENTION.has(e.state.status))?.item ?? null,
      };
    }),
    upNext: all.filter((e) => e.state.status !== 'ok').slice(0, 3).map((e) => e.item),
    partsBinCount: d.partsBinCount,
    shoesToRetire: all.filter((e) => e.gear.kind === 'shoe' && NEEDS_ATTENTION.has(e.state.status)).length,
  };
}

export function buildBike(d: GearData, bikeId: string): BikeVM {
  const b = d.gear.find((g) => g.id === bikeId);
  if (!b) throw new Error(`gear ${bikeId} not found`);
  const hasPurchase = d.entries.some((e) => e.bikeId === b.id && e.kind === 'purchase');
  return {
    id: b.id,
    name: b.name,
    type: b.type,
    since: b.purchasedAt,
    odometerKm: bikeOdometerKm(b.id, b.startingOdometerKm, d.rides, d.asOf, b.trackingSince),
    movingHours: bikeMovingHours(b.id, d.rides, d.asOf),
    perDayCents: hasPurchase ? costOfOwnership(b, d.entries, d.rides, d.asOf).perDayCents : null,
    parts: evaluate(d)
      .filter((e) => e.gear.id === bikeId)
      .map((e) => {
        const t = e.state.perTrigger[e.state.limiting]!;
        return {
          id: e.component.id,
          name: e.component.name,
          group: GROUP[e.component.category] ?? 'Other',
          status: e.state.status,
          progress: e.state.progress,
          used: t.used,
          limit: t.limit,
          unit: UNIT[e.state.limiting],
        };
      }),
  };
}

export function buildPart(d: GearData, componentId: string): PartVM {
  const e = evaluate(d).find((x) => x.component.id === componentId);
  if (!e) throw new Error(`component ${componentId} not active`);
  const t = e.state.perTrigger[e.state.limiting]!;
  const pace = bikePace(d.rides, e.gear.id, d.asOf);
  const checks = d.measurements.filter((m) => m.componentId === componentId).sort((a, b) => a.date.localeCompare(b.date));
  const cost = d.entries.find((x) => x.componentId === componentId && (x.kind === 'wear_part' || x.kind === 'upgrade'));
  // Previous lives of this slot: retired components of the same category that sat on the same gear.
  const previous = d.components
    .filter((c) => c.retiredAt && c.category === e.component.category)
    .filter((c) => d.installations.some((i) => i.componentId === c.id && i.bikeId === e.gear.id))
    .map((c) => ({
      from: c.counterResetAt.slice(0, 10),
      to: String(c.retiredAt).slice(0, 10),
      km: componentUsage(c, d.installations, d.rides, d.asOf, d.settings).distanceKm,
    }))
    .sort((a, b) => b.to.localeCompare(a.to));
  return {
    id: e.component.id,
    name: e.item.name,
    gearId: e.gear.id,
    gearName: e.gear.name,
    status: e.state.status,
    progress: e.state.progress,
    used: t.used,
    limit: t.limit,
    unit: UNIT[e.state.limiting],
    remaining: t.remaining,
    dueDate: e.item.dueDate,
    paceKmPerWeek: pace ? pace.kmPerDay * 7 : null,
    installedAt: e.component.counterResetAt.slice(0, 10),
    lastCheck: checks.length ? { value: checks.at(-1)!.value, date: checks.at(-1)!.date } : null,
    costCents: cost?.amountCents ?? null,
    previous,
  };
}

export function buildCost(d: GearData, gearId: string): CostVM {
  const g = d.gear.find((x) => x.id === gearId);
  if (!g) throw new Error(`gear ${gearId} not found`);
  const s = (mode: 'all' | 'bike_and_upgrades') =>
    summary(costOfOwnership(g, d.entries, d.rides, d.asOf, mode), costYearAgo(g, d.entries, d.rides, d.asOf, mode));
  return {
    gearId: g.id,
    gearName: g.name,
    all: s('all'),
    bikeAndUpgrades: s('bike_and_upgrades'),
    series: costSeries(g, d.entries, d.rides, d.asOf).map((p) => ({ date: p.date, perKmCents: p.perKmCents })),
  };
}

export function buildShoes(d: GearData): ShoesVM {
  const shoes = evaluate(d).filter((e) => e.gear.kind === 'shoe');
  const suggestion = suggestedRetireKm(d.retiredShoeKm);
  return {
    suggestedRetireKm: suggestion.km,
    basedOn: suggestion.basedOn,
    active: shoes.map((e) => {
      const t = e.state.perTrigger.distance!;
      return { id: e.gear.id, componentId: e.component.id, name: e.gear.name, surface: e.gear.type, km: t.used, targetKm: t.limit, status: e.state.status };
    }),
    retiredCount: d.retiredShoeKm.length,
    retiredKm: d.retiredShoeKm.reduce((a, b) => a + b, 0),
  };
}

export function buildService(d: GearData): ServiceVM {
  const weekEnd = toMs(d.asOf) + 7 * 86_400_000;
  const horizon = toMs(d.asOf) + 90 * 86_400_000;
  const open = evaluate(d).map((e) => e.item);
  const due = (i: UpNextVM) => (i.dueDate ? toMs(i.dueDate) : Number.POSITIVE_INFINITY);
  return {
    overdue: open.filter((i) => i.status === 'overdue'),
    thisWeek: open.filter((i) => i.status !== 'overdue' && due(i) <= weekEnd),
    later: open.filter((i) => i.status !== 'overdue' && due(i) > weekEnd && (i.status !== 'ok' || due(i) <= horizon)).sort((a, b) => due(a) - due(b)),
  };
}

/**
 * Round float noise (8412.000000000004 → 8412) before sending JSON: 4 decimals keeps progress exact enough,
 * km and cents stay readable. Apply to every builder result that leaves the server.
 */
export function tidy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v)));
}

export function buildWidget(d: GearData): WidgetVM {
  const first = evaluate(d).find((e) => e.state.status !== 'ok');
  return { updatedAt: d.asOf, item: first?.item ?? null };
}
