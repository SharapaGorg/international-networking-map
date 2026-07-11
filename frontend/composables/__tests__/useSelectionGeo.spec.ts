import { describe, it, expect } from "vitest";
import { originLinesFC, originPointsFC, type OriginPerson } from "../useSelectionGeo";

const person: OriginPerson = {
  lat: 55.75,
  lng: 37.62,
  places: [
    { kind: "birth", lat: 59.93, lng: 30.33, label: "СПб" },
    { kind: "study", lat: 51.5, lng: -0.12, label: "London" },
    { kind: "study", lat: 48.85, lng: 2.35, label: "Paris" },
  ],
};

describe("originLinesFC", () => {
  it("draws a line from the person to each place, tagged by kind", () => {
    const fc = originLinesFC(person);
    expect(fc.features).toHaveLength(3);
    const birth = fc.features.find((f) => f.properties!.kind === "birth")!;
    // GeoJSON order [lng, lat]; line runs person → place
    expect(birth.geometry).toEqual({
      type: "LineString",
      coordinates: [[37.62, 55.75], [30.33, 59.93]],
    });
    expect(fc.features.filter((f) => f.properties!.kind === "study")).toHaveLength(2);
  });

  it("is empty for no selection or a person with no places", () => {
    expect(originLinesFC(null).features).toEqual([]);
    expect(originLinesFC({ lat: 0, lng: 0, places: [] }).features).toEqual([]);
  });
});

describe("originPointsFC", () => {
  it("emits a point per place carrying kind + label", () => {
    const fc = originPointsFC(person);
    expect(fc.features).toHaveLength(3);
    const london = fc.features.find((f) => f.properties!.label === "London")!;
    expect(london.geometry).toEqual({ type: "Point", coordinates: [-0.12, 51.5] });
    expect(london.properties!.kind).toBe("study");
  });

  it("is empty for no selection", () => {
    expect(originPointsFC(null).features).toEqual([]);
  });
});
