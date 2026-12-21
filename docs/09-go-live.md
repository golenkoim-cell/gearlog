# 09 · Go live (M2 setup runbook)

Do these once, in order. Values in `<angle brackets>` are yours. Nothing here posts to Strava.
Secrets go into Supabase (`supabase secrets set`), never into the app or git. The app only ships `SUPABASE_HOST` + the anon key (`ios/Config/Secrets.xcconfig`, git-ignored).

## 1. Supabase project (owner)
1. supabase.com → New project → region **EU (Frankfurt)** → note the project ref (`<ref>`).
2. Project Settings → API: note the **Project URL** and the **anon / publishable key** (public, safe to ship in the app).
3. Link and push the schema:
   ```bash
   supabase login
   supabase link --project-ref <ref>
   supabase db push          # runs every migration in supabase/migrations
   ```
4. Auth → URL configuration: add redirect URL `gearlog://auth/callback` (email magic links and Strava sign-in land
   back in the app through it).
5. Email templates: not needed. The default Supabase template works; `supabase/templates/magic_link.html` is for
   when you add custom SMTP.
6. Auth → Providers → Email: on. Apple: on, client id = the app's bundle id (`app.gearlog.Gearlog`).

## 2. Strava API app (owner)
strava.com/settings/api → create the app:
- **Authorization Callback Domain**: `<ref>.supabase.co` (the functions host — not the Pages domain).
- Note **Client ID** and **Client Secret**. New apps run in Single Player Mode (1 athlete: you) — fine for v1.

## 3. Secrets + functions
```bash
supabase secrets set \
  STRAVA_CLIENT_ID=<id> STRAVA_CLIENT_SECRET=<secret> \
  STRAVA_VERIFY_TOKEN=$(openssl rand -hex 16) \
  SIGNIN_EMAIL_DOMAIN=<a domain you control, e.g. strava.<your-domain>>
supabase functions deploy strava-auth strava-oauth strava-webhook   # verify_jwt=false comes from config.toml
supabase functions deploy sync-worker recompute app-data
```
The webhook subscription (`STRAVA_SUBSCRIPTION_ID`) is M3. APNs (M4):
`supabase secrets set APNS_KEY_ID=<id> APNS_TEAM_ID=<team> APNS_BUNDLE_ID=app.gearlog.Gearlog APNS_KEY_P8="$(cat AuthKey_<id>.p8)"`.

## 4. iOS app (owner)
```bash
cd ios && cp Config/Secrets.example.xcconfig Config/Secrets.xcconfig   # fill SUPABASE_HOST, SUPABASE_ANON_KEY, GEARLOG_TEAM_ID
xcodegen generate && open Gearlog.xcodeproj
```
Run on your iPhone → **Continue with Strava** → approve → you should land back in the app, signed in
(ASWebAuthenticationSession catches `gearlog://auth/callback`). On error: `supabase functions logs strava-auth`.

The earlier web app (PWA on Cloudflare Workers, `gearlog.golenkoim.workers.dev`) was removed from this repo on
21 Dec 2026; delete the Worker in the Cloudflare dashboard.

## Verified so far (13 Dec 2026, web era)
- **Spike passed:** Strava sign-in from the Home Screen app on iPhone returns into the installed app, signed in.
- All three migrations apply on Postgres 17 (PGlite with Supabase auth/storage stand-ins); `create_bike`,
  `add_component`, `log_part_swap`, `install_from_bin`, `log_service`, `complete_task`, snooze constraints and RLS
  (a second user can't read or write the first user's rows) behave as specified.
- Not yet: the Supabase CLI against a real project, `deno check` on the functions, anything on a phone.
