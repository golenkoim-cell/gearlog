// Engine tests. Run from repo root: npm test
// The Fray fixture reproduces the numbers on the mockup screens — if a rule changes, these change first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Component, CostEntry, Installation, Ride } from './types.ts';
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
  isDuplicateRide,
  isOpen,
  pastReplaceLine,
  WEAR_CHECKS,
  partsAgedByRide,
  serviceBucket,
  statusFor,
  wearState,
} from './index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../../fixtures');
const fx = JSON.parse(readFileSync(join(root, 'fray.json'), 'utf8'));
const rides: Ride[] = JSON.parse(readFileSync(join(root, 'fray-rides.json'), 'utf8'));
const asOf: string = fx.asOf;
const components: Component[] = fx.components;
const installations: Installation[] = fx.installations;
const entries: CostEntry[] = fx.costEntries;
const byId = (id: string) => components.find((c) => c.id === id)!;
const usage = (id: string) => componentUsage(byId(id), installations, rides, asOf, fx.settings);
const close = (a: number, b: number, eps = 0.05) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('bike totals match the Bike detail screen', () => {
  close(bikeOdometerKm('bike-fray', 0, rides, asOf), 8412);
  close(bikeMovingHours('bike-fray', rides, asOf), 392, 0.5);
});

test('chain: 2,940 / 3,000 km, due soon, due Wed 9 Dec at the 28-day pace', () => {
  const u = usage('c-chain-3');
  close(u.distanceKm, 2940);
  const s = wearState(byId('c-chain-3').rule, u);
  assert.equal(s.status, 'due_soon');
  assert.equal(Math.round(s.progress * 100), 98);
  const pace = bikePace(rides, 'bike-fray', asOf)!;
  assert.equal(pace.windowDays, 28);
  close(pace.kmPerDay * 7, 225, 0.5);
  assert.deepEqual(forecastDue(byId('c-chain-3').rule, u, asOf, pace), {
    dueDate: '2026-12-09',
    daysUntil: 2,
    trigger: 'distance',
  });
});

test('chain history: previous chains lasted 2,510 and 2,962 km', () => {
  close(usage('c-chain-1').distanceKm, 2510);
  close(usage('c-chain-2').distanceKm, 2962);
});

test('calendar rule: sealant 41 / 90 days, bar tape 81 % (watch)', () => {
  const sealant = wearState(byId('c-sealant').rule, usage('c-sealant'));
  assert.equal(usage('c-sealant').days, 41);
  assert.equal(Math.round(sealant.progress * 100), 46);
  assert.equal(sealant.limiting, 'calendar');
  const tape = wearState(byId('c-bar-tape').rule, usage('c-bar-tape'));
  assert.equal(Math.round(tape.progress * 100), 81);
  assert.equal(tape.status, 'watch');
});

test('cassette 2,940 / 9,000 and rear tyre 1,820 / 4,000', () => {
  close(usage('c-cassette-2').distanceKm, 2940);
  close(usage('c-tyre-rear').distanceKm, 1820);
});

test('garage card: health 48 %, 1 part needs attention', () => {
  const states = components
    .filter((c) => !c.retiredAt)
    .map((c) => wearState(c.rule, usage(c.id)));
  assert.equal(bikeHealth(states), 48);
  assert.equal(attentionCount(states), 1);
});

test('cost of ownership — all costs: €7,456 → €7.47/day, €0.89/km, day 998', () => {
  const c = costOfOwnership(fx.bike, entries, rides, asOf, 'all');
  assert.equal(c.totalCents, 745_600);
  assert.equal(c.daysOwned, 998);
  assert.deepEqual(c.breakdown, { purchaseCents: 540_000, upgradesCents: 142_000, wearAndServiceCents: 63_600, salesCents: 0 });
  assert.equal(Math.round(c.perDayCents), 747);
  assert.equal(Math.round(c.perKmCents!), 89);
});

test('cost of ownership — bike + upgrades only: €6,820 → €6.83/day, €0.81/km', () => {
  const c = costOfOwnership(fx.bike, entries, rides, asOf, 'bike_and_upgrades');
  assert.equal(c.totalCents, 682_000);
  assert.equal(Math.round(c.perDayCents), 683);
  assert.equal(Math.round(c.perKmCents!), 81);
});

test('a year ago: €10.82/day · €1.43/km (all) and €10.35 · €1.36 (bike only)', () => {
  const all = costYearAgo(fx.bike, entries, rides, asOf, 'all')!;
  assert.equal(all.daysOwned, 633);
  close(all.kmRidden, 4800);
  assert.equal(Math.round(all.perDayCents), 1082);
  assert.equal(Math.round(all.perKmCents!), 143);
  const bike = costYearAgo(fx.bike, entries, rides, asOf, 'bike_and_upgrades')!;
  assert.equal(Math.round(bike.perDayCents), 1035);
  assert.equal(Math.round(bike.perKmCents!), 136);
});

test('cost series starts after 500 km, ends today at €0.89/km, bumps after the wheel upgrade', () => {
  const s = costSeries(fx.bike, entries, rides, asOf);
  assert.ok(s.length > 20);
  assert.equal(s.at(-1)!.date, asOf);
  assert.equal(Math.round(s.at(-1)!.perKmCents!), 89);
  const jan = s.find((p) => p.date === '2025-01-31')!;
  const feb = s.find((p) => p.date === '2025-02-28')!;
  assert.ok(feb.perKmCents! > jan.perKmCents!, 'new wheels in Feb 2025 should raise cost per km');
});

test('selling a part lowers the total; day of purchase counts as day 1', () => {
  const bike = { id: 'b', name: 'New', purchasedAt: '2026-12-07', startingOdometerKm: 0 };
  const e: CostEntry[] = [
    { id: '1', bikeId: 'b', date: '2026-12-07', kind: 'purchase', amountCents: 390_000, label: 'Bought' },
    { id: '2', bikeId: 'b', date: '2026-12-07', kind: 'sale', amountCents: 40_000, label: 'Sold stock wheels' },
  ];
  const c = costOfOwnership(bike, e, [], '2026-12-07');
  assert.equal(c.totalCents, 350_000);
  assert.equal(c.daysOwned, 1);
  assert.equal(c.perKmCents, null);
});

test('indoor rides age the drivetrain but not tyres', () => {
  const indoor: Ride = {
    id: 'trainer', bikeId: 'bike-fray', startedAt: '2026-12-01T18:00:00Z',
    distanceKm: 40, movingSeconds: 3600, indoor: true, source: 'strava',
  };
  const all = [...rides, indoor];
  const chain = componentUsage(byId('c-chain-3'), installations, all, asOf, fx.settings);
  const tyre = componentUsage(byId('c-tyre-rear'), installations, all, asOf, fx.settings);
  close(chain.distanceKm, 2980);
  close(tyre.distanceKm, 1820);
  const tyreOff = componentUsage(byId('c-tyre-rear'), installations, all, asOf, { indoorDrivetrainOnly: false });
  close(tyreOff.distanceKm, 1860);
});

test('a wheel moved between bikes carries its usage with it', () => {
  const wheel: Component = { id: 'w', category: 'wheel', name: 'Wheel', rule: { distanceKm: 20000, notifyAt: 0.9 }, counterResetAt: '2026-01-01' };
  const inst: Installation[] = [
    { componentId: 'w', bikeId: 'A', from: '2026-01-01', to: '2026-02-01' },
    { componentId: 'w', bikeId: 'B', from: '2026-02-01', to: null },
  ];
  const r = (id: string, bikeId: string, d: string, km: number): Ride =>
    ({ id, bikeId, startedAt: `${d}T08:00:00Z`, distanceKm: km, movingSeconds: 0, indoor: false, source: 'manual' });
  const u = componentUsage(wheel, inst, [r('1', 'A', '2026-01-10', 50), r('2', 'B', '2026-01-20', 70), r('3', 'B', '2026-02-10', 30)], '2026-03-01');
  close(u.distanceKm, 80); // A in January + B from February; B's January ride is not on this wheel
});

test('either rule: whichever limit comes first', () => {
  const rule = { distanceKm: 2000, calendarDays: 90, notifyAt: 0.9 };
  const s = wearState(rule, { distanceKm: 500, movingHours: 0, days: 85 });
  assert.equal(s.limiting, 'calendar');
  assert.equal(s.status, 'due_soon');
  const f = forecastDue(rule, { distanceKm: 500, movingHours: 0, days: 85 }, '2026-12-07', { kmPerDay: 10, hoursPerDay: 0.5, windowDays: 28 });
  assert.equal(f.trigger, 'calendar');
  assert.equal(f.daysUntil, 5);
});

test('status thresholds', () => {
  assert.equal(statusFor(0.5, 0.9), 'ok');
  assert.equal(statusFor(0.8, 0.9), 'watch');
  assert.equal(statusFor(0.95, 0.9), 'due_soon');
  assert.equal(statusFor(1.24, 0.9), 'overdue');
});

test('no recent rides: distance rules cannot be forecast, calendar rules still can', () => {
  assert.equal(bikePace(rides, 'nobody', asOf), null);
  assert.equal(forecastDue({ distanceKm: 3000, notifyAt: 0.9 }, { distanceKm: 10, movingHours: 0, days: 1 }, asOf, null).dueDate, null);
});

test('duplicate detection across Strava and Garmin', () => {
  const a: Ride = { id: 'a', bikeId: null, startedAt: '2026-12-07T07:12:00Z', distanceKm: 64, movingSeconds: 9660, indoor: false, source: 'garmin' };
  const b: Ride = { ...a, id: 'b', source: 'strava', startedAt: '2026-12-07T07:12:40Z', distanceKm: 63.4 };
  assert.ok(isDuplicateRide(a, b));
  assert.ok(!isDuplicateRide(a, { ...b, startedAt: '2026-12-07T09:00:00Z' }));
  assert.ok(!isDuplicateRide(a, { ...a, id: 'c' }));
});

test('long Sunday ride aged the 5 Fray parts on a km clock (calendar-only parts age by date)', () => {
  const sunday = rides.find((r) => r.startedAt.startsWith('2026-12-06'))!;
  const onBike = components.filter((c) => !c.retiredAt);
  const aged = partsAgedByRide(sunday, onBike, installations, asOf, fx.settings).map((c) => c.id).sort();
  assert.deepEqual(aged, ['c-cassette-2', 'c-chain-3', 'c-pads-front', 'c-rotor-rear', 'c-tyre-rear']);
  // a ride before the chain went on does not count for it
  const old = rides.find((r) => r.startedAt.startsWith('2025-'))!;
  assert.ok(!partsAgedByRide(old, onBike, installations, asOf, fx.settings).some((c) => c.id === 'c-chain-3'));
});

test('service timeline: chain this week, bar tape later, overdue first, snooze drops to later', () => {
  const pace = bikePace(rides, 'bike-fray', asOf);
  const state = (id: string) => wearState(byId(id).rule, usage(id));
  const fc = (id: string) => forecastDue(byId(id).rule, usage(id), asOf, pace);
  assert.equal(serviceBucket(state('c-chain-3'), fc('c-chain-3')), 'this_week');
  assert.equal(serviceBucket(state('c-chain-3'), fc('c-chain-3'), true), 'later');
  assert.ok(isOpen(state('c-bar-tape')));
  assert.equal(serviceBucket(state('c-bar-tape'), fc('c-bar-tape')), 'later');
  assert.ok(!isOpen(state('c-sealant')));
  const overdue = wearState({ calendarDays: 90, notifyAt: 0.9 }, { distanceKm: 0, movingHours: 0, days: 112 });
  assert.equal(serviceBucket(overdue, forecastDue({ calendarDays: 90, notifyAt: 0.9 }, { distanceKm: 0, movingHours: 0, days: 112 }, asOf, null), true), 'overdue');
});

test('wear checks: chain at 0.5 % is fine, 0.75 % is past the line; pads at 0.8 mm are past it', () => {
  assert.ok(!pastReplaceLine(WEAR_CHECKS.chain!, 0.5));
  assert.ok(pastReplaceLine(WEAR_CHECKS.chain!, 0.75));
  assert.ok(pastReplaceLine(WEAR_CHECKS.brake_pads!, 0.8));
  assert.ok(!pastReplaceLine(WEAR_CHECKS.brake_pads!, 2.5));
});
