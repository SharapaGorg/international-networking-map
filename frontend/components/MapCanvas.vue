<template>
  <div ref="mapEl" class="map"></div>
</template>

<script setup lang="ts">
import maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";
import { computeZones, geoCircle } from "~/composables/useLocationZones";
import { computePersonCountries, loadCountryFeatures, type CountryFeature } from "~/composables/usePersonCountries";
import { originLinesFC, originPointsFC } from "~/composables/useSelectionGeo";
import { groupByCoord, stacksByMemberId, type PinStack } from "~/composables/usePinStacks";
import type { Person } from "~/types";
import { mapStyle } from "~/assets/map-style";
import { dataSources, dataLayers, OPENFREEMAP_SOURCE } from "~/assets/map-layers";

const props = defineProps<{ pendingPin: { lat: number; lng: number } | null }>();
const emit = defineEmits<{
  (e: "pin-click", id: number): void;
  (e: "map-click", pos: { lat: number; lng: number }): void;
  (e: "country-hover", id: number | null): void;
  (e: "country-click", id: number): void;
}>();

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();

const mapEl = ref<HTMLDivElement | null>(null);
let map: maplibregl.Map | null = null;
let pendingMarker: maplibregl.Marker | null = null;
let popup: maplibregl.Popup | null = null;
let chooser: maplibregl.Popup | null = null;
let ready = false;

// people grouped by shared coordinate, so a pin holding several acquaintances
// lists them all (tooltip) and lets the user pick one (chooser). Rebuilt in
// syncData; `stackById` gives the stack for a hovered/clicked pin id.
let stackById = new Map<number, PinStack<Person>>();

// currently hovered feature ids, tracked so we can clear the previous one
let hoverPin: number | null = null;
let hoverCountry: number | string | null = null;
let hoverCity: string | null = null;

// country polygons (for point-in-polygon) + the ids we've written a `count`
// feature-state onto, so we can zero out ones that later empty out
let countryFeatures: CountryFeature[] = [];
let tintedCountryIds: number[] = [];

/** Animate the camera to a point. Used by the city search to fly to a picked result. */
function flyTo(lat: number, lng: number, zoom = 9) {
  map?.flyTo({ center: [lng, lat], zoom, duration: 1600, curve: 1.42, essential: true });
}
defineExpose({ flyTo });

/* ---------------- data → GeoJSON ---------------- */

type FC = GeoJSON.FeatureCollection;

function peopleFC(): FC {
  return {
    type: "FeatureCollection",
    features: people.people.map((p) => ({
      type: "Feature",
      id: p.id,
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      properties: { color: tags.colorFor(p.tag_ids[0]), stack: stackById.get(p.id)?.members.length ?? 1 },
    })),
  };
}

/**
 * One badge point per coordinate shared by 2+ people, carrying the crowd size.
 * `stackById` maps every member → its (shared) stack, so we dedupe on stack
 * identity to emit each multi-member stack exactly once.
 */
function stackBadgesFC(): FC {
  const seen = new Set<PinStack<Person>>();
  const features: GeoJSON.Feature[] = [];
  for (const s of stackById.values()) {
    if (s.members.length < 2 || seen.has(s)) continue;
    seen.add(s);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [s.lng, s.lat] },
      properties: { count: String(s.members.length) },
    });
  }
  return { type: "FeatureCollection", features };
}

function connectionsFC(): FC {
  const sel = people.selectedId;
  const features: GeoJSON.Feature[] = [];
  for (const c of connections.connections) {
    const a = people.byId(c.from_person_id);
    const b = people.byId(c.to_person_id);
    if (!a || !b) continue;
    // hl drives paint: highlight this person's web, dim the rest when selecting
    const hl = sel == null ? "normal" : c.from_person_id === sel || c.to_person_id === sel ? "on" : "off";
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: [[a.lng, a.lat], [b.lng, b.lat]] },
      properties: { hl },
    });
  }
  return { type: "FeatureCollection", features };
}

// concentric haze rings mirror the old neon-density look, now as GPU fills that
// scale geographically with zoom
const RINGS = [
  { scale: 1.0, key: "halo", base: 0.05, gain: 0.09 },
  { scale: 0.55, key: "halo", base: 0.07, gain: 0.13 },
  { scale: 0.26, key: "core", base: 0.08, gain: 0.22 },
] as const;

function zonesFC(): FC {
  const features: GeoJSON.Feature[] = [];
  for (const z of computeZones(people.people)) {
    const t = z.intensity;
    for (const r of RINGS) {
      features.push({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [geoCircle(z.lat, z.lng, z.radiusKm * r.scale)] },
        properties: { color: r.key === "core" ? z.core : z.halo, opacity: r.base + r.gain * t },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

function zoneRimsFC(): FC {
  const features: GeoJSON.Feature[] = [];
  for (const z of computeZones(people.people)) {
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: geoCircle(z.lat, z.lng, z.radiusKm) },
      properties: { color: z.halo, opacity: 0.12 + 0.22 * z.intensity },
    });
  }
  return { type: "FeatureCollection", features };
}

function zoneLabelsFC(): FC {
  const features: GeoJSON.Feature[] = [];
  for (const z of computeZones(people.people)) {
    if (z.count < 2) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [z.lng, z.lat] },
      properties: { count: String(z.count), color: z.halo },
    });
  }
  return { type: "FeatureCollection", features };
}

/** Push all app data into the map's sources. Cheap: no layers are recreated. */
function syncData() {
  if (!ready || !map) return;
  stackById = stacksByMemberId(groupByCoord(people.people)); // pins → coord stacks (badge + tooltip + chooser)
  (map.getSource("people") as GeoJSONSource)?.setData(peopleFC());
  (map.getSource("pin-stacks") as GeoJSONSource)?.setData(stackBadgesFC());
  (map.getSource("zones") as GeoJSONSource)?.setData(zonesFC());
  (map.getSource("zone-rims") as GeoJSONSource)?.setData(zoneRimsFC());
  (map.getSource("zone-labels") as GeoJSONSource)?.setData(zoneLabelsFC());
  syncSelectionGeo();
  applySelection();
  applyCountryCounts();
}

/**
 * Selection-dependent geometry: connection highlight (`hl` per edge) and the
 * selected person's life-place lines/markers. Re-run on both data and
 * selection changes.
 */
function syncSelectionGeo() {
  if (!ready || !map) return;
  (map.getSource("connections") as GeoJSONSource)?.setData(connectionsFC());
  (map.getSource("origins") as GeoJSONSource)?.setData(originLinesFC(people.selected));
  (map.getSource("origin-points") as GeoJSONSource)?.setData(originPointsFC(people.selected));
}

/* ---------------- selection & hover via feature-state ---------------- */

function applySelection() {
  if (!ready || !map) return;
  for (const p of people.people) {
    map.setFeatureState({ source: "people", id: p.id }, { selected: p.id === people.selectedId });
  }
}

/**
 * Drive the always-on country tint: write each populated country's headcount
 * into its `count` feature-state (the `country-fill`/`country-line` paint ramps
 * on it), and clear the state on countries that have since emptied out.
 */
function applyCountryCounts() {
  if (!ready || !map || countryFeatures.length === 0) return;
  const { counts } = computePersonCountries(people.people, countryFeatures);
  for (const id of tintedCountryIds) {
    if (!counts.has(id)) map.setFeatureState({ source: "countries", id }, { count: 0 });
  }
  for (const [id, n] of counts) map.setFeatureState({ source: "countries", id }, { count: n });
  tintedCountryIds = [...counts.keys()];
}

/* ---------------- layer construction ---------------- */

function addDataLayers() {
  if (!map) return;
  for (const [id, spec] of Object.entries(dataSources)) map.addSource(id, spec);
  for (const { layer, before } of dataLayers()) map.addLayer(layer, before);
  syncData(); // fill the empty sources with the current app data
}

/* ---------------- interaction wiring ---------------- */

function setHover(
  target: { source: string; sourceLayer?: string },
  prev: number | string | null,
  next: number | string | null,
) {
  if (!map) return;
  if (prev !== null && prev !== next) map.setFeatureState({ ...target, id: prev }, { hover: false });
  if (next !== null) map.setFeatureState({ ...target, id: next }, { hover: true });
}

function wireInteractions() {
  if (!map) return;

  // country wash follows the cursor over land; on entering a new country we
  // also tell index.vue so it can list who lives there (see Task #2)
  map.on("mousemove", "country-fill", (e) => {
    const id = e.features?.[0]?.id;
    if (id === undefined || id === hoverCountry) return;
    setHover({ source: "countries" }, hoverCountry, id);
    hoverCountry = id;
    emit("country-hover", typeof id === "number" ? id : null);
  });
  map.on("mouseleave", "country-fill", () => {
    setHover({ source: "countries" }, hoverCountry, null);
    hoverCountry = null;
    emit("country-hover", null);
  });
  // clicking a country pins its people list open — unless a pin sits there
  map.on("click", "country-fill", (e) => {
    if (!map || map.queryRenderedFeatures(e.point, { layers: ["people-core"] }).length) return;
    const id = e.features?.[0]?.id;
    if (typeof id === "number") emit("country-click", id);
  });

  // city label glows and grows when hovered
  map.on("mousemove", "label-city", (e) => {
    const id = e.features?.[0]?.id as string | undefined;
    if (id === undefined) return;
    setHover({ source: OPENFREEMAP_SOURCE, sourceLayer: "place" }, hoverCity, id);
    hoverCity = id;
  });
  map.on("mouseleave", "label-city", () => {
    setHover({ source: OPENFREEMAP_SOURCE, sourceLayer: "place" }, hoverCity, null);
    hoverCity = null;
  });

  // pin: swell + tooltip on hover, select on click
  map.on("mousemove", "people-core", (e) => {
    const f = e.features?.[0];
    const id = f?.id as number | undefined;
    if (id === undefined || !map) return;
    if (hoverPin !== id) {
      setHover({ source: "people" }, hoverPin, id);
      hoverPin = id;
    }
    map.getCanvas().style.cursor = "pointer";
    // don't fight the interactive chooser popup with a hover tooltip
    if (!chooser) showStackPopup(id);
  });
  map.on("mouseleave", "people-core", () => {
    setHover({ source: "people" }, hoverPin, null);
    hoverPin = null;
    if (map) map.getCanvas().style.cursor = "";
    hidePopup();
  });
  // click: a lone pin selects directly; a stack opens a chooser to pick who
  map.on("click", "people-core", (e) => {
    const id = e.features?.[0]?.id as number | undefined;
    if (id === undefined) return;
    const stack = stackById.get(id);
    if (stack && stack.members.length > 1) openChooser(stack);
    else emit("pin-click", id);
  });

  // empty-map click places a pin — but not when a pin itself was clicked
  map.on("click", (e) => {
    if (!map) return;
    const hit = map.queryRenderedFeatures(e.point, { layers: ["people-core"] });
    if (hit.length) return;
    closeChooser(); // clicking off the stack dismisses its picker
    emit("map-click", { lat: e.lngLat.lat, lng: e.lngLat.lng });
  });
}

/** One person's name + optional place, as a tooltip row. */
function personRow(p: Person, cls = "pt"): string {
  return `<span class="${cls}-name">${escapeHtml(p.name)}</span>${
    p.place_label ? `<span class="${cls}-place">${escapeHtml(p.place_label)}</span>` : ""
  }`;
}

/**
 * Hover tooltip for the pin under id. Lists every person sharing that point (a
 * count header when there's a crowd) so a stacked pin no longer hides everyone
 * but the top one.
 */
function showStackPopup(id: number) {
  if (!map) return;
  const stack = stackById.get(id);
  const members = stack?.members ?? (people.byId(id) ? [people.byId(id)!] : []);
  if (!members.length) return;
  const rows = members
    .map((p) => `<div class="pin-tip">${personRow(p)}</div>`)
    .join("");
  const crowd = members.length > 1;
  const head = crowd ? `<div class="pt-head">${members.length} человек здесь</div>` : "";
  // crowds are only fully explorable via the click-chooser, so say so
  const hint = crowd ? `<div class="pt-hint">нажмите, чтобы выбрать</div>` : "";
  const [lng, lat] = [stack?.lng ?? members[0].lng, stack?.lat ?? members[0].lat];
  if (!popup) {
    popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: "pin-popup" });
  }
  popup
    .setLngLat([lng, lat])
    .setHTML(`<div class="pin-tips">${head}<div class="pt-list">${rows}</div>${hint}</div>`)
    .addTo(map);
}
function hidePopup() {
  popup?.remove();
}

/**
 * Interactive picker for a stacked pin: a persistent popup listing everyone at
 * the point; clicking a name selects that person. Dismissed by the ×, by
 * picking someone, or when another stack is opened.
 */
function openChooser(stack: PinStack<Person>) {
  if (!map) return;
  hidePopup();
  closeChooser();
  const items = stack.members
    .map((p) => `<button type="button" class="pc-item" data-id="${p.id}">${personRow(p, "pc")}</button>`)
    .join("");
  const html = `<div class="pin-chooser"><div class="pc-head">${stack.members.length} человек здесь — выберите</div>${items}</div>`;
  chooser = new maplibregl.Popup({ closeButton: true, closeOnClick: false, offset: 16, className: "pin-chooser-popup" })
    .setLngLat([stack.lng, stack.lat])
    .setHTML(html)
    .addTo(map);
  chooser.on("close", () => (chooser = null));
  chooser.getElement().querySelectorAll<HTMLElement>(".pc-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pid = Number(btn.dataset.id);
      closeChooser();
      if (!Number.isNaN(pid)) emit("pin-click", pid);
    });
  });
}
function closeChooser() {
  chooser?.remove();
  chooser = null;
}
function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

/* ---------------- marching-ants dash animation ---------------- */

// Classic dash-offset march: each step shifts a length-4 dash a little further,
// so the dashed cores (connections + origin links) flow like a conveyor. One
// sequence drives both layers; ~18fps and paused whenever the tab is hidden.
const DASH_SEQ: number[][] = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
  [0, 0.5, 4, 2.5], [0, 1, 4, 2], [0, 1.5, 4, 1.5], [0, 2, 4, 1], [0, 2.5, 4, 0.5], [0, 3, 4, 0],
];
let dashRAF: number | null = null;
let dashStep = -1;

function animateDashes(t: number) {
  if (!map || !ready) { dashRAF = null; return; }
  const step = Math.floor(t / 55) % DASH_SEQ.length;
  if (step !== dashStep) {
    dashStep = step;
    if (map.getLayer("conn-core")) map.setPaintProperty("conn-core", "line-dasharray", DASH_SEQ[step]);
    if (map.getLayer("origin-core")) map.setPaintProperty("origin-core", "line-dasharray", DASH_SEQ[step]);
  }
  dashRAF = requestAnimationFrame(animateDashes);
}
function startDashAnim() {
  if (dashRAF == null && !document.hidden) dashRAF = requestAnimationFrame(animateDashes);
}
function stopDashAnim() {
  if (dashRAF != null) { cancelAnimationFrame(dashRAF); dashRAF = null; }
}
function onVisibility() {
  if (document.hidden) stopDashAnim();
  else startDashAnim();
}

/* ---------------- reactive wiring ---------------- */

watch(() => [people.people, connections.connections, tags.tags], () => syncData(), { deep: true });
watch(() => people.selectedId, () => { applySelection(); syncSelectionGeo(); });

watch(
  () => props.pendingPin,
  (pin) => {
    if (!map) return;
    if (pendingMarker) { pendingMarker.remove(); pendingMarker = null; }
    if (pin) {
      const el = document.createElement("div");
      el.className = "pending-pin";
      el.innerHTML = '<span class="pp-ring"></span><span class="pp-core"></span>';
      pendingMarker = new maplibregl.Marker({ element: el }).setLngLat([pin.lng, pin.lat]).addTo(map);
    }
  },
);

onMounted(() => {
  map = new maplibregl.Map({
    container: mapEl.value as HTMLElement,
    style: mapStyle,
    center: [10, 30],
    zoom: 2.2,
    minZoom: 1.5,
    maxZoom: 18,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();

  map.on("load", () => {
    ready = true; // sources/layers below need this so syncData doesn't bail
    addDataLayers();
    wireInteractions();
    // country polygons load async; tint as soon as they (and the source) exist
    loadCountryFeatures().then((f) => {
      countryFeatures = f;
      applyCountryCounts();
    });
    startDashAnim();
    document.addEventListener("visibilitychange", onVisibility);
  });
});

onBeforeUnmount(() => {
  stopDashAnim();
  document.removeEventListener("visibilitychange", onVisibility);
  popup?.remove();
  closeChooser();
  pendingMarker?.remove();
  map?.remove();
  map = null;
  ready = false;
});
</script>

<style scoped>
.map { position: absolute; inset: 0; z-index: 0; }
:deep(.maplibregl-canvas) { outline: none; }

:deep(.maplibregl-ctrl-attrib) {
  background: rgba(10, 14, 20, 0.72) !important;
  color: var(--text-faint);
  font-size: 10px;
  border-radius: 8px 0 0 0;
  backdrop-filter: blur(6px);
}
:deep(.maplibregl-ctrl-attrib a) { color: var(--text-dim); }
:deep(.maplibregl-ctrl-attrib-button) { filter: invert(1) hue-rotate(180deg); opacity: 0.6; }

/* pin tooltip */
:deep(.pin-popup .maplibregl-popup-content) {
  background: rgba(7, 10, 16, 0.86);
  border: 1px solid var(--panel-border-strong);
  border-radius: 9px;
  padding: 7px 11px;
  box-shadow: 0 6px 22px rgba(3, 6, 12, 0.5), 0 0 14px rgba(34, 211, 238, 0.12);
  backdrop-filter: blur(8px);
}
:deep(.pin-popup .maplibregl-popup-tip) { display: none; }
:deep(.pin-tips) { display: flex; flex-direction: column; gap: 6px; max-width: 240px; }
/* only the rows scroll; header + hint stay pinned. overflow-x hidden or a set
 * overflow-y silently promotes overflow-x to auto and long labels scroll sideways */
:deep(.pt-list) { display: flex; flex-direction: column; gap: 7px; max-height: 232px; overflow-y: auto; overflow-x: hidden; }
:deep(.pt-head) {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--neon-cyan);
  opacity: 0.85;
}
:deep(.pt-hint) {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-faint);
  padding-top: 5px;
  border-top: 1px solid var(--panel-border);
}
/* separate stacked rows with a hairline so a crowd reads as a list */
:deep(.pt-list .pin-tip + .pin-tip) { border-top: 1px solid var(--panel-border); padding-top: 6px; }
:deep(.pin-tip) { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
:deep(.pt-name) { font-size: 12.5px; color: var(--text); font-weight: 600; overflow-wrap: anywhere; }
:deep(.pt-place) { font-family: var(--font-mono); font-size: 10px; color: var(--text-faint); overflow-wrap: anywhere; }

/* stacked-pin chooser: interactive list of everyone at one point */
:deep(.pin-chooser-popup .maplibregl-popup-content) {
  background: rgba(7, 10, 16, 0.9);
  border: 1px solid var(--panel-border-strong);
  border-radius: 10px;
  padding: 9px 9px 7px;
  box-shadow: 0 8px 26px rgba(3, 6, 12, 0.55), 0 0 16px rgba(34, 211, 238, 0.14);
  backdrop-filter: blur(8px);
}
:deep(.pin-chooser-popup .maplibregl-popup-tip) { display: none; }
:deep(.pin-chooser-popup .maplibregl-popup-close-button) {
  color: var(--text-faint);
  font-size: 16px;
  padding: 0 5px;
  background: none;
  border: none;
}
:deep(.pin-chooser-popup .maplibregl-popup-close-button:hover) { color: var(--text); background: none; }
:deep(.pin-chooser) { display: flex; flex-direction: column; gap: 3px; min-width: 184px; max-width: 240px; max-height: 260px; overflow-y: auto; overflow-x: hidden; }
:deep(.pc-head) {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--neon-cyan);
  opacity: 0.85;
  padding: 0 4px 5px;
}
:deep(.pc-item) {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  min-width: 0;
  text-align: left;
  padding: 7px 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 7px;
  cursor: pointer;
  transition: background 0.14s, border-color 0.14s, transform 0.14s;
}
:deep(.pc-item:hover) {
  background: var(--neon-cyan-soft);
  border-color: rgba(34, 211, 238, 0.35);
  transform: translateX(2px);
}
:deep(.pc-item:active) { transform: translateX(2px) scale(0.985); }
:deep(.pc-name) { font-size: 12.5px; color: var(--text); font-weight: 600; overflow-wrap: anywhere; }
:deep(.pc-place) { font-family: var(--font-mono); font-size: 10px; color: var(--text-faint); overflow-wrap: anywhere; }

/* pending pin: pulsing magenta beacon */
:deep(.pending-pin) { position: relative; width: 30px; height: 30px; }
:deep(.pending-pin .pp-core) {
  position: absolute; left: 50%; top: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px;
  border-radius: 50%; background: #e14bd6;
  box-shadow: 0 0 10px rgba(225, 75, 214, 0.9), 0 0 22px rgba(225, 75, 214, 0.45);
}
:deep(.pending-pin .pp-ring) {
  position: absolute; left: 50%; top: 50%; width: 30px; height: 30px; margin: -15px 0 0 -15px;
  border-radius: 50%; border: 1.5px solid rgba(225, 75, 214, 0.8);
  animation: pp-pulse 1.6s ease-out infinite;
}
@keyframes pp-pulse {
  0% { transform: scale(0.35); opacity: 0.9; }
  70% { transform: scale(1); opacity: 0; }
  100% { transform: scale(1); opacity: 0; }
}
</style>
