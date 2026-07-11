import type { LayerSpecification, SourceSpecification, ExpressionSpecification } from "maplibre-gl";
import { OPENFREEMAP_SOURCE, FIRST_LABEL_LAYER, FIRST_BOUNDARY_LAYER } from "./map-style";

/**
 * Static specs for the app's runtime map layers (country highlight, density
 * connections, person pins). Kept separate from MapCanvas so they can be
 * validated against the MapLibre style spec in a unit test — catching bad paint
 * expressions that would otherwise only blow up in the browser. The GeoJSON
 * *data* is filled in at runtime by MapCanvas; here every source starts empty.
 */

const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/** feature-state driven value: one output when hovered, another when selected, else base. */
export function hoverExpr(whenHover: number, whenSelected: number, base: number): ExpressionSpecification {
  return [
    "case",
    ["boolean", ["feature-state", "hover"], false], whenHover,
    ["boolean", ["feature-state", "selected"], false], whenSelected,
    base,
  ];
}

/** People count for a country, from feature-state; 0 when unset (`to-number` maps null→0). */
const COUNTRY_COUNT: ExpressionSpecification = ["to-number", ["feature-state", "count"], 0];
/** True when a country holds at least one acquaintance. */
const COUNTRY_POPULATED: ExpressionSpecification = [">", COUNTRY_COUNT, 0];

/**
 * Country tint ramp: one fresh shade for every 2 people, from 2 up to 40 — 20
 * fine steps. Colour drifts cyan→magenta and the wash slowly deepens, so a
 * personal network reads as a smooth gradient rather than a few buckets. Counts
 * below 2 clamp to the first stop; counts above 40 clamp to the last.
 */
const TINT_MIN = 2;
const TINT_MAX = 40;
const TINT_STEP = 2;
const TINT_FROM = "#22d3ee"; // few people → cyan
const TINT_TO = "#e14bd6"; // many people → magenta
const TINT_OPACITY_LO = 0.14;
const TINT_OPACITY_HI = 0.5;

function hexLerp(a: string, b: string, t: number): string {
  const na = parseInt(a.slice(1), 16);
  const nb = parseInt(b.slice(1), 16);
  const ch = (n: number, shift: number) => (n >> shift) & 255;
  const mix = (shift: number) => Math.round(ch(na, shift) + (ch(nb, shift) - ch(na, shift)) * t);
  return `#${[mix(16), mix(8), mix(0)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** `interpolate` stops [n, colour] every 2 people over 2..40. */
export function countTintColor(): ExpressionSpecification {
  const stops: (number | string)[] = [];
  const span = TINT_MAX - TINT_MIN;
  for (let n = TINT_MIN; n <= TINT_MAX; n += TINT_STEP) {
    stops.push(n, hexLerp(TINT_FROM, TINT_TO, (n - TINT_MIN) / span));
  }
  return ["interpolate", ["linear"], COUNTRY_COUNT, ...stops] as ExpressionSpecification;
}

/** `interpolate` stops [n, opacity] every 2 people over 2..40, deepening. */
export function countTintOpacity(): ExpressionSpecification {
  const stops: number[] = [];
  const span = TINT_MAX - TINT_MIN;
  for (let n = TINT_MIN; n <= TINT_MAX; n += TINT_STEP) {
    const o = TINT_OPACITY_LO + (TINT_OPACITY_HI - TINT_OPACITY_LO) * ((n - TINT_MIN) / span);
    stops.push(n, Math.round(o * 1000) / 1000);
  }
  return ["interpolate", ["linear"], COUNTRY_COUNT, ...stops] as ExpressionSpecification;
}

/** Runtime GeoJSON sources, keyed by id. Country polygons load from a static file. */
export const dataSources: Record<string, SourceSpecification> = {
  countries: { type: "geojson", data: "/countries.geojson" },
  // real built-up footprints of every city ≥100k (Natural Earth urban areas
  // joined to populated places), so cities have a true outline at any zoom.
  cities: { type: "geojson", data: "/cities.geojson" },
  connections: { type: "geojson", data: EMPTY_FC },
  origins: { type: "geojson", data: EMPTY_FC },
  "origin-points": { type: "geojson", data: EMPTY_FC },
  people: { type: "geojson", data: EMPTY_FC },
  "pin-stacks": { type: "geojson", data: EMPTY_FC },
};

/** Line colour by place kind: birthplace links are amber, study links are green. */
const ORIGIN_COLOR: ExpressionSpecification = ["match", ["get", "kind"], "birth", "#f5d90a", "#43e0a0"];

/**
 * City colour by population: cooler/dimmer for a ~100k town, heating through
 * cyan→violet→magenta→gold as it grows, so a metropolis (Moscow ~12M) glows gold
 * while a small city stays a faint teal. Reads off the `pop` property.
 */
const CITY_POP_COLOR: ExpressionSpecification = [
  "interpolate", ["linear"], ["get", "pop"],
  100000, "#178ba3",
  750000, "#22d3ee",
  3000000, "#7c5cff",
  8000000, "#e14bd6",
  15000000, "#ffcf33",
];

/** A layer plus where to insert it (`before` = keep it under the base labels). */
export interface PlacedLayer {
  layer: LayerSpecification;
  before?: string;
}

export function dataLayers(): PlacedLayer[] {
  return [
    // -- country highlight: whole-country neon wash. Sits UNDER the basemap
    //    admin borders (before boundary-country) so it never washes them out. --
    {
      before: FIRST_BOUNDARY_LAYER,
      layer: {
        id: "country-fill",
        type: "fill",
        source: "countries",
        paint: {
          // populated countries stay tinted: a fresh shade every 2 people over
          // a 2→40 range (20 fine steps, cyan→magenta) so the crowd size reads
          // as a smooth gradient. Empty countries render transparent (guarded).
          "fill-color": countTintColor(),
          // base wash deepens with count; hover adds a fixed lift on top
          "fill-opacity": [
            "+",
            ["case", COUNTRY_POPULATED, countTintOpacity(), 0],
            ["case", ["boolean", ["feature-state", "hover"], false], 0.1, 0],
          ],
        },
      },
    },
    {
      before: FIRST_LABEL_LAYER,
      layer: {
        id: "country-line",
        type: "line",
        source: "countries",
        paint: {
          "line-color": "#5eeaff",
          // persistent outline on populated countries; hover thickens it
          "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 1.6, COUNTRY_POPULATED, 0.8, 0],
          "line-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.85, COUNTRY_POPULATED, 0.38, 0],
          "line-blur": 0.6,
        },
      },
    },
    // -- city footprints (≥100k): real outline of each city, coloured by
    //    population so a metropolis reads hotter than a mid-size town. Under the
    //    base labels; visible at any zoom (small far out, filling in as you near). --
    {
      before: FIRST_LABEL_LAYER,
      layer: {
        id: "city-area-fill",
        type: "fill",
        source: "cities",
        paint: {
          "fill-color": CITY_POP_COLOR,
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.12, 8, 0.22, 12, 0.3],
        },
      },
    },
    {
      before: FIRST_LABEL_LAYER,
      layer: {
        id: "city-area-outline",
        type: "line",
        source: "cities",
        paint: {
          "line-color": CITY_POP_COLOR,
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.5, 9, 0.8],
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 10, 1.6],
          "line-blur": 0.3,
        },
      },
    },
    // -- connection lines: soft glow underlay + bright core (above labels) --
    // `hl` per feature: "on" = incident to the selected person (bright cyan),
    // "off" = dimmed while someone else is selected, else normal magenta.
    {
      layer: {
        id: "conn-glow",
        type: "line",
        source: "connections",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ["match", ["get", "hl"], "on", "#5eeaff", "#e14bd6"],
          "line-width": ["match", ["get", "hl"], "on", 6, 5],
          "line-opacity": ["match", ["get", "hl"], "on", 0.2, "off", 0.03, 0.1],
          "line-blur": 3,
        },
      },
    },
    {
      layer: {
        id: "conn-core",
        type: "line",
        source: "connections",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ["match", ["get", "hl"], "on", "#5eeaff", "#e14bd6"],
          "line-width": ["match", ["get", "hl"], "on", 2, 1.4],
          "line-opacity": ["match", ["get", "hl"], "on", 0.85, "off", 0.1, 0.55],
          "line-dasharray": [4, 6],
        },
      },
    },
    // -- selected person's life-places: dashed lines to birthplace / study --
    {
      layer: {
        id: "origin-glow",
        type: "line",
        source: "origins",
        layout: { "line-cap": "round" },
        paint: { "line-color": ORIGIN_COLOR, "line-width": 5, "line-opacity": 0.14, "line-blur": 3 },
      },
    },
    {
      layer: {
        id: "origin-core",
        type: "line",
        source: "origins",
        layout: { "line-cap": "round" },
        paint: { "line-color": ORIGIN_COLOR, "line-width": 1.6, "line-opacity": 0.85, "line-dasharray": [3, 4] },
      },
    },
    // place markers: hollow ring + label, coloured by kind
    {
      layer: {
        id: "origin-point",
        type: "circle",
        source: "origin-points",
        paint: {
          "circle-radius": 5,
          "circle-color": "rgba(6,10,16,0.9)",
          "circle-stroke-color": ORIGIN_COLOR,
          "circle-stroke-width": 2,
        },
      },
    },
    {
      layer: {
        id: "origin-label",
        type: "symbol",
        source: "origin-points",
        layout: {
          "text-field": [
            "concat",
            ["match", ["get", "kind"], "birth", "родился: ", "учился: "],
            ["get", "label"],
          ],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-offset": [0, 1.2],
          "text-anchor": "top",
          "text-optional": true,
        },
        paint: {
          "text-color": ORIGIN_COLOR,
          "text-halo-color": "rgba(6,10,16,0.9)",
          "text-halo-width": 1.4,
        },
      },
    },
    // -- person pins: layered halos + interactive core (top) --
    {
      layer: {
        id: "people-halo",
        type: "circle",
        source: "people",
        paint: {
          "circle-color": ["get", "color"],
          "circle-blur": 1,
          "circle-radius": hoverExpr(16, 15, 12),
          "circle-opacity": hoverExpr(0.22, 0.16, 0.09),
        },
      },
    },
    {
      layer: {
        id: "people-glow",
        type: "circle",
        source: "people",
        paint: {
          "circle-color": ["get", "color"],
          "circle-blur": 0.5,
          "circle-radius": hoverExpr(11, 9, 8),
          "circle-opacity": hoverExpr(0.4, 0.35, 0.22),
        },
      },
    },
    {
      layer: {
        id: "people-ring",
        type: "circle",
        source: "people",
        paint: {
          "circle-radius": 13,
          "circle-color": "rgba(0,0,0,0)",
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 1.5,
          "circle-stroke-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 0.9, 0],
        },
      },
    },
    {
      layer: {
        id: "people-core",
        type: "circle",
        source: "people",
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": hoverExpr(7.5, 5.5, 5.5),
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 2,
        },
      },
    },
    {
      layer: {
        id: "people-spark",
        type: "circle",
        source: "people",
        paint: { "circle-color": "#eaf9ff", "circle-radius": 1.8, "circle-opacity": 0.95 },
      },
    },
    // stacked-pin count badge: one per point where 2+ people share coordinates,
    // sitting up-right of the cluster so a crowd reads at a glance (source holds
    // only multi-member stacks — see MapCanvas stackBadgesFC).
    {
      layer: {
        id: "pin-stack-badge",
        type: "symbol",
        source: "pin-stacks",
        layout: {
          "text-field": ["get", "count"],
          "text-font": ["Noto Sans Bold"],
          "text-size": 10,
          "text-offset": [1.1, -1.1],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": "#031017",
          "text-halo-color": "#5eeaff",
          "text-halo-width": 2.2,
        },
      },
    },
  ];
}

export { OPENFREEMAP_SOURCE };
