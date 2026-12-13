// 01 Garage — reference implementation. Mockups: mockups/Main.dc.html (dark), MainLight.dc.html (light).
// Minimal rules this screen sets for the rest: one headline number per card, one status cue per row
// (words, coloured), no chrome that doesn't earn its place. Sync status lives in the eyebrow.
import { Link } from 'react-router-dom';
import { repo, useLoad } from '../data/index.ts';
import type { AttentionItemVM, BikeCardVM } from '../data/types.ts';
import { categoryIcon, Icon } from '../components/Icon.tsx';
import { BikeArt, ErrorState, HealthRing, IconTile, Loading, statusTextColor, TabBar } from '../components/ui.tsx';
import { km } from '../lib/format.ts';

export function Garage() {
  const { data, error, retry } = useLoad(() => repo.garage(), []);
  if (error && !data) return <ErrorState message={`Couldn’t load your garage: ${error.message}`} retry={retry} />;
  if (!data) return <Loading label="Loading garage" />;

  const day = new Date(data.today).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <>
      <main className="screen" style={{ gap: 22 }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <div className="eyebrow">
              {day} · {data.lastSyncLabel}
            </div>
            <h1 className="h1">Garage</h1>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Link to="/bike/new" className="icon-btn" aria-label="Add bike">
              <Icon name="plus" strokeWidth={2} />
            </Link>
            <Link to="/connect" aria-label="Profile and connections" className="icon-btn num" style={{ background: 'var(--accent)', color: 'var(--on-accent)', fontSize: 15 }}>
              IV
            </Link>
          </div>
        </header>

        <div
          style={{ display: 'flex', gap: 12, overflowX: 'auto', scrollSnapType: 'x mandatory', margin: '0 calc(var(--pad-x) * -1)', padding: '0 var(--pad-x)', scrollbarWidth: 'none' }}
        >
          {data.bikes.map((b) => (
            <BikeCard key={b.id} bike={b} />
          ))}
          {data.bikes.length === 0 && (
            <Link to="/bike/new" className="card" style={{ flex: '1 0 100%', padding: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="num" style={{ fontSize: 21 }}>Add your first bike</span>
              <span className="muted" style={{ fontSize: 13 }}>Its parts start ageing with every ride.</span>
            </Link>
          )}
        </div>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 className="h2">Up next</h2>
            <Link to="/service" className="link-accent">All service</Link>
          </div>
          {data.attention.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Nothing due. Ride on.</p>
          ) : (
            <div className="list" style={{ padding: '0 16px' }}>
              {data.attention.map((a) => (
                <UpNextRow key={a.componentId} item={a} />
              ))}
            </div>
          )}
        </section>

        <Link to="/parts-bin" className="nav-row">
          <Icon name="box" style={{ color: 'var(--muted)' }} />
          <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>Parts bin</span>
          <span className="muted" style={{ fontSize: 13 }}>{data.partsBinCount} on the shelf</span>
          <Icon name="chevron" size={16} strokeWidth={2} style={{ color: 'var(--chevron)' }} />
        </Link>
      </main>
      <TabBar />
    </>
  );
}

function BikeCard({ bike }: { bike: BikeCardVM }) {
  return (
    <Link
      to={`/bike/${bike.id}`}
      className="card"
      style={{ flex: '0 0 296px', scrollSnapAlign: 'start', borderRadius: 'var(--r-hero)', padding: 20, display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="num" style={{ fontSize: 21 }}>{bike.name}</div>
          <div className="muted" style={{ fontSize: 13 }}>{bike.typeLabel} · {km(bike.odometerKm)}</div>
        </div>
        <HealthRing value={bike.health} />
      </div>
      <BikeArt photoUrl={bike.photoUrl} />
      {bike.attentionCount > 0 && (
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--warn)' }}>
          {bike.attentionCount} {bike.attentionCount === 1 ? 'part needs' : 'parts need'} attention
        </span>
      )}
    </Link>
  );
}

function UpNextRow({ item }: { item: AttentionItemVM }) {
  return (
    <Link to={`/component/${item.componentId}`} className="row" style={{ height: 64, padding: 0 }}>
      <IconTile icon={categoryIcon[item.category]} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>{item.name}</div>
        <div className="muted" style={{ fontSize: 12 }}>{item.bikeName}</div>
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color: statusTextColor[item.status] }}>
        {item.badge}
      </span>
    </Link>
  );
}
