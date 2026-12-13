import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? 'public-anon-key';

export const supabase = createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Ask the backend to recompute one bike after an edit (log service, assign ride, add cost…). */
export async function recompute(bikeId: string) {
  const { error } = await supabase.functions.invoke('recompute', { body: { bikeId } });
  if (error) throw error;
}

/** Start Strava OAuth: the backend returns the authorize URL with a one-time state. */
export async function connectStrava() {
  const { data, error } = await supabase.functions.invoke('strava-oauth/start', { method: 'POST' });
  if (error) throw error;
  window.location.href = data.url;
}

/** Sign in (or sign up) with Strava — full-page redirect through the strava-auth function. */
export function signInWithStrava(next = '/') {
  window.location.href = `${url}/functions/v1/strava-auth/start?next=${encodeURIComponent(next)}`;
}

/** Sign in with Apple (enable the Apple provider in Supabase Auth; needs an Apple Services ID). */
export function signInWithApple() {
  return supabase.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: `${window.location.origin}/` } });
}

/** Email magic link. The email template should link to /auth/callback?token_hash={{ .TokenHash }}&type=email */
export function signInWithEmail(email: string) {
  return supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
}

/**
 * Strava accounts start with a placeholder email. Adding a real one (confirmation mail) or linking Apple
 * gives a second way in if Strava is ever disconnected.
 */
export function addRealEmail(email: string) {
  return supabase.auth.updateUser({ email });
}
export function linkApple() {
  return supabase.auth.linkIdentity({ provider: 'apple' });
}
