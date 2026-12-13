// 08 Add component & rule. Mockup: mockups/AddComponent.dc.html (interactive: templates × clocks).
// Templates and defaults: docs/04 §5 (engine TEMPLATES). The rule itself is built by the engine (ruleFor).
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { daysToMonths, monthsToDays } from '@domain/starter-sets.ts';
import { repo, useAction, useLoad } from '../data/index.ts';
import type { AddComponentVM, ClockChoice, Template } from '../data/types.ts';
import { Icon } from '../components/Icon.tsx';
import { BottomBar, CancelBar, Dialog, ErrorState, Field, Loading, Pill, SectionLabel, Segmented } from '../components/ui.tsx';
import { kmPlain, parseNumber } from '../lib/format.ts';

/** Mockup order and short chip labels. */
const ORDER = ['chain', 'cassette', 'sealant', 'brake_pads', 'tyre', 'fork', 'shock', 'dropper', 'bar_tape', 'cables'];
const CHIP: Record<string, string> = { fork: 'Fork service', shock: 'Shock service', dropper: 'Dropper service', cables: 'Cables' };

const CLOCKS: { id: ClockChoice; label: string }[] = [
  { id: 'distance', label: 'Km' },
  { id: 'moving_time', label: 'Hours' },
  { id: 'calendar', label: 'Date' },
  { id: 'either', label: 'Either' },
];

const HINTS: Record<ClockChoice, string> = {
  distance: 'Counts every synced kilometre ridden on this bike.',
  moving_time: 'Counts moving time — the right clock for suspension.',
  calendar: 'Counts days, ridden or not. Sealant dries out even in storage.',
  either: 'Whichever limit comes first triggers the reminder.',
};

const months = (days: number) => {
  const m = daysToMonths(days);
  return `${m} ${m === 1 ? 'month' : 'months'}`;
};

export function AddComponent() {
  const { bikeId = '' } = useParams();
  const { data, error, retry } = useLoad(() => repo.addComponentForm(), []);
  if (error && !data) return <ErrorState message={error.message} retry={retry} />;
  if (!data) return <Loading label="Loading" />;
  return <Form vm={data} initialBike={data.bikes.some((b) => b.id === bikeId) ? bikeId : data.bikes[0]?.id ?? ''} />;
}

function Form({ vm, initialBike }: { vm: AddComponentVM; initialBike: string }) {
  const navigate = useNavigate();
  const templates = ORDER.map((id) => vm.templates.find((t) => t.id === id)).filter((t): t is Template => !!t);
  const [bikeId, setBikeId] = useState(initialBike);
  const [picking, setPicking] = useState(false);
  const [t, setT] = useState<Template>(templates.find((x) => x.id === 'sealant') ?? templates[0]);
  const [clockChoice, setClock] = useState<ClockChoice>(t.defaultClock);
  const [limits, setLimits] = useState({ distanceKm: t.distanceKm, movingHours: t.movingHours, calendarDays: t.calendarDays });
  const [name, setName] = useState(t.name);
  const [notifyAt, setNotifyAt] = useState(0.9);
  const [installedOn, setInstalledOn] = useState(vm.today.slice(0, 10));
  const [used, setUsed] = useState('');

  const pick = (x: Template) => {
    setT(x);
    setClock(x.defaultClock);
    setLimits({ distanceKm: x.distanceKm, movingHours: x.movingHours, calendarDays: x.calendarDays });
    setName(x.name);
  };

  // Which number the stepper moves. "Either" steps the template's main clock (months for sealant/tape, km otherwise).
  const stepClock = clockChoice === 'either' ? (t.defaultClock === 'calendar' ? 'calendar' : 'distance') : clockChoice;
  const step = (dir: 1 | -1) =>
    setLimits((l) => {
      if (stepClock === 'distance') return { ...l, distanceKm: Math.max(500, l.distanceKm + dir * 500) };
      if (stepClock === 'moving_time') return { ...l, movingHours: Math.max(10, l.movingHours + dir * 10) };
      return { ...l, calendarDays: monthsToDays(Math.max(1, daysToMonths(l.calendarDays) + dir)) };
    });
  const interval =
    clockChoice === 'either'
      ? `${months(limits.calendarDays)} or ${kmPlain(limits.distanceKm)} km`
      : clockChoice === 'distance'
        ? `${kmPlain(limits.distanceKm)} km`
        : clockChoice === 'moving_time'
          ? `${limits.movingHours} h`
          : months(limits.calendarDays);

  const usedKm = used.trim() === '' ? null : parseNumber(used);
  const usedInvalid = used.trim() !== '' && usedKm == null;
  const bike = vm.bikes.find((b) => b.id === bikeId);

  const save = useAction(async () => {
    await repo.addComponent({ bikeId, templateId: t.id, name, clock: clockChoice, ...limits, notifyAt, installedOn, usedKm });
    navigate(`/bike/${bikeId}`, { replace: true });
  });

  return (
    <>
      <form
        id="add-component"
        className="screen screen--bar"
        style={{ gap: 15 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (bikeId && !usedInvalid) save.run();
        }}
      >
        <CancelBar title="Add component" fallback={bikeId ? `/bike/${bikeId}` : '/'} />

        <button type="button" className="card" aria-haspopup="dialog" onClick={() => setPicking(true)} style={{ height: 52, border: 'none', display: 'flex', alignItems: 'center', gap: 12, padding: '0 14px', borderRadius: 16, fontSize: 15 }}>
          <span className="muted">On bike</span>
          <span style={{ flex: 1, textAlign: 'left', fontWeight: 700 }}>{bike?.name ?? 'Choose a bike'}</span>
          <Icon name="chevronDown" size={16} strokeWidth={2} style={{ color: 'var(--muted)' }} />
        </button>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionLabel>Start from a template</SectionLabel>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {templates.map((x) => (
              <Pill key={x.id} pressed={x.id === t.id} onClick={() => pick(x)}>{CHIP[x.id] ?? x.name}</Pill>
            ))}
          </div>
        </section>

        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.name} />

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionLabel>Track wear by</SectionLabel>
          <Segmented<ClockChoice> label="Track wear by" value={clockChoice} onChange={setClock} options={CLOCKS} />
        </section>

        <section className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Replace every</span>
              <span className="num" style={{ fontSize: 26, letterSpacing: -0.4 }} aria-live="polite">{interval}</span>
            </div>
            <button type="button" className="stepper-btn" aria-label="Decrease interval" onClick={() => step(-1)}>−</button>
            <button type="button" className="stepper-btn" aria-label="Increase interval" onClick={() => step(1)}>+</button>
          </div>
          <span style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.4 }}>{HINTS[clockChoice]}</span>
          <div role="radiogroup" aria-label="Remind me at" style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>Remind me at</span>
            {([[0.8, '80%'], [0.9, '90%'], [1, 'Due']] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={notifyAt === v}
                onClick={() => setNotifyAt(v)}
                style={{ height: 34, padding: '0 12px', borderRadius: 10, border: 'none', fontSize: 13, fontWeight: notifyAt === v ? 700 : 600, background: notifyAt === v ? 'var(--text)' : 'var(--surface-2)', color: notifyAt === v ? 'var(--bg)' : 'var(--text-2)' }}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Field label="Installed on" type="date" value={installedOn} max={vm.today.slice(0, 10)} onChange={(e) => setInstalledOn(e.target.value)} required />
          <Field label="Already used (km)" inputMode="numeric" placeholder="Count from rides" value={used} onChange={(e) => setUsed(e.target.value)} aria-invalid={usedInvalid} />
        </div>
        <span className="muted" style={{ fontSize: 12, marginTop: -6 }}>
          {usedKm != null ? `Starts at ${kmPlain(usedKm)} km, then counts rides from the install date.` : 'Rides on this bike since the install date count automatically.'}
        </span>
        {save.error && <p className="error-text" role="alert">{save.error}</p>}
      </form>
      <BottomBar>
        <button type="submit" form="add-component" className="btn-primary" style={{ flex: 1 }} disabled={!bikeId || usedInvalid || save.pending}>
          {save.pending ? 'Adding…' : `Add ${(name || t.name).toLowerCase()}`}
        </button>
      </BottomBar>
      {picking && (
        <Dialog title="On bike" onClose={() => setPicking(false)}>
          {vm.bikes.map((b) => (
            <button key={b.id} type="button" className="choice" aria-pressed={b.id === bikeId} onClick={() => { setBikeId(b.id); setPicking(false); }}>
              {b.name}
            </button>
          ))}
        </Dialog>
      )}
    </>
  );
}
