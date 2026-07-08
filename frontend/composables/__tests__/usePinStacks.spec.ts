import { describe, it, expect } from "vitest";
import { coordKey, groupByCoord, stacksByMemberId, type Stackable } from "../usePinStacks";

const at = (id: number, lat: number, lng: number): Stackable => ({ id, lat, lng });

describe("coordKey", () => {
  it("rounds to the given precision so near-identical coords share a key", () => {
    expect(coordKey(10.00001, 20.00002, 4)).toBe(coordKey(10.00003, 20.00004, 4));
    expect(coordKey(10.00001, 20.00002, 5)).not.toBe(coordKey(10.00003, 20.00004, 5));
  });

  it("keeps distinct coords apart and handles negatives", () => {
    expect(coordKey(-0.12, 51.5, 4)).toBe("-0.1200,51.5000");
    expect(coordKey(-0.12, 51.5, 4)).not.toBe(coordKey(0.12, 51.5, 4));
  });
});

describe("groupByCoord", () => {
  it("groups people sharing rounded coords into one stack, distinct coords separate", () => {
    const stacks = groupByCoord([
      at(1, 55.75, 37.62),
      at(2, 55.75, 37.62),
      at(3, 59.93, 30.33),
    ]);
    expect(stacks).toHaveLength(2);
    const moscow = stacks.find((s) => s.members.some((m) => m.id === 1))!;
    expect(moscow.members.map((m) => m.id)).toEqual([1, 2]);
    expect(moscow.lat).toBe(55.75);
    expect(moscow.lng).toBe(37.62);
    const spb = stacks.find((s) => s.members.some((m) => m.id === 3))!;
    expect(spb.members).toHaveLength(1);
  });

  it("merges coords within the precision window, splits them beyond it", () => {
    const items = [at(1, 10.00001, 20.0), at(2, 10.00002, 20.0)];
    expect(groupByCoord(items, 4)).toHaveLength(1);
    expect(groupByCoord(items, 5)).toHaveLength(2);
  });

  it("preserves input order of both stacks and members", () => {
    const stacks = groupByCoord([at(3, 0, 0), at(1, 1, 1), at(2, 0, 0)]);
    expect(stacks.map((s) => s.key)).toHaveLength(2);
    // first-seen coord (id 3 @ 0,0) is the first stack; members keep arrival order
    expect(stacks[0].members.map((m) => m.id)).toEqual([3, 2]);
    expect(stacks[1].members.map((m) => m.id)).toEqual([1]);
  });

  it("is empty for empty input", () => {
    expect(groupByCoord([])).toEqual([]);
  });
});

describe("stacksByMemberId", () => {
  it("maps every member id to the stack it belongs to", () => {
    const stacks = groupByCoord([at(1, 0, 0), at(2, 0, 0), at(3, 5, 5)]);
    const byId = stacksByMemberId(stacks);
    expect(byId.get(1)).toBe(byId.get(2));
    expect(byId.get(1)!.members).toHaveLength(2);
    expect(byId.get(3)!.members.map((m) => m.id)).toEqual([3]);
    expect(byId.has(99)).toBe(false);
  });
});
