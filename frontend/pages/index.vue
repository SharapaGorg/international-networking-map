<template>
  <div class="app">
    <MapCanvas
      ref="mapRef"
      :pending-pin="pendingPin"
      @pin-click="onPinClick"
      @map-click="onMapClick"
      @country-hover="onCountryHover"
      @country-click="onCountryClick"
    />
    <div class="vignette" aria-hidden="true"></div>

    <div class="topbar glass">
      <button class="neon-btn primary" @click="startAdd">+ человек</button>

      <div class="search" :class="{ beckon: formMode && !editing && !pendingPin }">
        <svg class="search-ico" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.5" />
          <path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
        <input
          v-model="geoQuery"
          class="input geo-input"
          placeholder="найти город — напр. Сурабая…"
          role="combobox"
          :aria-expanded="geoOpen"
          aria-autocomplete="list"
          @keydown.enter.prevent="onGeoEnter"
          @keydown.down.prevent="moveGeo(1)"
          @keydown.up.prevent="moveGeo(-1)"
          @keydown.esc="closeGeo"
          @focus="geoResults.length && (geoOpen = true)"
        />
        <span v-if="geoLoading" class="geo-spin" aria-hidden="true"></span>

        <ul v-if="geoOpen && geoResults.length" class="geo-list glass" role="listbox">
          <li class="geo-caption mono" role="presentation">выберите — карта перелетит туда</li>
          <li
            v-for="(g, i) in geoResults" :key="i"
            role="option"
            :aria-selected="i === geoActive"
            :class="{ hl: i === geoActive }"
            @mouseenter="geoActive = i"
            @click="pickGeo(g)"
          >
            <span class="geo-pin" aria-hidden="true"></span>
            <span class="geo-text">
              <span class="geo-label">{{ g.label }}</span>
              <span class="geo-coords mono">{{ g.lat.toFixed(2) }}, {{ g.lng.toFixed(2) }}</span>
            </span>
            <span class="geo-go mono" aria-hidden="true">↵</span>
          </li>
        </ul>
        <div v-else-if="geoOpen && geoEmpty" class="geo-list glass geo-none">
          Ничего не нашлось — уточните название города.
        </div>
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
    <!-- transient: only surfaces when the slot is otherwise idle (no form, no selection) -->
    <CountryPanel
      v-else-if="countryInfo"
      :name="countryInfo.name"
      :people="countryInfo.people"
      :pinned="pinnedCountryId !== null"
      class="right-slot"
      @select="onPinClick"
      @close="closeCountryPanel"
      @mouseenter="onCountryPanelEnter"
      @mouseleave="onCountryPanelLeave"
    />

    <div class="left-sheet" :class="{ open: peopleSheetOpen }">
      <button
        class="sheet-tab"
        :aria-expanded="peopleSheetOpen"
        aria-label="Список людей"
        @click="peopleSheetOpen = !peopleSheetOpen"
      >
        <span class="grip" aria-hidden="true"></span>
        <span class="tab-label">люди<b v-if="people.people.length">{{ people.people.length }}</b></span>
      </button>
      <LeftPanel class="sheet-body" @select="onPinClick" @add="startAdd" />
    </div>
  </div>
</template>

<script setup lang="ts">
import PersonPanel from "~/components/PersonPanel.vue";
import PersonForm from "~/components/PersonForm.vue";
import LeftPanel from "~/components/LeftPanel.vue";
import CountryPanel from "~/components/CountryPanel.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";
import { usePersonCountries } from "~/composables/usePersonCountries";
import { api } from "~/lib/api";
import type { GeoResult, Person } from "~/types";

definePageMeta({ middleware: "auth" });

// The map itself is a private, authenticated workspace — keep it out of search
// indexes. The public, indexable pages are /login and /register.
useSeoMeta({
  title: "Карта",
  robots: "noindex, nofollow",
});

// MapCanvas is a client-only component (WebGL); Nuxt auto-imports it by name.
// We only need the shape it exposes for the template ref.
type MapCanvasExposed = { flyTo: (lat: number, lng: number, zoom?: number) => void };

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();
const auth = useAuthStore();

const mapRef = ref<MapCanvasExposed | null>(null);
const pendingPin = ref<{ lat: number; lng: number } | null>(null);
const formMode = ref(false);
const editing = ref<Person | null>(null);
const formLat = ref(0);
const formLng = ref(0);
const formPlace = ref("");

// mobile: the people list is a bottom sheet; collapse it whenever a detail
// sheet (person / form / country) takes over the bottom of the screen.
const peopleSheetOpen = ref(false);

const geoQuery = ref("");
const geoResults = ref<GeoResult[]>([]);
const geoOpen = ref(false);
const geoActive = ref(-1);
const geoLoading = ref(false);
const geoEmpty = ref(false);
let geoTimer: ReturnType<typeof setTimeout> | null = null;
let geoSuppress = false; // don't re-search right after picking a result

/* ---- country hover → list who lives there (Task #2) ---- */

const personCountries = usePersonCountries(computed(() => people.people));
const hoverCountryId = ref<number | null>(null);
const pinnedCountryId = ref<number | null>(null); // set by clicking a country; stays until closed
const countryPanelHover = ref(false);
let countryShowTimer: ReturnType<typeof setTimeout> | null = null;
let countryHideTimer: ReturnType<typeof setTimeout> | null = null;

// debounce show/hide so brushing across borders (or reaching for the panel)
// doesn't flicker: show after a short settle, hide after a grace window unless
// the cursor has landed on the panel itself.
function onCountryHover(id: number | null) {
  if (countryShowTimer) clearTimeout(countryShowTimer);
  if (countryHideTimer) clearTimeout(countryHideTimer);
  if (id !== null) {
    countryShowTimer = setTimeout(() => (hoverCountryId.value = id), 80);
  } else {
    countryHideTimer = setTimeout(() => {
      if (!countryPanelHover.value) hoverCountryId.value = null;
    }, 260);
  }
}
function onCountryPanelEnter() {
  if (countryHideTimer) clearTimeout(countryHideTimer);
  countryPanelHover.value = true;
}
function onCountryPanelLeave() {
  countryPanelHover.value = false;
  hoverCountryId.value = null; // a pinned country stays via pinnedCountryId
}
// click pins the panel open on that country until closed
function onCountryClick(id: number) {
  if (formMode.value) return; // a click in add-mode is placing a pin, not browsing
  people.select(null);
  peopleSheetOpen.value = false;
  pinnedCountryId.value = id;
}
function closeCountryPanel() {
  pinnedCountryId.value = null;
  hoverCountryId.value = null;
}

// pinned country wins over hover; only real when it actually holds people
const countryInfo = computed(() => {
  const id = pinnedCountryId.value ?? hoverCountryId.value;
  if (id === null) return null;
  const idx = personCountries.value;
  const ppl = idx.byCountry.get(id);
  return ppl && ppl.length ? { name: idx.nameOf.get(id) ?? "", people: ppl } : null;
});

function onPinClick(id: number) {
  closeGeo();
  formMode.value = false;
  hoverCountryId.value = null;
  pinnedCountryId.value = null;
  peopleSheetOpen.value = false;
  people.select(id);
}
function onMapClick(pos: { lat: number; lng: number }) {
  closeGeo();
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
  peopleSheetOpen.value = false;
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

/* ---- city search: the primary way to place someone ---- */

watch(geoQuery, (q) => {
  if (geoSuppress) { geoSuppress = false; return; }
  if (geoTimer) clearTimeout(geoTimer);
  geoEmpty.value = false;
  if (q.trim().length < 3) { geoResults.value = []; geoOpen.value = false; return; }
  geoTimer = setTimeout(runGeocode, 450);
});

async function runGeocode() {
  const q = geoQuery.value.trim();
  if (!q) return;
  geoLoading.value = true;
  try {
    const res = await api<GeoResult[]>(`/geocode?q=${encodeURIComponent(q)}`, { token: auth.token });
    geoResults.value = res;
    geoEmpty.value = res.length === 0;
    geoOpen.value = true;
    geoActive.value = res.length ? 0 : -1;
  } catch {
    geoResults.value = [];
    geoOpen.value = false;
  } finally {
    geoLoading.value = false;
  }
}
function onGeoEnter() {
  if (geoOpen.value && geoActive.value >= 0 && geoResults.value[geoActive.value]) {
    pickGeo(geoResults.value[geoActive.value]);
  } else {
    if (geoTimer) clearTimeout(geoTimer);
    runGeocode();
  }
}
function moveGeo(step: number) {
  if (!geoOpen.value || !geoResults.value.length) return;
  const n = geoResults.value.length;
  geoActive.value = (geoActive.value + step + n) % n;
}
function closeGeo() {
  geoOpen.value = false;
  geoEmpty.value = false;
}
function pickGeo(g: GeoResult) {
  pendingPin.value = { lat: g.lat, lng: g.lng };
  formLat.value = g.lat; formLng.value = g.lng; formPlace.value = g.label;
  formMode.value = true;
  editing.value = null;
  people.select(null);
  peopleSheetOpen.value = false;
  closeGeo();
  geoResults.value = [];
  geoSuppress = true;
  geoQuery.value = g.label;
  // the delight: the camera flies to the picked city and the pin is waiting there
  mapRef.value?.flyTo(g.lat, g.lng, 10);
}

function logout() {
  auth.logout();
  navigateTo("/login");
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (geoOpen.value) { closeGeo(); return; }
  if (formMode.value) closeForm();
  else if (people.selectedId !== null) people.select(null);
  else if (pinnedCountryId.value !== null) closeCountryPanel();
}

onMounted(async () => {
  window.addEventListener("keydown", onKeydown);
  if (!auth.user) await auth.fetchMe().catch(() => auth.logout());
  await Promise.all([people.fetchAll(), tags.fetchAll(), connections.fetchAll()]);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  if (countryShowTimer) clearTimeout(countryShowTimer);
  if (countryHideTimer) clearTimeout(countryHideTimer);
});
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

/* ----- city search: the hero control of the bar ----- */
.search { position: relative; }
.search-ico {
  position: absolute;
  left: 12px;
  top: 50%;
  width: 14px;
  height: 14px;
  transform: translateY(-50%);
  color: var(--neon-cyan);
  opacity: 0.75;
  pointer-events: none;
  transition: opacity 0.18s;
}
.search:focus-within .search-ico { opacity: 1; }

.geo-input {
  width: 320px;
  padding-left: 34px;
  padding-right: 30px;
  border-color: rgba(34, 211, 238, 0.32);
  background:
    linear-gradient(rgba(34, 211, 238, 0.04), rgba(34, 211, 238, 0.04)),
    var(--field);
}

/* when the form waits for a location, the search softly beckons */
.search.beckon .geo-input:not(:focus) {
  animation: beckon 2.2s ease-in-out infinite;
}
@keyframes beckon {
  0%, 100% { border-color: rgba(34, 211, 238, 0.32); box-shadow: none; }
  50% { border-color: rgba(34, 211, 238, 0.75); box-shadow: 0 0 14px rgba(34, 211, 238, 0.22); }
}

.geo-spin {
  position: absolute;
  right: 11px;
  top: 50%;
  width: 12px;
  height: 12px;
  margin-top: -6px;
  border-radius: 50%;
  border: 1.5px solid rgba(34, 211, 238, 0.25);
  border-top-color: var(--neon-cyan);
  animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

.geo-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 6px;
  position: absolute;
  left: 0;
  width: 340px;
  max-height: 280px;
  overflow-y: auto;
  animation: drop-in 0.16s ease-out;
}
@keyframes drop-in {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: none; }
}

.geo-caption {
  font-size: 9px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-faint);
  padding: 4px 9px 6px;
  cursor: default;
}

.geo-list li[role="option"] {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 9px;
  cursor: pointer;
  border-radius: 8px;
  border: 1px solid transparent;
  transition: background 0.14s, border-color 0.14s, transform 0.14s;
}
.geo-list li[role="option"].hl {
  background: var(--neon-cyan-soft);
  border-color: rgba(34, 211, 238, 0.35);
  transform: translateX(2px);
}
.geo-list li[role="option"].hl .geo-go { opacity: 1; }
.geo-list li[role="option"]:active { transform: translateX(2px) scale(0.985); }

.geo-pin {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--neon-cyan);
  box-shadow: 0 0 7px var(--neon-cyan-glow);
  flex: none;
}
.geo-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.geo-label { font-size: 12px; color: var(--text); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.geo-coords { font-size: 10px; color: var(--text-faint); }
.geo-go {
  margin-left: auto;
  color: var(--neon-cyan);
  font-size: 11px;
  opacity: 0;
  transition: opacity 0.14s;
  flex: none;
}

.geo-none {
  font-size: 12px;
  color: var(--text-dim);
  padding: 12px 14px;
  width: 340px;
}

/* ----- side slots: both live strictly below the command bar zone ----- */
.left-sheet {
  position: absolute;
  top: var(--topbar-zone);
  left: 16px;
  bottom: 16px;
  width: 272px;
  z-index: 10;
  display: flex;
  flex-direction: column;
}
.left-sheet .sheet-body { flex: 1; min-height: 0; }
.sheet-tab { display: none; } /* the drag handle only exists on phones */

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

/* ----- tablet: keep the twin side panels, just narrower ----- */
@media (max-width: 900px) and (min-width: 641px) {
  .left-sheet { width: 232px; }
  .right-slot { width: min(340px, calc(100vw - 32px)); }
  .geo-input { width: 200px; }
  .geo-list, .geo-none { width: 300px; }
}

/* ----- phone: map is full-bleed; panels become bottom sheets ----- */
@media (max-width: 640px) {
  /* command bar spans the width; city search is the flexible hero */
  .topbar {
    left: 8px;
    right: 8px;
    transform: none;
    max-width: none;
    gap: 6px;
    padding: 7px 8px;
  }
  .topbar .neon-btn { padding: 7px 10px; }
  .search { flex: 1; min-width: 0; }
  .geo-input { width: 100%; }
  .geo-list, .geo-none { left: 0; right: 0; width: auto; }

  /* people list → bottom sheet peeking a tap handle */
  .left-sheet {
    --tab-h: 46px;
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: auto;
    height: 74dvh;
    z-index: 20;
    background: var(--panel);
    -webkit-backdrop-filter: blur(var(--blur));
    backdrop-filter: blur(var(--blur));
    border-top: 1px solid var(--panel-border-strong);
    border-radius: 18px 18px 0 0;
    box-shadow: 0 -12px 40px rgba(3, 6, 12, 0.55);
    transform: translateY(calc(100% - var(--tab-h)));
    transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .left-sheet.open { transform: translateY(0); }

  .sheet-tab {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: var(--tab-h);
    flex: none;
    background: transparent;
    border: none;
    cursor: pointer;
    color: var(--text-dim);
    -webkit-tap-highlight-color: transparent;
  }
  .sheet-tab .grip {
    position: absolute;
    top: 8px;
    left: 50%;
    transform: translateX(-50%);
    width: 40px;
    height: 4px;
    border-radius: 999px;
    background: var(--panel-border-strong);
  }
  .sheet-tab .tab-label {
    display: flex;
    align-items: baseline;
    gap: 7px;
    margin-top: 6px;
    font-family: var(--font-mono);
    font-size: 12px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .sheet-tab .tab-label b { color: var(--neon-cyan); font-size: 11px; }

  /* inside the sheet the panel drops its own glass — the sheet is the surface */
  .left-sheet .sheet-body {
    background: transparent;
    border: none;
    box-shadow: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    border-radius: 0;
    padding-bottom: calc(12px + env(safe-area-inset-bottom));
  }

  /* detail (person / form / country) → sheet sliding up over the map */
  .right-slot {
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: auto;
    max-height: min(86dvh, calc(100dvh - 56px));
    z-index: 24;
    padding-top: 12px;
    padding-bottom: env(safe-area-inset-bottom);
    border-radius: 18px 18px 0 0;
    animation: sheet-up 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .right-slot::before {
    content: "";
    position: absolute;
    top: 8px;
    left: 50%;
    transform: translateX(-50%);
    width: 40px;
    height: 4px;
    border-radius: 999px;
    background: var(--panel-border-strong);
    z-index: 1;
  }
  @keyframes sheet-up {
    from { transform: translateY(100%); opacity: 0.6; }
    to { transform: translateY(0); opacity: 1; }
  }
}
</style>
