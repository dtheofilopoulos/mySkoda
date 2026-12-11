<template>
  <ion-app>
    <ion-router-outlet />
    <Sheets />
  </ion-app>
</template>
<script setup>
import { IonApp, IonRouterOutlet } from "@ionic/vue";
import Sheets from "./components/Sheets.vue";
import { watch } from "vue";
import { S, checkForUpdate } from "./lib/store.js";
import { checkTripMode } from "./lib/extra.js";
checkForUpdate(true);
// after each refresh: a full charge for a trip goes back to the usual limit once the departure has passed
watch(() => S.rev, () => { if (S.data) checkTripMode(); });
</script>
