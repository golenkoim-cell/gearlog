// POST /recompute { bikeId, importHistory? } — called by the web app after any edit that changes numbers
// (log service, add component, assign a ride, add a cost). Verifies the bike belongs to the caller.
// importHistory: true (Add bike → "Import ride history" instead of filling the odometer from Strava's total)
// queues a backfill; sync jobs are service-only, so the app asks through here.
import { cors, json, serviceClient, userFromRequest } from '../_shared/db.ts';
import { recomputeBike } from '../_shared/recompute.ts';
import { sendReminders } from '../_shared/push.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await userFromRequest(req);
  if (!auth) return json({ error: 'unauthorized' }, 401);

  const { bikeId, importHistory } = await req.json().catch(() => ({}));
  if (!bikeId) return json({ error: 'bikeId required' }, 400);

  // RLS check: the user can only see their own bikes.
  const { data: bike } = await auth.db.from('bikes').select('id,name').eq('id', bikeId).maybeSingle();
  if (!bike) return json({ error: 'not found' }, 404);

  const db = serviceClient();
  if (importHistory) {
    const { data: conn } = await db.from('provider_connections').select('id').eq('user_id', auth.user.id).eq('provider', 'strava').eq('status', 'active').maybeSingle();
    if (conn) await db.from('sync_jobs').insert({ user_id: auth.user.id, kind: 'backfill', payload: { connectionId: conn.id, page: 1 } });
  }
  const crossings = await recomputeBike(db, bikeId);
  await sendReminders(db, auth.user.id, bike.name, crossings);
  return json({ ok: true, crossings });
});
