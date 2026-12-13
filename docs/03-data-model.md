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

## M1 screens (migration 3)
- `bikes.specs` (free text on Bike detail → Specs), `profiles.match_by_gear`.
- `snoozes.until` is nullable; `until_next_ride` + `created_at` end a snooze when a later ride lands on the bike.
- `service_tasks`: "Also check cassette" follow-ups (RLS `own_rows`). Done → `complete_task` (closes it + `inspected` event).
- RPCs, all security invoker: `log_service` (Service: reset counter + cost; Check: wear reading), `add_component`
  (part + installation), `create_bike` (bike, purchase or 0 € + build parts as upgrades, gear link + odometer seed,
  starter parts).
- `component_wear` now also holds parts that are off the bike (parts bin, sold, scrapped) with `bike_id = null`:
  their frozen usage is the "lasted 2,962 km" and the parts-bin km. `recompute` writes them for the bike they last sat on.
