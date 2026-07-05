<template>
  <div ref="mapEl" class="map"></div>
</template>

<script setup lang="ts">
import L from "leaflet";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";
import { computeZones } from "~/composables/useLocationZones";

const props = defineProps<{ pendingPin: { lat: number; lng: number } | null }>();
const emit = defineEmits<{ (e: "pin-click", id: number): void; (e: "map-click", pos: { lat: number; lng: number }): void }>();

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();

const mapEl = ref<HTMLDivElement | null>(null);
let map: L.Map | null = null;
let zoneLayer: L.LayerGroup | null = null;
let markerLayer: L.LayerGroup | null = null;
let lineLayer: L.LayerGroup | null = null;
let pendingMarker: L.Marker | null = null;

/** Animate the camera to a point. Used by the city search to fly to a picked result. */
function flyTo(lat: number, lng: number, zoom = 10) {
  if (!map) return;
  map.flyTo([lat, lng], zoom, { duration: 1.6, easeLinearity: 0.2 });
}
defineExpose({ flyTo });

function render() {
  if (!map || !zoneLayer || !markerLayer || !lineLayer) return;
  zoneLayer.clearLayers();
  markerLayer.clearLayers();
  lineLayer.clearLayers();

  // ---- neon density zones: glowing haze over places, brighter with more people.
  // Drawn first so every zone sits under connection lines and pins.
  for (const z of computeZones(people.people)) {
    const rMeters = z.radiusKm * 1000;
    const t = z.intensity;
    // outer haze — soft, blurred via CSS class
    L.circle([z.lat, z.lng], {
      radius: rMeters, stroke: false, fillColor: z.halo,
      fillOpacity: 0.05 + 0.09 * t, interactive: false, className: "zone-halo",
    }).addTo(zoneLayer);
    // mid glow
    L.circle([z.lat, z.lng], {
      radius: rMeters * 0.55, stroke: false, fillColor: z.halo,
      fillOpacity: 0.07 + 0.13 * t, interactive: false, className: "zone-mid",
    }).addTo(zoneLayer);
    // hot core
    L.circle([z.lat, z.lng], {
      radius: rMeters * 0.26, stroke: false, fillColor: z.core,
      fillOpacity: 0.08 + 0.22 * t, interactive: false, className: "zone-core",
    }).addTo(zoneLayer);
    // faint rim so the zone reads as a deliberate shape, not a smudge
    L.circle([z.lat, z.lng], {
      radius: rMeters, color: z.halo, weight: 1, opacity: 0.12 + 0.22 * t,
      fill: false, dashArray: "1 7", interactive: false, className: "zone-rim",
    }).addTo(zoneLayer);

    if (z.count >= 2) {
      L.marker([z.lat, z.lng], {
        icon: L.divIcon({
          className: "zone-count-wrap",
          html: `<span class="zone-count" style="--zc:${z.halo}">${z.count}</span>`,
          iconSize: [0, 0],
          iconAnchor: [-10, 22],
        }),
        interactive: false,
        keyboard: false,
      }).addTo(zoneLayer);
    }
  }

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

    const outerHalo = L.circleMarker(pos, {
      radius: selected ? 15 : 12, stroke: false, fillColor: color,
      fillOpacity: selected ? 0.16 : 0.09, interactive: false,
    }).addTo(markerLayer);
    const innerHalo = L.circleMarker(pos, {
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
      radius: 5.5, color, fillColor: color, fillOpacity: 1, weight: 2,
      bubblingMouseEvents: false, className: "person-node",
    });
    marker.on("click", () => emit("pin-click", p.id));
    // hover life: the pin swells and its halos flare
    marker.on("mouseover", () => {
      marker.setRadius(7.5);
      innerHalo.setRadius(selected ? 11 : 10);
      innerHalo.setStyle({ fillOpacity: selected ? 0.45 : 0.34 });
      outerHalo.setStyle({ fillOpacity: selected ? 0.22 : 0.16 });
    });
    marker.on("mouseout", () => {
      marker.setRadius(5.5);
      innerHalo.setRadius(selected ? 9 : 8);
      innerHalo.setStyle({ fillOpacity: selected ? 0.35 : 0.22 });
      outerHalo.setStyle({ fillOpacity: selected ? 0.16 : 0.09 });
    });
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
      // Camera moves are owned by the caller: the city search flies the map
      // itself, and a manual map click is already in view.
    }
  },
);

onMounted(() => {
  map = L.map(mapEl.value as HTMLElement, { zoomControl: false, zoomSnap: 0.5 }).setView([30, 10], 3);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    attribution: "&copy; OpenStreetMap, &copy; CARTO",
    subdomains: "abcd",
    maxZoom: 19,
  }).addTo(map);
  // layer order = draw order: zones under lines under pins
  zoneLayer = L.layerGroup().addTo(map);
  lineLayer = L.layerGroup().addTo(map);
  markerLayer = L.layerGroup().addTo(map);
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

/* Lift the near-black CartoDB landmasses into a legible, cold cyan-tinted relief:
   sepia gives the grey tiles a hue to rotate, then hue-rotate lands it on cyan. */
:deep(.leaflet-tile-pane) {
  filter: brightness(1.32) contrast(1.06) sepia(0.32) hue-rotate(157deg) saturate(1.35);
}

:deep(.leaflet-control-attribution) {
  background: rgba(10, 14, 20, 0.72) !important;
  color: var(--text-faint);
  font-size: 10px;
  padding: 2px 8px;
  border-radius: 8px 0 0 0;
  backdrop-filter: blur(6px);
}
:deep(.leaflet-control-attribution a) { color: var(--text-dim); }

/* ----- neon density zones ----- */
:deep(.zone-halo) { filter: blur(14px); }
:deep(.zone-mid) { filter: blur(8px); }
:deep(.zone-core) { filter: blur(4px); }
:deep(.zone-rim) { filter: none; }

:deep(.zone-count-wrap) { pointer-events: none; }
:deep(.zone-count) {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  padding: 3px 7px;
  border-radius: 999px;
  color: var(--zc);
  border: 1px solid color-mix(in srgb, var(--zc) 55%, transparent);
  background: rgba(7, 10, 16, 0.78);
  box-shadow: 0 0 10px color-mix(in srgb, var(--zc) 35%, transparent);
  backdrop-filter: blur(4px);
  white-space: nowrap;
}

/* ----- person pins ----- */
:deep(.person-node) {
  cursor: pointer;
  transition: filter 0.18s ease;
}
:deep(.person-node:hover) {
  filter: drop-shadow(0 0 6px rgba(240, 250, 255, 0.55)) brightness(1.2);
}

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
