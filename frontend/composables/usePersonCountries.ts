import { computed, ref, type Ref } from "vue";

/**
 * Person → country mapping via point-in-polygon. Pure ray-casting helpers (no
 * turf, no DOM) so the geometry math is unit-testable; a reactive wrapper on
 * top recomputes a `countryId → people` index whenever the people change.
 *
 * Country polygons come from `public/countries.geojson` — a FeatureCollection
 * whose features carry a numeric `id` and `properties.name`, with Polygon or
 * MultiPolygon geometry. Task #2 (country hover → who's there) and Task #4
 * (always-on tint by count) both consume the index this produces.
 */

export interface CountryFeature {
  id: number;
  name: string;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

/** Anything with an id and coordinates — full `Person` objects satisfy this. */
export interface Locatable {
  id: number;
  lat: number;
  lng: number;
}

export interface PersonCountryIndex<T extends Locatable> {
  /** countryId → people located in that country (only non-empty countries) */
  byCountry: Map<number, T[]>;
  /** countryId → number of people (mirrors byCountry) */
  counts: Map<number, number>;
  /** countryId → country name (only non-empty countries) */
  nameOf: Map<number, string>;
  /** personId → countryId; a person in no country is simply absent */
  countryOf: Map<number, number>;
}

/**
 * Even-odd ray casting: is `[lng, lat]` inside this ring? The ring is an array
 * of `[lng, lat]` pairs; it may be open or explicitly closed (last point equal
 * to the first) — the wrap-around edge is always tested. Points exactly on an
 * edge are decided consistently but arbitrarily, which is fine for locating a
 * person inside a country.
 */
export function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > lat !== yj > lat;
    if (crosses && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * A GeoJSON Polygon is `[outerRing, ...holeRings]`. The point is inside when it
 * falls within the outer ring and outside every hole.
 */
export function pointInPolygon(lng: number, lat: number, polygon: number[][][]): boolean {
  if (polygon.length === 0 || !pointInRing(lng, lat, polygon[0])) return false;
  for (let i = 1; i < polygon.length; i++) {
    if (pointInRing(lng, lat, polygon[i])) return false; // sits in a hole
  }
  return true;
}

/** Point-in-Polygon or point-in-MultiPolygon (inside any of its parts). */
export function pointInGeometry(
  lng: number,
  lat: number,
  geom: GeoJSON.Polygon | GeoJSON.MultiPolygon,
): boolean {
  if (geom.type === "Polygon") return pointInPolygon(lng, lat, geom.coordinates);
  return geom.coordinates.some((poly) => pointInPolygon(lng, lat, poly));
}

/**
 * The id of the first feature whose geometry contains `[lng, lat]`, or null.
 * Country polygons don't overlap, so "first match" is unambiguous in practice.
 */
export function countryIdAt(lng: number, lat: number, features: CountryFeature[]): number | null {
  for (const f of features) {
    if (pointInGeometry(lng, lat, f.geometry)) return f.id;
  }
  return null;
}

/** Build the `countryId → people` index by locating every person. */
export function computePersonCountries<T extends Locatable>(
  people: T[],
  features: CountryFeature[],
): PersonCountryIndex<T> {
  const nameById = new Map(features.map((f) => [f.id, f.name]));
  const byCountry = new Map<number, T[]>();
  const counts = new Map<number, number>();
  const nameOf = new Map<number, string>();
  const countryOf = new Map<number, number>();

  for (const p of people) {
    const id = countryIdAt(p.lng, p.lat, features);
    if (id === null) continue;
    countryOf.set(p.id, id);
    const bucket = byCountry.get(id);
    if (bucket) {
      bucket.push(p);
    } else {
      byCountry.set(id, [p]);
      nameOf.set(id, nameById.get(id) ?? String(id));
    }
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return { byCountry, counts, nameOf, countryOf };
}

/* ---------------- country feature loading ---------------- */

let cache: Promise<CountryFeature[]> | null = null;

/**
 * Fetch and cache the country polygons from `public/countries.geojson`. Only
 * Polygon/MultiPolygon features with a numeric id survive. Resolves to `[]` if
 * the file can't be loaded (offline, etc.) so callers degrade gracefully.
 */
export function loadCountryFeatures(): Promise<CountryFeature[]> {
  // Relative fetch has no origin to resolve against on the server, and the
  // polygons are only ever needed by the client-only map. Skip on SSR without
  // caching, so the browser still fetches on hydration.
  if (import.meta.server) return Promise.resolve([]);
  if (cache) return cache;
  cache = fetch("/countries.geojson")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`countries.geojson: ${r.status}`))))
    .then((fc: GeoJSON.FeatureCollection) =>
      fc.features
        .filter(
          (f): f is GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> =>
            typeof f.id === "number" &&
            (f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon"),
        )
        .map((f) => ({
          id: f.id as number,
          name: (f.properties?.name as string) ?? String(f.id),
          geometry: f.geometry,
        })),
    )
    .catch(() => {
      cache = null; // allow a later retry
      return [] as CountryFeature[];
    });
  return cache;
}

/**
 * Reactive person→country index for components: recomputes when `people`
 * changes. Country polygons load once (async); until they arrive the index is
 * empty. Pass full `Person[]` — the index keeps the objects it's given.
 */
export function usePersonCountries<T extends Locatable>(
  people: Ref<T[]>,
): Ref<PersonCountryIndex<T>> {
  const features = ref<CountryFeature[]>([]);
  loadCountryFeatures().then((f) => (features.value = f));
  return computed(() => computePersonCountries(people.value, features.value));
}
