# Mockups

Reference markup for each screen, exported from the design canvas:
https://claude.ai/artifact/7f69m7txTGsdW3G24gVb22 (open it to see them rendered; Play mode clicks through).

The `.dc.html` files need the canvas runtime (`support.js`) to render, so read them as specs: inline styles hold exact
sizes, colours, radii, spacing and copy. Ignore `<x-dc>`, `<helmet>`, `<sc-for>`, `<sc-if>` and the `DCLogic` script —
they are canvas plumbing. Each artboard is 390 × 844.

| File | Screen | Route |
|---|---|---|
| Welcome.dc.html | 00 Welcome & sign in | `/welcome` |
| Main.dc.html | 01 Garage | `/` |
| MainLight.dc.html | 01 Garage — light mode (token reference for every screen) | `/` |
| Bike.dc.html | 02 Bike detail | `/bike/:id` |
| Component.dc.html | 03 Component (chain) | `/component/:id` |
| LogService.dc.html | 04 Log service | `/component/:id/log` |
| Reminders.dc.html | 05 Service timeline | `/service` |
| Connect.dc.html | 06 Connect Strava & Garmin | `/connect` |
| Rides.dc.html | 07 Rides & gear mapping | `/rides` |
| AddComponent.dc.html | 08 Add component & rule (interactive: templates × clocks) | `/bike/:id/component/new` |
| Insights.dc.html | 09 Insights (illustrative numbers) | `/insights` |
| AddBike.dc.html | 10 Add bike | `/bike/new` |
| BikeCost.dc.html | 11 Cost per day & per km (interactive: mode toggle) | `/bike/:id/cost` |
| PartsBin.dc.html | 12 Parts bin | `/parts-bin` |

ENVE Fray numbers match `fixtures/` and the engine tests. Scott Spark, Fairlight Secan and Insights numbers are illustrative.
