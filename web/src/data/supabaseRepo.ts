// Live data source: reads the caches the recompute function writes (bike_stats, component_wear)
// plus raw rows where needed. The browser never computes wear itself in live mode — the server is the
// single source of truth, so reminders and screens always agree. (Only display classification runs here:
// service buckets from cached status + due date, and "aged N parts" ride attribution.)
// Writes go through RPCs when they touch more than one row, then ask the server to recompute the bike.
import { connectStrava, recompute, supabase } from '../lib/supabase.ts';
import { addDays, partsAgedByRide, RESET_CATEGORIES, ruleFor, serviceBucket, TEMPLATES, WEAR_CHECKS, pastReplaceLine, WATCH_AT } from '@domain/index.ts';
import type { Component, ComponentCategory, CostEntry, Installation, Ride, Trigger, WearRule } from '@domain/types.ts';
import type { TriggerState, WearState, WearStatus } from '@domain/wear.ts';
import type { BikeType } from '@domain/starter-sets.ts';
import type {
  AddBikeVM,
  AttentionItemVM,
  BikeRefVM,
  ComponentVM,
  HistoryItemVM,
  PartLifeVM,
  PartRowVM,
  Repo,
  ServiceItemVM,
} from './types.ts';
import { ALSO_CHECK, badgeLabel, inGroup, eventTitle, GROUPS, intervalLabel, intervalPhrase, leftLabel, nextDueLabel, shortBikeName, typeLabel, usageLabel } from './labels.ts';
import { starterOptions } from './defaults.ts';

// ── Row helpers ─────────────────────────────────────────────────────────
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function check(...results: { error: unknown }[]) {
  for (const r of results) if (r.error) throw r.error;
}

const ruleOf = (c: Row): WearRule => ({
  distanceKm: c.rule_distance_km != null ? Number(c.rule_distance_km) : null,
  movingHours: c.rule_moving_hours != null ? Number(c.rule_moving_hours) : null,
  calendarDays: c.rule_calendar_days ?? null,
  notifyAt: Number(c.notify_at),
});

/** Cached usage (component_wear) + rule → the limiting clock's numbers, as the engine would report them. */
function limitingState(w: Row, rule: WearRule): { t: Trigger; s: TriggerState } {
  const t = w.limiting as Trigger;
  const limit = t === 'distance' ? rule.distanceKm! : t === 'moving_time' ? rule.movingHours! : rule.calendarDays!;
  const used = t === 'distance' ? Number(w.distance_km) : t === 'moving_time' ? Number(w.moving_hours) : Number(w.days);
  return { t, s: { used, limit, remaining: limit - used, progress: used / limit } };
}

const today = () => new Date().toISOString().slice(0, 10);
const daysFromToday = (date: string | null) => (date ? Math.round((Date.parse(date) - Date.parse(today())) / 86_400_000) : null);
const ref = (b: Row): BikeRefVM => ({ id: b.id, name: b.name, shortName: shortBikeName(b.name) });

function syncLabel(rows: Row[] | null, prefix: string) {
  const last = (rows ?? []).map((c) => c.last_sync_at).filter(Boolean).sort().at(-1);
  if (!last) return `${prefix === 'synced' ? 'not synced yet' : 'Not synced yet'}`;
  const min = Math.max(0, Math.round((Date.now() - Date.parse(last)) / 60_000));
  const ago = min < 60 ? `${min} min ago` : min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} days ago`;
  return `${prefix} ${ago}`;
}

async function photoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from('photos').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

async function uploadPhoto(file: File, folder: string): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error('Not signed in');
  const ext = file.name.split('.').pop() || 'jpg';
  const path = `${u.user.id}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('photos').upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

async function openSnoozes(componentIds: string[]) {
  if (componentIds.length === 0) return new Map<string, Row>();
  const { data, error } = await supabase
    .from('snoozes')
    .select('component_id,until,until_next_ride')
    .in('component_id', componentIds)
    .or(`until.gt.${new Date().toISOString()},until_next_ride.eq.true`);
  if (error) throw error;
  return new Map((data ?? []).map((s) => [s.component_id, s]));
}

async function bikeIdOf(componentId: string): Promise<string> {
  const { data, error } = await supabase.from('component_installations').select('bike_id').eq('component_id', componentId).is('removed_at', null).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('This part is not on a bike.');
  return data.bike_id;
}

async function recomputeAll() {
  const { data } = await supabase.from('bikes').select('id').is('retired_at', null);
  await Promise.all((data ?? []).map((b) => recompute(b.id)));
}

const toHistory = (e: Row, bikeName: string, costs: Map<string, number>): HistoryItemVM => {
  const label = e.type === 'serviced' && e.components?.category === 'sealant' ? 'Sealant top-up' : e.components?.name ?? e.new_component?.name ?? 'Service';
  return {
    id: e.id,
    date: e.performed_at,
    title: eventTitle(e.type, e.type === 'serviced' && e.components?.category !== 'sealant' ? `${label} service` : label),
    detail: [e.odometer_km != null ? `at ${Math.round(Number(e.odometer_km)).toLocaleString('en-GB')} km` : null, e.done_by === 'shop' ? 'Shop' : null].filter(Boolean).join(' · '),
    costCents: costs.get(e.id) ?? null,
    bikeId: e.bike_id,
    bikeName,
    componentId: e.new_component_id ?? e.component_id,
  };
};

async function eventCosts(eventIds: string[]) {
  if (eventIds.length === 0) return new Map<string, number>();
  const { data, error } = await supabase.from('cost_entries').select('service_event_id,amount_cents,kind').in('service_event_id', eventIds).neq('kind', 'sale');
  if (error) throw error;
  const m = new Map<string, number>();
  for (const c of data ?? []) m.set(c.service_event_id, (m.get(c.service_event_id) ?? 0) + c.amount_cents);
  return m;
}

// ── The repo ────────────────────────────────────────────────────────────
export const supabaseRepo: Repo = {
  async garage() {
    const [bikes, stats, wear, conn, bin] = await Promise.all([
      supabase.from('bikes').select('id,name,type,photo_path').is('retired_at', null).order('sort_order'),
      supabase.from('bike_stats').select('*'),
      supabase
        .from('component_wear')
        .select('*, components(name,category,rule_distance_km,rule_moving_hours,rule_calendar_days,notify_at), bikes(name)')
        .not('bike_id', 'is', null)
        .gte('progress', WATCH_AT)
        .order('progress', { ascending: false })
        .limit(12),
      supabase.from('provider_connections').select('provider,last_sync_at'),
      supabase.from('parts_bin').select('id', { count: 'exact', head: true }),
    ]);
    check(bikes, stats, wear, conn, bin);

    const snoozed = await openSnoozes((wear.data ?? []).map((w) => w.component_id));
    const attention: AttentionItemVM[] = (wear.data ?? [])
      .filter((w) => !snoozed.has(w.component_id))
      .slice(0, 3)
      .map((w) => {
        const { t, s } = limitingState(w, ruleOf(w.components));
        return {
          componentId: w.component_id, bikeId: w.bike_id, bikeName: w.bikes?.name ?? '', name: w.components.name,
          category: w.components.category as ComponentCategory, status: w.status as WearStatus, progress: Number(w.progress),
          limiting: t, usageLabel: usageLabel(t, s), badge: badgeLabel(t, s, w.status as WearStatus),
        };
      });

    const statsById = new Map((stats.data ?? []).map((s) => [s.bike_id, s]));
    return {
      today: today(),
      lastSyncLabel: syncLabel(conn.data, 'synced'),
      partsBinCount: bin.count ?? 0,
      bikes: await Promise.all(
        (bikes.data ?? []).map(async (b) => {
          const s = statsById.get(b.id);
          return {
            id: b.id, name: b.name, typeLabel: typeLabel[b.type as BikeType] ?? 'Bike',
            odometerKm: Number(s?.odometer_km ?? 0), health: s?.health ?? 100, attentionCount: s?.attention_count ?? 0,
            perDayCents: s?.cost?.all?.perDayCents ?? null, photoUrl: await photoUrl(b.photo_path),
          };
        }),
      ),
      attention,
    };
  },

  async bike(bikeId) {
    const [bike, stats, wear, events, gear] = await Promise.all([
      supabase.from('bikes').select('*').eq('id', bikeId).single(),
      supabase.from('bike_stats').select('*').eq('bike_id', bikeId).maybeSingle(),
      supabase.from('component_wear').select('*, components(id,name,category,rule_distance_km,rule_moving_hours,rule_calendar_days,notify_at)').eq('bike_id', bikeId),
      supabase.from('service_events').select('*, components!service_events_component_id_fkey(name,category), new_component:components!service_events_new_component_id_fkey(name)').eq('bike_id', bikeId).order('performed_at', { ascending: false }).limit(50),
      supabase.from('gear_mappings').select('provider_gear_name').eq('bike_id', bikeId).eq('is_indoor', false).limit(1),
    ]);
    check(bike, stats, wear, events, gear);
    const b = bike.data!;
    const rows = (wear.data ?? []).map((w) => {
      const { t, s } = limitingState(w, ruleOf(w.components));
      return { category: w.components.category as ComponentCategory, row: { id: w.component_id, name: w.components.name, category: w.components.category, status: w.status, progress: Number(w.progress), usageLabel: usageLabel(t, s) } };
    });
    const costs = await eventCosts((events.data ?? []).map((e) => e.id));
    return {
      id: b.id, name: b.name, type: b.type, typeLabel: typeLabel[b.type as BikeType] ?? 'Bike', inUseSince: b.purchased_at,
      stravaGearName: gear.data?.[0]?.provider_gear_name ?? null, photoUrl: await photoUrl(b.photo_path),
      odometerKm: Number(stats.data?.odometer_km ?? b.starting_odometer_km), movingHours: Number(stats.data?.moving_hours ?? 0),
      perDayCents: stats.data?.cost?.all?.perDayCents ?? null,
      groups: GROUPS.map((g) => ({ label: g.label, parts: inGroup(g.categories, rows.map((r) => r.row as PartRowVM)) })).filter((g) => g.parts.length),
      history: (events.data ?? []).map((e) => toHistory(e, b.name, costs)),
      specs: b.specs ?? '',
    };
  },

  async bikeCost(bikeId) {
    const [bike, stats, entries] = await Promise.all([
      supabase.from('bikes').select('id,name').eq('id', bikeId).single(),
      supabase.from('bike_stats').select('cost').eq('bike_id', bikeId).single(),
      supabase.from('cost_entries').select('*').eq('bike_id', bikeId).in('kind', ['purchase', 'upgrade']).order('amount_cents', { ascending: false }).limit(2),
    ]);
    check(bike, stats, entries);
    const cost = stats.data!.cost;
    return {
      bikeId,
      bikeName: bike.data!.name,
      current: { all: cost.all, bike_and_upgrades: cost.bike_and_upgrades },
      yearAgo: cost.yearAgo,
      series: cost.series ?? [],
      biggest: (entries.data ?? []).map(
        (e): CostEntry => ({ id: e.id, bikeId: e.bike_id, date: e.occurred_on, kind: e.kind, amountCents: e.amount_cents, label: e.label }),
      ),
    };
  },

  async component(componentId) {
    const [comp, wear, inst, checks, price] = await Promise.all([
      supabase.from('components').select('*').eq('id', componentId).single(),
      supabase.from('component_wear').select('*').eq('component_id', componentId).maybeSingle(),
      supabase.from('component_installations').select('bike_id,installed_at,removed_at,bikes(name)').eq('component_id', componentId).order('installed_at', { ascending: false }).limit(1),
      supabase.from('wear_measurements').select('*').eq('component_id', componentId).order('measured_at'),
      supabase.from('cost_entries').select('amount_cents').eq('component_id', componentId).in('kind', ['wear_part', 'upgrade', 'service']).order('occurred_on').limit(1),
    ]);
    check(comp, wear, inst, checks, price);
    const c = comp.data!;
    const w = wear.data;
    if (!w) throw new Error('Numbers for this part are still being worked out — pull to refresh in a moment.');
    const rule = ruleOf(c);
    const { t, s } = limitingState(w, rule);
    const last = inst.data?.[0] as Row | undefined;
    const onBike = w.bike_id != null;
    const [stats, snoozes, lives] = await Promise.all([
      onBike ? supabase.from('bike_stats').select('pace_km_per_week').eq('bike_id', w.bike_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      openSnoozes([componentId]),
      slotLives(c),
    ]);
    const spec = WEAR_CHECKS[c.category as ComponentCategory];
    const list = (checks.data ?? []).map((k) => ({ id: k.id, date: k.measured_at, value: Number(k.value), unit: k.unit, replaceAt: k.replace_at != null ? Number(k.replace_at) : null }));
    const lastCheck = list.at(-1);
    const snooze = snoozes.get(componentId);
    const vm: ComponentVM = {
      id: c.id, name: c.name, model: c.model ?? null, category: c.category,
      bikeId: last?.bike_id ?? null, bikeName: last?.bikes?.name ?? null, onBike,
      status: w.status, progress: Number(w.progress), limiting: t, used: s.used, limit: s.limit,
      remainingLabel: leftLabel(t, s), intervalLabel: intervalLabel(rule, t),
      dueDate: onBike ? w.due_date : null,
      paceKmPerWeek: stats.data?.pace_km_per_week != null ? Number(stats.data.pace_km_per_week) : null,
      installedOn: last?.installed_at ?? null,
      priceCents: price.data?.[0]?.amount_cents ?? c.price_cents ?? null,
      checks: list.map(({ replaceAt: _r, ...k }) => k),
      replaceAt: lastCheck?.replaceAt ?? spec?.replaceAt ?? null,
      checkPastLine: !!spec && !!lastCheck && pastReplaceLine(spec, lastCheck.value, lastCheck.replaceAt ?? spec.replaceAt),
      checkUnit: spec?.unit ?? null,
      lives,
      snooze: snooze ? { until: snooze.until, untilNextRide: snooze.until_next_ride } : null,
    };
    return vm;
  },

  async logServiceForm(componentId) {
    const bikeId = await bikeIdOf(componentId);
    const [comp, bike, stats, others, price, lastCheck] = await Promise.all([
      supabase.from('components').select('*').eq('id', componentId).single(),
      supabase.from('bikes').select('name').eq('id', bikeId).single(),
      supabase.from('bike_stats').select('odometer_km').eq('bike_id', bikeId).maybeSingle(),
      supabase.from('component_wear').select('component_id, components(name,category)').eq('bike_id', bikeId),
      supabase.from('cost_entries').select('amount_cents').eq('component_id', componentId).in('kind', ['wear_part', 'upgrade', 'service']).limit(1),
      supabase.from('wear_measurements').select('replace_at').eq('component_id', componentId).order('measured_at', { ascending: false }).limit(1),
    ]);
    check(comp, bike, stats, others, price, lastCheck);
    const c = comp.data!;
    const cat = c.category as ComponentCategory;
    const pair = ALSO_CHECK[cat];
    const other = pair ? (others.data ?? []).find((o: Row) => o.components?.category === pair) : undefined;
    const spec = WEAR_CHECKS[cat];
    const odo = Number(stats.data?.odometer_km ?? 0);
    return {
      componentId, componentName: c.name, category: cat, bikeId, bikeName: bike.data!.name, today: today(), odometerKm: odo,
      suggestedName: c.model ? `${c.model} ${c.name.toLowerCase()}` : c.name,
      lastPriceCents: price.data?.[0]?.amount_cents ?? c.price_cents ?? null,
      defaultAction: RESET_CATEGORIES.has(cat) ? 'service' : 'replace',
      nextDueLabel: nextDueLabel(ruleOf(c), odo, today()),
      alsoCheck: other ? { componentId: other.component_id, name: (other.components as Row).name.toLowerCase() } : null,
      checkUnit: spec?.unit ?? null,
      replaceAt: lastCheck.data?.[0]?.replace_at != null ? Number(lastCheck.data[0].replace_at) : spec?.replaceAt ?? null,
    };
  },

  async service() {
    const [bikes, wear, tasks, events] = await Promise.all([
      supabase.from('bikes').select('id,name').is('retired_at', null).order('sort_order'),
      supabase.from('component_wear').select('*, components(name,category,rule_distance_km,rule_moving_hours,rule_calendar_days,notify_at), bikes(name)').not('bike_id', 'is', null).gte('progress', WATCH_AT).order('progress', { ascending: false }),
      supabase.from('service_tasks').select('*, bikes(name)').is('done_at', null).order('created_at'),
      supabase.from('service_events').select('*, components!service_events_component_id_fkey(name,category), new_component:components!service_events_new_component_id_fkey(name), bikes(name)').order('performed_at', { ascending: false }).limit(30),
    ]);
    check(bikes, wear, tasks, events);
    const snoozed = await openSnoozes((wear.data ?? []).map((w) => w.component_id));
    const items: ServiceItemVM[] = (wear.data ?? []).map((w) => {
      const rule = ruleOf(w.components);
      const { t, s } = limitingState(w, rule);
      const state = { status: w.status, progress: Number(w.progress), limiting: t, perTrigger: { [t]: s } } as WearState;
      const isSnoozed = snoozed.has(w.component_id);
      return {
        componentId: w.component_id, bikeId: w.bike_id, bikeName: w.bikes?.name ?? '', name: w.components.name, category: w.components.category,
        limiting: t, status: w.status, progress: Number(w.progress),
        bucket: serviceBucket(state, { dueDate: w.due_date, daysUntil: daysFromToday(w.due_date), trigger: w.due_trigger }, isSnoozed),
        remainingLabel: leftLabel(t, s), intervalLabel: intervalPhrase(rule, t), dueDate: w.due_date, snoozed: isSnoozed,
      };
    });
    const costs = await eventCosts((events.data ?? []).map((e) => e.id));
    return {
      today: today(),
      bikes: (bikes.data ?? []).map(ref),
      items,
      tasks: (tasks.data ?? []).map((t) => ({ id: t.id, title: t.title, bikeId: t.bike_id, bikeName: t.bikes?.name ?? '', componentId: t.component_id, createdAt: t.created_at })),
      done: (events.data ?? []).map((e) => toHistory(e, e.bikes?.name ?? '', costs)),
    };
  },

  async rides() {
    const weekStart = addDays(today(), -6);
    const [bikes, conn, inbox, gear, week] = await Promise.all([
      supabase.from('bikes').select('id,name').is('retired_at', null).order('sort_order'),
      supabase.from('provider_connections').select('provider,last_sync_at'),
      supabase.from('counted_rides').select('*').is('bike_id', null).order('started_at', { ascending: false }).limit(10),
      supabase.from('gear_mappings').select('*, bikes(name)').order('provider_gear_name'),
      supabase.from('counted_rides').select('*').not('bike_id', 'is', null).gte('started_at', weekStart).order('started_at', { ascending: false }),
    ]);
    check(bikes, conn, inbox, gear, week);
    const bikeName = new Map((bikes.data ?? []).map((b) => [b.id, b.name]));

    // "Aged N parts": the engine's attribution over the week's bikes' parts (display only).
    const weekBikes = [...new Set((week.data ?? []).map((r) => r.bike_id))];
    const [inst, prof] = await Promise.all([
      weekBikes.length ? supabase.from('component_installations').select('component_id,bike_id,installed_at,removed_at, components(*)').in('bike_id', weekBikes) : Promise.resolve({ data: [], error: null }),
      supabase.from('profiles').select('indoor_drivetrain_only').maybeSingle(),
    ]);
    check(inst, prof);
    const installs: Installation[] = (inst.data ?? []).map((i: Row) => ({ componentId: i.component_id, bikeId: i.bike_id, from: i.installed_at, to: i.removed_at }));
    const comps = new Map<string, Component>();
    for (const i of (inst.data ?? []) as Row[]) {
      const c = i.components;
      comps.set(c.id, { id: c.id, category: c.category, name: c.name, rule: ruleOf(c), counterResetAt: c.counter_reset_at, retiredAt: c.retired_at });
    }
    const settings = { indoorDrivetrainOnly: prof.data?.indoor_drivetrain_only ?? true };

    // Likely bike for the inbox: most km over the last 28 days.
    const recent = await supabase.from('counted_rides').select('bike_id,distance_km').not('bike_id', 'is', null).gte('started_at', addDays(today(), -28));
    check(recent);
    const kmBy = new Map<string, number>();
    for (const r of recent.data ?? []) kmBy.set(r.bike_id, (kmBy.get(r.bike_id) ?? 0) + Number(r.distance_km));
    const likely = [...kmBy].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    return {
      today: today(),
      lastSyncLabel: syncLabel(conn.data, 'Last sync'),
      bikes: (bikes.data ?? []).map(ref),
      inbox: (inbox.data ?? []).map((r) => ({ id: r.id, name: r.name ?? 'Ride', source: r.source, startedAt: r.started_at, distanceKm: Number(r.distance_km), movingSeconds: r.moving_seconds, suggestedBikeId: likely })),
      gear: (gear.data ?? []).map((g) => ({ gearId: g.provider_gear_id, gearName: g.provider_gear_name ?? g.provider_gear_id, bikeId: g.bike_id, bikeName: g.bikes?.name ?? null, indoor: g.is_indoor })),
      week: (week.data ?? []).map((r) => {
        const ride: Ride = { id: r.id, bikeId: r.bike_id, startedAt: r.started_at, distanceKm: Number(r.distance_km), movingSeconds: r.moving_seconds, indoor: r.indoor, source: r.source };
        const aged = partsAgedByRide(ride, [...comps.values()], installs, addDays(r.started_at, 1), settings);
        const suspension = aged.some((c) => c.category === 'fork' || c.category === 'shock' || c.category === 'dropper');
        return { id: r.id, startedAt: r.started_at, name: r.name ?? 'Ride', bikeId: r.bike_id, bikeName: bikeName.get(r.bike_id) ?? null, distanceKm: ride.distanceKm, partsAged: aged.length, suspensionHours: suspension ? r.moving_seconds / 3600 : 0 };
      }),
    };
  },

  async partsBin() {
    const [bikes, bin, gone] = await Promise.all([
      supabase.from('bikes').select('id,name').order('sort_order'),
      supabase.from('parts_bin').select('*'),
      supabase.from('components').select('id,name,retired_at,retired_reason').not('retired_reason', 'is', null).order('retired_at', { ascending: false }).limit(20),
    ]);
    check(bikes, bin, gone);
    const ids = [...(bin.data ?? []), ...(gone.data ?? [])].map((c) => c.id);
    const [wear, sales, lastInst] = await Promise.all([
      ids.length ? supabase.from('component_wear').select('component_id,distance_km').in('component_id', ids) : Promise.resolve({ data: [], error: null }),
      ids.length ? supabase.from('cost_entries').select('component_id,amount_cents').eq('kind', 'sale').in('component_id', ids) : Promise.resolve({ data: [], error: null }),
      ids.length ? supabase.from('component_installations').select('component_id,bike_id,installed_at').in('component_id', ids).order('installed_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
    ]);
    check(wear, sales, lastInst);
    const km = new Map((wear.data ?? []).map((w: Row) => [w.component_id, Number(w.distance_km)]));
    const sale = new Map((sales.data ?? []).map((s: Row) => [s.component_id, s.amount_cents]));
    const lastBike = new Map<string, string>();
    for (const i of (lastInst.data ?? []) as Row[]) if (!lastBike.has(i.component_id)) lastBike.set(i.component_id, i.bike_id);
    const name = new Map((bikes.data ?? []).map((b) => [b.id, b.name]));
    return {
      today: today(),
      bikes: (bikes.data ?? []).map(ref),
      shelf: (bin.data ?? []).map((c) => ({
        id: c.id, name: c.name, category: c.category, fromBikeName: c.last_bike_id ? name.get(c.last_bike_id) ?? null : null,
        since: c.removed_at ?? c.purchased_on ?? c.counter_reset_at, distanceKm: km.get(c.id) ?? Number(c.initial_distance_km ?? 0),
        unused: c.last_bike_id == null, priceCents: c.price_cents,
      })),
      gone: (gone.data ?? []).map((c) => ({
        id: c.id, name: c.name, bikeName: lastBike.has(c.id) ? name.get(lastBike.get(c.id)!) ?? null : null, reason: c.retired_reason,
        date: c.retired_at, lastedKm: km.get(c.id) ?? 0, saleCents: sale.get(c.id) ?? null,
      })),
    };
  },

  async connect() {
    const [conn, prof, gear, rides] = await Promise.all([
      supabase.from('provider_connections').select('status').eq('provider', 'strava').maybeSingle(),
      supabase.from('profiles').select('match_by_gear,indoor_drivetrain_only,backfill_past_rides').maybeSingle(),
      supabase.from('gear_mappings').select('id', { count: 'exact', head: true }).eq('is_indoor', false),
      supabase.from('rides').select('id', { count: 'exact', head: true }).eq('source', 'strava'),
    ]);
    check(conn, prof, gear, rides);
    return {
      strava: { connected: conn.data?.status === 'active', bikesFound: gear.count ?? 0, ridesImported: rides.count ?? 0 },
      settings: {
        matchByGear: prof.data?.match_by_gear ?? true,
        indoorDrivetrainOnly: prof.data?.indoor_drivetrain_only ?? true,
        backfill: prof.data?.backfill_past_rides ?? false,
      },
    };
  },

  async addComponentForm() {
    const { data, error } = await supabase.from('bikes').select('id,name').is('retired_at', null).order('sort_order');
    if (error) throw error;
    return { today: today(), bikes: (data ?? []).map(ref), templates: Object.values(TEMPLATES) };
  },

  async addBikeForm() {
    const { data, error } = await supabase.from('gear_mappings').select('*').eq('provider', 'strava').is('bike_id', null).eq('is_indoor', false);
    if (error) throw error;
    const types: BikeType[] = ['road', 'gravel', 'mountain', 'commute', 'other'];
    return {
      today: today(),
      gear: (data ?? []).map((g) => ({ gearId: g.provider_gear_id, name: g.provider_gear_name ?? 'Bike', distanceKm: Number(g.provider_distance_km ?? 0) })),
      starterSets: Object.fromEntries(types.map((t) => [t, starterOptions(t)])) as AddBikeVM['starterSets'],
    };
  },

  // ── Writes ────────────────────────────────────────────────────────────
  async logService(input) {
    const bikeId = await bikeIdOf(input.componentId);
    const photoPaths = await Promise.all(input.files.map((f) => uploadPhoto(f, 'service')));
    const at = `${input.date}T12:00:00Z`;
    const pair = ALSO_CHECK[(await supabase.from('components').select('category').eq('id', input.componentId).single()).data?.category as ComponentCategory];
    let followUp: string | null = null;
    if (input.alsoCheck && pair) {
      const { data } = await supabase.from('component_wear').select('component_id, components!inner(category)').eq('bike_id', bikeId).eq('components.category', pair).limit(1);
      followUp = data?.[0]?.component_id ?? null;
    }

    let componentId = input.componentId;
    if (input.action === 'replace' || input.action === 'upgrade') {
      const { data, error } = await supabase.rpc('log_part_swap', {
        p_old_component: input.componentId, p_action: input.action === 'upgrade' ? 'upgraded' : 'replaced', p_new_name: input.newName,
        p_price_cents: input.priceCents, p_old_goes: input.oldGoes, p_sale_cents: input.saleCents, p_at: at,
        p_odometer_km: input.odometerKm, p_done_by: input.doneBy, p_notes: input.notes,
      });
      if (error) throw error;
      componentId = data as string;
      // Photos and the follow-up are extras on top of the swap (a lost one never corrupts the swap).
      if (photoPaths.length) await supabase.from('service_events').update({ photo_paths: photoPaths }).eq('new_component_id', componentId);
      if (followUp) {
        const { data: other } = await supabase.from('components').select('id,name,user_id').eq('id', followUp).single();
        if (other) await supabase.from('service_tasks').insert({ user_id: other.user_id, bike_id: bikeId, component_id: other.id, title: `Check ${other.name.toLowerCase()}` });
      }
    } else {
      const { data: c } = await supabase.from('components').select('category').eq('id', input.componentId).single();
      const spec = WEAR_CHECKS[c?.category as ComponentCategory];
      const { error } = await supabase.rpc('log_service', {
        p_component: input.componentId, p_action: input.action === 'check' ? 'inspected' : 'serviced', p_at: at,
        p_odometer_km: input.odometerKm, p_done_by: input.doneBy, p_price_cents: input.action === 'check' ? null : input.priceCents,
        p_reset: input.resetCounter, p_reading: input.reading, p_unit: spec?.unit ?? '%', p_replace_at: spec?.replaceAt ?? null,
        p_notes: input.notes, p_follow_up: followUp, p_photo_paths: photoPaths,
      });
      if (error) throw error;
    }
    await recompute(bikeId);
    return { bikeId, componentId };
  },

  async snooze(componentId, choice) {
    const del = await supabase.from('snoozes').delete().eq('component_id', componentId);
    if (del.error) throw del.error;
    if (!choice) return;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from('snoozes').insert({
      component_id: componentId, user_id: u.user!.id,
      until: choice === 'next_ride' ? null : addDays(today(), choice === '1w' ? 7 : 14),
      until_next_ride: choice === 'next_ride',
    });
    if (error) throw error;
  },

  async addWearCheck(componentId, value) {
    const { data: c, error: e1 } = await supabase.from('components').select('category,user_id').eq('id', componentId).single();
    if (e1) throw e1;
    const spec = WEAR_CHECKS[c.category as ComponentCategory];
    if (!spec) throw new Error('This part has no wear readings.');
    const { error } = await supabase.from('wear_measurements').insert({ component_id: componentId, user_id: c.user_id, value, unit: spec.unit, replace_at: spec.replaceAt });
    if (error) throw error;
  },

  async completeTask(taskId) {
    const { error } = await supabase.rpc('complete_task', { p_task: taskId });
    if (error) throw error;
  },

  async assignRide(rideId, bikeId) {
    const { error } = await supabase.from('rides').update({ bike_id: bikeId, bike_locked: true }).eq('id', rideId);
    if (error) throw error;
    await recompute(bikeId);
  },

  async setGearMapping(gearId, target) {
    const { error } = await supabase.from('gear_mappings').update({ bike_id: target.bikeId, is_indoor: target.indoor }).eq('provider_gear_id', gearId);
    if (error) throw error;
    // Rides already synced under this gear move with it (hand-picked rides stay).
    if (target.bikeId) {
      const moved = await supabase.from('rides').update({ bike_id: target.bikeId, indoor: target.indoor }).eq('provider_gear_id', gearId).eq('bike_locked', false);
      if (moved.error) throw moved.error;
    }
    await recomputeAll();
  },

  async addManualRide(input) {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from('rides').insert({
      user_id: u.user!.id, bike_id: input.bikeId, source: 'manual', name: input.name || 'Ride', started_at: `${input.date}T12:00:00Z`,
      distance_km: input.distanceKm, moving_seconds: Math.round(input.movingMinutes * 60), bike_locked: true,
    });
    if (error) throw error;
    await recompute(input.bikeId);
  },

  async updateSettings(patch) {
    const row: Row = {};
    if (patch.matchByGear !== undefined) row.match_by_gear = patch.matchByGear;
    if (patch.indoorDrivetrainOnly !== undefined) row.indoor_drivetrain_only = patch.indoorDrivetrainOnly;
    if (patch.backfill !== undefined) row.backfill_past_rides = patch.backfill;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from('profiles').update(row).eq('user_id', u.user!.id);
    if (error) throw error;
    if (patch.indoorDrivetrainOnly !== undefined) await recomputeAll();
  },

  async connectStrava() {
    await connectStrava();
  },

  async addComponent(input) {
    const t = TEMPLATES[input.templateId];
    const rule = ruleFor(input.clock, input, input.notifyAt);
    const { data, error } = await supabase.rpc('add_component', {
      p_bike: input.bikeId, p_category: t?.category ?? 'other', p_name: input.name || t?.name || 'Part',
      p_rule_distance_km: rule.distanceKm, p_rule_moving_hours: rule.movingHours, p_rule_calendar_days: rule.calendarDays,
      p_notify_at: rule.notifyAt, p_installed_at: input.installedOn, p_initial_distance_km: input.usedKm ?? 0,
    });
    if (error) throw error;
    await recompute(input.bikeId);
    return { componentId: data as string };
  },

  async addBike(input) {
    const photoPath = input.photo ? await uploadPhoto(input.photo, 'bikes') : null;
    const { data, error } = await supabase.rpc('create_bike', {
      p_name: input.name, p_type: input.type, p_purchased_at: input.purchasedOn, p_price_cents: input.priceCents,
      p_build_parts: input.builtFromParts ? input.buildParts.map((p) => ({ label: p.label, price_cents: p.priceCents })) : [],
      p_gear_id: input.gearId, p_odometer: input.odometer, p_odometer_km: input.odometerKm,
      p_parts: input.parts.map((p) => {
        const t = TEMPLATES[p.templateId];
        const r = ruleFor(t.defaultClock, t);
        return { category: t.category, name: p.name, rule_distance_km: r.distanceKm, rule_moving_hours: r.movingHours, rule_calendar_days: r.calendarDays, used_km: p.usedKm };
      }),
      p_photo_path: photoPath,
    });
    if (error) throw error;
    const bikeId = data as string;
    await supabase.functions.invoke('recompute', { body: { bikeId, importHistory: input.odometer === 'history' } });
    return { bikeId };
  },

  async installFromBin(componentId, bikeId) {
    const { error } = await supabase.rpc('install_from_bin', { p_component: componentId, p_bike: bikeId });
    if (error) throw error;
    await recompute(bikeId);
  },

  async addSpare(input) {
    const t = TEMPLATES[input.templateId];
    const r = t ? ruleFor(t.defaultClock, t) : { distanceKm: 10000, movingHours: null, calendarDays: null, notifyAt: 0.9 };
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from('components').insert({
      user_id: u.user!.id, category: t?.category ?? 'other', name: input.name, rule_distance_km: r.distanceKm, rule_moving_hours: r.movingHours,
      rule_calendar_days: r.calendarDays, counter_reset_at: input.purchasedOn, price_cents: input.priceCents, purchased_on: input.purchasedOn,
      cost_booked: input.priceCents == null,
    });
    if (error) throw error;
  },
};

/** Earlier parts in this slot (replaced_by chain), newest first, with how long each lasted. */
async function slotLives(c: Row): Promise<PartLifeVM[]> {
  const out: PartLifeVM[] = [];
  let current = c;
  for (let guard = 0; guard < 20; guard++) {
    const { data: prev } = await supabase.from('components').select('id,retired_at,counter_reset_at').eq('replaced_by', current.id).maybeSingle();
    if (!prev) break;
    const [wear, event, cost, older] = await Promise.all([
      supabase.from('component_wear').select('distance_km').eq('component_id', prev.id).maybeSingle(),
      supabase.from('service_events').select('odometer_km').eq('new_component_id', current.id).maybeSingle(),
      supabase.from('cost_entries').select('amount_cents').eq('component_id', current.id).in('kind', ['wear_part', 'upgrade']).limit(1),
      supabase.from('components').select('id', { count: 'exact', head: true }).eq('replaced_by', prev.id),
    ]);
    out.push({
      date: prev.retired_at ?? current.counter_reset_at,
      odometerKm: event.data?.odometer_km != null ? Number(event.data.odometer_km) : null,
      lastedKm: Number(wear.data?.distance_km ?? 0),
      original: (older.count ?? 0) === 0,
      costCents: cost.data?.[0]?.amount_cents ?? null,
    });
    current = prev;
  }
  return out;
}
