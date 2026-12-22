-- Explicit table privileges. Newer Supabase projects no longer grant select/insert/update/delete to anon and
-- authenticated on tables created by migrations (they get only references/trigger/truncate), so the app's RLS
-- client could read nothing. RLS still decides WHICH rows; these grants decide which tables are reachable at all.
-- Access model (same as the policies):
--   own rows, read + write   → authenticated: select, insert, update, delete
--   status and caches        → authenticated: select
--   service-only (tokens, OAuth state, reminders, queue) → nothing for anon/authenticated
-- anon gets nothing: every screen needs a signed-in user.

-- Clear the defaults (truncate bypasses RLS; nobody outside the service role needs it).
revoke all on all tables in schema public from anon, authenticated;

grant select, insert, update, delete on
  profiles, bikes, gear_mappings, rides, components, component_installations, service_events,
  wear_measurements, cost_entries, snoozes, service_tasks, apns_devices
to authenticated;

grant select on
  provider_connections, component_wear, bike_stats, counted_rides, parts_bin, shoes
to authenticated;

-- Edge functions use the service role for sync, recompute and push.
grant all on all tables in schema public to service_role;

-- Same rule for tables added later: nothing by default, grant explicitly in their migration.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public grant all on tables to service_role;
