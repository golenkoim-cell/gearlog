// 03 Component detail. Mockup: mockups/Component.dc.html (chain, due soon).
// Gauge = the limiting clock; forecast card from the engine (docs/04 §3); wear checks; previous lives of this slot.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { RESET_CATEGORIES } from '@domain/service.ts';
import { repo, useAction, useLoad } from '../data/index.ts';
import type { ComponentVM, SnoozeChoice } from '../data/types.ts';
import { Icon } from '../components/Icon.tsx';
import { BottomBar, Dialog, ErrorState, Field, Gauge, Loading, SectionLabel, statusColor, statusWord, TopBar } from '../components/ui.tsx';
import { euroShort, fullDate, kmPlain, parseNumber, shortDay, shortDayComma } from '../lib/format.ts';

const unitWord = { distance: 'km', moving_time: 'h', calendar: 'days' } as const;

export function Component() {
  const { componentId = '' } = useParams();
  const { data, error, retry } = useLoad(() => repo.component(componentId), [componentId]);
  const [dialog, setDialog] = useState<'snooze' | 'reading' | null>(null);
  if (error && !data) return <ErrorState message={`Couldn’t load this part: ${error.message}`} retry={retry} />;
  if (!data) return <Loading label="Loading part" />;

  const back = data.bikeId ? `/bike/${data.bikeId}` : '/parts-bin';
  const resetType = RESET_CATEGORIES.has(data.category);
  return (
    <>
      <main className="screen screen--bar" style={{ gap: 12 }}>
        <TopBar
          back={back}
          backLabel={data.bikeName ? `Back to ${data.bikeName}` : 'Back to parts bin'}
          title={data.name}
          subtitle={[data.bikeName ?? 'Parts bin', data.model].filter(Boolean).join(' · ')}
        />

        <Gauge
          progress={data.progress}
          status={data.status}
          label={`${data.name}: ${kmPlain(data.used)} of ${kmPlain(data.limit)} ${unitWord[data.limiting]}, ${Math.round(data.progress * 100)}%, ${statusWord[data.status]}`}
        >
          <span className="num" style={{ fontSize: 40, letterSpacing: -1 }}>{kmPlain(data.used)}</span>
          <span className="muted" style={{ fontSize: 13 }}>of {kmPlain(data.limit)} {unitWord[data.limiting]}</span>
        </Gauge>

        <ForecastCard data={data} />

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {data.intervalLabel && <span className="chip chip--card">{data.intervalLabel}</span>}
          {data.installedOn && <span className="chip chip--card">Installed {fullDate(data.installedOn)}</span>}
          {data.priceCents != null && <span className="chip chip--card">{euroShort(data.priceCents)}</span>}
        </div>

        {data.checkUnit && <WearChecks data={data} onAdd={() => setDialog('reading')} />}

        {data.lives.length > 0 && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionLabel>History</SectionLabel>
            <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {data.lives.map((l, i) => (
                <li key={l.date} style={{ display: 'flex', gap: 12 }}>
                  <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 5 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 5, background: i === 0 ? 'var(--accent-ink)' : 'var(--chevron)' }} />
                    <span style={{ width: 2, flex: 1, background: 'var(--line)' }} />
                  </div>
                  <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', gap: 8, paddingBottom: 12 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>Replaced · {fullDate(l.date)}</span>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {l.odometerKm != null && `at ${kmPlain(l.odometerKm)} km · `}
                        {l.original ? 'original' : 'previous'} lasted {kmPlain(l.lastedKm)} km
                      </span>
                    </div>
                    {l.costCents != null && <span style={{ fontSize: 13, color: 'var(--text-2)' }}>{euroShort(l.costCents)}</span>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </main>

      <BottomBar>
        {data.onBike ? (
          <>
            <button type="button" className="btn-secondary" style={{ height: 52 }} aria-haspopup="dialog" onClick={() => setDialog('snooze')}>
              <Icon name="bell" size={18} strokeWidth={2} />
              {data.snooze ? 'Snoozed' : 'Snooze'}
            </button>
            <Link to={`/component/${data.id}/log`} className="btn-primary" style={{ flex: 1, height: 52, fontSize: 15 }}>
              {resetType ? 'Log service' : 'Log replacement'}
            </Link>
          </>
        ) : (
          <Link to="/parts-bin" className="btn-primary" style={{ flex: 1, height: 52, fontSize: 15 }}>Install from parts bin</Link>
        )}
      </BottomBar>

      {dialog === 'snooze' && <SnoozeDialog data={data} onClose={() => setDialog(null)} />}
      {dialog === 'reading' && <ReadingDialog data={data} onClose={() => setDialog(null)} />}
    </>
  );
}

function ForecastCard({ data }: { data: ComponentVM }) {
  const tone = data.status === 'overdue' ? 'danger' : data.status === 'due_soon' ? 'warn' : null;
  const usageClock = data.limiting !== 'calendar';
  let title: string;
  let detail: string;
  if (!data.onBike) {
    title = 'In the parts bin';
    detail = `${data.remainingLabel} · usage continues when it goes back on a bike`;
  } else if (data.status === 'overdue') {
    title = `Overdue · ${data.remainingLabel}`;
    detail = data.checkPastLine ? 'Last wear check is past the replace line' : 'Past its interval — service or replace it';
  } else {
    title = data.dueDate ? `Due around ${shortDayComma(data.dueDate)}` : 'No forecast yet';
    if (!data.dueDate) {
      detail = `${data.remainingLabel} · ride this bike and a date appears`;
      return <Card tone={tone} title={title} detail={detail} data={data} />;
    }
    detail = usageClock && data.paceKmPerWeek != null
      ? `${data.remainingLabel} at your recent ${kmPlain(data.paceKmPerWeek)} km/week on this bike`
      : `${data.remainingLabel} · counts days, ridden or not`;
  }
  return <Card tone={tone} title={title} detail={detail} data={data} />;
}

function Card({ tone, title, detail, data }: { tone: 'danger' | 'warn' | null; title: string; detail: string; data: ComponentVM }) {
  return (
    <section
      aria-label="Forecast"
      style={{
        borderRadius: 18, padding: '12px 14px', display: 'flex', gap: 12, alignItems: 'center',
        background: tone ? `var(--${tone}-tint)` : 'var(--surface)',
        border: tone ? `1px solid color-mix(in srgb, var(--${tone}) 25%, transparent)` : '1px solid transparent',
      }}
    >
      <Icon name="calendar" size={22} style={{ color: tone ? `var(--${tone})` : 'var(--muted)', flexShrink: 0 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: tone ? statusColor[data.status] : 'var(--text)' }}>{title}</span>
        <span style={{ fontSize: 12, color: 'var(--text-2)' }}>{detail}</span>
        {data.snooze && (
          <span className="muted" style={{ fontSize: 12 }}>
            Reminders snoozed {data.snooze.untilNextRide ? 'until your next ride' : `until ${shortDay(data.snooze.until!)}`}
          </span>
        )}
      </div>
    </section>
  );
}

function WearChecks({ data, onAdd }: { data: ComponentVM; onAdd: () => void }) {
  const recent = data.checks.slice(-4);
  const line = data.replaceAt ?? 1;
  // Chain stretch grows towards the line (line on top); thickness readings shrink towards it.
  const scale = data.checkUnit === '%' ? line : Math.max(line, ...recent.map((c) => c.value)) * 1.15;
  const linePx = Math.min(1, line / scale) * 50;
  return (
    <section className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Wear checks</h2>
        <button type="button" className="link-btn" onClick={onAdd} aria-haspopup="dialog">+ Add reading</button>
      </div>
      {recent.length === 0 ? (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>No readings yet. Replace at {line}{data.checkUnit === '%' ? '%' : ' mm'}.</p>
      ) : (
        <div style={{ position: 'relative', height: 52, display: 'flex', alignItems: 'flex-end', gap: 12, marginTop: 14 }}>
          <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: linePx + 18, borderTop: '1px dashed var(--danger)' }} />
          <span style={{ position: 'absolute', right: 0, bottom: linePx + 20, fontSize: 11, color: 'var(--danger)', fontWeight: 600 }}>
            replace at {line}{data.checkUnit === '%' ? '%' : ' mm'}
          </span>
          {recent.map((c, i) => {
            const last = i === recent.length - 1;
            const h = Math.max(4, Math.min(1, c.value / scale) * 50);
            const month = new Date(c.date).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
            return (
              <div key={c.id} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div style={{ width: '100%', height: h, borderRadius: 4, background: last ? (data.checkPastLine ? 'var(--danger)' : data.status === 'ok' ? 'var(--accent-ink)' : statusColor[data.status]) : 'var(--track-2)' }} />
                <span style={{ fontSize: 11, color: last ? 'var(--text)' : 'var(--muted)', fontWeight: last ? 600 : 400 }}>{month} · {c.value}</span>
              </div>
            );
          })}
        </div>
      )}
      {data.checkPastLine && <p className="error-text">Last reading is past the replace line — replace it.</p>}
    </section>
  );
}

function SnoozeDialog({ data, onClose }: { data: ComponentVM; onClose: () => void }) {
  const { run, pending, error } = useAction(async (choice: SnoozeChoice | null) => {
    await repo.snooze(data.id, choice);
    onClose();
  });
  const options: { id: SnoozeChoice; label: string }[] = [
    { id: '1w', label: '1 week' },
    { id: '2w', label: '2 weeks' },
    { id: 'next_ride', label: 'Until next ride' },
  ];
  return (
    <Dialog title={`Snooze ${data.name.toLowerCase()}`} onClose={onClose}>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>No reminders until then. It stays on the Service list.</p>
      {options.map((o) => (
        <button key={o.id} type="button" className="choice" disabled={pending} onClick={() => run(o.id)}>{o.label}</button>
      ))}
      {data.snooze && (
        <button type="button" className="choice" disabled={pending} onClick={() => run(null)} style={{ color: 'var(--danger)' }}>Stop snoozing</button>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
    </Dialog>
  );
}

function ReadingDialog({ data, onClose }: { data: ComponentVM; onClose: () => void }) {
  const [value, setValue] = useState('');
  const n = parseNumber(value);
  const { run, pending, error } = useAction(async () => {
    if (n == null) return;
    await repo.addWearCheck(data.id, n);
    onClose();
  });
  const unit = data.checkUnit === '%' ? '%' : 'mm';
  return (
    <Dialog title="Add reading" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field
          label={data.category === 'chain' ? 'Chain checker (%)' : `Thickness (${unit})`}
          inputMode="decimal"
          placeholder={data.category === 'chain' ? '0.5' : '2.0'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Replace at {data.replaceAt}{unit === '%' ? '%' : ' mm'}. Readings don’t change the km count.</p>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button type="submit" className="btn-primary" disabled={n == null || pending}>Save reading</button>
      </form>
    </Dialog>
  );
}
