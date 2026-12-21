// Screen data built from the fixtures must match the iOS mockups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFixtures } from '../../../fixtures/load-fixtures.ts';
import {
  buildActivity,
  buildAddBike,
  buildAddPart,
  buildBike,
  buildCost,
  buildGarage,
  buildLog,
  buildPart,
  buildPartsBin,
  buildProfile,
  buildService,
  buildShoes,
  buildWidget,
} from './viewmodels.ts';

const d = loadFixtures();
const near = (a: number, b: number, eps = 0.5) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('Garage: Fray card and up next (chain 60 km, Evo SL over)', () => {
  const g = buildGarage(d);
  assert.equal(g.bikes.length, 1);
  const fray = g.bikes[0];
  near(fray.odometerKm, 8412);
  assert.equal(fray.health, 48);
  assert.equal(fray.attentionCount, 1);
  assert.equal(Math.round(fray.perDayCents!), 747);
  assert.equal(fray.headline?.name, 'Chain');
  near(fray.headline!.remaining, 60);
  assert.equal(fray.headline!.dueDate, '2026-12-09');
  // Most worn first: Evo SL 140 %, chain 98 %, Speed yellow 87 % of its own 3,500 km target.
  assert.deepEqual(g.upNext.map((i) => i.name), ['Evo SL', 'Chain', 'Speed yellow']);
  assert.deepEqual(g.upNext.map((i) => i.kind), ['shoe', 'part', 'shoe']);
  assert.equal(g.shoesToRetire, 1);
});

test('Bike: parts grouped, chain 98 %', () => {
  const b = buildBike(d, 'bike-fray');
  near(b.movingHours, 392, 1);
  const chain = b.parts.find((p) => p.id === 'c-chain-3')!;
  assert.equal(chain.group, 'Drivetrain');
  assert.equal(Math.round(chain.progress * 100), 98);
  assert.equal(chain.status, 'due_soon');
});

test('Part: chain with pace, last check and previous chains', () => {
  const p = buildPart(d, 'c-chain-3');
  near(p.remaining, 60);
  assert.equal(p.dueDate, '2026-12-09');
  near(p.paceKmPerWeek!, 225);
  assert.deepEqual(p.lastCheck, { value: 0.5, date: '2026-12-01' });
  assert.equal(p.costCents, 4200);
  assert.deepEqual(p.previous.map((x) => Math.round(x.km)), [2962, 2510]);
  assert.equal(p.installedAt, '2026-02-09');
});

test('Cost: €7.47/day, €0.89/km, a year ago €1.43/km', () => {
  const c = buildCost(d, 'bike-fray');
  assert.equal(Math.round(c.all.perDayCents), 747);
  assert.equal(Math.round(c.all.perKmCents!), 89);
  assert.equal(Math.round(c.all.yearAgo!.perKmCents!), 143);
  assert.equal(Math.round(c.bikeAndUpgrades.perDayCents), 683);
  assert.equal(c.series.at(-1)!.date, '2026-12-07');
});

test('Shoes: 800 km suggestion, Evo SL overdue, Speed yellow on its own target', () => {
  const s = buildShoes(d);
  assert.equal(s.suggestedRetireKm, 800);
  assert.equal(s.basedOn, 11);
  assert.equal(s.retiredCount, 16);
  near(s.retiredKm, 15338, 1);
  const evo = s.active.find((x) => x.name === 'Evo SL')!;
  assert.equal(evo.status, 'overdue');
  near(evo.km, 1117.4, 0.1);
  const yellow = s.active.find((x) => x.name === 'Speed yellow')!;
  assert.equal(yellow.status, 'watch');
  assert.equal(yellow.targetKm, 3500);
});

test('Service: Evo SL overdue, chain this week; widget shows the most urgent item', () => {
  const sv = buildService(d);
  assert.ok(sv.overdue.some((i) => i.name === 'Evo SL'));
  assert.ok(sv.thisWeek.some((i) => i.id === 'c-chain-3'));
  assert.ok(sv.later.some((i) => i.id === 'c-bar-tape'));
  const w = buildWidget(d);
  assert.equal(w.item?.name, 'Evo SL'); // 140 % beats the chain's 98 %
});

test('Log sheet: chain opens on Replace, next reminder at 11,412 km, chain checker in %', () => {
  const l = buildLog(d, 'c-chain-3');
  assert.equal(l.defaultMode, 'replace');
  near(l.odometerKm, 8412);
  assert.equal(l.nextDue?.unit, 'km');
  near((l.nextDue as { value: number }).value, 11412);
  assert.equal(l.lastPriceCents, 4200);
  assert.deepEqual(l.check, { unit: '%', replaceAt: 0.75, higherIsWorse: true });
});

test('Log sheet: sealant opens on Service, due again in 90 days, no wear check', () => {
  const l = buildLog(d, 'c-sealant');
  assert.equal(l.defaultMode, 'service');
  assert.deepEqual(l.nextDue, { date: '2027-03-07', unit: 'date' });
  assert.equal(l.check, null);
});

test('Add bike: starter sets per type, mountain with shock, no unmapped Strava bikes', () => {
  const a = buildAddBike(d);
  assert.equal(a.starterSets.gravel.length, 10);
  assert.equal(a.starterSets.mountain.length, 11);
  assert.ok(a.starterSets.mountain.some((p) => p.category === 'shock'));
  assert.deepEqual(a.starterSets.gravel[0].rule, { distanceKm: 3000, movingHours: null, calendarDays: null, notifyAt: 0.9 });
  assert.deepEqual(a.stravaGear, []);
  const extra = { ...d, mappings: [...d.mappings, { id: 'm-x', providerGearId: 'b9', name: 'Old Secan', kind: 'bike' as const, gearId: null, indoor: false, distanceKm: 5120.4, retired: false }] };
  assert.deepEqual(buildAddBike(extra).stravaGear, [{ gearId: 'b9', name: 'Old Secan', distanceKm: 5120.4 }]);
});

test('Add part: each clock choice yields its rule; either = distance + calendar', () => {
  const a = buildAddPart(d, 'bike-fray');
  near(a.odometerKm, 8412);
  const chain = a.templates.find((t) => t.id === 'chain')!;
  assert.equal(chain.defaultClock, 'distance');
  assert.deepEqual(chain.rules.either, { distanceKm: 3000, movingHours: null, calendarDays: 365, notifyAt: 0.9 });
  assert.equal(a.templates.find((t) => t.id === 'fork')!.rules.moving_time.movingHours, 50);
});

test('Parts bin: spare chain on the shelf, two scrapped chains with their km', () => {
  const b = buildPartsBin(d);
  assert.deepEqual(b.onShelf.map((p) => [p.id, p.fromGearName, p.priceCents, p.since]), [['c-chain-spare', null, 4200, '2026-11-20']]);
  assert.deepEqual(b.gone.map((p) => [p.fate, Math.round(p.km)]), [['scrapped', 2962], ['scrapped', 2510]]);
  assert.deepEqual(b.choices.map((c) => c.id), ['bike-fray']);
});

test('Activity: recent rides age parts; an unassigned ride lands in the inbox with the Fray suggested', () => {
  const a = buildActivity(d);
  assert.equal(a.inbox.length, 0);
  assert.equal(a.recent[0].name, 'Long Sunday ride');
  assert.equal(a.recent[0].agedParts, 5); // chain, cassette, rear tyre, front pads, rear rotor — not sealant/bar tape/cables
  const loose = { id: 'r-loose', bikeId: null, startedAt: '2026-12-06T16:12:00Z', distanceKm: 64, movingSeconds: 9660, indoor: false, source: 'garmin' as const, name: 'Morning gravel loop' };
  const b = buildActivity({ ...d, rides: [...d.rides, loose] });
  assert.equal(b.inbox[0].id, 'r-loose');
  assert.equal(b.inbox[0].suggestedGearId, 'bike-fray');
  assert.equal(b.mappings.find((m) => m.id === 'm-fray')?.gearName, 'ENVE Fray');
});

test('Profile: Strava connected, gear found, settings', () => {
  const p = buildProfile(d);
  assert.equal(p.strava.connected, true);
  assert.equal(p.strava.gearFound, 6);
  assert.equal(p.settings.indoorDrivetrainOnly, true);
});
