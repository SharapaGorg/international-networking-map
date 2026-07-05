<template>
  <div class="auth-wrap">
    <form class="glass auth-card" @submit.prevent="submit">
      <h1>Регистрация</h1>
      <input v-model="name" class="input" placeholder="имя" required />
      <input v-model="email" class="input" type="email" placeholder="email" required />
      <input v-model="password" class="input" type="password" placeholder="пароль (мин. 8)" required />
      <p v-if="error" class="err">{{ error }}</p>
      <button class="neon-btn" type="submit">Создать аккаунт</button>
      <NuxtLink to="/login" class="link">Уже есть аккаунт? Вход</NuxtLink>
    </form>
  </div>
</template>

<script setup lang="ts">
const auth = useAuthStore();
const name = ref("");
const email = ref("");
const password = ref("");
const error = ref("");

async function submit() {
  error.value = "";
  try {
    await auth.register(email.value, password.value, name.value);
    await navigateTo("/");
  } catch (e) {
    error.value = (e as Error).message;
  }
}
</script>

<style scoped>
.auth-wrap { display: flex; height: 100vh; align-items: center; justify-content: center; }
.auth-card { display: flex; flex-direction: column; gap: 14px; padding: 32px; width: 340px; }
h1 { margin: 0 0 8px; font-weight: 600; }
.err { color: var(--neon-magenta); font-size: 13px; margin: 0; }
.link { color: var(--text-dim); font-size: 13px; text-decoration: none; }
.link:hover { color: var(--neon-cyan); }
</style>
