# 09 · Go live (M2 setup runbook)

Do these once, in order. Values in `<angle brackets>` are yours. Nothing here posts to Strava.
Secrets go into Supabase (`supabase secrets set`), never into `web/.env` or git.

## 1. Supabase project (owner)
1. supabase.com → New project → region **EU (Frankfurt)** → note the project ref (`<ref>`).
2. Project Settings → API: note the **Project URL** and the **anon / publishable key** (public, safe for the web app).
3. Link and push the schema:
   ```bash
   supabase login
   supabase link --project-ref <ref>
   supabase db push          # runs the three migrations in supabase/migrations
   ```
4. Auth → URL configuration: Site URL `https://<app-domain>`; redirect URLs `https://<app-domain>/**` and
   `https://*-gearlog.<account>.workers.dev/**` (preview builds). `supabase/config.toml` has the same for local dev.
5. Email templates: not needed. The default Supabase template works (`/auth/callback` reads the session from the
   link). Templates are locked on the built-in sender anyway; `supabase/templates/magic_link.html` is for when you add custom SMTP.
6. Auth → Providers → Email: on. Apple: later (needs an Apple Developer account).

## 2. Strava API app (owner)
strava.com/settings/api → create the app:
- **Authorization Callback Domain**: `<ref>.supabase.co` (the functions host — not the Pages domain).
- Note **Client ID** and **Client Secret**. New apps run in Single Player Mode (1 athlete: you) — fine for v1.

## 3. Secrets + functions
```bash
supabase secrets set \
  STRAVA_CLIENT_ID=<id> STRAVA_CLIENT_SECRET=<secret> \
  STRAVA_VERIFY_TOKEN=$(openssl rand -hex 16) \
  APP_ORIGIN=https://<app-domain> \
  SIGNIN_EMAIL_DOMAIN=<a domain you control, e.g. strava.<your-domain>>
supabase functions deploy strava-auth strava-oauth strava-webhook   # verify_jwt=false comes from config.toml
supabase functions deploy sync-worker recompute
```
The webhook subscription (`STRAVA_SUBSCRIPTION_ID`) and VAPID keys are M3/M4.

## 4. Web app on Cloudflare (owner)
Push this repo to GitHub, then Workers & Pages → Create → Connect to Git (Cloudflare makes it a Worker; `wrangler.jsonc`
serves `web/dist`). **Settings → Build → Variables and secrets** (build-time, not runtime): `NODE_VERSION=22`,
`VITE_DATA=supabase`, `VITE_SUPABASE_URL=https://<ref>.supabase.co` (exactly — no quotes, spaces or trailing slash),
`VITE_SUPABASE_ANON_KEY=<publishable key>`. A bad value now shows "This build isn't configured" instead of a blank page.
Live: `https://gearlog.golenkoim.workers.dev` (project `yyniwmcqokpbpohwufhe`).

## 5. Spike: Strava sign-in from the installed app (first thing to test)
On the iPhone: open `https://<app-domain>` in Safari → Share → Add to Home Screen → open from the icon →
**Continue with Strava** → approve → you should land back **in the installed app** on Connect (step 2 of 3).

Record what happens:
- ✅ Back in the app and signed in → done.
- ⚠️ Lands in Safari, signed in there but not in the app → use the fallback (docs/02 risks): sign in once by email
  inside the app, then Connect Strava from Safari. Tell Claude; the Welcome copy changes.
- ❌ Error page → check the function logs: `supabase functions logs strava-auth`.

## Verified so far (13 Dec 2026)
- All three migrations apply on Postgres 17 (PGlite with Supabase auth/storage stand-ins); `create_bike`,
  `add_component`, `log_part_swap`, `install_from_bin`, `log_service`, `complete_task`, snooze constraints and RLS
  (a second user can't read or write the first user's rows) behave as specified.
- Not yet: the Supabase CLI against a real project, `deno check` on the functions, anything on a phone.
