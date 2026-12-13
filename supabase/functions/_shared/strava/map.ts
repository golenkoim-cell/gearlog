// Pure mapping from Strava API payloads to our rows. No I/O — unit-tested in map.test.ts.

/** Subset of Strava's DetailedActivity we use. */
export interface StravaActivity {
  id: number;
  name: string;
  sport_type: string;
  start_date: string; // ISO UTC
  distance: number; // metres
  moving_time: number; // seconds
  total_elevation_gain?: number;
  trainer?: boolean;
  gear_id?: string | null;
}

export const CYCLING_SPORT_TYPES: ReadonlySet<string> = new Set([
  'Ride',
  'GravelRide',
  'MountainBikeRide',
  'EBikeRide',
  'EMountainBikeRide',
  'VirtualRide',
  'Velomobile',
  'Handcycle',
]);

export function isCycling(a: Pick<StravaActivity, 'sport_type'>): boolean {
  return CYCLING_SPORT_TYPES.has(a.sport_type);
}

export function isIndoor(a: Pick<StravaActivity, 'sport_type' | 'trainer'>): boolean {
  return a.trainer === true || a.sport_type === 'VirtualRide';
}

export interface GearMapping {
  provider_gear_id: string;
  bike_id: string | null;
  is_indoor: boolean;
}

export interface RideRow {
  source: 'strava';
  provider_activity_id: string;
  provider_gear_id: string | null;
  name: string;
  sport_type: string;
  started_at: string;
  distance_km: number;
  moving_seconds: number;
  elevation_m: number | null;
  indoor: boolean;
  bike_id: string | null;
}

/**
 * Strava activity → ride row. Bike comes from the gear mapping; unmapped gear → null (inbox).
 * A gear mapping flagged is_indoor (e.g. "Indoor trainer → Fray, chain only") marks the ride indoor.
 */
export function toRideRow(a: StravaActivity, mappings: GearMapping[]): RideRow {
  const mapping = a.gear_id ? mappings.find((m) => m.provider_gear_id === a.gear_id) : undefined;
  return {
    source: 'strava',
    provider_activity_id: String(a.id),
    provider_gear_id: a.gear_id ?? null,
    name: a.name,
    sport_type: a.sport_type,
    started_at: a.start_date,
    distance_km: Math.round(a.distance / 10) / 100,
    moving_seconds: a.moving_time,
    elevation_m: a.total_elevation_gain != null ? Math.round(a.total_elevation_gain) : null,
    indoor: isIndoor(a) || mapping?.is_indoor === true,
    bike_id: mapping?.bike_id ?? null,
  };
}

/** Strava webhook event body. */
export interface StravaEvent {
  object_type: 'activity' | 'athlete';
  object_id: number;
  aspect_type: 'create' | 'update' | 'delete';
  owner_id: number;
  subscription_id: number;
  event_time: number;
  updates?: Record<string, string>;
}

export type JobFromEvent =
  | { kind: 'activity_upsert'; payload: { activityId: number; athleteId: number } }
  | { kind: 'activity_delete'; payload: { activityId: number; athleteId: number } }
  | { kind: 'athlete_deauth'; payload: { athleteId: number } }
  | null;

/** Webhook event → queued job. Must stay fast: the webhook has 2 seconds to answer. */
export function jobFromEvent(e: StravaEvent): JobFromEvent {
  if (e.object_type === 'athlete') {
    return e.updates?.authorized === 'false' ? { kind: 'athlete_deauth', payload: { athleteId: e.owner_id } } : null;
  }
  if (e.aspect_type === 'delete') return { kind: 'activity_delete', payload: { activityId: e.object_id, athleteId: e.owner_id } };
  return { kind: 'activity_upsert', payload: { activityId: e.object_id, athleteId: e.owner_id } };
}
