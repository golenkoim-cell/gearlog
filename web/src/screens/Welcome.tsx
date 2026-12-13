// 00 Welcome & sign in. Mockup: mockups/Welcome.dc.html.
// Strava creates the account on first use (strava-auth function); Apple and email magic link are the other ways in.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { auth } from '../data/auth.ts';
import type { SignInResult } from '../data/auth.ts';
import { useAction } from '../data/index.ts';
import { Icon } from '../components/Icon.tsx';
import { BikeArt, Field } from '../components/ui.tsx';

export function Welcome() {
  const navigate = useNavigate();
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const go = useAction(async (how: () => Promise<SignInResult>) => {
    const r = await how();
    if (r === 'signed_in') navigate('/connect?onboarding=1');
    if (r === 'email_sent') setSent(true);
  });

  return (
    <main className="screen screen--plain" style={{ padding: 'calc(var(--safe-top) + 72px) 24px calc(var(--safe-bottom) + 32px)', gap: 0 }}>
      <BikeArt width={300} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 48 }}>
        <h1 className="num" style={{ margin: 0, fontSize: 38, letterSpacing: -0.8, lineHeight: 1.05 }}>Every part,<br />on the right clock.</h1>
        <p className="muted" style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>
          Your rides age your chain, tyres and sealant automatically. Know what to service before it fails — and what your bike really costs.
        </p>
      </div>
      <div style={{ marginTop: 'auto', paddingTop: 32, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button type="button" className="btn" disabled={go.pending} onClick={() => go.run(auth.strava)} style={{ background: 'var(--strava)', color: 'var(--on-accent)' }}>
          <Icon name="strava" size={18} />Continue with Strava
        </button>
        <button type="button" className="btn" disabled={go.pending} onClick={() => go.run(auth.apple)} style={{ background: 'var(--text)', color: 'var(--bg)' }}>
          <Icon name="apple" size={18} />Continue with Apple
        </button>
        {emailOpen ? (
          sent ? (
            <p role="status" style={{ margin: 0, textAlign: 'center', fontSize: 15, fontWeight: 600 }}>Check your inbox — the link signs you in.</p>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); go.run(() => auth.email(email.trim())); }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
              <button type="submit" className="btn" disabled={go.pending || !email.includes('@')} style={{ background: 'transparent', border: '1px solid var(--track)', color: 'var(--text)' }}>Send sign-in link</button>
            </form>
          )
        ) : (
          <button type="button" className="btn" onClick={() => setEmailOpen(true)} style={{ background: 'transparent', border: '1px solid var(--track)', color: 'var(--text)', fontWeight: 600 }}>
            Continue with email
          </button>
        )}
        {go.error && <p className="error-text" role="alert" style={{ textAlign: 'center' }}>{go.error}</p>}
        <p style={{ margin: '6px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--dim)', textAlign: 'center' }}>
          Strava sign-in reads your rides and bikes — nothing is ever posted. You can add email or Apple later to keep access if you disconnect Strava.
        </p>
      </div>
    </main>
  );
}
