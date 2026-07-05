import { describe, it, expect } from "vitest";
import {
  computeZones,
  haversineKm,
  zoneIntensity,
  zoneRadiusKm,
  zoneColors,
} from "../useLocationZones";

const P = (id: number, lat: number, lng: number, place_label = "") => ({ id, lat, lng, place_label });

describe("useLocationZones clustering + intensity", () => {
  it("groups nearby people into one zone and keeps distant ones apart", () => {
    const people = [
      // Moscow area: three points within ~20 km of each other
      P(1, 55.7558, 37.6173, "Москва"),
      P(2, 55.79, 37.53, "Москва"),
      P(3, 55.68, 37.72, "Химки"),
      // St. Petersburg: ~630 km away → its own zone
      P(4, 59.9311, 30.3609, "Санкт-Петербург"),
      // Surabaya: two neighbors
      P(5, -7.2575, 112.7521, "Сурабая"),
      P(6, -7.29, 112.71, "Сурабая"),
    ];
    const zones = computeZones(people, 50);
    expect(zones).toHaveLength(3);

    const byCount = [...zones].sort((a, b) => b.count - a.count);
    expect(byCount[0].count).toBe(3);
    expect(byCount[0].personIds).toEqual([1, 2, 3]);
    expect(byCount[0].label).toBe("Москва"); // most common label wins
    expect(byCount[1].count).toBe(2);
    expect(byCount[1].label).toBe("Сурабая");
    expect(byCount[2].count).toBe(1);
    expect(byCount[2].personIds).toEqual([4]);

    // centroid of the Moscow cluster is the mean of its members
    expect(byCount[0].lat).toBeCloseTo((55.7558 + 55.79 + 55.68) / 3, 6);
    expect(byCount[0].lng).toBeCloseTo((37.6173 + 37.53 + 37.72) / 3, 6);
  });

  it("is deterministic regardless of input order", () => {
    const people = [P(3, 55.68, 37.72), P(1, 55.7558, 37.6173), P(2, 55.79, 37.53), P(4, 59.9311, 30.3609)];
    const a = computeZones(people, 50);
    const b = computeZones([...people].reverse(), 50);
    expect(a).toEqual(b);
    expect(a.find((z) => z.count === 3)?.personIds).toEqual([1, 2, 3]);
  });

  it("scales intensity and radius with the crowd: brighter and wider as count grows", () => {
    expect(zoneIntensity(1)).toBeCloseTo(0.25, 5);
    expect(zoneIntensity(2)).toBeCloseTo(0.5, 5);
    expect(zoneIntensity(4)).toBeCloseTo(0.75, 5);
    expect(zoneIntensity(8)).toBe(1);
    expect(zoneIntensity(32)).toBe(1); // clamped

    expect(zoneRadiusKm(1)).toBe(16);
    expect(zoneRadiusKm(2)).toBe(30);
    expect(zoneRadiusKm(8)).toBe(58);
    expect(zoneRadiusKm(100)).toBe(64); // capped

    // color ramp: faint zones are pure cyan, hot zones shift to magenta halo / near-white core
    expect(zoneColors(0)).toEqual({ halo: "#22d3ee", core: "#7ae6f7" });
    expect(zoneColors(1)).toEqual({ halo: "#e14bd6", core: "#f6ecff" });
    const mid = zoneColors(0.5).halo;
    expect(mid).not.toBe("#22d3ee");
    expect(mid).not.toBe("#e14bd6");
  });

  it("respects the distance threshold (haversine)", () => {
    // ~63 km between these two points
    const a = { lat: 55.7558, lng: 37.6173 };
    const b = { lat: 55.7558, lng: 38.62 };
    const d = haversineKm(a.lat, a.lng, b.lat, b.lng);
    expect(d).toBeGreaterThan(55);
    expect(d).toBeLessThan(70);

    expect(computeZones([P(1, a.lat, a.lng), P(2, b.lat, b.lng)], 50)).toHaveLength(2);
    expect(computeZones([P(1, a.lat, a.lng), P(2, b.lat, b.lng)], 70)).toHaveLength(1);
  });

  it("handles empty input", () => {
    expect(computeZones([], 50)).toEqual([]);
  });
});
