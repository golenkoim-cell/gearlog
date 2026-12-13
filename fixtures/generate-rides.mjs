// Generates fixtures/fray-rides.json from the odometer checkpoints in fixtures/fray.json.
// Deterministic (seeded) so tests are stable. Run: node fixtures/generate-rides.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(join(here, 'fray.json'), 'utf8'));

const DAY = 86_400_000;
const AVG_KMH = 8412 / 392; // tuned so the bike totals ~392 moving hours, as in the mockup

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261207);

const fixed = new Map(fixture.fixedRides.map((r) => [r.date, r]));
const rides = [];
const cps = fixture.odometerCheckpoints;

for (let i = 0; i < cps.length - 1; i++) {
  const start = Date.parse(cps[i].date);
  const end = Date.parse(cps[i + 1].date);
  let targetDeci = Math.round((cps[i + 1].km - cps[i].km) * 10);

  // Pick ride days: weekends likely, weekdays sometimes.
  const days = [];
  for (let t = start; t < end; t += DAY) {
    const date = new Date(t).toISOString().slice(0, 10);
    if (fixed.has(date)) continue;
    const dow = new Date(t).getUTCDay();
    const p = dow === 0 || dow === 6 ? 0.75 : 0.35;
    if (rand() < p) days.push(date);
  }
  if (days.length === 0) days.push(new Date(start).toISOString().slice(0, 10));

  const segRides = [];
  for (const [date, r] of fixed) {
    const t = Date.parse(date);
    if (t >= start && t < end) {
      const deci = Math.round(r.km * 10);
      targetDeci -= deci;
      segRides.push({ date, deci, name: r.name });
    }
  }

  const weights = days.map(() => 0.5 + rand());
  const sumW = weights.reduce((a, b) => a + b, 0);
  let allocated = 0;
  days.forEach((date, k) => {
    const deci = k === days.length - 1 ? targetDeci - allocated : Math.floor((targetDeci * weights[k]) / sumW);
    allocated += deci;
    segRides.push({ date, deci, name: 'Ride' });
  });

  for (const r of segRides) {
    const km = r.deci / 10;
    rides.push({
      id: `r-${r.date}`,
      bikeId: fixture.bike.id,
      startedAt: `${r.date}T07:30:00Z`,
      distanceKm: km,
      movingSeconds: Math.round((km / AVG_KMH) * 3600),
      indoor: false,
      source: 'strava',
      name: r.name,
    });
  }
}

rides.push(...fixture.extraRides);
rides.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
writeFileSync(join(here, 'fray-rides.json'), JSON.stringify(rides, null, 0).replace(/},{/g, '},\n{') + '\n');
const total = rides.filter((r) => r.bikeId).reduce((s, r) => s + r.distanceKm, 0);
console.log(`wrote ${rides.length} rides, ${total.toFixed(1)} km on ${fixture.bike.name}`);
