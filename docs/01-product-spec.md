# 01 · Product spec (iOS)

## Promise
"Know what to service before it fails, and what your bike really costs." Rides and runs sync automatically; every part
ages on the right clock (km, ride hours or calendar); reminders arrive before the part is done.

## Principles
- Zero bookkeeping after setup: rides arrive by themselves, the right bike is guessed from Strava gear.
- Three clocks: **distance** (chains, tyres, pads, shoes), **ride hours** (suspension), **calendar** (sealant, bar tape). First to run out wins.
- Every number is explainable: tap a figure, see what it is made of.
- Calm and native: system font, white cards on warm grey (black in dark mode), one status cue per row, words with colour.

## Users
v1 is the owner himself (Strava Single Player Mode, TestFlight). Design for many riders with several bikes each.

## Navigation
Floating tab bar (iOS 18 `TabView` with `Tab`): **Garage · Service · Activity · Shoes**. Each tab has its own
`NavigationStack`; detail screens are pushed with `Route` values (`.bike`, `.part`, `.cost`). Logging is a sheet.
Deep links: `gearlog://part/<componentId>` (widget, notifications), `gearlog://auth/callback` (sign-in).

## Screens
| Screen | Where | Mockup | State (21 Dec 2026) |
|---|---|---|---|
| Welcome & sign in | root when signed out | ios-Welcome | built |
| Garage | tab 1 | ios-Garage / ios-GarageDark | **reference** |
| Bike detail | push `.bike` | ios-Bike | built |
| Part detail (bike part or shoe) | push `.part` | ios-Part | **reference** |
| Replace / Upgrade / Service / Check | sheet | ios-Log | built (all four modes) |
| Service | tab 2 | ios-Service | built |
| Activity & gear mapping | tab 3 | web/Rides | built |
| Shoes | tab 4 | ios-Shoes | built |
| Cost per day & km | push `.cost` | ios-Cost | **reference** |
| Add bike (+ starter parts, odometer from Strava) | sheet from Garage + | web/AddBike | built |
| Add part & rule | sheet from Bike + | web/AddComponent | built |
| Parts bin | push from Garage / profile | web/PartsBin | built |
| Profile & connections | sheet from Garage toolbar | web/Connect | built (account deletion: M5) |
| Widget + notifications | Lock Screen | ios-Lock | built (widget), push wired |

Numbers on ENVE Fray and shoe screens come from `fixtures/` through the engine and view models. Others are illustrative.

## Acceptance criteria
**Welcome** — App mark, name, one sentence. Sign in with Apple (system button, black/white by scheme) · Continue with
Strava (creates the account on first use; ephemeral web session) · "Use email instead" (magic link). One line: Strava
access is read-only. Strava-only accounts are asked after a week to add Apple or email as a second way in.

**Garage** — Date eyebrow. Bike hero cards in a paged carousel (dots only with 2+ bikes): name, type, odometer as the ONE
big number, bike drawing (photo later), then "N% life left in parts" and the bike's most urgent part in its status
colour. "Up next": top 3 parts or shoes needing attention across everything; each row = name, bike (or "Running
shoes"), one status phrase ("60 km", "22 days over", "Retire"). Pull to refresh. Toolbar + adds bike or shoes. No
sync banners; last sync lives in Profile.

**Bike** — Drawing, name, "Type · since Mon YYYY". Stats row: km · hours · € per day (taps through to Cost). Parts
grouped (Drivetrain, Wheels & tyres, Brakes, Suspension, Cockpit…): name, "used of limit unit", % in status colour.
Toolbar: + part, Log service (menu of parts, most worn first). TODO: History and Specs sections.

**Part** — "Name · Bike" eyebrow, remaining as a huge numeral ("60 km left" / "22 days over"), due line ("Due around
Wednesday, 9 December"), pace line, progress bar with used/limit. Details: installed, replace every, last wear check,
cost. Previous lives of this slot with dates and km. Bottom bar: Snooze menu (50 km / a week) and Replace.
Shoes use the same screen (target km instead of rule).

**Replace sheet** — Segmented Replace · Upgrade · Service · Check. Date, bike, new part name, cost, old part goes to
(Parts bin / Sold + price / Scrap). Replace and Upgrade call `log_part_swap` (one transaction) then `recompute`.
Upgrade books an upgrade cost, Replace a wear-part cost. Service (`log_service` 'serviced', optional counter reset)
opens by default for sealant and suspension; Check records a reading (chain %, pad/tyre mm) and never resets.
Footer: "Next reminder at 11,412 km." TODO: receipt scan with VisionKit.

**Service** — Inset grouped List: Overdue (coral header), This week, Later (≤ 90 days). Rows like Up next, with
"around Thu 10 Dec" for forecasts. Swipe: Done (opens Replace sheet) · Snooze (a week). Empty: "All caught up".

**Shoes** — One sentence: "You retire pairs at about 800 km — the median of 11 retired pairs. New shoes start
there." (< 3 retired pairs: default 700 km). Rotation list: name, surface (· "own target" when changed, · "time to
retire" when over), km in coral when over, "of N km". Retired: count + lifetime km. Tap → Part detail.

**Cost** — € per day as the hero, € per km below, "Day N · comparison". Segmented All costs / Bike + upgrades.
Cost-per-km line chart (month ends, from 500 km) with "a year ago" figure. Breakdown: purchase, upgrades, parts &
service, sold parts, total. Rules: docs/05. TODO: "+ Add cost".

**Widget** — accessoryCircular (gauge of the most urgent item), accessoryRectangular (bike, "Chain in 60 km", "around
Wednesday"), systemSmall. Data comes from the App Group snapshot the app writes (`WidgetStore`). Tap opens the part.

## Notifications (APNs)
Sent by the server when a part crosses into due soon (notify_at, default 90 %) and again when overdue; once per status
per part life; snoozes respected (by days or by km). Copy: "Chain due soon — 60 km left on the ENVE Fray — about
Wednesday at your pace." Categories with actions: PART_DUE → Log replacement · Remind in 50 km; SHOE_DUE → Retire ·
Remind in 50 km. Thread per bike. Tapping opens the part. Permission is asked after the first part is set up, not at launch.

## Runs and shoes
Runs arrive like rides: Strava gear id → shoe; runs with no shoe land in the Activity inbox. Treadmill runs count.
Walks and hikes only count when "Walks wear shoes" is on.

## Out of scope for v1
Garmin direct sync, Insights, family garage sharing, shop booking, parts shopping links, Apple Watch, iPad layout,
default components by bike model (v2), Live Activities.
