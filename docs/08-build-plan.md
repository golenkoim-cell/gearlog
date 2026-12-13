# 08 · Build plan

Each milestone ends with `npm test` + `npm run build` green and a short demo on the phone.

**M0 — Done in the starter pack**
Engine + 26 tests (incl. starter sets, seeded odometer) · schema + RLS + migration 2 (parts bin, upgrade, sign-in,
seeding, swap RPCs, all run on Postgres) · Strava functions incl. sign-in (type-checked) · web scaffold with dark +
light tokens, Garage + Cost screens on demo data, auth callback.

**M1 — All screens on demo data** (no backend needed) — *built 13 Dec 2026; visual check on a phone still to do*
Build 00 Welcome, 02 Bike, 03 Component, 04 Log service (sheet), 05 Service, 07 Rides, 08 Add component, 10 Add bike
(with starter set), 12 Parts bin, 06 Connect from the mockups, in both themes, using `demoRepo` (extend the Repo interface and fixture as needed). Add a "today" override for demo
mode. Done when every mockup screen is reachable by tapping, at 390 × 844, and matches its artboard.

**M2 — Backend live, single user**
Supabase project (EU) · run migrations · **auth: Sign in with Strava (`strava-auth`), Apple, email magic link** +
"add a second sign-in" prompt · implement `supabaseRepo` methods · writes for bikes (odometer from Strava or history
import), starter parts, `log_part_swap`, `install_from_bin`, cost entries, then `recompute`. **Spike first: Strava
sign-in from the installed PWA on iPhone** (docs/02 risks). Done when you can sign in with Strava and add your bikes
and parts in the live app.

**M3 — Strava sync**
Strava app (Single Player Mode) · deploy functions · push subscription · gear import + mapping UI · backfill · inbox
assignment · pg_cron jobs. Done when a real ride shows up and ages the right parts within a minute.

**M4 — Reminders**
VAPID keys · push opt-in screen (only offered when installed) · `sendReminders` · snooze · notification tap opens the
component. Done when a part crossing 90 % buzzes the phone once.

**M5 — Polish & hardening**
Offline: queue Log service writes and replay; skeleton loading; empty states (no bikes, no rides); error reporting;
lazy-load demo data; Lighthouse PWA check; accessibility pass (VoiceOver).

**M6 — Insights + share** (v1.1)
Insights screen from `bike_stats` across bikes; share card for cost per day.

**v2**: default components by bike model (spec data source decision first), Garmin direct.
**Later**: native SwiftUI client (docs/02), Strava capacity review for other riders.
