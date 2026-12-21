import { test } from 'node:test';
import assert from 'node:assert/strict';
import { componentUsage, costOfOwnership, shoeRule, suggestedRetireKm, wearState } from './index.ts';
import type { Bike, Component, Installation, Ride } from './types.ts';

// Retired pairs from the owner's Strava (km), Dec 2026.
const RETIRED = [301, 7.6, 296, 5137, 1078, 69.6, 1760, 61.4, 795, 77.9, 148, 838, 514, 236.5, 4007, 10.3];

test('suggested retirement distance = median of meaningful retired pairs → 800 km from 11 pairs', () => {
  assert.deepEqual(suggestedRetireKm(RETIRED), { km: 800, basedOn: 11 });
  assert.deepEqual(suggestedRetireKm([120, 900]), { km: 700, basedOn: 2 }); // too little history → default
});

const shoe: Bike = { id: 'evo', name: 'Evo SL', purchasedAt: '2026-04-01', startingOdometerKm: 0 };
const part: Component = { id: 'evo-shoe', category: 'shoe', name: 'Evo SL', rule: shoeRule(800), counterResetAt: '2026-04-01' };
const inst: Installation[] = [{ componentId: 'evo-shoe', bikeId: 'evo', from: '2026-04-01' }];
const run = (id: string, d: string, km: number, indoor = false): Ride =>
  ({ id, bikeId: 'evo', startedAt: `${d}T07:00:00Z`, distanceKm: km, movingSeconds: km * 330, indoor, source: 'strava' });

test('shoe wear: runs count, treadmill runs count too, past target = overdue', () => {
  const runs = [run('a', '2026-05-01', 600), run('b', '2026-09-01', 500), run('t', '2026-11-20', 17, true)];
  const u = componentUsage(part, inst, runs, '2026-12-13');
  assert.equal(u.distanceKm, 1117);
  const s = wearState(part.rule, u);
  assert.equal(s.status, 'overdue');
  assert.equal(Math.round(u.distanceKm - 800), 317);
});

test('shoe cost: €150 over 1,117 km and 256 days → €0.13/km, €0.59/day', () => {
  const runs = [run('a', '2026-05-01', 1117)];
  const c = costOfOwnership(shoe, [{ id: 'p', bikeId: 'evo', date: '2026-04-01', kind: 'purchase', amountCents: 15000, label: 'Evo SL' }], runs, '2026-12-13');
  assert.equal(c.daysOwned, 256);
  assert.equal(Math.round(c.perKmCents!), 13);
  assert.equal(Math.round(c.perDayCents), 59);
});
