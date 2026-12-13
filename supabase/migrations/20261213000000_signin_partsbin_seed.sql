-- Gearlog — migration 2
--  1. Sign in with Strava (OAuth state without a user yet)
--  2. Upgrade as its own service action; parts bin (removed parts keep their usage)
--  3. Odometer seeded from Strava's gear total (no full backfill needed)
--  4. Spare parts bought before they are fitted

-- 1 ── Sign in with Strava ─────────────────────────────────────────────────
-- A sign-in round trip starts before anyone is logged in, so user_id becomes optional.
alter table oauth_states alter column user_id drop not null;
alter table oauth_states add column purpose text not null default 'connect' check (purpose in ('connect', 'signin'));
alter table oauth_states add column redirect_to text;
alter table oauth_states add constraint connect_needs_user check (purpose = 'signin' or user_id is not null);

-- 2 ── Upgrade + parts bin ────────────────────────────────────────────────
alter type service_type add value if not exists 'upgraded';

-- Where a removed part went. NULL = still in use or in the parts bin.
create type retired_reason as enum ('scrapped', 'sold');
alter table components add column retired_reason retired_reason;
alter table components add constraint retired_reason_matches check ((retired_at is null) = (retired_reason is null));

-- A spare bought before it is fitted has no bike yet, so its price waits on the component and becomes
-- a cost_entry on the first bike it is installed on (see docs/05).
alter table components add column price_cents int check (price_cents >= 0);
alter table components add column purchased_on date;
alter table components add column cost_booked boolean not null default false;

-- Parts bin = not retired and not installed on any bike right now.
create view parts_bin with (security_invoker = true) as
  select c.*,
         (select i.bike_id from component_installations i
           where i.component_id = c.id order by i.installed_at desc limit 1) as last_bike_id,
         (select i.removed_at from component_installations i
           where i.component_id = c.id order by i.installed_at desc limit 1) as removed_at
  from components c
  where c.retired_at is null
    and not exists (
      select 1 from component_installations i
      where i.component_id = c.id and i.removed_at is null
    );

-- 3 ── Odometer seeded from Strava ────────────────────────────────────────
-- Strava keeps a running total per bike. Storing it on the gear row lets "Add bike" fill the odometer
-- instantly instead of importing years of rides.
alter table gear_mappings add column provider_distance_km numeric(9, 1);
alter table gear_mappings add column provider_distance_at timestamptz;

-- Ride counting starts here (default: purchase date = full backfill). Seeded bikes: the seed moment.
alter table bikes add column tracking_since timestamptz;
-- Km on the bike when the owner bought it (0 for new). Cost per km counts only km after this.
alter table bikes add column odometer_at_purchase_km numeric(9, 1) not null default 0;

-- 5 ── Atomic part swaps (called from Log service via RPC) ─────────────────
-- Replace (wear) or Upgrade one installed part in one transaction:
-- close the old installation, send the old part to bin/sold/scrap, create + install the new part,
-- write the service event and the cost entries. SECURITY INVOKER → RLS applies to every statement.
create function log_part_swap(
  p_old_component uuid,
  p_action text,                         -- 'replaced' | 'upgraded'
  p_new_name text,
  p_price_cents int default null,
  p_old_goes text default 'scrapped',     -- 'bin' | 'sold' | 'scrapped'
  p_sale_cents int default null,
  p_at timestamptz default now(),
  p_odometer_km numeric default null,
  p_done_by done_by default 'self',
  p_notes text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_old components%rowtype;
  v_inst component_installations%rowtype;
  v_new uuid;
  v_event uuid;
begin
  if p_action not in ('replaced', 'upgraded') then raise exception 'action must be replaced or upgraded'; end if;
  if p_old_goes not in ('bin', 'sold', 'scrapped') then raise exception 'old part must go to bin, sold or scrapped'; end if;

  select * into v_old from components where id = p_old_component;
  if not found then raise exception 'component not found'; end if;
  select * into v_inst from component_installations where component_id = p_old_component and removed_at is null;
  if not found then raise exception 'component is not installed on a bike'; end if;

  update component_installations set removed_at = p_at where id = v_inst.id;
  if p_old_goes <> 'bin' then
    update components set retired_at = p_at, retired_reason = p_old_goes::retired_reason where id = v_old.id;
  end if;

  insert into components (user_id, category, name, rule_distance_km, rule_moving_hours, rule_calendar_days,
                          notify_at, counter_reset_at, price_cents, purchased_on, cost_booked)
  values (v_old.user_id, v_old.category, p_new_name, v_old.rule_distance_km, v_old.rule_moving_hours,
          v_old.rule_calendar_days, v_old.notify_at, p_at, p_price_cents, p_at::date, p_price_cents is not null)
  returning id into v_new;
  update components set replaced_by = v_new where id = v_old.id;
  insert into component_installations (user_id, component_id, bike_id, installed_at)
  values (v_old.user_id, v_new, v_inst.bike_id, p_at);

  insert into service_events (user_id, bike_id, component_id, new_component_id, type, performed_at, odometer_km, done_by, notes)
  values (v_old.user_id, v_inst.bike_id, v_old.id, v_new, p_action::service_type, p_at, p_odometer_km, p_done_by, p_notes)
  returning id into v_event;

  if p_price_cents is not null then
    insert into cost_entries (user_id, bike_id, component_id, service_event_id, kind, amount_cents, occurred_on, label)
    values (v_old.user_id, v_inst.bike_id, v_new, v_event,
            case when p_action = 'upgraded' then 'upgrade'::cost_kind else 'wear_part'::cost_kind end,
            p_price_cents, p_at::date, p_new_name);
  end if;
  if p_old_goes = 'sold' and coalesce(p_sale_cents, 0) > 0 then
    insert into cost_entries (user_id, bike_id, component_id, service_event_id, kind, amount_cents, occurred_on, label)
    values (v_old.user_id, v_inst.bike_id, v_old.id, v_event, 'sale', p_sale_cents, p_at::date, 'Sold ' || v_old.name);
  end if;
  return v_new;
end $$;

-- Put a part from the parts bin on a bike. A spare whose price was never booked is booked now,
-- on this bike (p_cost_kind: 'wear_part' for consumables, 'upgrade' for anything better than stock).
create function install_from_bin(
  p_component uuid,
  p_bike uuid,
  p_at timestamptz default now(),
  p_cost_kind cost_kind default 'wear_part'
) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_c components%rowtype;
begin
  select * into v_c from components where id = p_component and retired_at is null;
  if not found then raise exception 'part not found or already retired'; end if;
  if exists (select 1 from component_installations where component_id = p_component and removed_at is null) then
    raise exception 'part is already installed';
  end if;
  insert into component_installations (user_id, component_id, bike_id, installed_at) values (v_c.user_id, p_component, p_bike, p_at);
  if v_c.price_cents is not null and not v_c.cost_booked then
    insert into cost_entries (user_id, bike_id, component_id, kind, amount_cents, occurred_on, label)
    values (v_c.user_id, p_bike, p_component, p_cost_kind, v_c.price_cents, coalesce(v_c.purchased_on, p_at::date), v_c.name);
    update components set cost_booked = true where id = p_component;
  end if;
end $$;

revoke execute on function log_part_swap(uuid, text, text, int, text, int, timestamptz, numeric, done_by, text) from public, anon;
revoke execute on function install_from_bin(uuid, uuid, timestamptz, cost_kind) from public, anon;
grant execute on function log_part_swap(uuid, text, text, int, text, int, timestamptz, numeric, done_by, text) to authenticated;
grant execute on function install_from_bin(uuid, uuid, timestamptz, cost_kind) to authenticated;
