-- counted_rides was created as `select * from rides`; Postgres expands * when a view is created, so columns added
-- to rides later (activity_kind, from running_shoes) were missing from the view and app-data failed.
-- Re-create it to pick them up. Re-run this pattern whenever rides gains a column the app reads.
create or replace view counted_rides with (security_invoker = true) as
  select * from rides where deleted_at is null and duplicate_of is null;
