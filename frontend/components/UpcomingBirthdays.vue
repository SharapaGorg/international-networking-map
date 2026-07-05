<template>
  <div class="bdays">
    <h3>Ближайшие ДР</h3>
    <p v-if="!upcoming.length" class="empty">пока нет дат</p>
    <ul>
      <li v-for="u in upcoming" :key="u.person.id" @click="$emit('select', u.person.id)">
        <span class="nm">{{ u.person.name }}</span>
        <span class="days">{{ u.daysUntil === 0 ? "сегодня!" : `через ${u.daysUntil} д.` }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { usePeopleStore } from "~/stores/people";
import { useUpcomingBirthdays } from "~/composables/useUpcomingBirthdays";

defineEmits<{ (e: "select", id: number): void }>();
const people = usePeopleStore();
const upcoming = useUpcomingBirthdays(computed(() => people.people), 5);
</script>

<style scoped>
.bdays { margin-top: 18px; }
h3 { font-size: 12px; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.08em; margin: 0 0 8px; }
ul { list-style: none; padding: 0; margin: 0; }
li { display: flex; justify-content: space-between; padding: 6px 8px; border-radius: 8px; cursor: pointer; font-size: 13px; }
li:hover { background: rgba(225,75,214,0.1); }
.days { color: var(--neon-magenta); font-size: 12px; }
.empty { color: var(--text-dim); font-size: 12px; }
</style>
