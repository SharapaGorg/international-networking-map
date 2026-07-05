import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { UserOut } from "~/types";

const TOKEN_KEY = "nm_token";
const hasStorage = () => typeof localStorage !== "undefined";

export const useAuthStore = defineStore("auth", {
  state: () => ({
    token: (hasStorage() ? localStorage.getItem(TOKEN_KEY) : null) as string | null,
    user: null as UserOut | null,
  }),
  getters: {
    isAuthenticated: (s) => !!s.token,
  },
  actions: {
    _setToken(token: string | null) {
      this.token = token;
      if (hasStorage()) {
        if (token) localStorage.setItem(TOKEN_KEY, token);
        else localStorage.removeItem(TOKEN_KEY);
      }
    },
    async login(email: string, password: string) {
      const res = await api<{ access_token: string }>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      this._setToken(res.access_token);
      await this.fetchMe();
    },
    async register(email: string, password: string, name: string) {
      await api("/auth/register", { method: "POST", body: { email, password, name } });
      await this.login(email, password);
    },
    async fetchMe() {
      this.user = await api<UserOut>("/auth/me", { token: this.token });
    },
    logout() {
      this._setToken(null);
      this.user = null;
    },
  },
});
