// Drains sync_jobs. Called by the webhook (kick) and by pg_cron every minute (see docs/02-architecture.md).
// Only the service role may call it.
import { json, serviceClient } from '../_shared/db.ts';
import { accessTokenFor, RateLimitedError, strava } from '../_shared/strava/client.ts';
import { isImported, toRideRow } from '../_shared/strava/map.ts';
import { recomputeBike } from '../_shared/recompute.ts';
import { sendReminders } from '../_shared/push.ts';

type Db = ReturnType<typeof serviceClient>;
type Job = { id: number; user_id: string; kind: string; payload: Record<string, unknown>; attempts: number };

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) {
    return json({ error: 'forbidden' }, 403);
  }
  const db = serviceClient();
  const { data: jobs, error } = await db.rpc('claim_sync_jobs', { n: 10 });
  if (error) return json({ error: error.message }, 500);

  const touchedBikes = new Map<string, string>(); // bikeId → userId
  for (const job of (jobs ?? []) as Job[]) {
    try {
      const bikes = await run(db, job);
      bikes.forEach((b) => touchedBikes.set(b, job.user_id));
      await db.from('sync_jobs').update({ status: 'done' }).eq('id', job.id);
    } catch (e) {
      const retryIn = e instanceof RateLimitedError ? e.retryAfterSeconds : 60 * 2 ** job.attempts;
      await db
        .from('sync_jobs')
        .update({
          status: job.attempts >= 5 ? 'failed' : 'queued',
          last_error: String(e),
          run_after: new Date(Date.now() + retryIn * 1000).toISOString(),
        })
        .eq('id', job.id);
    }
  }

  for (const [bikeId, userId] of touchedBikes) {
    const crossings = await recomputeBike(db, bikeId);
    const { data: bike } = await db.from('bikes').select('name').eq('id', bikeId).single();
    await sendReminders(db, userId, bike?.name ?? 'Your bike', crossings);
  }
  return json({ processed: jobs?.length ?? 0, recomputed: touchedBikes.size });
});

async function connectionFor(db: Db, userId: string) {
  const { data } = await db
    .from('provider_connections')
    .select('id,status')
    .eq('user_id', userId)
    .eq('provider', 'strava')
    .single();
  if (!data || data.status !== 'active') throw new Error('No active Strava connection');
  return data.id as string;
}

async function mappingsFor(db: Db, userId: string) {
  const { data } = await db.from('gear_mappings').select('provider_gear_id,bike_id,is_indoor').eq('user_id', userId).eq('provider', 'strava');
  return data ?? [];
}

/** Upserts one Strava activity. Returns the bike ids whose numbers changed. */
async function upsertActivity(db: Db, userId: string, a: Parameters<typeof toRideRow>[0], mappings: Awaited<ReturnType<typeof mappingsFor>>) {
  const { data: profile } = await db.from('profiles').select('walks_wear_shoes').eq('user_id', userId).single();
  if (!isImported(a, profile?.walks_wear_shoes ?? false)) return [];
  const row = toRideRow(a, mappings);
  const { data: existing } = await db
    .from('rides')
    .select('id,bike_id,bike_locked')
    .eq('source', 'strava')
    .eq('provider_activity_id', row.provider_activity_id)
    .maybeSingle();
  // A bike the user picked by hand wins over the gear mapping.
  const bike_id = existing?.bike_locked ? existing.bike_id : row.bike_id;
  await db.from('rides').upsert({ ...row, bike_id, user_id: userId, deleted_at: null }, { onConflict: 'source,provider_activity_id' });
  // TODO(dedupe): mark Garmin copies of this ride as duplicate_of (domain isDuplicateRide).
  return [...new Set([existing?.bike_id, bike_id].filter(Boolean) as string[])];
}

async function run(db: Db, job: Job): Promise<string[]> {
  switch (job.kind) {
    case 'activity_upsert': {
      const token = await accessTokenFor(db, await connectionFor(db, job.user_id));
      const activity = await strava.activity(token, job.payload.activityId as number);
      return upsertActivity(db, job.user_id, activity, await mappingsFor(db, job.user_id));
    }
    case 'activity_delete': {
      const { data } = await db
        .from('rides')
        .update({ deleted_at: new Date().toISOString() })
        .eq('source', 'strava')
        .eq('provider_activity_id', String(job.payload.activityId))
        .select('bike_id');
      return (data ?? []).map((r) => r.bike_id).filter(Boolean);
    }
    case 'athlete_deauth': {
      // User revoked access on Strava. Stop syncing and drop tokens; follow the Strava API Agreement on stored data.
      const { data: conn } = await db
        .from('provider_connections')
        .update({ status: 'revoked' })
        .eq('provider', 'strava')
        .eq('provider_athlete_id', String(job.payload.athleteId))
        .select('id')
        .single();
      if (conn) await db.from('provider_tokens').delete().eq('connection_id', conn.id);
      return [];
    }
    case 'gear_import': {
      // Strava bikes → gear_mappings rows (bike_id null until the user maps them on the Rides screen).
      const token = await accessTokenFor(db, job.payload.connectionId as string);
      const athlete = await strava.athlete(token);
      // Strava keeps a running total per bike (metres) — used to seed the odometer on "Add bike".
      // bike_id is not sent, so an existing mapping keeps its bike.
      // Shoes come along: active pairs become shoe gear on confirmation; retired pairs feed
      // suggestedRetireKm ("you retire shoes at about 800 km").
      const now = new Date().toISOString();
      const row = (g: { id: string; name: string; distance: number; retired?: boolean }, kind: 'bike' | 'shoe') => ({
        user_id: job.user_id,
        provider: 'strava',
        provider_gear_id: g.id,
        provider_gear_name: g.name,
        gear_kind: kind,
        provider_retired: g.retired ?? false,
        provider_distance_km: Math.round(g.distance / 100) / 10,
        provider_distance_at: now,
      });
      const rows = [...(athlete.bikes ?? []).map((b) => row(b, 'bike')), ...(athlete.shoes ?? []).map((s) => row(s, 'shoe'))];
      if (rows.length) await db.from('gear_mappings').upsert(rows, { onConflict: 'user_id,provider,provider_gear_id' });
      return [];
    }
    case 'backfill':
    case 'gear_reconcile': {
      // backfill: all rides since the oldest bike purchase (paged, 100 per call; re-queues itself).
      // gear_reconcile: last 14 days, nightly — catches gear changes Strava never sends a webhook for.
      const token = await accessTokenFor(db, job.payload.connectionId as string);
      const mappings = await mappingsFor(db, job.user_id);
      let after = Math.floor(Date.now() / 1000) - 14 * 86400;
      if (job.kind === 'backfill') {
        // From the earliest point any bike counts rides (tracking_since, else purchase date).
        // Bikes seeded from Strava's gear total need no history before their seed.
        const { data: bikes } = await db.from('bikes').select('purchased_at,tracking_since').eq('user_id', job.user_id);
        const starts = (bikes ?? []).map((b) => new Date(b.tracking_since ?? b.purchased_at).getTime());
        if (starts.length) after = Math.floor(Math.min(...starts) / 1000);
      }
      const page = (job.payload.page as number) ?? 1;
      const list = await strava.activitiesAfter(token, after, page);
      const touched = new Set<string>();
      for (const a of list) (await upsertActivity(db, job.user_id, a, mappings)).forEach((b) => touched.add(b));
      if (list.length === 100) {
        await db.from('sync_jobs').insert({ user_id: job.user_id, kind: job.kind, payload: { ...job.payload, page: page + 1 } });
      }
      await db.from('provider_connections').update({ last_sync_at: new Date().toISOString() }).eq('id', job.payload.connectionId);
      return [...touched];
    }
    case 'recompute_bike':
      return [job.payload.bikeId as string];
    default:
      throw new Error(`Unknown job kind ${job.kind}`);
  }
}
