-- Gearlog — migration 4 (M3): scheduled jobs (docs/02-architecture.md → Scheduling).
-- Needs two Vault secrets, created once by the owner in the SQL editor (values never in git):
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<legacy service_role key>', 'service_role_key');
-- cron.schedule() with an existing job name replaces it, so this file is safe to re-run.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Drain sync_jobs every minute (gear import, backfill, activity upserts from the webhook).
select cron.schedule('sync-worker', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/sync-worker',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  ) $$);

-- Strava sends no event for gear-only edits: re-read the last 14 days nightly and fix bike assignments.
select cron.schedule('gear-reconcile', '17 3 * * *', $$
  insert into sync_jobs (user_id, kind, payload)
  select user_id, 'gear_reconcile', jsonb_build_object('connectionId', id)
  from provider_connections where provider = 'strava' and status = 'active' $$);

-- Calendar rules (sealant, bar tape) advance without rides: recompute every active bike daily.
select cron.schedule('daily-recompute', '7 4 * * *', $$
  insert into sync_jobs (user_id, kind, payload)
  select user_id, 'recompute_bike', jsonb_build_object('bikeId', id) from bikes where retired_at is null $$);

-- Keep the job log small: finished jobs older than 14 days, cron run history older than 7 days.
select cron.schedule('cleanup', '37 4 * * *', $$
  delete from sync_jobs where status = 'done' and created_at < now() - interval '14 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
