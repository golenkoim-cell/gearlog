// Strava webhook endpoint (one subscription per Strava app).
//   GET  → subscription handshake: echo hub.challenge when hub.verify_token matches.
//   POST → event. Strava wants 200 within 2 seconds and retries up to 3 times otherwise,
//          and events carry IDs only. So: enqueue a job, answer, and let sync-worker do the fetching.
// Events have no signature — treat them as untrusted triggers; the worker re-fetches the truth from the API.
// Strava sends NO event when only an activity's gear changes → see gear_reconcile in sync-worker.
// Deploy with --no-verify-jwt.
import { serviceClient } from '../_shared/db.ts';
import { jobFromEvent } from '../_shared/strava/map.ts';
import type { StravaEvent } from '../_shared/strava/map.ts';

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const ok =
      url.searchParams.get('hub.mode') === 'subscribe' &&
      url.searchParams.get('hub.verify_token') === Deno.env.get('STRAVA_VERIFY_TOKEN');
    if (!ok) return new Response('forbidden', { status: 403 });
    return Response.json({ 'hub.challenge': url.searchParams.get('hub.challenge') });
  }

  if (req.method === 'POST') {
    let event: StravaEvent;
    try {
      event = await req.json();
    } catch {
      return new Response('ok'); // never make Strava retry garbage
    }
    if (String(event.subscription_id) !== Deno.env.get('STRAVA_SUBSCRIPTION_ID')) return new Response('ok');

    const job = jobFromEvent(event);
    if (job) {
      const db = serviceClient();
      const { data: conn } = await db
        .from('provider_connections')
        .select('user_id')
        .eq('provider', 'strava')
        .eq('provider_athlete_id', String(event.owner_id))
        .maybeSingle();
      if (conn) {
        await db.from('sync_jobs').insert({ user_id: conn.user_id, kind: job.kind, payload: job.payload });
        // Kick the worker without waiting so new rides show up within seconds (cron is the safety net).
        const kick = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/sync-worker`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
        }).catch(() => {});
        // @ts-ignore EdgeRuntime exists on Supabase
        globalThis.EdgeRuntime?.waitUntil?.(kick);
      }
    }
    return new Response('ok');
  }

  return new Response('method not allowed', { status: 405 });
});
