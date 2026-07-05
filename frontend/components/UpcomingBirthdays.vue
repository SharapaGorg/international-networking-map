<template>
  <div v-if="upcoming.length" class="bdays">
    <h3 class="eyebrow">Ближайшие ДР</h3>
    <ul>
      <li v-for="u in upcoming" :key="u.person.id" @click="$emit('select', u.person.id)">
        <span class="nm">{{ u.person.name }}</span>
        <span class="days mono" :class="{ today: u.daysUntil === 0 }">
          {{ u.daysUntil === 0 ? "сегодня" : `+${u.daysUntil} д` }}
        </span>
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
.bdays {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--panel-border);
}
h3 { margin: 0 0 6px; }
ul { list-style: none; padding: 0; margin: 0; }
li {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  padding: 5px 9px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 13px;
  transition: background 0.14s, transform 0.14s ease;
}
li:hover { background: var(--neon-magenta-soft); transform: translateX(3px); }
li:active { transform: translateX(3px) scale(0.985); transition-duration: 0.06s; }
.nm { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.days { color: var(--text-dim); font-size: 11px; flex: none; }
.days.today {
  color: var(--neon-magenta);
  text-shadow: 0 0 8px rgba(225, 75, 214, 0.5);
  font-weight: 600;
}
</style>
