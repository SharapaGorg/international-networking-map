<template>
  <NuxtPage />
</template>

<script setup lang="ts">
const config = useRuntimeConfig();
const route = useRoute();
const siteUrl = (config.public.siteUrl as string).replace(/\/$/, "");

const DESCRIPTION =
  "network//map — интерактивная карта ваших знакомых: люди, города рождения и учёбы, " +
  "и связи между ними на одном ночном глобусе.";

// Site-wide title pattern + a canonical URL that tracks the current route.
useHead({
  titleTemplate: (title) => (title ? `${title} · network//map` : "network//map"),
  link: [
    { rel: "canonical", href: computed(() => siteUrl + route.path) },
  ],
});

// Default social/meta; individual pages override title & description.
useSeoMeta({
  description: DESCRIPTION,
  ogSiteName: "network//map",
  ogType: "website",
  ogTitle: "network//map",
  ogDescription: DESCRIPTION,
  ogUrl: () => siteUrl + route.path,
  ogLocale: "ru_RU",
  twitterCard: "summary_large_image",
  twitterTitle: "network//map",
  twitterDescription: DESCRIPTION,
});
</script>
