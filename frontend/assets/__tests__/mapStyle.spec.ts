import { describe, it, expect } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { mapStyle } from "../map-style";
import { dataSources, dataLayers, countTintColor, countTintOpacity } from "../map-layers";

/**
 * Assemble the exact style the browser builds — authored basemap plus the
 * runtime data layers — and validate it against the MapLibre style spec. This
 * catches malformed paint/layout expressions that Nuxt's build (typecheck off)
 * would miss and that would otherwise only throw at map load in the browser.
 */
describe("map style", () => {
  it("basemap + runtime layers pass MapLibre spec validation", () => {
    const full = {
      ...mapStyle,
      sources: { ...mapStyle.sources, ...dataSources },
      layers: [...mapStyle.layers, ...dataLayers().map((p) => p.layer)],
    };
    const errors = validateStyleMin(full as never);
    expect(errors.map((e) => `${e.message}`)).toEqual([]);
  });

  it("every runtime layer points at a declared source", () => {
    const sourceIds = new Set(Object.keys(dataSources));
    for (const { layer } of dataLayers()) {
      if ("source" in layer && layer.source) {
        expect(sourceIds.has(layer.source)).toBe(true);
      }
    }
  });

  it("country-fill tints populated countries by feature-state count (always-on, not hover-only)", () => {
    const fill = dataLayers().find((p) => p.layer.id === "country-fill")!.layer;
    const paint = JSON.stringify(fill.paint);
    // driven by the per-country people count, not a hover-only constant
    expect(paint).toContain("feature-state");
    expect(paint).toContain("count");
    // colour ramps with count (an expression), not a fixed hex string
    expect(Array.isArray((fill.paint as Record<string, unknown>)["fill-color"])).toBe(true);
  });
});

describe("cities stand out by importance, villages don't clutter (Task #8)", () => {
  const layer = (id: string) => mapStyle.layers.find((l) => l.id === id);

  it("marks cities with a node whose size follows place rank (major cities bigger)", () => {
    const node = layer("city-node") as (typeof mapStyle.layers)[number] & {
      "source-layer"?: string;
      paint?: Record<string, unknown>;
    };
    expect(node).toBeTruthy();
    expect(node.type).toBe("circle");
    expect(node["source-layer"]).toBe("place");
    // radius is driven by the importance rank, not a constant
    expect(JSON.stringify(node.paint!["circle-radius"])).toContain("rank");
  });

  it("sizes city labels by importance so a major city dominates", () => {
    const l = layer("label-city") as (typeof mapStyle.layers)[number] & {
      filter?: unknown;
      minzoom?: number;
      layout?: Record<string, unknown>;
    };
    expect(l).toBeTruthy();
    expect(l.minzoom).toBeLessThan(4); // important cities appear early
    expect(JSON.stringify(l.filter)).toContain("city");
    // text-size and collision priority both keyed off rank
    expect(JSON.stringify(l.layout!["text-size"])).toContain("rank");
    expect(JSON.stringify(l.layout!["symbol-sort-key"])).toContain("rank");
  });

  it("holds village/hamlet names back to deep zoom so a region view isn't buried", () => {
    const l = layer("label-village") as (typeof mapStyle.layers)[number] & {
      filter?: unknown;
      minzoom?: number;
    };
    expect(l).toBeTruthy();
    expect(l.minzoom).toBeGreaterThanOrEqual(10);
    expect(JSON.stringify(l.filter)).toContain("village");
  });

  it("drops the old landuse footprint and district admin borders entirely", () => {
    expect(layer("landuse-urban")).toBeFalsy();
    expect(layer("landuse-urban-outline")).toBeFalsy();
    expect(layer("boundary-municipal")).toBeFalsy();
  });
});

describe("country tint ramp (a fresh shade every 2 people, up to 40)", () => {
  // stops layout: ["interpolate", ["linear"], input, s0, v0, s1, v1, ...]
  const stopsOf = (expr: (number | string)[]) => {
    const pairs: { at: number; val: number | string }[] = [];
    for (let i = 3; i < expr.length; i += 2) pairs.push({ at: expr[i] as number, val: expr[i + 1] });
    return pairs;
  };

  it("colour ramp: 20 stops at 2,4,…,40 from cyan to magenta", () => {
    const stops = stopsOf(countTintColor() as unknown as (number | string)[]);
    expect(stops).toHaveLength(20);
    expect(stops.map((s) => s.at)).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40]);
    expect(stops[0].val).toBe("#22d3ee"); // few people → cyan
    expect(stops[stops.length - 1].val).toBe("#e14bd6"); // many → magenta
    // a distinct colour at every step
    expect(new Set(stops.map((s) => s.val)).size).toBe(20);
  });

  it("opacity ramp: 20 stops, monotonically deepening with the crowd", () => {
    const stops = stopsOf(countTintOpacity() as unknown as (number | string)[]).map((s) => s.val as number);
    expect(stops).toHaveLength(20);
    for (let i = 1; i < stops.length; i++) expect(stops[i]).toBeGreaterThan(stops[i - 1]);
    expect(stops[0]).toBeGreaterThan(0);
    expect(stops[stops.length - 1]).toBeLessThanOrEqual(0.6);
  });
});
