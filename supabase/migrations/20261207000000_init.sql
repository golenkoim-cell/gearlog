-- Gearlog — initial schema.
-- Conventions: every user-owned row has user_id; RLS on every table; money in integer cents;
-- distances in metres from providers, km (numeric) in our own tables; timestamps are timestamptz (UTC).
-- Tables marked SERVICE-ONLY have RLS enabled and no policies for `authenticated`: only edge functions
-- (service role) touch them.

create extension if not exists btree_gist;

-- ───────────────────────────────── enums ─────────────────────────────────
create type bike_type as enum ('road', 'gravel', 'mountain', 'commute', 'other');
create type provider as enum ('strava', 'garmin');
create type ride_source as enum ('strava', 'garmin', 'manual');
create type component_category as enum (
  'chain', 'cassette', 'chainring', 'derailleur', 'bottom_bracket', 'tyre', 'sealant', 'wheel',
  'brake_pads', 'rotor', 'fork', 'shock', 'dropper', 'bar_tape', 'cables', 'headset', 'other'
);
create type service_type as enum ('replaced', 'serviced', 'inspected');
create type done_by as enum ('self', 'shop');
create type cost_kind as enum ('purchase', 'upgrade', 'wear_part', 'service', 'sale');
create type wear_status as enum ('ok', 'watch', 'due_soon', 'overdue');
create type wear_trigger as enum ('distance', 'moving_time', 'calendar');
create type job_kind as enum ('activity_upsert', 'activity_delete', 'athlete_deauth', 'backfill', 'gear_import', 'gear_reconcile', 'recompute_bike');
create type job_status as enum ('queued', 'running', 'done', 'failed');

-- ───────────────────────────────── profile ───────────────────────────────
create table profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text,
  timezone text not null default 'Europe/Berlin',
  currency char(3) not null default 'EUR',
  indoor_drivetrain_only boolean not null default true,
  backfill_past_rides boolean not null default false,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── connections ───────────────────────────────
-- Visible to the user (status only).
create table provider_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  provider provider not null,
  provider_athlete_id text not null,
  scopes text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'revoked', 'error')),
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_athlete_id),
  unique (user_id, provider)
);

-- SERVICE-ONLY. OAuth tokens never leave the backend.
create table provider_tokens (
  connection_id uuid primary key references provider_connections on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- SERVICE-ONLY. CSRF state for the OAuth round trip.
create table oauth_states (
  state text primary key,
  user_id uuid not null references auth.users on delete cascade,
  provider provider not null,
  created_at timestamptz not null default now()
);

-- ───────────────────────────────── bikes ─────────────────────────────────
create table bikes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null,
  type bike_type not null default 'other',
  purchased_at date not null,
  starting_odometer_km numeric(9, 1) not null default 0,
  photo_path text,
  retired_at date,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index on bikes (user_id);

-- Strava/Garmin gear → bike. bike_id null = ignore rides with this gear.
create table gear_mappings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  provider provider not null,
  provider_gear_id text not null,
  provider_gear_name text,
  bike_id uuid references bikes on delete set null,
  is_indoor boolean not null default false,
  unique (user_id, provider, provider_gear_id)
);

-- ───────────────────────────────── rides ─────────────────────────────────
create table rides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  bike_id uuid references bikes on delete set null,
  source ride_source not null,
  provider_activity_id text,
  provider_gear_id text,
  name text,
  sport_type text,
  started_at timestamptz not null,
  distance_km numeric(8, 2) not null check (distance_km >= 0),
  moving_seconds int not null check (moving_seconds >= 0),
  elevation_m int,
  indoor boolean not null default false,
  -- Set when this ride is a copy of another source's ride (Garmin + Strava). Duplicates never count.
  duplicate_of uuid references rides on delete set null,
  -- True when the user picked the bike by hand: gear reconciliation must not overwrite it.
  bike_locked boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (source, provider_activity_id)
);
create index on rides (user_id, started_at desc);
create index on rides (bike_id, started_at);
create index rides_unassigned on rides (user_id) where bike_id is null and deleted_at is null and duplicate_of is null;

-- The only ride view the engine reads.
create view counted_rides with (security_invoker = true) as
  select * from rides where deleted_at is null and duplicate_of is null;

-- ───────────────────────────── components ────────────────────────────────
-- A component is one physical part over one life. Replacing a chain = retire the old row, create a new one.
-- A service that resets the clock without a new part (sealant top-up) updates counter_reset_at.
create table components (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  category component_category not null,
  name text not null,
  brand text,
  model text,
  rule_distance_km numeric(8, 1) check (rule_distance_km > 0),
  rule_moving_hours numeric(7, 1) check (rule_moving_hours > 0),
  rule_calendar_days int check (rule_calendar_days > 0),
  notify_at numeric(3, 2) not null default 0.90 check (notify_at > 0 and notify_at <= 1),
  counter_reset_at timestamptz not null,
  initial_distance_km numeric(8, 1) not null default 0,
  initial_moving_hours numeric(7, 1) not null default 0,
  initial_days int not null default 0,
  replaced_by uuid references components on delete set null,
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  constraint has_a_limit check (num_nonnulls(rule_distance_km, rule_moving_hours, rule_calendar_days) > 0)
);
create index on components (user_id) where retired_at is null;

create table component_installations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  component_id uuid not null references components on delete cascade,
  bike_id uuid not null references bikes on delete cascade,
  installed_at timestamptz not null,
  removed_at timestamptz,
  check (removed_at is null or removed_at > installed_at),
  -- A part can only be on one bike at a time.
  exclude using gist (
    component_id with =,
    tstzrange(installed_at, coalesce(removed_at, 'infinity')) with &&
  )
);
create index on component_installations (bike_id);

-- ────────────────────────── service, checks, cost ────────────────────────
create table service_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  bike_id uuid not null references bikes on delete cascade,
  component_id uuid references components on delete set null,
  new_component_id uuid references components on delete set null,
  type service_type not null,
  performed_at timestamptz not null,
  odometer_km numeric(9, 1),
  done_by done_by not null default 'self',
  notes text,
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index on service_events (bike_id, performed_at desc);

create table wear_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  component_id uuid not null references components on delete cascade,
  measured_at timestamptz not null default now(),
  value numeric(5, 2) not null,
  unit text not null default '%',
  replace_at numeric(5, 2)
);

create table cost_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  bike_id uuid not null references bikes on delete cascade,
  component_id uuid references components on delete set null,
  service_event_id uuid references service_events on delete set null,
  kind cost_kind not null,
  amount_cents int not null check (amount_cents >= 0),
  currency char(3) not null default 'EUR',
  occurred_on date not null,
  label text not null,
  created_at timestamptz not null default now()
);
create index on cost_entries (bike_id, occurred_on);
-- One purchase entry per bike.
create unique index one_purchase_per_bike on cost_entries (bike_id) where kind = 'purchase';

-- ───────────────────── computed caches (written by engine) ────────────────
-- Read-only for the user; the recompute function owns them.
create table component_wear (
  component_id uuid primary key references components on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  bike_id uuid references bikes on delete cascade,
  computed_at timestamptz not null default now(),
  distance_km numeric(9, 1) not null,
  moving_hours numeric(8, 1) not null,
  days int not null,
  progress numeric(6, 4) not null,
  limiting wear_trigger not null,
  status wear_status not null,
  due_date date,
  due_trigger wear_trigger
);
create index on component_wear (user_id, status);

create table bike_stats (
  bike_id uuid primary key references bikes on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  computed_at timestamptz not null default now(),
  odometer_km numeric(9, 1) not null,
  moving_hours numeric(8, 1) not null,
  health int not null,
  attention_count int not null,
  pace_km_per_week numeric(7, 1),
  -- { all: CostOfOwnership, bike_and_upgrades: …, yearAgo: {…}, series: CostPoint[] }
  cost jsonb not null default '{}'
);

-- ─────────────────────── push + reminders + jobs ─────────────────────────
-- Web Push subscriptions (one per installed device/browser).
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- SERVICE-ONLY. One reminder per component per threshold per life.
create table reminders_sent (
  component_id uuid not null references components on delete cascade,
  status wear_status not null,
  sent_at timestamptz not null default now(),
  primary key (component_id, status)
);

create table snoozes (
  component_id uuid primary key references components on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  until timestamptz not null
);

-- SERVICE-ONLY. Work queue for provider sync. Webhooks enqueue, sync-worker drains.
create table sync_jobs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users on delete cascade,
  kind job_kind not null,
  payload jsonb not null default '{}',
  status job_status not null default 'queued',
  attempts int not null default 0,
  last_error text,
  run_after timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index sync_jobs_ready on sync_jobs (run_after) where status = 'queued';

-- Claim up to n jobs atomically (sync-worker calls this via RPC with the service role).
create function claim_sync_jobs(n int default 10)
returns setof sync_jobs
language sql
security definer
set search_path = public
as $$
  update sync_jobs set status = 'running', attempts = attempts + 1
  where id in (
    select id from sync_jobs
    where status = 'queued' and run_after <= now()
    order by run_after
    limit n
    for update skip locked
  )
  returning *;
$$;
revoke all on function claim_sync_jobs(int) from public, anon, authenticated;

-- ───────────────────────────────── RLS ───────────────────────────────────
alter table profiles enable row level security;
alter table provider_connections enable row level security;
alter table provider_tokens enable row level security;
alter table oauth_states enable row level security;
alter table bikes enable row level security;
alter table gear_mappings enable row level security;
alter table rides enable row level security;
alter table components enable row level security;
alter table component_installations enable row level security;
alter table service_events enable row level security;
alter table wear_measurements enable row level security;
alter table cost_entries enable row level security;
alter table component_wear enable row level security;
alter table bike_stats enable row level security;
alter table push_subscriptions enable row level security;
alter table reminders_sent enable row level security;
alter table snoozes enable row level security;
alter table sync_jobs enable row level security;

-- Full access to own rows.
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'bikes', 'gear_mappings', 'rides', 'components', 'component_installations',
    'service_events', 'wear_measurements', 'cost_entries', 'push_subscriptions', 'snoozes'
  ] loop
    execute format(
      'create policy own_rows on %I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Read-only for the user.
create policy read_own on provider_connections for select to authenticated using (user_id = (select auth.uid()));
create policy read_own on component_wear for select to authenticated using (user_id = (select auth.uid()));
create policy read_own on bike_stats for select to authenticated using (user_id = (select auth.uid()));
-- provider_tokens, oauth_states, reminders_sent, sync_jobs: no policies → service role only.

-- ──────────────────────────── realtime + storage ─────────────────────────
alter publication supabase_realtime add table component_wear, bike_stats, rides;

insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
  on conflict (id) do nothing;
create policy photos_own on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Create a profile row for every new user.
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();
