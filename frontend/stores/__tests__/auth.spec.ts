import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";

vi.stubGlobal("useRuntimeConfig", () => ({ public: { apiBase: "" } }));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const { useAuthStore } = await import("~/stores/auth");

describe("auth store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchMock.mockReset();
    localStorage.clear();
  });

  it("logs in and stores token", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ access_token: "tok" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 1, email: "a@b.c", name: "A" }) });
    const store = useAuthStore();
    await store.login("a@b.c", "pw12345678");
    expect(store.token).toBe("tok");
    expect(store.isAuthenticated).toBe(true);
    expect(store.user?.name).toBe("A");
    expect(localStorage.getItem("nm_token")).toBe("tok");
  });

  it("logout clears token", () => {
    const store = useAuthStore();
    store._setToken("x");
    store.logout();
    expect(store.token).toBeNull();
    expect(localStorage.getItem("nm_token")).toBeNull();
  });
});
