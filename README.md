# Gearlog — starter pack

Everything Claude Code needs to build the bike maintenance app: product spec, architecture, rules, a tested domain
engine, the database schema, edge functions, and a web app scaffold with two screens built to the mockups.

```
CLAUDE.md                     ← start here (Claude Code reads it automatically)
docs/                         ← spec, architecture, data model, wear + cost rules, integrations, design system, build plan
mockups/                      ← one .dc.html per screen (reference markup) + index
fixtures/                     ← ENVE Fray reference data the tests and demo mode use
supabase/
  migrations/                 ← schema, RLS, queue, storage
  functions/_shared/domain/   ← domain engine + tests (shared by backend and web)
  functions/_shared/strava/   ← Strava mapping (tested) + REST client
  functions/strava-oauth|strava-webhook|sync-worker|recompute/
web/                          ← React + Vite PWA (all v1 screens on demo data; Insights is v1.1)
```

## What's verified
- `npm test` — 30 tests: wear, forecast, health, cost (all mockup numbers), seeded odometer, used bikes, starter sets, indoor rides, moving wheels, duplicates, Strava mapping and webhooks, ride attribution, service groups, wear checks, Add component rules.
- `deno check` passes on all edge functions.
- Both migrations run on Postgres (checked with PGlite + Supabase stand-ins): constraints, RLS isolation, parts bin view, `log_part_swap` and `install_from_bin` work.
- `npm run build` passes; Garage (dark + light) and Cost screens render the mockup numbers from the engine.

## Not verified yet (needs your accounts)
- Strava sign-in / connect, webhook subscription and sync against the real API; Apple sign-in setup.
- Web Push delivery on an iPhone (needs HTTPS deploy + Add to Home Screen).
- `supabaseRepo` against a live project, and migration 3 (`20261214000000_m1_screens.sql`) on Postgres.

## Quick start
```bash
npm install
npm test
npm run dev        # demo data, open on your phone via the LAN URL (add ?today=2026-12-20 to move demo time)
```
Then open Claude Code in this folder and ask it to start milestone M1 from `docs/08-build-plan.md`.
