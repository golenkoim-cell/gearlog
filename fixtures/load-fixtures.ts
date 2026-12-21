// Turns the JSON fixtures into GearData for the view-model builders (tests + preview export).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shoeRule } from '../supabase/functions/_shared/domain/index.ts';
import type { Component, CostEntry, Installation, Ride } from '../supabase/functions/_shared/domain/index.ts';
import type { GearBike, GearData } from '../supabase/functions/_shared/viewmodels.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f: string) => JSON.parse(readFileSync(join(here, f), 'utf8'));

export function loadFixtures(): GearData {
  const fray = read('fray.json');
  const shoes = read('shoes.json');
  const rides: Ride[] = read('fray-rides.json');

  const gear: GearBike[] = [{ ...fray.bike, kind: 'bike', type: fray.bike.type }];
  const components: Component[] = [...fray.components];
  const installations: Installation[] = [...fray.installations];
  const entries: CostEntry[] = [...fray.costEntries];

  // Shoes are seeded from Strava's totals on asOf (no run history in the fixture).
  for (const s of shoes.active) {
    gear.push({
      id: s.id, name: s.name, kind: 'shoe', type: s.surface, brand: s.brand,
      purchasedAt: s.since, startingOdometerKm: s.km, trackingSince: shoes.asOf,
    });
    components.push({
      id: `${s.id}-wear`, category: 'shoe', name: s.name, rule: shoeRule(s.targetKm),
      counterResetAt: shoes.asOf, initialUsage: { distanceKm: s.km, movingHours: 0, days: 0 },
    });
    installations.push({ componentId: `${s.id}-wear`, bikeId: s.id, from: shoes.asOf });
    if (s.priceCents != null) {
      entries.push({ id: `${s.id}-buy`, bikeId: s.id, date: s.since, kind: 'purchase', amountCents: s.priceCents, label: s.name });
    }
  }

  return {
    asOf: fray.asOf,
    settings: fray.settings,
    gear,
    components,
    installations,
    rides,
    entries,
    measurements: fray.wearMeasurements ?? [],
    retiredShoeKm: shoes.retiredKm,
    partsBinCount: 3,
    lastSyncAt: '2026-12-07T07:38:00Z',
  };
}
