import type { LayerSpecification, SourceSpecification, ExpressionSpecification } from "maplibre-gl";
import { OPENFREEMAP_SOURCE, FIRST_LABEL_LAYER } from "./map-style";

/**
 * Static specs for the app's runtime map layers (country highlight, density
 * zones, connections, person pins). Kept separate from MapCanvas so they can be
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

/** Runtime GeoJSON sources, keyed by id. Country polygons load from a static file. */
export const dataSources: Record<string, SourceSpecification> = {
  countries: { type: "geojson", data: "/countries.geojson" },
  zones: { type: "geojson", data: EMPTY_FC },
  "zone-rims": { type: "geojson", data: EMPTY_FC },
  "zone-labels": { type: "geojson", data: EMPTY_FC },
  connections: { type: "geojson", data: EMPTY_FC },
  people: { type: "geojson", data: EMPTY_FC },
};

/** A layer plus where to insert it (`before` = keep it under the base labels). */
export interface PlacedLayer {
  layer: LayerSpecification;
  before?: string;
}

export function dataLayers(): PlacedLayer[] {
  return [
    // -- country highlight: whole-country neon wash, kept below base labels --
    {
      before: FIRST_LABEL_LAYER,
      layer: {
        id: "country-fill",
        type: "fill",
        source: "countries",
        paint: {
          "fill-color": "#22d3ee",
          "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.1, 0],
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
          "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 1.6, 0],
          "line-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.8, 0],
          "line-blur": 0.6,
        },
      },
    },
    // -- density zones: layered haze fills + blurred rim, below base labels --
    {
      before: FIRST_LABEL_LAYER,
      layer: {
        id: "zone-fill",
        type: "fill",
        source: "zones",
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"] },
      },
    },
    {
      before: FIRST_LABEL_LAYER,
      layer: {
        id: "zone-rim",
        type: "line",
        source: "zone-rims",
        paint: {
          "line-color": ["get", "color"],
          "line-opacity": ["get", "opacity"],
          "line-width": 1,
          "line-blur": 3,
          "line-dasharray": [1, 5],
        },
      },
    },
    // -- zone count badges (above base labels) --
    {
      layer: {
        id: "zone-label",
        type: "symbol",
        source: "zone-labels",
        layout: {
          "text-field": ["get", "count"],
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "text-offset": [0.9, -0.9],
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": ["get", "color"],
          "text-halo-color": "rgba(7,10,16,0.85)",
          "text-halo-width": 1.6,
        },
      },
    },
    // -- connection lines: soft glow underlay + bright core (above labels) --
    {
      layer: {
        id: "conn-glow",
        type: "line",
        source: "connections",
        layout: { "line-cap": "round" },
        paint: { "line-color": "#e14bd6", "line-width": 5, "line-opacity": 0.1, "line-blur": 3 },
      },
    },
    {
      layer: {
        id: "conn-core",
        type: "line",
        source: "connections",
        layout: { "line-cap": "round" },
        paint: { "line-color": "#e14bd6", "line-width": 1.4, "line-opacity": 0.55, "line-dasharray": [4, 6] },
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
  ];
}

export { OPENFREEMAP_SOURCE };
