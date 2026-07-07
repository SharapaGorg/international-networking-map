import { computed, type Ref } from "vue";
import type { Person } from "~/types";

/**
 * Location zones: aggregate people into geographic clusters and derive a
 * "neon density" visual scale for each cluster. Pure helpers — no Leaflet,
 * no DOM — so the aggregation and intensity math are unit-testable.
 */

export interface ZonePerson {
  id: number;
  lat: number;
  lng: number;
  place_label?: string | null;
}

export interface LocationZone {
  /** cluster centroid */
  lat: number;
  lng: number;
  /** how many people live in this zone */
  count: number;
  personIds: number[];
  /** most common non-empty place label inside the cluster */
  label: string;
  /** 0..1 — drives glow brightness/saturation */
  intensity: number;
  /** zone footprint on the map, in km */
  radiusKm: number;
  /** halo (outer glow) color, hex */
  halo: string;
  /** core (hot center) color, hex */
  core: string;
}

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance between two points, in kilometers. */
export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * Glow intensity for a cluster of `count` people, in [0, 1].
 * 1 person → 0.25 (faint haze), doubling the crowd adds a fixed step:
 * 2 → 0.5, 4 → 0.75, 8+ → 1.0 (white-hot).
 */
export function zoneIntensity(count: number): number {
  if (count < 1) return 0;
  return Math.min(1, 0.25 + (0.75 * Math.log2(count)) / 3);
}

/**
 * Zone footprint radius in km. Grows logarithmically with the crowd:
 * 1 → 16 km, 2 → 30 km, 4 → 44 km, 8 → 58 km, capped at 64 km.
 */
export function zoneRadiusKm(count: number): number {
  if (count < 1) return 0;
  return Math.min(64, 16 + 14 * Math.log2(count));
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Neon color ramp for a zone. Low intensity: cold cyan haze.
 * High intensity: halo shifts toward hot magenta, core toward near-white.
 */
export function zoneColors(intensity: number): { halo: string; core: string } {
  const t = Math.min(1, Math.max(0, intensity));
  return {
    halo: mixHex("#22d3ee", "#e14bd6", t),
    core: mixHex("#7ae6f7", "#f6ecff", t),
  };
}

/**
 * Greedy centroid clustering: people whose coordinates fall within
 * `thresholdKm` of an existing cluster centroid join it (the centroid is the
 * running mean); otherwise they start a new cluster. Input is sorted by id
 * first, so the result is deterministic for a given set of people.
 */
export function computeZones(people: ZonePerson[], thresholdKm = 50): LocationZone[] {
  interface Acc {
    latSum: number;
    lngSum: number;
    ids: number[];
    labels: string[];
  }
  const clusters: Acc[] = [];
  const sorted = [...people].sort((a, b) => a.id - b.id);

  for (const p of sorted) {
    let joined = false;
    for (const c of clusters) {
      const cLat = c.latSum / c.ids.length;
      const cLng = c.lngSum / c.ids.length;
      if (haversineKm(p.lat, p.lng, cLat, cLng) <= thresholdKm) {
        c.latSum += p.lat;
        c.lngSum += p.lng;
        c.ids.push(p.id);
        if (p.place_label) c.labels.push(p.place_label);
        joined = true;
        break;
      }
    }
    if (!joined) {
      clusters.push({
        latSum: p.lat,
        lngSum: p.lng,
        ids: [p.id],
        labels: p.place_label ? [p.place_label] : [],
      });
    }
  }

  return clusters.map((c) => {
    const count = c.ids.length;
    const intensity = zoneIntensity(count);
    const { halo, core } = zoneColors(intensity);
    // most common label wins; ties resolve to the earliest seen
    const freq = new Map<string, number>();
    for (const l of c.labels) freq.set(l, (freq.get(l) ?? 0) + 1);
    let label = "";
    let best = 0;
    for (const [l, n] of freq) {
      if (n > best) {
        best = n;
        label = l;
      }
    }
    return {
      lat: c.latSum / count,
      lng: c.lngSum / count,
      count,
      personIds: c.ids,
      label,
      intensity,
      radiusKm: zoneRadiusKm(count),
      halo,
      core,
    };
  });
}

/**
 * Approximate a geographic circle as a polygon ring for rendering on the map.
 * Returns a GeoJSON-style ring: an array of `[lng, lat]` pairs, closed (first
 * point repeated at the end). Uses an equirectangular offset — accurate enough
 * for the small (<100 km) density zones and far cheaper than per-point geodesy.
 */
export function geoCircle(
  lat: number,
  lng: number,
  radiusKm: number,
  steps = 48,
): [number, number][] {
  const kmPerDegLat = 111.32;
  const latR = radiusKm / kmPerDegLat;
  const lngR = radiusKm / (kmPerDegLat * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    ring.push([lng + lngR * Math.cos(t), lat + latR * Math.sin(t)]);
  }
  ring.push(ring[0]); // close the ring
  return ring;
}

/** Reactive wrapper for components: zones recompute when people change. */
export function useLocationZones(people: Ref<Person[]>, thresholdKm = 50) {
  return computed<LocationZone[]>(() => computeZones(people.value, thresholdKm));
}
