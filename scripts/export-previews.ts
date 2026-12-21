// Writes the iOS preview data from the fixtures, through the same builders the app-data function uses.
// Run: npm run previews  →  ios/Packages/GearlogKit/Sources/GearlogKit/Resources/preview-data.json
// Re-run whenever viewmodels.ts or the fixtures change, and commit the result.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFixtures } from '../fixtures/load-fixtures.ts';
import {
  buildActivity,
  buildAddBike,
  buildAddPart,
  buildBike,
  buildLog,
  buildPartsBin,
  buildProfile,
  buildCost,
  buildGarage,
  buildPart,
  buildService,
  buildShoes,
  buildWidget,
  tidy,
} from '../supabase/functions/_shared/viewmodels.ts';
import type { UpNextVM } from '../supabase/functions/_shared/viewmodels.ts';

const d = loadFixtures();
const garage = buildGarage(d);

// The mockups also show two other bikes' items. They are not in the fixtures, so they are added here,
// clearly as illustration, to make previews look like the design.
const illustrative: UpNextVM[] = [
  { id: 'demo-spark-sealant', kind: 'part', name: 'Tubeless sealant', gearId: 'bike-spark', gearName: 'Scott Spark', status: 'overdue', progress: 112 / 90, remaining: -22, unit: 'days', dueDate: '2026-11-15' },
];

// Activity: the fixtures have no unassigned rides; one illustrative inbox item (mockups/web/Rides) shows the flow.
const activity = buildActivity(d);
activity.inbox.unshift({
  id: 'demo-inbox-ride', name: 'Morning gravel loop', source: 'garmin', startedAt: '2026-12-07T07:12:00Z',
  distanceKm: 64, movingSeconds: 9660, kind: 'ride', suggestedGearId: 'bike-fray',
});

const out = {
  _generated: 'by scripts/export-previews.ts from fixtures/ — do not edit by hand',
  garage: { ...garage, upNext: [garage.upNext[1], illustrative[0], garage.upNext[0]] },
  bike: buildBike(d, 'bike-fray'),
  part: buildPart(d, 'c-chain-3'),
  cost: buildCost(d, 'bike-fray'),
  shoes: buildShoes(d),
  service: buildService(d),
  widget: buildWidget(d),
  activity,
  partsBin: buildPartsBin(d),
  profile: buildProfile(d),
  addBike: buildAddBike(d),
  addPart: buildAddPart(d, 'bike-fray'),
  log: buildLog(d, 'c-chain-3'),
  logService: buildLog(d, 'c-sealant'),
};

const target = join(dirname(fileURLToPath(import.meta.url)), '../ios/Packages/GearlogKit/Sources/GearlogKit/Resources/preview-data.json');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(tidy(out), null, 2) + '\n');
console.log(`wrote ${target}`);
