// Loads one bike's data, runs the domain engine, writes component_wear + bike_stats,
// and returns the components that crossed into due_soon/overdue (for reminders).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  attentionCount,
  bikeHealth,
  bikeMovingHours,
  bikeOdometerKm,
  bikePace,
  componentUsage,
  costOfOwnership,
  costSeries,
  costYearAgo,
  forecastDue,
  wearState,
} from './domain/index.ts';
import type { Bike, Component, CostEntry, Installation, Ride } from './domain/index.ts';

export interface Crossing {
  componentId: string;
  gearId: string;
  name: string;
  category: string;
  status: 'due_soon' | 'overdue';
  dueDate: string | null;
  /** Usage on the part's clock now (for "Remind in 50 km" snoozes). */
  distanceKm: number;
  /** Remaining km when the limiting clock is distance, else null. */
  remainingKm: number | null;
}

export async function recomputeBike(db: SupabaseClient, bikeId: string, now = new Date()): Promise<Crossing[]> {
  const asOf = now.toISOString();

  const { data: bikeRow, error } = await db.from('bikes').select('*').eq('id', bikeId).single();
  if (error || !bikeRow) throw new Error(`Bike ${bikeId} not found`);
  const userId: string = bikeRow.user_id;

  const [{ data: profile }, { data: instRows }, { data: rideRows }, { data: costRows }] = await Promise.all([
    db.from('profiles').select('indoor_drivetrain_only').eq('user_id', userId).single(),
    db.from('component_installations').select('*').eq('bike_id', bikeId),
    db.from('counted_rides').select('id,bike_id,started_at,distance_km,moving_seconds,indoor,source').eq('user_id', userId),
    db.from('cost_entries').select('*').eq('bike_id', bikeId),
  ]);

  const componentIds = [...new Set((instRows ?? []).map((i) => i.component_id))];
  // Retired parts too: their frozen usage is the "lasted 2,962 km" on the component history and parts bin.
  const { data: compRows } = await db.from('components').select('*').in('id', componentIds);
  // Installations of these components on ANY bike (a wheel may have moved here from another bike).
  const { data: allInst } = await db.from('component_installations').select('*').in('component_id', componentIds);

  const bike: Bike = {
    id: bikeRow.id,
    name: bikeRow.name,
    purchasedAt: bikeRow.purchased_at,
    startingOdometerKm: Number(bikeRow.starting_odometer_km),
    trackingSince: bikeRow.tracking_since,
    odometerAtPurchaseKm: Number(bikeRow.odometer_at_purchase_km ?? 0),
    retiredAt: bikeRow.retired_at,
  };
  const rides: Ride[] = (rideRows ?? []).map((r) => ({
    id: r.id,
    bikeId: r.bike_id,
    startedAt: r.started_at,
    distanceKm: Number(r.distance_km),
    movingSeconds: r.moving_seconds,
    indoor: r.indoor,
    source: r.source,
  }));
  const installations: Installation[] = (allInst ?? []).map((i) => ({
    componentId: i.component_id,
    bikeId: i.bike_id,
    from: i.installed_at,
    to: i.removed_at,
  }));
  const entries: CostEntry[] = (costRows ?? []).map((e) => ({
    id: e.id,
    bikeId: e.bike_id,
    date: e.occurred_on,
    kind: e.kind,
    amountCents: e.amount_cents,
    label: e.label,
    componentId: e.component_id,
  }));
  const settings = { indoorDrivetrainOnly: profile?.indoor_drivetrain_only ?? true };
  const pace = bikePace(rides, bikeId, asOf);

  // Components currently on this bike.
  const onBikeNow = new Set(
    (instRows ?? []).filter((i) => !i.removed_at || new Date(i.removed_at) > now).map((i) => i.component_id),
  );

  // Off-bike parts whose last stop was this bike (parts bin, sold, scrapped). Parts now on another bike belong to
  // that bike's recompute.
  const openAnywhere = new Set((allInst ?? []).filter((i) => !i.removed_at).map((i) => i.component_id));
  const lastBikeOf = new Map<string, { bike: string; at: string }>();
  for (const i of allInst ?? []) {
    const prev = lastBikeOf.get(i.component_id);
    if (!prev || i.installed_at > prev.at) lastBikeOf.set(i.component_id, { bike: i.bike_id, at: i.installed_at });
  }

  const wearRows = [];
  const states = [];
  for (const c of compRows ?? []) {
    const here = onBikeNow.has(c.id) && !c.retired_at;
    const offBike = !openAnywhere.has(c.id) && lastBikeOf.get(c.id)?.bike === bikeId;
    if (!here && !offBike) continue;
    const component: Component = {
      id: c.id,
      category: c.category,
      name: c.name,
      rule: {
        distanceKm: c.rule_distance_km && Number(c.rule_distance_km),
        movingHours: c.rule_moving_hours && Number(c.rule_moving_hours),
        calendarDays: c.rule_calendar_days,
        notifyAt: Number(c.notify_at),
      },
      counterResetAt: c.counter_reset_at,
      initialUsage: {
        distanceKm: Number(c.initial_distance_km),
        movingHours: Number(c.initial_moving_hours),
        days: c.initial_days,
      },
    };
    const until = c.retired_at && c.retired_at < asOf ? c.retired_at : asOf;
    const usage = componentUsage(component, installations, rides, until, settings);
    const state = wearState(component.rule, usage);
    const forecast = here ? forecastDue(component.rule, usage, asOf, pace) : { dueDate: null, trigger: null };
    if (here) states.push({ component, state, forecast, usage });
    wearRows.push({
      component_id: c.id,
      user_id: userId,
      // null = not on a bike (parts bin or retired): screens read this to tell the two apart.
      bike_id: here ? bikeId : null,
      computed_at: asOf,
      distance_km: usage.distanceKm,
      moving_hours: usage.movingHours,
      days: usage.days,
      progress: state.progress,
      limiting: state.limiting,
      status: state.status,
      due_date: forecast.dueDate,
      due_trigger: forecast.trigger,
    });
  }

  if (wearRows.length) await db.from('component_wear').upsert(wearRows);

  // A part back below its reminder line (service reset, new life) may remind again: one reminder per status per life.
  const fresh = states.filter((s) => s.state.status === 'ok' || s.state.status === 'watch').map((s) => s.component.id);
  if (fresh.length) await db.from('reminders_sent').delete().in('component_id', fresh);

  // "Snooze until next ride" ends once a ride on this bike started after the snooze was set.
  const lastRide = rides.filter((r) => r.bikeId === bikeId).map((r) => r.startedAt).sort().at(-1);
  if (lastRide && onBikeNow.size) {
    await db.from('snoozes').delete().eq('until_next_ride', true).in('component_id', [...onBikeNow]).lt('created_at', lastRide);
  }

  const cost = {
    all: costOfOwnership(bike, entries, rides, asOf, 'all'),
    bike_and_upgrades: costOfOwnership(bike, entries, rides, asOf, 'bike_and_upgrades'),
    yearAgo: {
      all: costYearAgo(bike, entries, rides, asOf, 'all'),
      bike_and_upgrades: costYearAgo(bike, entries, rides, asOf, 'bike_and_upgrades'),
    },
    series: costSeries(bike, entries, rides, asOf, 'all'),
  };
  await db.from('bike_stats').upsert({
    bike_id: bikeId,
    user_id: userId,
    computed_at: asOf,
    odometer_km: bikeOdometerKm(bikeId, bike.startingOdometerKm, rides, asOf, bike.trackingSince),
    moving_hours: bikeMovingHours(bikeId, rides, asOf),
    health: bikeHealth(states.map((s) => s.state)),
    attention_count: attentionCount(states.map((s) => s.state)),
    pace_km_per_week: pace ? pace.kmPerDay * 7 : null,
    cost,
  });

  return states
    .filter((s) => s.state.status === 'due_soon' || s.state.status === 'overdue')
    .map((s) => ({
      componentId: s.component.id,
      gearId: bikeId,
      name: s.component.name,
      category: s.component.category,
      status: s.state.status as 'due_soon' | 'overdue',
      dueDate: s.forecast.dueDate,
      distanceKm: s.usage.distanceKm,
      remainingKm: s.state.limiting === 'distance' ? s.state.perTrigger.distance!.remaining : null,
    }));
}
