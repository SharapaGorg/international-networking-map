import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { Connection } from "~/types";

export const useConnectionsStore = defineStore("connections", {
  // state kept multi-line on purpose: a single-line `state: () => ({...}),`
  // makes mlly's export scanner mis-read the next key as a phantom "getters"
  // export, which Nuxt reports as a "Duplicated imports" build warning.
  state: () => ({
    connections: [] as Connection[],
  }),
  getters: {
    forPerson: (s) => (personId: number) =>
      s.connections.filter((c) => c.from_person_id === personId || c.to_person_id === personId),
  },
  actions: {
    _token() {
      return useAuthStore().token;
    },
    async fetchAll() {
      this.connections = await api<Connection[]>("/connections", { token: this._token() });
    },
    async create(from_person_id: number, to_person_id: number, label: string | null) {
      const c = await api<Connection>("/connections", {
        method: "POST",
        body: { from_person_id, to_person_id, label },
        token: this._token(),
      });
      this.connections.push(c);
      return c;
    },
    async remove(id: number) {
      await api(`/connections/${id}`, { method: "DELETE", token: this._token() });
      this.connections = this.connections.filter((c) => c.id !== id);
    },
  },
});
