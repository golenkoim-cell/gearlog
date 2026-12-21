# 02 · Architecture (iOS)

```mermaid
flowchart LR
  subgraph Phone["iPhone"]
    V[SwiftUI screens] --> R[Repository: Live | Preview]
    W[Widget] --> WS[(App Group snapshot)]
    V --> WS
    N[Notifications + actions]
  end
  subgraph Supabase
    AD[fn app-data]
    VM[[_shared/viewmodels]]
    ENG[[_shared/domain engine]]
    DB[(Postgres + RLS)]
    Auth[Auth: Apple · email · Strava]
    RPC[RPCs: log_part_swap · install_from_bin · snooze_part · create_shoe]
    RC[fn recompute]
    SA[fn strava-auth / strava-oauth]
    WH[fn strava-webhook]
    WK[fn sync-worker]
    CRON[pg_cron]
  end
  Strava[(Strava API)]
  APNs[(Apple Push)]

  R -- POST view --> AD --> VM --> ENG
  AD -- reads under user RLS --> DB
  R -- writes --> RPC --> DB
  R -- after writes --> RC --> ENG
  V -- ASWebAuthenticationSession --> SA -- tokens --> DB
  Strava -- events --> WH -- enqueue --> DB
  CRON --> WK -- fetch --> Strava
  WK --> ENG -- component_wear, bike_stats --> DB
  WK -- crossings --> APNs --> N
```

## Why this shape
- **Server computes, Swift displays.** Reminders must fire when the app is closed, so the server runs the engine
  anyway. The same engine also builds the screens: `app-data` returns ready-made JSON per screen (`viewmodels.ts`),
  so Swift never re-implements wear, forecast or cost rules, and the web app (if revived) can use the same endpoint.
- **One fixture, three consumers.** `fixtures/` → engine → view models feeds the TS tests, `preview-data.json`
  (SwiftUI previews + demo mode), and the mockup numbers. Change one, regenerate, everything agrees.
- **Writes are RPCs.** Multi-row changes (swap a part, install from bin, snooze) are single Postgres functions, so a
  dropped connection never leaves a bike half-updated. After a write the app calls `recompute` for that bike.
- **Webhook → queue → worker.** Strava gives webhooks 2 seconds and sends IDs only, so the webhook just enqueues.

## The app (ios/)
```
Gearlog/App/          GearlogApp (TabView, sheet, deep links), AppModel (@Observable: phase, tab, path, repo)
Gearlog/Services/     Backend (Info.plist config), Repository (Live + Preview), AuthService, PushService (+AppDelegate)
Gearlog/Components/   Loaded<T> loader, GroupCard, StatusRow, ValueRow, DividedRows
Gearlog/Features/     one folder per screen
GearlogWidgets/       WidgetKit bundle reading WidgetStore
Packages/GearlogKit/  Models (Codable mirror of viewmodels.ts), Fmt, Palette, BikeArt, PreviewData, WidgetStore
```
State: one `AppModel` in the environment. Screens load their own data with `Loaded { try await model.repo.x() }`
(loading / error / pull to refresh built in) and navigate by appending `Route` values. No global caches in v1 —
`app-data` is fast; add caching only if measurements say so.

## Flows
**Screen load**: `repo.garage()` → `functions.invoke("app-data", {view:"garage"})` → `loadGearData` reads the user's
rows under RLS → engine + `buildGarage` → JSON → `GarageData`. Views: garage, bike, part, cost, shoes, service, widget.

**Ride arrives**: Strava event → `strava-webhook` enqueues `activity_upsert` → `sync-worker` fetches + maps → upserts
`rides` → `recomputeBike` → crossings → `sendReminders` (APNs, deduped by `reminders_sent`, snoozes respected).

**Log a replacement**: Replace sheet → `log_part_swap` RPC → `recompute {bikeId}` → app refreshes the widget snapshot.
Notification action "Log replacement" opens the same sheet; "Remind in 50 km" calls `snooze_part(p_km: 50)`.

**Sign in with Apple**: `SignInWithAppleButton` with a hashed nonce → `auth.signInWithIdToken(provider: .apple)`.
Native flow, no web view. Link Strava afterwards (below).

**Sign in with Strava** (no account yet): `ASWebAuthenticationSession` (ephemeral) opens
`strava-auth/start?client=ios` → Strava → `strava-auth/callback` exchanges the code, finds/creates the user
(placeholder email on `SIGNIN_EMAIL_DOMAIN`), stores tokens, queues `gear_import`, mints a magic-link token hash and
redirects to `gearlog://auth/callback?token_hash=…&type=magiclink` → the session sheet closes with that URL →
`auth.verifyOTP`. Errors come back as `gearlog://auth/callback?error=…`.

**Connect Strava** (already signed in): same sheet with `strava-oauth/start?client=ios` → `gearlog://connect?strava=ok`.

**Email**: magic link to `gearlog://auth/callback` (set as the email template redirect) → `onOpenURL` → session.

**Push registration**: after sign-in and permission, `registerForRemoteNotifications` → device token upserted into
`apns_devices` with environment (sandbox for debug builds) and bundle id. Tokens Apple reports as gone are deleted on send.

**Widget**: after each Garage load and each write, the app fetches `view: "widget"` and saves it in the App Group;
`WidgetCenter.reloadAllTimelines()`. TODO (M4): silent push after sync so the widget updates without opening the app.

**Odometer**: `gear_import` stores Strava's running total per bike. Add bike → "fill from Strava" sets
`starting_odometer_km` and `tracking_since` = now; "Import ride history" queues a `backfill`.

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
| Supabase secrets | `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | strava.com/settings/api |
| | `STRAVA_VERIFY_TOKEN`, `STRAVA_SUBSCRIPTION_ID` | your random token; id returned when creating the push subscription |
| | `SIGNIN_EMAIL_DOMAIN` | domain for placeholder emails of Strava-only accounts (one you control) |
| | `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID` | APNs auth key (.p8 contents), from developer.apple.com › Keys |
| | `APP_ORIGIN` | optional, only for a web client |
| Supabase Auth | Apple provider | add the app's bundle id (`app.gearlog.Gearlog`) as a client id for native sign-in |
| | Redirect URLs | `gearlog://auth/callback` |
| `ios/Config/Secrets.xcconfig` | `SUPABASE_HOST`, `SUPABASE_ANON_KEY`, `GEARLOG_TEAM_ID` | public values; git-ignored anyway |

Deploy `strava-auth`, `strava-oauth` and `strava-webhook` with `--no-verify-jwt`; `sync-worker` checks the
service-role bearer itself; `app-data` and `recompute` need the user's JWT (default).

## Known risks
- **Strava capacity**: Single Player Mode = 1 athlete; 10 after upgrading in the dashboard; more needs Strava review.
  Apple and email sign-in must work from day one. See docs/06.
- **App Review and Strava sign-in**: offering a third-party login requires Sign in with Apple as an equal option —
  it is the first button. Strava's brand rules require their official button artwork in production.
- **`app-data` latency**: each screen is one function call computing from rows. Fine for one rider with a few bikes;
  if it gets slow, read `component_wear`/`bike_stats` caches inside `loadGearData` instead of recomputing.
- **Widget freshness**: without the silent push (M4) the widget is only as fresh as the last app open.
