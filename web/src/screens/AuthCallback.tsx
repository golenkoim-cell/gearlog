// /auth/callback — lands here after "Continue with Strava" (strava-auth function) and after email magic links.
// Exchanges the one-time token for a session, then goes to `next`.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.ts';

export function AuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token_hash = params.get('token_hash');
    const type = (params.get('type') ?? 'magiclink') as 'magiclink' | 'email';
    const next = params.get('next') ?? '/';
    if (!token_hash) {
      setError('Sign-in link is missing its token.');
      return;
    }
    supabase.auth.verifyOtp({ token_hash, type }).then(({ error }) => {
      if (error) setError(error.message);
      else navigate(next.startsWith('/') ? next : '/', { replace: true });
    });
  }, [params, navigate]);

  return (
    <main className="screen" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
      {error ? (
        <>
          <h1 className="h2">Couldn’t sign you in</h1>
          <p className="muted">{error}</p>
          <a className="link-accent" href="/welcome">Try again</a>
        </>
      ) : (
        <p className="muted" aria-live="polite">Signing you in…</p>
      )}
    </main>
  );
}
