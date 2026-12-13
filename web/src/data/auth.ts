// Sign-in for the Welcome screen. Live: Supabase Auth (Strava via the strava-auth function, Apple, email magic link).
// Demo: no accounts — every button just continues into onboarding.
import { useEffect, useState } from 'react';
import { isDemo } from './index.ts';
import { signInWithApple, signInWithEmail, signInWithStrava, supabase } from '../lib/supabase.ts';

export type SignInResult = 'redirecting' | 'email_sent' | 'signed_in';

export const auth = {
  async strava(): Promise<SignInResult> {
    if (isDemo) return 'signed_in';
    signInWithStrava('/connect?onboarding=1');
    return 'redirecting';
  },
  async apple(): Promise<SignInResult> {
    if (isDemo) return 'signed_in';
    const { error } = await signInWithApple();
    if (error) throw error;
    return 'redirecting';
  },
  async email(address: string): Promise<SignInResult> {
    if (isDemo) return 'signed_in';
    const { error } = await signInWithEmail(address, '/connect?onboarding=1');
    if (error) throw error;
    return 'email_sent';
  },
};

/** Live mode: null while checking, then whether a session exists. Demo mode: always signed in. */
export function useSignedIn(): boolean | null {
  const [state, setState] = useState<boolean | null>(isDemo ? true : null);
  useEffect(() => {
    if (isDemo) return;
    supabase.auth.getSession().then(({ data }) => setState(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setState(!!session));
    return () => data.subscription.unsubscribe();
  }, []);
  return state;
}
