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

export const RUNNING_SPORT_TYPES: ReadonlySet<string> = new Set(['Run', 'TrailRun', 'VirtualRun']);
/** Count toward shoes only when the user turns it on (profiles.walks_wear_shoes). */
export const WALKING_SPORT_TYPES: ReadonlySet<string> = new Set(['Walk', 'Hike']);

export type ActivityKind = 'ride' | 'run' | 'walk';

export function activityKind(a: Pick<StravaActivity, 'sport_type'>): ActivityKind | null {
  if (CYCLING_SPORT_TYPES.has(a.sport_type)) return 'ride';
  if (RUNNING_SPORT_TYPES.has(a.sport_type)) return 'run';
  if (WALKING_SPORT_TYPES.has(a.sport_type)) return 'walk';
  return null;
}

export function isCycling(a: Pick<StravaActivity, 'sport_type'>): boolean {
  return CYCLING_SPORT_TYPES.has(a.sport_type);
}

/** Which activities we import: rides and runs always, walks/hikes only when they wear shoes. */
export function isImported(a: Pick<StravaActivity, 'sport_type'>, walksWearShoes = false): boolean {
  const k = activityKind(a);
  return k === 'ride' || k === 'run' || (k === 'walk' && walksWearShoes);
}

export function isIndoor(a: Pick<StravaActivity, 'sport_type' | 'trainer'>): boolean {
  return a.trainer === true || a.sport_type === 'VirtualRide' || a.sport_type === 'VirtualRun';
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
  activity_kind: ActivityKind;
  /** The bike or shoe this activity wore (bikes.id; shoes live in the same table with kind = 'shoe'). */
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
    activity_kind: activityKind(a) ?? 'ride',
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
