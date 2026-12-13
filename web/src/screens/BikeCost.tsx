// 11 Cost per day & per km — reference implementation. Mockup: mockups/BikeCost.dc.html.
// Rules: docs/05-cost-logic.md. All numbers come from the engine (costOfOwnership / costYearAgo / costSeries).
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { repo, useLoad } from '../data/index.ts';
import type { CostMode, CostPoint } from '@domain/cost.ts';
import { BackButton } from '../components/ui.tsx';
import { Icon } from '../components/Icon.tsx';
import { euro, euro0, kmPlain } from '../lib/format.ts';

const MODES: { id: CostMode; label: string }[] = [
  { id: 'all', label: 'All costs' },
  { id: 'bike_and_upgrades', label: 'Bike + upgrades only' },
];

/** Playful equivalent for the per-day number. Keep the list short and local (prices in Germany, 2026). */
function funLine(perDayCents: number) {
  if (perDayCents < 400) return 'about a coffee a day';
  if (perDayCents < 800) return 'about two cappuccinos a day';
  if (perDayCents < 1400) return 'about one lunch a day';
  return 'a nice dinner out, every day';
}

export function BikeCost() {
  const { bikeId = '' } = useParams();
  const [mode, setMode] = useState<CostMode>('all');
  const { data, error } = useLoad(() => repo.bikeCost(bikeId), [bikeId]);
  if (error) return <main className="screen">Couldn’t load costs: {error.message}</main>;
  if (!data) return <main className="screen" aria-busy="true" />;

  const c = data.current[mode];
  const ago = data.yearAgo[mode];
  const b = c.breakdown;

  return (
    <main className="screen" style={{ gap: 13, paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <BackButton to={`/bike/${bikeId}`} label={`Back to ${data.bikeName}`} />
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Cost of ownership</h1>
          <div className="muted" style={{ fontSize: 12 }}>{data.bikeName}</div>
        </div>
        <button className="icon-btn" aria-label="Share">
          <Icon name="share" strokeWidth={2} />
        </button>
      </header>

      <section style={{ background: 'var(--accent)', color: 'var(--on-accent)', borderRadius: 24, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          <Big value={euro(c.perDayCents)} label="per day" />
          <div style={{ borderLeft: '1px solid rgba(11,12,14,0.2)', paddingLeft: 14 }}>
            <Big value={c.perKmCents == null ? '—' : euro(c.perKmCents)} label="per km" />
          </div>
        </div>
        <div style={{ fontSize: 13, lineHeight: 1.35 }}>
          <div style={{ fontWeight: 700 }}>
            Day {c.daysOwned} · {kmPlain(c.kmRidden)} km · {funLine(c.perDayCents)}
          </div>
          {ago && (
            <div>
              A year ago: {euro(ago.perDayCents)} per day · {ago.perKmCents == null ? '—' : euro(ago.perKmCents)} per km
            </div>
          )}
        </div>
      </section>

      <div role="radiogroup" aria-label="Which costs to include" className="segmented">
        {MODES.map((m) => (
          <button key={m.id} role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)}>
            {m.label}
          </button>
        ))}
      </div>

      <section className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>Total invested</span>
          <span className="num" style={{ fontSize: 20 }}>{euro0(c.totalCents)}</span>
        </div>
        <div role="img" aria-label={`Purchase ${euro0(b.purchaseCents)}, upgrades ${euro0(b.upgradesCents)}, service ${euro0(b.wearAndServiceCents)}`} style={{ display: 'flex', gap: 3, height: 12 }}>
          <span style={{ flex: b.purchaseCents, borderRadius: 4, background: 'var(--text)' }} />
          <span style={{ flex: b.upgradesCents, borderRadius: 4, background: 'var(--accent-ink)' }} />
          {b.wearAndServiceCents > 0 && <span style={{ flex: b.wearAndServiceCents, borderRadius: 4, background: 'var(--warn)' }} />}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8, fontSize: 12 }}>
          <Legend color="var(--text)" label="Purchase" value={euro0(b.purchaseCents)} />
          <Legend color="var(--accent-ink)" label="Upgrades" value={euro0(b.upgradesCents)} />
          <Legend color="var(--warn)" label="Service" value={mode === 'all' ? euro0(b.wearAndServiceCents) : 'not counted'} />
        </div>
      </section>

      <section className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>Cost per km over time</span>
          <span className="muted" style={{ fontSize: 12 }}>falls every ride</span>
        </div>
        <SeriesChart points={data.series} />
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="section-label">Biggest costs</span>
        <div className="list" style={{ borderRadius: 18, padding: '0 14px' }}>
          {data.biggest.map((e) => (
            <div key={e.id} className="row">
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{e.kind === 'purchase' ? 'Bought new' : e.label}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {e.kind === 'upgrade' ? 'Upgrade · ' : ''}
                  {new Date(e.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
                </div>
              </div>
              <span style={{ fontSize: 15, fontWeight: 700 }}>{euro0(e.amountCents)}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function Big({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="num" style={{ fontSize: 40, letterSpacing: -1, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div>
      <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: color }} />
        {label}
      </div>
      <div style={{ fontWeight: 700, fontSize: 14 }}>{value}</div>
    </div>
  );
}

/** Minimal SVG line chart — replace with a chart lib only if a screen needs axes/tooltips. */
function SeriesChart({ points }: { points: CostPoint[] }) {
  const values = points.map((p) => p.perKmCents ?? 0);
  if (values.length < 2) return <p className="muted" style={{ margin: 0 }}>Ride 500 km to see the trend.</p>;
  const W = 330, H = 96, top = 8, bottom = 88;
  const max = Math.max(...values);
  const x = (i: number) => (i / (values.length - 1)) * (W - 4);
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const first = points[0];
  const last = points.at(-1)!;
  const label = (p: CostPoint) =>
    `${new Date(p.date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })} · ${euro(p.perKmCents ?? 0)}`;
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Cost per km fell from ${label(first)} to ${euro(last.perKmCents ?? 0)} now`}>
        <path d={`M0 ${bottom}H${W}`} stroke="var(--line)" />
        <path d={d} stroke="var(--accent-ink)" strokeWidth="3" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r="4" fill="var(--accent-ink)" />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--dim)' }}>
        <span>{label(first)}</span>
        <span style={{ color: 'var(--text)', fontWeight: 600 }}>Now · {euro(last.perKmCents ?? 0)}</span>
      </div>
    </>
  );
}
