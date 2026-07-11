<template>
  <aside class="glass panel">
    <header class="head">
      <button class="close" title="Закрыть (Esc)" @click="$emit('close')">×</button>
      <span class="eyebrow">досье</span>
      <div class="idrow">
        <label class="avatar" title="Загрузить фото">
          <img v-if="person.avatar_path" :src="apiBase + person.avatar_path" alt="" />
          <span v-else class="initial">{{ person.name.charAt(0) }}</span>
          <input type="file" accept="image/*" hidden @change="onAvatar" />
        </label>
        <div class="idtext">
          <h2>{{ person.name }}</h2>
          <p v-if="person.place_label" class="place">{{ person.place_label }}</p>
          <p class="coords mono">{{ person.lat.toFixed(4) }}, {{ person.lng.toFixed(4) }}</p>
        </div>
      </div>
      <div v-if="person.tag_ids.length" class="chips">
        <span v-for="tid in person.tag_ids" :key="tid" class="tag"
              :style="{ borderColor: `${tags.colorFor(tid)}88`, color: tags.colorFor(tid) }">
          {{ tagName(tid) }}
        </span>
      </div>
    </header>

    <div class="body">
      <div v-if="person.birthday" class="bday">
        <span class="eyebrow">день рождения</span>
        <span class="mono bd-val">{{ person.birthday }}</span>
      </div>

      <section v-if="person.contacts.length" class="section">
        <span class="eyebrow">Контакты</span>
        <ul class="contacts">
          <li v-for="c in person.contacts" :key="c.id">
            <span class="ctype mono">{{ c.type }}</span>
            <a :href="contactHref(c)" target="_blank" rel="noopener">{{ c.value }}</a>
          </li>
        </ul>
      </section>

      <section v-if="person.notes" class="section">
        <span class="eyebrow">Заметки</span>
        <p class="notes">{{ person.notes }}</p>
      </section>

      <section class="section">
        <div class="row-head">
          <span class="eyebrow">Связи</span>
          <button class="mini-btn" @click="showConnect = !showConnect">
            {{ showConnect ? "скрыть" : "связать с…" }}
          </button>
        </div>
        <div v-if="showConnect" class="connect">
          <select v-model="connectTarget" class="input">
            <option :value="null" disabled>выбрать человека</option>
            <option v-for="o in others" :key="o.id" :value="o.id">{{ o.name }}</option>
          </select>
          <input v-model="connectLabel" class="input" placeholder="подпись (напр. познакомил на конфе)" />
          <button class="neon-btn" :disabled="!connectTarget" @click="addConnection">Добавить связь</button>
        </div>
        <ul v-if="personConnections.length" class="clist">
          <li v-for="c in personConnections" :key="c.id" class="cline">
            <span class="clink" @click="openOther(c)">{{ otherName(c) }}</span>
            <span v-if="c.label" class="lbl">{{ c.label }}</span>
            <button class="mini" title="Убрать связь" @click="connections.remove(c.id)">×</button>
          </li>
        </ul>
        <p v-else-if="!showConnect" class="hint">Пока ни с кем не связан.</p>
      </section>
    </div>

    <div class="foot">
      <button class="neon-btn" @click="$emit('edit')">Редактировать</button>
      <button class="neon-btn danger" @click="del">Удалить</button>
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
// don't offer people who are already connected — avoids duplicate connections
const connectedIds = computed(() => new Set(personConnections.value.map(otherId)));
const others = computed(() =>
  people.people.filter((p) => p.id !== props.person.id && !connectedIds.value.has(p.id)),
);

function tagName(tid: number) { return tags.tags.find((t) => t.id === tid)?.name ?? ""; }
function otherId(c: Connection) {
  return c.from_person_id === props.person.id ? c.to_person_id : c.from_person_id;
}
function otherName(c: Connection) {
  return people.byId(otherId(c))?.name ?? "?";
}
function openOther(c: Connection) {
  people.select(otherId(c));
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
.panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.head {
  position: relative;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--panel-border);
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.close {
  position: absolute;
  top: 12px;
  right: 14px;
  background: transparent;
  border: none;
  color: var(--text-dim);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 6px;
  transition: color 0.15s, background 0.15s, transform 0.18s ease;
}
.close:hover {
  color: var(--text-bright);
  background: rgba(120, 160, 200, 0.1);
  transform: rotate(90deg);
}
.close:active { transform: rotate(90deg) scale(0.9); transition-duration: 0.06s; }

.idrow { display: flex; gap: 14px; align-items: center; }
.avatar {
  width: 58px;
  height: 58px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: var(--neon-cyan-soft);
  border: 1px solid rgba(34, 211, 238, 0.5);
  box-shadow: 0 0 12px rgba(34, 211, 238, 0.15);
  cursor: pointer;
  flex: none;
  transition: box-shadow 0.18s, transform 0.18s ease, border-color 0.18s;
}
.avatar:hover {
  box-shadow: 0 0 18px var(--neon-cyan-glow);
  border-color: var(--neon-cyan);
  transform: scale(1.05);
}
.avatar:active { transform: scale(0.98); transition-duration: 0.06s; }
.avatar img { width: 100%; height: 100%; object-fit: cover; }
.initial { font-size: 22px; color: var(--neon-cyan); font-weight: 600; }

.idtext { min-width: 0; }
h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--text-bright);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.place { margin: 3px 0 0; color: var(--text-dim); font-size: 12px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.coords { margin: 2px 0 0; color: var(--text-faint); font-size: 10px; }

.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.tag {
  border: 1px solid;
  border-radius: 999px;
  padding: 2px 10px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.bday { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.bd-val { font-size: 13px; color: var(--neon-magenta); }

.section { display: flex; flex-direction: column; gap: 8px; }
.row-head { display: flex; justify-content: space-between; align-items: center; }

.contacts { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 5px; }
.contacts li { display: flex; align-items: baseline; gap: 10px; font-size: 13px; }
.ctype { color: var(--text-faint); font-size: 10px; width: 70px; flex: none; }
.contacts a {
  color: var(--neon-cyan);
  text-decoration: none;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  transition: text-shadow 0.15s;
}
.contacts a:hover { text-shadow: 0 0 10px var(--neon-cyan-glow); }

.notes { margin: 0; color: var(--text-dim); font-size: 13px; line-height: 1.6; white-space: pre-wrap; }

.connect { display: flex; flex-direction: column; gap: 6px; }
.clist { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 4px; }
.cline { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 3px 0; min-width: 0; }
.clink {
  cursor: pointer;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.15s, text-shadow 0.15s;
}
.clink:hover { color: var(--neon-magenta); text-shadow: 0 0 10px rgba(225, 75, 214, 0.4); }
.lbl { color: var(--text-faint); font-size: 11px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cline .mini { margin-left: auto; }
.hint { margin: 0; font-size: 12px; color: var(--text-faint); }

.mini {
  background: transparent;
  border: 1px solid var(--panel-border);
  color: var(--text-dim);
  border-radius: 8px;
  width: 24px;
  height: 24px;
  line-height: 1;
  cursor: pointer;
  flex: none;
  transition: border-color 0.15s, color 0.15s, transform 0.14s ease, box-shadow 0.15s;
}
.mini:hover {
  border-color: var(--neon-magenta);
  color: var(--neon-magenta);
  box-shadow: 0 0 8px rgba(225, 75, 214, 0.25);
}
.mini:active { transform: scale(0.9); transition-duration: 0.06s; }

.mini-btn {
  background: transparent;
  border: 1px solid var(--panel-border);
  color: var(--text-dim);
  border-radius: 8px;
  padding: 3px 10px;
  font-size: 11px;
  font-family: var(--font-mono);
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background 0.15s, transform 0.14s ease;
}
.mini-btn:hover {
  border-color: var(--neon-cyan);
  color: var(--neon-cyan);
  background: var(--neon-cyan-soft);
  transform: translateY(-1px);
}
.mini-btn:active { transform: scale(0.95); transition-duration: 0.06s; }

.foot {
  display: flex;
  gap: 8px;
  padding: 14px 20px 16px;
  border-top: 1px solid var(--panel-border);
  flex: none;
}
.foot .neon-btn:first-child { flex: 1; }
</style>
