// 06 Connect Strava & Garmin. Mockup: mockups/Connect.dc.html. Step 2 of onboarding; also opened from the Garage avatar.
// Garmin direct sync is v2 — shown as "coming soon".
import { Link, useSearchParams } from 'react-router-dom';
import { repo, useAction, useLoad } from '../data/index.ts';
import type { Settings } from '../data/types.ts';
import { Icon } from '../components/Icon.tsx';
import { BottomBar, ErrorState, Loading, SectionLabel, ToggleRow, TopBar } from '../components/ui.tsx';

export function Connect() {
  const [params] = useSearchParams();
  const onboarding = params.get('onboarding') === '1';
  const { data, error, retry } = useLoad(() => repo.connect(), []);
  const connect = useAction(() => repo.connectStrava());
  const save = useAction((patch: Partial<Settings>) => repo.updateSettings(patch));
  if (error && !data) return <ErrorState message={error.message} retry={retry} />;
  if (!data) return <Loading label="Loading connections" />;
  const s = data.settings;

  return (
    <>
      <main className="screen screen--bar" style={{ gap: 20, paddingTop: 'calc(var(--safe-top) + 22px)' }}>
        {onboarding ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 44 }}>
            <div role="progressbar" aria-label="Setup" aria-valuemin={1} aria-valuemax={3} aria-valuenow={2} aria-valuetext="Step 2 of 3" style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {[0, 1, 2].map((i) => <span key={i} style={{ height: 4, borderRadius: 2, background: i < 2 ? 'var(--accent-ink)' : 'var(--track)' }} />)}
            </div>
            <Link to="/" className="text-btn" style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>Skip</Link>
          </div>
        ) : (
          <TopBar back="/" backLabel="Back to garage" />
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h1 className="num" style={{ margin: 0, fontSize: 32, letterSpacing: -0.6, lineHeight: 1.1 }}>Connect your rides</h1>
          <p className="muted" style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>
            Every ride ages your parts automatically — distance, moving time and the bike you rode. Read-only, nothing is ever posted.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="card" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12, border: data.strava.connected ? '1px solid color-mix(in srgb, var(--accent-ink) 35%, transparent)' : '1px solid transparent' }}>
            <span aria-hidden="true" className="num" style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--strava)', color: 'var(--on-strava)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>S</span>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>Strava</span>
              <span className="muted" style={{ fontSize: 12 }}>
                {data.strava.connected ? `${data.strava.bikesFound} bikes found · ${data.strava.ridesImported.toLocaleString('en-GB')} rides imported` : 'Rides and bikes, read-only'}
              </span>
            </div>
            {data.strava.connected ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, color: 'var(--accent-ink)' }}>
                <Icon name="check" size={16} strokeWidth={2.6} />Connected
              </span>
            ) : (
              <button type="button" className="btn-small btn-small--accent" disabled={connect.pending} onClick={() => connect.run()}>Connect</button>
            )}
          </div>
          <div className="card" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span aria-hidden="true" className="num" style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--text)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>G</span>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>Garmin Connect</span>
              <span className="muted" style={{ fontSize: 12 }}>Garmin rides already reach you through Strava</span>
            </div>
            <span className="chip">Coming soon</span>
          </div>
          {connect.error && <p className="error-text" role="alert">{connect.error}</p>}
          <Link to="/rides?manual=1" style={{ alignSelf: 'flex-start', padding: '12px 0', color: 'var(--text-2)', fontSize: 14, fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>
            No tracker? Log kilometres manually
          </Link>
        </div>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>How rides count</SectionLabel>
          <div className="list">
            <ToggleRow title="Match bikes by Strava gear" subtitle="Rides land on the right bike by themselves" checked={s.matchByGear} onChange={(v) => save.run({ matchByGear: v })} disabled={save.pending} />
            <ToggleRow title="Indoor rides wear drivetrain only" subtitle="Trainer km skip tyres and sealant" checked={s.indoorDrivetrainOnly} onChange={(v) => save.run({ indoorDrivetrainOnly: v })} disabled={save.pending} />
            <ToggleRow title="Backfill past rides" subtitle="Age parts from their install date" checked={s.backfill} onChange={(v) => save.run({ backfill: v })} disabled={save.pending} />
          </div>
          {save.error && <p className="error-text" role="alert">{save.error}</p>}
        </section>
      </main>
      <BottomBar>
        <Link to="/rides" className="btn-primary" style={{ flex: 1 }}>{onboarding ? 'Continue · map your bikes' : 'Rides & gear mapping'}</Link>
      </BottomBar>
    </>
  );
}
