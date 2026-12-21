-- Gearlog — migration 4: native iOS
--  1. APNs device tokens (replaces Web Push subscriptions)
--  2. Snooze by distance ("Remind in 50 km") as well as by date

-- 1 ── APNs ────────────────────────────────────────────────────────────────
create table apns_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  token text not null unique,
  environment text not null default 'production' check (environment in ('sandbox', 'production')),
  bundle_id text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index on apns_devices (user_id);
alter table apns_devices enable row level security;
create policy own_rows on apns_devices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop table if exists push_subscriptions;

-- 2 ── Snooze by km or date ───────────────────────────────────────────────
-- `until` is already nullable (m1_screens); a snooze ends by date, by km, or at the next ride.
alter table snoozes add column until_km numeric(9, 1);
alter table snoozes drop constraint snooze_has_an_end;
alter table snoozes add constraint snooze_has_an_end check (until is not null or until_km is not null or until_next_ride);

-- Notification action "Remind in 50 km" and the Snooze button call this.
-- SECURITY DEFINER because it also clears reminders_sent (service-only) so the reminder can fire again
-- once the snooze runs out; ownership is checked explicitly first.
create function snooze_part(p_component uuid, p_km numeric default null, p_days int default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_used numeric;
begin
  if not exists (select 1 from components where id = p_component and user_id = auth.uid()) then
    raise exception 'part not found';
  end if;
  if p_km is null and p_days is null then raise exception 'give km or days'; end if;
  select distance_km into v_used from component_wear where component_id = p_component;

  insert into snoozes (component_id, user_id, until, until_km)
  values (
    p_component,
    auth.uid(),
    case when p_days is not null then now() + make_interval(days => p_days) end,
    case when p_km is not null then coalesce(v_used, 0) + p_km end
  )
  on conflict (component_id) do update
    set until = excluded.until, until_km = excluded.until_km, until_next_ride = false, created_at = now();

  delete from reminders_sent where component_id = p_component;
end $$;

revoke execute on function snooze_part(uuid, numeric, int) from public, anon;
grant execute on function snooze_part(uuid, numeric, int) to authenticated;
