# Map follow-ups — round 2

**Date:** 2026-07-07
**Status:** Backlog. Captured before clearing the conversation. Two items left.

## Where things stand (done, on `master`)
The MapLibre map has grown a lot. Recent commits:
- `cc419b4` — person→country point-in-polygon foundation (`usePersonCountries.ts`) + always-on country tint by **people count** (20-step cyan→magenta ramp, `map-layers.ts` `countTintColor/Opacity`).
- `61c0fc7` — country-hover panel (`CountryPanel.vue`), unified label language (ru→en→latin→name), **life-places** (birth/study) data model + `PlacePicker.vue`, selection overlay (amber birthplace line, green study lines + markers, cyan connection highlight via per-edge `hl`), marching-ants dash animation (visibility-paused rAF in `MapCanvas.vue`).
- `ec2a43b` — city-only place labels (first comma segment), click-to-pin country panel.

Key files: `frontend/components/MapCanvas.vue`, `frontend/assets/map-style.ts`,
`frontend/assets/map-layers.ts`, `frontend/composables/{usePersonCountries,useSelectionGeo}.ts`,
`frontend/components/{CountryPanel,PlacePicker,PersonForm}.vue`, `frontend/pages/index.vue`.
Backend life-places: `backend/app/models.py` (`Place`, `PlaceKind`), `schemas.py`, `routers/people.py`.
Tests: frontend vitest (34) + backend pytest (33), all green. Build clean.
Backend uses `create_all` (no migrations) — new tables auto-create on reload.

Data model recap: `Person.lat/lng` = current residence (map pin). `Place` rows =
`kind` (birth 0..1 | study 0..n) + lat/lng/label. Index `usePersonCountries`
gives `byCountry`/`counts`/`nameOf`/`countryOf` keyed by numeric country id.

---

## Task #3 — multiple people at the same point (stacked pins)
Hovering a pin shows only ONE person even when several share identical coords
(common: a city used as location → same lat/lng). 
- Tooltip should list **all** people at that point (group by rounded-coord key).
- Optional count badge on stacked pins.
- Clicking a stack lets the user pick among them (chooser list, or fan/spider
  out) instead of always selecting the top one.
- Touches `showPopup()` and the `people-core` click/mousemove handlers in
  `MapCanvas.vue`. Keep it performant (no permanent rAF beyond the existing dash
  loop). Independent of everything else.
- Suggested: a pure helper `groupByCoord(people, precision)` in a composable,
  unit-tested (follow the `useSelectionGeo`/`usePersonCountries` pure-helper +
  `__tests__` pattern). MapCanvas looks up the group for the hovered/clicked pin.

## Task #8 — cities visible when zooming in (extents, not just names)
Right now only **city labels** show, and only when zoomed in very far
(`label-city` minzoom 4, `place` source-layer). The user wants cities to read as
**places/areas** as you zoom into a country — see their footprint/boundaries,
not just a name that appears at extreme zoom.

OpenMapTiles (OpenFreeMap `planet`) schema gives us, currently unused:
- **`landuse`** source-layer — `class` residential / commercial / industrial /
  etc. Rendering `residential` (+maybe commercial) as a subtle neon fill at mid
  zoom (~z7+) would make urban footprints visible — the cheapest "cities appear"
  win. Fits the cyberpunk palette (dim cyan/violet fill, low opacity).
- **`boundary`** source-layer at higher `admin_level` (6 = county/okrug, 8 =
  municipality) — draw faint dashed lines from ~z6–8 so city/municipal borders
  show. We already draw admin_level ≤2 and ==4.
- **`place`** labels — lower `label-city` minzoom and/or relax the class filter /
  bump `text-size` so names appear sooner and denser.

Design direction (validate + implement next session):
1. Add a `landuse` fill layer (residential/urban) below labels, opacity ramped by
   zoom (invisible at low zoom, gentle glow by z7–10). Primary deliverable.
2. Add city/municipal boundary lines (`boundary`, admin_level in [6,8]) from mid
   zoom, dashed and faint like the existing country/state borders.
3. Lower `label-city` minzoom (e.g. 4→3.5 or keep but raise density) so names
   come in earlier.
All changes live in `frontend/assets/map-style.ts` and are validated by the
existing `assets/__tests__/mapStyle.spec.ts` style-spec test — add layers there
implicitly (it validates the whole style). Verify visually in the running app.

**Open question for the user:** "границы городов" — do they mean the urban
*footprint fill* (landuse, recommended), the administrative *boundary lines*, or
both? Default to the landuse fill + names-sooner; add boundary lines if they
confirm.
