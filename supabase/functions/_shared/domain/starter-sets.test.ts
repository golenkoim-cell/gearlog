import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costOfOwnership, costYearAgo, daysToMonths, monthsToDays, ruleFor, starterSet, TEMPLATES, wearState } from './index.ts';
import type { Bike, CostEntry, Ride } from './types.ts';

test('starter sets per bike type', () => {
  assert.equal(starterSet('gravel').length, 10);
  assert.equal(starterSet('mountain').length, 10); // matches "10 added" on the Add bike mockup
  assert.equal(starterSet('mountain', { fullSuspension: true }).length, 11);
  assert.equal(starterSet('road').length, 8);
  assert.equal(starterSet('road', { tubeless: true }).length, 10);
  assert.equal(starterSet('commute').length, 7);
  assert.ok(starterSet('gravel').some((p) => p.category === 'bar_tape'));
  assert.ok(starterSet('mountain').some((p) => p.category === 'fork'));
  assert.ok(!starterSet('mountain').some((p) => p.category === 'shock'));
});

test('every starter part has a usable rule on its default clock', () => {
  for (const type of ['road', 'gravel', 'mountain', 'commute', 'other'] as const) {
    for (const p of starterSet(type, { fullSuspension: true, tubeless: true })) {
      const s = wearState(p.rule, { distanceKm: 0, movingHours: 0, days: 0 });
      assert.equal(s.progress, 0);
      assert.equal(s.limiting, TEMPLATES[p.templateId].defaultClock);
    }
  }
});

test('bike seeded from Strava: cost per km uses Strava total; no fake history', () => {
  // Bought new 2023-05-01, added to the app 2026-12-01 with Strava's gear total of 9,000 km.
  const bike: Bike = {
    id: 'b', name: 'Secan', purchasedAt: '2023-05-01', startingOdometerKm: 9000,
    trackingSince: '2026-12-01', odometerAtPurchaseKm: 0,
  };
  const entries: CostEntry[] = [{ id: 'p', bikeId: 'b', date: '2023-05-01', kind: 'purchase', amountCents: 300_000, label: 'Bought' }];
  const rides: Ride[] = [
    { id: 'old', bikeId: 'b', startedAt: '2026-11-20T08:00:00Z', distanceKm: 50, movingSeconds: 7200, indoor: false, source: 'strava' },
    { id: 'new', bikeId: 'b', startedAt: '2026-12-05T08:00:00Z', distanceKm: 60, movingSeconds: 7200, indoor: false, source: 'strava' },
  ];
  const c = costOfOwnership(bike, entries, rides, '2026-12-07');
  assert.equal(c.kmRidden, 9060); // seed + rides after the seed; the November ride is already inside Strava's total
  assert.equal(costYearAgo(bike, entries, rides, '2026-12-07'), null);
});

test('used bike: only km after purchase count toward cost per km', () => {
  const bike: Bike = { id: 'u', name: 'Used', purchasedAt: '2026-01-01', startingOdometerKm: 3000, odometerAtPurchaseKm: 3000 };
  const rides: Ride[] = [{ id: 'r', bikeId: 'u', startedAt: '2026-06-01T08:00:00Z', distanceKm: 1000, movingSeconds: 0, indoor: false, source: 'manual' }];
  const entries: CostEntry[] = [{ id: 'p', bikeId: 'u', date: '2026-01-01', kind: 'purchase', amountCents: 100_000, label: 'Bought used' }];
  assert.equal(costOfOwnership(bike, entries, rides, '2026-12-07').kmRidden, 1000);
});

test('Add component: the chosen clock sets the rule, Either = distance + calendar', () => {
  const t = TEMPLATES.sealant;
  assert.deepEqual(ruleFor('calendar', t), { distanceKm: null, movingHours: null, calendarDays: 91, notifyAt: 0.9 });
  assert.deepEqual(ruleFor('either', t, 0.8), { distanceKm: 3000, movingHours: null, calendarDays: 91, notifyAt: 0.8 });
  assert.deepEqual(ruleFor('moving_time', TEMPLATES.fork, 1), { distanceKm: null, movingHours: 50, calendarDays: null, notifyAt: 1 });
  assert.equal(monthsToDays(3), 91);
  assert.equal(monthsToDays(12), 365);
  assert.equal(monthsToDays(24), 730);
  assert.equal(daysToMonths(91), 3);
});
