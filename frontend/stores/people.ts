import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { Person } from "~/types";

interface PersonPayload {
  name: string;
  birthday?: string | null;
  notes?: string;
  lat: number;
  lng: number;
  place_label?: string;
  contacts?: { type: string; value: string; label?: string | null }[];
  places?: { kind: "birth" | "study"; lat: number; lng: number; label?: string }[];
  tag_ids?: number[];
}

export const usePeopleStore = defineStore("people", {
  state: () => ({
    people: [] as Person[],
    search: "",
    activeTagId: null as number | null,
    selectedId: null as number | null,
  }),
  getters: {
    byId: (s) => (id: number) => s.people.find((p) => p.id === id) || null,
    selected: (s) => s.people.find((p) => p.id === s.selectedId) || null,
    filtered: (s) =>
      s.people.filter((p) => {
        const matchName = p.name.toLowerCase().includes(s.search.toLowerCase());
        const matchTag = s.activeTagId === null || p.tag_ids.includes(s.activeTagId);
        return matchName && matchTag;
      }),
  },
  actions: {
    _token() {
      return useAuthStore().token;
    },
    async fetchAll() {
      this.people = await api<Person[]>("/people", { token: this._token() });
    },
    async create(payload: PersonPayload) {
      const p = await api<Person>("/people", { method: "POST", body: payload, token: this._token() });
      this.people.push(p);
      return p;
    },
    async update(id: number, payload: Partial<PersonPayload>) {
      const p = await api<Person>(`/people/${id}`, { method: "PATCH", body: payload, token: this._token() });
      const idx = this.people.findIndex((x) => x.id === id);
      if (idx >= 0) this.people[idx] = p;
      return p;
    },
    async remove(id: number) {
      await api(`/people/${id}`, { method: "DELETE", token: this._token() });
      this.people = this.people.filter((p) => p.id !== id);
      if (this.selectedId === id) this.selectedId = null;
    },
    async uploadAvatar(id: number, file: File) {
      const form = new FormData();
      form.append("file", file);
      const p = await api<Person>(`/people/${id}/avatar`, { method: "POST", body: form, isForm: true, token: this._token() });
      const idx = this.people.findIndex((x) => x.id === id);
      if (idx >= 0) this.people[idx] = p;
      return p;
    },
    select(id: number | null) {
      this.selectedId = id;
    },
  },
});
