<template>
  <img v-if="src" class="carpic" :src="src" alt="" @error="failed" />
</template>
<script setup>
// The car as on the dashboard: Škoda's render, else the copy the app keeps for when it's offline.
import { ref, computed, watch } from "vue";
import { S, settings } from "../lib/store.js";
const step = ref(0);
const saved = () => `car-photo?vin=${encodeURIComponent(settings.vin || "")}`;
const src = computed(() => [S.data?.vehicle?.render, saved()].filter(Boolean)[step.value] || null);
watch(() => S.data?.vehicle?.render, () => { step.value = 0; });
const failed = () => { step.value++; };
</script>
<style scoped>
.carpic { display: block; width: 100%; max-width: 420px; height: auto; margin: 0 auto; object-fit: contain; filter: drop-shadow(0 10px 14px rgba(0, 0, 0, .18)); }
</style>
