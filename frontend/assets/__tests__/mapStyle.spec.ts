import { describe, it, expect } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { mapStyle } from "../map-style";
import { dataSources, dataLayers } from "../map-layers";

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
});
