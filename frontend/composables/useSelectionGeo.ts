/**
 * Geometry for the "selected person" overlay: dashed lines from the person to
 * each of their life-places (birthplace, places of study) and a point marker at
 * each. Pure GeoJSON builders — no map, no store — so they're unit-testable and
 * MapCanvas just pipes their output into sources. Empty in, empty out.
 */

export type PlaceKind = "birth" | "study";

export interface OriginPlace {
  kind: PlaceKind;
  lat: number;
  lng: number;
  label: string;
}

export interface OriginPerson {
  lat: number;
  lng: number;
  places: OriginPlace[];
}

type FC = GeoJSON.FeatureCollection;

const EMPTY: FC = { type: "FeatureCollection", features: [] };

/** A line from the person's current location to each of their places. */
export function originLinesFC(person: OriginPerson | null): FC {
  if (!person) return { type: "FeatureCollection", features: [] };
  return {
    type: "FeatureCollection",
    features: (person.places ?? []).map((p) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: [[person.lng, person.lat], [p.lng, p.lat]] },
      properties: { kind: p.kind },
    })),
  };
}

/** City name only — geocode labels can be full addresses ("City, region, …"). */
const cityOf = (label: string) => (label ?? "").split(",")[0].trim();

/** A point marker at each of the person's places, carrying kind + label. */
export function originPointsFC(person: OriginPerson | null): FC {
  if (!person) return { type: "FeatureCollection", features: [] };
  return {
    type: "FeatureCollection",
    features: (person.places ?? []).map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      properties: { kind: p.kind, label: cityOf(p.label) },
    })),
  };
}

export { EMPTY as EMPTY_FC };
