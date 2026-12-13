# 02 · Architecture

```mermaid
flowchart LR
  subgraph Phone["iPhone — PWA (Home Screen)"]
    UI[React screens] --> Repo[repo: demo | supabase]
    SW[sw.js — push + shell cache]
  end
  subgraph Supabase
    DB[(Postgres + RLS)]
    Auth[Auth]
    ST[Storage: photos]
    OA[fn strava-oauth]
    WH[fn strava-webhook]
    WK[fn sync-worker]
    RC[fn recompute]
    ENG[[_shared/domain engine]]
    CRON[pg_cron]
  end
  Strava[(Strava API)]
  Push[(Apple Web Push)]

  Repo -- reads caches / writes edits --> DB
  Repo -- after edits --> RC
  UI -- connect --> OA -- tokens --> DB
  Strava -- events --> WH -- enqueue --> DB
  WH -. kick .-> WK
  CRON -- every minute / nightly --> WK
  WK -- fetch activity --> Strava
  WK --> ENG
  RC --> ENG
  ENG -- component_wear, bike_stats --> DB
  WK -- reminders --> Push --> SW
```

## Why this shape
- **Server computes, client displays.** Reminders must fire when the app is closed, so the server needs the engine
  anyway. Computing once on the server keeps push, Garage, and Service screens in agreement.
- **One engine, two runtimes.** `_shared/domain` is plain TypeScript without I/O: Deno runs it in functions, Vite bundles
  it for demo mode, Node runs the tests. A future SwiftUI app reads the same caches — nothing to port.
- **Webhook → queue → worker.** Strava gives webhooks 2 seconds and sends IDs only, so the webhook just enqueues.
- **Caches over views.** `component_wear` and `bike_stats` are rewritten per bike after each change. Reads stay simple
  and fast, and Realtime pushes changes to open screens.

## Flows
**Ride arrives**: Strava event → `strava-webhook` inserts `sync_jobs(activity_upsert)` and kicks `sync-worker` →
worker refreshes token if needed, fetches the activity, maps it (`toRideRow`: gear → bike, indoor flag), upserts `rides`
→ `recomputeBike` → crossings → `sendReminders` (Web Push, deduped by `reminders_sent`).

**User edits** (log service, add part, assign ride, add cost): web writes rows under RLS → calls `recompute` with
the bike id → caches update → Realtime refreshes screens.

**Gear changed on Strava**: Strava does not send an event for gear-only edits. Nightly `gear_reconcile` job re-reads
the last 14 days and fixes bike assignments (unless the user locked the bike by hand).

**Sign in with Strava** (no account yet): Welcome → `strava-auth/start` → Strava → `strava-auth/callback` exchanges the
code, finds the user by athlete id or creates one (placeholder email on `SIGNIN_EMAIL_DOMAIN`, Strava shares no email),
stores connection + tokens, queues `gear_import`, mints a one-time magic-link token (`auth.admin.generateLink`) and
redirects to `/auth/callback?token_hash=…`, where the app calls `verifyOtp` and has a session. One Strava athlete maps to
one account. Later the user can add a real email (`updateUser`) or link Apple (`linkIdentity`) as a second way in.

**Sign in with Apple / email**, then **Connect Strava** (`strava-oauth/start` → Strava → `/callback`): same connection
storage; refuses an athlete already linked to another account.

**Odometer**: `gear_import` stores Strava's running total per bike. Add bike → "fill from Strava" sets
`starting_odometer_km` = that total and `tracking_since` = now (no backfill, no rate-limit cost). "Import ride history"
asks `recompute` with `importHistory: true`, which queues a `backfill` from the earliest `tracking_since`/purchase date.

## Scheduling (run once per project, values from Vault)
```sql
select cron.schedule('sync-worker', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/sync-worker',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'))
  ) $$);

select cron.schedule('gear-reconcile', '17 3 * * *', $$
  insert into sync_jobs (user_id, kind, payload)
  select user_id, 'gear_reconcile', jsonb_build_object('connectionId', id)
  from provider_connections where provider = 'strava' and status = 'active' $$);

-- Daily recompute so calendar rules (sealant, bar tape) advance without rides.
select cron.schedule('daily-recompute', '7 4 * * *', $$
  insert into sync_jobs (user_id, kind, payload)
  select user_id, 'recompute_bike', jsonb_build_object('bikeId', id) from bikes where retired_at is null $$);
```

## Secrets
| Where | Name | Notes |
|---|---|---|
| Supabase secrets | `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | from strava.com/settings/api |
| | `STRAVA_VERIFY_TOKEN`, `STRAVA_SUBSCRIPTION_ID` | your random token; id returned when creating the push subscription |
| | `APP_ORIGIN` | e.g. `https://gearlog.app` — OAuth redirect back + CORS |
| | `SIGNIN_EMAIL_DOMAIN` | domain for placeholder emails of Strava-only accounts (one you control) |
| Supabase Auth | Apple provider | Services ID + key from Apple; email template links to `/auth/callback?token_hash={{ .TokenHash }}&type=email` |
| | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `npx web-push generate-vapid-keys` |
| web `.env` | `VITE_DATA`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` | public values only |

Deploy `strava-auth`, `strava-oauth` and `strava-webhook` with `--no-verify-jwt`; `sync-worker` checks the service-role
bearer itself.

## Hosting
Web: **Cloudflare Pages** (any static host with HTTPS and SPA fallback works). Backend: Supabase project in an EU region.

### Deploy to Cloudflare (Workers static assets)
Cloudflare now creates Git projects as Workers. `wrangler.jsonc` (repo root) serves `web/dist` with SPA fallback;
Workers Builds runs `npm run build` then `npx wrangler deploy`. Build-time variables (`VITE_*`, `NODE_VERSION`) go
under **Settings → Build → Variables and secrets**, not the runtime variables. Address: `gearlog.<account>.workers.dev`.
The table below applies unchanged if you use a classic Pages project instead (no `wrangler.jsonc` needed there).

#### Classic Pages settings
| Setting | Value |
|---|---|
| Root directory | repo root (the npm workspace and the `@domain` alias need `../supabase`) |
| Build command | `npm run build` |
| Output directory | `web/dist` |
| Env vars | `NODE_VERSION=22`, `VITE_DATA=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` |

- `VITE_DATA` defaults to `demo` — forget it and production ships fixtures.
- SPA fallback is automatic (no `404.html` in the output), so `/bike/:id` and `/auth/callback` deep-link fine.
- `web/public/_headers` keeps `sw.js` and the manifest `no-cache` and caches hashed `/assets/*` forever.
- Supabase: `APP_ORIGIN` = the Pages domain; add it to Auth → Site URL and Redirect URLs (plus
  `https://*.<project>.pages.dev/**` to test sign-in on preview deploys).
- Strava "Authorization Callback Domain" = the **Supabase** functions host, not Pages — the function redirects on to
  `APP_ORIGIN`.

## Moving to native iOS later
Keep: schema, RLS, edge functions, engine, caches, Strava integration. Build: SwiftUI client over supabase-swift
reading `bike_stats` / `component_wear`, APNs sender next to Web Push in `_shared/push.ts`, Sign in with Apple.
Port the tokens from `docs/07-design-system.md`. The engine stays server-side.

## Known risks
- **OAuth inside a standalone PWA on iOS**: leaving the app's scope for strava.com and coming back can land in Safari
  rather than the Home Screen app. Test this in M2 first; fallback is connecting Strava once from Safari (session
  is shared after sign-in) or a popup flow.
- **Strava capacity**: new apps serve 1 athlete (Single Player Mode); 10 after upgrading in the API dashboard; more needs
  Strava's review. See docs/06.
- **Bundle size**: demo fixtures add ~40 kB gz; lazy-load `demoRepo` before release.
