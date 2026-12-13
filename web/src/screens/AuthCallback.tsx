// /auth/callback — lands here after "Continue with Strava" (strava-auth function) and after email magic links.
// Three link shapes reach it:
//   ?token_hash=…&type=…  Strava sign-in (and custom email templates) → verifyOtp
//   ?code=…               PKCE email link → exchangeCodeForSession
//   #access_token=…       Supabase's default email template (implicit flow) → supabase-js reads the hash itself
// Errors arrive as ?error_description=… or #error_description=… (e.g. an expired link).
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.ts';

export function AuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const next = params.get('next') ?? '/';
    const done = () => navigate(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
    const fail = (message: string) => setError(message);

    const linkError = params.get('error_description') ?? hash.get('error_description');
    if (linkError) return fail(linkError.replace(/\+/g, ' '));

    const token_hash = params.get('token_hash');
    const code = params.get('code');
    if (token_hash) {
      const type = (params.get('type') ?? 'magiclink') as 'magiclink' | 'email';
      supabase.auth.verifyOtp({ token_hash, type }).then(({ error }) => (error ? fail(error.message) : done()));
      return;
    }
    if (code) {
      supabase.auth.exchangeCodeForSession(code).then(({ error }) => (error ? fail(error.message) : done()));
      return;
    }

    // Default email link: the session comes in the URL hash and supabase-js picks it up on load.
    let settled = false;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session && !settled) {
        settled = true;
        done();
      }
    });
    supabase.auth.getSession().then(({ data: s }) => {
      if (s.session && !settled) {
        settled = true;
        done();
      }
    });
    const timer = setTimeout(() => {
      if (!settled) fail('This sign-in link is missing its token or has already been used.');
    }, 6000);
    return () => {
      clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, [params, navigate]);

  return (
    <main className="screen" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
      {error ? (
        <>
          <h1 className="h2">Couldn’t sign you in</h1>
          <p className="muted" role="alert">{error}</p>
          <a className="link-accent" href="/welcome">Try again</a>
        </>
      ) : (
        <p className="muted" aria-live="polite">Signing you in…</p>
      )}
    </main>
  );
}
