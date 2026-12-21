# 03 · Data model

Source of truth: `supabase/migrations/20261207000000_init.sql`. This page explains the shape and the rules.

```mermaid
erDiagram
  bikes ||--o{ component_installations : holds
  components ||--o{ component_installations : "sits on"
  bikes ||--o{ rides : "ridden on"
  bikes ||--o{ cost_entries : costs
  bikes ||--o{ service_events : serviced
  components ||--o{ wear_measurements : checked
  components ||--|| component_wear : "cache"
  bikes ||--|| bike_stats : "cache"
  gear_mappings }o--|| bikes : "gear → bike"
  provider_connections ||--|| provider_tokens : "service-only"
```

## Key ideas
- **A component row is one physical part for one life.** Replacing a chain retires the row (`retired_at`,
  `replaced_by`) and creates a new one. History of a "slot" = the chain of `replaced_by`.
- **Reset without a new part** (sealant top-up, fork lower service): update `counter_reset_at` on the same row.
- **Installations are time windows.** A wheelset can move between bikes; the exclusion constraint stops a part being on
  two bikes at once. Usage follows the part, not the bike.
- **Rides**: one row per provider activity, `bike_id` null = inbox. `bike_locked` = user chose the bike by hand
  (sync never overrides). `duplicate_of` links the second copy of the same ride from another source. The engine reads
  only `counted_rides` (not deleted, not duplicate).
- **Costs** are their own ledger (`cost_entries`), linked to a bike and optionally a component/service. Exactly one
  `purchase` per bike. `sale` entries are money back and are subtracted.
- **Caches** `component_wear` and `bike_stats` are written only by the engine (recompute). Users can read, never write.
- **Units**: km and hours as numeric, money as integer cents + currency, timestamps UTC.

## RLS
Every user table: `user_id = (select auth.uid())` for all operations. Read-only for the user: `provider_connections`,
`component_wear`, `bike_stats`. Service-role only (RLS on, no policies): `provider_tokens`, `oauth_states`,
`reminders_sent`, `sync_jobs`. Storage bucket `photos` is private, files under `<user_id>/…`.

## Retention
Strava deauthorization → connection `revoked`, tokens deleted. Check the current Strava API Agreement for what must
happen to stored activity data and implement it in `athlete_deauth`. Account deletion cascades from `auth.users`.

## Parts bin, upgrades, spares (migration 2)
- **Parts bin** = view `parts_bin`: components not retired and with no open installation (plus last bike and when it
  came off). Usage is kept, so re-installing continues the count.
- **Leaving for good**: `retired_at` + `retired_reason` (`scrapped` | `sold`). A sale also writes a `sale` cost entry.
- **Upgrade vs replace**: `service_events.type` = `upgraded` or `replaced`; the new part's cost entry is `upgrade` or
  `wear_part`. Both run through `log_part_swap(...)` — one transaction, RLS applies (security invoker).
- **Spares bought ahead**: `components.price_cents` + `purchased_on`, `cost_booked = false` until `install_from_bin` books
  it on the first bike it goes on.
- **Odometer seeding**: `gear_mappings.provider_distance_km` (Strava's total), `bikes.tracking_since` (ride counting
  starts), `bikes.odometer_at_purchase_km` (used bikes).
- **Sign-in state**: `oauth_states.purpose` = `signin` (no user yet) or `connect` (user required).

## Running shoes (migration 3)
- A shoe is a row in `bikes` with `kind = 'shoe'` (+ `brand`, `model`, `surface`); view `shoes`. The table name stays
  `bikes` — read it as "gear".
- Each shoe has ONE component, category `shoe`, whose `rule_distance_km` is the retirement target. Wear, reminders,
  forecasts and cost per km/day therefore need no shoe-specific code.
- `create_shoe(...)` RPC creates shoe + component + installation + purchase entry + Strava link in one transaction.
  Strava's existing km go into `starting_odometer_km` and the component's `initial_distance_km`.
- `rides.activity_kind` = ride | run | walk; `gear_mappings.gear_kind` + `provider_retired` (retired Strava shoes feed
  the retirement suggestion); `profiles.walks_wear_shoes`.

## iOS push and snooze (migration 4)
- `apns_devices`: one row per device token (`token` unique, `environment` sandbox | production, `bundle_id`), RLS
  own rows. Replaces the web-only `push_subscriptions` (dropped). Tokens Apple reports as gone are deleted when sending.
- `snoozes.until` is now optional and `snoozes.until_km` added (at least one is set). `snooze_part(p_component, p_km,
  p_days)` checks ownership, stores `until_km` = the part's current km + p_km and clears `reminders_sent` for that part
  so the reminder fires again when the snooze ends.
