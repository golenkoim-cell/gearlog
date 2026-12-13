// 10 Add bike. Mockup: mockups/AddBike.dc.html.
// Purchase starts the cost clock (one `purchase` entry; built from parts = 0 € purchase + upgrade entries, docs/05).
// Odometer: fill from Strava's gear total (default when gear is mapped) or import ride history. Starter parts per type.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo, useAction, useLoad } from '../data/index.ts';
import type { AddBikeVM, BikeType } from '../data/types.ts';
import { Icon } from '../components/Icon.tsx';
import { BottomBar, CancelBar, Dialog, ErrorState, Field, Loading, Pill, Segmented, Toggle } from '../components/ui.tsx';
import { kmPlain, parseCents, parseNumber } from '../lib/format.ts';

const TYPES: { id: BikeType; label: string }[] = [
  { id: 'road', label: 'Road' },
  { id: 'gravel', label: 'Gravel' },
  { id: 'mountain', label: 'Mountain' },
  { id: 'commute', label: 'Commute' },
];

const BUILD = ['Frame', 'Wheels', 'Groupset'];

export function AddBike() {
  const { data, error, retry } = useLoad(() => repo.addBikeForm(), []);
  if (error && !data) return <ErrorState message={error.message} retry={retry} />;
  if (!data) return <Loading label="Loading" />;
  return <Form vm={data} />;
}

interface PartChoice {
  templateId: string;
  name: string;
  ticked: boolean;
  used: string;
}

function Form({ vm }: { vm: AddBikeVM }) {
  const navigate = useNavigate();
  const [photo, setPhoto] = useState<File | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const [name, setName] = useState('');
  const [type, setType] = useState<BikeType>('mountain');
  const [price, setPrice] = useState('');
  const [bought, setBought] = useState(vm.today.slice(0, 10));
  const [built, setBuilt] = useState(false);
  const [buildPrices, setBuildPrices] = useState<string[]>(BUILD.map(() => ''));
  const [gearId, setGearId] = useState<string | null>(null);
  const [odometer, setOdometer] = useState<'strava' | 'history'>('strava');
  const [manualKm, setManualKm] = useState('');
  const [dialog, setDialog] = useState<'gear' | 'parts' | null>(null);
  const [parts, setParts] = useState<PartChoice[]>(() => toChoices(vm, 'mountain'));
  useEffect(() => setParts(toChoices(vm, type)), [vm, type]);

  const gear = vm.gear.find((g) => g.gearId === gearId) ?? null;
  const priceCents = parseCents(price);
  const priceInvalid = !built && price.trim() !== '' && priceCents == null;
  const ticked = parts.filter((p) => p.ticked);
  const canSave = name.trim() !== '' && !priceInvalid && (built || priceCents != null);

  const save = useAction(async () => {
    const res = await repo.addBike({
      name: name.trim(),
      type,
      priceCents: built ? 0 : priceCents ?? 0,
      purchasedOn: bought,
      builtFromParts: built,
      buildParts: BUILD.map((label, i) => ({ label, priceCents: parseCents(buildPrices[i]) ?? 0 })),
      gearId,
      odometer: gear ? odometer : 'manual',
      odometerKm: parseNumber(manualKm) ?? 0,
      parts: ticked.map((p) => ({ templateId: p.templateId, name: p.name, usedKm: parseNumber(p.used) ?? 0 })),
      photo,
    });
    navigate(`/bike/${res.bikeId}`, { replace: true });
  });

  return (
    <>
      <form
        id="add-bike"
        className="screen screen--bar"
        style={{ gap: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) save.run();
        }}
      >
        <CancelBar title="New bike" fallback="/" />

        <label className="dropzone" style={{ height: preview ? 160 : 88, borderRadius: 22, background: 'var(--surface)', fontSize: 14, gap: 8 }}>
          {preview ? (
            <img src={preview} alt="Bike photo preview" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <>
              <Icon name="camera" size={28} strokeWidth={1.6} />
              Add a photo of your bike
            </>
          )}
          <input type="file" accept="image/*" aria-label="Add a photo of your bike" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        </label>

        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hardtail build" required />

        <div className="field">
          <span className="field-label" id="bike-type">Type</span>
          <div role="group" aria-labelledby="bike-type" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {TYPES.map((t) => <Pill key={t.id} pressed={type === t.id} onClick={() => setType(t.id)}>{t.label}</Pill>)}
          </div>
        </div>

        <section className="card sheet-inputs" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Purchase</h2>
            <span className="muted" style={{ fontSize: 12 }}>Starts your cost per day and per km</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            {!built && (
              <Field label="Price paid" inputMode="decimal" placeholder="3,900" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={priceInvalid}
                style={{ paddingLeft: 28 }} adornment={<span aria-hidden="true" style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }}>€</span>} />
            )}
            <Field label={built ? 'Build date' : 'Date bought'} type="date" value={bought} max={vm.today.slice(0, 10)} onChange={(e) => setBought(e.target.value)} required />
          </div>
          {built && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              {BUILD.map((label, i) => (
                <Field key={label} label={label} inputMode="decimal" placeholder="€" value={buildPrices[i]} onChange={(e) => setBuildPrices((p) => p.map((v, j) => (j === i ? e.target.value : v)))} />
              ))}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Built from parts</span>
              <span className="muted" style={{ fontSize: 12 }}>{built ? 'Each part counts as an upgrade on this bike' : 'Add frame, wheels, groupset one by one'}</span>
            </div>
            <Toggle checked={built} onChange={setBuilt} label="Built from parts" />
          </div>
        </section>

        <div className="list">
          <button type="button" className="row" style={{ minHeight: 62 }} aria-haspopup="dialog" onClick={() => setDialog('gear')}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>Strava gear</span>
              <span className="muted" style={{ fontSize: 12 }}>{gear ? `${kmPlain(gear.distanceKm)} km on Strava` : 'Odometer fills in from Strava'}</span>
            </div>
            <span style={{ fontSize: 14, color: gear ? 'var(--text)' : 'var(--muted)', fontWeight: gear ? 600 : 400 }}>{gear?.name ?? 'Choose'}</span>
            <Icon name="chevron" size={16} strokeWidth={2} style={{ color: 'var(--chevron)' }} />
          </button>
          <button type="button" className="row" style={{ minHeight: 62 }} aria-haspopup="dialog" onClick={() => setDialog('parts')}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>Starter parts</span>
              <span className="muted ellipsis" style={{ fontSize: 12 }}>{summary(ticked)}</span>
            </div>
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--accent-ink)' }}>{ticked.length} added</span>
            <Icon name="chevron" size={16} strokeWidth={2} style={{ color: 'var(--chevron)' }} />
          </button>
        </div>

        {gear ? (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Segmented<'strava' | 'history'>
              label="Odometer"
              value={odometer}
              onChange={setOdometer}
              options={[
                { id: 'strava', label: 'Fill from Strava' },
                { id: 'history', label: 'Import ride history' },
              ]}
            />
            <span className="muted" style={{ fontSize: 12, lineHeight: 1.4 }}>
              {odometer === 'strava'
                ? `Starts at ${kmPlain(gear.distanceKm)} km today. Quick — no past rides are imported.`
                : 'Imports every ride since the purchase date. Enables “a year ago” and history charts.'}
            </span>
          </section>
        ) : (
          <Field label="Odometer today (km)" inputMode="numeric" placeholder="0" value={manualKm} onChange={(e) => setManualKm(e.target.value)} />
        )}

        {priceInvalid && <p className="error-text">Enter the price as a number, e.g. 3900</p>}
        {save.error && <p className="error-text" role="alert">{save.error}</p>}
      </form>

      <BottomBar>
        <button type="submit" form="add-bike" className="btn-primary" style={{ flex: 1 }} disabled={!canSave || save.pending}>
          {save.pending ? 'Adding…' : 'Add bike'}
        </button>
      </BottomBar>

      {dialog === 'gear' && (
        <Dialog title="Strava gear" onClose={() => setDialog(null)}>
          {vm.gear.length === 0 && <p className="muted" style={{ margin: 0 }}>All your Strava bikes are already in the garage.</p>}
          {vm.gear.map((g) => (
            <button key={g.gearId} type="button" className="choice" aria-pressed={g.gearId === gearId} onClick={() => { setGearId(g.gearId); setDialog(null); if (!name) setName(g.name); }}>
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--strava)' }} />
              <span style={{ flex: 1 }}>{g.name}</span>
              <span className="muted" style={{ fontWeight: 500 }}>{kmPlain(g.distanceKm)} km</span>
            </button>
          ))}
          <button type="button" className="choice" aria-pressed={gearId === null} onClick={() => { setGearId(null); setDialog(null); }}>Not on Strava</button>
        </Dialog>
      )}
      {dialog === 'parts' && (
        <Dialog title="Starter parts" onClose={() => setDialog(null)}>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Untick what this bike doesn’t have. “Used” = km already on a part (blank = new today).</p>
          <div className="list" style={{ background: 'var(--bg)' }}>
            {parts.map((p, i) => (
              <div key={p.name} className="row" style={{ minHeight: 56 }}>
                <input
                  type="checkbox"
                  id={`part-${i}`}
                  checked={p.ticked}
                  onChange={(e) => setParts((all) => all.map((x, j) => (j === i ? { ...x, ticked: e.target.checked } : x)))}
                  style={{ width: 22, height: 22, accentColor: 'var(--accent)' }}
                />
                <label htmlFor={`part-${i}`} style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{p.name}</label>
                <input
                  className="input"
                  inputMode="numeric"
                  aria-label={`${p.name}: km already used`}
                  placeholder="Used km"
                  disabled={!p.ticked}
                  value={p.used}
                  onChange={(e) => setParts((all) => all.map((x, j) => (j === i ? { ...x, used: e.target.value } : x)))}
                  style={{ width: 100, height: 40, fontSize: 14 }}
                />
              </div>
            ))}
          </div>
          <button type="button" className="btn-primary" onClick={() => setDialog(null)}>Done · {ticked.length} parts</button>
        </Dialog>
      )}
    </>
  );
}

function toChoices(vm: AddBikeVM, type: BikeType): PartChoice[] {
  return vm.starterSets[type].map((p) => ({ templateId: p.templateId, name: p.name, ticked: p.ticked, used: '' }));
}

function summary(parts: PartChoice[]) {
  if (parts.length === 0) return 'None — add parts later';
  const names = [...new Set(parts.map((p) => p.name.split(' · ')[0].toLowerCase()))];
  const s = names.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
