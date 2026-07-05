<template>
  <aside class="glass panel">
    <button class="close" @click="$emit('close')">×</button>
    <div class="head">
      <label class="avatar" :title="'Загрузить фото'">
        <img v-if="person.avatar_path" :src="apiBase + person.avatar_path" alt="" />
        <span v-else>{{ person.name.charAt(0) }}</span>
        <input type="file" accept="image/*" hidden @change="onAvatar" />
      </label>
      <div>
        <h2>{{ person.name }}</h2>
        <p class="place">{{ person.place_label }}</p>
      </div>
    </div>

    <div class="chips">
      <span v-for="tid in person.tag_ids" :key="tid" class="chip"
            :style="{ background: tags.colorFor(tid), color: '#0a0e14' }">
        {{ tagName(tid) }}
      </span>
    </div>

    <p v-if="person.birthday" class="line">🎂 {{ person.birthday }}</p>

    <ul class="contacts">
      <li v-for="c in person.contacts" :key="c.id">
        <a :href="contactHref(c)" target="_blank">{{ c.type }}: {{ c.value }}</a>
      </li>
    </ul>

    <p v-if="person.notes" class="notes">{{ person.notes }}</p>

    <section class="conns">
      <div class="row-head">
        <span>Связи</span>
        <button class="mini" @click="showConnect = !showConnect">связать с…</button>
      </div>
      <div v-if="showConnect" class="connect">
        <select v-model="connectTarget" class="input">
          <option :value="null" disabled>выбрать человека</option>
          <option v-for="o in others" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
        <input v-model="connectLabel" class="input" placeholder="подпись (напр. познакомил на конфе)" />
        <button class="neon-btn" :disabled="!connectTarget" @click="addConnection">+</button>
      </div>
      <ul>
        <li v-for="c in personConnections" :key="c.id" class="cline">
          {{ otherName(c) }} <span v-if="c.label" class="lbl">— {{ c.label }}</span>
          <button class="mini" @click="connections.remove(c.id)">×</button>
        </li>
      </ul>
    </section>

    <div class="foot">
      <button class="neon-btn" @click="$emit('edit')">Редактировать</button>
      <button class="neon-btn ghost" @click="del">Удалить</button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";
import type { ContactMethod, Connection, Person } from "~/types";

const props = defineProps<{ person: Person }>();
const emit = defineEmits<{ (e: "close"): void; (e: "edit"): void; (e: "deleted"): void }>();

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();
const apiBase = useRuntimeConfig().public.apiBase;

const showConnect = ref(false);
const connectTarget = ref<number | null>(null);
const connectLabel = ref("");

const personConnections = computed(() => connections.forPerson(props.person.id));
const others = computed(() => people.people.filter((p) => p.id !== props.person.id));

function tagName(tid: number) { return tags.tags.find((t) => t.id === tid)?.name ?? ""; }
function otherName(c: Connection) {
  const otherId = c.from_person_id === props.person.id ? c.to_person_id : c.from_person_id;
  return people.byId(otherId)?.name ?? "?";
}
function contactHref(c: ContactMethod) {
  if (c.type === "phone") return `tel:${c.value}`;
  if (c.type === "email") return `mailto:${c.value}`;
  if (c.type === "telegram") return `https://t.me/${c.value.replace(/^@/, "")}`;
  if (c.type === "instagram") return `https://instagram.com/${c.value.replace(/^@/, "")}`;
  return c.value;
}
async function onAvatar(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) await people.uploadAvatar(props.person.id, file);
}
async function addConnection() {
  if (!connectTarget.value) return;
  await connections.create(props.person.id, connectTarget.value, connectLabel.value || null);
  connectTarget.value = null;
  connectLabel.value = "";
  showConnect.value = false;
}
async function del() {
  await people.remove(props.person.id);
  emit("deleted");
}
</script>

<style scoped>
.panel { position: absolute; top: 16px; right: 16px; bottom: 16px; width: 340px; z-index: 10; padding: 20px; overflow-y: auto; }
.close { position: absolute; top: 10px; right: 12px; background: transparent; border: none; color: var(--text-dim); font-size: 22px; cursor: pointer; }
.head { display: flex; gap: 12px; align-items: center; }
.avatar { width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; overflow: hidden; background: rgba(34,211,238,0.12); border: 1px solid var(--neon-cyan); cursor: pointer; font-size: 22px; }
.avatar img { width: 100%; height: 100%; object-fit: cover; }
h2 { margin: 0; font-size: 18px; }
.place { margin: 2px 0 0; color: var(--text-dim); font-size: 12px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
.chip { border-radius: 20px; padding: 3px 10px; font-size: 11px; }
.line { font-size: 14px; }
.contacts, .conns ul { list-style: none; padding: 0; margin: 10px 0; }
.contacts a { color: var(--neon-cyan); text-decoration: none; font-size: 13px; }
.notes { color: var(--text-dim); font-size: 13px; white-space: pre-wrap; }
.row-head { display: flex; justify-content: space-between; align-items: center; color: var(--text-dim); font-size: 12px; }
.connect { display: flex; flex-direction: column; gap: 6px; margin: 8px 0; }
.cline { display: flex; align-items: center; gap: 6px; font-size: 13px; padding: 3px 0; }
.lbl { color: var(--text-dim); }
.mini { background: transparent; border: 1px solid var(--panel-border); color: var(--text); border-radius: 8px; cursor: pointer; padding: 2px 8px; }
.foot { display: flex; gap: 8px; margin-top: 16px; }
.ghost { border-color: var(--panel-border); color: var(--text-dim); }
</style>
