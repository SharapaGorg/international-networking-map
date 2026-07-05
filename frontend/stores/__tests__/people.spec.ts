import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref } from "vue";
import { setActivePinia, createPinia } from "pinia";
import { nextBirthday, useUpcomingBirthdays } from "~/composables/useUpcomingBirthdays";
import type { Person } from "~/types";

vi.stubGlobal("useAuthStore", () => ({ token: null }));

function person(over: Partial<Person>): Person {
  return {
    id: 1, name: "X", avatar_path: null, birthday: null, notes: "",
    lat: 0, lng: 0, place_label: "", contacts: [], tag_ids: [],
    created_at: "", updated_at: "", ...over,
  };
}

describe("upcoming birthdays", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("computes days until next birthday", () => {
    const today = new Date(2026, 6, 5); // 2026-07-05
    const r = nextBirthday("1990-07-10", today);
    expect(r.daysUntil).toBe(5);
  });

  it("rolls over to next year when birthday passed", () => {
    const today = new Date(2026, 6, 5);
    const r = nextBirthday("1990-07-01", today);
    expect(r.daysUntil).toBe(361);
  });

  it("sorts people by nearest birthday and respects limit", () => {
    const today = new Date(2026, 6, 5);
    const people = ref<Person[]>([
      person({ id: 1, name: "Far", birthday: "1990-12-25" }),
      person({ id: 2, name: "Soon", birthday: "1990-07-06" }),
      person({ id: 3, name: "NoBday", birthday: null }),
    ]);
    const list = useUpcomingBirthdays(people, 5, today);
    expect(list.value.map((u) => u.person.name)).toEqual(["Soon", "Far"]);
  });
});

describe("people store filtering", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("filters by search and tag", async () => {
    const { usePeopleStore } = await import("~/stores/people");
    const store = usePeopleStore();
    store.people = [
      person({ id: 1, name: "Alice", tag_ids: [10] }),
      person({ id: 2, name: "Bob", tag_ids: [20] }),
    ];
    store.search = "ali";
    expect(store.filtered.map((p) => p.name)).toEqual(["Alice"]);
    store.search = "";
    store.activeTagId = 20;
    expect(store.filtered.map((p) => p.name)).toEqual(["Bob"]);
  });
});
