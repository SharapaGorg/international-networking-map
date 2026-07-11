<template>
  <aside class="glass panel">
    <header class="head">
      <button v-if="pinned" class="close" title="Закрыть" @click="$emit('close')">×</button>
      <span class="eyebrow">страна</span>
      <div class="titlerow">
        <h2>{{ name }}</h2>
        <span class="count mono">{{ people.length }}</span>
      </div>
      <p class="hint mono">{{ pinned ? "закреплено — × чтобы закрыть" : "клик по стране закрепит список" }}</p>
    </header>

    <ul class="list">
      <li v-for="p in people" :key="p.id" @click="$emit('select', p.id)">
        <span
          class="dot"
          :style="{ background: tags.colorFor(p.tag_ids[0]), boxShadow: `0 0 6px ${tags.colorFor(p.tag_ids[0])}` }"
        ></span>
        <span class="nm">{{ p.name }}</span>
        <span v-if="p.place_label" class="pl">{{ p.place_label }}</span>
      </li>
    </ul>
  </aside>
</template>

<script setup lang="ts">
import { useTagsStore } from "~/stores/tags";
import type { Person } from "~/types";

defineProps<{ name: string; people: Person[]; pinned?: boolean }>();
defineEmits<{ (e: "select", id: number): void; (e: "close"): void }>();

const tags = useTagsStore();
</script>

<style scoped>
.panel {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: hidden;
}

.head { position: relative; display: flex; flex-direction: column; gap: 6px; padding-bottom: 10px; border-bottom: 1px solid var(--panel-border); }
.close {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 24px;
  height: 24px;
  line-height: 1;
  font-size: 17px;
  background: transparent;
  border: 1px solid var(--panel-border);
  border-radius: 7px;
  color: var(--text-dim);
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.close:hover { color: var(--neon-cyan); border-color: var(--neon-cyan); background: var(--neon-cyan-soft); }
.eyebrow {
  font-size: 9px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.titlerow { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.titlerow h2 {
  margin: 0;
  min-width: 0; /* let it shrink + ellipsize so the count stays on screen */
  flex: 1 1 auto;
  font-size: 18px;
  font-weight: 650;
  color: var(--text-bright);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.count {
  flex: none;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--neon-cyan);
  background: var(--neon-cyan-soft);
  border: 1px solid rgba(34, 211, 238, 0.3);
}
.hint { font-size: 10px; color: var(--text-faint); margin: 0; }

.list { list-style: none; padding: 0; margin: 0; overflow-y: auto; overflow-x: hidden; flex: 1; }
.list li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 7px 9px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 13px;
  border: 1px solid transparent;
  transition: background 0.14s, border-color 0.14s, transform 0.14s ease;
}
.list li:hover {
  background: var(--neon-cyan-soft);
  border-color: rgba(34, 211, 238, 0.18);
  transform: translateX(3px);
}
.list li:hover .dot { transform: scale(1.35); }
.list li:active { transform: translateX(3px) scale(0.985); transition-duration: 0.06s; }
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; align-self: center; transition: transform 0.16s ease; }
.nm { min-width: 0; flex: 0 1 auto; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pl {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 45%;
  flex: none;
}
</style>
