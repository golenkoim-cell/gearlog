# 07 · Design system

Tokens live in `web/src/styles/tokens.css`; shared classes in `ui.css`; components in `components/ui.tsx`.

## Colour
| Token | Hex | Use |
|---|---|---|
| `--bg` | #0B0C0E | app background |
| `--surface` | #16181C | cards, lists |
| `--surface-2` | #1F2228 | icon buttons, chips, inactive tiles |
| `--line` | #23262C | row dividers |
| `--track` / `--track-2` | #2A2E35 / #3A3F48 | bar tracks, selected segment, chart bars |
| `--text` | #F4F5F7 | primary text, "watch" status |
| `--text-2` | #C9CDD3 | secondary values |
| `--muted` / `--dim` | #9BA1AB / #868C96 | subtitles / labels (both ≥ 4.5:1 on surfaces) |
| `--accent` | #D4FF3A | FILL only: primary buttons, hero cards, avatar, active pills (text on it: `--on-accent` #0B0C0E) |
| `--accent-ink` | #D4FF3A dark · #4D6B00 light | TEXT/STROKE: ok status, links, active tab, rings, chart lines |
| `--warn` | #FFB23E | due soon |
| `--danger` | #FF6B5E | overdue |
| `--strava` | #FC4C02 | Strava dot/tile only |

Status tints for icon tiles: amber 12 %, coral 14 % alpha over the surface. Status colour always comes with words.

## Type
Space Grotesk 700 for titles and numbers; Inter 400–700 for everything else.
Large title 34/700 −0.5 · screen title (pushed) 17/700 · hero number 40/700 −1 · card title 21/700 · section title 18/700 ·
row title 15/600 · body 15/400 · subtitle 12–13/400–500 · section label 12/700 uppercase +0.8 · tab label 11/600.

## Shape & spacing
Screen padding 20 px; vertical rhythm 14–20 px. Radii: hero card 24–26, card 20, list 18–22, tile/button 16, chip 10,
icon tile 10–12, segmented 14 (inner 10). Touch targets ≥ 44 px. Tab bar 84 px incl. home indicator.

## Components (mockup → code)
Health ring · wear bar (4 px, status colour) · icon tile (40 px) · status badge text · segmented control · chip ·
toggle (52 × 32) · bottom action bar (secondary + primary) · bottom sheet (Log service) · tab bar (Garage, Service,
Rides, Insights) · bike line drawing (`BikeArt`) until a photo exists.

## Icons
24 px stroke 1.8, round caps — `components/Icon.tsx`. Category → icon map in the same file. No emoji.

## PWA on iPhone
`viewport-fit=cover`, `apple-mobile-web-app-status-bar-style=black-translucent`, safe-area padding top and bottom,
`100dvh`, no hover-only affordances, disable overscroll bounce on the body.

## Light mode
Follows the system (`prefers-color-scheme`), overridable with `html[data-theme]`. Lime stays a fill; ink switches to
olive so text passes 4.5:1 on white.

| Token | Light |
|---|---|
| `--bg` / `--surface` / `--surface-2` | #F4F5F2 / #FFFFFF / #ECEEEA |
| `--line` / `--track` / `--track-2` | #E8EAE5 / #E3E6DF / #C9CDC4 |
| `--text` / `--text-2` / `--muted` / `--dim` | #101214 / #3B4048 / #5E646D / #636974 |
| `--accent-ink` / `--warn` / `--danger` | #4D6B00 / #A15C00 / #C9362A |

## Minimal rules
One headline number per card · one status cue per row (a coloured phrase in lists; a % in component lists; a bar only
where the bar IS the content, like the component gauge) · colour always with words · no sync banners, no decorative
chips · secondary facts move one level deeper (cost per day lives on Bike detail, not the Garage card).
