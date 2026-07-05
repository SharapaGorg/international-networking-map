<template>
  <div class="app">
    <MapCanvas :pending-pin="pendingPin" @pin-click="onPinClick" @map-click="onMapClick" />
    <div class="vignette" aria-hidden="true"></div>

    <div class="topbar glass">
      <button class="neon-btn primary" @click="startAdd">+ человек</button>
      <div class="search">
        <svg class="search-ico" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.5" />
          <path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
        <input
          v-model="geoQuery"
          class="input geo-input"
          placeholder="найти город…"
          @keyup.enter="runGeocode"
          @keydown.esc="geoResults = []"
        />
        <ul v-if="geoResults.length" class="geo-list glass">
          <li v-for="(g, i) in geoResults" :key="i" @click="pickGeo(g)">
            <span class="geo-label">{{ g.label }}</span>
            <span class="geo-coords mono">{{ g.lat.toFixed(2) }}, {{ g.lng.toFixed(2) }}</span>
          </li>
        </ul>
      </div>
      <div class="topbar-sep" aria-hidden="true"></div>
      <button class="neon-btn ghost" @click="logout">выйти</button>
    </div>

    <PersonForm
      v-if="formMode"
      :initial="editing"
      :lat="formLat"
      :lng="formLng"
      :place-label="formPlace"
      :has-pin="Boolean(editing || pendingPin)"
      class="right-slot"
      @save="onSave"
      @cancel="closeForm"
    />
    <PersonPanel
      v-else-if="people.selected"
      :person="people.selected"
      class="right-slot"
      @close="people.select(null)"
      @edit="startEdit"
      @deleted="people.select(null)"
    />

    <LeftPanel class="left-slot" @select="onPinClick" @add="startAdd" />
  </div>
</template>

<script setup lang="ts">
import MapCanvas from "~/components/MapCanvas.vue";
import PersonPanel from "~/components/PersonPanel.vue";
import PersonForm from "~/components/PersonForm.vue";
import LeftPanel from "~/components/LeftPanel.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";
import { api } from "~/lib/api";
import type { GeoResult, Person } from "~/types";

definePageMeta({ middleware: "auth" });

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();
const auth = useAuthStore();

const pendingPin = ref<{ lat: number; lng: number } | null>(null);
const formMode = ref(false);
const editing = ref<Person | null>(null);
const formLat = ref(0);
const formLng = ref(0);
const formPlace = ref("");
const geoQuery = ref("");
const geoResults = ref<GeoResult[]>([]);

function onPinClick(id: number) {
  formMode.value = false;
  people.select(id);
}
function onMapClick(pos: { lat: number; lng: number }) {
  if (!formMode.value || editing.value) return;
  pendingPin.value = pos;
  formLat.value = pos.lat;
  formLng.value = pos.lng;
  formPlace.value = "";
}
function startAdd() {
  people.select(null);
  editing.value = null;
  formLat.value = 0; formLng.value = 0; formPlace.value = "";
  pendingPin.value = null;
  formMode.value = true;
}
function startEdit() {
  editing.value = people.selected;
  if (editing.value) { formLat.value = editing.value.lat; formLng.value = editing.value.lng; formPlace.value = editing.value.place_label ?? ""; }
  formMode.value = true;
}
function closeForm() {
  formMode.value = false;
  editing.value = null;
  pendingPin.value = null;
}
async function onSave(payload: any) {
  if (editing.value) {
    await people.update(editing.value.id, payload);
    people.select(editing.value.id);
  } else {
    const p = await people.create(payload);
    people.select(p.id);
  }
  closeForm();
}
async function runGeocode() {
  if (!geoQuery.value.trim()) return;
  geoResults.value = await api<GeoResult[]>(`/geocode?q=${encodeURIComponent(geoQuery.value)}`, { token: auth.token });
}
function pickGeo(g: GeoResult) {
  pendingPin.value = { lat: g.lat, lng: g.lng };
  formLat.value = g.lat; formLng.value = g.lng; formPlace.value = g.label;
  formMode.value = true;
  editing.value = null;
  geoResults.value = [];
  geoQuery.value = g.label;
}
function logout() {
  auth.logout();
  navigateTo("/login");
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (geoResults.value.length) { geoResults.value = []; return; }
  if (formMode.value) closeForm();
  else if (people.selectedId !== null) people.select(null);
}

onMounted(async () => {
  window.addEventListener("keydown", onKeydown);
  if (!auth.user) await auth.fetchMe().catch(() => auth.logout());
  await Promise.all([people.fetchAll(), tags.fetchAll(), connections.fetchAll()]);
});
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));
</script>

<style scoped>
.app { position: fixed; inset: 0; overflow: hidden; }

/* seats the map into the scene; never intercepts clicks */
.vignette {
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  background:
    radial-gradient(ellipse 120% 100% at 50% 45%, transparent 55%, rgba(7, 10, 16, 0.42) 100%),
    linear-gradient(180deg, rgba(7, 10, 16, 0.35) 0%, transparent 12%, transparent 88%, rgba(7, 10, 16, 0.4) 100%);
}

/* ----- command bar (own horizontal zone: panels start below it) ----- */
.topbar {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  max-width: calc(100vw - 32px);
}

.topbar-sep {
  width: 1px;
  align-self: stretch;
  margin: 2px 0;
  background: var(--panel-border);
  flex: none;
}

.search { position: relative; }
.search-ico {
  position: absolute;
  left: 11px;
  top: 50%;
  width: 14px;
  height: 14px;
  transform: translateY(-50%);
  color: var(--text-faint);
  pointer-events: none;
}
.geo-input { width: 250px; padding-left: 33px; }

.geo-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 6px;
  position: absolute;
  left: 0;
  width: 330px;
  max-height: 260px;
  overflow-y: auto;
}
.geo-list li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  cursor: pointer;
  border-radius: 8px;
  transition: background 0.12s;
}
.geo-list li:hover { background: var(--neon-cyan-soft); }
.geo-label { font-size: 12px; color: var(--text); }
.geo-coords { font-size: 10px; color: var(--text-faint); }

/* ----- side slots: both live strictly below the command bar zone ----- */
.left-slot {
  position: absolute;
  top: var(--topbar-zone);
  left: 16px;
  bottom: 16px;
  width: 272px;
  z-index: 10;
}

.right-slot {
  position: absolute;
  top: var(--topbar-zone);
  right: 16px;
  bottom: 16px;
  width: 356px;
  z-index: 12;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

@media (max-width: 900px) {
  .left-slot { width: 232px; }
  .right-slot { width: min(340px, calc(100vw - 32px)); }
  .geo-input { width: 180px; }
}
</style>
