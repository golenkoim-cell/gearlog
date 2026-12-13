# 04 · Wear logic

Code: `supabase/functions/_shared/domain/{attribution,wear,forecast,health}.ts`. Tests: `engine.test.ts`.

## 1. Which rides age a component
A ride counts for a component when it
1. is assigned to a bike, not deleted and not a duplicate,
2. started inside one of the component's installation windows **on that bike**,
3. started at or after `counter_reset_at` and before "now",
4. is not indoor while the part is outside the drivetrain and the user keeps "Indoor rides wear drivetrain only" on
   (default). Drivetrain = chain, cassette, chainring, derailleur, bottom bracket.

Usage = Σ km and Σ moving hours of those rides + the part's initial usage. **Calendar days** run from
`counter_reset_at` to now whether or not the part is on a bike — sealant dries in a stored wheel too.

## 2. Rules and progress
A rule has 1–3 limits: `distance_km`, `moving_hours`, `calendar_days`, plus `notify_at` (default 0.9).
Progress per limit = used / limit. **The part's progress is the highest one** ("whichever comes first"); that limit is
the *limiting clock* and drives the copy ("2,940 / 3,000 km", "112 of 90 days").

| Status | Progress | Colour | Copy example |
|---|---|---|---|
| ok | < 0.75 | lime | "1,820 / 4,000 km" |
| watch | 0.75 – notify_at | neutral white | "350 km left" |
| due_soon | notify_at – 1 | amber | "Due in 60 km" |
| overdue | ≥ 1 | coral | "22 days over" |

## 3. Forecast ("Due around Wed, 9 Dec")
Pace = km and moving hours per day on **this bike** over the last 28 days (fallback 90 days; none → no forecast for
usage clocks). Days until due per clock: distance `ceil(remaining_km / km_per_day)`, hours likewise, calendar exact.
Earliest wins. Already reached → 0 (calendar can go negative = days overdue).

## 4. Bike health (Garage ring)
Average remaining life of the parts currently on the bike: `mean(1 − min(progress, 1)) × 100`. It answers "how much
life is left in this bike's wear parts". Attention count = parts due soon or overdue.

## 5. Templates and starter sets
Code: `starter-sets.ts` (`TEMPLATES`, `starterSet(type, opts)`), tested in `starter-sets.test.ts`.

| Template | Default clock | Distance | Hours | Calendar |
|---|---|---|---|---|
| Chain | km | 3,000 km | 120 h | 12 mo |
| Cassette | km | 9,000 km | 360 h | 24 mo |
| Tyre | km | 4,000 km | 160 h | 24 mo |
| Tubeless sealant | date | 3,000 km | 100 h | 3 mo (91 d) |
| Brake pads | km | 2,000 km | 80 h | 12 mo |
| Fork lower service | hours | 2,500 km | 50 h | 12 mo |
| Shock air-can service | hours | 2,500 km | 50 h | 12 mo |
| Dropper post service | hours | 5,000 km | 200 h | 12 mo |
| Bar tape | date | 10,000 km | 400 h | 12 mo |
| Shift cable | date | 8,000 km | 320 h | 12 mo |

Starter set added with a new bike (user can untick any):
- **Gravel (10)**: chain, cassette, tyre ×2, sealant ×2, brake pads ×2, bar tape, shift cable
- **Road (8, 10 tubeless)**: chain, cassette, tyre ×2, (sealant ×2), brake pads ×2, bar tape, shift cable
- **Mountain (10, 11 full-sus)**: chain, cassette, tyre ×2, sealant ×2, brake pads ×2, fork, (shock), dropper
- **Commute (7)**: chain, cassette, tyre ×2, brake pads ×2, shift cable

Defaults are starting points, not manufacturer specs. v2: model-specific parts from a spec source (licensed data or
community templates); the starter set stays as the fallback.

## 6. Worked example (fixture, today 7 Dec 2026)
Current chain installed 9 Feb 2026 at 5,472 km; bike at 8,412 km → **2,940 / 3,000 km = 98 %, due soon**.
Last 28 days on the Fray: 900 km → 32.1 km/day (≈ 225 km/week). 60 km left → ceil(1.87) = 2 days → **Wed 9 Dec**.
Sealant reset 27 Oct → 41 / 90 days = 46 %. Bar tape 14 Feb → 296 / 365 = 81 % (watch). Health over 8 active parts = 48 %.

## 7. Edge cases (decided)
- Ride gear changed later → nightly reconcile moves the ride; usage recomputes. Hand-picked bikes win.
- Ride deleted on Strava → soft-deleted, usage drops.
- Part moved between bikes → keeps its usage (installation windows).
- Used part → `initial_*` usage.
- Wear check reading (chain checker) does not change progress in v1; it is shown with a "replace at" line. A reading over
  the line marks the part overdue in the UI copy. Candidate for v1.1: learn the user's real chain life from readings.
- Reminders: one push per status per component life; snooze suppresses until its date.

## 8. Display rules (engine, `service.ts` + `attribution.ts`)
- **Open parts** (Service timeline, Garage "Up next"): progress ≥ 75 % (watch and up). Up next shows the top 3 by
  progress, snoozed parts left out.
- **Service groups** (`serviceBucket`): Overdue = past a limit · This week = due soon, or forecast ≤ 7 days ·
  Later = the rest. A snoozed part drops to Later (overdue stays Overdue).
- **"Aged N parts"** on a ride (`partsAgedByRide`): parts on a km or ride-hour clock that the ride counted for.
  Calendar-only parts age by date, so a ride doesn't count for them (Fray Sunday ride → 5 parts). If any of them is
  suspension, the row shows the ride's moving time "on suspension" instead.
- **Reset-type parts** (`RESET_CATEGORIES`: sealant, fork, shock, dropper): Log service opens on *Service*, which
  resets the same part's counter. Everything else opens on *Replace*.
- **Wear checks** (`WEAR_CHECKS`): chain stretch in % (replace at 0.75, higher is worse); pad, rotor and tyre thickness
  in mm (lower is worse). `pastReplaceLine` drives the "replace now" copy; readings never change progress (§7).
- **Snooze**: 1 week, 2 weeks, or until the next ride on that bike (cleared by `recompute` once a newer ride exists).
