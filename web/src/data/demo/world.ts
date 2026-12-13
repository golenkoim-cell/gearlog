// Demo world: everything the screens show in demo mode, as plain mutable arrays.
// Built once from fixtures/fray.json (+ fray-rides.json) and fixtures/demo-garage.json; writes mutate it in memory
// (a reload starts fresh). The ENVE Fray is exactly the fixture, so its numbers match the engine tests and mockups.
import fray from '@fixtures/fray.json';
import frayRides from '@fixtures/fray-rides.json';
import garage from '@fixtures/demo-garage.json';
import { addDays, bikeOdometerKm, componentUsage, toDateString, toMs } from '@domain/index.ts';
import type { Bike, Component, CostEntry, Installation, Ride, RideSource, WearRule } from '@domain/types.ts';
import type { BikeType } from '@domain/starter-sets.ts';
import type { DoneBy, Settings } from '../types.ts';

export interface WBike extends Bike {
  type: BikeType;
  specs: string;
  photoUrl: string | null;
}

export interface WComponent extends Component {
  model?: string | null;
  priceCents?: number | null;
  purchasedOn?: string | null;
  costBooked?: boolean;
  retiredReason?: 'sold' | 'scrapped' | null;
  replacedBy?: string | null;
}

export type EventType = 'replaced' | 'upgraded' | 'serviced' | 'inspected';

export interface WEvent {
  id: string;
  bikeId: string;
  componentId: string | null;
  type: EventType;
  at: string;
  odometerKm: number | null;
  doneBy: DoneBy;
  label: string;
  costCents: number | null;
}

export interface WCheck {
  id: string;
  componentId: string;
  at: string;
  value: number;
  unit: string;
  replaceAt: number | null;
}

export interface WGear {
  gearId: string;
  name: string;
  bikeId: string | null;
  indoor: boolean;
  distanceKm: number;
}

export interface WSnooze {
  componentId: string;
  until: string | null;
  untilNextRide: boolean;
  bikeId: string | null;
}

export interface WTask {
  id: string;
  bikeId: string;
  componentId: string | null;
  title: string;
  createdAt: string;
  doneAt: string | null;
}

export interface World {
  asOf: string;
  bikes: WBike[];
  components: WComponent[];
  installations: Installation[];
  rides: Ride[];
  entries: CostEntry[];
  events: WEvent[];
  checks: WCheck[];
  gear: WGear[];
  snoozes: WSnooze[];
  tasks: WTask[];
  settings: Settings;
  connection: { connected: boolean; bikesFound: number; ridesImported: number; lastSyncMinutesAgo: number };
}

let seq = 0;
export const newId = (prefix: string) => `${prefix}-new-${++seq}`;

const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

interface Pattern {
  every: string;
  km: number;
  minutes: number;
  name: string;
  everyOtherWeek?: boolean;
  source?: string;
}

/** Weekly ride patterns → rides from `from` up to (not including) `to`. Deterministic. */
function patternRides(bikeId: string, patterns: Pattern[], from: string, to: string): Ride[] {
  const out: Ride[] = [];
  for (let t = toMs(from); t < toMs(to); t += 86_400_000) {
    const date = toDateString(t);
    const dow = DOW[new Date(t).getUTCDay()];
    const week = Math.floor(t / (7 * 86_400_000));
    for (const p of patterns) {
      if (p.every !== dow || (p.everyOtherWeek && week % 2 === 1)) continue;
      out.push({
        id: `r-${bikeId}-${date}`,
        bikeId,
        startedAt: `${date}T${p.minutes > 90 ? '09:00' : '07:30'}:00Z`,
        distanceKm: p.km,
        movingSeconds: p.minutes * 60,
        indoor: false,
        source: (p.source ?? 'strava') as RideSource,
        name: p.name,
      });
    }
  }
  return out;
}

/** Event type for fixture cost entries (the fixture has a cost ledger, not a service log). */
function eventTypeFor(e: CostEntry): EventType | null {
  if (e.kind === 'upgrade') return 'upgraded';
  if (e.kind === 'service' || /top-up/i.test(e.label)) return 'serviced';
  if (e.kind === 'wear_part') return 'replaced';
  return null;
}

/** "Today" for demo mode: `?today=2026-12-20` (kept for the session), else the fixture's 7 Dec 2026. */
export function demoToday(): string {
  const fromUrl = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('today') : null;
  if (fromUrl && /^\d{4}-\d{2}-\d{2}$/.test(fromUrl)) sessionStorage.setItem('gearlog.today', fromUrl);
  if (fromUrl === '') sessionStorage.removeItem('gearlog.today');
  return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('gearlog.today')) || fray.asOf;
}

export function buildWorld(asOf: string = demoToday()): World {
  const overlay = garage.frayOverlay;
  const frayBike: WBike = {
    ...(fray.bike as Bike),
    type: overlay.type as BikeType,
    specs: overlay.specs,
    photoUrl: null,
    trackingSince: null,
    odometerAtPurchaseKm: 0,
  };

  const comps: WComponent[] = (fray.components as WComponent[]).map((c) => ({
    ...c,
    ...(overlay.components as Record<string, Partial<WComponent>>)[c.id],
    priceCents: (fray.costEntries as CostEntry[]).find((e) => e.componentId === c.id)?.amountCents ?? null,
    costBooked: true,
  }));
  const installations: Installation[] = [...(fray.installations as Installation[])];
  const rides: Ride[] = [...(frayRides as Ride[])];
  const entries: CostEntry[] = [...(fray.costEntries as CostEntry[])];
  const bikes: WBike[] = [frayBike];

  for (const b of garage.bikes) {
    const bike: WBike = {
      id: b.id, name: b.name, type: b.type as BikeType, purchasedAt: b.purchasedAt, trackingSince: b.trackingSince,
      startingOdometerKm: 0, odometerAtPurchaseKm: 0, specs: b.specs, photoUrl: null,
    };
    rides.push(...patternRides(b.id, b.rides as Pattern[], b.trackingSince, addDays(fray.asOf, 1)));
    // Starting odometer so the bike reads `odometerKm` on the fixture's asOf.
    bike.startingOdometerKm = Math.max(0, b.odometerKm - bikeOdometerKm(b.id, 0, rides, fray.asOf, b.trackingSince));
    bikes.push(bike);
    entries.push({ id: `e-${b.id}-purchase`, bikeId: b.id, date: b.purchasedAt, kind: 'purchase', amountCents: b.priceCents, label: 'Bought new' });

    for (const raw of [...b.components, ...b.retired] as (WComponent & { targetKm?: number; targetHours?: number; saleCents?: number })[]) {
      const { targetKm, targetHours, saleCents, ...c } = raw;
      installations.push({ componentId: c.id, bikeId: b.id, from: c.counterResetAt, to: c.retiredAt ?? null });
      const counted = componentUsage(c, installations, rides, fray.asOf, fray.settings);
      if (targetKm != null || targetHours != null) {
        c.initialUsage = {
          distanceKm: Math.max(0, (targetKm ?? counted.distanceKm) - counted.distanceKm),
          movingHours: Math.max(0, (targetHours ?? counted.movingHours) - counted.movingHours),
          days: 0,
        };
      }
      c.costBooked = true;
      comps.push(c);
      if (c.priceCents && c.counterResetAt >= (b.trackingSince ?? b.purchasedAt)) {
        entries.push({ id: `e-${c.id}`, bikeId: b.id, date: c.counterResetAt, kind: c.category === 'fork' || c.category === 'shock' ? 'service' : 'wear_part', amountCents: c.priceCents, label: c.name, componentId: c.id });
      }
      if (saleCents) entries.push({ id: `e-${c.id}-sale`, bikeId: b.id, date: c.retiredAt!, kind: 'sale', amountCents: saleCents, label: `Sold ${c.name}`, componentId: c.id });
    }
  }

  for (const p of garage.partsBin as (WComponent & { on?: { bikeId: string; from: string; to: string } })[]) {
    const { on, ...c } = p;
    if (on) installations.push({ componentId: c.id, bikeId: on.bikeId, from: on.from, to: on.to });
    comps.push({ ...c, costBooked: c.priceCents == null });
  }

  const odo = (bikeId: string, at: string) => {
    const b = bikes.find((x) => x.id === bikeId)!;
    return bikeOdometerKm(bikeId, b.startingOdometerKm, rides, at, b.trackingSince);
  };
  const events: WEvent[] = entries
    .map((e): WEvent | null => {
      const type = eventTypeFor(e);
      if (!type) return null;
      return { id: `ev-${e.id}`, bikeId: e.bikeId, componentId: e.componentId ?? null, type, at: e.date, odometerKm: odo(e.bikeId, e.date), doneBy: 'self', label: e.label, costCents: e.amountCents };
    })
    .filter((e): e is WEvent => e !== null);

  return {
    asOf,
    bikes,
    components: comps,
    installations,
    rides,
    entries,
    events,
    checks: overlay.wearChecks.map((c, i) => ({ id: `chk-${i}`, ...c })),
    gear: garage.gear.map((g) => ({ ...g })),
    snoozes: [],
    tasks: [],
    settings: { matchByGear: true, indoorDrivetrainOnly: fray.settings.indoorDrivetrainOnly, backfill: false },
    connection: { connected: true, ...garage.connection },
  };
}

/** Rule as stored, with nulls instead of missing keys (fixtures omit unused limits). */
export const ruleOf = (c: Component): WearRule => ({
  distanceKm: c.rule.distanceKm ?? null,
  movingHours: c.rule.movingHours ?? null,
  calendarDays: c.rule.calendarDays ?? null,
  notifyAt: c.rule.notifyAt,
});
