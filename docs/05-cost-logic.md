# 05 · Cost logic (cost per day & per km)

Code: `supabase/functions/_shared/domain/cost.ts`. Tests: `engine.test.ts`.

## Formula
```
total      = purchase + upgrades (+ wear parts + service, in "All costs") − sales
days owned = max(1, whole days from purchase date to today)        (day of purchase = day 1)
km ridden  = odometer now − odometer at purchase
odometer   = starting odometer (at tracking_since) + counted rides since tracking_since (indoor included)
per day    = total / days owned
per km     = total / km ridden          (— until the first km)
```
Entries count when their date ≤ today. Cost per km is about **your** ownership: a used bike bought at 3,000 km sets
`odometer_at_purchase_km = 3000`. A bike seeded from Strava's gear total (bought new) counts all of it.
Seeded bikes have no history before the seed: "a year ago" and chart points before `tracking_since` are hidden.

## Modes
- **All costs**: purchase, upgrades, wear parts, service, minus sales.
- **Bike + upgrades only**: purchase, upgrades, minus sales — consumables left out.

The kind is set when logging: purchase (Add bike), upgrade or wear part (Log service → "Adds to bike cost as"),
service (labour, wax, shop visits), sale (selling a removed part).

## A year ago
Same calculation with today − 365 days (entries and rides up to then). Hidden when the bike is younger than a year.

## Cost per km over time
One point per month end (cutoff = first of the next month) plus today. Points before 500 km are dropped — per km is
huge and meaningless in the first weeks. Upgrades show as bumps (e.g. new wheels, Feb 2025).

## Decided rules
- Moving a part to another bike does **not** move its cost; the cost stays with the bike it was bought for.
- Selling a removed part = a `sale` entry on the bike that paid for it.
- Retired bike: the clock stops at `retired_at`.
- Built from parts: no single purchase price; each part is an `upgrade` entry dated the build day, plus a 0 € purchase
  entry to start the day count.
- Upgrade via Log service → `upgrade` entry; replacement → `wear_part` entry (both from `log_part_swap`).
- Spare bought ahead → its price is booked on the first bike it is installed on, dated the purchase date.
- Currency: one per user (profile). Mixed currencies are out of scope.

## Worked example (fixture, today 7 Dec 2026, bought 14 Mar 2024)
| | All costs | Bike + upgrades |
|---|---|---|
| Purchase | €5,400 | €5,400 |
| Upgrades (wheels €1,150, saddle €180, bar €90) | €1,420 | €1,420 |
| Wear parts & service | €636 | — |
| **Total** | **€7,456** | **€6,820** |
| Days owned | 998 | 998 |
| Km ridden | 8,412 | 8,412 |
| **Per day** | **€7.47** | **€6.83** |
| **Per km** | **€0.89** | **€0.81** |
| A year ago (633 days, 4,800 km) | €10.82 · €1.43 | €10.35 · €1.36 |

## Fun line (UI copy)
Per day < €4 "about a coffee a day" · < €8 "about two cappuccinos a day" · < €14 "about one lunch a day" · else "a nice
dinner out, every day". Keep it light; never shame.

## Open (decide before v1.1)
Resale value estimate for a "net cost per day"; splitting a shared cost (one tyre order for two bikes).
