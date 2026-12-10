<template>
  <ion-app>
    <ion-router-outlet />
    <Sheets />
  </ion-app>
</template>
<script setup>
import { IonApp, IonRouterOutlet } from "@ionic/vue";
import Sheets from "./components/Sheets.vue";
import { checkForUpdate } from "./lib/store.js";
checkForUpdate(true);
</script>
