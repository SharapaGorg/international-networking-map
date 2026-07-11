import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  pointInRing,
  pointInPolygon,
  pointInGeometry,
  countryIdAt,
  computePersonCountries,
  type CountryFeature,
} from "../usePersonCountries";

const P = (id: number, lat: number, lng: number) => ({ id, lat, lng });

// A unit square [0,1]×[0,1] as a closed GeoJSON ring ([lng, lat]).
const unitSquare: number[][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
];

// Square [0,10]×[0,10] with a hole [3,7]×[3,7] punched out.
const holedPolygon: number[][][] = [
  [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
    [0, 0],
  ],
  [
    [3, 3],
    [7, 3],
    [7, 7],
    [3, 7],
    [3, 3],
  ],
];

// Two disjoint unit squares far apart, as a MultiPolygon.
const multi: number[][][][] = [
  [unitSquare],
  [
    [
      [100, 50],
      [101, 50],
      [101, 51],
      [100, 51],
      [100, 50],
    ],
  ],
];

describe("pointInRing (ray casting)", () => {
  it("detects points inside and outside a simple square", () => {
    expect(pointInRing(0.5, 0.5, unitSquare)).toBe(true);
    expect(pointInRing(2, 2, unitSquare)).toBe(false);
    expect(pointInRing(-1, 0.5, unitSquare)).toBe(false);
  });

  it("works whether or not the ring is explicitly closed", () => {
    const open = unitSquare.slice(0, -1);
    expect(pointInRing(0.5, 0.5, open)).toBe(true);
    expect(pointInRing(5, 5, open)).toBe(false);
  });
});

describe("pointInPolygon (outer ring minus holes)", () => {
  it("is inside the outer ring but outside any hole", () => {
    expect(pointInPolygon(1, 1, holedPolygon)).toBe(true); // solid ring area
    expect(pointInPolygon(5, 5, holedPolygon)).toBe(false); // inside the hole
    expect(pointInPolygon(20, 20, holedPolygon)).toBe(false); // outside entirely
  });
});

describe("pointInGeometry (Polygon + MultiPolygon)", () => {
  it("handles a Polygon geometry", () => {
    const geom: GeoJSON.Polygon = { type: "Polygon", coordinates: [unitSquare] };
    expect(pointInGeometry(0.5, 0.5, geom)).toBe(true);
    expect(pointInGeometry(50, 50, geom)).toBe(false);
  });

  it("handles a MultiPolygon geometry (inside any part)", () => {
    const geom: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: multi };
    expect(pointInGeometry(0.5, 0.5, geom)).toBe(true); // first part
    expect(pointInGeometry(100.5, 50.5, geom)).toBe(true); // second part
    expect(pointInGeometry(50, 25, geom)).toBe(false); // between them
  });
});

describe("countryIdAt", () => {
  const features: CountryFeature[] = [
    { id: 10, name: "Squareland", geometry: { type: "Polygon", coordinates: [unitSquare] } },
    { id: 20, name: "Farland", geometry: { type: "MultiPolygon", coordinates: multi } },
  ];

  it("returns the id of the containing country, or null", () => {
    expect(countryIdAt(0.5, 0.5, features)).toBe(10);
    expect(countryIdAt(100.5, 50.5, features)).toBe(20);
    expect(countryIdAt(-5, -5, features)).toBe(null);
  });
});

describe("computePersonCountries", () => {
  const features: CountryFeature[] = [
    { id: 10, name: "Squareland", geometry: { type: "Polygon", coordinates: [unitSquare] } },
    {
      id: 20,
      name: "Farland",
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [100, 50],
            [101, 50],
            [101, 51],
            [100, 51],
            [100, 50],
          ],
        ],
      },
    },
  ];

  it("groups people by the country that contains them", () => {
    const people = [
      P(1, 0.5, 0.5), // Squareland
      P(2, 0.9, 0.1), // Squareland
      P(3, 50.5, 100.5), // Farland
      P(4, -10, -10), // nowhere
    ];
    const idx = computePersonCountries(people, features);

    expect(idx.byCountry.get(10)?.map((p) => p.id)).toEqual([1, 2]);
    expect(idx.byCountry.get(20)?.map((p) => p.id)).toEqual([3]);
    expect(idx.counts.get(10)).toBe(2);
    expect(idx.counts.get(20)).toBe(1);
    expect(idx.nameOf.get(10)).toBe("Squareland");
    expect(idx.nameOf.get(20)).toBe("Farland");
    expect(idx.countryOf.get(1)).toBe(10);
    expect(idx.countryOf.get(3)).toBe(20);
    // person 4 lives in no country: absent from the reverse index
    expect(idx.countryOf.has(4)).toBe(false);
    // empty countries are not present
    expect(idx.byCountry.has(99)).toBe(false);
  });

  it("preserves the full person objects (not just ids)", () => {
    const people = [{ id: 7, lat: 0.5, lng: 0.5, name: "Ada" }];
    const idx = computePersonCountries(people, features);
    expect(idx.byCountry.get(10)?.[0].name).toBe("Ada");
  });

  it("handles empty people and empty features", () => {
    expect(computePersonCountries([], features).byCountry.size).toBe(0);
    expect(computePersonCountries([P(1, 0.5, 0.5)], []).countryOf.size).toBe(0);
  });
});

describe("against the real countries.geojson", () => {
  // Load the actual dataset the app ships, to catch [lng,lat] order / winding
  // mismatches the synthetic fixtures can't.
  // vitest runs with cwd at the frontend/ root
  const fc = JSON.parse(
    readFileSync(resolve(process.cwd(), "public/countries.geojson"), "utf8"),
  ) as GeoJSON.FeatureCollection;
  const features: CountryFeature[] = fc.features
    .filter(
      (f): f is GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> =>
        typeof f.id === "number" &&
        (f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon"),
    )
    .map((f) => ({ id: f.id as number, name: (f.properties as { name: string }).name, geometry: f.geometry }));

  const cityCountry = (lat: number, lng: number) => {
    const id = countryIdAt(lng, lat, features);
    return id === null ? null : features.find((f) => f.id === id)!.name;
  };

  it("locates real cities in the right country", () => {
    expect(cityCountry(55.7558, 37.6173)).toBe("Russia"); // Moscow
    expect(cityCountry(-7.2575, 112.7521)).toBe("Indonesia"); // Surabaya
    expect(cityCountry(-23.5505, -46.6333)).toBe("Brazil"); // São Paulo
    expect(cityCountry(48.8566, 2.3522)).toBe("France"); // Paris
  });

  it("returns null for open ocean", () => {
    expect(cityCountry(0, -140)).toBe(null); // mid Pacific
    expect(cityCountry(-45, -25)).toBe(null); // South Atlantic
  });

  it("indexes a mixed batch of people by country name", () => {
    const people = [
      P(1, 55.7558, 37.6173), // Russia
      P(2, 59.9311, 30.3609), // Russia (St. Petersburg)
      P(3, 48.8566, 2.3522), // France
      P(4, 0, -140), // ocean → unindexed
    ];
    const idx = computePersonCountries(people, features);
    const ru = features.find((f) => f.name === "Russia")!.id;
    const fr = features.find((f) => f.name === "France")!.id;
    expect(idx.counts.get(ru)).toBe(2);
    expect(idx.counts.get(fr)).toBe(1);
    expect(idx.countryOf.has(4)).toBe(false);
  });
});
