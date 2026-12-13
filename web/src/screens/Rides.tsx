// 07 Rides & gear mapping. Mockup: mockups/Rides.dc.html.
// Inbox: rides without a bike, one tap assigns (bike_locked). Gear mapping: Strava gear → bike. This week's rides.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { invalidate, repo, useAction, useLoad } from '../data/index.ts';
import type { BikeRefVM, GearMappingVM, InboxRideVM, RidesVM } from '../data/types.ts';
import { Icon } from '../components/Icon.tsx';
import { Dialog, ErrorState, Field, Loading, SectionLabel, TabBar } from '../components/ui.tsx';
import { clock, dayOfMonth, duration, kmPlain, parseNumber, relativeDay, weekdayShort } from '../lib/format.ts';

const sourceLabel = { strava: 'Strava', garmin: 'Garmin', manual: 'Manual' } as const;

export function Rides() {
  const { data, error, retry } = useLoad(() => repo.rides(), []);
  const [params, setParams] = useSearchParams();
  const [editGear, setEditGear] = useState(false);
  const manual = params.get('manual') === '1';
  const setManual = (on: boolean) => setParams(on ? { manual: '1' } : {}, { replace: true });
  if (error && !data) return <ErrorState message={`Couldn’t load rides: ${error.message}`} retry={retry} />;
  if (!data) return <Loading label="Loading rides" />;

  return (
    <>
      <main className="screen" style={{ gap: 14, paddingTop: 'calc(var(--safe-top) + 26px)' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="eyebrow" aria-live="polite">{data.lastSyncLabel}</span>
            <h1 className="h1">Rides</h1>
          </div>
          <button type="button" className="icon-btn" aria-label="Sync now" onClick={invalidate}>
            <Icon name="sync" strokeWidth={2} />
          </button>
        </header>

        {data.inbox.map((r) => <InboxCard key={r.id} ride={r} bikes={data.bikes} today={data.today} />)}

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <SectionLabel>Gear mapping</SectionLabel>
            <button type="button" className="link-btn" onClick={() => setEditGear((e) => !e)} aria-pressed={editGear}>{editGear ? 'Done' : 'Edit'}</button>
          </div>
          {data.gear.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Connect Strava to map your gear to bikes.</p>
          ) : (
            <div className="list">
              {data.gear.map((g) => <GearRow key={g.gearId} gear={g} bikes={data.bikes} editing={editGear} />)}
            </div>
          )}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <SectionLabel>This week</SectionLabel>
            <button type="button" className="link-btn" onClick={() => setManual(true)} aria-haspopup="dialog">+ Log a ride</button>
          </div>
          <Week data={data} />
        </section>
      </main>
      <TabBar />
      {manual && <ManualRideDialog bikes={data.bikes} today={data.today} onClose={() => setManual(false)} />}
    </>
  );
}

function InboxCard({ ride, bikes, today }: { ride: InboxRideVM; bikes: BikeRefVM[]; today: string }) {
  const assign = useAction((bikeId: string) => repo.assignRide(ride.id, bikeId));
  return (
    <section
      aria-label={`Unassigned ride: ${ride.name}`}
      className="card"
      style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, border: '1px solid color-mix(in srgb, var(--warn) 35%, transparent)' }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--warn)', letterSpacing: 0.6, textTransform: 'uppercase' }}>Which bike was this?</span>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{ride.name}</span>
        <span className="muted" style={{ fontSize: 12 }}>
          {sourceLabel[ride.source]} · {relativeDay(ride.startedAt, today)} {clock(ride.startedAt)} · {kmPlain(ride.distanceKm)} km · {duration(ride.movingSeconds)} · no gear set
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(4, bikes.length)}, minmax(0, 1fr))`, gap: 6 }}>
        {bikes.map((b) => {
          const suggested = b.id === ride.suggestedBikeId;
          return (
            <button
              key={b.id}
              type="button"
              disabled={assign.pending}
              onClick={() => assign.run(b.id)}
              aria-label={`${b.name}${suggested ? ' (likely)' : ''}`}
              className="ellipsis"
              style={{
                height: 44, borderRadius: 12, border: 'none', padding: '0 6px', fontSize: 13,
                fontWeight: suggested ? 700 : 600,
                background: suggested ? 'var(--accent)' : 'var(--surface-2)',
                color: suggested ? 'var(--on-accent)' : 'var(--text)',
              }}
            >
              {b.shortName}
            </button>
          );
        })}
      </div>
      {assign.error && <p className="error-text" role="alert">{assign.error}</p>}
    </section>
  );
}

function GearRow({ gear, bikes, editing }: { gear: GearMappingVM; bikes: BikeRefVM[]; editing: boolean }) {
  const save = useAction((value: string) =>
    repo.setGearMapping(gear.gearId, { bikeId: value || null, indoor: gear.indoor }),
  );
  const target = gear.bikeName
    ? gear.indoor
      ? `${bikes.find((b) => b.id === gear.bikeId)?.shortName ?? gear.bikeName} · drivetrain only`
      : gear.bikeName
    : 'Not mapped';
  return (
    <div className="row" style={{ minHeight: 46, gap: 10, fontSize: 14 }}>
      <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: gear.indoor ? 'var(--text)' : 'var(--strava)', flexShrink: 0 }} />
      <span className="ellipsis" style={{ color: 'var(--text-2)', flex: 1 }}>{gear.gearName}</span>
      <Icon name="arrow" size={16} strokeWidth={2} style={{ color: 'var(--chevron)', flexShrink: 0 }} />
      {editing ? (
        <select
          className="input"
          aria-label={`Bike for ${gear.gearName}`}
          value={gear.bikeId ?? ''}
          disabled={save.pending}
          onChange={(e) => save.run(e.target.value)}
          style={{ flex: 1, height: 40, fontSize: 14, minWidth: 0 }}
        >
          <option value="">Not a bike</option>
          {bikes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      ) : (
        <span className="ellipsis" style={{ fontWeight: 600, flex: 1, textAlign: 'right', color: gear.bikeName ? 'var(--text)' : 'var(--muted)' }}>{target}</span>
      )}
    </div>
  );
}

function Week({ data }: { data: RidesVM }) {
  if (data.week.length === 0) return <p className="muted" style={{ margin: 0 }}>No rides in the last 7 days.</p>;
  return (
    <div className="list">
      {data.week.map((r) => (
        <div key={r.id} className="row" style={{ minHeight: 60 }}>
          <div style={{ width: 40, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>{weekdayShort(r.startedAt)}</span>
            <span className="num" style={{ fontSize: 17 }}>{dayOfMonth(r.startedAt)}</span>
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="ellipsis" style={{ fontSize: 15, fontWeight: 600 }}>{r.name}</span>
            <span className="muted" style={{ fontSize: 12 }}>
              {r.bikeName} · {r.suspensionHours > 0 ? `${duration(r.suspensionHours * 3600)} on suspension` : `aged ${r.partsAged} ${r.partsAged === 1 ? 'part' : 'parts'}`}
            </span>
          </div>
          <span className="num" style={{ fontSize: 15 }}>{kmPlain(r.distanceKm)} km</span>
        </div>
      ))}
    </div>
  );
}

function ManualRideDialog({ bikes, today, onClose }: { bikes: BikeRefVM[]; today: string; onClose: () => void }) {
  const [bikeId, setBikeId] = useState(bikes[0]?.id ?? '');
  const [date, setDate] = useState(today.slice(0, 10));
  const [kmText, setKm] = useState('');
  const [minutes, setMinutes] = useState('');
  const [name, setName] = useState('');
  const km = parseNumber(kmText);
  const mins = parseNumber(minutes) ?? 0;
  const save = useAction(async () => {
    if (km == null || !bikeId) return;
    await repo.addManualRide({ bikeId, date, distanceKm: km, movingMinutes: mins, name: name.trim() });
    onClose();
  });
  return (
    <Dialog title="Log a ride" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save.run(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="field">
          <label htmlFor="ride-bike">Bike</label>
          <select id="ride-bike" className="input" value={bikeId} onChange={(e) => setBikeId(e.target.value)}>
            {bikes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Field label="Date" type="date" value={date} max={today.slice(0, 10)} onChange={(e) => setDate(e.target.value)} />
          <Field label="Distance (km)" inputMode="decimal" placeholder="42" value={kmText} onChange={(e) => setKm(e.target.value)} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Field label="Moving time (min)" inputMode="numeric" placeholder="95" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          <Field label="Name" placeholder="Ride" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Moving time ages suspension parts; distance ages the rest.</p>
        {save.error && <p className="error-text" role="alert">{save.error}</p>}
        <button type="submit" className="btn-primary" disabled={km == null || !bikeId || save.pending}>Save ride</button>
      </form>
    </Dialog>
  );
}
