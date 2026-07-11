import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { Tag } from "~/types";

export const useTagsStore = defineStore("tags", {
  // state kept multi-line on purpose: a single-line `state: () => ({...}),`
  // makes mlly's export scanner mis-read the next key as a phantom "getters"
  // export, which Nuxt reports as a "Duplicated imports" build warning.
  state: () => ({
    tags: [] as Tag[],
  }),
  getters: {
    colorFor: (s) => (tagId: number | undefined) =>
      s.tags.find((t) => t.id === tagId)?.color || "#22d3ee",
  },
  actions: {
    _token() {
      return useAuthStore().token;
    },
    async fetchAll() {
      this.tags = await api<Tag[]>("/tags", { token: this._token() });
    },
    async create(name: string, color = "#22d3ee") {
      const t = await api<Tag>("/tags", { method: "POST", body: { name, color }, token: this._token() });
      this.tags.push(t);
      return t;
    },
    async update(id: number, patch: Partial<Pick<Tag, "name" | "color">>) {
      const t = await api<Tag>(`/tags/${id}`, { method: "PATCH", body: patch, token: this._token() });
      const idx = this.tags.findIndex((x) => x.id === id);
      if (idx >= 0) this.tags[idx] = t;
    },
    async remove(id: number) {
      await api(`/tags/${id}`, { method: "DELETE", token: this._token() });
      this.tags = this.tags.filter((t) => t.id !== id);
    },
  },
});
