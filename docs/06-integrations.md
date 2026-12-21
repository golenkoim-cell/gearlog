# 06 · Integrations

## Strava (v1)
**Setup**: create an API app at strava.com/settings/api. Authorization Callback Domain = `<project-ref>.supabase.co`.
Scopes requested: `read,activity:read_all,profile:read_all` (profile:read_all returns the athlete's bikes).

**Capacity and limits** (check the dashboard; Strava changes these):
- New apps start in **Single Player Mode — 1 athlete** (yourself). Upgrading in the API dashboard gives capacity 10;
  more needs Strava's review form, and approval is at Strava's discretion with no fixed timeline.
- Rate limits are per app, per 15 min and per day; the dashboard and response headers show yours. Use webhooks, not
  polling — reviews look for that.

**Webhooks**: one push subscription per app. Validation GET must echo `hub.challenge` (as JSON) when
`hub.verify_token` matches. Events are thin (`object_type`, `aspect_type`, `object_id`, `owner_id`), unsigned, and
must be acknowledged with 200 within 2 seconds (Strava retries up to 3 times). Deauthorization arrives as an athlete
update with `authorized: "false"`. Create the subscription once:
```bash
curl -X POST https://www.strava.com/api/v3/push_subscriptions \
  -F client_id=$STRAVA_CLIENT_ID -F client_secret=$STRAVA_CLIENT_SECRET \
  -F callback_url=https://<ref>.supabase.co/functions/v1/strava-webhook -F verify_token=$STRAVA_VERIFY_TOKEN
```

**Gotcha — gear changes are silent.** Changing an activity's bike on Strava sends no webhook (a long-standing developer
request). Hence the nightly `gear_reconcile` over the last 14 days, and "Sync now" on the Rides screen triggers it too.

**Sign in with Strava** (`strava-auth`): Supabase Auth has no Strava provider (Strava is OAuth 2 without OpenID
Connect), so the function creates/finds the user and hands the app a one-time magic-link token. Caveats:
Strava shares no email → placeholder address, so prompt users to add an email or Apple; while the app is in Single
Player Mode only the app owner can sign in with Strava, so email/Apple must work from day one; use Strava's official
"Connect with Strava" button artwork in production (the mockup's button is a stand-in).

**Gear totals**: `GET /athlete` returns each bike with its running `distance` (metres). Stored on `gear_mappings` and
used to seed the odometer without importing history.

**Mapping** (`_shared/strava/map.ts`, tested): cycling sport types (Ride, GravelRide, MountainBikeRide, EBikeRide,
EMountainBikeRide, VirtualRide, Velomobile, Handcycle) → rides; Run, TrailRun, VirtualRun → runs (onto shoes);
Walk, Hike only when the user opts in. `GET /athlete` returns `shoes` alongside `bikes`, each with its running
distance and retired flag. Strava's own default shoe setting means most runs already carry a gear id. Indoor = `trainer` or VirtualRide or a gear mapping flagged
indoor. Distance metres → km (2 decimals). Bike from `gear_mappings`; unknown gear → inbox.

**Brand + terms**: follow Strava's brand guidelines (attribution such as "Powered by Strava" and links back to
activities) and the API Agreement (data use, deletion on deauthorization). Read both before submitting for review.

## Garmin (later)
As of late 2026 Garmin's Connect Developer Program has been reorganised: a **Personal** tier (your own data, API key from
the Garmin Connect website, pull only), **Starter** for businesses (push only, no historical data, limited users) and
**Enterprise**. Developers reported that new business access requests were paused during the transition — check the
program page before planning around it.

**v1 approach**: Garmin rides already reach Strava through Garmin's auto-upload, so Strava covers them. The Connect
screen shows Garmin as "coming soon".

**When adding Garmin**: Activity API push → new `garmin-webhook` function → `sync_jobs` → `rides` with `source='garmin'`.
Garmin activities have no Strava gear id, so they land in the inbox unless a rule matches (e.g. device → bike).
Run `isDuplicateRide` (start ± 120 s, distance ± 3 %) against Strava rides and set `duplicate_of` on the Garmin copy.

## Sign in with Apple
Native: `SignInWithAppleButton` → identity token + raw nonce → `supabase.auth.signInWithIdToken(.apple)`. Setup:
App ID with the Sign in with Apple capability (XcodeGen sets the entitlement); Supabase › Auth › Apple: enable and add
the bundle id as a client id (no Services ID or secret needed for the native flow). Apple shares the email only on
first sign-in — store it then. App Review requires Sign in with Apple whenever another social login (Strava) is offered.

## Strava inside the app
`ASWebAuthenticationSession` (via SwiftUI `@Environment(\.webAuthenticationSession)`) with callback scheme
`gearlog` and `.ephemeral` browser session, so Safari cookies don't pick a different Strava account. The functions
decide where to send the user from the `client=ios` parameter saved with the OAuth state; every outcome, including
denial, returns to `gearlog://…` so the sheet always closes.

## APNs
`_shared/apns.ts` signs an ES256 provider token (cached 50 min) with the `.p8` key and posts to
`api.sandbox.push.apple.com` or `api.push.apple.com` per device (`apns_devices.environment`). Debug builds register
as sandbox, TestFlight/App Store as production. HTTP/2 is required — Deno's `fetch` negotiates it. 410 or
`BadDeviceToken` → the device row is deleted. Payload: `alert` {title, body}, `category` (PART_DUE / SHOE_DUE),
`thread-id` = gear id, custom `componentId` + `gearId` for actions and deep link.
Key setup: developer.apple.com › Certificates, IDs & Profiles › Keys › + › Apple Push Notifications service. One key
works for all your apps; keep the `.p8` only in Supabase secrets.
