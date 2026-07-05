<template>
  <div class="app">
    <MapCanvas :pending-pin="pendingPin" @pin-click="onPinClick" @map-click="onMapClick" />
  </div>
</template>

<script setup lang="ts">
import MapCanvas from "~/components/MapCanvas.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";

definePageMeta({ middleware: "auth" });

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();
const auth = useAuthStore();

const pendingPin = ref<{ lat: number; lng: number } | null>(null);

function onPinClick(id: number) {
  people.select(id);
}
function onMapClick(pos: { lat: number; lng: number }) {
  // wired to add-person flow in Task 15
  pendingPin.value = pos;
}

onMounted(async () => {
  if (!auth.user) await auth.fetchMe().catch(() => auth.logout());
  await Promise.all([people.fetchAll(), tags.fetchAll(), connections.fetchAll()]);
});
</script>

<style scoped>
.app { position: fixed; inset: 0; overflow: hidden; }
</style>
