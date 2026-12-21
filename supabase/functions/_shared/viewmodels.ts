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
  addDays,
  partsAgedByRide,
  RESET_CATEGORIES,
  ruleFor,
  starterSet,
  suggestedRetireKm,
  TEMPLATES,
  WEAR_CHECKS,
  toMs,
  wearState,
} from './domain/index.ts';
import type { Bike, BikeType, Component, ComponentCategory, CostEntry, GearKind, Installation, Ride, Settings, Trigger, WearRule, WearState, WearStatus } from './domain/index.ts';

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
  /** components columns the engine does not need: retired reason, spare price. Keyed by component id. */
  partExtras: Record<string, PartExtra>;
  /** Strava gear seen on the account (bikes and shoes), mapped or not. */
  mappings: GearMapping[];
  profile: ProfileSettings;
  stravaConnected: boolean;
}

export interface PartExtra {
  retiredReason: 'sold' | 'scrapped' | null;
  priceCents: number | null;
  purchasedOn: string | null;
}

export interface GearMapping {
  id: string;
  providerGearId: string;
  name: string;
  kind: GearKind;
  /** bikes.id it maps to; null = not added / ignored. */
  gearId: string | null;
  indoor: boolean;
  /** Strava's running total for the gear. */
  distanceKm: number | null;
  retired: boolean;
}

export interface ProfileSettings {
  indoorDrivetrainOnly: boolean;
  backfillPastRides: boolean;
  walksWearShoes: boolean;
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
  /** Strava shoes not added yet (active pairs only) — "Add a pair" offers them with their km. */
  importable: StravaGearVM[];
}

export interface StravaGearVM {
  gearId: string;
  name: string;
  distanceKm: number;
}

export type ActivityKind = 'ride' | 'run' | 'walk';

export interface GearChoiceVM {
  id: string;
  name: string;
  kind: GearKind;
}

export interface InboxItemVM {
  id: string;
  name: string;
  source: string;
  startedAt: string;
  distanceKm: number;
  movingSeconds: number;
  kind: ActivityKind;
  /** Pre-selected answer to "Which bike was this?": the most-used gear of this kind over the last 30 days. */
  suggestedGearId: string | null;
}

export interface MappingVM {
  id: string;
  /** What Strava calls it. */
  name: string;
  kind: GearKind;
  gearId: string | null;
  gearName: string | null;
  indoor: boolean;
}

export interface ActivityRowVM {
  id: string;
  name: string;
  startedAt: string;
  distanceKm: number;
  movingSeconds: number;
  kind: ActivityKind;
  gearId: string;
  gearName: string;
  /** Parts whose km or ride-hour clock this activity moved (calendar-only parts don't count). */
  agedParts: number;
}

export interface ActivityVM {
  lastSyncAt: string | null;
  inbox: InboxItemVM[];
  choices: GearChoiceVM[];
  mappings: MappingVM[];
  /** Last 30 days, newest first. */
  recent: ActivityRowVM[];
}

export interface BinPartVM {
  id: string;
  name: string;
  category: ComponentCategory;
  /** Last gear it was on; null = bought as a spare, never fitted. */
  fromGearName: string | null;
  km: number;
  /** When it came off (or was bought, for spares). */
  since: string | null;
  priceCents: number | null;
}

export interface GonePartVM {
  id: string;
  name: string;
  gearName: string | null;
  fate: 'sold' | 'scrapped';
  date: string;
  km: number;
  /** Sale price (sold parts) — comes off that bike's cost. */
  saleCents: number | null;
}

export interface PartsBinVM {
  onShelf: BinPartVM[];
  gone: GonePartVM[];
  /** Bikes a part can go on. */
  choices: GearChoiceVM[];
}

export interface ProfileVM {
  strava: { connected: boolean; lastSyncAt: string | null; gearFound: number; activitiesImported: number };
  settings: ProfileSettings;
  partsBinCount: number;
}

export interface RuleVM {
  distanceKm: number | null;
  movingHours: number | null;
  calendarDays: number | null;
  notifyAt: number;
}

export interface StarterPartVM {
  templateId: string;
  category: ComponentCategory;
  name: string;
  rule: RuleVM;
}

export interface AddBikeVM {
  types: BikeType[];
  /** One-tap parts per type (mountain includes the rear shock; untick it for a hardtail). */
  starterSets: Record<BikeType, StarterPartVM[]>;
  /** Strava bikes not added yet, with Strava's odometer. */
  stravaGear: StravaGearVM[];
}

export type ClockVM = 'distance' | 'moving_time' | 'calendar' | 'either';

export interface TemplateVM {
  id: string;
  category: ComponentCategory;
  name: string;
  defaultClock: ClockVM;
  /** The rule each "Track wear by" choice produces with the template's limits. The form only edits the numbers. */
  rules: Record<ClockVM, RuleVM>;
}

export interface AddPartVM {
  gearId: string;
  gearName: string;
  odometerKm: number;
  templates: TemplateVM[];
}

export type LogMode = 'replace' | 'upgrade' | 'service' | 'check';

export interface LogVM {
  componentId: string;
  name: string;
  category: ComponentCategory;
  gearId: string;
  gearName: string;
  odometerKm: number;
  /** Service for parts that are reset rather than swapped (sealant, suspension), Replace otherwise. */
  defaultMode: LogMode;
  /** Where the clock lands after a replace or reset today: "Next reminder at 11,412 km" / "… on 7 Mar". */
  nextDue: { value: number; unit: Unit } | { date: string; unit: 'date' } | null;
  lastPriceCents: number | null;
  /** Wear check for this category (chain checker %, pad mm); null = no Check mode. */
  check: { unit: '%' | 'mm'; replaceAt: number; higherIsWorse: boolean } | null;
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
    importable: unaddedGear(d, 'shoe'),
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

// ───────────────────────────── setup & activity screens ─────────────────

const BIKE_TYPES: BikeType[] = ['road', 'gravel', 'mountain', 'commute', 'other'];
const ruleVM = (r: WearRule): RuleVM => ({
  distanceKm: r.distanceKm ?? null,
  movingHours: r.movingHours ?? null,
  calendarDays: r.calendarDays ?? null,
  notifyAt: r.notifyAt,
});
const activeGear = (d: GearData) => d.gear.filter((g) => !g.retiredAt);
const choice = (g: GearBike): GearChoiceVM => ({ id: g.id, name: g.name, kind: g.kind });

/** Strava gear of this kind that is neither added (mapped) nor retired on Strava. */
function unaddedGear(d: GearData, kind: GearKind): StravaGearVM[] {
  return d.mappings
    .filter((m) => m.kind === kind && !m.gearId && !m.retired)
    .map((m) => ({ gearId: m.providerGearId, name: m.name, distanceKm: m.distanceKm ?? 0 }));
}

const kindOf = (r: Ride): ActivityKind => r.kind ?? 'ride';
const gearKindFor = (k: ActivityKind): GearKind => (k === 'ride' ? 'bike' : 'shoe');

export function buildActivity(d: GearData): ActivityVM {
  const asOf = toMs(d.asOf);
  const monthAgo = asOf - 30 * 86_400_000;
  const gearById = new Map(d.gear.map((g) => [g.id, g]));
  const inWindow = d.rides.filter((r) => toMs(r.startedAt) <= asOf);

  // Most-used active gear of each kind over the last 30 days: the pre-selected answer in the inbox.
  const suggestion = (k: GearKind): string | null => {
    const km = new Map<string, number>();
    for (const r of inWindow) {
      const g = r.bikeId ? gearById.get(r.bikeId) : undefined;
      if (!g || g.retiredAt || g.kind !== k || toMs(r.startedAt) < monthAgo) continue;
      km.set(g.id, (km.get(g.id) ?? 0) + r.distanceKm);
    }
    return [...km].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  const suggested = { bike: suggestion('bike'), shoe: suggestion('shoe') };

  return {
    lastSyncAt: d.lastSyncAt,
    inbox: inWindow
      .filter((r) => r.bikeId === null)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((r) => ({
        id: r.id,
        name: r.name ?? 'Activity',
        source: r.source,
        startedAt: r.startedAt,
        distanceKm: r.distanceKm,
        movingSeconds: r.movingSeconds,
        kind: kindOf(r),
        suggestedGearId: suggested[gearKindFor(kindOf(r))],
      })),
    choices: activeGear(d).map(choice),
    mappings: d.mappings
      .filter((m) => !m.retired)
      .map((m) => ({ id: m.id, name: m.name, kind: m.kind, gearId: m.gearId, gearName: m.gearId ? (gearById.get(m.gearId)?.name ?? null) : null, indoor: m.indoor })),
    recent: inWindow
      .filter((r) => r.bikeId !== null && toMs(r.startedAt) >= monthAgo && gearById.has(r.bikeId))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((r) => {
        const g = gearById.get(r.bikeId!)!;
        return {
          id: r.id,
          name: r.name ?? 'Activity',
          startedAt: r.startedAt,
          distanceKm: r.distanceKm,
          movingSeconds: r.movingSeconds,
          kind: kindOf(r),
          gearId: g.id,
          gearName: g.name,
          agedParts: partsAgedByRide(r, d.components, d.installations, addDays(r.startedAt, 1), d.settings).length,
        };
      }),
  };
}

export function buildPartsBin(d: GearData): PartsBinVM {
  const asOf = toMs(d.asOf);
  const gearName = (id: string | undefined) => (id ? (d.gear.find((g) => g.id === id)?.name ?? null) : null);
  const lastInstall = (id: string) =>
    d.installations.filter((i) => i.componentId === id).sort((a, b) => toMs(b.from) - toMs(a.from))[0];
  const km = (c: Component, until: string) => componentUsage(c, d.installations, d.rides, until, d.settings).distanceKm;
  const sale = (id: string) => d.entries.find((e) => e.componentId === id && e.kind === 'sale');

  const onShelf: BinPartVM[] = [];
  const gone: GonePartVM[] = [];
  for (const c of d.components) {
    if (c.category === 'shoe') continue;
    const last = lastInstall(c.id);
    const extra = d.partExtras[c.id];
    if (c.retiredAt) {
      const s = sale(c.id);
      gone.push({
        id: c.id,
        name: c.name,
        gearName: gearName(last?.bikeId),
        fate: extra?.retiredReason ?? (s ? 'sold' : 'scrapped'),
        date: String(c.retiredAt).slice(0, 10),
        km: km(c, c.retiredAt),
        saleCents: s ? Math.abs(s.amountCents) : null,
      });
    } else if (!last || (last.to && toMs(last.to) <= asOf)) {
      onShelf.push({
        id: c.id,
        name: c.name,
        category: c.category,
        fromGearName: gearName(last?.bikeId),
        km: km(c, d.asOf),
        since: last?.to ? String(last.to).slice(0, 10) : (extra?.purchasedOn ?? null),
        priceCents: extra?.priceCents ?? null,
      });
    }
  }
  gone.sort((a, b) => b.date.localeCompare(a.date));
  return { onShelf, gone, choices: activeGear(d).filter((g) => g.kind === 'bike').map(choice) };
}

export function buildProfile(d: GearData): ProfileVM {
  return {
    strava: {
      connected: d.stravaConnected,
      lastSyncAt: d.lastSyncAt,
      gearFound: d.mappings.filter((m) => !m.retired).length,
      activitiesImported: d.rides.filter((r) => r.source === 'strava').length,
    },
    settings: d.profile,
    partsBinCount: d.partsBinCount,
  };
}

export function buildAddBike(d: GearData): AddBikeVM {
  const starterSets = Object.fromEntries(
    BIKE_TYPES.map((t) => [
      t,
      starterSet(t, { fullSuspension: t === 'mountain' }).map((p) => ({ templateId: p.templateId, category: p.category, name: p.name, rule: ruleVM(p.rule) })),
    ]),
  ) as Record<BikeType, StarterPartVM[]>;
  return { types: BIKE_TYPES, starterSets, stravaGear: unaddedGear(d, 'bike') };
}

export function buildAddPart(d: GearData, gearId: string): AddPartVM {
  const g = d.gear.find((x) => x.id === gearId && x.kind === 'bike');
  if (!g) throw new Error(`gear ${gearId} not found`);
  const clocks: ClockVM[] = ['distance', 'moving_time', 'calendar', 'either'];
  return {
    gearId: g.id,
    gearName: g.name,
    odometerKm: bikeOdometerKm(g.id, g.startingOdometerKm, d.rides, d.asOf, g.trackingSince),
    templates: Object.values(TEMPLATES).map((t) => ({
      id: t.id,
      category: t.category,
      name: t.name,
      defaultClock: t.defaultClock,
      rules: Object.fromEntries(clocks.map((c) => [c, ruleVM(ruleFor(c, t))])) as Record<ClockVM, RuleVM>,
    })),
  };
}

export function buildLog(d: GearData, componentId: string): LogVM {
  const e = evaluate(d).find((x) => x.component.id === componentId);
  if (!e) throw new Error(`component ${componentId} not active`);
  const c = e.component;
  const odometerKm = bikeOdometerKm(e.gear.id, e.gear.startingOdometerKm, d.rides, d.asOf, e.gear.trackingSince);
  // After a replace or reset today the limiting clock starts from zero again.
  let nextDue: LogVM['nextDue'] = null;
  if (e.state.limiting === 'distance' && c.rule.distanceKm != null) nextDue = { value: odometerKm + c.rule.distanceKm, unit: 'km' };
  else if (e.state.limiting === 'moving_time' && c.rule.movingHours != null)
    nextDue = { value: bikeMovingHours(e.gear.id, d.rides, d.asOf) + c.rule.movingHours, unit: 'h' };
  else if (c.rule.calendarDays != null) nextDue = { date: addDays(d.asOf, c.rule.calendarDays), unit: 'date' };
  const price = d.entries
    .filter((x) => x.componentId === componentId && (x.kind === 'wear_part' || x.kind === 'upgrade'))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const spec = WEAR_CHECKS[c.category];
  return {
    componentId: c.id,
    name: e.item.name,
    category: c.category,
    gearId: e.gear.id,
    gearName: e.gear.name,
    odometerKm,
    defaultMode: RESET_CATEGORIES.has(c.category) ? 'service' : 'replace',
    nextDue,
    lastPriceCents: price?.amountCents ?? null,
    check: spec ? { unit: spec.unit, replaceAt: spec.replaceAt, higherIsWorse: spec.higherIsWorse } : null,
  };
}
