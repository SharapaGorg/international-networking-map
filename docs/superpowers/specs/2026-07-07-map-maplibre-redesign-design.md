# Map redesign: migrate to MapLibre GL, add country/city highlight, fix performance

**Date:** 2026-07-07
**Status:** Approved — implementing

## Problem

The current Leaflet map has four user-reported problems:

1. **Lags on pan** ("виснет при перемещении") — a heavy multi-stage CSS `filter`
   on `.leaflet-tile-pane` plus SVG `blur()` on density zones is re-composited
   every frame during pan.
2. **All grey** ("вся серая") — the `dark_all` raster basemap is pushed through
   the same CSS filter to fake a color palette.
3. **Not sharp** ("не особо чёткая") — raster tiles at fractional zoom
   (`zoomSnap: 0.5`) + retina scaling + filter blur it.
4. **No country/city highlight, no life** — hovering countries/cities does
   nothing; interactivity and animation are minimal.

Root cause: raster tiles + a CSS filter is the wrong foundation for a sharp,
recolorable, feature-highlightable, GPU-smooth map. Patching it on Leaflet
treats symptoms; the ceiling stays low.

## Decision

Migrate the map engine from **Leaflet (raster)** to **MapLibre GL (vector)**.

Why this is proportionate, not over-engineering:

- The `MapCanvas` public contract is tiny and stays unchanged:
  `props: { pendingPin }`, `emits: pin-click | map-click`, `defineExpose({ flyTo })`.
  `index.vue` and the rest of the app are untouched.
- The valuable, tested logic already lives in engine-agnostic
  `composables/useLocationZones.ts` (clustering, colors, intensity) — it stays.
- There are **no tests on `MapCanvas` itself** (only on stores and the zones
  composable), so the rewrite is ~270 lines of render code behind a fixed
  3-point contract, not an epic.
- Risk is bounded: because logic is already extracted, falling back to Leaflet
  if MapLibre disappoints is cheap.

MapLibre fixes each complaint at the root: vector = crisp at any zoom/DPI;
custom `style.json` = real palette, no filter; GPU compositing = smooth pan and
cheap glow via `circle-blur`; native `feature-state` = country/city highlight.

## Tech foundation

- Add `maplibre-gl` (v5) + its CSS. Remove `leaflet`, `@types/leaflet`, and
  `plugins/leaflet.client.ts` **at the end**, once the new component works.
- **Tiles:** OpenFreeMap (openfreemap.org) — free, keyless, no signup,
  OpenMapTiles schema (named layers: `boundary`, `place`, `water`,
  `transportation`, …). Self-hostable later if desired.
- **Style:** custom cyberpunk `style.json` kept in the repo
  (`frontend/assets/map-style.ts` or `.json`), derived from an OpenFreeMap dark
  base and recolored to the project palette (dark-navy land, cyan coasts/borders,
  muted road grid, glowing labels). No CSS filter on tiles.
- MapLibre is client-only: initialize via dynamic `import("maplibre-gl")` inside
  `onMounted` to avoid Nuxt SSR issues (mirrors how Leaflet used a `.client` plugin).

## Layer model (bottom → top)

1. **Basemap** — OpenFreeMap vector + custom style.
2. **Country highlight** — lightweight simplified admin-0 countries GeoJSON as a
   `fill` layer + `line` outline, driven by `feature-state: hover`. Hovered
   country washes neon, border brightens, name label lifts. (OpenMapTiles
   `boundary` is line-only, so a small polygon source is needed for a full-country
   fill wash; tens of KB, ships with the app.)
   **Cities** — highlight the hovered `place` label from the vector tiles via
   `feature-state` (glow / slight scale).
3. **Density zones** — geo-circle polygons generated from `computeZones`
   (centroid + `radiusKm`) as layered `fill` for the haze + count-badge symbol.
   Reuses `computeZones`; adds a pure, unit-tested `geoCircle(lat, lng, km)` helper.
4. **Connections** — GeoJSON `LineString` source, two `line` layers: wide blurred
   glow + thin bright core.
5. **Person pins** — GeoJSON point source, layered `circle` layers (blurred halo
   via `circle-blur`, glow, core), styled by `feature-state` (hover / selected)
   and by tag color as a data-driven `color` property.
6. **Pending pin** — pulsing beacon (DOM marker with CSS keyframes, or animated
   symbol) for the add-person flow.

## Interactivity & animation

- Hover country → neon fill wash + name (feature-state).
- Hover city label → glow / scale.
- Hover pin → swell + halo flare (feature-state) + tooltip (name, place).
- Click pin → `emit("pin-click", id)`, selection ring.
- Click empty map → `emit("map-click", { lat, lng })`.
- `flyTo(lat, lng, zoom)` → MapLibre `flyTo` with easing (smooth by default).
- Entrance: pins ramp in on load.
- Pulsing pending pin.
- Ambient life: subtle slow dash animation on connection lines (kept cheap).

## Migration & testing

- Rewrite `MapCanvas.vue` internals only; keep props/emits/expose identical so
  `index.vue` is untouched.
- Client-side init via dynamic import in `onMounted`.
- New pure helpers (`geoCircle`, any color/GeoJSON builders) get unit tests;
  existing `useLocationZones` tests stay green.
- Remove Leaflet deps + plugin last.
- Verify with `npm test` and a manual run of the app. Acceptance:
  - Pan is smooth (no per-frame filter recompositing).
  - Tiles are crisp and colored (no grey, no blur filter).
  - Hovering a country washes it neon; hovering a city glows its label.
  - Pins are interactive and animated (hover flare, selection, entrance).
  - `flyTo` works from the city search.
  - Add-person flow intact (pending pin on map click + on city pick).

## Out of scope

- No changes to stores, API, backend, or other components.
- City highlighting is label-level (vector `place`), not city-boundary polygons —
  global city polygons are impractical.
