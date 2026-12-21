// Loads everything the view-model builders need for ONE user, through the caller's RLS client.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { Component, CostEntry, Installation, Ride } from './domain/index.ts';
import type { GearBike, GearData } from './viewmodels.ts';

export async function loadGearData(db: SupabaseClient, now = new Date()): Promise<GearData> {
  const [profile, gear, comps, inst, rides, costs, checks, retired, bin, conns] = await Promise.all([
    db.from('profiles').select('indoor_drivetrain_only').single(),
    db.from('bikes').select('*'),
    db.from('components').select('*'),
    db.from('component_installations').select('*'),
    db.from('counted_rides').select('id,bike_id,started_at,distance_km,moving_seconds,indoor,source'),
    db.from('cost_entries').select('*'),
    db.from('wear_measurements').select('component_id,measured_at,value'),
    db.from('gear_mappings').select('provider_distance_km').eq('gear_kind', 'shoe').eq('provider_retired', true),
    db.from('parts_bin').select('id', { count: 'exact', head: true }),
    db.from('provider_connections').select('last_sync_at'),
  ]);
  for (const r of [gear, comps, inst, rides, costs, checks, retired, bin, conns]) if (r.error) throw r.error;

  return {
    asOf: now.toISOString(),
    settings: { indoorDrivetrainOnly: profile.data?.indoor_drivetrain_only ?? true },
    gear: (gear.data ?? []).map(
      (b): GearBike => ({
        id: b.id,
        name: b.name,
        kind: b.kind,
        type: b.kind === 'shoe' ? (b.surface ?? 'road') : b.type,
        brand: b.brand,
        purchasedAt: b.purchased_at,
        startingOdometerKm: Number(b.starting_odometer_km),
        trackingSince: b.tracking_since,
        odometerAtPurchaseKm: Number(b.odometer_at_purchase_km ?? 0),
        retiredAt: b.retired_at,
      }),
    ),
    components: (comps.data ?? []).map(
      (c): Component => ({
        id: c.id,
        category: c.category,
        name: c.name,
        rule: {
          distanceKm: c.rule_distance_km == null ? null : Number(c.rule_distance_km),
          movingHours: c.rule_moving_hours == null ? null : Number(c.rule_moving_hours),
          calendarDays: c.rule_calendar_days,
          notifyAt: Number(c.notify_at),
        },
        counterResetAt: c.counter_reset_at,
        initialUsage: { distanceKm: Number(c.initial_distance_km), movingHours: Number(c.initial_moving_hours), days: c.initial_days },
        retiredAt: c.retired_at,
      }),
    ),
    installations: (inst.data ?? []).map(
      (i): Installation => ({ componentId: i.component_id, bikeId: i.bike_id, from: i.installed_at, to: i.removed_at }),
    ),
    rides: (rides.data ?? []).map(
      (r): Ride => ({
        id: r.id,
        bikeId: r.bike_id,
        startedAt: r.started_at,
        distanceKm: Number(r.distance_km),
        movingSeconds: r.moving_seconds,
        indoor: r.indoor,
        source: r.source,
      }),
    ),
    entries: (costs.data ?? []).map(
      (e): CostEntry => ({
        id: e.id,
        bikeId: e.bike_id,
        date: e.occurred_on,
        kind: e.kind,
        amountCents: e.amount_cents,
        label: e.label,
        componentId: e.component_id,
      }),
    ),
    measurements: (checks.data ?? []).map((m) => ({ componentId: m.component_id, date: m.measured_at.slice(0, 10), value: Number(m.value) })),
    retiredShoeKm: (retired.data ?? []).map((g) => Number(g.provider_distance_km ?? 0)),
    partsBinCount: bin.count ?? 0,
    lastSyncAt: (conns.data ?? []).map((c) => c.last_sync_at).filter(Boolean).sort().at(-1) ?? null,
  };
}
