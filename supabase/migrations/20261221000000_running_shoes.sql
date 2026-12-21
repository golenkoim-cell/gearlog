-- Gearlog — migration 3: running shoes
-- A shoe is gear of kind 'shoe' in the bikes table, with ONE implicit component (category 'shoe') that
-- carries its retirement target. Activities, wear, reminders and cost per km/day reuse everything bikes use.
-- (The table keeps the name `bikes`; read it as "gear". View `shoes` for convenience.)

create type gear_kind as enum ('bike', 'shoe');
alter type component_category add value if not exists 'shoe';

alter table bikes add column kind gear_kind not null default 'bike';
alter table bikes add column brand text;
alter table bikes add column model text;
alter table bikes add column surface text check (surface in ('road', 'trail', 'track', 'mixed'));
alter table bikes add constraint surface_only_for_shoes check (kind = 'shoe' or surface is null);

alter table gear_mappings add column gear_kind gear_kind not null default 'bike';
alter table gear_mappings add column provider_retired boolean not null default false;

alter table rides add column activity_kind text not null default 'ride' check (activity_kind in ('ride', 'run', 'walk'));
alter table profiles add column walks_wear_shoes boolean not null default false;

create view shoes with (security_invoker = true) as
  select * from bikes where kind = 'shoe';

-- Create a pair of shoes in one transaction: the gear row, its implicit 'shoe' component with the
-- retirement target, the installation, and (if a price is given) the purchase cost entry.
-- p_starting_km: Strava's total for this gear when it already has runs (tracking starts now, no backfill).
create function create_shoe(
  p_name text,
  p_retire_at_km numeric,
  p_brand text default null,
  p_model text default null,
  p_surface text default 'road',
  p_since date default current_date,
  p_price_cents int default null,
  p_starting_km numeric default 0,
  p_strava_gear_id text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_shoe uuid;
  v_part uuid;
  v_tracking timestamptz := case when p_starting_km > 0 then now() else p_since::timestamptz end;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  insert into bikes (user_id, kind, name, brand, model, surface, purchased_at, starting_odometer_km, tracking_since)
  values (v_user, 'shoe', p_name, p_brand, p_model, p_surface, p_since, p_starting_km, v_tracking)
  returning id into v_shoe;

  -- The shoe's wear clock. initial_distance_km carries Strava's existing total so wear starts where it is.
  insert into components (user_id, category, name, rule_distance_km, counter_reset_at, initial_distance_km)
  values (v_user, 'shoe', p_name, p_retire_at_km, v_tracking, p_starting_km)
  returning id into v_part;
  insert into component_installations (user_id, component_id, bike_id, installed_at)
  values (v_user, v_part, v_shoe, v_tracking);

  if p_price_cents is not null then
    insert into cost_entries (user_id, bike_id, kind, amount_cents, occurred_on, label)
    values (v_user, v_shoe, 'purchase', p_price_cents, p_since, p_name);
  end if;
  if p_strava_gear_id is not null then
    update gear_mappings set bike_id = v_shoe
    where user_id = v_user and provider = 'strava' and provider_gear_id = p_strava_gear_id;
  end if;
  return v_shoe;
end $$;

revoke execute on function create_shoe(text, numeric, text, text, text, date, int, numeric, text) from public, anon;
grant execute on function create_shoe(text, numeric, text, text, text, date, int, numeric, text) to authenticated;
