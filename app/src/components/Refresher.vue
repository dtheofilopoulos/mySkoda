<template>
  <ion-refresher slot="fixed" @ionRefresh="pull">
    <ion-refresher-content pulling-icon="lines" refreshing-spinner="crescent" />
  </ion-refresher>
</template>
<script setup>
import { IonRefresher, IonRefresherContent } from "@ionic/vue";
import { S, refresh } from "../lib/store.js";
const emit = defineEmits(["refresh"]);
async function pull(e) {
  S.plans = null; S.history = null; S.trips = null; S.weekAt = 0;
  emit("refresh");
  await refresh(true);
  e.target.complete();
}
</script>
