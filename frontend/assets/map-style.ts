import type { StyleSpecification, ExpressionSpecification } from "maplibre-gl";

/**
 * Custom cyberpunk basemap style over OpenFreeMap's free, keyless vector tiles
 * (OpenMapTiles schema). This is the cure for the old map's greyness: every
 * color is authored here, so the map is crisp and on-palette at any zoom — no
 * CSS filter smearing raster tiles.
 *
 * Only the basemap lives here. Data layers (country highlight, density zones,
 * connections, person pins) are added at runtime by MapCanvas so they can be
 * driven by app state.
 *
 * `promoteId` lifts the place label `name` into the feature id so we can drive
 * per-city hover highlighting via feature-state.
 */

const CYAN = "#22d3ee";
const LAND = "#090e16";
const WATER = "#04070d";

/**
 * One consistent label language instead of each place in its own native script.
 * Prefer Russian, fall back to English, then the Latin transliteration
 * (populated for ~everything), and finally the raw local name.
 */
const LABEL_NAME: ExpressionSpecification = [
  "coalesce",
  ["get", "name:ru"],
  ["get", "name:en"],
  ["get", "name:latin"],
  ["get", "name"],
];

/**
 * Place importance from OpenMapTiles: `rank` 1 = most important (Moscow is rank 1
 * + capital), higher = less. Drives city-node size and label size so a major city
 * dominates and a village stays a speck. Defaults to 8 when a feature lacks a rank.
 */
const PLACE_RANK: ExpressionSpecification = ["number", ["get", "rank"], 8];

/** Capitals (Moscow) get a size bump so they read as the primary node. */
const CAPITAL_BOOST: ExpressionSpecification = ["case", ["==", ["get", "capital"], 1], 1.45, 1];
/** Importance→size multiplier for city nodes: rank 1 full, rank 14 a quarter. */
const NODE_RANK_FACTOR: ExpressionSpecification = [
  "interpolate", ["linear"], PLACE_RANK, 1, 1, 4, 0.68, 8, 0.42, 14, 0.24,
];
/** City colour by tier so places read as coloured and a capital pops: capital =
 *  gold (Moscow), city = cyan, town = violet. */
const CITY_TIER_COLOR: ExpressionSpecification = [
  "case",
  ["==", ["get", "capital"], 1], "#ffcf33",
  ["==", ["get", "class"], "city"], "#22d3ee",
  "#c77dff",
];

export const OPENFREEMAP_SOURCE = "openmaptiles";

export const mapStyle: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sprite: "https://tiles.openfreemap.org/sprites/ofm_f384/ofm",
  sources: {
    [OPENFREEMAP_SOURCE]: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
      promoteId: { place: "name" },
      attribution:
        '© <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    },
  },
  layers: [
    // deep space background — land sits just above the near-black vignette
    { id: "bg", type: "background", paint: { "background-color": LAND } },

    // seas read as darker voids beneath the land
    {
      id: "water",
      type: "fill",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "water",
      paint: { "fill-color": WATER },
    },
    // subtle wooded relief so continents aren't flat
    {
      id: "landcover",
      type: "fill",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "landcover",
      filter: ["==", ["get", "class"], "wood"],
      paint: { "fill-color": "#0c1524", "fill-opacity": 0.5 },
    },
    // NB: no landuse "urban footprint" fill — it painted every settlement the
    // same, so a village looked like Moscow. Cities are emphasised by IMPORTANCE
    // instead (place rank), in the city-node + label layers near the top.
    // neon coastline: the outline of every water polygon, faintly lit cyan
    {
      id: "coastline",
      type: "line",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "water",
      paint: {
        "line-color": CYAN,
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 2, 0.12, 7, 0.28],
        "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.4, 8, 1.1],
        "line-blur": 0.6,
      },
    },
    // muted road grid — present but never shouting
    {
      id: "roads",
      type: "line",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
      minzoom: 5,
      paint: {
        "line-color": "#1b3550",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.25, 12, 0.55],
        "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.4, 14, 2.4],
      },
    },
    // country borders: cold cyan dashes
    {
      id: "boundary-country",
      type: "line",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "boundary",
      filter: ["<=", ["get", "admin_level"], 2],
      paint: {
        "line-color": "#2f6f8a",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 2, 0.35, 6, 0.6],
        "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.5, 8, 1.4],
        "line-dasharray": [3, 2],
      },
    },
    {
      id: "boundary-state",
      type: "line",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "boundary",
      filter: ["==", ["get", "admin_level"], 4],
      minzoom: 4,
      paint: {
        "line-color": "#274255",
        "line-opacity": 0.35,
        "line-width": 0.6,
        "line-dasharray": [2, 3],
      },
    },
    // NB: OSM admin borders at admin_level 6/8 are city *districts* (районы), only
    // in the tiles at extreme zoom — we don't draw them. Cities are emphasised by
    // IMPORTANCE (place rank) via the city nodes + graded labels below.

    // --- labels + city nodes sit on top of the basemap; data layers go above ---

    // country names — spaced, faint, atmospheric
    {
      id: "label-country",
      type: "symbol",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "place",
      filter: ["==", ["get", "class"], "country"],
      layout: {
        "text-field": LABEL_NAME,
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 5, 15],
        "text-letter-spacing": 0.22,
        "text-transform": "uppercase",
        "text-max-width": 7,
      },
      paint: {
        "text-color": "#7fa6c4",
        "text-halo-color": LAND,
        "text-halo-width": 1.4,
        "text-opacity": ["interpolate", ["linear"], ["zoom"], 2, 0.55, 5, 0.8],
      },
    },

    // CITY NODE (glow): a neon halo whose size follows the place's importance, so
    // Moscow (rank 1, capital) is a big bright node and a small town is a faint
    // speck. THIS is what makes major cities stand out among the villages.
    {
      id: "city-node-glow",
      type: "circle",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "place",
      filter: ["in", ["get", "class"], ["literal", ["city", "town"]]],
      minzoom: 3.5,
      paint: {
        "circle-color": CITY_TIER_COLOR,
        "circle-blur": 1,
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 3.5, 0.22, 8, 0.4, 12, 0.5],
        // zoom must stay the top-level interpolate input; rank/capital scale the
        // per-zoom base radius inside each output stop.
        "circle-radius": [
          "interpolate", ["linear"], ["zoom"],
          3.5, ["*", NODE_RANK_FACTOR, CAPITAL_BOOST, 4],
          8, ["*", NODE_RANK_FACTOR, CAPITAL_BOOST, 8],
          12, ["*", NODE_RANK_FACTOR, CAPITAL_BOOST, 15],
        ],
      },
    },
    // crisp bright core of the city node
    {
      id: "city-node",
      type: "circle",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "place",
      filter: ["in", ["get", "class"], ["literal", ["city", "town"]]],
      minzoom: 3.5,
      paint: {
        "circle-color": CITY_TIER_COLOR,
        "circle-stroke-color": "#eafcff",
        "circle-stroke-width": 0.6,
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 3.5, 0.85, 6, 1],
        "circle-radius": [
          "interpolate", ["linear"], ["zoom"],
          3.5, ["*", NODE_RANK_FACTOR, CAPITAL_BOOST, 1.6],
          8, ["*", NODE_RANK_FACTOR, CAPITAL_BOOST, 3],
          12, ["*", NODE_RANK_FACTOR, CAPITAL_BOOST, 5],
        ],
      },
    },

    // CITY names (class=city) — size scales with importance so Moscow dominates;
    // symbol-sort-key = rank makes important cities win label collisions (minor
    // ones drop out when crowded, reappearing as you zoom). Hover cue preserved.
    {
      id: "label-city",
      type: "symbol",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "place",
      filter: ["==", ["get", "class"], "city"],
      minzoom: 3.5,
      layout: {
        "text-field": LABEL_NAME,
        "text-font": ["Noto Sans Bold"],
        "symbol-sort-key": PLACE_RANK,
        // top-level zoom interpolate; each stop is a rank-graded size so Moscow
        // (rank 1) towers over a rank-14 city at every zoom.
        "text-size": [
          "interpolate", ["linear"], ["zoom"],
          3.5, ["interpolate", ["linear"], PLACE_RANK, 1, 13.5, 4, 11, 8, 9.5, 14, 8],
          8, ["interpolate", ["linear"], PLACE_RANK, 1, 18, 4, 15, 8, 12.5, 14, 10.5],
          12, ["interpolate", ["linear"], PLACE_RANK, 1, 23, 4, 18, 8, 15, 14, 12.5],
        ],
        "text-offset": [0, 0.8],
        "text-anchor": "top",
        "text-max-width": 8,
      },
      paint: {
        "text-color": [
          "case",
          ["boolean", ["feature-state", "hover"], false], "#eafcff",
          ["==", ["get", "capital"], 1], "#ffe08a",
          "#bfe6f4",
        ],
        "text-halo-color": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          "rgba(34,211,238,0.9)",
          "rgba(4,7,13,0.92)",
        ],
        "text-halo-width": ["case", ["boolean", ["feature-state", "hover"], false], 2.2, 1.3],
        "text-halo-blur": ["case", ["boolean", ["feature-state", "hover"], false], 2, 0],
      },
    },
    // TOWN names — smaller, dimmer, appear only from mid zoom
    {
      id: "label-town",
      type: "symbol",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "place",
      filter: ["==", ["get", "class"], "town"],
      minzoom: 7,
      layout: {
        "text-field": LABEL_NAME,
        "text-font": ["Noto Sans Regular"],
        "symbol-sort-key": PLACE_RANK,
        "text-size": ["interpolate", ["linear"], ["zoom"], 7, 9.5, 12, 12.5],
        "text-max-width": 8,
      },
      paint: {
        "text-color": "#89b6c9",
        "text-halo-color": "rgba(4,7,13,0.9)",
        "text-halo-width": 1.2,
      },
    },
    // VILLAGE / HAMLET names — tiny, and only when you are zoomed right in, so a
    // region view is never buried under micro-settlements.
    {
      id: "label-village",
      type: "symbol",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "place",
      filter: ["in", ["get", "class"], ["literal", ["village", "hamlet"]]],
      minzoom: 11,
      layout: {
        "text-field": LABEL_NAME,
        "text-font": ["Noto Sans Regular"],
        "symbol-sort-key": PLACE_RANK,
        "text-size": ["interpolate", ["linear"], ["zoom"], 11, 9, 14, 11],
        "text-max-width": 7,
      },
      paint: {
        "text-color": "#5f7f8f",
        "text-halo-color": "rgba(4,7,13,0.85)",
        "text-halo-width": 1,
      },
    },
  ],
};

/** Layer id above which country-highlight layers are inserted (kept under labels). */
export const FIRST_LABEL_LAYER = "label-country";

/**
 * Layer id above which the big translucent app *fills* (country tint, density
 * zones) are inserted, so they sit UNDER the basemap admin borders instead of
 * washing them out. Anything drawn `before` this lands beneath every boundary
 * line — the fix for "the country wash swallowed all the borders".
 */
export const FIRST_BOUNDARY_LAYER = "boundary-country";
