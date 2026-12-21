# 07 · Design system (iOS)

Tokens live in `GearlogKit/Theme.swift` (`Palette`, `Typeface`). Views never use hex.

## Colour
| Token | Light | Dark | Use |
|---|---|---|---|
| `Palette.background` | #F4F4F2 | #000000 | screen background (warm grey / true black) |
| `Palette.card` | #FFFFFF | #1C1C1E | cards, grouped rows |
| `Palette.primary` | #0B0B0C | #F5F5F7 | text, primary buttons (fill), progress |
| `Palette.onPrimary` | #FFFFFF | #000000 | text on primary buttons |
| `Palette.secondary` | #6B6B70 | #98989F | subtitles, units, ok/watch status |
| `Palette.separator` | #EFEFEC | #2C2C2E | row dividers, chart grid |
| `Palette.wheel` | #DADAD6 | #3A3A3C | bike drawing wheels, chevrons, outlines |
| `Palette.frame` | #0B0B0C | #D4FF3A | bike drawing frame |
| `Palette.due` | #A85A00 | #F0A43A | due soon |
| `Palette.over` | #C42B20 | #FF6B60 | overdue, "Retire" |
| `Palette.lime` | #D4FF3A | | brand only: app icon, Welcome mark, dark-mode frame line |
| `Palette.strava` | #FC4C02 | | Strava dot only |

`Palette.status(_:)` maps wear status → colour (ok and watch stay neutral). Status colour always comes with words.

## Type
System font (SF Pro) with text styles so Dynamic Type works: `.largeTitle.bold()` screen titles, `.title2.bold()`
section titles, `.headline`/`.body.weight(.semibold)` row titles, `.footnote` subtitles, `.caption` units.
Hero numbers: `Typeface.numeral(size)` — system bold with monospaced digits, negative tracking
(−2 at 56 pt, −4 at 96 pt). Sizes: Garage odometer 56, Part remaining 96, Cost per day 72, Bike stats 22, widget 40.

## Shape & spacing
Screen padding 20 pt. Hero cards radius 28, cards/groups 22, buttons capsule (56 pt high). Rows ≥ 50 pt
(status rows 62 pt). Continuous corners everywhere. Floating tab bar is the system one (iOS 18).

## Components (mockup → code)
`BikeHeroCard` · `GroupCard` + `RowDivider` · `StatusRow` (title, subtitle, ONE status phrase) · `ValueRow` ·
`GroupLabel` · `Loaded` (loading / error / refresh) · `BikeArt` (line drawing until a photo exists) · native
`ProgressView`, `Picker(.segmented)`, `Menu`, `Chart`, swipe actions, `ContentUnavailableView`.

## Icons
SF Symbols only. Tabs: `house`, `wrench.and.screwdriver`, `waveform.path`, `figure.run`. Widget: `link` (chain),
`figure.run` (shoe). No emoji.

## Motion & haptics
System transitions only. `.sensoryFeedback(.success, …)` after saving a replacement (TODO). Respect Reduce Motion.

## Minimal rules
One headline number per card · one status cue per row · colour always with words · no sync banners, no decorative
chips · lime never signals status · secondary facts move one level deeper (cost per day lives on Bike, not Garage).
