-- Every write the iOS app makes, as a signed-in user, plus row isolation between two users.
-- Run: supabase test db   (local stack from `supabase start`; rolls back, leaves no data)
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Two users. The auth trigger creates their profiles.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
select is((select count(*)::int from profiles where user_id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b')), 2, 'profiles created on sign-up');

-- Strava gear seen for A (as the sync worker writes it, service role).
insert into gear_mappings (user_id, provider, provider_gear_id, provider_gear_name, provider_distance_km, gear_kind)
values ('00000000-0000-0000-0000-00000000000a', 'strava', 'b123', 'ENVE Fray', 8412, 'bike'),
       ('00000000-0000-0000-0000-00000000000a', 'strava', 'g456', 'Evo SL', 1117.4, 'shoe');

-- ── act as A ──────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- create_bike: odometer from Strava, two starter parts
create temp table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated;
insert into ids values ('bike', create_bike(
  'ENVE Fray', 'gravel', '2024-03-14', 540000, '[]'::jsonb, 'b123', 'strava', 0,
  '[{"category":"chain","name":"Chain","rule_distance_km":3000},
    {"category":"sealant","name":"Tubeless sealant","rule_calendar_days":91}]'::jsonb));
select is((select starting_odometer_km from bikes where id = (select v from ids where k = 'bike')), 8412.0, 'create_bike: odometer from Strava gear');
select is((select count(*)::int from component_installations where bike_id = (select v from ids where k = 'bike')), 2, 'create_bike: starter parts installed');
select is((select bike_id from gear_mappings where provider_gear_id = 'b123'), (select v from ids where k = 'bike'), 'create_bike: Strava gear mapped');
select is((select amount_cents from cost_entries where bike_id = (select v from ids where k = 'bike') and kind = 'purchase'), 540000, 'create_bike: purchase cost booked');

-- add_component
insert into ids values ('pads', add_component((select v from ids where k = 'bike'), 'brake_pads', 'Brake pads · front', 2000, null, null, 0.9, now(), 150));
select is((select initial_distance_km from components where id = (select v from ids where k = 'pads')), 150.0, 'add_component: already-used km kept');
select v as pads from ids where k = 'pads' \gset

-- log_service: sealant top-up resets the counter and books a wear-part cost
select id as sealant from components where category = 'sealant' \gset
select lives_ok(format($$select log_service(%L, 'serviced', now(), 8412, 'self', 900)$$, :'sealant'), 'log_service serviced');
select is((select kind::text from cost_entries where component_id = :'sealant'), 'wear_part', 'sealant top-up is a wear-part cost');

-- log_service: chain check stores a reading, no reset
select id as chain from components where category = 'chain' \gset
select counter_reset_at as chain_reset from components where id = :'chain' \gset
select lives_ok(format($$select log_service(%L, 'inspected', now(), null, 'self', null, false, 0.5, '%%')$$, :'chain'), 'log_service inspected');
select is((select value from wear_measurements where component_id = :'chain'), 0.5, 'check: reading stored');
select is((select counter_reset_at from components where id = :'chain'), :'chain_reset'::timestamptz, 'check: counter untouched');

-- snooze_part by km and by days; snooze until next ride still allowed by the merged constraint
select lives_ok(format($$select snooze_part(%L, 50, null)$$, :'chain'), 'snooze_part by km');
select lives_ok(format($$select snooze_part(%L, null, 7)$$, :'chain'), 'snooze_part by days (overwrites)');
select ok((select until is not null and until_km is null from snoozes where component_id = :'chain'), 'snooze by days cleared the km limit');
select lives_ok(format($$insert into snoozes (component_id, user_id, until_next_ride) values (%L, '00000000-0000-0000-0000-00000000000a', true)$$, :'pads'), 'until-next-ride snooze accepted');
select throws_ok(format($$insert into snoozes (component_id, user_id) values (%L, '00000000-0000-0000-0000-00000000000a')$$, :'sealant'), '23514', null, 'snooze without an end rejected');

-- log_part_swap: old chain to the bin, new chain installed with its price
-- (now() is frozen inside one transaction; real swaps happen later than the install)
select lives_ok(format($$select log_part_swap(%L, 'replaced', 'Chain', 4200, 'bin', null, now() + interval '1 day')$$, :'chain'), 'log_part_swap to bin');
select is((select count(*)::int from parts_bin where id = :'chain'), 1, 'old chain is in the parts bin');
select is((select amount_cents from cost_entries where kind = 'wear_part' and label = 'Chain'), 4200, 'new chain cost booked');

-- install_from_bin puts it back on the bike
select lives_ok(format($$select install_from_bin(%L, %L, now() + interval '2 days')$$, :'chain', (select v from ids where k = 'bike')), 'install_from_bin');
select is((select count(*)::int from parts_bin where id = :'chain'), 0, 'chain left the bin');

-- create_shoe from Strava with its km
insert into ids values ('shoe', create_shoe('Evo SL', 800, 'adidas', null, 'road', '2026-04-01', 15000, 1117.4, 'g456'));
select is((select kind::text from bikes where id = (select v from ids where k = 'shoe')), 'shoe', 'create_shoe: shoe gear');
select is((select bike_id from gear_mappings where provider_gear_id = 'g456'), (select v from ids where k = 'shoe'), 'create_shoe: Strava shoe mapped');

-- profile settings (single-row update the Profile sheet makes)
update profiles set walks_wear_shoes = true where user_id = '00000000-0000-0000-0000-00000000000a';
select ok((select walks_wear_shoes from profiles where user_id = '00000000-0000-0000-0000-00000000000a'), 'profile settings update');

-- ── act as B ──────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from bikes), 0, 'B sees none of A''s gear');
select is((select count(*)::int from components), 0, 'B sees none of A''s parts');
select throws_ok(format($$select snooze_part(%L, 50, null)$$, :'pads'), 'P0001', 'part not found', 'B cannot snooze A''s part');

select * from finish();
rollback;
