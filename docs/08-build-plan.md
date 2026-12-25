# 08 · Build plan (iOS)

Each milestone ends with `npm test` green, the app building in Xcode with no warnings you added, and a short demo on
the phone.

**M0 — Done in the starter pack**
Engine + view models + tests · `app-data` endpoint · migrations incl. `apns_devices` and km snooze · APNs sender ·
Strava sign-in/connect returning to `gearlog://` · SwiftUI project: GearlogKit, app shell, Garage/Part/Cost reference
screens, Bike/Service/Shoes/Welcome/Replace built, widget, push + auth services. **Not compiled.**

**M1 — Compiles, every screen on demo data** (no backend needed)
Status 21 Dec 2026: steps 1, 3 and 4 done — compiles with no warnings, GearlogKit tests green, every screen built
on demo data with view models + tests (`activity`, `partsBin`, `profile`, `addBike`, `addPart`, `log`). Left: step 2
on a real iPhone, and a side-by-side pass against each mockup (demo launch arg `-screen <name>` opens any screen).
1. `xcodegen generate`, fix compile errors (keep the structure), `swift test` in GearlogKit green.
2. Run on simulator + your iPhone in demo mode; compare each screen to its `ios-*` mockup in light and dark.
3. Build the TODO screens from the web mockups restyled: Add bike (with starter set + Strava odometer), Add part &
   rule, Parts bin, Profile & connections, Activity (inbox + gear mapping). Add view models + tests for each first.
4. Service and Check modes in the Replace sheet.
Done when every mockup screen is reachable by tapping and matches its artboard.

**M2 — Backend live, single user**
Status 22 Dec 2026 (paused here): verified end to end on the LOCAL stack — 8 migrations, `npm run test:db` (27 pgTAP
checks), `npm run smoke` (21 checks), `deno check` on all functions. Not deployed: the Supabase project `gearlog`
(yyniwmcqokpbpohwufhe, eu-west-1) is paused. To resume: restore it in the dashboard → `supabase migration list` →
`supabase db push` (5 new migrations: running_shoes, m3_schedules, ios_push_snooze, counted_rides_columns,
explicit_grants) → `supabase functions deploy` (all six) → set APNs secrets → Secrets.xcconfig with the Team ID.
Status 25 Dec 2026: project restored; `supabase db push` applied all 5 migrations (8/8 remote); all six functions
deployed. `ios/Config/Secrets.xcconfig` (git-ignored) points at the live project. Still to do: `GEARLOG_TEAM_ID`,
APNs secrets (APNS_KEY_P8, APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID), Auth redirect URLs (
`gearlog://auth/callback`, `gearlog://connect`) in the dashboard, then sign in on the device. `APP_ORIGIN` is a web-era secret (CORS + web
redirect only); `STRAVA_SUBSCRIPTION_ID` arrives with M3.
Sign in with Apple is postponed: the Welcome button is hidden (`WelcomeView.appleSignInEnabled = false`); sign in with
Strava or email. M2 is done when Strava sign-in on the device shows real bikes.
25 Dec 2026, later: the device build signs in against the live project and shows the bike saved by the web app.
The App Group is now `group.app.gearlog.Gearlog`: `group.app.gearlog` belongs to another team.
Local stack note: `mv supabase/.temp/rest-version supabase/.temp/rest-version.bak` was needed (cached PostgREST v17.1
has no image); `supabase link` rewrites it.
Supabase project (EU) · migrations · deploy functions · Auth: Apple (bundle id as client id), email redirect
`gearlog://auth/callback` · Strava sign-in and connect from the device · `LiveRepository` for every view and RPC.
Done when you sign in with Apple, connect Strava and see your real bikes.

**M3 — Strava sync**
Strava app (Single Player Mode) · push subscription · gear import + mapping · backfill · inbox · pg_cron jobs.
Done when a real ride shows up and ages the right parts within a minute.

**M4 — Notifications & widget**
APNs key in secrets · permission prompt after the first part is set up · `sendReminders` → device · actions
(Log replacement, Remind in 50 km, Retire) · tap opens the part · silent push after sync refreshes the widget.
Done when a part crossing 90 % buzzes the phone once and the Lock Screen widget updates without opening the app.

**M5 — TestFlight**
App icon variants (dark/tinted), privacy manifest + App Privacy answers (Strava data, email), Sign in with Apple
review note, account deletion in Profile (App Review requirement), Strava attribution, crash reporting, VoiceOver and
Dynamic Type pass. Upload to TestFlight; ride with it for two weeks.

**M6 — Insights + share** (v1.1)
Insights across bikes, share card for cost per day, Live Activity during a ride (maybe).

**v2**: default components by bike model (spec data source decision first), Garmin direct, App Store release
(needs Strava capacity review for other riders).
