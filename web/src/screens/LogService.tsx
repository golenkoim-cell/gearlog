// 04 Log service (sheet). Mockup: mockups/LogService.dc.html.
// Replace / Upgrade → log_part_swap RPC (one transaction). Service → resets the counter on reset-type parts.
// Check → wear reading. The repo recomputes the bike before it resolves.
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { repo, useAction, useLoad } from '../data/index.ts';
import type { DoneBy, LogServiceVM, OldPartGoes, ServiceAction } from '../data/types.ts';
import { Icon } from '../components/Icon.tsx';
import { CancelBar, ErrorState, Field, Loading, Segmented, ToggleRow } from '../components/ui.tsx';
import { centsInput, kmPlain, parseCents, parseNumber } from '../lib/format.ts';

const ACTIONS: { id: ServiceAction; label: string }[] = [
  { id: 'replace', label: 'Replace' },
  { id: 'upgrade', label: 'Upgrade' },
  { id: 'service', label: 'Service' },
  { id: 'check', label: 'Check' },
];

export function LogService() {
  const { componentId = '' } = useParams();
  const { data, error, retry } = useLoad(() => repo.logServiceForm(componentId), [componentId]);
  if (error && !data) return <ErrorState message={error.message} retry={retry} back={`/component/${componentId}`} />;
  if (!data) return <Loading label="Loading" />;
  return <Form vm={data} />;
}

function Form({ vm }: { vm: LogServiceVM }) {
  const navigate = useNavigate();
  const [action, setAction] = useState<ServiceAction>(vm.defaultAction);
  const [date, setDate] = useState(vm.today.slice(0, 10));
  const [odo, setOdo] = useState(kmPlain(vm.odometerKm));
  const [odoEdited, setOdoEdited] = useState(false);
  const [newName, setNewName] = useState(vm.suggestedName);
  const [price, setPrice] = useState(centsInput(vm.lastPriceCents));
  const [doneBy, setDoneBy] = useState<DoneBy>('self');
  const [oldGoes, setOldGoes] = useState<OldPartGoes>('scrapped');
  const [sale, setSale] = useState('');
  const [reset, setReset] = useState(true);
  const [alsoCheck, setAlsoCheck] = useState(false);
  const [reading, setReading] = useState('');
  const [files, setFiles] = useState<{ photo?: File; receipt?: File }>({});

  // Upgrades are usually a different (better) part: clear the price so the old one isn't booked by accident.
  useEffect(() => {
    if (action === 'upgrade') setPrice('');
    if (action === 'replace') setPrice(centsInput(vm.lastPriceCents));
    if (action === 'service') setPrice(vm.category === 'sealant' ? centsInput(vm.lastPriceCents) : '');
  }, [action, vm.lastPriceCents, vm.category]);

  const swap = action === 'replace' || action === 'upgrade';
  const part = vm.componentName.toLowerCase();
  const priceCents = parseCents(price);
  const priceInvalid = price.trim() !== '' && priceCents == null;
  const readingValue = parseNumber(reading);
  const canSave = !priceInvalid && (!swap || newName.trim() !== '') && (action !== 'check' || !vm.checkUnit || readingValue != null);

  const save = useAction(async () => {
    const res = await repo.logService({
      componentId: vm.componentId,
      action,
      date,
      odometerKm: parseNumber(odo),
      newName: newName.trim(),
      priceCents: action === 'check' ? null : priceCents,
      doneBy,
      oldGoes,
      saleCents: oldGoes === 'sold' ? parseCents(sale) : null,
      resetCounter: action === 'service' ? reset : true,
      alsoCheck,
      reading: readingValue,
      notes: null,
      files: [files.photo, files.receipt].filter((f): f is File => f != null),
    });
    navigate(swap ? `/bike/${res.bikeId}` : `/component/${res.componentId}`, { replace: true });
  });

  return (
    <div className="sheet-page">
      <form
        className="sheet"
        aria-labelledby="log-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) save.run();
        }}
      >
        <span aria-hidden="true" className="grabber" />
        <CancelBar title="Log service" subtitle={`${vm.componentName} · ${vm.bikeName}`} fallback={`/component/${vm.componentId}`} />
        <span id="log-title" className="visually-hidden">Log service for {vm.componentName}</span>

        <Segmented<ServiceAction> label="What did you do" value={action} onChange={setAction} options={ACTIONS} variant="accent" />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Field label="Date" type="date" value={date} max={vm.today.slice(0, 10)} onChange={(e) => setDate(e.target.value)} required />
          <Field
            label="Bike odometer"
            inputMode="numeric"
            value={odo}
            onChange={(e) => {
              setOdo(e.target.value);
              setOdoEdited(true);
            }}
            adornment={!odoEdited && <span className="auto-tag" aria-label="filled from rides">AUTO</span>}
          />
        </div>

        {swap && <Field label={action === 'upgrade' ? 'Upgraded to' : 'New part'} value={newName} onChange={(e) => setNewName(e.target.value)} required />}

        {action === 'check' && vm.checkUnit && (
          <Field
            label={vm.category === 'chain' ? 'Chain checker reading (%)' : `Thickness (${vm.checkUnit})`}
            inputMode="decimal"
            placeholder={vm.category === 'chain' ? '0.5' : '2.0'}
            value={reading}
            onChange={(e) => setReading(e.target.value)}
          />
        )}

        <div style={{ display: 'grid', gridTemplateColumns: action === 'check' ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {action !== 'check' && (
            <Field
              label="Cost"
              inputMode="decimal"
              placeholder="0.00"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              aria-invalid={priceInvalid}
              style={{ paddingLeft: 28 }}
              adornment={<span aria-hidden="true" style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)', fontSize: 16 }}>€</span>}
            />
          )}
          <div className="field">
            <span className="field-label" id="doneby">Done by</span>
            <div role="radiogroup" aria-labelledby="doneby" className="segmented segmented--box" style={{ height: 46, gridAutoColumns: 'minmax(0,1fr)' }}>
              {(['self', 'shop'] as const).map((d) => (
                <button key={d} type="button" role="radio" aria-checked={doneBy === d} onClick={() => setDoneBy(d)}>{d === 'self' ? 'Me' : 'Shop'}</button>
              ))}
            </div>
          </div>
        </div>
        {priceInvalid && <p className="error-text">Enter the cost as a number, e.g. 42.00</p>}

        {swap && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span id="oldgoes" style={{ flex: 1, fontSize: 12, fontWeight: 600, color: 'var(--muted)', lineHeight: 1.35 }}>Old {part} goes to</span>
              <div role="radiogroup" aria-labelledby="oldgoes" className="segmented segmented--box" style={{ width: 228, height: 44 }}>
                {([['bin', 'Parts bin'], ['sold', 'Sold'], ['scrapped', 'Scrap']] as const).map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={oldGoes === id} onClick={() => setOldGoes(id)}>{label}</button>
                ))}
              </div>
            </div>
            {oldGoes === 'sold' && (
              <Field label="Sold for (comes off the bike’s cost)" inputMode="decimal" placeholder="0.00" value={sale} onChange={(e) => setSale(e.target.value)} />
            )}
          </>
        )}

        {action !== 'check' && (
          <div style={{ display: 'flex', gap: 10 }}>
            <FileButton label="Photo" icon="camera" file={files.photo} onFile={(f) => setFiles((x) => ({ ...x, photo: f }))} />
            <FileButton label="Receipt" icon="receipt" file={files.receipt} onFile={(f) => setFiles((x) => ({ ...x, receipt: f }))} />
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
              Snap the box or receipt to keep it with this service.
            </div>
          </div>
        )}

        <div className="list" style={{ background: 'var(--bg)', borderRadius: 16 }}>
          {action === 'service' && <ToggleRow title="Reset wear counter" subtitle={vm.nextDueLabel} checked={reset} onChange={setReset} />}
          {swap && (
            <div className="row" style={{ minHeight: 60 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Wear counter starts at zero</div>
                <div className="muted" style={{ fontSize: 12 }}>{vm.nextDueLabel}</div>
              </div>
              <Icon name="check" style={{ color: 'var(--accent-ink)' }} strokeWidth={2.4} />
            </div>
          )}
          {vm.alsoCheck && (
            <ToggleRow title={`Also check ${vm.alsoCheck.name}`} subtitle="Adds a quick inspection task" checked={alsoCheck} onChange={setAlsoCheck} />
          )}
        </div>

        {save.error && <p className="error-text" role="alert">{save.error}</p>}
        <button type="submit" className="btn-primary" style={{ marginTop: 'auto' }} disabled={!canSave || save.pending}>
          {save.pending ? 'Saving…' : action === 'check' ? 'Save check' : 'Save service'}
        </button>
      </form>
    </div>
  );
}

function FileButton({ label, icon, file, onFile }: { label: string; icon: 'camera' | 'receipt'; file?: File; onFile: (f: File | undefined) => void }) {
  return (
    <label className="dropzone" style={{ width: 72, height: 72, flexShrink: 0, color: file ? 'var(--accent-ink)' : undefined, borderColor: file ? 'var(--accent-ink)' : undefined }}>
      <Icon name={file ? 'check' : icon} size={22} />
      {file ? 'Added' : label}
      <input type="file" accept="image/*" capture="environment" aria-label={`Add ${label.toLowerCase()}`} onChange={(e) => onFile(e.target.files?.[0])} />
    </label>
  );
}
