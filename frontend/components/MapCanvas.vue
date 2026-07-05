<template>
  <div ref="mapEl" class="map"></div>
</template>

<script setup lang="ts">
import L from "leaflet";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";

const props = defineProps<{ pendingPin: { lat: number; lng: number } | null }>();
const emit = defineEmits<{ (e: "pin-click", id: number): void; (e: "map-click", pos: { lat: number; lng: number }): void }>();

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();

const mapEl = ref<HTMLDivElement | null>(null);
let map: L.Map | null = null;
let markerLayer: L.LayerGroup | null = null;
let lineLayer: L.LayerGroup | null = null;
let pendingMarker: L.CircleMarker | null = null;

function render() {
  if (!map || !markerLayer || !lineLayer) return;
  markerLayer.clearLayers();
  lineLayer.clearLayers();
  for (const c of connections.connections) {
    const a = people.byId(c.from_person_id);
    const b = people.byId(c.to_person_id);
    if (!a || !b) continue;
    L.polyline([[a.lat, a.lng], [b.lat, b.lng]], {
      color: "#e14bd6", weight: 1.5, opacity: 0.5,
    }).addTo(lineLayer);
  }
  for (const p of people.people) {
    const color = tags.colorFor(p.tag_ids[0]);
    const marker = L.circleMarker([p.lat, p.lng], {
      radius: 7, color, fillColor: color, fillOpacity: 0.85, weight: 2, bubblingMouseEvents: false,
    });
    marker.on("click", () => emit("pin-click", p.id));
    marker.addTo(markerLayer);
  }
}

watch(
  () => [people.people, connections.connections, tags.tags],
  () => render(),
  { deep: true },
);

watch(
  () => props.pendingPin,
  (pin) => {
    if (!map) return;
    if (pendingMarker) { pendingMarker.remove(); pendingMarker = null; }
    if (pin) {
      pendingMarker = L.circleMarker([pin.lat, pin.lng], {
        radius: 8, color: "#e14bd6", fillColor: "#e14bd6", fillOpacity: 0.6, weight: 2,
      }).addTo(map);
      map.setView([pin.lat, pin.lng], Math.max(map.getZoom(), 6));
    }
  },
);

onMounted(() => {
  map = L.map(mapEl.value as HTMLElement, { zoomControl: false }).setView([30, 10], 3);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    attribution: "&copy; OpenStreetMap, &copy; CARTO",
    subdomains: "abcd",
    maxZoom: 19,
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  lineLayer = L.layerGroup().addTo(map);
  map.on("click", (e: L.LeafletMouseEvent) => emit("map-click", { lat: e.latlng.lat, lng: e.latlng.lng }));
  render();
});

onBeforeUnmount(() => {
  map?.remove();
  map = null;
});
</script>

<style scoped>
.map { position: absolute; inset: 0; z-index: 0; }
:deep(.leaflet-container) { background: var(--bg); }
</style>
