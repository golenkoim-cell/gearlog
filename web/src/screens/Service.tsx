// 05 Service timeline. Mockup: mockups/Reminders.dc.html.
// Groups come from the engine (serviceBucket): Overdue · This week · Later. One status cue per row (the % or the overdue phrase).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { repo, useAction, useLoad } from '../data/index.ts';
import { defaultServiceInput } from '../data/defaults.ts';
import type { HistoryItemVM, ServiceItemVM, TaskVM } from '../data/types.ts';
import { clockIcon, Icon } from '../components/Icon.tsx';
import { ErrorState, IconTile, Loading, Pill, SectionLabel, Segmented, statusTextColor, TabBar } from '../components/ui.tsx';
import { dayOfMonth, euroShort, fullDate, monthLong, shortDay, weekdayShort } from '../lib/format.ts';

type Tab = 'upcoming' | 'calendar' | 'done';

export function Service() {
  const { data, error, retry } = useLoad(() => repo.service(), []);
  const [tab, setTab] = useState<Tab>('upcoming');
  const [bike, setBike] = useState<string | null>(null);
  if (error && !data) return <ErrorState message={`Couldn’t load service: ${error.message}`} retry={retry} />;
  if (!data) return <Loading label="Loading service" />;

  const items = data.items.filter((i) => !bike || i.bikeId === bike);
  const tasks = data.tasks.filter((t) => !bike || t.bikeId === bike);
  const overdue = data.items.filter((i) => i.bucket === 'overdue').length;
  const addTo = bike ?? data.bikes[0]?.id;

  return (
    <>
      <main className="screen" style={{ gap: 14, paddingTop: 'calc(var(--safe-top) + 26px)' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="eyebrow">{data.items.length + data.tasks.length} open · {overdue} overdue</span>
            <h1 className="h1">Service</h1>
          </div>
          {addTo && (
            <Link to={`/bike/${addTo}/component/new`} className="icon-btn" aria-label="New reminder">
              <Icon name="plus" strokeWidth={2} />
            </Link>
          )}
        </header>

        <Segmented<Tab>
          kind="tab"
          label="Service views"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'calendar', label: 'Calendar' },
            { id: 'done', label: 'Done' },
          ]}
        />

        {data.bikes.length > 1 && (
          <div className="pill-row" role="group" aria-label="Filter by bike">
            <Pill variant="solid" pressed={bike === null} onClick={() => setBike(null)}>All bikes</Pill>
            {data.bikes.map((b) => (
              <Pill key={b.id} variant="solid" pressed={bike === b.id} onClick={() => setBike(b.id)}>{b.shortName}</Pill>
            ))}
          </div>
        )}

        <div role="tabpanel" aria-label={tab} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {tab === 'upcoming' && <Upcoming items={items} tasks={tasks} />}
          {tab === 'calendar' && <Calendar items={items} />}
          {tab === 'done' && <Done items={data.done.filter((d) => !bike || d.bikeId === bike)} />}
        </div>
      </main>
      <TabBar />
    </>
  );
}

function Upcoming({ items, tasks }: { items: ServiceItemVM[]; tasks: TaskVM[] }) {
  const groups = useMemo(
    () => ({
      overdue: items.filter((i) => i.bucket === 'overdue'),
      week: items.filter((i) => i.bucket === 'this_week'),
      later: items.filter((i) => i.bucket === 'later'),
    }),
    [items],
  );
  if (items.length === 0 && tasks.length === 0) {
    return <p className="muted" style={{ margin: 0 }}>Nothing due. Ride on.</p>;
  }
  return (
    <>
      {groups.overdue.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel color="var(--danger)">Overdue</SectionLabel>
          <div className="list" style={{ border: '1px solid color-mix(in srgb, var(--danger) 30%, transparent)' }}>
            {groups.overdue.map((i) => <OverdueRow key={i.componentId} item={i} />)}
          </div>
        </section>
      )}
      {(groups.week.length > 0 || tasks.length > 0) && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>This week</SectionLabel>
          <div className="list">
            {groups.week.map((i) => <ItemRow key={i.componentId} item={i} />)}
            {tasks.map((t) => <TaskRow key={t.id} task={t} />)}
          </div>
        </section>
      )}
      {groups.later.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>Later</SectionLabel>
          <div className="list">
            {groups.later.map((i) => <ItemRow key={i.componentId} item={i} />)}
          </div>
        </section>
      )}
    </>
  );
}

function subtitle(i: ServiceItemVM) {
  return [i.bikeName, i.remainingLabel, i.dueDate ? `~${shortDay(i.dueDate)}` : null, i.snoozed ? 'snoozed' : null].filter(Boolean).join(' · ');
}

function ItemRow({ item }: { item: ServiceItemVM }) {
  return (
    <Link to={`/component/${item.componentId}`} className="row" style={{ minHeight: 64 }}>
      <IconTile icon={clockIcon[item.limiting]} status={item.status} size={38} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{item.name}</span>
        <span className="muted" style={{ fontSize: 12 }}>{subtitle(item)}</span>
      </div>
      <span style={{ fontSize: 12, fontWeight: 700, color: statusTextColor[item.status] }}>{Math.round(item.progress * 100)}%</span>
    </Link>
  );
}

function OverdueRow({ item }: { item: ServiceItemVM }) {
  const done = useAction(async () => {
    const form = await repo.logServiceForm(item.componentId);
    await repo.logService(defaultServiceInput(form));
  });
  return (
    <div className="row" style={{ minHeight: 64 }}>
      <Link to={`/component/${item.componentId}`} style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
        <IconTile icon={clockIcon[item.limiting]} status="overdue" size={38} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{item.name}</span>
          <span className="muted" style={{ fontSize: 12 }}>
            {item.bikeName} · {item.intervalLabel} · <span style={{ color: 'var(--danger)', fontWeight: 600 }}>{item.remainingLabel}</span>
          </span>
          {done.error && <span className="error-text" role="alert">{done.error}</span>}
        </div>
      </Link>
      <button
        type="button"
        aria-label={`Mark ${item.name.toLowerCase()} done`}
        disabled={done.pending}
        onClick={() => done.run()}
        style={{ width: 44, height: 44, borderRadius: 22, border: 'none', background: 'var(--danger)', color: 'var(--on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
      >
        <Icon name="check" strokeWidth={2.4} />
      </button>
    </div>
  );
}

function TaskRow({ task }: { task: TaskVM }) {
  const done = useAction(() => repo.completeTask(task.id));
  return (
    <div className="row" style={{ minHeight: 64 }}>
      <IconTile icon="check" size={38} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{task.title}</span>
        <span className="muted" style={{ fontSize: 12 }}>{task.bikeName} · quick inspection</span>
      </div>
      <button type="button" className="btn-small" disabled={done.pending} onClick={() => done.run()} aria-label={`${task.title}: done`}>Done</button>
    </div>
  );
}

function Calendar({ items }: { items: ServiceItemVM[] }) {
  const dated = items.filter((i) => i.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const undated = items.filter((i) => !i.dueDate);
  const months = new Map<string, ServiceItemVM[]>();
  for (const i of dated) {
    const key = i.dueDate!.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), i]);
  }
  if (items.length === 0) return <p className="muted" style={{ margin: 0 }}>Nothing on the calendar.</p>;
  return (
    <>
      {[...months].map(([key, list]) => (
        <section key={key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>{monthLong(`${key}-01`)}</SectionLabel>
          <div className="list">
            {list.map((i) => (
              <Link key={i.componentId} to={`/component/${i.componentId}`} className="row" style={{ minHeight: 60 }}>
                <div style={{ width: 40, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>{weekdayShort(i.dueDate!)}</span>
                  <span className="num" style={{ fontSize: 17 }}>{dayOfMonth(i.dueDate!)}</span>
                </div>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{i.name}</span>
                  <span className="muted" style={{ fontSize: 12 }}>{i.bikeName} · {i.remainingLabel}</span>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: statusTextColor[i.status] }}>{Math.round(i.progress * 100)}%</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {undated.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>No date yet</SectionLabel>
          <div className="list">{undated.map((i) => <ItemRow key={i.componentId} item={i} />)}</div>
          <span className="muted" style={{ fontSize: 12 }}>A date appears once the bike has been ridden in the last 90 days.</span>
        </section>
      )}
    </>
  );
}

function Done({ items }: { items: HistoryItemVM[] }) {
  if (items.length === 0) return <p className="muted" style={{ margin: 0 }}>Nothing logged yet.</p>;
  return (
    <div className="list">
      {items.map((h) => (
        <div key={h.id} className="row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{h.title}</div>
            <div className="muted" style={{ fontSize: 12 }}>{h.bikeName} · {fullDate(h.date)}</div>
          </div>
          {h.costCents != null && <span style={{ fontSize: 13, color: 'var(--text-2)' }}>{euroShort(h.costCents)}</span>}
        </div>
      ))}
    </div>
  );
}

