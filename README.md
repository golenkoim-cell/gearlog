# Gearlog — iOS starter pack

Everything Claude Code needs to build the native iPhone app: spec, architecture, rules, a tested domain engine and
view models, the database schema, edge functions (incl. APNs), and a SwiftUI project with every main screen scaffolded.

```
CLAUDE.md                         ← start here (Claude Code reads it automatically)
docs/                             ← spec, architecture, data model, wear + cost rules, integrations, design, build plan
mockups/                          ← ios-*.dc.html per screen (+ web/ for screens the iOS set doesn't draw)
fixtures/                         ← ENVE Fray + real Strava shoes; source of every mockup number
scripts/export-previews.ts        ← fixtures → engine → view models → preview-data.json for SwiftUI
supabase/
  migrations/                     ← schema, RLS, queue, parts bin, shoes, APNs devices, km snooze
  functions/_shared/domain/       ← domain engine + tests
  functions/_shared/viewmodels.ts ← screen JSON (tested) — what the app decodes
  functions/app-data|recompute|strava-auth|strava-oauth|strava-webhook|sync-worker/
ios/
  project.yml                     ← XcodeGen spec (app + widget, Supabase package, entitlements)
  Packages/GearlogKit/            ← models, formatting, tokens, BikeArt, preview data, widget store + tests
  Gearlog/                        ← app: App/, Services/ (repo, auth, push), Components/, Features/
  GearlogWidgets/                 ← Lock Screen + Home Screen widget
```

## What's verified
- `npm test` — engine, view models (Garage, Bike, Part, Cost, Shoes, Service, Widget) and Strava mapping.
- `npm run previews` writes the preview JSON the SwiftUI previews and demo mode use.
- `deno check` passes on every edge function, including `app-data` and the APNs sender.
- All migrations run on Postgres (PGlite): RLS isolation on `apns_devices`, `snooze_part` by km and by days,
  plus the earlier parts bin / swap / shoe checks.
- Every Swift file parses (tree-sitter).

## Not verified (needs a Mac or your accounts)
- **The Swift code has not been compiled.** No Swift toolchain could be installed on the build machine. Expect a first
  pass of small compile fixes in Xcode.
- Sign in with Apple, Strava sign-in via ASWebAuthenticationSession, APNs delivery, widget on a device, `LiveRepository`
  against a live Supabase project.

## Quick start (Mac)
```bash
brew install xcodegen
npm test && npm run previews
cd ios && cp Config/Secrets.example.xcconfig Config/Secrets.xcconfig   # optional: without it the app runs on demo data
xcodegen generate && open Gearlog.xcodeproj
```
Then open Claude Code in this folder and ask it to start milestone M1 in `docs/08-build-plan.md`
("make it compile, then build every screen on demo data").
