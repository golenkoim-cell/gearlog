import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCycling, isImported, jobFromEvent, toRideRow } from './map.ts';
import type { StravaActivity } from './map.ts';

const activity: StravaActivity = {
  id: 16400000001,
  name: 'Long Sunday ride',
  sport_type: 'GravelRide',
  start_date: '2026-12-06T07:30:00Z',
  distance: 118034.6,
  moving_time: 19796,
  total_elevation_gain: 912.4,
  trainer: false,
  gear_id: 'b1000001',
};
const mappings = [
  { provider_gear_id: 'b1000001', bike_id: 'bike-fray', is_indoor: false },
  { provider_gear_id: 'b9999999', bike_id: 'bike-fray', is_indoor: true },
];

test('maps a gravel ride onto the mapped bike', () => {
  const row = toRideRow(activity, mappings);
  assert.equal(row.bike_id, 'bike-fray');
  assert.equal(row.distance_km, 118.03);
  assert.equal(row.indoor, false);
  assert.equal(row.provider_activity_id, '16400000001');
});

test('unmapped gear lands in the inbox (bike_id null)', () => {
  assert.equal(toRideRow({ ...activity, gear_id: 'b-unknown' }, mappings).bike_id, null);
  assert.equal(toRideRow({ ...activity, gear_id: null }, mappings).bike_id, null);
});

test('trainer flag, VirtualRide, or an indoor gear mapping make a ride indoor', () => {
  assert.equal(toRideRow({ ...activity, trainer: true }, mappings).indoor, true);
  assert.equal(toRideRow({ ...activity, sport_type: 'VirtualRide' }, mappings).indoor, true);
  assert.equal(toRideRow({ ...activity, gear_id: 'b9999999' }, mappings).indoor, true);
});

test('only cycling sport types are imported', () => {
  assert.ok(isCycling({ sport_type: 'MountainBikeRide' }));
  assert.ok(!isCycling({ sport_type: 'Run' }));
});

test('webhook events become jobs', () => {
  const base = { object_id: 1, owner_id: 2, subscription_id: 3, event_time: 0 };
  assert.equal(jobFromEvent({ ...base, object_type: 'activity', aspect_type: 'create' })?.kind, 'activity_upsert');
  assert.equal(jobFromEvent({ ...base, object_type: 'activity', aspect_type: 'update' })?.kind, 'activity_upsert');
  assert.equal(jobFromEvent({ ...base, object_type: 'activity', aspect_type: 'delete' })?.kind, 'activity_delete');
  assert.equal(
    jobFromEvent({ ...base, object_type: 'athlete', aspect_type: 'update', updates: { authorized: 'false' } })?.kind,
    'athlete_deauth',
  );
  assert.equal(jobFromEvent({ ...base, object_type: 'athlete', aspect_type: 'update', updates: {} }), null);
});

test('runs map onto shoes; treadmill runs are indoor; walks only when opted in', () => {
  const shoes = [{ provider_gear_id: 'g21639834', bike_id: 'shoe-slow', is_indoor: false }];
  const r = toRideRow({ ...activity, id: 2, sport_type: 'Run', gear_id: 'g21639834', distance: 10000 }, shoes);
  assert.equal(r.activity_kind, 'run');
  assert.equal(r.bike_id, 'shoe-slow');
  assert.equal(toRideRow({ ...activity, sport_type: 'VirtualRun' }, shoes).indoor, true);
  assert.ok(isImported({ sport_type: 'TrailRun' }));
  assert.ok(!isImported({ sport_type: 'Hike' }));
  assert.ok(isImported({ sport_type: 'Hike' }, true));
  assert.ok(!isImported({ sport_type: 'Swim' }, true));
});
