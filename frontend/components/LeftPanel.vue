<template>
  <aside class="glass panel">
    <header class="brand">
      <span class="wordmark">network<span class="tick">//</span>map</span>
      <span v-if="people.people.length" class="count mono">{{ people.people.length }}</span>
    </header>

    <!-- fresh account: invite to act instead of showing empty controls -->
    <div v-if="!people.people.length" class="empty-state">
      <svg class="empty-pin" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="15" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 5" />
        <circle cx="24" cy="24" r="5" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M24 2v8M24 38v8M2 24h8M38 24h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
      <p class="empty-title">На карте пока пусто</p>
      <p class="empty-hint">
        Введите город в поиске сверху — например, «Сурабая» — и карта
        перелетит туда и поставит точку.
      </p>
      <p class="empty-hint dim">
        Или нажмите <button class="inline-add" @click="$emit('add')">+ человек</button>
        и кликните по карте вручную.
      </p>
    </div>

    <template v-else>
      <input v-model="people.search" class="input" placeholder="поиск по имени…" />

      <div v-if="tags.tags.length" class="chips">
        <button class="chip" :class="{ active: people.activeTagId === null }" @click="people.activeTagId = null">все</button>
        <button
          v-for="t in tags.tags" :key="t.id" class="chip"
          :class="{ active: people.activeTagId === t.id }"
          :style="people.activeTagId === t.id
            ? { background: t.color, color: '#06232b', borderColor: t.color, boxShadow: `0 0 10px ${t.color}55` }
            : { borderColor: `${t.color}66`, color: t.color }"
          @click="people.activeTagId = t.id"
        >{{ t.name }}</button>
      </div>

      <ul v-if="people.filtered.length" class="list">
        <li
          v-for="p in people.filtered" :key="p.id"
          :class="{ current: p.id === people.selectedId }"
          @click="$emit('select', p.id)"
        >
          <span class="dot" :style="{ background: tags.colorFor(p.tag_ids[0]), boxShadow: `0 0 6px ${tags.colorFor(p.tag_ids[0])}` }"></span>
          <span class="nm">{{ p.name }}</span>
          <span v-if="p.place_label" class="pl">{{ p.place_label }}</span>
        </li>
      </ul>
      <p v-else class="no-match">Никого не нашлось — попробуйте другое имя или снимите фильтр.</p>

      <UpcomingBirthdays @select="(id) => $emit('select', id)" />
    </template>
  </aside>
</template>

<script setup lang="ts">
import UpcomingBirthdays from "~/components/UpcomingBirthdays.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";

defineEmits<{ (e: "select", id: number): void; (e: "add"): void }>();
const people = usePeopleStore();
const tags = useTagsStore();
</script>

<style scoped>
.panel {
  padding: 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.brand {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 2px 2px 10px;
  border-bottom: 1px solid var(--panel-border);
}
.count {
  font-size: 11px;
  color: var(--text-faint);
}

.chips { display: flex; flex-wrap: wrap; gap: 6px; }

.list { list-style: none; padding: 0; margin: 0; flex: 1; }
.list li {
  display: flex;
  align-items: baseline;
  gap: 8px;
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
.list li.current {
  background: var(--neon-cyan-soft);
  border-color: rgba(34, 211, 238, 0.3);
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
  align-self: center;
  transition: transform 0.16s ease;
}
.nm { color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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

.no-match {
  color: var(--text-dim);
  font-size: 12px;
  line-height: 1.5;
  padding: 8px 2px;
  margin: 0;
  flex: 1;
}

/* ----- empty state ----- */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  padding: 12px;
}
.empty-pin {
  width: 46px;
  height: 46px;
  color: var(--text-faint);
  margin-bottom: 4px;
}
.empty-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-bright);
}
.empty-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-dim);
}
.empty-hint.dim { color: var(--text-faint); }
.inline-add {
  background: transparent;
  border: 1px solid rgba(34, 211, 238, 0.45);
  border-radius: 6px;
  color: var(--neon-cyan);
  font-family: var(--font-mono);
  font-size: 11px;
  padding: 1px 7px;
  cursor: pointer;
  transition: background 0.15s, box-shadow 0.15s, transform 0.14s ease;
}
.inline-add:hover {
  background: var(--neon-cyan-soft);
  box-shadow: 0 0 10px var(--neon-cyan-glow);
  transform: translateY(-1px);
}
.inline-add:active { transform: scale(0.94); transition-duration: 0.06s; }
</style>
