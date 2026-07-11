<template>
  <div class="pp">
    <!-- a place is chosen: show it as a chip with coords + clear -->
    <div v-if="modelValue" class="pp-chosen">
      <span class="pp-dot" :style="{ background: color, boxShadow: `0 0 7px ${color}` }"></span>
      <span class="pp-label">{{ modelValue.label }}</span>
      <span class="pp-coords mono">{{ modelValue.lat.toFixed(2) }}, {{ modelValue.lng.toFixed(2) }}</span>
      <button type="button" class="mini" title="Убрать" @click="$emit('update:modelValue', null)">×</button>
    </div>

    <!-- otherwise: a compact city search -->
    <div v-else class="pp-search">
      <input
        v-model="q"
        class="input"
        :placeholder="placeholder"
        @keydown.enter.prevent="pickFirst"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.esc="open = false"
      />
      <span v-if="loading" class="pp-spin" aria-hidden="true"></span>
      <ul v-if="open && results.length" class="pp-list glass">
        <li
          v-for="(g, i) in results" :key="i"
          :class="{ hl: i === active }"
          @mouseenter="active = i"
          @click="pick(g)"
        >
          <span class="pp-l">{{ g.label }}</span>
          <span class="pp-c mono">{{ g.lat.toFixed(2) }}, {{ g.lng.toFixed(2) }}</span>
        </li>
      </ul>
      <div v-else-if="open && empty" class="pp-list glass pp-none">Ничего не нашлось.</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useAuthStore } from "~/stores/auth";
import { api } from "~/lib/api";
import type { GeoResult } from "~/types";

export interface PlaceValue { lat: number; lng: number; label: string }

const props = withDefaults(
  defineProps<{ modelValue: PlaceValue | null; placeholder?: string; color?: string }>(),
  { placeholder: "город…", color: "#22d3ee" },
);
const emit = defineEmits<{ (e: "update:modelValue", v: PlaceValue | null): void }>();

const auth = useAuthStore();
const q = ref("");
const results = ref<GeoResult[]>([]);
const open = ref(false);
const active = ref(-1);
const loading = ref(false);
const empty = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;

watch(q, (val) => {
  if (timer) clearTimeout(timer);
  empty.value = false;
  if (val.trim().length < 3) { results.value = []; open.value = false; return; }
  timer = setTimeout(run, 400);
});

async function run() {
  const query = q.value.trim();
  if (!query) return;
  loading.value = true;
  try {
    const res = await api<GeoResult[]>(`/geocode?q=${encodeURIComponent(query)}`, { token: auth.token });
    results.value = res;
    empty.value = res.length === 0;
    open.value = true;
    active.value = res.length ? 0 : -1;
  } catch {
    results.value = [];
    open.value = false;
  } finally {
    loading.value = false;
  }
}
function move(step: number) {
  if (!open.value || !results.value.length) return;
  const n = results.value.length;
  active.value = (active.value + step + n) % n;
}
function pick(g: GeoResult) {
  // keep only the city (first segment) — geocode labels are full addresses
  const label = g.label.split(",")[0].trim();
  emit("update:modelValue", { lat: g.lat, lng: g.lng, label });
  q.value = "";
  results.value = [];
  open.value = false;
}
function pickFirst() {
  if (open.value && active.value >= 0 && results.value[active.value]) pick(results.value[active.value]);
  else { if (timer) clearTimeout(timer); run(); }
}

onBeforeUnmount(() => { if (timer) clearTimeout(timer); });
</script>

<style scoped>
.pp { position: relative; }

.pp-chosen {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--panel-border-strong);
  background: rgba(255, 255, 255, 0.02);
}
.pp-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.pp-label { color: var(--text); font-size: 12px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
.pp-coords { margin-left: auto; font-size: 10px; color: var(--text-faint); flex: none; }

.pp-search { position: relative; }
.pp-spin {
  position: absolute;
  right: 10px;
  top: 50%;
  width: 11px;
  height: 11px;
  margin-top: -6px;
  border-radius: 50%;
  border: 1.5px solid rgba(34, 211, 238, 0.25);
  border-top-color: var(--neon-cyan);
  animation: pp-spin 0.7s linear infinite;
}
@keyframes pp-spin { to { transform: rotate(360deg); } }

.pp-list {
  list-style: none;
  margin: 6px 0 0;
  padding: 5px;
  position: absolute;
  left: 0;
  right: 0;
  z-index: 5;
  max-height: 210px;
  overflow-y: auto;
}
.pp-list li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 7px 8px;
  border-radius: 7px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: background 0.14s, border-color 0.14s;
}
.pp-list li.hl { background: var(--neon-cyan-soft); border-color: rgba(34, 211, 238, 0.3); }
.pp-l { font-size: 12px; color: var(--text); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
.pp-c { margin-left: auto; font-size: 10px; color: var(--text-faint); flex: none; }
.pp-none { font-size: 12px; color: var(--text-dim); padding: 9px 10px; }
</style>
