// 12 Parts bin. Mockup: mockups/PartsBin.dc.html.
// Install → bike picker → install_from_bin (usage continues; an unbooked spare's price is booked on that bike).
import { useState } from 'react';
import { TEMPLATES } from '@domain/starter-sets.ts';
import { repo, useAction, useLoad } from '../data/index.ts';
import type { BikeRefVM, PartsBinVM, ShelfPartVM } from '../data/types.ts';
import { Icon } from '../components/Icon.tsx';
import { Dialog, ErrorState, Field, Loading, SectionLabel, TopBar } from '../components/ui.tsx';
import { euroShort, kmPlain, monthYear, parseCents } from '../lib/format.ts';

export function PartsBin() {
  const { data, error, retry } = useLoad(() => repo.partsBin(), []);
  const [installing, setInstalling] = useState<ShelfPartVM | null>(null);
  const [adding, setAdding] = useState(false);
  if (error && !data) return <ErrorState message={`Couldn’t load the parts bin: ${error.message}`} retry={retry} />;
  if (!data) return <Loading label="Loading parts bin" />;

  return (
    <>
      <main className="screen screen--plain" style={{ gap: 20 }}>
        <TopBar
          back="/"
          backLabel="Back to garage"
          right={
            <button type="button" className="icon-btn" aria-label="Add spare part" aria-haspopup="dialog" onClick={() => setAdding(true)}>
              <Icon name="plus" strokeWidth={2} />
            </button>
          }
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h1 className="h1">Parts bin</h1>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>
            Removed parts keep their kilometres. Put one back on any bike and it picks up where it left off.
          </p>
        </div>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>On the shelf</SectionLabel>
          {data.shelf.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>Empty. Parts you swap out with “Parts bin” land here.</p>
          ) : (
            <div className="list" style={{ borderRadius: 20, padding: '0 16px' }}>
              {data.shelf.map((p) => (
                <div key={p.id} className="row" style={{ padding: '14px 0' }}>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>{p.name}</span>
                    <span className="muted" style={{ fontSize: 12 }}>{shelfDetail(p)}</span>
                  </div>
                  <button type="button" className={`btn-small${p.unused ? ' btn-small--accent' : ''}`} aria-haspopup="dialog" aria-label={`Install ${p.name}`} onClick={() => setInstalling(p)}>
                    Install
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {data.gone.length > 0 && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SectionLabel>Sold &amp; scrapped</SectionLabel>
            <div className="list" style={{ borderRadius: 20, padding: '0 16px' }}>
              {data.gone.map((g) => (
                <div key={g.id} className="row" style={{ padding: '14px 0' }}>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>{g.name}</span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {[g.bikeName, `${g.reason} ${monthYear(g.date)}`, g.reason === 'scrapped' && g.lastedKm > 0 ? `lasted ${kmPlain(g.lastedKm)} km` : null].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {g.saleCents != null && (
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent-ink)' }} aria-label={`Sold for ${euroShort(g.saleCents)}`}>+{euroShort(g.saleCents)}</span>
                  )}
                </div>
              ))}
            </div>
            <span className="muted" style={{ fontSize: 12, lineHeight: 1.45 }}>Money from a sale comes off that bike’s cost per day and per km.</span>
          </section>
        )}
      </main>
      {installing && <InstallDialog part={installing} bikes={data.bikes} onClose={() => setInstalling(null)} />}
      {adding && <SpareDialog vm={data} onClose={() => setAdding(false)} />}
    </>
  );
}

function shelfDetail(p: ShelfPartVM) {
  if (p.unused) return ['New, unused', `bought ${monthYear(p.since)}`, p.priceCents != null ? euroShort(p.priceCents) : null].filter(Boolean).join(' · ');
  return [p.fromBikeName && `From ${p.fromBikeName}`, `${kmPlain(p.distanceKm)} km`, `since ${monthYear(p.since)}`].filter(Boolean).join(' · ');
}

function InstallDialog({ part, bikes, onClose }: { part: ShelfPartVM; bikes: BikeRefVM[]; onClose: () => void }) {
  const install = useAction(async (bikeId: string) => {
    await repo.installFromBin(part.id, bikeId);
    onClose();
  });
  return (
    <Dialog title={`Install ${part.name.toLowerCase()}`} onClose={onClose}>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {part.unused && part.priceCents != null ? `${euroShort(part.priceCents)} is booked on the bike you pick.` : `Keeps its ${kmPlain(part.distanceKm)} km and carries on counting.`}
      </p>
      {bikes.map((b) => (
        <button key={b.id} type="button" className="choice" disabled={install.pending} onClick={() => install.run(b.id)}>{b.name}</button>
      ))}
      {install.error && <p className="error-text" role="alert">{install.error}</p>}
    </Dialog>
  );
}

function SpareDialog({ vm, onClose }: { vm: PartsBinVM; onClose: () => void }) {
  const [templateId, setTemplateId] = useState('chain');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [bought, setBought] = useState(vm.today.slice(0, 10));
  const cents = parseCents(price);
  const invalid = price.trim() !== '' && cents == null;
  const save = useAction(async () => {
    await repo.addSpare({ name: name.trim() || TEMPLATES[templateId].name, templateId, priceCents: cents, purchasedOn: bought });
    onClose();
  });
  return (
    <Dialog title="Spare bought ahead" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!invalid) save.run(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="field">
          <label htmlFor="spare-kind">Kind of part</label>
          <select id="spare-kind" className="input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            {Object.values(TEMPLATES).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <Field label="Name" placeholder={TEMPLATES[templateId].name} value={name} onChange={(e) => setName(e.target.value)} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Field label="Price (€)" inputMode="decimal" placeholder="42.00" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={invalid} />
          <Field label="Bought" type="date" value={bought} max={vm.today.slice(0, 10)} onChange={(e) => setBought(e.target.value)} />
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>The price is booked on the first bike you install it on.</p>
        {save.error && <p className="error-text" role="alert">{save.error}</p>}
        <button type="submit" className="btn-primary" disabled={invalid || save.pending}>Add to the shelf</button>
      </form>
    </Dialog>
  );
}
