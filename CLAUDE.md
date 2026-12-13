# CLAUDE.md — Gearlog

Bike maintenance web app (PWA, iPhone-first). Riders add bikes and components; rides from Strava (later Garmin)
age each component; the app reminds them before parts wear out and shows what each bike costs per day and per km.
Working name "Gearlog" — rename freely (manifest, index.html, this file).

## Stack
- **web/** — React 19 + TypeScript + Vite, react-router. Installable PWA (manifest + `public/sw.js`). No UI kit: plain CSS with tokens.
- **supabase/** — Postgres (RLS everywhere), Auth, Storage (photos), Edge Functions (Deno) for Strava OAuth, webhooks, sync, recompute, Web Push.
- **supabase/functions/_shared/domain/** — the domain engine (wear, forecast, health, cost). Pure TypeScript, no I/O.
  The SAME files run in edge functions (Deno) and in the web app (Vite alias `@domain`). Tests run on Node.
- **fixtures/** — the ENVE Fray reference data (every Fray number on the mockups comes from it) + `demo-garage.json`
  (illustrative Secan / Spark / Octane, parts bin, Strava gear — demo mode only, never read by tests).

## Commands
```bash
npm install                    # root; installs web workspace
npm test                       # engine + Strava mapping tests (node --test, needs Node ≥ 22.18)
npm run dev                    # web app on :5173 with demo data (VITE_DATA=demo, default); ?today=YYYY-MM-DD moves demo time
npm run build                  # typecheck + production build
npm run fixtures               # regenerate fixtures/fray-rides.json (deterministic)
supabase start && supabase db reset          # local backend with migrations
supabase functions serve --env-file supabase/.env.local
cd supabase/functions && deno check */index.ts
```

## Read before building
1. `docs/01-product-spec.md` — screens, routes, acceptance criteria
2. `docs/04-wear-logic.md` and `docs/05-cost-logic.md` — the rules. Do not invent new rules in UI code.
3. `docs/02-architecture.md` — where code goes and why
4. `mockups/` — one `.dc.html` per screen. Inline styles carry exact sizes, colours and copy. Live canvas: https://claude.ai/artifact/7f69m7txTGsdW3G24gVb22
5. `docs/08-build-plan.md` — milestone order
6. `docs/09-go-live.md` — account setup + deploy runbook (Supabase, Strava app, Pages) and what's verified

## Rules
- **Engine first.** Any change to how wear, forecasts or costs are calculated goes into `_shared/domain/` with a test in
  `engine.test.ts` BEFORE any UI uses it. If a fixture assertion changes, update the mockup numbers too and say so.
- **One source of truth.** In live mode the server computes (`recompute` function → `component_wear`, `bike_stats`);
  the web app reads those caches. Demo mode runs the engine in the browser over fixtures. Screens never compute wear.
- **Screens talk to `repo` only** (`web/src/data`). Add a method to the `Repo` interface, implement it in both
  `demoRepo` and `supabaseRepo`. Keep view models (`data/types.ts`) UI-shaped.
- **Formatting lives in `web/src/lib/format.ts`.** Engine returns km, hours, days, cents. Money is integer cents everywhere.
- **Secrets never reach the browser.** Strava client secret, service-role key, VAPID private key: Supabase secrets only.
  Strava tokens live in `provider_tokens` (service-role only).
- **RLS on every new table**, policy `user_id = (select auth.uid())`. Service-only tables get RLS and no policies.
- **Two themes, one token set.** `--accent` is a fill (dark text on it); anything that is text or a stroke uses
  `--accent-ink`. Never hard-code hex in components. Check every screen in dark AND light.
- **Minimal by rule**: one headline number per card, one status cue per row, colour always with words (docs/07).
- **Part swaps go through the RPCs** `log_part_swap` / `install_from_bin` — never multi-step client writes.
- **Match the mockups**: tokens from `web/src/styles/tokens.css`, icons from `components/Icon.tsx`, shared pieces from
  `components/ui.tsx`. Status colour is never the only signal — pair it with text. Touch targets ≥ 44 px. Real
  `<button>`/`<a>`/`<input>` with labels.
- **iPhone PWA realities**: respect safe areas (`--safe-top/--safe-bottom`), test in standalone mode, push only works
  after Add to Home Screen (iOS 16.4+) and a user tap.
- Reference screens to copy patterns from: `screens/Garage.tsx`, `screens/BikeCost.tsx`.

## Definition of done (per screen)
Matches its mockup at 390 × 844 with demo data · works at 360 px and 430 px widths · loading, empty and error states ·
keyboard/VoiceOver labels · `npm test` and `npm run build` pass · live-mode path implemented in `supabaseRepo`.

## Ask the owner before
Changing a wear or cost rule · adding a dependency heavier than a small utility · anything that posts to Strava ·
storing more Strava data than rides + gear · choosing a bike-spec data source (v2).
