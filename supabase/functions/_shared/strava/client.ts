// Strava REST client used by edge functions (Deno). Handles token refresh and rate-limit headers.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { StravaActivity } from './map.ts';

const API = 'https://www.strava.com/api/v3';
const TOKEN_URL = 'https://www.strava.com/oauth/token';

export class RateLimitedError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`Strava rate limit hit, retry in ${retryAfterSeconds}s`);
  }
}

export async function exchangeCode(code: string) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: Deno.env.get('STRAVA_CLIENT_ID'),
      client_secret: Deno.env.get('STRAVA_CLIENT_SECRET'),
      code,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) throw new Error(`Strava token exchange failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number; // epoch seconds
    athlete: { id: number; firstname?: string; lastname?: string; profile?: string };
  };
}

/** Returns a valid access token for a connection, refreshing (and persisting) it when it expires within 5 min. */
export async function accessTokenFor(db: SupabaseClient, connectionId: string): Promise<string> {
  const { data: tok, error } = await db.from('provider_tokens').select('*').eq('connection_id', connectionId).single();
  if (error || !tok) throw new Error(`No tokens for connection ${connectionId}`);
  if (new Date(tok.expires_at).getTime() - Date.now() > 5 * 60_000) return tok.access_token;

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: Deno.env.get('STRAVA_CLIENT_ID'),
      client_secret: Deno.env.get('STRAVA_CLIENT_SECRET'),
      grant_type: 'refresh_token',
      refresh_token: tok.refresh_token,
    }),
  });
  if (!res.ok) throw new Error(`Strava token refresh failed: ${res.status}`);
  const fresh = await res.json();
  await db
    .from('provider_tokens')
    .update({
      access_token: fresh.access_token,
      refresh_token: fresh.refresh_token,
      expires_at: new Date(fresh.expires_at * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('connection_id', connectionId);
  return fresh.access_token;
}

async function get<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 429) throw new RateLimitedError(15 * 60);
  if (!res.ok) throw new Error(`Strava GET ${path} → ${res.status}`);
  return (await res.json()) as T;
}

export const strava = {
  activity: (token: string, id: number) => get<StravaActivity>(token, `/activities/${id}`),
  /** Summary activities, newest first. `after` = epoch seconds. Summary includes gear_id. */
  activitiesAfter: (token: string, after: number, page = 1) =>
    get<StravaActivity[]>(token, `/athlete/activities?after=${after}&per_page=100&page=${page}`),
  /** Needs profile:read_all to include bikes. */
  athlete: (token: string) =>
    get<{
      id: number;
      bikes?: { id: string; name: string; distance: number; retired?: boolean }[];
      shoes?: { id: string; name: string; distance: number; retired?: boolean }[];
    }>(token, '/athlete'),
};
