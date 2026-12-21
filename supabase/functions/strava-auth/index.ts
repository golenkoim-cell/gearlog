// Sign in with Strava — creates the account on first use. Supabase Auth has no Strava provider
// (Strava is OAuth2 without OpenID Connect), so this function bridges it:
//
//   GET /strava-auth/start?client=ios     → 302 to Strava (one-time state, no user yet)
//   GET /strava-auth/callback            → exchange code → find or create the user for this athlete
//                                          → store connection + tokens → mint a one-time magic-link token
//                                          → 302 to gearlog://auth/callback?token_hash=…&type=magiclink (iOS,
//                                            caught by ASWebAuthenticationSession) or APP_ORIGIN/auth/callback (web)
//   The app calls auth.verifyOTP(tokenHash:type: .magiclink) and has a session.
//
// Strava never shares the athlete's email. New accounts get a placeholder address on SIGNIN_EMAIL_DOMAIN
// (must be a domain you control or a reserved one Supabase accepts). The app nudges the user to add a real
// email or Apple sign-in, which then works as a second way in (docs/06).
// Deploy with --no-verify-jwt.
import { json, serviceClient } from '../_shared/db.ts';
import { exchangeCode } from '../_shared/strava/client.ts';
import { saveStravaConnection, userForAthlete } from '../_shared/strava/connection.ts';

const SCOPES = 'read,activity:read_all,profile:read_all';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const appOrigin = Deno.env.get('APP_ORIGIN') ?? 'https://gearlog.app'; // web only; the iOS app uses gearlog://
  const db = serviceClient();

  if (url.pathname.endsWith('/start')) {
    const ios = url.searchParams.get('client') === 'ios';
    const next = url.searchParams.get('next') ?? '/';
    const state = crypto.randomUUID();
    await db.from('oauth_states').insert({
      state,
      provider: 'strava',
      purpose: 'signin',
      // Only two kinds of destination: the app's own scheme, or a same-origin path on the web app.
      redirect_to: ios ? 'gearlog://auth/callback' : next.startsWith('/') ? next : '/',
    });
    const authorize = new URL('https://www.strava.com/oauth/authorize');
    authorize.searchParams.set('client_id', Deno.env.get('STRAVA_CLIENT_ID')!);
    authorize.searchParams.set('redirect_uri', `${Deno.env.get('SUPABASE_URL')}/functions/v1/strava-auth/callback`);
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('approval_prompt', 'auto');
    authorize.searchParams.set('scope', SCOPES);
    authorize.searchParams.set('state', state);
    return Response.redirect(authorize.toString(), 302);
  }

  if (url.pathname.endsWith('/callback')) {
    const fail = (reason: string) => Response.redirect(`${appOrigin}/welcome?error=${reason}`, 302);
    const failIos = (reason: string) => Response.redirect(`gearlog://auth/callback?error=${reason}`, 302);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const granted = url.searchParams.get('scope') ?? '';
    if (!state) return fail('denied');

    // Look up the state first: it says whether to answer the iOS app (gearlog://) or the web app,
    // so a denial or missing scope also lands back in the sheet that started sign-in.
    const { data: st } = await db.from('oauth_states').delete().eq('state', state).eq('purpose', 'signin').select().single();
    const isIos = (st?.redirect_to ?? '').startsWith('gearlog://');
    const back = (reason: string) => (isIos ? failIos(reason) : fail(reason));
    if (!st || Date.now() - new Date(st.created_at).getTime() > 10 * 60_000) return back('expired');
    if (!code) return back('denied');
    if (!granted.includes('activity:read_all')) return back('missing_scope');

    try {
      const tok = await exchangeCode(code);
      let userId = await userForAthlete(db, tok.athlete.id);

      if (!userId) {
        const domain = Deno.env.get('SIGNIN_EMAIL_DOMAIN') ?? 'strava.gearlog.invalid';
        const name = [tok.athlete.firstname, tok.athlete.lastname].filter(Boolean).join(' ') || null;
        const { data: created, error } = await db.auth.admin.createUser({
          email: `strava-${tok.athlete.id}@${domain}`,
          email_confirm: true,
          user_metadata: { display_name: name, strava_athlete_id: tok.athlete.id, avatar_url: tok.athlete.profile ?? null },
        });
        if (error || !created.user) throw error ?? new Error('createUser returned no user');
        userId = created.user.id;
        await db.from('profiles').update({ display_name: name }).eq('user_id', userId);
      }

      await saveStravaConnection(db, userId, tok, granted.split(','));

      // The account's current email (placeholder, or the real one the user added later).
      const { data: u } = await db.auth.admin.getUserById(userId);
      const email = u.user?.email;
      if (!email) throw new Error('user has no email to sign in with');
      const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: 'magiclink', email });
      if (linkError) throw linkError;

      const back = new URL(isIos ? 'gearlog://auth/callback' : `${appOrigin}/auth/callback`);
      back.searchParams.set('token_hash', link.properties.hashed_token);
      back.searchParams.set('type', 'magiclink');
      if (!isIos) back.searchParams.set('next', st.redirect_to ?? '/');
      return Response.redirect(back.toString(), 302);
    } catch (e) {
      console.error('strava sign-in failed', e);
      return isIos ? failIos('error') : fail('error');
    }
  }

  return json({ error: 'not found' }, 404);
});
