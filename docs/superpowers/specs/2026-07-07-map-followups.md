# Map follow-ups (after MapLibre migration)

**Date:** 2026-07-07
**Status:** Backlog — not started. Captured before clearing the conversation.

Context: the MapLibre GL migration (see `2026-07-07-map-maplibre-redesign-design.md`)
is **done and working** (user confirmed connections + map look much better). These
three requests build on it. Relevant files: `frontend/components/MapCanvas.vue`,
`frontend/assets/map-layers.ts`, `frontend/assets/map-style.ts`,
`frontend/public/countries.geojson`, `frontend/pages/index.vue`.

## Shared foundation (do first) — Task #1 ✅ DONE
Implemented in `frontend/composables/usePersonCountries.ts` (+ 12 unit tests,
incl. real `countries.geojson` smoke test). Exports pure helpers `pointInRing`,
`pointInPolygon`, `pointInGeometry`, `countryIdAt`, `computePersonCountries`,
plus reactive `usePersonCountries(peopleRef)` → `{ byCountry, counts, nameOf,
countryOf }` keyed by numeric country id. `loadCountryFeatures()` fetches +
caches `/countries.geojson`. Index is id-keyed (map hover/feature-state use
numeric id); `nameOf` gives display names.

Map each person to a country via **point-in-polygon** against
`countries.geojson` (features have numeric `id` + `name`). Write a pure,
unit-tested ray-casting helper handling **Polygon and MultiPolygon** (no turf
dep; follow the `useLocationZones.ts` pure-helper + `__tests__` pattern).
Produce a reactive `countryName → Person[]` map (and counts), recomputed when
people change. **Tasks #2 and #4 depend on this. Task #3 does not.**

## 1. Country hover → right sidebar shows who's there — Task #2
On country hover, list that country's acquaintances in the right sidebar.
MapCanvas already tracks country hover (`hoverCountry`, mousemove on
`country-fill`). Emit a `country-hover` event (name / null) to `index.vue`,
which renders a panel in `right-slot` listing people (each clickable →
`onPinClick`). Resolve precedence with the existing PersonPanel/PersonForm in
`right-slot` (probably a transient overlay only when nothing is selected).
Debounce to avoid flicker.

## 2. Multiple people at the same point — Task #3
Hovering a pin shows only ONE person even when several share identical coords
(common: city used as location → same lat/lng). Fix: tooltip lists **all** people
at that point (group by rounded-coord key); optional count badge on stacked
pins; clicking a stack lets the user pick among them (chooser list, or fan/spider
out) instead of always the top one. Touches `showPopup()` and the `people-core`
click handler in MapCanvas. Keep it performant (no permanent rAF). Independent
of Task #1.

## 3. Always-on country tint by count — Task #4 ✅ DONE
**Decision:** ramp by **number of PEOPLE** (user confirmed 2026-07-07).
Implemented: `MapCanvas.applyCountryCounts()` writes each populated country's
headcount into `feature-state.count` (cleared when a country empties); called
from `syncData()` so it's reactive on people change, and once after
`loadCountryFeatures()` resolves. `country-fill`/`country-line` paint in
`map-layers.ts` ramp on `["to-number",["feature-state","count"],0]` (cyan→
magenta fill + opacity, faint persistent border), composing a hover lift on top.
Validated by the MapLibre style-spec test + build. NOT yet eyeballed live in the
browser with real data.

Countries containing someone stay tinted even without hover, color/intensity
scaled by count (from Task #1). Set feature-state `count` per populated country
id and drive `country-fill` paint with a data-driven interpolate on
`["feature-state","count"]` (cyan→magenta ramp like the zones, or opacity ramp).
Hover intensifies on top (compose states). **Clarify with user:** ramp by number
of PEOPLE or number of CONNECTIONS? (user said «кол-во связей» — ambiguous;
default to people count unless told otherwise). Reactive on people change.
