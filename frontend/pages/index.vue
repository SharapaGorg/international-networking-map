<template>
  <div class="app">
    <MapCanvas :pending-pin="pendingPin" @pin-click="onPinClick" @map-click="onMapClick" />

    <div class="topbar glass">
      <button class="neon-btn" @click="startAdd">+ человек</button>
      <div class="search">
        <input v-model="geoQuery" class="input" placeholder="поиск города…" @keyup.enter="runGeocode" />
        <ul v-if="geoResults.length" class="geo-list glass">
          <li v-for="(g, i) in geoResults" :key="i" @click="pickGeo(g)">{{ g.label }}</li>
        </ul>
      </div>
      <button class="neon-btn ghost" @click="logout">выйти</button>
    </div>

    <PersonForm
      v-if="formMode"
      :initial="editing"
      :lat="formLat"
      :lng="formLng"
      :place-label="formPlace"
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

    <!-- TODO(Task 16): enable LeftPanel -->
    <!-- <LeftPanel @select="onPinClick" /> -->
  </div>
</template>

<script setup lang="ts">
import MapCanvas from "~/components/MapCanvas.vue";
import PersonPanel from "~/components/PersonPanel.vue";
import PersonForm from "~/components/PersonForm.vue";
// TODO(Task 16): enable LeftPanel
// import LeftPanel from "~/components/LeftPanel.vue";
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

onMounted(async () => {
  if (!auth.user) await auth.fetchMe().catch(() => auth.logout());
  await Promise.all([people.fetchAll(), tags.fetchAll(), connections.fetchAll()]);
});
</script>

<style scoped>
.app { position: fixed; inset: 0; overflow: hidden; }
.topbar { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); z-index: 20; display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; }
.search { position: relative; }
.geo-list { list-style: none; margin: 6px 0 0; padding: 6px; position: absolute; width: 320px; max-height: 240px; overflow-y: auto; }
.geo-list li { padding: 6px 8px; font-size: 12px; cursor: pointer; border-radius: 8px; }
.geo-list li:hover { background: rgba(34,211,238,0.1); }
.right-slot { }
.ghost { border-color: var(--panel-border); color: var(--text-dim); }
</style>
