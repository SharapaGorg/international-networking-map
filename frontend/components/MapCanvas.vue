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
let pendingMarker: L.Marker | null = null;

function render() {
  if (!map || !markerLayer || !lineLayer) return;
  markerLayer.clearLayers();
  lineLayer.clearLayers();

  // connection lines: soft glow underlay + bright core, never intercept clicks
  for (const c of connections.connections) {
    const a = people.byId(c.from_person_id);
    const b = people.byId(c.to_person_id);
    if (!a || !b) continue;
    const pts: L.LatLngExpression[] = [[a.lat, a.lng], [b.lat, b.lng]];
    L.polyline(pts, { color: "#e14bd6", weight: 5, opacity: 0.1, interactive: false }).addTo(lineLayer);
    L.polyline(pts, { color: "#e14bd6", weight: 1.4, opacity: 0.55, interactive: false }).addTo(lineLayer);
  }

  // neon pins: layered halos + bright core; only the middle circle is interactive
  for (const p of people.people) {
    const color = tags.colorFor(p.tag_ids[0]);
    const selected = p.id === people.selectedId;
    const pos: L.LatLngExpression = [p.lat, p.lng];

    L.circleMarker(pos, {
      radius: selected ? 15 : 12, stroke: false, fillColor: color,
      fillOpacity: selected ? 0.16 : 0.09, interactive: false,
    }).addTo(markerLayer);
    L.circleMarker(pos, {
      radius: selected ? 9 : 8, stroke: false, fillColor: color,
      fillOpacity: selected ? 0.35 : 0.22, interactive: false,
    }).addTo(markerLayer);

    if (selected) {
      L.circleMarker(pos, {
        radius: 12, color, weight: 1.5, dashArray: "2 4",
        fill: false, opacity: 0.9, interactive: false,
      }).addTo(markerLayer);
    }

    const marker = L.circleMarker(pos, {
      radius: 5.5, color, fillColor: color, fillOpacity: 1, weight: 2, bubblingMouseEvents: false,
    });
    marker.on("click", () => emit("pin-click", p.id));
    marker.addTo(markerLayer);

    L.circleMarker(pos, {
      radius: 1.8, stroke: false, fillColor: "#eaf9ff", fillOpacity: 0.95, interactive: false,
    }).addTo(markerLayer);
  }
}

watch(
  () => [people.people, connections.connections, tags.tags, people.selectedId],
  () => render(),
  { deep: true },
);

watch(
  () => props.pendingPin,
  (pin) => {
    if (!map) return;
    if (pendingMarker) { pendingMarker.remove(); pendingMarker = null; }
    if (pin) {
      pendingMarker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({
          className: "pending-pin",
          html: '<span class="pp-ring"></span><span class="pp-core"></span>',
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        }),
        interactive: false,
        keyboard: false,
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
:deep(.leaflet-container) { background: var(--bg-deep); font-family: var(--font-sans); }
:deep(.leaflet-tile-pane) { filter: brightness(0.92) saturate(0.85) contrast(1.04); }

:deep(.leaflet-control-attribution) {
  background: rgba(10, 14, 20, 0.72) !important;
  color: var(--text-faint);
  font-size: 10px;
  padding: 2px 8px;
  border-radius: 8px 0 0 0;
  backdrop-filter: blur(6px);
}
:deep(.leaflet-control-attribution a) { color: var(--text-dim); }

/* pending pin: pulsing magenta beacon */
:deep(.pending-pin) { position: relative; }
:deep(.pending-pin .pp-core) {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border-radius: 50%;
  background: #e14bd6;
  box-shadow: 0 0 10px rgba(225, 75, 214, 0.9), 0 0 22px rgba(225, 75, 214, 0.45);
}
:deep(.pending-pin .pp-ring) {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 30px;
  height: 30px;
  margin: -15px 0 0 -15px;
  border-radius: 50%;
  border: 1.5px solid rgba(225, 75, 214, 0.8);
  animation: pp-pulse 1.6s ease-out infinite;
}
@keyframes pp-pulse {
  0% { transform: scale(0.35); opacity: 0.9; }
  70% { transform: scale(1); opacity: 0; }
  100% { transform: scale(1); opacity: 0; }
}
</style>
