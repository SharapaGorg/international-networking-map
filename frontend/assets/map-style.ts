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
    // urban footprint: built-up land reads as a soft neon patch as you zoom into
    // a country, so cities are visible as *areas*, not just late-appearing names.
    // Invisible far out; a gentle cyan-violet glow deepening from ~z7.
    {
      id: "landuse-urban",
      type: "fill",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "landuse",
      filter: ["in", ["get", "class"], ["literal", ["residential", "commercial", "retail", "industrial"]]],
      minzoom: 6,
      paint: {
        "fill-color": [
          "match", ["get", "class"],
          "residential", "#16273f",
          "commercial", "#231d3a",
          "retail", "#231d3a",
          "#141b2b", // industrial + fallback: dimmer, cooler
        ],
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0, 10, 0.16, 14, 0.3],
      },
    },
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
    // city / municipal borders (county = 6, municipality = 8): faint dotted lines
    // that fade in from mid zoom, so a city's extent is legible as you close in.
    {
      id: "boundary-municipal",
      type: "line",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "boundary",
      filter: ["in", ["get", "admin_level"], ["literal", [6, 8]]],
      minzoom: 6,
      paint: {
        "line-color": "#22384a",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0, 8, 0.28, 11, 0.42],
        "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.3, 12, 0.8],
        "line-dasharray": [1, 3],
      },
    },

    // --- labels sit on top of the basemap; data layers are added above these ---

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
    // city / town names — cyan with a soft neon halo; grow when hovered
    {
      id: "label-city",
      type: "symbol",
      source: OPENFREEMAP_SOURCE,
      "source-layer": "place",
      filter: ["in", ["get", "class"], ["literal", ["city", "town", "village"]]],
      minzoom: 3.5,
      layout: {
        "text-field": LABEL_NAME,
        "text-font": ["Noto Sans Regular"],
        // text-size is a layout property, so it can't react to feature-state;
        // the hover cue lives in paint (color + neon halo) below instead
        "text-size": ["interpolate", ["linear"], ["zoom"], 3.5, 9.5, 10, 14],
        "text-max-width": 8,
      },
      paint: {
        "text-color": [
          "case", ["boolean", ["feature-state", "hover"], false], "#eafcff", "#a9d8e8",
        ],
        "text-halo-color": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          "rgba(34,211,238,0.9)",
          "rgba(4,7,13,0.9)",
        ],
        "text-halo-width": ["case", ["boolean", ["feature-state", "hover"], false], 2.2, 1.2],
        "text-halo-blur": ["case", ["boolean", ["feature-state", "hover"], false], 2, 0],
      },
    },
  ],
};

/** Layer id above which country-highlight layers are inserted (kept under labels). */
export const FIRST_LABEL_LAYER = "label-country";
