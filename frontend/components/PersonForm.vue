<template>
  <form class="glass form" @submit.prevent="save">
    <h2>{{ initial ? "Редактировать" : "Новый человек" }}</h2>
    <label>Имя<input v-model="name" class="input" required /></label>
    <label>День рождения<input v-model="birthday" class="input" type="date" /></label>
    <label>Заметки<textarea v-model="notes" class="input" rows="3" /></label>

    <div class="contacts">
      <div class="row-head"><span>Контакты</span><button type="button" class="mini" @click="addContact">+</button></div>
      <div v-for="(c, i) in contacts" :key="i" class="crow">
        <select v-model="c.type" class="input sel">
          <option value="phone">phone</option>
          <option value="email">email</option>
          <option value="telegram">telegram</option>
          <option value="instagram">instagram</option>
          <option value="other">other</option>
        </select>
        <input v-model="c.value" class="input" placeholder="значение" />
        <button type="button" class="mini" @click="contacts.splice(i, 1)">×</button>
      </div>
    </div>

    <div class="tags">
      <span class="row-head">Теги</span>
      <div class="chips">
        <button
          v-for="t in tags.tags" :key="t.id" type="button"
          class="chip" :class="{ active: selectedTags.includes(t.id) }"
          :style="{ borderColor: t.color, color: selectedTags.includes(t.id) ? '#0a0e14' : t.color, background: selectedTags.includes(t.id) ? t.color : 'transparent' }"
          @click="toggleTag(t.id)"
        >{{ t.name }}</button>
      </div>
    </div>

    <div class="actions">
      <button class="neon-btn" type="submit">Сохранить</button>
      <button class="neon-btn ghost" type="button" @click="$emit('cancel')">Отмена</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { useTagsStore } from "~/stores/tags";
import type { Person } from "~/types";

const props = defineProps<{ initial?: Person | null; lat: number; lng: number; placeLabel?: string }>();
const emit = defineEmits<{ (e: "save", payload: any): void; (e: "cancel"): void }>();

const tags = useTagsStore();
const name = ref(props.initial?.name ?? "");
const birthday = ref(props.initial?.birthday ?? "");
const notes = ref(props.initial?.notes ?? "");
const contacts = ref(props.initial ? props.initial.contacts.map((c) => ({ type: c.type, value: c.value, label: c.label })) : [] as { type: string; value: string; label?: string | null }[]);
const selectedTags = ref<number[]>(props.initial ? [...props.initial.tag_ids] : []);

function addContact() { contacts.value.push({ type: "telegram", value: "" }); }
function toggleTag(id: number) {
  const i = selectedTags.value.indexOf(id);
  if (i >= 0) selectedTags.value.splice(i, 1);
  else selectedTags.value.push(id);
}
function save() {
  emit("save", {
    name: name.value,
    birthday: birthday.value || null,
    notes: notes.value,
    lat: props.lat,
    lng: props.lng,
    place_label: props.placeLabel ?? props.initial?.place_label ?? "",
    contacts: contacts.value.filter((c) => c.value.trim()),
    tag_ids: selectedTags.value,
  });
}
</script>

<style scoped>
.form { display: flex; flex-direction: column; gap: 12px; padding: 20px; }
label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--text-dim); }
.row-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--text-dim); }
.crow { display: grid; grid-template-columns: 110px 1fr 32px; gap: 6px; margin-top: 6px; }
.sel { padding: 6px; }
.mini { background: transparent; border: 1px solid var(--panel-border); color: var(--text); border-radius: 8px; cursor: pointer; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { border: 1px solid; border-radius: 20px; padding: 4px 12px; font-size: 12px; cursor: pointer; background: transparent; }
.actions { display: flex; gap: 8px; margin-top: 4px; }
.ghost { border-color: var(--panel-border); color: var(--text-dim); }
</style>
