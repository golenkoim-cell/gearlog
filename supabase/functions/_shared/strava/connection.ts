// Store a Strava connection + tokens for a user and queue the first sync. Shared by
// strava-oauth (connect from a signed-in account) and strava-auth (sign in with Strava).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { exchangeCode } from './client.ts';

type Tokens = Awaited<ReturnType<typeof exchangeCode>>;

export async function saveStravaConnection(db: SupabaseClient, userId: string, tok: Tokens, scopes: string[]) {
  const { data: existing } = await db
    .from('provider_connections')
    .select('id')
    .eq('user_id', userId)
    .eq('provider', 'strava')
    .maybeSingle();

  const { data: conn, error } = await db
    .from('provider_connections')
    .upsert(
      { user_id: userId, provider: 'strava', provider_athlete_id: String(tok.athlete.id), scopes, status: 'active' },
      { onConflict: 'user_id,provider' },
    )
    .select()
    .single();
  if (error) throw error;

  await db.from('provider_tokens').upsert({
    connection_id: conn.id,
    access_token: tok.access_token,
    refresh_token: tok.refresh_token,
    expires_at: new Date(tok.expires_at * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  });

  // First connection: import gear (with Strava's per-bike totals for odometer seeding). Ride backfill is
  // queued per bike when the user maps gear and chooses "fill from Strava" or "import history".
  if (!existing) {
    await db.from('sync_jobs').insert({ user_id: userId, kind: 'gear_import', payload: { connectionId: conn.id } });
  }
  return conn as { id: string };
}

/** Which account (if any) already owns this Strava athlete. */
export async function userForAthlete(db: SupabaseClient, athleteId: number): Promise<string | null> {
  const { data } = await db
    .from('provider_connections')
    .select('user_id')
    .eq('provider', 'strava')
    .eq('provider_athlete_id', String(athleteId))
    .maybeSingle();
  return data?.user_id ?? null;
}
