// Strava OAuth.
//   POST /strava-oauth/start     (signed-in user)  → { url } to open; stores a one-time state.
//                                                    { client: 'ios' } → callback returns to gearlog://connect
//   GET  /strava-oauth/callback  (Strava redirect) → exchanges code, stores tokens, queues gear import
//                                                    + backfill, redirects back to the web app.
// Deploy with --no-verify-jwt (the callback comes from Strava, not from our app); /start checks the JWT itself.
import { cors, json, serviceClient, userFromRequest } from '../_shared/db.ts';
import { exchangeCode } from '../_shared/strava/client.ts';
import { saveStravaConnection, userForAthlete } from '../_shared/strava/connection.ts';

const SCOPES = 'read,activity:read_all,profile:read_all'; // profile:read_all = bikes list

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  const appOrigin = Deno.env.get('APP_ORIGIN') ?? 'https://gearlog.app'; // web only; the iOS app uses gearlog://

  if (url.pathname.endsWith('/start')) {
    const auth = await userFromRequest(req);
    if (!auth) return json({ error: 'unauthorized' }, 401);
    const state = crypto.randomUUID();
    // The iOS app sends { client: 'ios' } in the body (supabase-swift invoke can't add a query string).
    const body = await req.json().catch(() => ({}));
    const ios = url.searchParams.get('client') === 'ios' || body?.client === 'ios';
    await serviceClient().from('oauth_states').insert({
      state, user_id: auth.user.id, provider: 'strava', purpose: 'connect', redirect_to: ios ? 'gearlog://connect' : null,
    });
    const authorize = new URL('https://www.strava.com/oauth/authorize');
    authorize.searchParams.set('client_id', Deno.env.get('STRAVA_CLIENT_ID')!);
    // Must match the "Authorization Callback Domain" in the Strava app settings (<project-ref>.supabase.co).
    authorize.searchParams.set('redirect_uri', `${Deno.env.get('SUPABASE_URL')}/functions/v1/strava-oauth/callback`);
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('approval_prompt', 'auto');
    authorize.searchParams.set('scope', SCOPES);
    authorize.searchParams.set('state', state);
    return json({ url: authorize.toString() });
  }

  if (url.pathname.endsWith('/callback')) {
    let back = (status: string) => Response.redirect(`${appOrigin}/connect?strava=${status}`, 302);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const granted = url.searchParams.get('scope') ?? '';
    if (!state) return back('denied');

    // Look the state up first: it says whether to return to the iOS app or the web app, also on errors.
    const db = serviceClient();
    const { data: st } = await db.from('oauth_states').delete().eq('state', state).eq('purpose', 'connect').select().single();
    if (st?.redirect_to === 'gearlog://connect') back = (status: string) => Response.redirect(`gearlog://connect?strava=${status}`, 302);
    if (!code) return back('denied');
    if (!granted.includes('activity:read_all')) return back('missing_scope');
    if (!st || Date.now() - new Date(st.created_at).getTime() > 10 * 60_000) return back('expired');

    try {
      const tok = await exchangeCode(code);
      const owner = await userForAthlete(db, tok.athlete.id);
      if (owner && owner !== st.user_id) return back('linked_elsewhere'); // one Strava athlete = one account
      await saveStravaConnection(db, st.user_id, tok, granted.split(','));
      return back('connected');
    } catch (e) {
      console.error('strava callback failed', e);
      return back('error');
    }
  }

  return json({ error: 'not found' }, 404);
});
