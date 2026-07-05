<template>
  <aside class="glass panel">
    <input v-model="people.search" class="input" placeholder="поиск по имени…" />
    <div class="chips">
      <button class="chip" :class="{ active: people.activeTagId === null }" @click="people.activeTagId = null">все</button>
      <button
        v-for="t in tags.tags" :key="t.id" class="chip"
        :class="{ active: people.activeTagId === t.id }"
        :style="{ borderColor: t.color, color: people.activeTagId === t.id ? '#0a0e14' : t.color, background: people.activeTagId === t.id ? t.color : 'transparent' }"
        @click="people.activeTagId = t.id"
      >{{ t.name }}</button>
    </div>
    <ul class="list">
      <li v-for="p in people.filtered" :key="p.id" @click="$emit('select', p.id)">
        <span class="dot" :style="{ background: tags.colorFor(p.tag_ids[0]) }"></span>
        {{ p.name }}
      </li>
    </ul>
    <UpcomingBirthdays @select="(id) => $emit('select', id)" />
  </aside>
</template>

<script setup lang="ts">
import UpcomingBirthdays from "~/components/UpcomingBirthdays.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";

defineEmits<{ (e: "select", id: number): void }>();
const people = usePeopleStore();
const tags = useTagsStore();
</script>

<style scoped>
.panel { position: absolute; top: 16px; left: 16px; bottom: 16px; width: 260px; z-index: 10; padding: 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { border: 1px solid var(--panel-border); border-radius: 20px; padding: 3px 10px; font-size: 11px; cursor: pointer; background: transparent; color: var(--text-dim); }
.chip.active { background: var(--neon-cyan); color: #0a0e14; border-color: var(--neon-cyan); }
.list { list-style: none; padding: 0; margin: 0; flex: 1; }
.list li { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 8px; cursor: pointer; font-size: 14px; }
.list li:hover { background: rgba(34,211,238,0.08); }
.dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
</style>
