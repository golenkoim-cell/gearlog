// 02 Bike detail. Mockup: mockups/Bike.dc.html.
// One status cue per row: the % in status colour (usage stays muted). Cost per day links to 11.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { repo, useLoad } from '../data/index.ts';
import type { BikeDetailVM, PartRowVM } from '../data/types.ts';
import { categoryIcon, Icon } from '../components/Icon.tsx';
import { BikeArt, BottomBar, Dialog, ErrorState, IconTile, Loading, SectionLabel, Segmented, statusColor, statusWord, TopBar } from '../components/ui.tsx';
import { euro, euroShort, fullDate, hours, kmPlain, monthYear } from '../lib/format.ts';

type Tab = 'components' | 'history' | 'specs';

export function Bike() {
  const { bikeId = '' } = useParams();
  const [tab, setTab] = useState<Tab>('components');
  const [menu, setMenu] = useState(false);
  const { data, error, retry } = useLoad(() => repo.bike(bikeId), [bikeId]);
  if (error && !data) return <ErrorState message={`Couldn’t load this bike: ${error.message}`} retry={retry} />;
  if (!data) return <Loading label="Loading bike" />;

  const firstPart = data.groups[0]?.parts[0];
  return (
    <>
      <main className="screen screen--bar" style={{ gap: 14 }}>
        <TopBar
          back="/"
          backLabel="Back to garage"
          right={
            <button type="button" className="icon-btn" aria-label="More options" aria-haspopup="dialog" onClick={() => setMenu(true)}>
              <Icon name="more" />
            </button>
          }
        />
        <div style={{ marginTop: -6 }}>
          <BikeArt width={270} photoUrl={data.photoUrl} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <h1 className="num" style={{ margin: 0, fontSize: 30, letterSpacing: -0.5 }}>{data.name}</h1>
            <span className="muted" style={{ fontSize: 13 }}>{data.typeLabel} · in use since {monthYear(data.inUseSince)}</span>
          </div>
          {data.stravaGearName && (
            <span className="chip" style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--strava)' }} />
              Strava · {data.stravaGearName}
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          <div className="tile"><span className="num">{kmPlain(data.odometerKm)}</span><span>km ridden</span></div>
          <div className="tile"><span className="num">{hours(data.movingHours)}</span><span>moving time</span></div>
          <Link to={`/bike/${data.id}/cost`} className="tile" style={{ border: '1px solid color-mix(in srgb, var(--accent-ink) 40%, transparent)', padding: 11 }}>
            <span className="num" style={{ color: 'var(--accent-ink)' }}>{data.perDayCents == null ? '—' : euro(data.perDayCents)}</span>
            <span>per day ›</span>
          </Link>
        </div>

        <Segmented<Tab>
          kind="tab"
          label="Bike sections"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'components', label: 'Components' },
            { id: 'history', label: 'History' },
            { id: 'specs', label: 'Specs' },
          ]}
        />

        <div role="tabpanel" aria-label={tab} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {tab === 'components' && <Components data={data} />}
          {tab === 'history' && <History data={data} />}
          {tab === 'specs' && <Specs data={data} />}
        </div>
      </main>
      <BottomBar>
        <Link to={`/bike/${data.id}/component/new`} className="btn-secondary" style={{ height: 52 }}>
          <Icon name="plus" size={18} strokeWidth={2} />
          Part
        </Link>
        {firstPart ? (
          <Link to={`/component/${pickForService(data)}/log`} className="btn-primary" style={{ flex: 1, height: 52, fontSize: 15 }}>
            <Icon name="wrench" size={18} strokeWidth={2} />
            Log service
          </Link>
        ) : (
          <button type="button" className="btn-primary" disabled style={{ flex: 1, height: 52, fontSize: 15 }}>Log service</button>
        )}
      </BottomBar>
      {menu && (
        <Dialog title={data.name} onClose={() => setMenu(false)}>
          <Link to={`/bike/${data.id}/cost`} className="choice"><Icon name="insights" />Cost of ownership</Link>
          <Link to={`/bike/${data.id}/component/new`} className="choice"><Icon name="plus" />Add a part</Link>
          <Link to="/parts-bin" className="choice"><Icon name="box" />Parts bin</Link>
          <Link to="/rides" className="choice"><Icon name="rides" />Strava gear mapping</Link>
        </Dialog>
      )}
    </>
  );
}

/** "Log service" from the bike opens on the part that needs it most. */
function pickForService(data: BikeDetailVM): string {
  const all = data.groups.flatMap((g) => g.parts);
  return [...all].sort((a, b) => b.progress - a.progress)[0].id;
}

function Components({ data }: { data: BikeDetailVM }) {
  if (data.groups.length === 0) {
    return (
      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>No parts tracked yet</span>
        <span className="muted" style={{ fontSize: 13 }}>Add the chain, tyres and pads — they’ll start ageing with every ride.</span>
      </div>
    );
  }
  return (
    <>
      {data.groups.map((g) => (
        <section key={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>{g.label}</SectionLabel>
          <div className="list">
            {g.parts.map((p) => (
              <PartRow key={p.id} part={p} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function PartRow({ part }: { part: PartRowVM }) {
  return (
    <Link to={`/component/${part.id}`} className="row" aria-label={`${part.name}, ${part.usageLabel}, ${Math.round(part.progress * 100)}%, ${statusWord[part.status]}`}>
      <IconTile icon={categoryIcon[part.category]} status={part.status} size={36} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{part.name}</span>
        <span className="muted" style={{ fontSize: 12 }}>{part.usageLabel}</span>
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color: statusColor[part.status] }}>{Math.round(part.progress * 100)}%</span>
      <Icon name="chevron" size={16} strokeWidth={2} style={{ color: 'var(--chevron)' }} />
    </Link>
  );
}

function History({ data }: { data: BikeDetailVM }) {
  if (data.history.length === 0) return <p className="muted" style={{ margin: 0 }}>No service logged yet.</p>;
  return (
    <div className="list">
      {data.history.map((h) => (
        <div key={h.id} className="row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{h.title}</div>
            <div className="muted" style={{ fontSize: 12 }}>{[fullDate(h.date), h.detail].filter(Boolean).join(' · ')}</div>
          </div>
          {h.costCents != null && <span style={{ fontSize: 13, color: 'var(--text-2)' }}>{euroShort(h.costCents)}</span>}
        </div>
      ))}
    </div>
  );
}

function Specs({ data }: { data: BikeDetailVM }) {
  const parts = data.groups.flatMap((g) => g.parts);
  return (
    <>
      <section className="card" style={{ padding: 16 }}>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: data.specs ? 'var(--text)' : 'var(--muted)' }}>{data.specs || 'No notes yet.'}</p>
      </section>
      {parts.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>Parts on the bike</SectionLabel>
          <div className="list">
            {parts.map((p) => (
              <Link key={p.id} to={`/component/${p.id}`} className="row">
                <span style={{ flex: 1, fontSize: 15 }}>{p.name}</span>
                <Icon name="chevron" size={16} strokeWidth={2} style={{ color: 'var(--chevron)' }} />
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
