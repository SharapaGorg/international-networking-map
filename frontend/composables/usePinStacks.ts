/**
 * Group people that sit at (nearly) the same coordinate into a single "stack",
 * so a pin shared by several acquaintances (e.g. a whole city geocoded to one
 * lat/lng) can show all of them instead of just whoever happens to be on top.
 *
 * Pure helpers — no map, no store — following the `useSelectionGeo` /
 * `usePersonCountries` pattern so the grouping math is unit-testable. MapCanvas
 * builds the stacks from its people and looks up the stack for a hovered or
 * clicked pin.
 */

/** Anything with an id and coordinates — full `Person` objects satisfy this. */
export interface Stackable {
  id: number;
  lat: number;
  lng: number;
}

export interface PinStack<T extends Stackable> {
  /** rounded-coord key shared by every member */
  key: string;
  /** representative coordinate (the first member's) */
  lat: number;
  lng: number;
  /** members in first-seen order */
  members: T[];
}

/**
 * Rounded-coordinate key. `precision` = decimal places (4 ≈ 11 m), so pins
 * within that window collapse into the same stack. A city geocoded to one
 * lat/lng yields identical keys; genuinely distinct spots stay apart.
 */
export function coordKey(lat: number, lng: number, precision = 4): string {
  return `${lat.toFixed(precision)},${lng.toFixed(precision)}`;
}

/** Group items by rounded coordinate, preserving input order of stacks + members. */
export function groupByCoord<T extends Stackable>(items: T[], precision = 4): PinStack<T>[] {
  const byKey = new Map<string, PinStack<T>>();
  const order: string[] = [];
  for (const it of items) {
    const key = coordKey(it.lat, it.lng, precision);
    let stack = byKey.get(key);
    if (!stack) {
      stack = { key, lat: it.lat, lng: it.lng, members: [] };
      byKey.set(key, stack);
      order.push(key);
    }
    stack.members.push(it);
  }
  return order.map((k) => byKey.get(k)!);
}

/** Index every member id to the stack it belongs to, for O(1) lookup by pin id. */
export function stacksByMemberId<T extends Stackable>(stacks: PinStack<T>[]): Map<number, PinStack<T>> {
  const byId = new Map<number, PinStack<T>>();
  for (const s of stacks) for (const m of s.members) byId.set(m.id, s);
  return byId;
}
