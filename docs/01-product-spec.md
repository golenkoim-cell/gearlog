# 01 · Product spec

## Promise
"Know what to service before it fails, and what your bike really costs." Rides sync automatically; every part ages on
the right clock (km, ride hours or calendar); reminders arrive before the part is done.

## Principles
- Zero bookkeeping after setup: rides arrive by themselves, the right bike is guessed from gear.
- Three clocks: **distance** (chains, tyres, pads), **ride hours** (suspension), **calendar** (sealant, bar tape). Any mix; first to run out wins.
- Every number is explainable: tap a figure, see what it is made of.
- Dark, calm, one accent colour. Status always has words, not just colour.

## Users
v1 is the owner himself (Strava Single Player Mode). Design for many riders with several bikes each.

## Screens (route → mockup)
| # | Screen | Route | Mockup | v1 |
|---|---|---|---|---|
| 00 | Welcome & sign in | `/welcome` | Welcome.dc.html | ✅ |
| 01 | Garage (home) | `/` | Main.dc.html · MainLight.dc.html | ✅ built (dark + light) |
| 02 | Bike detail | `/bike/:id` | Bike.dc.html | ✅ |
| 03 | Component detail | `/component/:id` | Component.dc.html | ✅ |
| 04 | Log service (sheet) | `/component/:id/log` | LogService.dc.html | ✅ |
| 05 | Service timeline | `/service` | Reminders.dc.html | ✅ |
| 06 | Connect Strava & Garmin | `/connect` | Connect.dc.html | ✅ Strava only |
| 07 | Rides & gear mapping | `/rides` | Rides.dc.html | ✅ |
| 08 | Add component & rule | `/bike/:id/component/new` | AddComponent.dc.html | ✅ |
| 09 | Insights | `/insights` | Insights.dc.html | later (v1.1) |
| 10 | Add bike | `/bike/new` | AddBike.dc.html | ✅ |
| 11 | Cost per day & km | `/bike/:id/cost` | BikeCost.dc.html | ✅ built |
| 12 | Parts bin | `/parts-bin` | PartsBin.dc.html | ✅ |

Numbers on the ENVE Fray screens come from `fixtures/` through the engine. Other bikes and the Insights screen use
illustrative numbers.

## Acceptance criteria

**00 Welcome** — Continue with Strava (creates the account on first use), Continue with Apple, Continue with email.
One line explains Strava access is read-only. Strava accounts are prompted later (after the first week) to add an email
or Apple as a second way in.

**01 Garage** — Eyebrow: date · "synced N min ago" (pull to refresh syncs). Bike cards scroll horizontally, snap per
card; each shows name, type · odometer, ONE headline number (health ring = average life left, docs/04) and, only when
needed, "N parts need attention" in amber text. Cost per day lives on Bike detail. "Up next" lists due soon, overdue
and watch parts across all bikes, sorted by progress: icon, part, bike, and one coloured status phrase ("Due in 60 km",
"22 days over") — no bars here. A quiet "Parts bin · N on the shelf" row. + opens Add bike; the avatar opens Connect.

**02 Bike detail** — Bike drawing or photo, name, type, "in use since", Strava gear chip. Tiles: km ridden, moving
time, cost per day (links to 11). Tabs: Components (grouped: Drivetrain, Wheels & tyres, Brakes, Suspension, Cockpit)
· History (service events, newest first) · Specs (free text + parts list). Each component row: icon, name, usage
"2,940 / 3,000 km", percentage + bar in status colour. Bottom: "+ Part" and "Log service".

**03 Component** — Gauge with the limiting clock; forecast card "Due around Wed, 9 Dec · 60 km left at your recent
225 km/week on this bike" (docs/04 forecast). Chips: interval, installed date, price. Wear checks: manual readings
(chain checker %), with the replace line. History: previous lives of this slot (e.g. earlier chains) with km lasted and
cost. Buttons: Snooze (1 week / 2 weeks / until next ride) and Log replacement.

**04 Log service** — Action: Replace · Upgrade · Service · Check. Date (default now), bike odometer (auto from rides,
editable), new part name, cost, done by Me/Shop, "Old part goes to: Parts bin / Sold (+ price) / Scrap", photo +
receipt, "Reset wear counter", "Also check …" follow-up task.
Replace and Upgrade call the `log_part_swap` RPC (one transaction: old part out → bin/sold/scrap, new part in, service
event, cost entry as wear part or upgrade, sale entry). Service on a reset-type part (sealant, fork lower) updates
`counter_reset_at`. Check stores a wear measurement. Then `recompute`.

**05 Service** — Tabs Upcoming / Calendar / Done. Bike filter chips. Groups: Overdue, This week, Later. Each row
shows the clock icon (distance / hours / date), bike, remaining and forecast date. Overdue rows have a one-tap Done
(= Log service with defaults).

**06 Connect** — Step 2 of onboarding. Strava card (connect / connected with bikes found + rides imported); Garmin card
shown as "coming soon" in v1. Toggles: match bikes by Strava gear, indoor rides wear drivetrain only, backfill past
rides. "No tracker? Log kilometres manually" → manual ride entry.

**07 Rides** — Inbox card for rides without a bike ("Which bike was this?" with one-tap bike buttons; choosing sets
`bike_locked`). Gear mapping list (Strava gear → bike, or "Indoor · drivetrain only"). This week's rides with the bike
and how many parts they aged.

**08 Add component** — Pick bike, template (prefills category, rule, clock), track by Km / Hours / Date / Either,
interval stepper, notify at 80 % / 90 % / due, installed on, already used (count from rides or enter km). Templates:
docs/04.

**10 Add bike** — Photo, name, type, purchase price + date (creates the `purchase` cost entry), built-from-parts toggle
(adds frame/wheels/groupset as upgrade entries instead of one price), Strava gear. Odometer: **fill from Strava**
(default when gear is mapped: starting odometer = Strava's gear total, tracking starts now, no history import) or
**import ride history** (backfill from purchase date; enables year-ago and history charts). **Starter parts**: the
bike type's set (docs/04 §5) is pre-ticked; the user unticks what doesn't apply and sets "already used" per part
(default: new today). v2: the model's real spec replaces the generic set where data exists.

**12 Parts bin** — Parts not on any bike and not retired, with km, origin bike and since when. Install → bike picker →
`install_from_bin` (usage continues where it stopped; an unbooked spare's price is booked on that bike). Section "Sold &
scrapped" shows the history; a sale shows the money back. + adds a spare bought ahead (name, category, price).

**11 Cost** — Per day and per km for "All costs" or "Bike + upgrades only"; day count, km, a playful comparison; a year
ago; total with purchase / upgrades / service split; cost per km over time (month ends, from 500 km); biggest costs;
"+ Add cost". Rules: docs/05.

## Notifications
Web Push when a component crosses into due soon (notify_at, default 90 %) and again when overdue; once per status per
component life; snoozes respected. Tapping opens the component.

## Look
Dark and light (follows the system; override in settings). Minimal rules: one headline number per card, one status cue
per row, colour always paired with words, no decorative chrome, generous spacing. See docs/07.

## Out of scope for v1
Garmin direct sync, Insights, multi-user sharing (family garage), shop booking, parts shopping links, native iOS,
default components by bike model (v2).
