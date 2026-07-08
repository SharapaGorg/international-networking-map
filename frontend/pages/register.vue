<template>
  <div class="auth-wrap">
    <div class="orb orb-cyan" aria-hidden="true"></div>
    <div class="orb orb-magenta" aria-hidden="true"></div>
    <form class="glass auth-card" @submit.prevent="submit">
      <span class="wordmark">network<span class="tick">//</span>map</span>
      <div class="titles">
        <h1>Регистрация</h1>
        <p class="sub">Люди, города и связи — на одной карте.</p>
      </div>
      <input v-model="name" class="input" placeholder="имя" required autocomplete="name" />
      <input v-model="email" class="input" type="email" placeholder="email" required autocomplete="email" />
      <input v-model="password" class="input" type="password" placeholder="пароль (мин. 8)" required autocomplete="new-password" />
      <p v-if="error" class="err">{{ error }}</p>
      <button class="neon-btn primary" type="submit">Создать аккаунт</button>
      <NuxtLink to="/login" class="link">Уже есть аккаунт? <span>Вход</span></NuxtLink>
    </form>
  </div>
</template>

<script setup lang="ts">
useSeoMeta({
  title: "Регистрация",
  description:
    "Создайте аккаунт в network//map и соберите людей, города и связи на одной интерактивной карте.",
  ogTitle: "Регистрация · network//map",
  robots: "index, follow",
});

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
.auth-wrap {
  position: relative;
  display: flex;
  height: 100vh;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.orb {
  position: absolute;
  width: 480px;
  height: 480px;
  border-radius: 50%;
  filter: blur(90px);
  pointer-events: none;
  opacity: 0.14;
}
.orb-cyan { background: var(--neon-cyan); top: -180px; left: -140px; }
.orb-magenta { background: var(--neon-magenta); bottom: -200px; right: -160px; opacity: 0.1; }

.auth-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 34px 32px 28px;
  width: 350px;
  max-width: calc(100vw - 32px);
}
.titles { margin: 4px 0 6px; }
h1 { margin: 0; font-weight: 600; font-size: 24px; color: var(--text-bright); letter-spacing: 0.01em; }
.sub { margin: 5px 0 0; font-size: 13px; color: var(--text-dim); }
.err { color: var(--neon-magenta); font-size: 13px; margin: 0; }
.neon-btn { margin-top: 4px; }
.link {
  color: var(--text-dim);
  font-size: 13px;
  text-decoration: none;
  text-align: center;
  margin-top: 2px;
}
.link span { color: var(--neon-cyan); }
.link:hover span { text-shadow: 0 0 10px var(--neon-cyan-glow); }
</style>
