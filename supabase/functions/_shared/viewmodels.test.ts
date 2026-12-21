// Screen data built from the fixtures must match the iOS mockups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFixtures } from '../../../fixtures/load-fixtures.ts';
import { buildBike, buildCost, buildGarage, buildPart, buildService, buildShoes, buildWidget } from './viewmodels.ts';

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
