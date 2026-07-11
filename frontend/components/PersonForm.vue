<template>
  <form class="glass form" @submit.prevent="save">
    <header class="head">
      <span class="eyebrow">{{ initial ? "правка записи" : "новая запись" }}</span>
      <h2>{{ initial ? "Редактировать" : "Новый человек" }}</h2>
    </header>

    <div class="body">
      <!-- location status: coords when pinned, guidance when not -->
      <div v-if="hasPin" class="loc pinned">
        <span class="loc-ico" aria-hidden="true"></span>
        <div class="loc-text">
          <span v-if="placeLabel || initial?.place_label" class="loc-label">{{ placeLabel || initial?.place_label }}</span>
          <span class="loc-coords mono">{{ lat.toFixed(4) }}, {{ lng.toFixed(4) }}</span>
        </div>
      </div>
      <div v-else class="loc need-pin">
        Введите город в поиске сверху — карта сама перелетит туда и поставит точку.
        Или просто кликните по карте.
      </div>

      <label>Имя<input v-model="name" class="input" required placeholder="как зовут" /></label>
      <label>День рождения<input v-model="birthday" class="input" type="date" /></label>
      <label>Заметки<textarea v-model="notes" class="input" rows="3" placeholder="где познакомились, что важно помнить…" /></label>

      <div class="section">
        <span class="eyebrow">Место рождения</span>
        <PlacePicker v-model="birthplace" placeholder="город рождения…" color="#f5d90a" />
      </div>

      <div class="section">
        <div class="row-head">
          <span class="eyebrow">Учёба</span>
          <button type="button" class="mini" title="Добавить место учёбы" @click="addStudy">+</button>
        </div>
        <p v-if="!studyPlaces.length" class="hint">Где учился — можно несколько мест.</p>
        <div v-for="(_, i) in studyPlaces" :key="i" class="prow">
          <PlacePicker v-model="studyPlaces[i]" placeholder="город учёбы…" color="#43e0a0" />
          <button type="button" class="mini" title="Убрать" @click="studyPlaces.splice(i, 1)">×</button>
        </div>
      </div>

      <div class="section">
        <div class="row-head">
          <span class="eyebrow">Контакты</span>
          <button type="button" class="mini" title="Добавить контакт" @click="addContact">+</button>
        </div>
        <p v-if="!contacts.length" class="hint">Телефон, телеграм, почта — добавьте, что есть.</p>
        <div v-for="(c, i) in contacts" :key="i" class="crow">
          <select v-model="c.type" class="input sel">
            <option value="phone">phone</option>
            <option value="email">email</option>
            <option value="telegram">telegram</option>
            <option value="instagram">instagram</option>
            <option value="other">other</option>
          </select>
          <input v-model="c.value" class="input" placeholder="значение" />
          <button type="button" class="mini" title="Убрать" @click="contacts.splice(i, 1)">×</button>
        </div>
      </div>

      <div class="section">
        <span class="eyebrow">Теги</span>
        <p v-if="!tags.tags.length" class="hint">Тегов пока нет — они появятся здесь.</p>
        <div v-else class="chips">
          <button
            v-for="t in tags.tags" :key="t.id" type="button"
            class="chip"
            :style="selectedTags.includes(t.id)
              ? { background: t.color, color: '#06232b', borderColor: t.color, boxShadow: `0 0 10px ${t.color}55`, fontWeight: 600 }
              : { borderColor: `${t.color}66`, color: t.color }"
            @click="toggleTag(t.id)"
          >{{ t.name }}</button>
        </div>
      </div>
    </div>

    <div class="actions">
      <button
        class="neon-btn primary"
        type="submit"
        :disabled="!hasPin"
        :title="hasPin ? undefined : 'Сначала поставьте точку на карте'"
      >Сохранить</button>
      <button class="neon-btn ghost" type="button" @click="$emit('cancel')">Отмена</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import PlacePicker, { type PlaceValue } from "~/components/PlacePicker.vue";
import { useTagsStore } from "~/stores/tags";
import type { Person } from "~/types";

const props = defineProps<{ initial?: Person | null; lat: number; lng: number; placeLabel?: string; hasPin?: boolean }>();
const emit = defineEmits<{ (e: "save", payload: any): void; (e: "cancel"): void }>();

const tags = useTagsStore();
const name = ref(props.initial?.name ?? "");
const birthday = ref(props.initial?.birthday ?? "");
const notes = ref(props.initial?.notes ?? "");
const contacts = ref(props.initial ? props.initial.contacts.map((c) => ({ type: c.type, value: c.value, label: c.label })) : [] as { type: string; value: string; label?: string | null }[]);
const selectedTags = ref<number[]>(props.initial ? [...props.initial.tag_ids] : []);

// life places besides current residence (which stays on the map pin)
const toValue = (p: { lat: number; lng: number; label: string }): PlaceValue => ({ lat: p.lat, lng: p.lng, label: p.label });
const birthPlace = props.initial?.places.find((p) => p.kind === "birth");
const birthplace = ref<PlaceValue | null>(birthPlace ? toValue(birthPlace) : null);
const studyPlaces = ref<(PlaceValue | null)[]>(
  props.initial?.places.filter((p) => p.kind === "study").map(toValue) ?? [],
);

function addContact() { contacts.value.push({ type: "telegram", value: "" }); }
function addStudy() { studyPlaces.value.push(null); }
function toggleTag(id: number) {
  const i = selectedTags.value.indexOf(id);
  if (i >= 0) selectedTags.value.splice(i, 1);
  else selectedTags.value.push(id);
}
function save() {
  const places: { kind: "birth" | "study"; lat: number; lng: number; label: string }[] = [];
  if (birthplace.value) places.push({ kind: "birth", ...birthplace.value });
  for (const s of studyPlaces.value) if (s) places.push({ kind: "study", ...s });
  emit("save", {
    name: name.value,
    birthday: birthday.value || null,
    notes: notes.value,
    lat: props.lat,
    lng: props.lng,
    place_label: props.placeLabel ?? props.initial?.place_label ?? "",
    contacts: contacts.value.filter((c) => c.value.trim()),
    places,
    tag_ids: selectedTags.value,
  });
}
</script>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.head {
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--panel-border);
  flex: none;
}
h2 { margin: 6px 0 0; font-size: 17px; font-weight: 600; color: var(--text-bright); }

.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* location status */
.loc {
  border-radius: var(--radius-sm);
  font-size: 12px;
  line-height: 1.5;
}
.loc.pinned {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: 1px solid rgba(34, 211, 238, 0.3);
  background: var(--neon-cyan-soft);
}
.loc-ico {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--neon-cyan);
  box-shadow: 0 0 8px var(--neon-cyan-glow);
  flex: none;
}
.loc-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.loc-label { color: var(--text); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.loc-coords { font-size: 10px; color: var(--text-dim); }
.loc.need-pin {
  padding: 10px 12px;
  border: 1px dashed rgba(225, 75, 214, 0.45);
  color: var(--text-dim);
  background: rgba(225, 75, 214, 0.05);
}

label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-dim);
}
label .input { text-transform: none; letter-spacing: normal; }

.section { display: flex; flex-direction: column; gap: 8px; }
.row-head { display: flex; justify-content: space-between; align-items: center; }
.hint { margin: 0; font-size: 12px; color: var(--text-faint); }

.crow { display: grid; grid-template-columns: 108px 1fr 30px; gap: 6px; }
.prow { display: grid; grid-template-columns: minmax(0, 1fr) 26px; gap: 6px; align-items: start; }
.sel { padding: 7px 26px 7px 8px; font-family: var(--font-mono); font-size: 12px; }

.mini {
  background: transparent;
  border: 1px solid var(--panel-border);
  color: var(--text-dim);
  border-radius: 8px;
  width: 26px;
  height: 26px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background 0.15s, transform 0.14s ease, box-shadow 0.15s;
}
.mini:hover {
  border-color: var(--neon-cyan);
  color: var(--neon-cyan);
  background: var(--neon-cyan-soft);
  transform: translateY(-1px);
  box-shadow: 0 0 8px rgba(34, 211, 238, 0.2);
}
.mini:active { transform: scale(0.92); transition-duration: 0.06s; }

.chips { display: flex; flex-wrap: wrap; gap: 6px; }

.actions {
  display: flex;
  gap: 8px;
  padding: 14px 20px 16px;
  border-top: 1px solid var(--panel-border);
  flex: none;
}
.actions .primary { flex: 1; }
</style>
