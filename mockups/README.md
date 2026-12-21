# Mockups

Reference markup exported from the design canvas: https://claude.ai/artifact/7f69m7txTGsdW3G24gVb22
(page "iOS app" is the target; page "Web app (PWA)" holds the retired web screens).

The `.dc.html` files need the canvas runtime to render, so read them as specs: inline styles hold exact sizes,
colours, radii, spacing and copy. Ignore `<x-dc>`, `<helmet>`, `<sc-for>`, `<sc-if>` and the `DCLogic` script.
Each artboard is 390 × 844 (iPhone 15/16/17).

Translate, don't copy: pixel values map to SwiftUI system styles (docs/07). SF Pro in the mockups = the system font.

## iOS (build these)
| File | Screen | SwiftUI |
|---|---|---|
| ios-Welcome.dc.html | Sign in — Apple, Strava, email | `Features/Welcome/WelcomeView` |
| ios-Garage.dc.html | Garage (home) — **reference** | `Features/Garage/GarageView` |
| ios-GarageDark.dc.html | Garage, dark mode (token reference for every screen) | same |
| ios-Bike.dc.html | Bike detail | `Features/Bike/BikeView` |
| ios-Part.dc.html | Part detail (chain) — **reference** | `Features/Part/PartView` |
| ios-Log.dc.html | Replace / Upgrade / Service / Check sheet | `Features/Log/ReplaceSheet` |
| ios-Service.dc.html | Service list with swipe actions | `Features/Service/ServiceView` |
| ios-Shoes.dc.html | Running shoes | `Features/Shoes/ShoesView` |
| ios-Cost.dc.html | Cost per day & per km — **reference** | `Features/Cost/CostView` |
| ios-Lock.dc.html | Lock Screen widget + notification with actions | `GearlogWidgets/`, `PushService` |

## Web (`mockups/web/`) — retired app; still useful as specs for screens the iOS set doesn't draw
Add bike (`AddBike`), Add component & rule (`AddComponent`), Parts bin (`PartsBin`), Activity & gear mapping (`Rides`),
Connect (`Connect`), Insights (`Insights`), Shoe detail (`Shoe`). Fields, rules and copy carry over; restyle them with
the iOS tokens and native controls (Form, Picker, Stepper, DatePicker).

ENVE Fray and shoe numbers match `fixtures/` and the tests. Scott Spark, Fairlight Secan and Insights numbers are illustrative.
