-- Gearlog — migration 3 (M1 screens)
--  1. Bike notes (Bike detail → Specs) and "match bikes by Strava gear" setting
--  2. Snooze "until next ride"
--  3. Follow-up tasks ("Also check cassette")
--  4. RPCs so every multi-row write stays one transaction:
--     log_service (Service / Check), complete_task, add_component, create_bike

-- 1 ── Bike notes, settings ────────────────────────────────────────────────
alter table bikes add column specs text not null default '';
alter table profiles add column match_by_gear boolean not null default true;

-- 2 ── Snooze until next ride ──────────────────────────────────────────────
-- until = null + until_next_ride: recompute clears it once a ride on the bike starts after created_at.
alter table snoozes alter column until drop not null;
alter table snoozes add column until_next_ride boolean not null default false;
alter table snoozes add column created_at timestamptz not null default now();
alter table snoozes add constraint snooze_has_an_end check (until is not null or until_next_ride);

-- 3 ── Follow-up tasks ─────────────────────────────────────────────────────
create table service_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  bike_id uuid not null references bikes on delete cascade,
  component_id uuid references components on delete set null,
  title text not null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index on service_tasks (user_id) where done_at is null;
alter table service_tasks enable row level security;
create policy own_rows on service_tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 4 ── RPCs (SECURITY INVOKER → RLS applies to every statement) ─────────────

-- Service (reset the same part's counter, e.g. sealant top-up, fork lower service) or Check (wear reading).
-- Replace / Upgrade stay in log_part_swap.
create function log_service(
  p_component uuid,
  p_action text,                          -- 'serviced' | 'inspected'
  p_at timestamptz default now(),
  p_odometer_km numeric default null,
  p_done_by done_by default 'self',
  p_price_cents int default null,
  p_reset boolean default true,
  p_reading numeric default null,
  p_unit text default '%',
  p_replace_at numeric default null,
  p_notes text default null,
  p_follow_up uuid default null,           -- component to "also check" → service_tasks row
  p_photo_paths text[] default '{}'
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_c components%rowtype;
  v_bike uuid;
  v_event uuid;
  v_other components%rowtype;
begin
  if p_action not in ('serviced', 'inspected') then raise exception 'action must be serviced or inspected'; end if;
  select * into v_c from components where id = p_component and retired_at is null;
  if not found then raise exception 'component not found'; end if;
  select bike_id into v_bike from component_installations where component_id = p_component and removed_at is null;
  if v_bike is null then raise exception 'component is not installed on a bike'; end if;

  insert into service_events (user_id, bike_id, component_id, type, performed_at, odometer_km, done_by, notes, photo_paths)
  values (v_c.user_id, v_bike, v_c.id, p_action::service_type, p_at, p_odometer_km, p_done_by, p_notes, p_photo_paths)
  returning id into v_event;

  if p_action = 'serviced' then
    if p_reset then
      update components set counter_reset_at = p_at, initial_distance_km = 0, initial_moving_hours = 0, initial_days = 0
      where id = v_c.id;
      delete from snoozes where component_id = v_c.id;
    end if;
    if p_price_cents is not null then
      insert into cost_entries (user_id, bike_id, component_id, service_event_id, kind, amount_cents, occurred_on, label)
      values (v_c.user_id, v_bike, v_c.id, v_event,
              case when v_c.category = 'sealant' then 'wear_part'::cost_kind else 'service'::cost_kind end,
              p_price_cents, p_at::date,
              case when v_c.category = 'sealant' then 'Sealant top-up' else v_c.name || ' service' end);
    end if;
  elsif p_reading is not null then
    insert into wear_measurements (user_id, component_id, measured_at, value, unit, replace_at)
    values (v_c.user_id, v_c.id, p_at, p_reading, p_unit, p_replace_at);
  end if;

  if p_follow_up is not null then
    select * into v_other from components where id = p_follow_up;
    if found then
      insert into service_tasks (user_id, bike_id, component_id, title)
      values (v_c.user_id, v_bike, v_other.id, 'Check ' || lower(v_other.name));
    end if;
  end if;
  return v_event;
end $$;

-- Tick off a follow-up: close the task and log the inspection.
create function complete_task(p_task uuid, p_odometer_km numeric default null) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_t service_tasks%rowtype;
begin
  update service_tasks set done_at = now() where id = p_task and done_at is null returning * into v_t;
  if not found then return; end if;
  insert into service_events (user_id, bike_id, component_id, type, performed_at, odometer_km)
  values (v_t.user_id, v_t.bike_id, v_t.component_id, 'inspected', now(), p_odometer_km);
end $$;

-- Add component: the part and its installation together.
create function add_component(
  p_bike uuid,
  p_category component_category,
  p_name text,
  p_rule_distance_km numeric,
  p_rule_moving_hours numeric,
  p_rule_calendar_days int,
  p_notify_at numeric,
  p_installed_at timestamptz,
  p_initial_distance_km numeric default 0
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if not exists (select 1 from bikes where id = p_bike) then raise exception 'bike not found'; end if;
  insert into components (user_id, category, name, rule_distance_km, rule_moving_hours, rule_calendar_days, notify_at,
                          counter_reset_at, initial_distance_km, cost_booked)
  values (v_user, p_category, p_name, p_rule_distance_km, p_rule_moving_hours, p_rule_calendar_days, p_notify_at,
          p_installed_at, coalesce(p_initial_distance_km, 0), true)
  returning id into v_id;
  insert into component_installations (user_id, component_id, bike_id, installed_at) values (v_user, v_id, p_bike, p_installed_at);
  return v_id;
end $$;

-- Add bike: bike, purchase (or 0 € purchase + build parts as upgrades, docs/05), Strava gear link + odometer seed,
-- starter parts. p_parts = [{category, name, rule_distance_km, rule_moving_hours, rule_calendar_days, used_km}].
create function create_bike(
  p_name text,
  p_type bike_type,
  p_purchased_at date,
  p_price_cents int,
  p_build_parts jsonb default '[]',        -- [{label, price_cents}] when built from parts
  p_gear_id text default null,
  p_odometer text default 'manual',        -- 'strava' | 'history' | 'manual'
  p_odometer_km numeric default 0,
  p_parts jsonb default '[]',
  p_photo_path text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_user uuid := (select auth.uid());
  v_bike uuid;
  v_gear gear_mappings%rowtype;
  v_start numeric := coalesce(p_odometer_km, 0);
  v_since timestamptz := now();
  v_part jsonb;
  v_comp uuid;
  v_built boolean := jsonb_array_length(coalesce(p_build_parts, '[]')) > 0;
begin
  if p_gear_id is not null then
    select * into v_gear from gear_mappings where provider = 'strava' and provider_gear_id = p_gear_id;
    if not found then raise exception 'Strava gear not found'; end if;
    if p_odometer = 'strava' then v_start := coalesce(v_gear.provider_distance_km, 0); end if;
  end if;
  if p_odometer = 'history' then
    v_start := 0;
    v_since := p_purchased_at::timestamptz;
  end if;

  insert into bikes (user_id, name, type, purchased_at, starting_odometer_km, tracking_since, photo_path,
                     sort_order)
  values (v_user, p_name, p_type, p_purchased_at, v_start, v_since, p_photo_path,
          coalesce((select max(sort_order) + 1 from bikes), 0))
  returning id into v_bike;

  insert into cost_entries (user_id, bike_id, kind, amount_cents, occurred_on, label)
  values (v_user, v_bike, 'purchase', case when v_built then 0 else coalesce(p_price_cents, 0) end, p_purchased_at,
          case when v_built then 'Built from parts' else 'Bought new' end);
  if v_built then
    insert into cost_entries (user_id, bike_id, kind, amount_cents, occurred_on, label)
    select v_user, v_bike, 'upgrade', (x->>'price_cents')::int, p_purchased_at, x->>'label'
    from jsonb_array_elements(p_build_parts) x
    where coalesce((x->>'price_cents')::int, 0) > 0;
  end if;

  if p_gear_id is not null then
    update gear_mappings set bike_id = v_bike, is_indoor = false where id = v_gear.id;
  end if;

  for v_part in select * from jsonb_array_elements(coalesce(p_parts, '[]')) loop
    insert into components (user_id, category, name, rule_distance_km, rule_moving_hours, rule_calendar_days,
                            counter_reset_at, initial_distance_km, cost_booked)
    values (v_user, (v_part->>'category')::component_category, v_part->>'name',
            (v_part->>'rule_distance_km')::numeric, (v_part->>'rule_moving_hours')::numeric, (v_part->>'rule_calendar_days')::int,
            now(), coalesce((v_part->>'used_km')::numeric, 0), true)
    returning id into v_comp;
    insert into component_installations (user_id, component_id, bike_id, installed_at) values (v_user, v_comp, v_bike, now());
  end loop;
  return v_bike;
end $$;

revoke execute on function log_service(uuid, text, timestamptz, numeric, done_by, int, boolean, numeric, text, numeric, text, uuid, text[]) from public, anon;
revoke execute on function complete_task(uuid, numeric) from public, anon;
revoke execute on function add_component(uuid, component_category, text, numeric, numeric, int, numeric, timestamptz, numeric) from public, anon;
revoke execute on function create_bike(text, bike_type, date, int, jsonb, text, text, numeric, jsonb, text) from public, anon;
grant execute on function log_service(uuid, text, timestamptz, numeric, done_by, int, boolean, numeric, text, numeric, text, uuid, text[]) to authenticated;
grant execute on function complete_task(uuid, numeric) to authenticated;
grant execute on function add_component(uuid, component_category, text, numeric, numeric, int, numeric, timestamptz, numeric) to authenticated;
grant execute on function create_bike(text, bike_type, date, int, jsonb, text, text, numeric, jsonb, text) to authenticated;
